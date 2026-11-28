/**
 * The app icon: a calendar page with scissors, in the barber pole's red, white and blue.
 * One drawing for the home screen, the favicon, the sign-in screen and the demo.
 * `inset` shrinks the art inside its tile (Android's maskable safe zone).
 */
export function AppIconSvg({ size, rounded = true, inset = 1 }: { size: number; rounded?: boolean; inset?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <defs>
        <linearGradient id="app-icon-tile" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a73e8" />
          <stop offset="1" stopColor="#0b57d0" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx={rounded ? 114 : 0} fill="url(#app-icon-tile)" />
      <g transform={`translate(256 256) scale(${inset}) translate(-256 -256)`}>
        <rect x="112" y="120" width="288" height="292" rx="48" fill="#ffffff" />
        <path d="M112 196 V168 A48 48 0 0 1 160 120 H352 A48 48 0 0 1 400 168 V196 Z" fill="#ea4335" />
        <g transform="translate(181 229) scale(6.25)" fill="none" stroke="#0b57d0" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6" cy="6" r="3" />
          <path d="M8.12 8.12 12 12" />
          <path d="M20 4 8.12 15.88" />
          <circle cx="6" cy="18" r="3" />
          <path d="M14.8 14.8 20 20" />
        </g>
      </g>
    </svg>
  );
}

export function AppMark({ size = 56, className }: { size?: number; className?: string }) {
  return (
    <span role="img" aria-hidden className={className} style={{ display: "inline-flex", width: size, height: size }}>
      <AppIconSvg size={size} />
    </span>
  );
}
