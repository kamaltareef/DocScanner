import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CheckIcon,
  EditIcon,
  EraserIcon,
  HighlightIcon,
  ImagesIcon,
  MinusIcon,
  PenIcon,
  PlusIcon,
  PointerIcon,
  TextIcon,
  TrashIcon,
  UndoIcon,
} from '../../../components/icons'
import { renderPage } from '../../../lib/pdfjs'
import { annotationsMarkup, moveAnnot, newAnnotId, resizeAnnot, viewTransform, type Annot, type Cover } from '../../../lib/annotations'
import { readTextLines, type TextLine } from '../../../lib/pdfText'
import { BarButton, FullScreen, Spinner, TopBar } from '../../scan/FullScreen'

type Tool = 'select' | 'editText' | 'text' | 'draw' | 'highlight' | 'whiteout'
type Gesture =
  | { kind: 'move'; id: number; from: [number, number]; original: Annot; moved: boolean }
  | { kind: 'draw' }
  | { kind: 'rect'; from: [number, number] }
  | { kind: 'tap'; at: [number, number] }
  | { kind: 'tapLine'; line: TextLine }
/** `line` is set when changing a line of the page's own text. */
type TextDialog = { id?: number; x: number; y: number; value: string; line?: TextLine }

const COLORS = ['#111827', '#1d4ed8', '#dc2626', '#15803d']
/** The white box that hides a line of the page's own text, with a little room for accents and descenders. */
function coverFor(line: TextLine): Cover {
  return { x: line.left - 1, y: line.baseline - line.size * 0.95, w: line.right - line.left + 2, h: line.size * 1.25 }
}

// Pictures are scaled down to this many pixels on their longest side.
const MAX_IMAGE_SIDE = 1600

async function imageToDataUrl(file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  // PNG keeps the see-through background of signatures and stamps.
  const href = file.type === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9)
  const size = { width: canvas.width, height: canvas.height }
  canvas.width = canvas.height = 0
  return { href, ...size }
}

