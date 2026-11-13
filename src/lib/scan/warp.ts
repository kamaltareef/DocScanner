import { distance, pageAspect, type Point } from './geometry'

/**
 * Coefficients that map the unit square onto a quadrilateral
 * (Heckbert's square-to-quad projective mapping).
 */
function squareToQuad([p0, p1, p2, p3]: Point[]) {
  const sx = p0.x - p1.x + p2.x - p3.x
  const sy = p0.y - p1.y + p2.y - p3.y
  if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) {
    return { a: p1.x - p0.x, b: p3.x - p0.x, c: p0.x, d: p1.y - p0.y, e: p3.y - p0.y, f: p0.y, g: 0, h: 0 }
  }
  const dx1 = p1.x - p2.x
  const dx2 = p3.x - p2.x
  const dy1 = p1.y - p2.y
  const dy2 = p3.y - p2.y
  const den = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / den
  const h = (dx1 * sy - sx * dy1) / den
  return {
    a: p1.x - p0.x + g * p1.x,
    b: p3.x - p0.x + h * p3.x,
    c: p0.x,
    d: p1.y - p0.y + g * p1.y,
    e: p3.y - p0.y + h * p3.y,
    f: p0.y,
    g,
    h,
  }
}

// Above this many source pixels per output pixel, the source is shrunk first:
// sampling only 4 pixels per output pixel would skip detail and leave jagged text.
const MAX_SAMPLING_STEP = 1.5

/**
 * The part of the source around the corners, shrunk by `factor` with the
 * browser's high-quality scaling (which averages all the pixels it drops).
 */
function shrinkAround(source: HTMLCanvasElement, corners: Point[], factor: number) {
  const x0 = Math.max(0, Math.floor(Math.min(...corners.map((p) => p.x))) - 2)
  const y0 = Math.max(0, Math.floor(Math.min(...corners.map((p) => p.y))) - 2)
  const x1 = Math.min(source.width, Math.ceil(Math.max(...corners.map((p) => p.x))) + 2)
  const y1 = Math.min(source.height, Math.ceil(Math.max(...corners.map((p) => p.y))) + 2)
  const small = document.createElement('canvas')
  small.width = Math.max(1, Math.round((x1 - x0) / factor))
  small.height = Math.max(1, Math.round((y1 - y0) / factor))
  const ctx = small.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, x0, y0, x1 - x0, y1 - y0, 0, 0, small.width, small.height)
  const sx = small.width / (x1 - x0)
  const sy = small.height / (y1 - y0)
  return { small, corners: corners.map((p) => ({ x: (p.x - x0) * sx, y: (p.y - y0) * sy })) }
}

/**
 * Cuts the quadrilateral (corners in pixels: top-left, top-right, bottom-right,
 * bottom-left) out of the source and straightens it into a rectangle with the
 * page's real proportions (see pageAspect). `rotate` (degrees) turns the page
 * content clockwise by that much within the same rectangle, to level tilted
 * text; what comes in at the corners is white.
 */
export function warpQuad(source: HTMLCanvasElement, corners: Point[], maxSide = 3000, rotate = 0) {
  const [tl, tr, br, bl] = corners
  const measuredW = Math.max(distance(tl, tr), distance(bl, br))
  const measuredH = Math.max(distance(tl, bl), distance(tr, br))
  const ratio = pageAspect(corners, source.width, source.height)
  // Keep the resolution of the longest measured side, with the real proportions.
  let outH = Math.max(measuredH, measuredW / ratio)
  let outW = outH * ratio
  const scale = Math.min(1, maxSide / Math.max(outW, outH))
  outW = Math.max(1, Math.round(outW * scale))
  outH = Math.max(1, Math.round(outH * scale))

  const step = Math.max(measuredW / outW, measuredH / outH)
  if (step > MAX_SAMPLING_STEP) ({ small: source, corners } = shrinkAround(source, corners, step))

  const sw = source.width
  const sh = source.height
  const src = source.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, sw, sh).data

  const out = document.createElement('canvas')
  out.width = outW
  out.height = outH
  const outCtx = out.getContext('2d')!
  const image = outCtx.createImageData(outW, outH)
  const dst = image.data
  const { a, b, c, d, e, f, g, h } = squareToQuad(corners)
  const cos = Math.cos((rotate * Math.PI) / 180)
  const sin = Math.sin((rotate * Math.PI) / 180)
  const cx = outW / 2
  const cy = outH / 2

  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const o = (y * outW + x) * 4
      // Position on the page (0..1), turned about the centre when levelling text.
      const dx = x + 0.5 - cx
      const dy = y + 0.5 - cy
      const u = (cx + dx * cos - dy * sin) / outW
      const v = (cy + dx * sin + dy * cos) / outH
      if (u < 0 || u > 1 || v < 0 || v > 1) {
        dst[o] = dst[o + 1] = dst[o + 2] = dst[o + 3] = 255
        continue
      }
      const w = g * u + h * v + 1
      // Source position, then bilinear interpolation between the 4 nearest pixels.
      const fx = Math.min(sw - 1.001, Math.max(0, (a * u + b * v + c) / w - 0.5))
      const fy = Math.min(sh - 1.001, Math.max(0, (d * u + e * v + f) / w - 0.5))
      const x0 = fx | 0
      const y0 = fy | 0
      const tx = fx - x0
      const ty = fy - y0
      const i00 = (y0 * sw + x0) * 4
      const i10 = i00 + 4
      const i01 = i00 + sw * 4
      const i11 = i01 + 4
      for (let ch = 0; ch < 3; ch++) {
        const top = src[i00 + ch] + (src[i10 + ch] - src[i00 + ch]) * tx
        const bottom = src[i01 + ch] + (src[i11 + ch] - src[i01 + ch]) * tx
        dst[o + ch] = top + (bottom - top) * ty
      }
      dst[o + 3] = 255
    }
  }
  outCtx.putImageData(image, 0, 0)
  return out
}
