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
