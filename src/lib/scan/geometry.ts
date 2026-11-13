export type Point = { x: number; y: number }

/** Four corners in order: top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Point, Point, Point, Point]

export type Rotation = 0 | 90 | 180 | 270

/** A rectangle slightly inside the image edges, in 0..1 coordinates. */
export function defaultQuad(inset = 0.06): Quad {
  return [
    { x: inset, y: inset },
    { x: 1 - inset, y: inset },
    { x: 1 - inset, y: 1 - inset },
    { x: inset, y: 1 - inset },
  ]
}

export function polygonArea(points: Point[]) {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    sum += a.x * b.y - b.x * a.y
  }
  return Math.abs(sum) / 2
}

export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Puts any four points into top-left, top-right, bottom-right, bottom-left order. */
export function sortCorners(points: Point[]): Quad {
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length
  const cy = points.reduce((s, p) => s + p.y, 0) / points.length
  // Clockwise on screen (y grows downward), starting from the left.
  const sorted = [...points].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx))
  // Start from the corner closest to the top-left.
  let start = 0
  sorted.forEach((p, i) => {
    if (p.x + p.y < sorted[start].x + sorted[start].y) start = i
  })
  return [0, 1, 2, 3].map((i) => sorted[(start + i) % 4]) as Quad
}

/** True when the quad is convex and not twisted, so it can be straightened. */
export function isValidQuad(q: Quad) {
  let sign = 0
  for (let i = 0; i < 4; i++) {
    const a = q[i]
    const b = q[(i + 1) % 4]
    const c = q[(i + 2) % 4]
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
    if (Math.abs(cross) < 1e-9) return false
    if (sign === 0) sign = Math.sign(cross)
    else if (Math.sign(cross) !== sign) return false
  }
  return true
}

/** The same corners after the image is turned 90° clockwise. */
export function rotateQuadClockwise(q: Quad): Quad {
  return sortCorners(q.map((p) => ({ x: 1 - p.y, y: p.x })))
}

// Paper shapes (width / height) a measured page snaps to when it is this close.
const PAPER_RATIOS = [1 / Math.SQRT2, 8.5 / 11] // A-series, US Letter
const SNAP_TOLERANCE = 0.03

/**
 * The real width / height of a rectangle photographed at an angle. Corners are
 * in pixels (top-left, top-right, bottom-right, bottom-left) in an image of
 * the given size. Perspective makes the far side look shorter, so measuring
 * the sides directly squashes the page; instead this recovers the camera's
 * focal length from the shape and undoes the projection (Zhang & He,
 * "Whiteboard scanning and image enhancement"). Results close to A4 or Letter
 * are snapped to them exactly.
 */
export function pageAspect([tl, tr, br, bl]: Point[], imageWidth: number, imageHeight: number) {
  const u0 = imageWidth / 2
  const v0 = imageHeight / 2
  const h = (p: Point): [number, number, number] => [p.x - u0, p.y - v0, 1]
  const m1 = h(tl)
  const m2 = h(tr)
  const m3 = h(bl)
  const m4 = h(br)
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

  const side = (a: Point, b: Point) => distance(a, b)
  const measured = (side(tl, tr) + side(bl, br)) / (side(tl, bl) + side(tr, br))

  const c14 = cross(m1, m4)
  const k2 = dot(c14, m3) / dot(cross(m2, m4), m3)
  const k3 = dot(c14, m2) / dot(cross(m3, m4), m2)
  const n2 = m2.map((v, i) => k2 * v - m1[i])
  const n3 = m3.map((v, i) => k3 * v - m1[i])

  // Focal length from the shape; when the photo is nearly head-on it can't be
  // measured, so assume a typical phone main lens (about 26 mm equivalent:
  // a focal length of 0.8× the image's long side).
  const typical = 0.8 * Math.max(imageWidth, imageHeight)
  let f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2])
  if (!Number.isFinite(f2) || f2 < (typical * 0.4) ** 2 || f2 > (typical * 4) ** 2) f2 = typical * typical

  const num = (n2[0] ** 2 + n2[1] ** 2) / f2 + n2[2] ** 2
  const den = (n3[0] ** 2 + n3[1] ** 2) / f2 + n3[2] ** 2
  let ratio = Math.sqrt(num / den)
  // A wild result means the corners are not a photographed rectangle; trust the sides.
  if (!Number.isFinite(ratio) || ratio <= 0 || Math.abs(Math.log(ratio / measured)) > Math.log(2)) ratio = measured

  for (const paper of PAPER_RATIOS) {
    for (const r of [paper, 1 / paper]) {
      if (Math.abs(ratio / r - 1) < SNAP_TOLERANCE) return r
    }
  }
  return ratio
}
