import 'server-only';
import {requireOwner} from '@/lib/authz';
import {createClient} from '@/lib/supabase/server';
import {logError} from '@/lib/errors';
import {taskSummaryDetails} from './task-details-model';
import {lisbonToday,shiftDay,type DayTask} from './my-day-model';
import {validAgendaDay} from './agenda-navigation';
import {compareTaskVersions} from './task-version';
export type AgendaTaskRead={tasks:DayTask[];error:boolean};
/** The monthly grid spans 42 days; each existing RPC retains its 31-day limit. */
export async function loadAgendaTasks(from:string,to:string):Promise<AgendaTaskRead>{
 try{
  await requireOwner();
  if(!validAgendaDay(from)||!validAgendaDay(to)||to<from||(Date.parse(to)-Date.parse(from))/86400000>41)throw Error('INVALID_RANGE');
  // The UI keeps its full 42-cell grid. Only the RPC windows are clipped to
  // the existing reader's bounds, so an overflow cell cannot hide valid tasks.
  const first=from<'2000-01-01'?'2000-01-01':from,lastAllowed=shiftDay(lisbonToday(),366),last=to>lastAllowed?lastAllowed:to;
  if(first>last)return {tasks:[],error:false};
  const db=await createClient(),windows:{from:string;to:string}[]=[];
  for(let start=first;start<=last;start=shiftDay(start,31))windows.push({from:start,to:shiftDay(start,30)<last?shiftDay(start,30):last});
  const results=await Promise.all(windows.map(window=>(db as any).rpc('my_day_read',{p_from:window.from,p_to:window.to})));
  if(results.some(result=>result.error))throw Error('READ_FAILED');
  const tasks=new Map<string,DayTask>();
  for(const result of results)for(const task of result.data?.tasks??[]){const previous=tasks.get(task.id);if(!previous||compareTaskVersions(task.updated_at,previous.updated_at)>0)tasks.set(task.id,{...task,details:taskSummaryDetails(task.details)});}
  return {tasks:Array.from(tasks.values()),error:false};
 }catch{logError('agendaPrivateTasks',{code:'READ_UNAVAILABLE'});return {tasks:[],error:true};}
}
