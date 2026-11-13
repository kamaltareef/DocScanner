import { isValidQuad, type Point, type Quad } from './geometry'

// Refinement looks at the photo at this size: about 4× sharper than detection.
const WORK_SIZE = 1600
// Detection works at this size (see detect.ts); its error is about a pixel there.
const DETECT_SIZE = 360
// Points sampled along each edge, kept away from the corners (which may be bent).
const SAMPLES = 48
const EDGE_MARGIN = 0.1
// A brightness step weaker than this (0..255) is noise, not the page edge.
const MIN_STEP = 6
// RANSAC: rounds, and how far (in working pixels) a point may sit off the line.
const ROUNDS = 80
const INLIER_DIST = 1.5
// An edge is only replaced when this share of its samples lie on one straight line.
const MIN_INLIERS = 0.35
// A refined edge may turn at most this much from the detected one.
const MAX_TURN = (6 * Math.PI) / 180
// When both sides of a corner were found, the corner may move this share of the
// shorter side: enough to restore a folded corner, which detection cuts off.
const MAX_FOLD = 0.15

type Gray = { data: Float32Array; w: number; h: number }
/** A line through `p` with unit direction `d`. */
type Line = { p: Point; d: Point }

function toGray(source: CanvasImageSource, width: number, height: number): Gray {
  const scale = Math.min(1, WORK_SIZE / Math.max(width, height))
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, w, h)
  const rgba = ctx.getImageData(0, 0, w, h).data
  const lum = new Float32Array(w * h)
  for (let i = 0; i < lum.length; i++) lum[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]
  // A light 3×3 blur so paper grain doesn't look like an edge.
  const data = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0
      let n = 0
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy
        if (yy < 0 || yy >= h) continue
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx
          if (xx < 0 || xx >= w) continue
          sum += lum[yy * w + xx]
          n++
        }
      }
      data[y * w + x] = sum / n
    }
  }
  return { data, w, h }
}

/** Brightness at a fractional position, or NaN outside the image. */
function sample({ data, w, h }: Gray, x: number, y: number) {
  if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return NaN
  const x0 = Math.min(w - 2, x | 0)
  const y0 = Math.min(h - 2, y | 0)
  const tx = x - x0
  const ty = y - y0
  const i = y0 * w + x0
  const top = data[i] + (data[i + 1] - data[i]) * tx
  const bottom = data[i + w] + (data[i + w + 1] - data[i + w]) * tx
  return top + (bottom - top) * ty
}

/** Brightness change along the normal at every offset -r..r around p (central difference). */
function profile(gray: Gray, p: Point, n: Point, r: number) {
  const values: number[] = []
  for (let k = -r - 1; k <= r + 1; k++) values.push(sample(gray, p.x + k * n.x, p.y + k * n.y))
  const steps: number[] = []
  for (let k = 1; k < values.length - 1; k++) steps.push((values[k + 1] - values[k - 1]) / 2)
  return steps
}

const sub = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y })
const unit = (v: Point) => {
  const len = Math.hypot(v.x, v.y) || 1
  return { x: v.x / len, y: v.y / len }
}
const distToLine = (q: Point, { p, d }: Line) => Math.abs((q.x - p.x) * d.y - (q.y - p.y) * d.x)

/** Best straight line through the points, ignoring outliers (RANSAC, then least squares). */
function fitLine(points: Point[]): { line: Line; inliers: number } | null {
  if (points.length < 2) return null
  let best: Point[] = []
  // Deterministic pseudo-random pairs, so the same photo always gives the same result.
  let seed = 12345
  const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
  for (let round = 0; round < ROUNDS; round++) {
    const a = points[Math.floor(rand() * points.length)]
    const b = points[Math.floor(rand() * points.length)]
    if (a === b) continue
    const line = { p: a, d: unit(sub(b, a)) }
    const inliers = points.filter((q) => distToLine(q, line) < INLIER_DIST)
    if (inliers.length > best.length) best = inliers
  }
  if (best.length < 2) return null
  // Least squares (principal direction) through the inliers.
  const cx = best.reduce((s, q) => s + q.x, 0) / best.length
  const cy = best.reduce((s, q) => s + q.y, 0) / best.length
  let sxx = 0
  let sxy = 0
  let syy = 0
  for (const q of best) {
    sxx += (q.x - cx) ** 2
    sxy += (q.x - cx) * (q.y - cy)
    syy += (q.y - cy) ** 2
  }
  const angle = Math.atan2(2 * sxy, sxx - syy) / 2
  return { line: { p: { x: cx, y: cy }, d: { x: Math.cos(angle), y: Math.sin(angle) } }, inliers: best.length }
}

