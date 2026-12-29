/** A sheet of paper lying askew on a desk, framed by the corner brackets from the app's logo. */
export function ScanIllustration() {
  return (
    <svg viewBox="0 0 320 224" aria-hidden="true" className="block h-56 w-full bg-slate-200/70 dark:bg-slate-800">
      <defs>
        <filter id="paper-shadow" x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow dx="0" dy="1" stdDeviation="1" floodColor="#0f172a" floodOpacity="0.16" />
          <feDropShadow dx="0" dy="8" stdDeviation="8" floodColor="#0f172a" floodOpacity="0.16" />
        </filter>
      </defs>

      <g transform="rotate(-6 160 112)">
        <rect x="103" y="32" width="114" height="160" rx="1.5" className="fill-white dark:fill-slate-100" filter="url(#paper-shadow)" />
        <g className="fill-slate-700">
          <rect x="115" y="45" width="42" height="5" rx="1" />
        </g>
        <g className="fill-slate-300">
          <rect x="115" y="55" width="28" height="2.5" rx="1" />
          <rect x="183" y="45" width="22" height="2.5" rx="1" />
          <rect x="189" y="50" width="16" height="2.5" rx="1" />
          <rect x="115" y="70" width="90" height="2.5" rx="1" />
          <rect x="115" y="76" width="86" height="2.5" rx="1" />
          <rect x="115" y="82" width="58" height="2.5" rx="1" />
        </g>
        {/* A small table, so it reads as a real document. */}
        <g className="stroke-slate-300" strokeWidth="0.75" fill="none">
          <rect x="115" y="95" width="90" height="44" className="fill-none" />
          <path d="M115 106h90M115 117h90M115 128h90M165 95v44M185 95v44" />
        </g>
        <g className="fill-slate-400">
          <rect x="119" y="99.5" width="24" height="2.5" rx="1" />
          <rect x="119" y="110.5" width="34" height="2.5" rx="1" />
          <rect x="119" y="121.5" width="28" height="2.5" rx="1" />
          <rect x="119" y="132.5" width="37" height="2.5" rx="1" />
          <rect x="189" y="110.5" width="12" height="2.5" rx="1" />
          <rect x="191" y="121.5" width="10" height="2.5" rx="1" />
          <rect x="187" y="132.5" width="14" height="2.5" rx="1" />
        </g>
        <path
          d="M118 168c5-9 9-13 10-9s-5 12-2 11 6-9 9-9-1 8 2 7 4-5 7-5 2 4 5 3 5-3 9-3"
          fill="none"
          strokeWidth="1.25"
          strokeLinecap="round"
          className="stroke-slate-700"
        />
        <path d="M115 175h50" strokeWidth="0.75" className="stroke-slate-300" />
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
