import { handleNutritionEvent } from "@/lib/nutrition/stripe";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response(null, { status: 400 });
  const limit = 512 * 1024;
  if (Number(request.headers.get("content-length")) > limit) return new Response(null, { status: 413 });
  try {
    const body = await request.text();
    if (body.length > limit) return new Response(null, { status: 413 });
    const status = await handleNutritionEvent(body, signature);
    return new Response(null, { status });
  } catch {
    // Retry transport and persistence failures. Never log the body or a checkout URL.
    console.error("[nutrition-stripe] Falha na verificação ou gravação do evento.");
    return new Response(null, { status: 500 });
  }
}
