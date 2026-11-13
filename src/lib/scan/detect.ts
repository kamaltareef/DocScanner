import { polygonArea, sortCorners, type Point, type Quad } from './geometry'
import { refineQuad } from './refine'

// Detection runs on a small copy of the photo: fast, and blurs text away.
const DETECT_SIZE = 360

type Gray = { data: Float32Array; w: number; h: number }

function toGray(source: CanvasImageSource, width: number, height: number): Gray {
  const scale = DETECT_SIZE / Math.max(width, height)
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, w, h)
  const rgba = ctx.getImageData(0, 0, w, h).data
  const data = new Float32Array(w * h)
  for (let i = 0; i < data.length; i++) {
    data[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]
  }
  return { data, w, h }
}

/** Separable box blur; two passes look close to a Gaussian blur. */
function blur({ data, w, h }: Gray, radius: number): Gray {
  let src = data
  for (let pass = 0; pass < 2; pass++) {
    const tmp = new Float32Array(w * h)
    const out = new Float32Array(w * h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0
        let n = 0
        for (let k = -radius; k <= radius; k++) {
          const xx = x + k
          if (xx >= 0 && xx < w) {
            sum += src[y * w + xx]
            n++
          }
        }
        tmp[y * w + x] = sum / n
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0
        let n = 0
        for (let k = -radius; k <= radius; k++) {
          const yy = y + k
          if (yy >= 0 && yy < h) {
            sum += tmp[yy * w + x]
            n++
          }
        }
        out[y * w + x] = sum / n
      }
    }
    src = out
  }
  return { data: src, w, h }
}

/** Otsu's method: the threshold that best splits values into two groups. */
function otsu(values: Float32Array, max: number) {
  const bins = 256
  const hist = new Float64Array(bins)
  for (const v of values) hist[Math.min(bins - 1, Math.floor((v / max) * (bins - 1)))]++
  let total = 0
  let sumAll = 0
  for (let i = 0; i < bins; i++) {
    total += hist[i]
    sumAll += i * hist[i]
  }
  let best = 0
  let bestVar = -1
  let wB = 0
  let sumB = 0
  for (let i = 0; i < bins; i++) {
    wB += hist[i]
    if (wB === 0) continue
    const wF = total - wB
    if (wF === 0) break
    sumB += i * hist[i]
    const mB = sumB / wB
    const mF = (sumAll - sumB) / wF
    const between = wB * wF * (mB - mF) ** 2
    if (between > bestVar) {
      bestVar = between
      best = i
    }
  }
  return ((best + 0.5) / (bins - 1)) * max
}

/** Pixels connected to the seed (4-neighbours) where mask is 1. */
function floodFill(mask: Uint8Array, w: number, h: number, seed: number) {
  const region = new Uint8Array(w * h)
  if (!mask[seed]) return { region, area: 0 }
  const stack = new Int32Array(w * h)
  let top = 0
  stack[top++] = seed
  region[seed] = 1
  let area = 0
  while (top > 0) {
    const i = stack[--top]
    area++
    const x = i % w
    const y = (i - x) / w
    const visit = (j: number) => {
      if (mask[j] && !region[j]) {
        region[j] = 1
        stack[top++] = j
      }
    }
    if (x > 0) visit(i - 1)
    if (x < w - 1) visit(i + 1)
    if (y > 0) visit(i - w)
    if (y < h - 1) visit(i + w)
  }
  return { region, area }
}

/** Nearest pixel to (cx, cy) where mask is 1, searching a small square around it. */
function nearestSeed(mask: Uint8Array, w: number, h: number, cx: number, cy: number) {
  const maxR = Math.floor(Math.min(w, h) / 10)
  for (let r = 0; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
        const x = cx + dx
        const y = cy + dy
        if (x < 0 || y < 0 || x >= w || y >= h) continue
        if (mask[y * w + x]) return y * w + x
      }
    }
  }
  return -1
}

/**
 * Adds enclosed holes to the region (text and pictures on the page leave holes
 * in a "light paper" region). Returns the new area.
 */
function fillHoles(region: Uint8Array, w: number, h: number) {
  const outside = new Uint8Array(w * h)
  const stack = new Int32Array(w * h)
  let top = 0
  const push = (i: number) => {
    if (!region[i] && !outside[i]) {
      outside[i] = 1
      stack[top++] = i
    }
  }
  for (let x = 0; x < w; x++) {
    push(x)
    push((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    push(y * w)
    push(y * w + w - 1)
  }
  while (top > 0) {
    const i = stack[--top]
    const x = i % w
    if (x > 0) push(i - 1)
    if (x < w - 1) push(i + 1)
    if (i >= w) push(i - w)
    if (i < w * (h - 1)) push(i + w)
  }
  let area = 0
  for (let i = 0; i < region.length; i++) {
    if (!outside[i]) region[i] = 1
    area += region[i]
  }
  return area
}

function convexHull(points: Point[]) {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: Point[] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: Point[] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
    upper.push(p)
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1))
}

