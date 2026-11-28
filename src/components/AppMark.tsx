/** The app mark: three schedule slots, the middle one booked. Same art as the home-screen icon. */
export function AppMark({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-hidden>
      <rect width="64" height="64" rx="15" fill="#16120f" />
      <rect x="12" y="13" width="40" height="10" rx="3" fill="#f5f2ec" fillOpacity="0.28" />
      <rect x="12" y="27" width="40" height="10" rx="3" fill="#f5f2ec" />
      <circle cx="18.5" cy="32" r="2.6" fill="#b3341f" />
      <rect x="12" y="41" width="40" height="10" rx="3" fill="#f5f2ec" fillOpacity="0.28" />
    </svg>
  );
}
