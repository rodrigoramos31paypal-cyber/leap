import "server-only";
import {createAdminClient,getCurrentProfile} from "@/lib/supabase/server";
export type Announcement={id:string;title:string;body:string;photo:string|null};
export async function nextAnnouncement():Promise<Announcement|null>{
 const p=await getCurrentProfile();if(!p||p.role!=="client"||p.access_blocked||p.approval_status!=="approved")return null;
 const db=createAdminClient() as any;const now=new Date().toISOString();
 const {data:items,error}=await db.from("leap_announcements").select("id,title,body").eq("active",true).lte("published_at",now).gt("expires_at",now).order("published_at").limit(100);
 if(error||!items?.length)return null;
 const {data:reads,error:readError}=await db.from("leap_announcement_reads").select("announcement_id").eq("client_id",p.id).in("announcement_id",items.map((a:any)=>a.id));if(readError)return null;
 const seen=new Set((reads??[]).map((r:any)=>r.announcement_id));const item=items.find((a:any)=>!seen.has(a.id));if(!item)return null;
 const {data:full}=await db.from("leap_announcements").select("jpeg").eq("id",item.id).eq("active",true).gt("expires_at",new Date().toISOString()).maybeSingle();
 return full?{...item,photo:full.jpeg?`data:image/jpeg;base64,${full.jpeg}`:null}:null;
}

export type AnnouncementSummary={id:string;title:string;published_at:string;seen:boolean};
export async function recentAnnouncements():Promise<AnnouncementSummary[]>{
 const p=await getCurrentProfile();if(!p||p.role!=="client"||p.access_blocked||p.approval_status!=="approved")return [];
 const db=createAdminClient() as any;const now=new Date().toISOString();
 const {data:items,error}=await db.from("leap_announcements").select("id,title,published_at").eq("active",true).lte("published_at",now).gt("expires_at",now).order("published_at",{ascending:false}).limit(50);
 if(error||!items?.length)return [];
 const {data:reads,error:readError}=await db.from("leap_announcement_reads").select("announcement_id").eq("client_id",p.id).in("announcement_id",items.map((a:any)=>a.id));
 if(readError)return [];
 const seen=new Set((reads??[]).map((r:any)=>r.announcement_id));return items.map((a:any)=>({...a,seen:seen.has(a.id)}));
}
export async function publishedAnnouncement(id:string):Promise<Announcement|null>{
 const p=await getCurrentProfile();if(!p||p.role!=="client"||p.access_blocked||p.approval_status!=="approved"||typeof id!=="string"||!id.match(/^[0-9a-f-]{36}$/i))return null;
 const now=new Date().toISOString();const {data,error}=await (createAdminClient() as any).from("leap_announcements").select("id,title,body,jpeg").eq("id",id).eq("active",true).lte("published_at",now).gt("expires_at",now).maybeSingle();
 return error||!data?null:{id:data.id,title:data.title,body:data.body,photo:data.jpeg?`data:image/jpeg;base64,${data.jpeg}`:null};
}

export async function acknowledgeClientAnnouncement(id:string){const p=await getCurrentProfile();if(!p||p.role!=="client"||p.access_blocked||p.approval_status!=="approved")return {error:"Acesso restrito."};const db=createAdminClient() as any;const {data:a}=await db.from("leap_announcements").select("id").eq("id",id).eq("active",true).gt("expires_at",new Date().toISOString()).maybeSingle();if(!a)return {ok:true};const {error}=await db.from("leap_announcement_reads").upsert({announcement_id:id,client_id:p.id},{onConflict:"announcement_id,client_id",ignoreDuplicates:true});return error?{error:"Não foi possível confirmar a leitura. Tenta novamente."}:{ok:true};}
