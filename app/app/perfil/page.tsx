import Link from "next/link";
import {redirect} from "next/navigation";
import {Settings} from "lucide-react";
import {createClient,getCurrentProfile} from "@/lib/supabase/server";
import {getTrainerForClient,getActiveTrainersPublic} from "@/lib/trainer";
import {renderAthleteProfile} from "@/components/athlete-profile";
import {CalendarSubscribeCard} from "@/components/calendar-subscribe-card";
import {WeighInPanel} from "@/components/weigh-in-panel";
import {loadWeighIns} from "@/lib/weigh-ins";
import {chatContext} from "@/lib/chat";
import {ChatThread} from "@/components/chat-thread";
export const dynamic="force-dynamic";
export default async function PerfilPage({searchParams}:{searchParams:Promise<{tab?:string;antes?:string}>}){
 const sp=await searchParams;const profile=await getCurrentProfile();if(!profile)redirect("/login");
 if(sp.tab==="notas")redirect("/app/notas");
 if(sp.tab==="notificacoes")redirect("/app/perfil/definicoes?section=notificacoes");
 if(sp.tab==="definicoes")redirect("/app/perfil/definicoes");
 const tab=sp.tab==="calendario"||sp.tab==="chat"||sp.tab==="evolucao"?sp.tab:"atleta";
 if(tab==="evolucao"){const entries=await loadWeighIns();return <div className="space-y-4"><Link href="/app/perfil" className="inline-flex min-h-11 items-center text-sm text-gold-700 dark:text-gold-300">← Perfil</Link>{entries?<WeighInPanel entries={entries}/>:<p>As pesagens estão indisponíveis nesta conta.</p>}</div>;}
 const db=await createClient();
 let content:React.ReactNode=null;
 if(tab==="atleta"){
 const trainerId=(await getTrainerForClient(profile.id))??(await getActiveTrainersPublic())[0]?.id;
 content=await renderAthleteProfile(profile.id,trainerId??null,false,true);
 }else if(tab==="chat"){
 const context=await chatContext();content=context?<ChatThread context={context} before={sp.antes} inProfile fill/>:<p className="card p-4 text-sm">A conversa fica disponível assim que tiveres um treinador associado.</p>;
 }else{
 const {data:p}=await (db as any).from("profiles").select("calendar_feed_token,calendar_feed_last_fetched_at").eq("id",profile.id).single();
 const base=(process.env.NEXT_PUBLIC_APP_URL??"").replace(/\/$/,"");const url=p?.calendar_feed_token&&base?`${base}/api/calendar/feed/${p.calendar_feed_token}.ics`:null;
 content=<CalendarioTab feedHttpUrl={url} feedWebcalUrl={url?.replace(/^https?:\/\//,"webcal://")??null} feedLastFetchedAt={p?.calendar_feed_last_fetched_at??null}/>;
 }
 return <div className={tab==="chat"?"flex h-full min-h-72 flex-col gap-4":"client-profile mx-auto max-w-xl space-y-4"}>
 <header className="flex shrink-0 items-center justify-between gap-3"><h1 className="text-2xl font-bold">Perfil</h1><Link href="/app/perfil/definicoes" className="btn-outline inline-flex min-h-11 items-center gap-1.5 px-3 text-xs"><Settings size={15}/>Definições</Link></header>
 {tab==="atleta"&&<Link className="block text-sm text-gold-700 dark:text-gold-300" href="/app/o-meu-dia?partilha=1">LEAP+ · Preferências e partilha ›</Link>}
 <nav aria-label="Perfil" className="flex shrink-0 gap-1 rounded-xl border border-ink-900/10 p-1 dark:border-white/10">{[["atleta","Atleta"],["calendario","Calendário"],["chat","Chat com o PT"]].map(([key,label])=><Link aria-current={tab===key?"page":undefined} key={key} href={key==="atleta"?"/app/perfil":`/app/perfil?tab=${key}`} className={`flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-lg px-1 text-center text-xs ${tab===key?"bg-ink-900/5 font-semibold dark:bg-white/5":"text-ink-500"}`}>{label}</Link>)}</nav>
 {content??<p className="card p-4">Não foi possível carregar o perfil.</p>}
 {tab==="atleta"&&<Link href="/app/perfil?tab=evolucao" className="card flex min-h-12 items-center justify-between p-4 text-sm font-semibold">A tua evolução<span className="text-gold-700 dark:text-gold-300">→</span></Link>}
 </div>;
}
function CalendarioTab({
  feedHttpUrl,
  feedWebcalUrl,
  feedLastFetchedAt,
}: {
  feedHttpUrl: string | null;
  feedWebcalUrl: string | null;
  feedLastFetchedAt: string | null;
}) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-500">
        Sincroniza as tuas sessões com o calendário do telemóvel. Subscreves uma vez e
        ficam sempre atualizadas.
      </p>
      <CalendarSubscribeCard
        httpUrl={feedHttpUrl}
        webcalUrl={feedWebcalUrl}
        lastFetchedAt={feedLastFetchedAt}
      />
    </div>
  );
}
