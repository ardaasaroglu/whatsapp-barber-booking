import type { Metadata } from "next";
import { PrivacyPolicy } from "@/components/PrivacyPolicy";
import { config } from "@/server/config";

export const metadata: Metadata = { title: `Gizlilik · ${config.shopName}` };

/** Public, no sign-in. Paste this URL into the Meta app settings to switch the app to Live. */
export default function GizlilikPage() {
  return <PrivacyPolicy locale="tr" shopName={config.shopName} />;
}
