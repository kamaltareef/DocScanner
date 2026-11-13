import { useEffect, useState, type RefObject } from 'react'
import type { Quad } from '../../lib/scan/geometry'

// Frames are shrunk to this before detection (which works at 360 px anyway).
const FRAME_SIDE = 480
// At most this often (ms); a frame is only sent once the previous one is answered.
const MIN_INTERVAL = 80
// The outline stays up through this many frames without a page (detection flickers).
const MISSES_TO_HIDE = 3
// A page whose corners moved less than this (share of the frame) is the same page:
// its outline glides there instead of jumping.
const FOLLOW = 0.08
// Corners moving less than this between frames count as holding steady...
const STEADY_MOVE = 0.02
// ...and this long (ms) of holding steady is a steady page.
const STEADY_MS = 900

export type LiveDetection = {
  /** The page outline in 0..1 video coordinates, smoothed, or null. */
  quad: Quad | null
  /** How long the page has held steady, 0..1 (1 = steady enough to capture). */
  steady: number
}

/** The largest distance any corner moved between two quads. */
export function maxCornerMove(a: Quad, b: Quad) {
  return Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)))
}

const blend = (a: Quad, b: Quad, t: number) => a.map((p, i) => ({ x: p.x + (b[i].x - p.x) * t, y: p.y + (b[i].y - p.y) * t })) as Quad

const NONE: LiveDetection = { quad: null, steady: 0 }

/**
 * Finds the page in the live camera picture, in a Web Worker so the preview
 * stays smooth. Returns its outline and how steadily it is being held.
 */
export function useLiveDetection(video: RefObject<HTMLVideoElement | null>, active: boolean): LiveDetection {
  const [state, setState] = useState<LiveDetection>(NONE)

  useEffect(() => {
    if (!active) return
    let worker: Worker
    try {
      worker = new Worker(new URL('../../lib/scan/detect.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      return
    }
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    let stopped = false
    let waiting = false
    let raf = 0
    let lastSent = 0
    let shown: Quad | null = null
    let previous: Quad | null = null
    let misses = 0
    let steadySince = 0

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const v = video.current
      if (waiting || now - lastSent < MIN_INTERVAL || !v || v.readyState < 2 || !v.videoWidth) return
      lastSent = now
      waiting = true
      const scale = Math.min(1, FRAME_SIDE / Math.max(v.videoWidth, v.videoHeight))
      canvas.width = Math.round(v.videoWidth * scale)
      canvas.height = Math.round(v.videoHeight * scale)
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
      createImageBitmap(canvas)
        .then((frame) => {
          if (stopped) frame.close()
          else worker.postMessage({ frame }, [frame])
        })
        .catch(() => {
          waiting = false
        })
    }

    worker.onmessage = (event: MessageEvent<{ quad: Quad | null }>) => {
      waiting = false
      if (stopped) return
      const { quad } = event.data
      const now = performance.now()
      if (!quad) {
        misses++
        previous = null
        if (misses >= MISSES_TO_HIDE) shown = null
      } else {
        misses = 0
        if (!previous || maxCornerMove(quad, previous) > STEADY_MOVE) steadySince = now
        previous = quad
        shown = shown && maxCornerMove(quad, shown) < FOLLOW ? blend(shown, quad, 0.5) : quad
      }
      setState({ quad: shown, steady: shown && previous ? Math.min(1, (now - steadySince) / STEADY_MS) : 0 })
    }
    // No worker support (or it crashed): the camera simply works without the outline.
    worker.onerror = () => {
      stopped = true
      cancelAnimationFrame(raf)
      setState(NONE)
    }

    raf = requestAnimationFrame(tick)
    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      worker.terminate()
      setState(NONE)
    }
  }, [active, video])

  return state
}
