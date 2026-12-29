import { PaperSheet } from './PaperSheet'

/** The app's logo as a scene: a page squared up in the brackets, over the crooked sheet it came from. */
export function HomeIllustration() {
  return (
    <svg viewBox="0 0 320 240" aria-hidden="true" className="block h-[clamp(12rem,36dvh,22rem)] w-full sm:h-80">
      {/* Window light across the desk. */}
      <defs>
        <linearGradient id="window-light" x1="0" y1="0" x2="0" y2="240" gradientUnits="userSpaceOnUse">
          <stop offset="0.3" stopColor="#fff" stopOpacity="0.08" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g fill="url(#window-light)">
        <path d="M150 -40h64L104 300H40zM226 -40h64L180 300h-64z" />
      </g>

      <g transform="translate(-40 8) rotate(-13 160 112)">
        <PaperSheet />
        <rect x="103" y="32" width="114" height="160" rx="1.5" className="fill-brand-800" opacity="0.45" />
      </g>

      {/* A pen, lying next to the pages. */}
      <g transform="translate(268 128) rotate(14)">
        <rect x="-1" y="-58" width="9" height="118" rx="4.5" className="fill-slate-900" opacity="0.2" />
        <path d="M-4 48h8l-3 13h-2z" className="fill-slate-300" />
        <rect x="-4.5" y="-60" width="9" height="109" rx="3" className="fill-slate-800" />
        <rect x="-4.5" y="-14" width="9" height="3" className="fill-slate-300" />
        <rect x="1.5" y="-56" width="2" height="36" rx="1" className="fill-slate-300" />
      </g>

      <g transform="translate(6 8)">
        <PaperSheet />
        <path
          d="M90 40V28a8 8 0 0 1 8-8h12M210 20h12a8 8 0 0 1 8 8v12M230 184v12a8 8 0 0 1-8 8h-12M110 204H98a8 8 0 0 1-8-8v-12"
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          className="stroke-brand-100"
        />
      </g>
    </svg>
  )
}
