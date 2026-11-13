import { detectDocument } from './detect'

/**
 * Finds the page in camera frames off the main thread, so the preview stays
 * smooth. Receives { frame } (a small ImageBitmap, which it closes) and
 * answers { quad } with the quad in 0..1 coordinates, or null.
 */
self.onmessage = (event: MessageEvent<{ frame: ImageBitmap }>) => {
  const { frame } = event.data
  let quad = null
  try {
    // Live preview: the quick coarse result is enough; the photo is refined later.
    quad = detectDocument(frame, frame.width, frame.height, { refine: false })
  } finally {
    frame.close()
  }
  self.postMessage({ quad })
}
