import { ImageResponse } from "next/og";
import { IconArt } from "../_icon/IconArt";

/** Home-screen icon for the web app manifest (rendered once at build time). */
export function GET() {
  return new ImageResponse(<IconArt size={512} maskable={false} rounded={false} />, { width: 512, height: 512 });
}
