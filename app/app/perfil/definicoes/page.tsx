import {PushSubscribeCard} from "@/components/push-subscribe-card";
import Link from "next/link";
import {redirect} from "next/navigation";
import {createClient,getSessionUser} from "@/lib/supabase/server";
import {ProfileAvatarPicker} from "@/components/leap-profile-avatar";
import {loadOwnAvatar} from "@/components/leap-profile-avatar-data";
import {RecordParticipationForm} from "@/components/record-participation-form";
import {ownRecordDivision} from "@/lib/record-participation";
import {NotificationCategoryPrefs,type CategoryPrefs} from "@/components/notification-category-prefs";
import {CLIENT_CATEGORIES} from "@/lib/notifications-config";
import {LeaderboardToggle} from "@/components/leaderboard-toggle";
import {DeleteAccountSection} from "@/components/delete-account-section";
import {listVerifiedFactors} from "@/lib/mfa";
import {displayName} from "@/lib/streak";
import {ShieldCheck,UserRound,Trophy,Medal,Bell,KeyRound,Trash2,ChevronDown} from "lucide-react";
import {EnrollCard} from "../seguranca/enroll-card";
import {unenrollAction} from "../seguranca/actions";
import {changePasswordAction,updateProfileAction} from "../actions";
export const dynamic="force-dynamic";
export default async function SettingsPage({searchParams}:{searchParams:Promise<{section?:string;ok?:string}>}){
 const user=await getSessionUser();if(!user)redirect("/login");
 const {section,ok}=await searchParams;const db=await createClient();
 const [{data:profile},factors,avatar,division,{data:preferenceRows}]=await Promise.all([
 (db as any).from("profiles").select("*").eq("id",user.id).single(),listVerifiedFactors(),loadOwnAvatar(user.id),ownRecordDivision(),
 (db as any).from("notification_preferences").select("kind,email_enabled,push_enabled").eq("user_id",user.id)]);
 const prefs:CategoryPrefs={};for(const r of preferenceRows??[])prefs[r.kind]={email:r.email_enabled!==false,push:r.push_enabled!==false};
 const name=displayName(profile?.full_name);const hasFactor=factors.length>0;
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon"}).format(new Date());
 return <div className="mx-auto max-w-xl space-y-4"><Link href="/app/perfil" className="inline-flex min-h-11 items-center text-sm font-semibold text-gold-700 dark:text-gold-300">← Voltar ao perfil</Link><h1 className="text-2xl font-bold">Definições</h1>{ok&&<p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">Perfil atualizado.</p>}
      <PushSubscribeCard persistent/>
      <h2 className="pt-1 text-xs font-semibold uppercase tracking-widest text-ink-500">Perfil e participação</h2>
      <details id="dados" className="card scroll-mt-24 p-4" open={section==="dados"}><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold"><UserRound size={16} aria-hidden="true"/>Dados pessoais e fotografia<ChevronDown size={15} aria-hidden="true" className="ml-auto shrink-0 text-ink-500"/></summary><div className="mt-4"><ProfileAvatarPicker name={name} avatar={avatar}/></div>
      <form action={updateProfileAction} className="mt-4 space-y-4">
        <div>
          <label className="label" htmlFor="full-name">Nome completo</label>
          <input id="full-name" name="full_name" defaultValue={profile?.full_name ?? ""} required className="input" />
        </div>
        <div>
          <label className="label" htmlFor="profile-email">Email</label>
          <input id="profile-email" value={profile?.email ?? ""} disabled className="input bg-bone-100 text-ink-500" />
        </div>
        <div>
          <label className="label" htmlFor="phone">Telemóvel</label>
          <input id="phone" name="phone" defaultValue={profile?.phone ?? ""} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="birth-date">Data de nascimento (opcional)</label>
          <input
            id="birth-date" name="date_of_birth"
            type="date"
            defaultValue={profile?.date_of_birth ?? ""}
            max={today}
            className="input"
          />
        </div>
        <button type="submit" className="btn-primary w-full">Guardar</button>
      </form>

      </details>
      <details id="privacidade" className="card scroll-mt-24 p-4"><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold"><Trophy size={16} aria-hidden="true"/>Privacidade e ranking<ChevronDown size={15} aria-hidden="true" className="ml-auto shrink-0 text-ink-500"/></summary><div className="mt-4"><LeaderboardToggle initialVisible={!profile?.leaderboard_opt_out}/></div></details>
      <details id="categoria" className="card scroll-mt-24 p-4" open={section==="categoria"}><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold"><Medal size={16} aria-hidden="true"/>Categoria nos recordes<ChevronDown size={15} aria-hidden="true" className="ml-auto shrink-0 text-ink-500"/></summary><div className="mt-4"><RecordParticipationForm division={division}/></div></details>
      <h2 className="pt-2 text-xs font-semibold uppercase tracking-widest text-ink-500">Avisos e segurança</h2>
      <details id="notificacoes" className="card scroll-mt-24 p-4" open={section==="notificacoes"}><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold"><Bell size={16} aria-hidden="true"/>Preferências de notificações<ChevronDown size={15} aria-hidden="true" className="ml-auto shrink-0 text-ink-500"/></summary><div className="mt-4"><NotificationCategoryPrefs categories={CLIENT_CATEGORIES} initial={prefs}/><Link href="/app/notificacoes" className="mt-3 inline-flex min-h-11 items-center text-sm text-gold-700 dark:text-gold-300">Ver notificações recebidas →</Link></div></details>

      <details id="seguranca" className="card scroll-mt-24 p-4" open={section==="seguranca"}><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold"><ShieldCheck size={16} aria-hidden="true"/>Verificação em dois passos<ChevronDown size={15} aria-hidden="true" className="ml-auto shrink-0 text-ink-500"/></summary><div className="mt-4">

        {hasFactor ? (
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
                <ShieldCheck size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">2FA está activa</div>
                <div className="text-xs text-ink-500">
                  Vais ter de meter um código do teu app de autenticação ao entrares
                  em dispositivos novos.
                </div>
              </div>
            </div>
            {factors.map((f: any) => (
              <form
                key={f.id}
                action={unenrollAction}
                className="space-y-2 rounded-lg border border-ink-900/10 bg-bone-50 px-3 py-2"
              >
                <input type="hidden" name="factorId" value={f.id} />
                <input type="hidden" name="returnTo" value="/app/perfil/definicoes?section=seguranca" />
                <div className="text-xs">
                  <div className="font-semibold">{f.friendly_name || "Authenticator app"}</div>
                  <div className="text-ink-500">
                    Configurado em {new Date(f.created_at).toLocaleDateString("pt-PT")}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    name="code"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    autoComplete="one-time-code"
                    className="input flex-1 text-center font-mono tracking-[0.3em]"
                    placeholder="Código 2FA"
                    aria-label="Código 2FA actual"
                  />
                  <button className="btn-outline shrink-0 text-xs text-red-700 hover:bg-red-50 border-red-200">
                    Desactivar
                  </button>
                </div>
              </form>
            ))}
          </div>
        ) : (
          <EnrollCard returnTo="/app/perfil/definicoes?section=seguranca" />
        )}
      </div></details>

      <details id="password" className="card scroll-mt-24 p-4" open={section==="password"}><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold"><KeyRound size={16} aria-hidden="true"/>Mudar palavra-passe<ChevronDown size={15} aria-hidden="true" className="ml-auto shrink-0 text-ink-500"/></summary><div className="mt-4">

        <form action={changePasswordAction} className="mt-4 space-y-4">
          <div>
            <label className="label" htmlFor="current-password">Palavra-passe atual</label>
            <input
              id="current-password" name="current_password"
              type="password"
              required
              autoComplete="current-password"
              className="input"
              placeholder="A tua palavra-passe atual"
            />
          </div>
          <div>
            <label className="label" htmlFor="new-password">Nova palavra-passe</label>
            <input
              id="new-password" name="password"
              type="password"
              minLength={8}
              required
              autoComplete="new-password"
              className="input"
              placeholder="Mínimo 8 caracteres"
            />
          </div>
          <div>
            <label className="label" htmlFor="confirm-password">Confirmar nova palavra-passe</label>
            <input
              id="confirm-password" name="confirm"
              type="password"
              minLength={8}
              required
              autoComplete="new-password"
              className="input"
            />
          </div>
          <button type="submit" className="btn-primary w-full">Atualizar palavra-passe</button>
        </form>
      </div></details>

      <h2 className="pt-2 text-xs font-semibold uppercase tracking-widest text-ink-500">Conta</h2>
      <details className="card p-4"><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-red-600"><Trash2 size={16} aria-hidden="true"/>Apagar conta<ChevronDown size={15} aria-hidden="true" className="ml-auto shrink-0 text-ink-500"/></summary><div className="mt-4"><DeleteAccountSection/></div></details>

</div>;
}