function intersect(l1: Line, l2: Line): Point | null {
  const den = l1.d.x * l2.d.y - l1.d.y * l2.d.x
  if (Math.abs(den) < 1e-6) return null
  const t = ((l2.p.x - l1.p.x) * l2.d.y - (l2.p.y - l1.p.y) * l2.d.x) / den
  return { x: l1.p.x + t * l1.d.x, y: l1.p.y + t * l1.d.y }
}

/**
 * Finds the exact page edge near each side of the detected quad. Detection
 * runs on a tiny image, so its corners can be several pixels off in the full
 * photo. This looks for the strongest brightness step across every side, fits
 * a straight line through those points, and puts each corner where two lines
 * meet. A folded or rounded corner doesn't pull the result inward, because the
 * corner comes from the straight sides. Sides it can't find stay as they were.
 */
export function refineQuad(source: CanvasImageSource, width: number, height: number, quad: Quad): Quad {
  const gray = toGray(source, width, height)
  const { w, h } = gray
  const corners = quad.map((p) => ({ x: p.x * w, y: p.y * h }))
  const center = {
    x: corners.reduce((s, p) => s + p.x, 0) / 4,
    y: corners.reduce((s, p) => s + p.y, 0) / 4,
  }
  // Search a few detection pixels either side of the detected edge.
  const reach = Math.max(4, Math.round((3 * Math.max(w, h)) / DETECT_SIZE))

  const lines: (Line & { found: boolean })[] = corners.map((a, i) => {
    const b = corners[(i + 1) % 4]
    const d = unit(sub(b, a))
    const detected = { p: a, d, found: false }
    let n = { x: -d.y, y: d.x }
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    if (n.x * (mid.x - center.x) + n.y * (mid.y - center.y) < 0) n = { x: -n.x, y: -n.y }

    const along = [...Array(SAMPLES).keys()].map((k) => {
      const t = EDGE_MARGIN + ((1 - 2 * EDGE_MARGIN) * k) / (SAMPLES - 1)
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
      return { p, steps: profile(gray, p, n, reach) }
    })

    // The page is either lighter or darker than the background all along a side:
    // take the direction most samples agree on, so text or shadows can't win.
    let votes = 0
    for (const { steps } of along) {
      let best = 0
      for (const s of steps) if (Math.abs(s) > Math.abs(best)) best = s
      if (Math.abs(best) >= MIN_STEP) votes += Math.sign(best)
    }
    const sign = votes >= 0 ? 1 : -1

    const points: Point[] = []
    for (const { p, steps } of along) {
      let k = -1
      for (let j = 0; j < steps.length; j++) {
        if (!(sign * steps[j] >= MIN_STEP)) continue
        if (k < 0 || sign * steps[j] > sign * steps[k]) k = j
      }
      if (k < 0) continue
      // Sub-pixel position: the peak of a parabola through the step and its neighbours.
      let offset = k - reach
      if (k > 0 && k < steps.length - 1) {
        const l = sign * steps[k - 1]
        const c = sign * steps[k]
        const r = sign * steps[k + 1]
        const den = l - 2 * c + r
        if (Number.isFinite(den) && den < 0) offset += (0.5 * (l - r)) / den
      }
      points.push({ x: p.x + offset * n.x, y: p.y + offset * n.y })
    }

    const fit = fitLine(points)
    if (!fit || fit.inliers < SAMPLES * MIN_INLIERS) return detected
    const turn = Math.acos(Math.min(1, Math.abs(fit.line.d.x * d.x + fit.line.d.y * d.y)))
    if (turn > MAX_TURN) return detected
    return { ...fit.line, found: true }
  })

  // Corner i sits between side i-1 (ending at it) and side i (starting at it).
  const sideLength = (i: number) => Math.hypot(corners[(i + 1) % 4].x - corners[i].x, corners[(i + 1) % 4].y - corners[i].y)
  const refined = corners.map((original, i) => {
    const before = lines[(i + 3) % 4]
    const after = lines[i]
    const p = intersect(before, after)
    const maxShift =
      before.found && after.found ? Math.max(reach * 3, MAX_FOLD * Math.min(sideLength((i + 3) % 4), sideLength(i))) : reach * 3
    if (!p || Math.hypot(p.x - original.x, p.y - original.y) > maxShift) return original
    return { x: Math.min(w, Math.max(0, p.x)), y: Math.min(h, Math.max(0, p.y)) }
  })
  const result = refined.map((p) => ({ x: p.x / w, y: p.y / h })) as Quad
  return isValidQuad(result) ? result : quad
}
