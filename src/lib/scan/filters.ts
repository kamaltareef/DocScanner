export type ScanFilter = 'enhanced' | 'original' | 'gray' | 'bw'

export const SCAN_FILTERS: ScanFilter[] = ['enhanced', 'original', 'gray', 'bw']

// The paper brightness is estimated on a grid this many times smaller than the image.
const BG_CELL = 16
// A cell counts as paper if it's at least this bright compared with the paper near it.
const BG_KEEP = 0.6
// Printed fills (a grey table header, a shaded box): neighbouring cells that
// differ by less than this share are the same smooth surface (a shadow fades
// by far less per cell); a fill is a smooth area at least this much darker
// than the cells around its edge, and no bigger than this share of the page.
const FILL_EDGE = 0.06
const FILL_DARKER = 0.92
const FILL_MAX_SHARE = 0.3

/** The page as a grid of cells, each holding its brightest pixel (paper, not ink). */
type Cells = { grid: Float32Array; gw: number; gh: number }

function cellMax(values: Float32Array, w: number, h: number): Cells {
  const gw = Math.ceil(w / BG_CELL)
  const gh = Math.ceil(h / BG_CELL)
  const grid = new Float32Array(gw * gh)
  for (let y = 0; y < h; y++) {
    const gy = (y / BG_CELL) | 0
    for (let x = 0; x < w; x++) {
      const gi = gy * gw + ((x / BG_CELL) | 0)
      const v = values[y * w + x]
      if (v > grid[gi]) grid[gi] = v
    }
  }
  return { grid, gw, gh }
}

/**
 * Cells of one channel that lie in a darker area with a sharp edge: the
 * surface splits into smooth areas wherever neighbouring cells jump, and an
 * area clearly darker than what surrounds its edge is marked.
 */
function darkPlateaus({ grid, gw, gh }: Cells) {
  const n = gw * gh
  const region = new Int32Array(n).fill(-1)
  const marked = new Uint8Array(n)
  const stack = new Int32Array(n)
  const members: number[] = []
  let id = 0
  for (let start = 0; start < n; start++) {
    if (region[start] >= 0) continue
    members.length = 0
    let top = 0
    stack[top++] = start
    region[start] = id
    while (top > 0) {
      const i = stack[--top]
      members.push(i)
      const x = i % gw
      const near = [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, i - gw, i + gw]
      for (const j of near) {
        if (j < 0 || j >= n || region[j] >= 0) continue
        if (Math.abs(grid[i] - grid[j]) > FILL_EDGE * Math.max(grid[i], grid[j])) continue
        region[j] = id
        stack[top++] = j
      }
    }
    if (members.length <= n * FILL_MAX_SHARE) {
      let inside = 0
      let edge = 0
      let edgeCount = 0
      for (const i of members) {
        inside += grid[i]
        const x = i % gw
        const near = [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, i - gw, i + gw]
        for (const j of near) {
          if (j < 0 || j >= n || region[j] === id) continue
          edge += grid[j]
          edgeCount++
        }
      }
      if (edgeCount && inside / members.length < FILL_DARKER * (edge / edgeCount)) for (const i of members) marked[i] = 1
    }
    id++
  }
  return marked
}

/**
 * Cells covered by a printed fill rather than lit paper: darker areas with a
 * sharp edge in all three colour channels. A shadow fades gradually, and a
 * stain (brown, yellow) barely changes the red channel, so neither is marked
 * and both are still evened out; a grey or coloured fill keeps its tone.
 */
function printedFills(cells: Cells[]) {
  const marks = cells.map(darkPlateaus)
  return marks[0].map((v, i) => (v && marks.every((m) => m[i]) ? 1 : 0))
}

/**
 * Estimates how bright the paper is around every pixel (one channel), so
 * shadows and uneven light can be removed. Works from the cell grid (cellMax),
 * leaves out printed fills, smooths the grid, and returns a lookup that
 * interpolates between cells.
 */
