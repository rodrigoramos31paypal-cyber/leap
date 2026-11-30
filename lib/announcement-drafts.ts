import "server-only";
import {requireOwner} from "@/lib/authz";
import {createAdminClient} from "@/lib/supabase/server";
export type SavedAnnouncementDraft={id:string;title:string;body:string;days:number;photo:string|null;updated_at:string};
export async function savedAnnouncementDrafts(){await requireOwner();const {data,error}=await (createAdminClient() as any).from("leap_announcement_drafts").select("id,title,updated_at").order("updated_at",{ascending:false}).limit(100);if(error)throw new Error("Não foi possível carregar os rascunhos guardados.");return (data??[]) as Pick<SavedAnnouncementDraft,"id"|"title"|"updated_at">[];}
export async function savedAnnouncementDraft(id:string):Promise<SavedAnnouncementDraft|null>{await requireOwner();const {data,error}=await (createAdminClient() as any).from("leap_announcement_drafts").select("id,title,body,days,jpeg,updated_at").eq("id",id).maybeSingle();return error||!data?null:{id:data.id,title:data.title,body:data.body,days:data.days,updated_at:data.updated_at,photo:data.jpeg?`data:image/jpeg;base64,${data.jpeg}`:null};}
