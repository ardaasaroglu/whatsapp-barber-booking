import { AppIconSvg } from "@/components/AppMark";

/**
 * Home-screen icon for ImageResponse: the same drawing as the in-app mark.
 * `maskable` fills the tile edge to edge and keeps the art inside Android's safe zone.
 */
export function IconArt({ size, maskable = false, rounded = true }: { size: number; maskable?: boolean; rounded?: boolean }) {
  return (
    <div style={{ width: size, height: size, display: "flex" }}>
      <AppIconSvg size={size} rounded={rounded && !maskable} inset={maskable ? 0.8 : 1} />
    </div>
  );
}
