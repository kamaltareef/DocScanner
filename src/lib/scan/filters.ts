export type ScanFilter = 'enhanced' | 'original' | 'gray' | 'bw'

export const SCAN_FILTERS: ScanFilter[] = ['enhanced', 'original', 'gray', 'bw']

// The paper brightness is estimated on a grid this many times smaller than the image.
const BG_CELL = 16
// A cell counts as paper if it's at least this bright compared with the paper near it.
const BG_KEEP = 0.6

/**
 * Estimates how bright the paper is around every pixel, so shadows and uneven
 * light can be removed. Takes the brightest value in each cell (paper, not ink),
 * smooths the grid, and returns a lookup that interpolates between cells.
 */
function paperBrightness(lum: Float32Array, w: number, h: number) {
  const gw = Math.ceil(w / BG_CELL)
  const gh = Math.ceil(h / BG_CELL)
  let grid = new Float32Array(gw * gh)
  for (let y = 0; y < h; y++) {
    const gy = (y / BG_CELL) | 0
    for (let x = 0; x < w; x++) {
      const gi = gy * gw + ((x / BG_CELL) | 0)
      const v = lum[y * w + x]
      if (v > grid[gi]) grid[gi] = v
    }
  }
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
  let valid = grid.map((v, i) => (v >= near[i] * BG_KEEP ? 1 : 0))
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
 * Per-channel multipliers that turn the paper neutral white (e.g. beige paper
 * or warm indoor light). Samples a grid of pixels that are close to paper brightness.
 */
function whiteBalance(d: Uint8ClampedArray, lum: Float32Array, w: number, h: number, paper: (x: number, y: number) => number) {
  const sum = [0, 0, 0]
  let lumSum = 0
  for (let y = 0; y < h; y += 4) {
    for (let x = 0; x < w; x += 4) {
      const i = y * w + x
      if (lum[i] < PAPER * 0.9) continue
      const gain = PAPER / paper(x, y)
      for (let ch = 0; ch < 3; ch++) sum[ch] += d[i * 4 + ch] * gain
      lumSum += lum[i]
    }
  }
  return sum.map((s) => (s > 0 ? lumSum / s : 1))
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
 * Applies a scan filter to the (already straightened) page in place. Every
 * filter except "original" runs the same enhancement pipeline:
 *
 * 1. Illumination: divide out the estimated paper brightness, which removes
 *    shadows and uneven light and makes the paper evenly white.
 * 2. Contrast: stretch the darkest ink to black and the paper to white.
 * 3. Either sharpen (unsharp mask) for "enhanced" and "gray", or apply an
 *    adaptive threshold for "bw".
 */
export function applyFilter(canvas: HTMLCanvasElement, filter: ScanFilter) {
  if (filter === 'original') return
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const { width: w, height: h } = canvas
  const image = ctx.getImageData(0, 0, w, h)
  const d = image.data

  const lum = new Float32Array(w * h)
  for (let i = 0; i < lum.length; i++) lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]

  // 1. Illumination.
  const paper = paperBrightness(lum, w, h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) lum[y * w + x] *= PAPER / paper(x, y)
  }

  // 2. Contrast.
  const { lo, scale } = stretchRange(lum)

  if (filter === 'bw') {
    for (let i = 0; i < lum.length; i++) lum[i] = clamp((lum[i] - lo) * scale)
    adaptiveThreshold(lum, w, h, d)
  } else {
    // 3. Sharpen: add back the difference from a blurred copy, so text edges get crisper.
    const blurred = boxMean(lum, w, h, 2)
    const balance = filter === 'enhanced' ? whiteBalance(d, lum, w, h, paper) : [1, 1, 1]
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        const o = i * 4
        const detail = SHARPEN * (lum[i] - blurred[i])
        if (filter === 'gray') {
          const v = clamp((lum[i] + detail - lo) * scale)
          d[o] = d[o + 1] = d[o + 2] = v > 240 ? 255 : v
        } else {
          // Enhanced keeps colour: the same light correction, stretch and sharpening per
          // channel, plus white balance so the paper comes out white rather than tinted.
          const gain = PAPER / paper(x, y)
          for (let ch = 0; ch < 3; ch++) {
            const v = clamp((d[o + ch] * gain * balance[ch] + detail - lo) * scale)
            d[o + ch] = v > 240 ? 255 : v
          }
        }
      }
    }
  }
  ctx.putImageData(image, 0, 0)
}
