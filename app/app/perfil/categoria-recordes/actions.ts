"use server";
import {createClient,getCurrentProfile} from "@/lib/supabase/server";
import {revalidatePath} from "next/cache";
import {isRecordDivision} from "@/lib/record-divisions";
export async function saveRecordDivision(form:FormData){const profile=await getCurrentProfile();if(!profile||profile.role!=="client"||profile.approval_status!=="approved"||profile.access_blocked)return {error:"Acesso restrito."};const division=form.get("division");if(!isRecordDivision(division))return {error:"Escolhe a tua categoria de participação."};const {data,error}=await (await createClient() as any).rpc("set_my_record_division",{p_division:division});if(error||data!=="ok")return {error:data==="already_set"?"Para corrigir a tua categoria, contacta o PT.":"Não foi possível guardar a categoria."};revalidatePath("/app/perfil");revalidatePath("/app/perfil/definicoes");revalidatePath("/app/recordes");return {ok:true};}
