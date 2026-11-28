import type { NextRequest } from "next/server";
import { buildDailyReport, type ReportInput } from "@/core/report";
import type { Activity } from "@/core/repo";
import { sendAlert } from "@/server/alerts";
import { safeEqual } from "@/server/auth";
import { config, getRepo } from "@/server/config";
import { OUTBOUND_TIMEOUT_MS, outboundError } from "@/server/http";
import { errorText } from "@/server/log";

/**
 * Daily report, run by the Vercel cron in vercel.json (around 09:00 Istanbul). Vercel calls it with
 * "Authorization: Bearer <CRON_SECRET>". It checks the database and Meta's acceptance of the
 * WhatsApp token, counts the last 24 hours, prunes old technical rows, and sends one Telegram
 * message every day: all good or not, so a missing message means the server or the cron is down.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return Response.json({ ok: false, error: "CRON_SECRET is not set" }, { status: 503 });
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const now = new Date();
  let database: ReportInput["database"];
  let activity: Activity | null = null;
  let pruned = 0;
  try {
    const started = Date.now();
    const repo = await getRepo();
    await repo.getSettings();
    database = { ok: true, ms: Date.now() - started };
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    activity = await repo.activity(new Date(now.getTime() - 86_400_000).toISOString(), monthStart);
    pruned = await repo.prune(now.toISOString());
  } catch (error) {
    database = { ok: false, error: errorText(error) };
  }

  let whatsapp: ReportInput["whatsapp"] = { state: "off" };
  const { accessToken, phoneNumberId, graphVersion } = config.whatsapp;
  if (accessToken && phoneNumberId) {
    try {
      const response = await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}?fields=id`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS),
      });
      whatsapp = response.ok
        ? { state: "ok" }
        : { state: "failed", error: `Meta answered ${response.status}. Check the access token and phone number id.` };
    } catch (error) {
      whatsapp = { state: "failed", error: outboundError("Meta", error) };
    }
  }

  const report = buildDailyReport({ shopName: config.shopName, now, database, whatsapp, activity });
  const delivered = await sendAlert(report.text);
  return Response.json({ ok: report.problems === 0, problems: report.problems, delivered, pruned }, { headers: { "Cache-Control": "no-store" } });
}
