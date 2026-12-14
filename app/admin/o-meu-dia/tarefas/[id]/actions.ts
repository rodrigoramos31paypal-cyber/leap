'use server';
import {requireOwner} from '@/lib/authz';
import {createClient} from '@/lib/supabase/server';
import {privateOrganizationEnabled} from '@/lib/private-organization';
import {loadTaskDetails} from '@/lib/task-details';
import {normalizeTaskDetails,validateTaskDetails,type TaskDetails} from '@/lib/task-details-model';
import type {DayTask} from '@/lib/my-day-model';
import {revalidatePath} from 'next/cache';

export type SaveTaskDetailsInput={id:string;version:string;details:unknown;deferAgendaRefresh?:boolean};
export async function saveTaskDetails(input:SaveTaskDetailsInput):Promise<{error?:string;task?:DayTask & {details:TaskDetails}}>{
 await requireOwner();
 if(!privateOrganizationEnabled())return {error:'Área temporariamente desativada.'};
 if(!input||typeof input.id!=='string'||typeof input.version!=='string'||input.version.length>80||!Number.isFinite(Date.parse(input.version)))return {error:'Atualiza a página antes de guardar.'};
 const invalid=validateTaskDetails(input.details);if(invalid)return {error:invalid};
 const current=await loadTaskDetails(input.id);if(!current)return {error:'Tarefa indisponível.'};
 const task=current.task,db=await createClient();
 // Reuse the same atomic mutation, owner lock, version check and three-priority limit.
 // Checklist changes only update metadata and never toggle the task's completion.
 const {error}=await (db as any).rpc('my_day_project_mutate',{p_action:'update',p_payload:{id:task.id,version:input.version,title:task.title,planned_on:task.planned_on,is_priority:task.is_priority,details:normalizeTaskDetails(input.details)}});
 if(error)return {error:error.code==='40001'?'A tarefa foi alterada. Atualiza a página e tenta novamente.':error.message==='Categoria inválida.'?'Categoria inválida.':'Não foi possível guardar os detalhes da tarefa.'};
 const saved=await loadTaskDetails(input.id);
 revalidatePath('/admin/o-meu-dia','layout');if(!input.deferAgendaRefresh)revalidatePath('/admin/agenda');
 revalidatePath(`/admin/o-meu-dia/tarefas/${input.id}`);
 return saved?{task:saved.task}:{error:'Atualiza a página para consultar a tarefa.'};
}
