"use client";
// Background work uses independent HTTP requests, never the navigation/action queue.
export async function backgroundRequest<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST", credentials: "same-origin", cache: "no-store",
    headers: body === undefined ? undefined : {"Content-Type":"application/json"},
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) throw new Error("Background request failed");
  return response.json();
}
