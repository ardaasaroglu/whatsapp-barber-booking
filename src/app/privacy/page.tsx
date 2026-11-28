import type { Metadata } from "next";
import { PrivacyPolicy } from "@/components/PrivacyPolicy";
import { config } from "@/server/config";

export const metadata: Metadata = { title: `Privacy · ${config.shopName}` };

export default function PrivacyPage() {
  return <PrivacyPolicy locale="en" shopName={config.shopName} />;
}
