import type { NextRequest } from "next/server";
import { sendAlert } from "@/server/alerts";
import { safeEqual } from "@/server/auth";
import { config, getRepo } from "@/server/config";

/**
 * Daily self-check, run by the Vercel cron in vercel.json. Vercel calls it with
 * "Authorization: Bearer <CRON_SECRET>". It checks the database and, once WhatsApp is set up,
 * that Meta still accepts the access token. Any problem is sent to Telegram, so a silent
 * failure (an expired token, a broken database) never lasts more than a day.
 * Add ?test=1 to send a test alert and confirm Telegram is wired.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return Response.json({ ok: false, error: "CRON_SECRET is not set" }, { status: 503 });
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const problems: string[] = [];
  const reason = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 200);

  try {
    await (await getRepo()).getSettings();
  } catch (error) {
    problems.push(`Database: ${reason(error)}`);
  }

  const { accessToken, phoneNumberId, graphVersion } = config.whatsapp;
  if (accessToken && phoneNumberId) {
    try {
      const response = await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}?fields=id`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) problems.push(`WhatsApp: Meta answered ${response.status}. Check the access token and phone number id.`);
    } catch (error) {
      problems.push(`WhatsApp: ${reason(error)}`);
    }
  }

  if (problems.length) {
    await sendAlert(`⚠️ ${config.shopName} daily check failed\n\n${problems.join("\n")}`);
  } else if (request.nextUrl.searchParams.get("test") === "1") {
    await sendAlert(`✅ ${config.shopName}: the daily check is connected.`);
  }

  return Response.json({ ok: problems.length === 0, problems }, { headers: { "Cache-Control": "no-store" } });
}
