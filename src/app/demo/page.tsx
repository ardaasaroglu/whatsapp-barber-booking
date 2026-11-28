import type { Metadata } from "next";
import { DemoClient } from "@/components/demo/DemoClient";
import { config } from "@/server/config";

/** The public demo always shows a made-up shop, whatever shop this deployment really serves. */
const DEMO_SHOP_NAME = "Berber";

export const metadata: Metadata = {
  title: "WhatsApp booking bot · live demo",
  description: "A solo barber's WhatsApp booking bot and one-handed schedule app, running live in your browser.",
};

export default function DemoPage() {
  return <DemoClient defaultLocale={config.locale} shopName={DEMO_SHOP_NAME} />;
}
