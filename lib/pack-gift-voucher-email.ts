import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { emailEnabled, emailTemplates, sendEmail } from "@/lib/email";
import { loadConfirmedGiftVoucher } from "@/lib/pack-gift-voucher-data";
import { logError } from "@/lib/errors";

/** The durable queue lives in the existing database; the existing reminder cron retries it. */
export async function dispatchGiftVoucherEmails(purchaseId?: string, limit = 2) {
  if (!emailEnabled()) return { sent: 0, pending: 0 };
  const db = createAdminClient() as any;
  const { data: jobs, error } = await db.rpc("leap_claim_pack_gift_vouchers", {
    p_purchase: purchaseId ?? null, p_limit: Math.max(1, Math.min(2, limit)),
  });
  if (error) {
    logError("giftVoucherEmail", { stage: "claim", code: "QUEUE_UNAVAILABLE" });
    return { sent: 0, pending: 0 };
  }
  let sent = 0, pending = 0;
  for (const job of jobs ?? []) {
    let providerId: string | null = null, failure = "SEND_FAILED";
    try {
      const voucher = await loadConfirmedGiftVoucher(job.purchase_id);
      if (!voucher) throw Error("VOUCHER_UNAVAILABLE");
      // Payment screens and reminder checks do not load the PDF library until a paid job exists.
      const { generateGiftVoucher } = await import("@/lib/pack-gift-voucher");
      const bytes = await generateGiftVoucher(voucher.input);
      const tpl = emailTemplates.giftVoucher({ buyerName: voucher.input.buyerName || "atleta", recipientName: voucher.input.recipientName, manualDelivery: voucher.manualDelivery, href: `https://leapfitnesstudio.com/app/oferecer/${job.purchase_id}` });
      const result = await sendEmail({ to: voucher.buyerEmail, ...tpl,
        idempotencyKey: `leap-gift-voucher/${job.purchase_id}/v1`, timeoutMs: 8000,
        attachments: [{ filename: "Vale-oferta-LEAP.pdf", content: Buffer.from(bytes).toString("base64"), content_type: "application/pdf" }],
      });
      if (result.ok && result.id) providerId = result.id;
      else failure = result.error === "disabled" ? "EMAIL_DISABLED" : "PROVIDER_UNCONFIRMED";
    } catch { failure = "VOUCHER_OR_SEND_FAILED"; }
    const { data: finished, error: finishError } = await db.rpc("leap_finish_pack_gift_voucher", {
      p_purchase: job.purchase_id, p_lease: job.lease_token, p_sent: !!providerId,
      p_provider_message_id: providerId, p_error_code: providerId ? null : failure,
    });
    if (providerId && finished && !finishError) sent++;
    else {
      pending++;
      logError("giftVoucherEmail", { stage: finishError ? "receipt" : "send", code: providerId ? "RECEIPT_UNCONFIRMED" : failure });
    }
  }
  return { sent, pending };
}
