import 'server-only';
import {requireOwner} from '@/lib/authz';
import {createClient} from '@/lib/supabase/server';
import {privateOrganizationEnabled} from '@/lib/private-organization';
import {normalizeTaskDetails,type TaskDetails} from '@/lib/task-details-model';
import type {DayTask} from '@/lib/my-day-model';
import type {WorkspaceItem} from '@/lib/workspace-model';
import type {TaskDependencyTask} from '@/lib/task-dependencies';

export type TaskDetailsRecord={task:DayTask & {details:TaskDetails};details:TaskDetails;categories:{id:string;name:string;color:string}[];areas:WorkspaceItem[];projects:WorkspaceItem[];goals:WorkspaceItem[];project_id:string|null;goal_id:string|null;related_tasks?:TaskDependencyTask[]};
export async function loadTaskDetails(id:string):Promise<TaskDetailsRecord|null>{
 await requireOwner();
 if(!privateOrganizationEnabled())throw new Error('Área temporariamente desativada.');
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))return null;
 const db=await createClient();const {data,error}=await (db as any).rpc('my_day_task_read',{p_id:id});
 if(error)throw new Error('Não foi possível carregar a tarefa privada.');
 if(!data?.task)return null;
 const details=normalizeTaskDetails(data.task.details);
 return {task:{...data.task,details},details,categories:data.categories??[],areas:data.areas??[],projects:data.projects??[],goals:data.goals??[],project_id:data.project_id??null,goal_id:data.goal_id??null,related_tasks:data.related_tasks??[]};
}
