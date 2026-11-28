import type { Instrumentation } from "next";

/**
 * Any error a route or page throws lands in the app log, so the next morning's Telegram report
 * shows it. Vercel's free plan keeps runtime logs only briefly; this keeps a short line for 45 days.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { errorText, safeLog } = await import("./server/log");
  await safeLog("error", `${request.method} ${context.routePath}: ${errorText(error)}`);
};
