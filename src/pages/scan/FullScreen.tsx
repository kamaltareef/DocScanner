import type { ReactNode } from 'react'

/** A black full-screen layer above the app (and its tab bar) for camera and editing. */
export function FullScreen({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white">
      {children}
    </div>
  )
}

export function TopBar({ children }: { children: ReactNode }) {
  return <div className="flex h-14 shrink-0 items-center justify-between gap-2 px-2">{children}</div>
}

export function BarButton({
  label,
  onClick,
  children,
  disabled,
}: {
  label: string
  onClick: () => void
  children: ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-11 items-center justify-center rounded-full text-white hover:bg-white/10 disabled:opacity-30"
    >
      {children}
    </button>
  )
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/60 text-sm">
      <span className="size-9 animate-spin rounded-full border-4 border-white/25 border-t-white" />
      {label}
    </div>
  )
}
