import {announcementReaders} from "@/lib/announcement-readers";
import {AnnouncementReaders} from "@/components/announcement-readers";
import {savedAnnouncementDrafts,savedAnnouncementDraft} from "@/lib/announcement-drafts";
import Link from "next/link";
import {Plus,ChevronRight,FileText,Trophy,ArrowLeft} from "lucide-react";
import {DECEMBER_RANKING_DRAFT} from "@/lib/announcement-presets";
import {podiumDrafts,podiumDraftSummaries} from "@/lib/podium-drafts";
import {PodiumDraftCard,CreatePodiumDraft} from "@/components/podium-draft-card";
import {requireOwner} from "@/lib/authz";
import {createAdminClient} from "@/lib/supabase/server";
import {AnnouncementEditor,RetireAnnouncement} from "@/components/announcement-editor";
import {AnnouncementContent} from "@/components/announcement-content";
import {currentPeriodLisbon} from "@/lib/ranking-periods";
export const dynamic="force-dynamic";
export const metadata={title:"Comunicados · LEAP",robots:{index:false,follow:false}};
type Notice={id:string;title:string;published_at:string;expires_at:string;active:boolean;opens?:{count:number}[]};
function date(value:string){return new Date(value).toLocaleDateString("pt-PT",{timeZone:"Europe/Lisbon",day:"numeric",month:"short",year:"numeric"});}
function state(a:Notice){return !a.active?"Retirado":new Date(a.expires_at)>new Date()?"Ativo":"Expirado";}
export default async function AnnouncementsPage({searchParams}: {searchParams:Promise<{tab?:string;draft?:string;notice?:string}>}){
 await requireOwner();const sp=await searchParams;const tab=sp.tab==="publicados"?"publicados":sp.tab==="novo"?"novo":"rascunhos";
 const db=createAdminClient() as any;
 const [drafts,published,rulesResult,saved]=await Promise.all([
  podiumDraftSummaries(),
  db.from("leap_announcements").select(tab==="publicados"?"id,title,published_at,expires_at,active,opens:leap_announcement_reads(count)":"id,title,published_at,expires_at,active").order("published_at",{ascending:false}).limit(50),
  db.from("leap_announcements").select("id").eq("id",DECEMBER_RANKING_DRAFT.id).maybeSingle(),
  savedAnnouncementDrafts(),
 ]);
 const items=(published.data??[]) as Notice[];const rulesReady=!rulesResult.error&&!rulesResult.data&&!saved.some(d=>d.id===DECEMBER_RANKING_DRAFT.id);
 const selectedDraft=tab==="rascunhos"?drafts.find(d=>d.id===sp.draft):undefined;
 const selectedRules=tab==="rascunhos"&&rulesReady&&sp.draft===DECEMBER_RANKING_DRAFT.id;
 const savedDetail=tab==="rascunhos"&&saved.some(d=>d.id===sp.draft)?await savedAnnouncementDraft(sp.draft!):null;
 const selectedNotice=tab==="publicados"?items.find(a=>a.id===sp.notice):undefined;
 const [detail,readers]=selectedNotice?await Promise.all([
  db.from("leap_announcements").select("title,body,jpeg").eq("id",selectedNotice.id).maybeSingle(),
  announcementReaders(selectedNotice.id),
 ]):[null,null];
 const draftDetail=selectedDraft?(await podiumDrafts(selectedDraft.id))[0]:null;

 const count=drafts.length+saved.length+(rulesReady?1:0);
 return <div className="mx-auto max-w-xl space-y-4">
  <Link href="/admin/dashboard" className="inline-flex min-h-11 items-center gap-1 text-sm text-gold-700 dark:text-gold-300"><ArrowLeft size={15} aria-hidden="true"/>Dashboard</Link>
  <header className="flex items-center justify-between gap-3"><h1 className="text-2xl font-bold">Comunicados</h1><Link href="/admin/comunicados?tab=novo" aria-current={tab==="novo"?"page":undefined} className="btn-primary inline-flex items-center gap-1.5"><Plus size={16} aria-hidden="true"/>Novo</Link></header>
  <nav aria-label="Comunicados" className="grid grid-cols-2 gap-1 rounded-full bg-ink-900/5 p-1 dark:bg-white/5">{[{key:"rascunhos",title:"Rascunhos",count},{key:"publicados",title:"Publicados",count:items.length}].map(t=><Link key={t.key} href={`/admin/comunicados?tab=${t.key}`} aria-current={tab===t.key?"page":undefined} className={`flex min-h-11 items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold ${tab===t.key?"bg-white shadow-sm dark:bg-white/10":"text-ink-500"}`}>{t.title}<span className="text-xs tabular-nums">{t.count}</span></Link>)}</nav>
  {published.error&&<p role="alert" className="text-sm text-red-600">Não foi possível carregar os publicados.</p>}
  {rulesResult.error&&<p role="alert" className="text-sm text-red-600">Não foi possível carregar o rascunho das regras.</p>}
  {tab==="novo"?<AnnouncementEditor/>:tab==="rascunhos"?<>
   {(draftDetail||selectedRules||savedDetail)&&<Link href="/admin/comunicados?tab=rascunhos" className="inline-flex min-h-11 items-center gap-1 text-sm text-gold-700 dark:text-gold-300"><ArrowLeft size={15} aria-hidden="true"/>Rascunhos</Link>}
   {draftDetail?<PodiumDraftCard key={draftDetail.id+draftDetail.generated_at} draft={draftDetail}/>:savedDetail?<AnnouncementEditor key={savedDetail.id+savedDetail.updated_at} draft={savedDetail}/>:selectedRules?<AnnouncementEditor draft={DECEMBER_RANKING_DRAFT}/>:<>
    <div className="space-y-3">{saved.map(d=><DraftRow key={d.id} id={d.id} title={d.title||"Sem título"} subtitle={`Guardado · ${date(d.updated_at)}`}/>)}{drafts.map(d=><DraftRow key={d.id} id={d.id} title={d.title} subtitle={`${d.provisional?"Prévia":"Pronto para publicar"} · ${date(d.generated_at)}`} podium/>)}{rulesReady&&<DraftRow id={DECEMBER_RANKING_DRAFT.id} title={DECEMBER_RANKING_DRAFT.title} subtitle="Não enviado"/>}{!count&&<p className="card p-5 text-sm text-ink-500">Sem rascunhos.</p>}</div>
    {!drafts.some(d=>d.period.startsWith(currentPeriodLisbon().slice(0,7)))&&<CreatePodiumDraft/>}
   </>}
  </>:selectedNotice&&detail?.data?<>
   <Link href="/admin/comunicados?tab=publicados" className="inline-flex min-h-11 items-center gap-1 text-sm text-gold-700 dark:text-gold-300"><ArrowLeft size={15} aria-hidden="true"/>Publicados</Link>
   <AnnouncementReaders key={selectedNotice.id} readers={readers}/>
   <section className="card overflow-hidden"><AnnouncementContent title={detail.data.title} body={detail.data.body} photo={detail.data.jpeg?`data:image/jpeg;base64,${detail.data.jpeg}`:null}/><div className="space-y-3 border-t border-ink-900/10 p-4 dark:border-white/10"><p className="text-xs text-ink-500">{state(selectedNotice)} · {date(selectedNotice.published_at)}</p>{state(selectedNotice)==="Ativo"&&<RetireAnnouncement id={selectedNotice.id}/>}</div></section>
  </>:<div className="space-y-3">{items.map(a=><Link key={a.id} href={`/admin/comunicados?tab=publicados&notice=${a.id}`} className="card flex min-h-20 items-center gap-3 p-4"><FileText size={19} aria-hidden="true" className="shrink-0 text-ink-500"/><span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{a.title}</span><span className="mt-1 block text-xs text-ink-500">{date(a.published_at)} · {state(a)} · {a.opens?.[0]?.count===1?"1 abertura":(a.opens?.[0]?.count??0)+" aberturas"}</span></span><ChevronRight size={17} aria-hidden="true" className="shrink-0 text-ink-500"/></Link>)}{!items.length&&!published.error&&<p className="card p-5 text-sm text-ink-500">Ainda não publicaste comunicados.</p>}</div>}
 </div>;
}
function DraftRow({id,title,subtitle,podium=false}:{id:string;title:string;subtitle:string;podium?:boolean}){const Icon=podium?Trophy:FileText;return <Link href={`/admin/comunicados?tab=rascunhos&draft=${id}`} className="card flex min-h-20 items-center gap-3 p-4"><Icon size={20} aria-hidden="true" className="shrink-0 text-gold-600 dark:text-gold-300"/><span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{title}</span><span className="mt-1 block text-xs text-ink-500">{subtitle}</span></span><span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-gold-700 dark:text-gold-300">Rever<ChevronRight size={16} aria-hidden="true"/></span></Link>;}
