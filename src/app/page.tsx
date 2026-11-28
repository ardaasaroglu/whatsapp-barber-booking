import type { Viewport } from "next";
import { LiveApp } from "@/components/LiveApp";
import { config } from "@/server/config";

/** Browser chrome takes the app's own surface color in both themes. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1f1f1f" },
  ],
};

export default function Home() {
  return <LiveApp shopName={config.shopName} locale={config.locale} />;
}
