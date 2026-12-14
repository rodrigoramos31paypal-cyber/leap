"use server";
import {privateOrganizationEnabled} from "@/lib/private-organization";
import {requireOwner} from "@/lib/authz";
import {createClient} from "@/lib/supabase/server";
import {revalidatePath} from "next/cache";
export async function mutateMyDay(action:string,payload:Record<string,unknown>,options?:{deferAgendaRefresh?:boolean}):Promise<{error?:string}>{
 await requireOwner();
 if(!["create","update","toggle","delete","stop_series"].includes(action))return {error:"Ação inválida."};
 const db=await createClient();const {error}=await (db as any).rpc(privateOrganizationEnabled()?"my_day_project_mutate":"my_day_mutate",{p_action:action,p_payload:payload});
 if(error){const messages=["Podes destacar até três prioridades por dia.","A tarefa foi alterada. Atualiza a página e tenta novamente.","Seleciona os dias da semana, incluindo o dia inicial.","Fim de recorrência inválido.","Título ou data inválidos."];
 return {error:messages.includes(error.message)?error.message:"Não foi possível guardar a tarefa. Atualiza a página e tenta novamente."};}
 revalidatePath("/admin/o-meu-dia","layout");
 if(!options?.deferAgendaRefresh)revalidatePath("/admin/agenda");
 if(typeof payload.id==="string"&&/^[0-9a-f-]{36}$/i.test(payload.id))revalidatePath(`/admin/o-meu-dia/tarefas/${payload.id}`);
 return {};
}
