export type ScanFilter = 'enhanced' | 'document' | 'original' | 'gray' | 'bw'

export const SCAN_FILTERS: ScanFilter[] = ['enhanced', 'document', 'original', 'gray', 'bw']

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
// Paper whitening: pixels this bright compared with the paper around them
// start fading to white, and are fully white at the upper value. Leftover
// stains and paper texture sit above 0.8; grey table shading and ink sit well
// below 0.7, so they keep their tone.
const WHITEN_FROM = 0.72
const WHITEN_TO = 0.88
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
// Document look (see documentLook). Ink is a pixel darker than this share of
// its neighbourhood's brightness, with a soft edge this wide (0..255), which
// keeps letter edges smooth instead of jagged; anything darker than DOC_SOLID
// is always ink. Halfway between ink and paper keeps strokes their true width.
const DOC_INK_FRAC = 0.78
const DOC_INK_RAMP = 16
const DOC_SOLID = 70
// Specks: ink blobs smaller than this share of the page (and never darker than
// DOC_FAINT) are dirt or stain remains, not writing, and are removed; so are
// blobs of at most DOC_DUST pixels.
const DOC_SPECK = 3e-5
const DOC_FAINT = 110
const DOC_DUST = 2
// ...but only when isolated: a small faint letter has other ink this close (px).
const DOC_SPECK_GAP = 6
// Radius (px) of the area the tone under the ink is taken from.
const DOC_BASE_R = 4
// Background tones fade to pure white between these values (0..255).
const DOC_PAPER_FROM = 200
const DOC_PAPER_TO = 232
// Ink with less colour (spread between channels, 0..255) than the lower value
// prints black, fading in to its own colour at the upper one; that colour is
// made this much more vivid.
const DOC_INK_TINT = 45
const DOC_INK_TINT_TO = 70
const DOC_COLOR_BOOST = 1.35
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

const smoothstep = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/**
 * The "document" look: the page as if it had been made on a computer rather
 * than photographed. Every pixel is split into ink and what lies under it:
 *
 * - Ink (text, lines, pen) is found by local contrast with a soft edge, so
 *   letters come out solid with smooth edges. Ink with little colour prints
 *   pure black; coloured ink (pen, stamp) keeps a vivid, even colour.
 * - The tone under the ink is averaged from the surrounding non-ink pixels,
 *   so paper turns pure white and filled areas (a grey table header, a
 *   coloured logo) become even, without grain or blotches.
 *
 * Works on the already cleaned channels (0..PAPER) and writes RGBA into `d`.
 * Returns the ink mask (0..1), used to straighten the text afterwards.
 */
function documentLook(d: Uint8ClampedArray, channels: Float32Array[], lum: Float32Array, w: number, h: number, lo: number, scale: number) {
  const n = w * h
  const stretch = (src: Float32Array) => {
    const out = new Float32Array(n)
    for (let i = 0; i < n; i++) out[i] = clamp((src[i] - lo) * scale)
    return out
  }
  const L = stretch(lum)
  const C = channels.map(stretch)

  // Ink: clearly darker than the neighbourhood (a few text lines wide), or very dark.
  const smooth = boxMean(L, w, h, 1)
  const mean = boxMean(smooth, w, h, Math.max(7, Math.round(Math.max(w, h) / 80)))
  const ink = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const local = (mean[i] * DOC_INK_FRAC - smooth[i]) / DOC_INK_RAMP + 0.5
    const solid = (DOC_SOLID + 15 - smooth[i]) / 30
    ink[i] = Math.min(1, Math.max(0, local, solid))
  }

  removeSpecks(ink, smooth, w, h)

  // Tone under the ink: the average of the non-ink pixels around (normalised
  // convolution); deep inside thick ink, where there are none, it's paper.
  const notInk = ink.map((a) => 1 - a)
  const weight = boxMean(notInk, w, h, DOC_BASE_R)
  const base = C.map((ch) => {
    const masked = new Float32Array(n)
    for (let i = 0; i < n; i++) masked[i] = ch[i] * notInk[i]
    const sum = boxMean(masked, w, h, DOC_BASE_R)
    for (let i = 0; i < n; i++) sum[i] = weight[i] > 0.05 ? sum[i] / weight[i] : 255
    return sum
  })
  // The ink's own colour, averaged over the ink pixels nearby so it is even.
  const inkWeight = boxMean(ink, w, h, 1)
  const inkColor = C.map((ch) => {
    const masked = new Float32Array(n)
    for (let i = 0; i < n; i++) masked[i] = ch[i] * ink[i]
    const sum = boxMean(masked, w, h, 1)
    for (let i = 0; i < n; i++) sum[i] = inkWeight[i] > 0.05 ? sum[i] / inkWeight[i] : 0
    return sum
  })

  const bg = [0, 0, 0]
  const fg = [0, 0, 0]
  for (let i = 0; i < n; i++) {
    // Background: light tones become white, faint colour becomes grey.
    for (let ch = 0; ch < 3; ch++) bg[ch] = base[ch][i]
    const bgLum = 0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2]
    const bgKeep = smoothstep(CHROMA_FROM, CHROMA_TO, Math.max(...bg) - Math.min(...bg))
    const white = smoothstep(DOC_PAPER_FROM, DOC_PAPER_TO, bgLum)
    for (let ch = 0; ch < 3; ch++) bg[ch] = bgLum + (bg[ch] - bgLum) * bgKeep + (255 - bgLum) * white

    // Ink: black, or its colour made vivid.
    for (let ch = 0; ch < 3; ch++) fg[ch] = inkColor[ch][i]
    const fgLum = (fg[0] + fg[1] + fg[2]) / 3
    const colour = smoothstep(DOC_INK_TINT, DOC_INK_TINT_TO, Math.max(...fg) - Math.min(...fg))
    for (let ch = 0; ch < 3; ch++) fg[ch] = clamp(fgLum + (fg[ch] - fgLum) * DOC_COLOR_BOOST) * colour

    const a = ink[i]
    for (let ch = 0; ch < 3; ch++) d[i * 4 + ch] = bg[ch] * (1 - a) + fg[ch] * a
  }
  return ink
}

