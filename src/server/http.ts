import type { ServiceResult } from "@/core/service";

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