function paperBrightness(cells: Cells, fills: Uint8Array) {
  const { gw, gh } = cells
  let grid = cells.grid.slice()
  // Cells inside a large dark area (a photo, a coloured box) hold no paper at all.
  // Shadows fade gradually, but those are much darker than the brightest cell
  // nearby: drop them and fill them in from the paper around them.
  const reach = Math.max(2, Math.round(Math.max(gw, gh) / 6))
  const near = new Float32Array(gw * gh)
  const rowMax = new Float32Array(gw * gh)
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      let m = 0
      for (let k = Math.max(0, x - reach); k <= Math.min(gw - 1, x + reach); k++) m = Math.max(m, grid[y * gw + k])
      rowMax[y * gw + x] = m
    }
  }
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      let m = 0
      for (let k = Math.max(0, y - reach); k <= Math.min(gh - 1, y + reach); k++) m = Math.max(m, rowMax[k * gw + x])
      near[y * gw + x] = m
    }
  }
  let valid = grid.map((v, i) => (v >= near[i] * BG_KEEP && !fills[i] ? 1 : 0))
  for (let missing = valid.indexOf(0) >= 0; missing; ) {
    missing = false
    const nextValid = valid.slice()
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x
        if (valid[i]) continue
        let sum = 0
        let n = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const yy = y + dy
            const xx = x + dx
            if (yy >= 0 && yy < gh && xx >= 0 && xx < gw && valid[yy * gw + xx]) {
              sum += grid[yy * gw + xx]
              n++
            }
          }
        }
        if (n) {
          grid[i] = sum / n
          nextValid[i] = 1
        } else missing = true
      }
    }
    valid = nextValid
  }

  // Smooth with a few 3×3 averaging passes so cells full of ink borrow from neighbours.
  for (let pass = 0; pass < 3; pass++) {
    const next = new Float32Array(gw * gh)
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        let sum = 0
        let n = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const yy = y + dy
            const xx = x + dx
            if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) {
              sum += grid[yy * gw + xx]
              n++
            }
          }
        }
        next[y * gw + x] = sum / n
      }
    }
    grid = next
  }
  return (x: number, y: number) => {
    const fx = Math.min(gw - 1, Math.max(0, x / BG_CELL - 0.5))
    const fy = Math.min(gh - 1, Math.max(0, y / BG_CELL - 0.5))
    const x0 = fx | 0
    const y0 = fy | 0
    const x1 = Math.min(gw - 1, x0 + 1)
    const y1 = Math.min(gh - 1, y0 + 1)
    const tx = fx - x0
    const ty = fy - y0
    const top = grid[y0 * gw + x0] * (1 - tx) + grid[y0 * gw + x1] * tx
    const bottom = grid[y1 * gw + x0] * (1 - tx) + grid[y1 * gw + x1] * tx
    return Math.max(1, top * (1 - ty) + bottom * ty)
  }
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)

// Brightness the paper is normalised to before the contrast stretch.
const PAPER = 245
// Paper whitening: pixels this bright compared with the paper around them
// start fading to white, and are fully white at the upper value. Leftover
// stains and paper texture sit above 0.84; light grey table shading (about
// 0.75) and ink sit below the start, so they keep their tone.
const WHITEN_FROM = 0.8
const WHITEN_TO = 0.9
// Pixels with more colour than this (spread between channels, as a share of
// paper brightness) are whitened less, and not at all at twice this.
const WHITEN_MAX_TINT = 0.1
// Border cleanup: background left along the page's edges (a curled or rounded
// corner, a lifted edge, a slightly loose crop) is cleared to paper. It is
// searched within this share of the page from each edge, and further into
// the corners, where a curled corner leaves a larger triangle.
const BORDER_BAND = 0.03
const BORDER_CORNER = 0.14
// Not paper: darker than this share of paper brightness, or more coloured than
// this (spread between channels, as a share of paper brightness).
const BORDER_DARK = 0.75
const BORDER_TINT = 0.15
// Colour cleanup in "enhanced": pixels with less colour than the lower value
// (spread between channels, 0..255) become grey, fading in to full colour at
// the upper one. That removes coloured fringes around black text (lens and
// JPEG artefacts) and faint colour noise, while pens, stamps and logos,
// which are far more coloured, keep their colour.
const CHROMA_FROM = 18
const CHROMA_TO = 40
// Ink deepening: tones darker than this (0..255) are pulled down on a smooth
// curve, so text prints solid black instead of dark grey, while edges stay
// soft and lighter tones (grey fills, the paper) are untouched.
const INK_DEEPEN = 140
const INK_DEEPEN_POWER = 0.6
// Ink for straightening the text: darker than this share of paper brightness.
const TILT_INK = 0.6
// Deskew: text lines tilted up to this many degrees are straightened, if the
// tilt is at least DESKEW_MIN and the lines line up clearly better (DESKEW_GAIN).
const DESKEW_MAX = 4
const DESKEW_MIN = 0.2
const DESKEW_GAIN = 1.08
// Angles scoring within this share of the best count as equally good.
const DESKEW_FLAT = 0.002
// Unsharp mask strength for the enhanced and grayscale filters.
const SHARPEN = 0.6
// Adaptive threshold: how much darker than its neighbourhood a pixel must be to
// count as ink, and the width of the soft edge around that threshold.
const ADAPTIVE_C = 15
const ADAPTIVE_RAMP = 10
// Pixels darker than this are always ink, so bold text and pictures don't hollow out.
const SOLID_INK = 60