/**
 * Removes small, faint, isolated blobs from the ink mask (dirt, stain
 * remains, sensor noise), including their soft edge. Real writing is bigger,
 * reaches a much darker tone, or sits among other letters.
 */
function removeSpecks(ink: Float32Array, smooth: Float32Array, w: number, h: number) {
  const n = w * h
  const speck = Math.max(20, n * DOC_SPECK)
  // Blob number of every ink pixel (0 = not ink).
  const label = new Int32Array(n)
  const stack = new Int32Array(n)
  const blob: number[] = []
  let id = 0
  for (let start = 0; start < n; start++) {
    if (label[start] || ink[start] < 0.5) continue
    id++
    blob.length = 0
    let darkest = 255
    let x0 = w
    let y0 = h
    let x1 = 0
    let y1 = 0
    let top = 0
    stack[top++] = start
    label[start] = id
    while (top > 0) {
      const i = stack[--top]
      blob.push(i)
      darkest = Math.min(darkest, smooth[i])
      const x = i % w
      const y = (i - x) / w
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
      const visit = (j: number) => {
        if (label[j] || ink[j] < 0.5) return
        label[j] = id
        stack[top++] = j
      }
      if (x > 0) visit(i - 1)
      if (x < w - 1) visit(i + 1)
      if (y > 0) visit(i - w)
      if (y < h - 1) visit(i + w)
    }
    if (blob.length > DOC_DUST && (blob.length >= speck || darkest < DOC_FAINT)) continue
    // Other ink nearby (a letter among letters)? Then it stays. Blobs after
    // this one aren't labelled yet, so check the mask itself.
    let isolated = true
    for (let y = Math.max(0, y0 - DOC_SPECK_GAP); isolated && y <= Math.min(h - 1, y1 + DOC_SPECK_GAP); y++) {
      for (let x = Math.max(0, x0 - DOC_SPECK_GAP); x <= Math.min(w - 1, x1 + DOC_SPECK_GAP); x++) {
        const j = y * w + x
        if (ink[j] >= 0.5 && label[j] !== id) {
          isolated = false
          break
        }
      }
    }
    if (!isolated && blob.length > DOC_DUST) continue
    // Clear the blob and the soft edge around it.
    for (const i of blob) {
      const x = i % w
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const j = i + dy * w + dx
          if (x + dx >= 0 && x + dx < w && j >= 0 && j < n && ink[j] < 0.5) ink[j] = 0
        }
      }
      ink[i] = 0
    }
  }
}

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

/** Turns the page so its text lines are level; the uncovered corners are white. */
function deskew(canvas: HTMLCanvasElement, ink: Float32Array) {
  const { width: w, height: h } = canvas
  const deg = textTilt(ink, w, h)
  if (!deg) return
  const copy = document.createElement('canvas')
  copy.width = w
  copy.height = h
  copy.getContext('2d')!.drawImage(canvas, 0, 0)
  const ctx = canvas.getContext('2d')!
  ctx.save()
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.translate(w / 2, h / 2)
  ctx.rotate((-deg * Math.PI) / 180)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(copy, -w / 2, -h / 2)
  ctx.restore()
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
 * 3. Either sharpen (unsharp mask) for "enhanced" and "gray", apply an
 *    adaptive threshold for "bw", or make the "document" look (documentLook),
 *    which also straightens tilted text lines.
 */
export function applyFilter(canvas: HTMLCanvasElement, filter: ScanFilter) {
  if (filter === 'original') return
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const { width: w, height: h } = canvas
  const image = ctx.getImageData(0, 0, w, h)
  const d = image.data
  const n = w * h

  // 1. Paper colour, per channel.
  const channels = [0, 1, 2].map((ch) => {
    const values = new Float32Array(n)
    for (let i = 0; i < n; i++) values[i] = d[i * 4 + ch]
    const paper = paperBrightness(values, w, h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) values[y * w + x] *= PAPER / paper(x, y)
    }
    return values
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

  if (filter === 'document') {
    const ink = documentLook(d, channels, lum, w, h, lo, scale)
    ctx.putImageData(image, 0, 0)
    deskew(canvas, ink)
    return
  }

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
        const v = clamp((lum[i] + detail - lo) * scale)
        d[o] = d[o + 1] = d[o + 2] = v > 240 ? 255 : v
      } else {
        let max = 0
        let min = 255
        for (let ch = 0; ch < 3; ch++) {
          const v = clamp((channels[ch][i] + detail - lo) * scale)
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
}
