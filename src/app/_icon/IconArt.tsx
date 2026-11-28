/**
 * Home-screen icon art for ImageResponse (Satori: flexbox only, no SVG filters).
 * Three slots, the middle one booked. `maskable` adds the safe-zone padding Android expects.
 */
export function IconArt({ size, maskable = false, rounded = true }: { size: number; maskable?: boolean; rounded?: boolean }) {
  const pad = size * (maskable ? 0.24 : 0.19);
  const inner = size - pad * 2;
  const bar = inner * 0.22;
  const gap = inner * 0.1;
  const radius = bar * 0.3;
  return (
    <div
      style={{
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#16120f",
        borderRadius: rounded && !maskable ? size * 0.22 : 0,
      }}
    >
      <div style={{ width: inner, display: "flex", flexDirection: "column", gap }}>
        <div style={{ display: "flex", height: bar, borderRadius: radius, background: "rgba(245,242,236,0.28)" }} />
        <div style={{ display: "flex", height: bar, borderRadius: radius, background: "#f5f2ec", alignItems: "center", paddingLeft: bar * 0.38 }}>
          <div style={{ display: "flex", width: bar * 0.5, height: bar * 0.5, borderRadius: bar, background: "#b3341f" }} />
        </div>
        <div style={{ display: "flex", height: bar, borderRadius: radius, background: "rgba(245,242,236,0.28)" }} />
      </div>
    </div>
  );
}
