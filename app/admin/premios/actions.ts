"use server";
import {requireOwner} from "@/lib/authz";
import {createAdminClient} from "@/lib/supabase/server";
import {revalidatePath} from "next/cache";
import {readPrizesForm} from "@/lib/monthly-prizes";
export async function saveMonthlyPrizes(form:FormData){const owner=await requireOwner();const parsed=readPrizesForm(form);if(!parsed)return {error:"Preenche os três prémios e escolhe um mês válido."};const expected=String(form.get("expected")??"")||null;if(expected&&!Number.isFinite(Date.parse(expected)))return {error:"Atualiza a página e tenta novamente."};const fields:Record<string,string>={};for(const p of parsed.prizes){fields[`p_title${p.place}`]=p.title;fields[`p_extra${p.place}`]=p.extra;}
 const {data,error}=await (createAdminClient() as any).rpc("save_monthly_prizes",{p_actor:owner.id,p_month:parsed.month+"-01",p_enabled:parsed.enabled,p_expected:expected,...fields});if(data==="stale")return {error:"Os prémios foram alterados entretanto. Atualiza a página antes de guardar."};if(error||data!=="ok")return {error:"Não foi possível guardar os prémios."};revalidatePath("/app/dashboard");revalidatePath("/admin/premios");return {ok:true};}