function ToolButton({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[11px] leading-tight font-medium sm:text-xs ${
        active ? 'bg-white text-slate-900' : 'text-white/80 hover:bg-white/10'
      }`}
    >
      {children}
      <span className="w-full text-center [overflow-wrap:anywhere]">{label}</span>
    </button>
  )
}

const pillButton = 'flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-2 text-sm font-medium hover:bg-white/20'

/** Full-screen editor for one page: add text, drawings, highlights, white-out and pictures. */
export function PageEditor({
  pdf,
  pageNumber,
  rotation,
  annots: initial,
  onDone,
}: {
  pdf: PDFDocumentProxy
  /** 1-based. */
  pageNumber: number
  rotation: number
  annots: Annot[]
  onDone: (annots: Annot[]) => void
}) {
  const { t } = useTranslation()
  const [size, setSize] = useState<{ width: number; height: number; rotate: number } | null>(null)
  const [area, setArea] = useState<{ width: number; height: number } | null>(null)
  const [annots, setAnnots] = useState(initial)
  const [history, setHistory] = useState<Annot[][]>([])
  const [tool, setTool] = useState<Tool>('select')
  const [color, setColor] = useState(COLORS[0])
  const [selected, setSelected] = useState<number | null>(null)
  const [draft, setDraft] = useState<Annot | null>(null)
  const [dialog, setDialog] = useState<TextDialog | null>(null)
  const [rendering, setRendering] = useState(true)
  // Lines of the page's own text, for the Edit text tool.
  const [lines, setLines] = useState<TextLine[] | null>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  const canvasHost = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const marksRef = useRef<SVGGElement>(null)
  const selectionRef = useRef<SVGRectElement>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  const gesture = useRef<Gesture | null>(null)

  useEffect(() => {
    let cancelled = false
    void pdf.getPage(pageNumber).then((page) => {
      const [x1, y1, x2, y2] = page.view
      if (!cancelled) setSize({ width: x2 - x1, height: y2 - y1, rotate: page.rotate })
      void readTextLines(page)
        .then((found) => !cancelled && setLines(found))
        .catch(() => !cancelled && setLines([]))
    })
    return () => {
      cancelled = true
    }
  }, [pdf, pageNumber])

  useEffect(() => {
    const el = areaRef.current!
    const observer = new ResizeObserver(([entry]) => setArea({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const view = size ? viewTransform(size.rotate + rotation, size.width, size.height) : null
  // The page as shown: as large as fits the space, keeping its shape.
  const shown =
    view && area ? (() => {
      const scale = Math.min(area.width / view.width, area.height / view.height)
      return { width: view.width * scale, height: view.height * scale }
    })() : null

  const shownWidth = shown?.width
  useEffect(() => {
    if (!view || !shownWidth) return
    let cancelled = false
    // Render at the screen's real pixel density so text is sharp.
    const scale = (shownWidth * devicePixelRatio) / view.width
    void renderPage(pdf, pageNumber, scale, rotation).then((canvas) => {
      if (cancelled) return
      canvas.className = 'size-full'
      canvasHost.current?.replaceChildren(canvas)
      setRendering(false)
    })
    return () => {
      cancelled = true
    }
    // view.width only changes with the page or rotation, which are listed.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf, pageNumber, rotation, shownWidth])

  // Dashed box around the selected mark, measured from what was drawn.
  useLayoutEffect(() => {
    const box = selectionRef.current
    if (!box) return
    const el = selected === null ? null : marksRef.current?.querySelector<SVGGraphicsElement>(`[data-id="${selected}"]`)
    if (!el) {
      box.setAttribute('visibility', 'hidden')
      return
    }
    const b = el.getBBox()
    const pad = 4
    box.setAttribute('x', String(b.x - pad))
    box.setAttribute('y', String(b.y - pad))
    box.setAttribute('width', String(b.width + pad * 2))
    box.setAttribute('height', String(b.height + pad * 2))
    box.setAttribute('visibility', 'visible')
  })

  const commit = (next: Annot[]) => {
    setHistory([...history, annots])
    setAnnots(next)
  }

  const undo = () => {
    if (!history.length) return
    setAnnots(history[history.length - 1])
    setHistory(history.slice(0, -1))
    setSelected(null)
  }

  const toPage = (e: PointerEvent): [number, number] => {
    const r = svgRef.current!.getBoundingClientRect()
    return view!.toPage(((e.clientX - r.left) / r.width) * view!.width, ((e.clientY - r.top) / r.height) * view!.height)
  }

  // Text and pictures are turned against the page so they read upright as shown.
  const uprightAngle = -((size?.rotate ?? 0) + rotation)
  const pageMin = size ? Math.min(size.width, size.height) : 0

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (!view || dialog) return
    const p = toPage(e)
    if (tool === 'select') {
      const id = Number((e.target as Element).closest('[data-id]')?.getAttribute('data-id'))
      const hit = annots.find((a) => a.id === id)
      setSelected(hit ? hit.id : null)
      if (hit) {
        e.currentTarget.setPointerCapture(e.pointerId)
        gesture.current = { kind: 'move', id: hit.id, from: p, original: hit, moved: false }
      }
      return
    }
    if (tool === 'text') {
      // The text box opens when the finger lifts, so that the tap doesn't take its focus away.
      gesture.current = { kind: 'tap', at: p }
      return
    }
    if (tool === 'editText') {
      const index = Number((e.target as Element).closest('[data-line]')?.getAttribute('data-line'))
      if (lines?.[index]) gesture.current = { kind: 'tapLine', line: lines[index] }
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (tool === 'draw') {
      gesture.current = { kind: 'draw' }
      setDraft({ id: newAnnotId(), kind: 'path', points: [p], color, width: Math.max(1.5, pageMin / 250) })
    } else {
      gesture.current = { kind: 'rect', from: p }
      setDraft({ id: newAnnotId(), kind: 'rect', x: p[0], y: p[1], w: 0, h: 0, style: tool })
    }
  }

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const g = gesture.current
    if (!g || g.kind === 'tap' || g.kind === 'tapLine') return
    const p = toPage(e)
    if (g.kind === 'move') {
      const dx = p[0] - g.from[0]
      const dy = p[1] - g.from[1]
      // Ignore the small wobble of a tap.
      if (!g.moved && Math.hypot(dx, dy) < 2) return
      if (!g.moved) {
        g.moved = true
        setHistory([...history, annots])
      }
      setAnnots((list) => list.map((a) => (a.id === g.id ? moveAnnot(g.original, dx, dy) : a)))
    } else if (g.kind === 'draw') {
      setDraft((d) => (d?.kind === 'path' ? { ...d, points: [...d.points, p] } : d))
    } else {
      const [x0, y0] = g.from
      setDraft((d) =>
        d?.kind === 'rect'
          ? { ...d, x: Math.min(x0, p[0]), y: Math.min(y0, p[1]), w: Math.abs(p[0] - x0), h: Math.abs(p[1] - y0) }
          : d,
      )
    }
  }

  const onPointerUp = () => {
    const g = gesture.current
    gesture.current = null
    if (g?.kind === 'tap') {
      setDialog({ x: g.at[0], y: g.at[1], value: '' })
      return
    }
    if (g?.kind === 'tapLine') {
      openLine(g.line)
      return
    }
    if (!g || g.kind === 'move' || !draft) return
    // A box needs some size; a tap with the pen still leaves a dot.
    if (draft.kind !== 'rect' || (draft.w > 2 && draft.h > 2)) commit([...annots, draft])
    setDraft(null)
  }

  const openLine = (line: TextLine) => {
    const cover = coverFor(line)
    // A line changed before is opened with its new text.
    const earlier = annots.find((a) => a.kind === 'text' && a.cover?.x === cover.x && a.cover.y === cover.y)
    if (earlier?.kind === 'text') {
      setColor(earlier.color)
      setDialog({ id: earlier.id, x: earlier.x, y: earlier.y, value: earlier.text, line })
    } else {
      setColor(COLORS[0])
      setDialog({ x: line.left, y: line.baseline, value: line.text, line })
    }
  }

  const saveText = () => {
    if (!dialog) return
    const text = dialog.value.replace(/\s+$/, '')
    const { line } = dialog
    if (line) {
      // Emptying a line of the page's own text deletes it, so the mark stays even with no text.
      if (dialog.id !== undefined) {
        commit(annots.map((a) => (a.id === dialog.id && a.kind === 'text' ? { ...a, text, color } : a)))
      } else if (text !== line.text) {
        commit([
          ...annots,
          {
            id: newAnnotId(),
            kind: 'text',
            // Right-to-left text starts at the line's right end.
            x: line.rtl ? line.right : line.left,
            y: line.baseline - line.size * 0.9,
            text,
            size: line.size,
            color,
            angle: 0,
            font: line.font,
            cover: coverFor(line),
          },
        ])
      }
      setDialog(null)
      return
    }
    if (dialog.id !== undefined) {
      commit(
        text
          ? annots.map((a) => (a.id === dialog.id && a.kind === 'text' ? { ...a, text, color } : a))
          : annots.filter((a) => a.id !== dialog.id),
      )
    } else if (text) {
      const id = newAnnotId()
      commit([
        ...annots,
        { id, kind: 'text', x: dialog.x, y: dialog.y, text, size: Math.round(pageMin / 40), color, angle: uprightAngle },
      ])
      setSelected(id)
    }
    setDialog(null)
    setTool('select')
  }

  const addImage = async (file: File) => {
    if (!view) return
    const img = await imageToDataUrl(file)
    // Placed in the middle of the page as shown, 40% of its width.
    let w = view.width * 0.4
    let h = (w * img.height) / img.width
    if (h > view.height * 0.4) {
      h = view.height * 0.4
      w = (h * img.width) / img.height
    }
    const [x, y] = view.toPage((view.width - w) / 2, (view.height - h) / 2)
    const id = newAnnotId()
    commit([...annots, { id, kind: 'image', x, y, w, h, href: img.href, angle: uprightAngle }])
    setSelected(id)
    setTool('select')
  }

  const selectedAnnot = annots.find((a) => a.id === selected)
  const updateSelected = (change: (a: Annot) => Annot | null) => {
    if (!selectedAnnot) return
    const next = change(selectedAnnot)
    commit(next ? annots.map((a) => (a.id === selectedAnnot.id ? next : a)) : annots.filter((a) => a.id !== selectedAnnot.id))
    if (!next) setSelected(null)
  }

  const chooseTool = (next: Tool) => {
    setTool(next)
    setSelected(null)
  }

  return (
    <FullScreen>
      <TopBar>
        <BarButton label={t('tools.undo')} onClick={undo} disabled={!history.length}>
          <UndoIcon className="size-6" />
        </BarButton>
        <p className="text-sm font-medium">{t('tools.pageNumber', { n: pageNumber })}</p>
        <button
          type="button"
          onClick={() => onDone(annots)}
          className="flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-900"
        >
          <CheckIcon className="size-5" />
          {t('scan.done')}
        </button>
      </TopBar>

      <div ref={areaRef} className="relative flex min-h-0 flex-1 items-center justify-center p-3">
        {shown && view && (
          <div className="relative bg-white shadow-lg" style={{ width: shown.width, height: shown.height }}>
            <div ref={canvasHost} className="absolute inset-0" />
            <svg
              ref={svgRef}
              viewBox={`0 0 ${view.width} ${view.height}`}
              className="absolute inset-0 size-full"
              style={{ touchAction: 'none', cursor: tool === 'select' ? 'default' : 'crosshair' }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              <g transform={view.matrix}>
                <g ref={marksRef} dangerouslySetInnerHTML={{ __html: annotationsMarkup(annots, { hitArea: true }) }} />
                {draft && <g dangerouslySetInnerHTML={{ __html: annotationsMarkup([draft]) }} />}
                {tool === 'editText' &&
                  lines?.map((line, i) => {
                    const c = coverFor(line)
                    return (
                      <rect
                        key={i}
                        data-line={i}
                        x={c.x}
                        y={c.y}
                        width={c.w}
                        height={c.h}
                        fill="#0d9488"
                        fillOpacity={0.08}
                        stroke="#0d9488"
                        strokeOpacity={0.6}
                        strokeWidth={1}
                        strokeDasharray="3 3"
                        vectorEffect="non-scaling-stroke"
                      />
                    )
                  })}
                <rect
                  ref={selectionRef}
                  visibility="hidden"
                  fill="none"
                  stroke="#0d9488"
                  strokeWidth={1.5}
                  strokeDasharray="5 4"
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
              </g>
            </svg>
          </div>
        )}
        {rendering && <Spinner label={t('tools.previewLoading')} />}
      </div>

      <div className="flex min-h-14 shrink-0 flex-wrap items-center justify-center gap-2 px-3 py-2">
        {selectedAnnot ? (
          <>
            {selectedAnnot.kind === 'text' && (
              <button
                type="button"
                className={pillButton}
                onClick={() => {
                  setColor(selectedAnnot.color)
                  setDialog({ id: selectedAnnot.id, x: selectedAnnot.x, y: selectedAnnot.y, value: selectedAnnot.text })
                }}
              >
                <TextIcon className="size-4" />
                {t('tools.editText')}
              </button>
            )}
            {(selectedAnnot.kind === 'text' || selectedAnnot.kind === 'image') && (
              <>
                <button type="button" className={pillButton} onClick={() => updateSelected((a) => resizeAnnot(a, 1 / 1.2))}>
                  <MinusIcon className="size-4" />
                  {t('tools.smaller')}
                </button>
                <button type="button" className={pillButton} onClick={() => updateSelected((a) => resizeAnnot(a, 1.2))}>
                  <PlusIcon className="size-4" />
                  {t('tools.larger')}
                </button>
              </>
            )}
            <button type="button" className={`${pillButton} text-red-300`} onClick={() => updateSelected(() => null)}>
              <TrashIcon className="size-4" />
              {t('tools.remove')}
            </button>
          </>
        ) : tool === 'text' || tool === 'draw' ? (
          <>
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={`size-8 rounded-full border-2 ring-1 ring-white/30 ${color === c ? 'border-white' : 'border-transparent'}`}
                style={{ background: c }}
              />
            ))}
            <span className="ms-2 text-sm text-white/70">{tool === 'text' ? t('tools.tapToAddText') : t('tools.dragToDraw')}</span>
          </>
        ) : (
          <span className="text-center text-sm text-white/70">
            {tool === 'select'
              ? t('tools.tapToSelect')
              : tool === 'editText'
                ? lines?.length === 0
                  ? t('tools.noTextOnPage')
                  : t('tools.tapLineToEdit')
                : t('tools.dragToMark')}
          </span>
        )}
      </div>

      <div className="flex shrink-0 gap-0.5 px-1 pb-2 sm:gap-1 sm:px-2">
        <ToolButton label={t('tools.toolSelect')} active={tool === 'select'} onClick={() => chooseTool('select')}>
          <PointerIcon className="size-5" />
        </ToolButton>
        <ToolButton label={t('tools.toolEditText')} active={tool === 'editText'} onClick={() => chooseTool('editText')}>
          <EditIcon className="size-5" />
        </ToolButton>
        <ToolButton label={t('tools.toolText')} active={tool === 'text'} onClick={() => chooseTool('text')}>
          <TextIcon className="size-5" />
        </ToolButton>
        <ToolButton label={t('tools.toolDraw')} active={tool === 'draw'} onClick={() => chooseTool('draw')}>
          <PenIcon className="size-5" />
        </ToolButton>
        <ToolButton label={t('tools.toolHighlight')} active={tool === 'highlight'} onClick={() => chooseTool('highlight')}>
          <HighlightIcon className="size-5" />
        </ToolButton>
        <ToolButton label={t('tools.toolWhiteout')} active={tool === 'whiteout'} onClick={() => chooseTool('whiteout')}>
          <EraserIcon className="size-5" />
        </ToolButton>
        <ToolButton label={t('tools.toolImage')} onClick={() => imageInput.current?.click()}>
          <ImagesIcon className="size-5" />
        </ToolButton>
      </div>
      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void addImage(file)
        }}
      />

      {dialog && (
        <div className="absolute inset-0 z-20 flex items-end bg-black/50 sm:items-center sm:justify-center">
          <div className="w-full rounded-t-2xl bg-white p-4 text-slate-900 sm:max-w-md sm:rounded-2xl dark:bg-slate-900 dark:text-slate-100">
            <textarea
              // The sheet opens right after the tap, so typing can start at once.
              // oxlint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              dir="auto"
              value={dialog.value}
              placeholder={dialog.line ? t('tools.emptyDeletesLine') : t('tools.textPlaceholder')}
              aria-label={t('tools.toolText')}
              onChange={(e) => setDialog({ ...dialog, value: e.target.value })}
              className="min-h-24 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="mt-3 flex items-center gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  aria-pressed={color === c}
                  onClick={() => setColor(c)}
                  className={`size-7 rounded-full border-2 ring-1 ring-slate-400/50 ${color === c ? 'border-brand-500' : 'border-transparent'}`}
                  style={{ background: c }}
                />
              ))}
              <span className="flex-1" />
              <button type="button" onClick={() => setDialog(null)} className="rounded-xl px-4 py-2 text-sm font-medium text-slate-500 dark:text-slate-400">
                {t('tools.cancel')}
              </button>
              <button type="button" onClick={saveText} className="rounded-xl bg-brand-700 px-4 py-2 text-sm font-medium text-white">
                {dialog.id === undefined && !dialog.line ? t('tools.add') : t('tools.apply')}
              </button>
            </div>
          </div>
        </div>
      )}
    </FullScreen>
  )
}
