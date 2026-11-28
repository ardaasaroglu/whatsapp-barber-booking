import type { MetadataRoute } from "next";
import { config } from "@/server/config";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: config.shopName,
    short_name: config.shopName.slice(0, 12),
    description: config.locale === "tr" ? "Randevu defteri" : "Appointment book",
    lang: config.locale,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
