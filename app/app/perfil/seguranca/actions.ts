"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { setFlash } from "@/lib/flash";
import { logError } from "@/lib/errors";

// ════════════════════════════════════════════════════════════════
// 2FA · server actions de enrollment/desactivação.
//
// SEC (H-A, audit jun/2026): qualquer MUDANÇA de 2FA tem de exigir
// re-autenticação no próprio pedido — não basta o cookie de sessão.
// Caso contrário, um cookie roubado (XSS, MITM em wifi, cookie sync)
// permite account takeover:
//   • sem 2FA → atacante AAL1 enrola um factor com a secret DELE e
//     tranca a vítima fora da conta no próximo login;
//   • com 2FA → atacante desliga a 2FA sem provar posse do 2º factor.
//
// Estratégia:
//   • enroll do PRIMEIRO factor: não há AAL2 possível (ainda não há
//     factor), por isso exigimos a PASSWORD no mesmo form ("sudo") e
//     confirmamo-la com signInWithPassword ANTES de mfa.enroll.
//   • unenroll: exigimos um challenge TOTP ACTUAL (código fresco) e
//     validamo-lo com challengeAndVerify antes de desactivar. NB: não
//     redirecionamos para /login/2fa porque essa página é satisfeita
//     por um "trusted device" (cookie) sem elevar o AAL — o que
//     deixaria a porta aberta. O challenge inline é à prova disso.
// ════════════════════════════════════════════════════════════════

/** Confirma a password do user autenticado ("sudo"). Usado para gate do
 *  primeiro enrollment, onde AAL2 ainda não é possível. */
async function verifyPasswordSudo(password: string): Promise<boolean> {
  if (!password) return false;
  const user = await getAuthUser();
  if (!user?.email) return false;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: user.email,
    password,
  });
  return !error;
}

export async function startEnrollAction(formData: FormData) {
  const user = await getAuthUser(); // M10: valida JWT (fluxo sensível de 2FA)
  if (!user) redirect("/login");

  // H-A: re-auth por password antes de criar o factor.
  const password = String(formData.get("password") ?? "");
  if (!(await verifyPasswordSudo(password))) {
    return { error: "Password incorrecta. Confirma a tua password para activar a 2FA." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "LEAP Fitness Studio",
  });
  if (error || !data) {
    logError("startEnrollAction", error);
    return { error: "Não foi possível iniciar a configuração 2FA. Tenta novamente." };
  }
  return {
    factorId: data.id,
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
  };
}

export async function confirmEnrollAction(formData: FormData) {
  const user = await getAuthUser(); // M10: valida JWT (fluxo sensível de 2FA)
  if (!user) redirect("/login");

  const factorId = String(formData.get("factorId") ?? "");
  const code = String(formData.get("code") ?? "").trim();
  if (!factorId || !/^\d{6}$/.test(code)) {
    await setFlash("Código inválido.", "error");
    redirect(safeReturn(formData) ?? "/app/perfil?tab=perfil");
  }

  const supabase = await createClient();
  const { error } = await (supabase.auth.mfa as any).challengeAndVerify({
    factorId,
    code,
  });
  if (error) {
    logError("confirmEnrollAction", error);
    await supabase.auth.mfa.unenroll({ factorId }).catch(() => {});
    await setFlash("Código inválido. Tenta de novo.", "error");
    redirect(safeReturn(formData) ?? "/app/perfil?tab=perfil");
  }

  await setFlash("2FA activada com sucesso");
  revalidatePath("/app/perfil");
  revalidatePath("/app/perfil/definicoes");
  revalidatePath("/admin/seguranca");
  redirect(safeReturn(formData) ?? "/app/perfil?tab=perfil");
}

export async function unenrollAction(formData: FormData) {
  const user = await getAuthUser(); // M10: valida JWT (fluxo sensível de 2FA)
  if (!user) redirect("/login");

  const factorId = String(formData.get("factorId") ?? "");
  if (!factorId) {
    await setFlash("Factor não encontrado.", "error");
    redirect(safeReturn(formData) ?? "/app/perfil?tab=perfil");
  }

  const supabase = await createClient();

  // H-A: exige challenge MFA ACTUAL — um código TOTP fresco — antes de
  // desactivar. challengeAndVerify valida o código contra o factor (e
  // eleva o AAL), garantindo que quem desliga a 2FA tem mesmo o 2º factor,
  // mesmo que a sessão venha de um cookie roubado ou de um device confiado.
  const code = String(formData.get("code") ?? "").trim();
  if (!/^\d{6}$/.test(code)) {
    await setFlash("Introduz o código 2FA actual para desactivar.", "error");
    redirect(safeReturn(formData) ?? "/app/perfil?tab=perfil");
  }
  const { error: verifyError } = await (supabase.auth.mfa as any).challengeAndVerify({
    factorId,
    code,
  });
  if (verifyError) {
    logError("unenrollAction:verify", verifyError);
    await setFlash("Código inválido. A 2FA não foi desactivada.", "error");
    redirect(safeReturn(formData) ?? "/app/perfil?tab=perfil");
  }

  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) {
    logError("unenrollAction", error);
    await setFlash("Não foi possível desactivar 2FA.", "error");
  } else {
    await setFlash("2FA desactivada");
  }
  revalidatePath("/app/perfil");
  revalidatePath("/app/perfil/definicoes");
  revalidatePath("/admin/seguranca");
  redirect(safeReturn(formData) ?? "/app/perfil?tab=perfil");
}

// Whitelist do caminho de retorno após acção 2FA. Permite à UI embutida
// em /app/perfil voltar à tab "Perfil" e ao admin (/admin/seguranca)
// voltar ao seu próprio ecrã, sem expor um open-redirect.
function safeReturn(formData: FormData): string | null {
  const r = String(formData.get("returnTo") ?? "").trim();
  if (
    r === "/app/perfil/definicoes?section=seguranca" ||
    r === "/app/perfil" ||
    r === "/app/perfil?tab=perfil" ||
    r === "/admin/seguranca"
  ) {
    return r;
  }
  return null;
}
