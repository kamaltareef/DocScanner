import { PaperSheet } from './PaperSheet'

/** A sheet of paper lying askew on a desk, framed by the corner brackets from the app's logo. */
export function ScanIllustration() {
  return (
    <svg viewBox="0 0 320 224" aria-hidden="true" className="block h-56 w-full bg-slate-200/70 dark:bg-slate-800">
      <g transform="rotate(-6 160 112)">
        <PaperSheet />
      </g>

      <path
        d="M84 40V26a8 8 0 0 1 8-8h14M214 18h14a8 8 0 0 1 8 8v14M236 184v14a8 8 0 0 1-8 8h-14M106 206H92a8 8 0 0 1-8-8v-14"
        fill="none"
        strokeWidth="4"
        strokeLinecap="round"
        className="stroke-brand-700 dark:stroke-brand-500"
      />
    </svg>
  )
}
