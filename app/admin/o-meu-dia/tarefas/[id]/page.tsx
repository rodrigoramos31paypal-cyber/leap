import {notFound} from 'next/navigation';
import {loadTaskDetails} from '@/lib/task-details';
import {TaskDetail} from './task-detail';

export const dynamic='force-dynamic';
export default async function PrivateTaskPage({params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 const data=await loadTaskDetails(id);
 if(!data)notFound();
 return <TaskDetail key={data.task.updated_at} {...data}/>;
}
