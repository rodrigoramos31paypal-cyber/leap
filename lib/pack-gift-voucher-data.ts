import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import type { GiftVoucherInput } from "@/lib/pack-gift-voucher";

/** Private data source, shared by the buyer-only download and service-only mail worker. */
export async function loadConfirmedGiftVoucher(purchaseId: string, expectedBuyerId?: string) {
  const db = createAdminClient() as any;
  const { data: gift, error: giftError } = await db.from("leap_pack_gifts")
    .select("purchase_id,buyer_id,recipient_name,message,manual_delivery")
    .eq("purchase_id", purchaseId).maybeSingle();
  if (giftError) throw Error("VOUCHER_READ_FAILED");
  if (!gift || (expectedBuyerId && gift.buyer_id !== expectedBuyerId)) return null;
  const [{ data: purchase, error: purchaseError }, { data: buyer, error: buyerError }, identity] = await Promise.all([
    db.from("purchases").select("id,status,gift_buyer_id,pack_snapshot,sessions_total,session_type,confirmed_at")
      .eq("id", purchaseId).eq("gift_buyer_id", gift.buyer_id).eq("status", "confirmed").maybeSingle(),
    db.from("profiles").select("full_name,role").eq("id", gift.buyer_id).maybeSingle(),
    db.rpc("leap_pack_gift_identity", { p_client: gift.buyer_id }),
  ]);
  if (purchaseError || buyerError || identity.error) throw Error("VOUCHER_READ_FAILED");
  const account = identity.data?.[0];
  if (!purchase || buyer?.role !== "client" || !account?.eligible || !account.email || !purchase.confirmed_at) return null;
  const input: GiftVoucherInput = {
    giftId: purchaseId,
    recipientName: gift.recipient_name,
    buyerName: buyer.full_name,
    message: gift.message,
    sessions: purchase.sessions_total,
    sessionType: purchase.session_type,
    packName: purchase.pack_snapshot?.name ?? "Pack de treino LEAP",
    issuedAt: purchase.confirmed_at,
    preview: false,
  };
  return { input, buyerEmail: account.email as string, manualDelivery: gift.manual_delivery === true };
}
