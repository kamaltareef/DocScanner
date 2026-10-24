import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CameraIcon, CloseIcon, FlashIcon, ImagesIcon } from '../../components/icons'
import { canvasToBlob } from '../../lib/images'
import { BarButton, FullScreen, TopBar } from './FullScreen'

type CameraError = 'insecure' | 'denied' | 'unavailable'

// Chrome on Android can take full-resolution photos through ImageCapture.
type ImageCaptureLike = { takePhoto: () => Promise<Blob> }
type ImageCaptureCtor = new (track: MediaStreamTrack) => ImageCaptureLike

/**
 * Live camera with a shutter button. If the browser can't open the camera
 * (no HTTPS, permission denied, no camera), it offers the phone's own camera
 * app through a file input instead, which works everywhere.
 */
export function CameraView({
  pageCount,
  lastThumb,
  onCapture,
  onFiles,
  onDone,
  onClose,
}: {
  pageCount: number
  lastThumb?: string
  onCapture: (photo: Blob) => void
  onFiles: (files: File[]) => void
  onDone: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const video = useRef<HTMLVideoElement>(null)
  const track = useRef<MediaStreamTrack | null>(null)
  const nativeInput = useRef<HTMLInputElement>(null)
  const galleryInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<CameraError | null>(null)
  const [ready, setReady] = useState(false)
  const [torchSupported, setTorchSupported] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const [flash, setFlash] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let cancelled = false

    async function start() {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError('insecure')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
        })
        if (cancelled) return stream.getTracks().forEach((tr) => tr.stop())
        const [videoTrack] = stream.getVideoTracks()
        track.current = videoTrack
        const caps = videoTrack.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean }
        setTorchSupported(!!caps?.torch)
        if (video.current) {
          video.current.srcObject = stream
          await video.current.play().catch(() => undefined)
        }
        setReady(true)
      } catch (e) {
        if (cancelled) return
        setError(e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'denied' : 'unavailable')
      }
    }
    void start()

    return () => {
      cancelled = true
      stream?.getTracks().forEach((tr) => tr.stop())
      track.current = null
    }
  }, [])

  const toggleTorch = async () => {
    const next = !torchOn
    try {
      await track.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] })
      setTorchOn(next)
    } catch {
      setTorchSupported(false)
    }
  }

  const capture = async () => {
    const v = video.current
    if (!v || !ready || busy) return
    setBusy(true)
    setFlash(true)
    setTimeout(() => setFlash(false), 150)
    try {
      let photo: Blob | null = null
      const Ctor = (window as unknown as { ImageCapture?: ImageCaptureCtor }).ImageCapture
      if (Ctor && track.current) {
        try {
          photo = await new Ctor(track.current).takePhoto()
        } catch {
          photo = null
        }
      }
      if (!photo) {
        const canvas = document.createElement('canvas')
        canvas.width = v.videoWidth
        canvas.height = v.videoHeight
        canvas.getContext('2d')!.drawImage(v, 0, 0)
        photo = await canvasToBlob(canvas, 'image/jpeg', 0.92)
      }
      onCapture(photo)
    } finally {
      setBusy(false)
    }
  }

  const pickFiles = (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])]
    input.value = ''
    if (files.length) onFiles(files)
  }

  return (
    <FullScreen>
      <TopBar>
        <BarButton label={t('scan.close')} onClick={onClose}>
          <CloseIcon className="size-6" />
        </BarButton>
        {torchSupported && (
          <BarButton label={t('scan.torch')} onClick={() => void toggleTorch()}>
            <FlashIcon className={`size-6 ${torchOn ? 'fill-yellow-300 text-yellow-300' : ''}`} />
          </BarButton>
        )}
      </TopBar>

      <div className="relative flex-1 overflow-hidden">
        <video ref={video} playsInline muted autoPlay className="h-full w-full object-contain" />
        {flash && <div className="absolute inset-0 bg-white/70" />}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
            <CameraIcon className="size-12 text-white/60" />
            <p className="max-w-xs text-sm text-white/80">{t(`scan.cameraError.${error}`)}</p>
            <button
              type="button"
              onClick={() => nativeInput.current?.click()}
              className="rounded-xl bg-brand-600 px-5 py-3 font-semibold text-white hover:bg-brand-700"
            >
              {t('scan.usePhoneCamera')}
            </button>
          </div>
        )}
        {!error && !ready && (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-white/70">{t('scan.startingCamera')}</p>
        )}
      </div>

      <div className="grid h-28 shrink-0 grid-cols-3 items-center px-6">
        <div className="flex justify-start">
          <button
            type="button"
            onClick={() => galleryInput.current?.click()}
            aria-label={t('scan.import')}
            title={t('scan.import')}
            className="flex size-12 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
          >
            <ImagesIcon className="size-6" />
          </button>
        </div>
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => (error ? nativeInput.current?.click() : void capture())}
            disabled={!error && (!ready || busy)}
            aria-label={t('scan.capture')}
            className="size-[4.5rem] rounded-full border-4 border-white bg-white/90 ring-4 ring-black/40 transition-transform active:scale-90 disabled:opacity-40"
          />
        </div>
        <div className="flex justify-end">
          {pageCount > 0 && (
            <button type="button" onClick={onDone} aria-label={t('scan.done')} className="relative">
              {lastThumb && <img src={lastThumb} alt="" className="size-14 rounded-lg border-2 border-white object-cover" />}
              <span className="absolute -end-2 -top-2 flex size-6 items-center justify-center rounded-full bg-brand-600 text-xs font-bold">
                {pageCount}
              </span>
            </button>
          )}
        </div>
      </div>

      <input ref={nativeInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pickFiles(e.target)} />
      <input ref={galleryInput} type="file" accept="image/*" multiple hidden onChange={(e) => pickFiles(e.target)} />
    </FullScreen>
  )
}
