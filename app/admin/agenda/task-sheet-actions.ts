'use server';
import {loadTaskDetails,type TaskDetailsRecord} from '@/lib/task-details';
/** The existing owner-only reader; no booking or client endpoint is exposed. */
export async function readAgendaTask(id:string):Promise<{data?:TaskDetailsRecord;error?:string}>{
 try{const data=await loadTaskDetails(id);return data?{data}:{error:'Esta tarefa já não está disponível.'};}
 catch{return {error:'Não foi possível carregar a tarefa. Tenta novamente.'};}
}
