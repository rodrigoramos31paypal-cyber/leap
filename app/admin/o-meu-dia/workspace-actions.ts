'use server';
import {privateOrganizationEnabled} from "@/lib/private-organization";
import {requireOwner} from '@/lib/authz';
import {createClient} from '@/lib/supabase/server';
import {revalidatePath} from 'next/cache';
export async function mutateWorkspace(action:string,p:Record<string,unknown>):Promise<{error?:string;id?:string}>{await requireOwner();if(!privateOrganizationEnabled())throw new Error("Área temporariamente desativada.");if(!['save','archive','restore','log','link_task','review'].includes(action))return {error:'Ação inválida.'};const db=await createClient();const {data,error}=await (db as any).rpc('workspace_mutate',{p_action:action,p});if(error)return {error:error.code==='40001'?'Este item foi alterado. Atualiza a página.':'Não foi possível guardar. Confirma os campos e tenta novamente.'};revalidatePath('/admin/o-meu-dia','layout');return {id:data};}