/** Mean of the (2r+1)×(2r+1) square around every pixel, with running sums so any radius costs the same. */
function boxMean(src: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const row = y * w
    let sum = 0
    for (let x = 0; x <= Math.min(r, w - 1); x++) sum += src[row + x]
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1)
      if (x + r + 1 < w) sum += src[row + x + r + 1]
      if (x - r >= 0) sum -= src[row + x - r]
    }
  }
  const out = new Float32Array(w * h)
  for (let x = 0; x < w; x++) {
    let sum = 0
    for (let y = 0; y <= Math.min(r, h - 1); y++) sum += tmp[y * w + x]
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / (Math.min(h - 1, y + r) - Math.max(0, y - r) + 1)
      if (y + r + 1 < h) sum += tmp[(y + r + 1) * w + x]
      if (y - r >= 0) sum -= tmp[(y - r) * w + x]
    }
  }
  return out
}

/**
 * The brightness range to stretch to full black–white: the darkest ink
 * (1st percentile) and the paper (95th percentile), kept apart so a blank
 * page doesn't turn its paper grain into noise.
 */
function stretchRange(lum: Float32Array) {
  const hist = new Uint32Array(256)
  for (const v of lum) hist[clamp(Math.round(v))]++
  const at = (fraction: number) => {
    const target = lum.length * fraction
    let count = 0
    for (let i = 0; i < 256; i++) {
      count += hist[i]
      if (count >= target) return i
    }
    return 255
  }
  const lo = Math.min(at(0.01), 96)
  const hi = Math.max(at(0.95), 200)
  return { lo, scale: 255 / (hi - lo) }
}

/**
 * Adaptive threshold: a pixel is ink when it is clearly darker than the mean
 * of its neighbourhood, which copes with any shading left on the page. Writes
 * black-and-white pixels into the RGBA data.
 */
function adaptiveThreshold(lum: Float32Array, w: number, h: number, d: Uint8ClampedArray) {
  // A light blur first so paper grain and sensor noise don't turn into specks.
  const smooth = boxMean(lum, w, h, 1)
  // The neighbourhood is about 1/40 of the page: several text lines tall.
  const r = Math.max(7, Math.round(Math.max(w, h) / 80))
  const mean = boxMean(smooth, w, h, r)
  for (let i = 0; i < lum.length; i++) {
    const t = mean[i] - ADAPTIVE_C
    const local = ((smooth[i] - t) / ADAPTIVE_RAMP + 0.5) * 255
    const solid = ((smooth[i] - SOLID_INK) / 40) * 255
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = clamp(Math.min(local, solid))
  }
}

/**
 * Clears background that runs in from the page's edges (outside the page but
 * inside the crop) to paper. Starts from every edge pixel that is clearly not
 * paper and spreads through connected non-paper pixels, but only within a
 * narrow band along the edges (wider in the corners), so text and pictures
 * on the page, which don't touch its edge, are never reached.
 */
