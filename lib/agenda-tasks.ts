import 'server-only';
import {requireOwner} from '@/lib/authz';
import {createClient} from '@/lib/supabase/server';
import {logError} from '@/lib/errors';
import {taskSummaryDetails} from './task-details-model';
import {type DayTask} from './my-day-model';
export type AgendaTaskRead={tasks:DayTask[];error:boolean};
export async function loadAgendaTasks(from:string,to:string):Promise<AgendaTaskRead>{
 try{
  await requireOwner();const db=await createClient();
  const {data,error}=await (db as any).rpc('my_day_read',{p_from:from,p_to:to});
  if(error)throw Error('READ_FAILED');
  return {tasks:(data?.tasks??[]).map((task:DayTask)=>({...task,details:taskSummaryDetails(task.details)})),error:false};
 }catch{logError('agendaPrivateTasks',{code:'READ_UNAVAILABLE'});return {tasks:[],error:true};}
}
