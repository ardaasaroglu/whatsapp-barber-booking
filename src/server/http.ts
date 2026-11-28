import type { ServiceResult } from "@/core/service";

/** Every call to Meta or Telegram gives up after this long, so a hung service cannot hold a request open. */
export const OUTBOUND_TIMEOUT_MS = 10_000;

/** Names a failed outbound call: a timeout, or whatever the network said. */
export function outboundError(service: string, error: unknown, timeoutMs = OUTBOUND_TIMEOUT_MS): string {
  if (error instanceof Error && error.name === "TimeoutError") return `${service} did not answer within ${timeoutMs / 1000} s`;
  return `${service} unreachable: ${error instanceof Error ? error.message : String(error)}`.slice(0, 240);
}

/** Service result → JSON response with the right status code. */
export function respond(result: ServiceResult): Response {
  if (result.ok) return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  const { status, ...body } = result;
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}