function clearBorderBackground(channels: Float32Array[], lum: Float32Array, w: number, h: number) {
  const band = Math.max(3, Math.round(Math.min(w, h) * BORDER_BAND))
  const corner = Math.round(Math.min(w, h) * BORDER_CORNER)
  const [r, g, b] = channels
  const inZone = (x: number, y: number) => {
    const dx = Math.min(x, w - 1 - x)
    const dy = Math.min(y, h - 1 - y)
    return dx < band || dy < band || (dx < corner && dy < corner)
  }
  const notPaper = (i: number) =>
    lum[i] < PAPER * BORDER_DARK || Math.max(r[i], g[i], b[i]) - Math.min(r[i], g[i], b[i]) > PAPER * BORDER_TINT
  const cleared = new Uint8Array(w * h)
  const stack = new Int32Array(w * h)
  let top = 0
  const push = (x: number, y: number) => {
    const i = y * w + x
    if (cleared[i] || !inZone(x, y) || !notPaper(i)) return
    cleared[i] = 1
    stack[top++] = i
  }
  for (let x = 0; x < w; x++) {
    push(x, 0)
    push(x, h - 1)
  }
  for (let y = 0; y < h; y++) {
    push(0, y)
    push(w - 1, y)
  }
  while (top > 0) {
    const i = stack[--top]
    const x = i % w
    const y = (i - x) / w
    if (x > 0) push(x - 1, y)
    if (x < w - 1) push(x + 1, y)
    if (y > 0) push(x, y - 1)
    if (y < h - 1) push(x, y + 1)
  }
  for (let i = 0; i < w * h; i++) {
    if (!cleared[i]) continue
    lum[i] = PAPER
    r[i] = g[i] = b[i] = PAPER
  }
}

/** Pulls dark tones down to black on a smooth curve (see INK_DEEPEN). */
const deepen = (v: number) => (v < INK_DEEPEN ? v * (v / INK_DEEPEN) ** INK_DEEPEN_POWER : v)

/**
 * The tilt of the text lines in degrees (positive: lines fall to the right),
 * or 0 when there is no clear tilt. Tries angles and keeps the one where the
 * ink, summed along each line, gives the sharpest pattern of full rows (text)
 * and empty rows (the gaps between lines).
 */
function textTilt(ink: Float32Array, w: number, h: number) {
  // Every row, but only every few columns: thinning rows instead would make
  // the level angle look best just because it lines the samples up.
  const step = Math.max(1, Math.ceil(Math.max(w, h) / 900))
  const xs: number[] = []
  const ys: number[] = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x += step) {
      if (ink[y * w + x] > 0.5) {
        xs.push(x)
        ys.push(y)
      }
    }
  }
  if (xs.length < 500) return 0
  const margin = Math.ceil(w * Math.tan((DESKEW_MAX * Math.PI) / 180))
  const rows = new Float64Array(h + 2 * margin + 2)
  const score = (deg: number) => {
    const t = Math.tan((deg * Math.PI) / 180)
    rows.fill(0)
    // Each point is shared between the two nearest rows, so rounding favours no angle.
    for (let k = 0; k < xs.length; k++) {
      const pos = ys[k] - xs[k] * t + margin
      const row = Math.floor(pos)
      const f = pos - row
      rows[row] += 1 - f
      rows[row + 1] += f
    }
    let sum = 0
    for (const r of rows) sum += r * r
    return sum
  }
  let best = 0
  let bestScore = score(0)
  let total = 0
  let count = 0
  for (let deg = -DESKEW_MAX; deg <= DESKEW_MAX + 1e-9; deg += 0.25) {
    const v = score(deg)
    total += v
    count++
    if (v > bestScore) {
      bestScore = v
      best = deg
    }
  }
  const fine: [number, number][] = []
  for (let k = -5; k <= 5; k++) {
    const deg = Math.round((best + k * 0.05) * 100) / 100
    fine.push([deg, score(deg)])
  }
  for (const [, v] of fine) bestScore = Math.max(bestScore, v)
  if (bestScore < (total / count) * DESKEW_GAIN) return 0
  // The top is often flat over a few tenths of a degree; of the angles that are
  // practically as good, take the one closest to level, so a straight page stays as it is.
  const level = Math.abs(best) <= 0.25 ? [...fine, [0, score(0)] as [number, number]] : fine
  const chosen = level
    .filter(([, v]) => v >= bestScore * (1 - DESKEW_FLAT))
    .reduce((a, b) => (Math.abs(b[0]) < Math.abs(a[0]) ? b : a))[0]
  return Math.abs(chosen) < DESKEW_MIN ? 0 : chosen
}

