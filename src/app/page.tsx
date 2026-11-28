import { LiveApp } from "@/components/LiveApp";
import { config } from "@/server/config";

export default function Home() {
  return <LiveApp shopName={config.shopName} locale={config.locale} />;
}