/** The four hull points that enclose the largest area. */
function largestQuad(hull: Point[]): Point[] | null {
  let pts = hull
  if (pts.length > 120) pts = pts.filter((_, i) => i % Math.ceil(pts.length / 120) === 0)
  const n = pts.length
  if (n < 4) return null
  const tri = (a: Point, b: Point, c: Point) => Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2
  let best: Point[] | null = null
  let bestArea = 0
  // Treat each pair (i, j) as a diagonal and take the farthest point on each side.
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      let k = -1
      let kArea = 0
      for (let m = i + 1; m < j; m++) {
        const a = tri(pts[i], pts[m], pts[j])
        if (a > kArea) {
          kArea = a
          k = m
        }
      }
      let l = -1
      let lArea = 0
      for (let m = j + 1; m < i + n; m++) {
        const a = tri(pts[i], pts[m % n], pts[j])
        if (a > lArea) {
          lArea = a
          l = m % n
        }
      }
      if (k >= 0 && l >= 0 && kArea + lArea > bestArea) {
        bestArea = kArea + lArea
        best = [pts[i], pts[k], pts[j], pts[l]]
      }
    }
  }
  return best
}

// Hull vertices closer than this (detection pixels) to the line through their
// neighbours are dropped, leaving the polygon's real sides.
const SIMPLIFY_DIST = 1.5
// The quad from the four longest sides may be at most this much larger than the
// shape: more means the "sides" were not the page's sides.
const MAX_SIDE_QUAD_GROWTH = 1.12

/** The hull with nearly straight runs of vertices merged into single sides. */
function simplifyHull(hull: Point[]) {
  const pts = [...hull]
  const offLine = (a: Point, p: Point, b: Point) =>
    Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / (Math.hypot(b.x - a.x, b.y - a.y) || 1)
  for (let changed = true; changed && pts.length > 4; ) {
    changed = false
    let best = -1
    let bestDist = SIMPLIFY_DIST
    for (let i = 0; i < pts.length; i++) {
      const d = offLine(pts[(i + pts.length - 1) % pts.length], pts[i], pts[(i + 1) % pts.length])
      if (d < bestDist) {
        bestDist = d
        best = i
      }
    }
    if (best >= 0) {
      pts.splice(best, 1)
      changed = true
    }
  }
  return pts
}

/**
 * Corners where the four longest straight sides of the hull meet. A page with
 * a folded or torn corner has a short fifth side there; ignoring it and
 * extending the real sides puts the corner where the page's corner would be.
 */
function quadFromSides(hull: Point[], w: number, h: number): Point[] | null {
  const pts = simplifyHull(hull)
  if (pts.length < 4) return null
  const sides = pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length], i }))
  const longest = [...sides]
    .sort((s, t) => Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) - Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y))
    .slice(0, 4)
    .sort((s, t) => s.i - t.i)
  const corners: Point[] = []
  for (let k = 0; k < 4; k++) {
    const s = longest[k]
    const t = longest[(k + 1) % 4]
    const d1 = { x: s.b.x - s.a.x, y: s.b.y - s.a.y }
    const d2 = { x: t.b.x - t.a.x, y: t.b.y - t.a.y }
    const den = d1.x * d2.y - d1.y * d2.x
    if (Math.abs(den) < 1e-6) return null
    const u = ((t.a.x - s.a.x) * d2.y - (t.a.y - s.a.y) * d2.x) / den
    const p = { x: s.a.x + u * d1.x, y: s.a.y + u * d1.y }
    // A corner far outside the photo means two sides were nearly parallel neighbours.
    if (p.x < -0.05 * w || p.y < -0.05 * h || p.x > 1.05 * w || p.y > 1.05 * h) return null
    corners.push(p)
  }
  const area = polygonArea(corners)
  const hullArea = polygonArea(pts)
  if (area < hullArea * 0.98 || area > hullArea * MAX_SIDE_QUAD_GROWTH) return null
  return corners
}

type Candidate = { quad: Quad; score: number }

