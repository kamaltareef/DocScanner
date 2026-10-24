import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackIcon } from '../../components/icons'
import { applyFilter, SCAN_FILTERS, type ScanFilter } from '../../lib/scan/filters'
import type { Quad } from '../../lib/scan/geometry'
import { nextFrame, renderPage } from '../../lib/scan/process'
import { BarButton, FullScreen, Spinner, TopBar } from './FullScreen'

// Previews use a smaller page so switching filters is instant.
const PREVIEW_SIDE = 1200

/** Shows the straightened page and lets the user pick a filter. */
export function FilterView({
  source,
  quad,
  initialFilter,
  saving,
  onBack,
  onSave,
}: {
  source: HTMLCanvasElement
  quad: Quad
  initialFilter: ScanFilter
  saving: boolean
  onBack: () => void
  onSave: (filter: ScanFilter) => void
}) {
  const { t } = useTranslation()
  const [filter, setFilter] = useState(initialFilter)
  const [previews, setPreviews] = useState<Partial<Record<ScanFilter, string>>>({})

  // Render every filter's preview once, starting with the selected one.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      await nextFrame()
      const base = renderPage(source, quad, 'original', PREVIEW_SIDE)
      const order = [initialFilter, ...SCAN_FILTERS.filter((f) => f !== initialFilter)]
      for (const f of order) {
        if (cancelled) return
        const copy = document.createElement('canvas')
        copy.width = base.width
        copy.height = base.height
        copy.getContext('2d')!.drawImage(base, 0, 0)
        applyFilter(copy, f)
        const url = copy.toDataURL('image/jpeg', 0.85)
        setPreviews((p) => ({ ...p, [f]: url }))
        await nextFrame()
      }
    })()
    return () => {
      cancelled = true
    }
  }, [source, quad, initialFilter])

  const current = previews[filter]

  return (
    <FullScreen>
      <TopBar>
        <BarButton label={t('common.back')} onClick={onBack} disabled={saving}>
          <BackIcon className="size-6 rtl:rotate-180" />
        </BarButton>
        <p className="text-sm font-medium">{t('scan.chooseFilter')}</p>
        <span className="size-11" />
      </TopBar>

      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-4">
        {current ? (
          <img src={current} alt="" className="max-h-full max-w-full object-contain shadow-2xl" />
        ) : (
          <Spinner label={t('scan.processing')} />
        )}
        {saving && <Spinner label={t('scan.saving')} />}
      </div>

      <div className="flex shrink-0 gap-2 overflow-x-auto px-4 py-3" role="radiogroup" aria-label={t('scan.chooseFilter')}>
        {SCAN_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={filter === f}
            onClick={() => setFilter(f)}
            className={`flex shrink-0 flex-col items-center gap-1 rounded-xl p-1.5 text-xs font-medium ${
              filter === f ? 'bg-white/15 text-white' : 'text-white/70'
            }`}
          >
            <span
              className={`block h-16 w-12 overflow-hidden rounded-md border-2 bg-white/10 ${filter === f ? 'border-brand-500' : 'border-transparent'}`}
            >
              {previews[f] && <img src={previews[f]} alt="" className="h-full w-full object-cover" />}
            </span>
            {t(`scan.filters.${f}`)}
          </button>
        ))}
      </div>

      <div className="flex h-20 shrink-0 items-center px-4">
        <button
          type="button"
          disabled={saving}
          onClick={() => onSave(filter)}
          className="w-full rounded-xl bg-brand-600 py-3 font-semibold text-white hover:bg-brand-700 disabled:opacity-40"
        >
          {t('scan.savePage')}
        </button>
      </div>
    </FullScreen>
  )
}
