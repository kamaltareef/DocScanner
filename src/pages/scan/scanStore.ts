import { useSyncExternalStore } from 'react'
import type { ScanFilter } from '../../lib/scan/filters'
import type { Quad, Rotation } from '../../lib/scan/geometry'

export type ScannedPage = {
  id: number
  /** The original photo, kept so the page can be re-cropped later. */
  source: Blob
  rotation: Rotation
  quad: Quad
  filter: ScanFilter
  /** The finished page (straightened and filtered), as JPEG. */
  result: Blob
  width: number
  height: number
  thumbUrl: string
}

// Lives outside React so scanned pages survive switching tabs.
let pages: ScannedPage[] = []
const listeners = new Set<() => void>()
let nextId = 1

const FILTER_KEY = 'docscan.scanFilter'

function emit(next: ScannedPage[]) {
  pages = next
  listeners.forEach((l) => l())
}

export const scanStore = {
  add(page: Omit<ScannedPage, 'id'>) {
    emit([...pages, { ...page, id: nextId++ }])
  },
  replace(id: number, page: Omit<ScannedPage, 'id'>) {
    emit(
      pages.map((p) => {
        if (p.id !== id) return p
        URL.revokeObjectURL(p.thumbUrl)
        return { ...page, id }
      }),
    )
  },
  remove(id: number) {
    const page = pages.find((p) => p.id === id)
    if (page) URL.revokeObjectURL(page.thumbUrl)
    emit(pages.filter((p) => p.id !== id))
  },
  move(id: number, delta: number) {
    const from = pages.findIndex((p) => p.id === id)
    const to = from + delta
    if (from < 0 || to < 0 || to >= pages.length) return
    const next = [...pages]
    const [page] = next.splice(from, 1)
    next.splice(to, 0, page)
    emit(next)
  },
  clear() {
    pages.forEach((p) => URL.revokeObjectURL(p.thumbUrl))
    emit([])
  },
}

export function useScannedPages() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => pages,
  )
}

/** The filter used last time, so the next page starts with the same look. */
export function lastFilter(): ScanFilter {
  try {
    const v = localStorage.getItem(FILTER_KEY)
    return v === 'document' || v === 'original' || v === 'gray' || v === 'bw' ? v : 'enhanced'
  } catch {
    return 'enhanced'
  }
}

export function rememberFilter(filter: ScanFilter) {
  try {
    localStorage.setItem(FILTER_KEY, filter)
  } catch {
    // Not saved in private mode; the default is used next time.
  }
}
