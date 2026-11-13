import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CameraIcon, CloseIcon, FlashIcon, FlashOffIcon, ImagesIcon } from '../../components/icons'
import { canvasToBlob } from '../../lib/images'
import type { Quad } from '../../lib/scan/geometry'
import { BarButton, FullScreen, TopBar } from './FullScreen'
import { maxCornerMove, useLiveDetection } from './useLiveDetection'

type CameraError = 'insecure' | 'denied' | 'unavailable'

// How the camera can light the page: a torch that stays on, a flash fired with
// the photo, or nothing the browser lets us control.
type Light = 'torch' | 'flash' | 'none'

// Chrome on Android can take full-resolution photos through ImageCapture.
type PhotoSettings = { fillLightMode?: 'off' | 'flash' }
type ImageCaptureLike = {
  takePhoto: (settings?: PhotoSettings) => Promise<Blob>
  getPhotoCapabilities?: () => Promise<{ fillLightMode?: string[] }>
}
type ImageCaptureCtor = new (track: MediaStreamTrack) => ImageCaptureLike

const imageCapture = () => (window as unknown as { ImageCapture?: ImageCaptureCtor }).ImageCapture
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const hasTorch = (tr: MediaStreamTrack) => !!(tr.getCapabilities?.() as { torch?: boolean } | undefined)?.torch
const BACK_LABEL = /back|rear|environment|world|אחור/i

// After an automatic capture, the next one waits until the page is taken away
// or its corners move this far (share of the frame): a new page was put down.
const REARM_MOVE = 0.2
const AUTO_KEY = 'docscan.autoCapture'

function readAuto() {
  try {
    return localStorage.getItem(AUTO_KEY) !== 'off'
  } catch {
    return true
  }
}

/** Keeps the picture sharp as the phone moves, where the camera supports it. */
async function continuousFocus(tr: MediaStreamTrack) {
  const modes = (tr.getCapabilities?.() as { focusMode?: string[] } | undefined)?.focusMode
  if (!modes?.includes('continuous')) return
  await tr.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => undefined)
}

/** Where the video picture sits inside its box (object-contain), in pixels. */
function pictureRect(box: { w: number; h: number }, video: { w: number; h: number }) {
  if (!box.w || !box.h || !video.w || !video.h) return null
  const scale = Math.min(box.w / video.w, box.h / video.h)
  const w = video.w * scale
  const h = video.h * scale
  return { left: (box.w - w) / 2, top: (box.h - h) / 2, w, h }
}

/** Works out which light the track offers. */
async function findLight(tr: MediaStreamTrack): Promise<Light> {
  // Many Android phones only report the torch once frames are flowing.
  for (let i = 0; i < 4; i++) {
    if (tr.readyState === 'ended') return 'none'
    if (hasTorch(tr)) return 'torch'
    await wait(250)
  }
  const Ctor = imageCapture()
  if (Ctor) {
    try {
      const caps = await new Ctor(tr).getPhotoCapabilities?.()
      if (caps?.fillLightMode?.includes('flash')) return 'flash'
    } catch {
      // No photo capabilities: fall through.
    }
  }
  return 'none'
}

/**
 * Live camera with a shutter button. While it runs, the page is found in the
 * picture and outlined; with automatic capture on, a page held steady is
 * photographed by itself and added straight to the scan (onAutoCapture), and
 * the camera stays open for the next page. If the browser can't open the camera
 * (no HTTPS, permission denied, no camera), it offers the phone's own camera
 * app through a file input instead, which works everywhere.
 */
