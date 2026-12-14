import 'server-only';
import {privateOrganizationEnabled} from "@/lib/private-organization";
import {taskSummaryDetails} from './task-details-model';
import {requireOwner} from './authz';import {createClient} from './supabase/server';import {monthDays,privateTaskReviewSummary,type WorkspaceItem,type HabitSchedule,type WorkspaceLog,type TaskProject,type WeeklyReview} from './workspace-model';import {loadCalendarEvents} from './my-day';import {lisbonToday,shiftDay,validDay,weekDays,type DayTask} from './my-day-model';
import {compareTaskVersions} from './task-version';

// The weekly planning view includes the adjacent month's days. Read that exact
// calendar range in bounded RPC windows, without duplicating tasks or backlogs.
export async function loadWorkspace(day:string,section='planeamento'){
 await requireOwner();
 if(!privateOrganizationEnabled())throw new Error("Área temporariamente desativada.");
 if(!validDay(day))throw new Error('Dia inválido.');
 const month=monthDays(day),minimum='2000-01-01',maximum=shiftDay(lisbonToday(),366);
 const start=weekDays(month.start)[0]<minimum?minimum:weekDays(month.start)[0];
 const end=weekDays(month.end)[6]>maximum?maximum:weekDays(month.end)[6];
 if(end<start)throw new Error('Dia fora do intervalo disponível.');
 const windows:{from:string;to:string}[]=[];
 for(let from=start;from<=end;from=shiftDay(from,31))windows.push({from,to:shiftDay(from,30)<end?shiftDay(from,30):end});
 const db=await createClient();
 const [results,events]=await Promise.all([
  Promise.all(windows.map(window=>(db as any).rpc('workspace_read',{p_from:window.from,p_to:window.to}))),
  section==='planeamento'?loadCalendarEvents(start,shiftDay(end,1)):Promise.resolve([]),
 ]);
 if(results.some(result=>result.error||!result.data))throw new Error('Não foi possível carregar a organização privada.');
 const data=results.map(result=>result.data);
 const merged=<T>(rows:T[],key:(row:T)=>string)=>{
  const found=new Map<string,T>();
  for(const row of rows){const id=key(row),old=found.get(id),version=(row as {updated_at?:string}).updated_at,oldVersion=(old as {updated_at?:string}|undefined)?.updated_at;if(!old||!version||!oldVersion||compareTaskVersions(version,oldVersion)>=0)found.set(id,row);}
  return Array.from(found.values());
 };
 const tasks=merged<DayTask>(data.flatMap(row=>row.tasks?.tasks??[]),task=>task.id).sort((a,b)=>a.planned_on.localeCompare(b.planned_on)||a.id.localeCompare(b.id));
 const ids=new Set(tasks.map(task=>task.id));
 const earliest=data[0].tasks;
 const backlog=merged<DayTask>(earliest?.pending??[],task=>task.id),pending=backlog.filter(task=>!ids.has(task.id));
 const compact=(task:DayTask)=>({...task,details:taskSummaryDetails(task.details)});
 return {
  day,
  items:merged<WorkspaceItem>(data.flatMap(row=>row.items??[]),item=>item.id),
  logs:merged<WorkspaceLog&{updated_at?:string}>(data.flatMap(row=>row.logs??[]),log=>log.item_id+':'+log.on_date),
  schedules:merged<HabitSchedule>(data.flatMap(row=>row.schedules??[]),schedule=>schedule.id),
  goalLinks:merged<{task_id:string;goal_id:string}>(data.flatMap(row=>row.goalLinks??[]),link=>link.task_id),
  links:merged<TaskProject>(data.flatMap(row=>row.links??[]),link=>link.task_id),
  reviews:merged<WeeklyReview>(data.flatMap(row=>row.reviews??[]),review=>review.week_on).sort((a,b)=>b.week_on.localeCompare(a.week_on)).map(review=>({...review,snapshot:privateTaskReviewSummary(review.snapshot)})),
  historySince:data.map(row=>row.history_since as string|null).filter((value):value is string=>!!value).sort()[0]??null,
  tasks:tasks.map(compact),pending:pending.map(compact),pendingCount:Math.max(0,Number(earliest?.pending_count??0)-(backlog.length-pending.length)),events,
 };
}
