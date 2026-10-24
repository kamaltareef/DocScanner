export type ScanFilter = 'enhanced' | 'original' | 'gray' | 'bw'

export const SCAN_FILTERS: ScanFilter[] = ['enhanced', 'original', 'gray', 'bw']

// The paper brightness is estimated on a grid this many times smaller than the image.
const BG_CELL = 16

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

/** Applies a scan filter to the canvas in place. */
export function applyFilter(canvas: HTMLCanvasElement, filter: ScanFilter) {
  if (filter === 'original') return
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const { width: w, height: h } = canvas
  const image = ctx.getImageData(0, 0, w, h)
  const d = image.data

  const lum = new Float32Array(w * h)
  for (let i = 0; i < lum.length; i++) lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]

  if (filter === 'gray') {
    for (let i = 0; i < lum.length; i++) {
      const v = clamp((lum[i] - 128) * 1.15 + 128)
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v
    }
  } else {
    const paper = paperBrightness(lum, w, h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        const o = i * 4
        const bg = paper(x, y)
        if (filter === 'bw') {
          // Ink is clearly darker than the paper around it; a short ramp keeps edges smooth.
          const ratio = lum[i] / bg
          const v = clamp(((ratio - 0.68) / 0.17) * 255)
          d[o] = d[o + 1] = d[o + 2] = v
        } else {
          // Enhanced: divide out the paper brightness (white paper, no shadows), keep colour.
          const gain = 245 / bg
          for (let ch = 0; ch < 3; ch++) {
            const v = d[o + ch] * gain
            // Push near-white to white and add a little contrast.
            d[o + ch] = clamp(v > 225 ? 255 : (v - 128) * 1.12 + 128)
          }
        }
      }
    }
  }
  ctx.putImageData(image, 0, 0)
}
