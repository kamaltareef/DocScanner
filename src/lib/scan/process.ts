import { canvasToBlob } from '../images'
import { applyFilter, type ScanFilter } from './filters'
import type { Quad, Rotation } from './geometry'
import { warpQuad } from './warp'

// Photos are scaled down to this before processing: sharp on A4, light on memory.
const MAX_SOURCE_SIDE = 3000
const THUMB_SIDE = 360

/** Decodes a photo, applies its EXIF rotation and the user's extra rotation. */
export async function loadSource(blob: Blob, rotation: Rotation = 0) {
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_SOURCE_SIDE / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)
  const turned = rotation === 90 || rotation === 270
  const canvas = document.createElement('canvas')
  canvas.width = turned ? h : w
  canvas.height = turned ? w : h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  // Average the pixels a large photo drops instead of skipping them (no jagged text).
  ctx.imageSmoothingQuality = 'high'
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((rotation * Math.PI) / 180)
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h)
  bitmap.close()
  return canvas
}

/**
 * The document image pipeline: a perspective transform straightens the page
 * inside the quad (0..1 coordinates) into a flat rectangle, then the filter
 * runs light correction, contrast enhancement and, for black & white,
 * adaptive thresholding (see applyFilter). If the filter finds the text
 * slightly tilted, the page is cut from the photo again with the rotation
 * built in, so it is levelled in one resampling and stays sharp.
 */
export function renderPage(source: HTMLCanvasElement, quad: Quad, filter: ScanFilter, maxSide?: number) {
  const corners = quad.map((p) => ({ x: p.x * source.width, y: p.y * source.height }))
  const page = warpQuad(source, corners, maxSide)
  const tilt = applyFilter(page, filter)
  if (!tilt) return page
  const level = warpQuad(source, corners, maxSide, tilt)
  applyFilter(level, filter)
  return level
}

/** Encodes a finished page as JPEG plus a small preview. */
export async function encodePage(page: HTMLCanvasElement) {
  const blob = await canvasToBlob(page, 'image/jpeg', 0.88)
  const scale = THUMB_SIDE / Math.max(page.width, page.height)
  const thumb = document.createElement('canvas')
  thumb.width = Math.round(page.width * scale)
  thumb.height = Math.round(page.height * scale)
  thumb.getContext('2d')!.drawImage(page, 0, 0, thumb.width, thumb.height)
  const thumbBlob = await canvasToBlob(thumb, 'image/jpeg', 0.8)
  return { result: blob, width: page.width, height: page.height, thumbUrl: URL.createObjectURL(thumbBlob) }
}

/**
 * Gives the browser a frame to paint (e.g. a spinner) before heavy work.
 * Animation frames pause while the page is in the background, so a timer
 * makes sure work continues anyway.
 */
export const nextFrame = () =>
  new Promise<void>((resolve) => {
    let done = false
    const go = () => {
      if (done) return
      done = true
      setTimeout(resolve, 0)
    }
    requestAnimationFrame(go)
    setTimeout(go, 50)
  })
