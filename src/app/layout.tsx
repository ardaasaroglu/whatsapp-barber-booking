import "@fontsource-variable/inter";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { config } from "@/server/config";

export const metadata: Metadata = {
  title: config.shopName,
  description: config.locale === "tr" ? "Randevu defteri ve WhatsApp randevu botu" : "Appointment book and WhatsApp booking bot",
  applicationName: config.shopName,
  appleWebApp: { capable: true, title: config.shopName, statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f2ec" },
    { media: "(prefers-color-scheme: dark)", color: "#1f1f1f" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang={config.locale}>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
