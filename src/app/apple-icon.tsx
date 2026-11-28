import { ImageResponse } from "next/og";
import { IconArt } from "./_icon/IconArt";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** iOS rounds the corners itself, so the art is square here. */
export default function AppleIcon() {
  return new ImageResponse(<IconArt size={180} rounded={false} />, size);
}
