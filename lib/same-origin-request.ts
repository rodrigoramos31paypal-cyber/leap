import type { NextRequest } from "next/server";
export function isSameOriginRequest(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin || request.headers.get("sec-fetch-site") === "cross-site") return false;
  try { return new URL(origin).host === request.headers.get("host"); } catch { return false; }
}
