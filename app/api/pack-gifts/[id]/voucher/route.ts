import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/supabase/server";
import { loadConfirmedGiftVoucher } from "@/lib/pack-gift-voucher-data";
import { generateGiftVoucher } from "@/lib/pack-gift-voucher";
import { logError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "Vary": "Cookie", "X-Robots-Tag": "noindex, nofollow" };
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "client" || profile.approval_status !== "approved" || profile.access_blocked) return NextResponse.json({ error: "Acesso restrito." }, { status: 401, headers });
  const { id } = await params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: "Vale indisponível." }, { status: 404, headers });
  const throttle = await rateLimit("generic", `gift-voucher:${profile.id}`);
  if (!throttle.success) return NextResponse.json({ error: "Aguarda um momento antes de descarregar novamente." }, { status: 429, headers: { ...headers, "Retry-After": String(throttle.retryAfterSeconds) } });
  try {
    const voucher = await loadConfirmedGiftVoucher(id, profile.id);
    if (!voucher) return NextResponse.json({ error: "Vale indisponível." }, { status: 404, headers });
    const bytes = await generateGiftVoucher(voucher.input);
    return new NextResponse(new Uint8Array(bytes), { headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="Vale-oferta-LEAP.pdf"' } });
  } catch {
    logError("giftVoucherDownload", { code: "VOUCHER_FAILED" });
    return NextResponse.json({ error: "Não foi possível preparar o vale. Tenta novamente." }, { status: 503, headers });
  }
}