export function CameraView({
  pageCount,
  pending,
  lastThumb,
  onCapture,
  onAutoCapture,
  onFiles,
  onDone,
  onClose,
}: {
  pageCount: number
  /** Automatically captured pages still being processed. */
  pending: number
  lastThumb?: string
  onCapture: (photo: Blob) => void
  /** A page captured automatically, with the outline seen in the live picture (0..1) and that picture's width/height. */
  onAutoCapture: (photo: Blob, liveQuad: Quad | null, liveAspect: number) => void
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
  const [light, setLight] = useState<Light | null>(null)
  const [lightOn, setLightOn] = useState(false)
  const [lightHint, setLightHint] = useState(false)
  const [flash, setFlash] = useState(false)
  const [busy, setBusy] = useState(false)
  const [auto, setAuto] = useState(readAuto)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [videoSize, setVideoSize] = useState({ w: 0, h: 0 })
  const stage = useRef<HTMLDivElement>(null)
  const live = useLiveDetection(video, ready && !error)
  // Whether automatic capture may fire, and the outline of the page it last took.
  const armed = useRef(true)
  const lastAuto = useRef<Quad | null>(null)

  useEffect(() => {
    const el = stage.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let stream: MediaStream | null = null
    let cancelled = false

    const stop = () => {
      stream?.getTracks().forEach((tr) => tr.stop())
      stream = null
      track.current = null
    }

    async function open(which: MediaTrackConstraints) {
      const next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: 3840 }, height: { ideal: 2160 }, ...which },
      })
      if (cancelled) {
        next.getTracks().forEach((tr) => tr.stop())
        return null
      }
      stream = next
      const [videoTrack] = next.getVideoTracks()
      track.current = videoTrack
      void continuousFocus(videoTrack)
      if (video.current) {
        video.current.srcObject = next
        await video.current.play().catch(() => undefined)
      }
      return videoTrack
    }

    /**
     * Phones with several rear lenses may hand us one without a flash (wide or
     * zoom lens). Tries the other rear cameras and keeps the first with a torch.
     */
    async function findCameraWithTorch(current: MediaStreamTrack) {
      const currentId = current.getSettings().deviceId
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [])
      const others = devices
        .filter((d) => d.kind === 'videoinput' && d.deviceId && d.deviceId !== currentId && BACK_LABEL.test(d.label))
        .slice(0, 3)
      for (const d of others) {
        if (cancelled) return null
        stop()
        const tr = await open({ deviceId: { exact: d.deviceId } }).catch(() => null)
        if (!tr) continue
        if ((await findLight(tr)) === 'torch') return tr
      }
      // None had a torch: go back to the camera the browser picked.
      if (cancelled || track.current?.getSettings().deviceId === currentId) return null
      stop()
      if (currentId) await open({ deviceId: { exact: currentId } }).catch(() => null)
      return null
    }

    async function start() {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError('insecure')
        return
      }
      try {
        const first = await open({ facingMode: { ideal: 'environment' } })
        if (!first) return
        setReady(true)
        let found = await findLight(first)
        if (found === 'none' && !cancelled) {
          setReady(false)
          if (await findCameraWithTorch(first)) found = 'torch'
          if (!track.current) await open({ facingMode: { ideal: 'environment' } })
          if (cancelled) return
          setReady(!!track.current)
        }
        if (!cancelled) setLight(found)
      } catch (e) {
        if (cancelled) return
        setError(e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'denied' : 'unavailable')
      }
    }
    void start()

    return () => {
      cancelled = true
      stop()
    }
  }, [])

  useEffect(() => {
    if (!lightHint) return
    const id = setTimeout(() => setLightHint(false), 6000)
    return () => clearTimeout(id)
  }, [lightHint])

  const toggleLight = async () => {
    if (light === 'none') {
      setLightHint((v) => !v)
      return
    }
    const next = !lightOn
    if (light === 'torch') {
      try {
        await track.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] })
      } catch {
        setLight('none')
        setLightOn(false)
        return
      }
    }
    setLightOn(next)
  }

  const capture = async (kind: 'manual' | 'auto' = 'manual') => {
    const v = video.current
    if (!v || !ready || busy) return
    const liveQuad = live.quad
    const liveAspect = v.videoWidth / v.videoHeight
    setBusy(true)
    setFlash(true)
    setTimeout(() => setFlash(false), 150)
    try {
      let photo: Blob | null = null
      const Ctor = imageCapture()
      if (Ctor && track.current) {
        const settings: PhotoSettings | undefined = light === 'flash' ? { fillLightMode: lightOn ? 'flash' : 'off' } : undefined
        try {
          photo = await new Ctor(track.current).takePhoto(settings)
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
      if (kind === 'auto') onAutoCapture(photo, liveQuad, liveAspect)
      else onCapture(photo)
    } finally {
      setBusy(false)
    }
  }

  // Automatic capture: once a page has been held steady, and only once per page.
  useEffect(() => {
    if (!armed.current && (!live.quad || (lastAuto.current && maxCornerMove(live.quad, lastAuto.current) > REARM_MOVE))) {
      armed.current = true
    }
    if (!auto || !armed.current || busy || !live.quad || live.steady < 1) return
    armed.current = false
    lastAuto.current = live.quad
    void capture('auto')
    // capture reads the latest state itself; re-running on its identity would only repeat this check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, auto, busy])

  const toggleAuto = () => {
    const next = !auto
    setAuto(next)
    try {
      localStorage.setItem(AUTO_KEY, next ? 'on' : 'off')
    } catch {
      // Not remembered; fine.
    }
  }

  const rect = pictureRect(box, videoSize)
  const hint = !auto || !ready || error ? null : !live.quad ? t('scan.lookingForPage') : live.steady < 1 ? t('scan.holdSteady') : null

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
        {!error && (
          <button
            type="button"
            onClick={toggleAuto}
            aria-pressed={auto}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ${auto ? 'bg-brand-600 text-white' : 'bg-white/15 text-white/80'}`}
          >
            {t(auto ? 'scan.autoOn' : 'scan.autoOff')}
          </button>
        )}
        {!error && (
          <BarButton
            label={t(light === 'flash' ? 'scan.flash' : 'scan.torch')}
            onClick={() => void toggleLight()}
            disabled={light === null}
          >
            {lightOn ? (
              <FlashIcon className="size-6 fill-yellow-300 text-yellow-300" />
            ) : (
              <FlashOffIcon className={`size-6 ${light === 'none' ? 'opacity-50' : ''}`} />
            )}
          </BarButton>
        )}
      </TopBar>

      <div ref={stage} className="relative flex-1 overflow-hidden">
        <video
          ref={video}
          playsInline
          muted
          autoPlay
          onLoadedMetadata={(e) => setVideoSize({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight })}
          onResize={(e) => setVideoSize({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight })}
          className="h-full w-full object-contain"
        />
        {rect && live.quad && (
          <svg
            className="pointer-events-none absolute"
            style={{ left: rect.left, top: rect.top, width: rect.w, height: rect.h }}
            viewBox={`0 0 ${rect.w} ${rect.h}`}
            aria-hidden
          >
            <polygon
              points={live.quad.map((p) => `${p.x * rect.w},${p.y * rect.h}`).join(' ')}
              className="fill-brand-500 stroke-brand-500 transition-[fill-opacity] duration-150"
              fillOpacity={auto ? 0.1 + 0.25 * live.steady : 0.15}
              strokeWidth={3}
              strokeLinejoin="round"
            />
          </svg>
        )}
        {hint && (
          <p className="pointer-events-none absolute inset-x-0 bottom-4 text-center">
            <span className="rounded-full bg-black/60 px-4 py-1.5 text-sm text-white">{hint}</span>
          </p>
        )}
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
        {lightHint && (
          <div className="absolute inset-x-4 top-4 flex flex-col items-center gap-3 rounded-2xl bg-black/80 p-4 text-center">
            <p className="text-sm text-white/90">{t('scan.flashUnavailable')}</p>
            <button
              type="button"
              onClick={() => {
                setLightHint(false)
                nativeInput.current?.click()
              }}
              className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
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
              {pending > 0 && (
                <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/50">
                  <span className="size-6 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                </span>
              )}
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
