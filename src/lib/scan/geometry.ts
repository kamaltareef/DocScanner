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