function evaluate(region: Uint8Array, area: number, w: number, h: number): Candidate | null {
  const fraction = area / (w * h)
  // A photographed page fills at least a fifth of the frame; smaller areas are usually a block of text.
  if (fraction < 0.2 || fraction > 0.97) return null

  // Outline points: the leftmost and rightmost pixel of every row, top and bottom of every column.
  const outline: Point[] = []
  let borderHits = 0
  for (let y = 0; y < h; y++) {
    let first = -1
    let last = -1
    for (let x = 0; x < w; x++) {
      if (region[y * w + x]) {
        if (first < 0) first = x
        last = x
      }
    }
    if (first >= 0) {
      outline.push({ x: first, y }, { x: last + 1, y })
      if (first === 0) borderHits++
      if (last === w - 1) borderHits++
    }
  }
  for (let x = 0; x < w; x++) {
    if (region[x]) borderHits++
    if (region[(h - 1) * w + x]) borderHits++
  }

  // Shadows and table areas run into a corner of the photo; a page almost never does.
  const corner = (x: number, y: number) => region[y * w + x]
  if (corner(0, 0) || corner(w - 1, 0) || corner(0, h - 1) || corner(w - 1, h - 1)) return null

  const hull = convexHull(outline)
  const corners = quadFromSides(hull, w, h) ?? largestQuad(hull)
  if (!corners) return null
  const quadArea = polygonArea(corners)
  // How well a quadrilateral fits the shape: a page fills its corners, a blob does not.
  const fill = area / quadArea
  const borderShare = borderHits / (2 * (w + h))
  if (fill < 0.8 || borderShare > 0.5) return null

  const quad = sortCorners(corners.map((p) => ({ x: Math.min(1, Math.max(0, p.x / w)), y: Math.min(1, Math.max(0, p.y / h)) })))
  // Prefer shapes that fill their corners, stay off the photo edges, and are large.
  return { quad, score: fill - borderShare + 0.25 * fraction }
}

/** Starting points for the region search: the centre first, then around it. */
const SEEDS: [number, number][] = [
  [0.5, 0.5],
  [0.38, 0.38],
  [0.62, 0.38],
  [0.62, 0.62],
  [0.38, 0.62],
]

/** Grows regions of the mask from each seed and scores them as page candidates. */
function regionCandidates(mask: Uint8Array, w: number, h: number, out: Candidate[]) {
  const seen = new Uint8Array(w * h)
  for (const [sx, sy] of SEEDS) {
    const seed = nearestSeed(mask, w, h, Math.floor(sx * w), Math.floor(sy * h))
    if (seed < 0 || seen[seed]) continue
    const { region } = floodFill(mask, w, h, seed)
    for (let i = 0; i < region.length; i++) if (region[i]) seen[i] = 1
    const area = fillHoles(region, w, h)
    const c = evaluate(region, area, w, h)
    if (c) out.push(c)
  }
}

/**
 * Finds the page in a photo. Looks for a page lighter or darker than the
 * background, and for an area enclosed by strong edges, then keeps the most
 * page-like result, then snaps its sides to the exact page edges in a larger
 * copy (see refineQuad; pass refine: false to skip, e.g. for a live preview).
 * Returns null when nothing page-shaped is found.
 */
export function detectDocument(
  source: CanvasImageSource,
  width: number,
  height: number,
  { refine = true }: { refine?: boolean } = {},
): Quad | null {
  const gray = blur(toGray(source, width, height), 2)
  const { w, h } = gray
  const candidates: Candidate[] = []

  // 1. Brightness: split into light and dark parts; the page is one of them.
  const t = otsu(gray.data, 255)
  const light = new Uint8Array(w * h)
  for (let i = 0; i < light.length; i++) light[i] = gray.data[i] > t ? 1 : 0
  regionCandidates(light, w, h, candidates)
  regionCandidates(
    light.map((v) => 1 - v),
    w,
    h,
    candidates,
  )

  // 2. Edges: areas that no strong edge crosses.
  const smooth = blur(gray, 2)
  const mag = new Float32Array(w * h)
  let maxMag = 1
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const d = smooth.data
      const gx = d[i - w + 1] + 2 * d[i + 1] + d[i + w + 1] - d[i - w - 1] - 2 * d[i - 1] - d[i + w - 1]
      const gy = d[i + w - 1] + 2 * d[i + w] + d[i + w + 1] - d[i - w - 1] - 2 * d[i - w] - d[i - w + 1]
      mag[i] = Math.hypot(gx, gy)
      if (mag[i] > maxMag) maxMag = mag[i]
    }
  }
  const otsuEdge = otsu(mag, maxMag)
  // A page edge in shadow is much weaker than printed text, so also try lower thresholds.
  for (const edgeT of [otsuEdge, otsuEdge * 0.5, otsuEdge * 0.25]) {
    const open = new Uint8Array(w * h).fill(1)
    // Thicken edges by one pixel so small gaps in the outline don't leak.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (mag[y * w + x] <= edgeT) continue
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const yy = y + dy
            const xx = x + dx
            if (yy >= 0 && yy < h && xx >= 0 && xx < w) open[yy * w + xx] = 0
          }
        }
      }
    }
    regionCandidates(open, w, h, candidates)
  }

  if (candidates.length === 0) return null
  const best = candidates.reduce((a, b) => (b.score > a.score ? b : a)).quad
  return refine ? refineQuad(source, width, height, best) : best
}