/**
 * Applies a scan filter to the (already straightened) page in place. Every
 * filter except "original" runs the same enhancement pipeline:
 *
 * 1. Paper colour: estimate the paper's colour around every pixel, separately
 *    for red, green and blue, and divide it out. This removes shadows and
 *    uneven light, and also tinted light and stains (a water stain is just
 *    paper of a different colour there), while ink, much darker than the
 *    paper around it, keeps its colour.
 *    Then whatever is only slightly darker than the paper (what is left of a
 *    stain, paper grain) fades to white, so the page comes out clean, and
 *    background left along the page's edges is cleared.
 * 2. Contrast: stretch the darkest ink to black and the paper to white.
 * 3. Either sharpen (unsharp mask) and deepen the ink to solid black for
 *    "enhanced" and "gray", or apply an adaptive threshold for "bw".
 * 4. Measure how much the text lines are tilted. The caller straightens the
 *    page by cutting it from the photo again with that rotation (renderPage),
 *    which keeps it sharp; rotating the finished image would blur it.
 *
 * Returns the tilt in degrees (0 = level or no clear text lines).
 */
export function applyFilter(canvas: HTMLCanvasElement, filter: ScanFilter): number {
  if (filter === 'original') return 0
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const { width: w, height: h } = canvas
  const image = ctx.getImageData(0, 0, w, h)
  const d = image.data
  const n = w * h

  // 1. Paper colour, per channel (printed fills are left out of the paper estimate).
  const channels = [0, 1, 2].map((ch) => {
    const values = new Float32Array(n)
    for (let i = 0; i < n; i++) values[i] = d[i * 4 + ch]
    return values
  })
  const cells = channels.map((values) => cellMax(values, w, h))
  const fills = printedFills(cells)
  channels.forEach((values, ch) => {
    const paper = paperBrightness(cells[ch], fills)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) values[y * w + x] *= PAPER / paper(x, y)
    }
  })
  const [r, g, b] = channels
  const lum = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    lum[i] = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i]
    // Paper whitening: what is only a little darker than paper (stain remains,
    // grain, faint show-through) becomes paper, on a smooth curve.
    const t = Math.min(1, Math.max(0, (lum[i] / PAPER - WHITEN_FROM) / (WHITEN_TO - WHITEN_FROM)))
    // Light but clearly coloured marks (highlighter, pastel boxes) stay; after the
    // paper colour is divided out, stain remains are close to grey.
    const sat = (Math.max(r[i], g[i], b[i]) - Math.min(r[i], g[i], b[i])) / PAPER
    const keep = Math.min(1, Math.max(0, (sat - WHITEN_MAX_TINT) / WHITEN_MAX_TINT))
    const k = t * t * (3 - 2 * t) * (1 - keep)
    if (k === 0) continue
    lum[i] += (PAPER - lum[i]) * k
    for (const values of channels) values[i] += (PAPER - values[i]) * k
  }
  clearBorderBackground(channels, lum, w, h)

  // 2. Contrast.
  const { lo, scale } = stretchRange(lum)

  // Ink for measuring the text's tilt (step 4), taken before the tones change.
  const ink = new Float32Array(n)
  for (let i = 0; i < n; i++) ink[i] = lum[i] < PAPER * TILT_INK ? 1 : 0

  if (filter === 'bw') {
    for (let i = 0; i < n; i++) lum[i] = clamp((lum[i] - lo) * scale)
    adaptiveThreshold(lum, w, h, d)
  } else {
    // 3. Sharpen: add back the difference from a blurred copy, so text edges get crisper.
    const blurred = boxMean(lum, w, h, 2)
    for (let i = 0; i < n; i++) {
      const o = i * 4
      const detail = SHARPEN * (lum[i] - blurred[i])
      if (filter === 'gray') {
        const v = deepen(clamp((lum[i] + detail - lo) * scale))
        d[o] = d[o + 1] = d[o + 2] = v > 240 ? 255 : v
      } else {
        let max = 0
        let min = 255
        for (let ch = 0; ch < 3; ch++) {
          const v = deepen(clamp((channels[ch][i] + detail - lo) * scale))
          d[o + ch] = v > 240 ? 255 : v
          max = Math.max(max, d[o + ch])
          min = Math.min(min, d[o + ch])
        }
        // Colour cleanup: barely coloured pixels become grey (see CHROMA_FROM).
        const keep = Math.min(1, Math.max(0, (max - min - CHROMA_FROM) / (CHROMA_TO - CHROMA_FROM)))
        if (keep < 1) {
          const grey = 0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2]
          for (let ch = 0; ch < 3; ch++) d[o + ch] = grey + (d[o + ch] - grey) * keep
        }
      }
    }
  }
  ctx.putImageData(image, 0, 0)
  // 4. Tilt of the text lines.
  return textTilt(ink, w, h)
}
