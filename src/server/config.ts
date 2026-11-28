import type { Locale } from "@/core/types";
import { getSql } from "./db";
import { PgRepo } from "./pg-repo";

function value(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

/** Server configuration from environment variables. See .env.example. */
export const config = {
  locale: (value("LOCALE") === "en" ? "en" : "tr") as Locale,
  shopName: value("SHOP_NAME") ?? "Berber",
  whatsapp: {
    accessToken: value("WHATSAPP_ACCESS_TOKEN"),
    phoneNumberId: value("WHATSAPP_PHONE_NUMBER_ID"),
    appSecret: value("WHATSAPP_APP_SECRET"),
    verifyToken: value("WHATSAPP_VERIFY_TOKEN"),
    graphVersion: value("WHATSAPP_GRAPH_VERSION") ?? "v26.0",
  },
};

export async function getRepo(): Promise<PgRepo> {
  return new PgRepo(await getSql());
}
