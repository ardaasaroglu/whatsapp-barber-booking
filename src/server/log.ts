import type { LogKind } from "@/core/repo";
import { getRepo } from "./config";

/**
 * Writes a line to the app log for the daily report. Best effort: logging must never break the
 * request it describes, and when the database itself is down the console (Vercel logs) still has it.
 */
export async function safeLog(kind: LogKind, detail?: string): Promise<void> {
  try {
    await (await getRepo()).log(kind, detail);
  } catch (error) {
    console.error("[log] could not record", kind, detail ?? "", error);
  }
}

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/\s+/g, " ").slice(0, 240);
