import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { BackIcon, ExpandIcon, RotateIcon, ScanIcon } from '../../components/icons'
import { useObjectUrl } from '../../hooks/useObjectUrl'
import { detectDocument } from '../../lib/scan/detect'
import { defaultQuad, isValidQuad, type Quad } from '../../lib/scan/geometry'
import { canvasToBlob } from '../../lib/images'
import { BarButton, FullScreen, TopBar } from './FullScreen'

// Space around the photo so corner handles at the edge stay grabbable.
const PAD = 28
const LOUPE = 112
const ZOOM = 2.5

const FULL: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
]

/** Shows the photo with four draggable corners around the page. */
export function CropView({
  source,
  initialQuad,
  onRotate,
  onBack,
  onNext,
}: {
  source: HTMLCanvasElement
  initialQuad: Quad
  onRotate: (quad: Quad) => void
  onBack: () => void
  onNext: (quad: Quad) => void
}) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [quad, setQuad] = useState<Quad>(initialQuad)
  const [dragging, setDragging] = useState<number | null>(null)
  const [blob, setBlob] = useState<Blob | null>(null)
  const url = useObjectUrl(blob)

  useEffect(() => {
    let cancelled = false
    void canvasToBlob(source, 'image/jpeg', 0.9).then((b) => !cancelled && setBlob(b))
    return () => {
      cancelled = true
    }
  }, [source])

  useLayoutEffect(() => {
    const el = box.current!
    const observer = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Where the photo sits inside the box.
  const scale = Math.min((size.w - PAD * 2) / source.width, (size.h - PAD * 2) / source.height) || 0
  const iw = source.width * scale
  const ih = source.height * scale
  const ox = (size.w - iw) / 2
  const oy = (size.h - ih) / 2
  const toScreen = (p: { x: number; y: number }) => ({ x: ox + p.x * iw, y: oy + p.y * ih })
  const valid = isValidQuad(quad)

  const moveTo = (e: PointerEvent, index: number) => {
    const rect = box.current!.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left - ox) / iw))
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top - oy) / ih))
    setQuad((q) => q.map((p, i) => (i === index ? { x, y } : p)) as Quad)
  }

  const isFull = quad.every((p, i) => Math.abs(p.x - FULL[i].x) < 0.001 && Math.abs(p.y - FULL[i].y) < 0.001)
  const toggleFull = () => setQuad(isFull ? (detectDocument(source, source.width, source.height) ?? defaultQuad()) : FULL)

  const active = dragging !== null ? toScreen(quad[dragging]) : null
  // Keep the magnifier away from the finger: top corner opposite to where it is.
  const loupeLeft = active && active.x < size.w / 2 ? size.w - LOUPE - 12 : 12

  return (
    <FullScreen>
      <TopBar>
        <BarButton label={t('common.back')} onClick={onBack}>
          <BackIcon className="size-6 rtl:rotate-180" />
        </BarButton>
        <p className="text-sm font-medium">{t('scan.adjustCorners')}</p>
        <span className="size-11" />
      </TopBar>

      <div ref={box} className="relative flex-1 touch-none select-none overflow-hidden">
        {url && <img src={url} alt="" draggable={false} className="absolute" style={{ left: ox, top: oy, width: iw, height: ih }} />}
        {scale > 0 && (
          <svg className="absolute inset-0 h-full w-full">
            <polygon
              points={quad.map((p) => `${toScreen(p).x},${toScreen(p).y}`).join(' ')}
              className={valid ? 'fill-brand-500/20 stroke-brand-500' : 'fill-red-500/20 stroke-red-500'}
              strokeWidth={2.5}
            />
            {quad.map((p, i) => {
              const s = toScreen(p)
              return (
                <g key={i}>
                  {/* Large invisible target for fingers, small visible dot. */}
                  <circle
                    cx={s.x}
                    cy={s.y}
                    r={26}
                    fill="transparent"
                    className="cursor-grab"
                    onPointerDown={(e) => {
                      try {
                        // Keeps move events coming even when the finger leaves the small circle.
                        e.currentTarget.setPointerCapture(e.pointerId)
                      } catch {
                        // Some browsers refuse capture for unusual pointers; dragging still works nearby.
                      }
                      setDragging(i)
                    }}
                    onPointerMove={(e) => dragging === i && moveTo(e, i)}
                    onPointerUp={() => setDragging(null)}
                    onPointerCancel={() => setDragging(null)}
                  />
                  <circle
                    cx={s.x}
                    cy={s.y}
                    r={dragging === i ? 14 : 11}
                    className={`pointer-events-none ${valid ? 'fill-white stroke-brand-500' : 'fill-white stroke-red-500'}`}
                    strokeWidth={3}
                  />
                </g>
              )
            })}
          </svg>
        )}
        {active && url && (
          <div
            className="pointer-events-none absolute top-3 overflow-hidden rounded-full border-2 border-white bg-black shadow-lg"
            style={{
              left: loupeLeft,
              width: LOUPE,
              height: LOUPE,
              backgroundImage: `url(${url})`,
              backgroundRepeat: 'no-repeat',
              backgroundSize: `${iw * ZOOM}px ${ih * ZOOM}px`,
              backgroundPosition: `${LOUPE / 2 - (active.x - ox) * ZOOM}px ${LOUPE / 2 - (active.y - oy) * ZOOM}px`,
            }}
          >
            <span className="absolute left-1/2 top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-brand-500" />
          </div>
        )}
      </div>

      {!valid && <p className="px-4 pb-2 text-center text-sm text-red-300">{t('scan.invalidCorners')}</p>}
      <div className="flex h-24 shrink-0 items-center justify-between gap-3 px-4">
        <div className="flex gap-1">
          <BarButton label={t('scan.rotate')} onClick={() => onRotate(quad)}>
            <RotateIcon className="size-6" />
          </BarButton>
          <BarButton label={isFull ? t('scan.autoDetect') : t('scan.fullImage')} onClick={toggleFull}>
            {isFull ? <ScanIcon className="size-6" /> : <ExpandIcon className="size-6" />}
          </BarButton>
        </div>
        <button
          type="button"
          disabled={!valid}
          onClick={() => onNext(quad)}
          className="rounded-xl bg-brand-600 px-8 py-3 font-semibold text-white hover:bg-brand-700 disabled:opacity-40"
        >
          {t('scan.next')}
        </button>
      </div>
    </FullScreen>
  )
}
