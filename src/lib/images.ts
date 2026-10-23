// Largest side, in pixels, that imported photos are scaled down to.
// Keeps PDFs a sensible size while staying sharp when printed on A4.
const MAX_IMAGE_SIDE = 3000

export type PreparedImage = {
  bytes: Uint8Array
  width: number
  height: number
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/jpeg', quality = 0.9) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode image'))), type, quality)
  })
}

/**
 * Decodes any image the browser can read, applies its EXIF rotation,
 * scales it down if huge and re-encodes it as JPEG for embedding in a PDF.
 */
export async function prepareImage(file: Blob, quality = 0.9): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const blob = await canvasToBlob(canvas, 'image/jpeg', quality)
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height }
}
