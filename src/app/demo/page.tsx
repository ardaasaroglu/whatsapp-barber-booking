import type { Metadata } from "next";
import { DemoClient } from "@/components/demo/DemoClient";
import { config } from "@/server/config";

export const metadata: Metadata = {
  title: "WhatsApp booking bot · live demo",
  description: "A solo barber's WhatsApp booking bot and one-handed schedule app, running live in your browser.",
};

export default function DemoPage() {
  return <DemoClient defaultLocale={config.locale} shopName={config.shopName} />;
}
