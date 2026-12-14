'use client';
import {createContext,forwardRef,lazy,Suspense,useCallback,useContext,useMemo,useRef,useState,type AnchorHTMLAttributes,type ReactNode} from 'react';
import Link from 'next/link';
import {RecordSubmissionModal} from '@/components/record-submission-modal';
import type {DayTask} from '@/lib/my-day-model';
import type {TaskDetailsRecord} from '@/lib/task-details';
import {compareTaskVersions} from '@/lib/task-version';
import {taskSummaryDetails} from '@/lib/task-details-model';
import {readAgendaTask} from './task-sheet-actions';
import './agenda-task-sheet.css';
const TaskDetail=lazy(()=>import('../o-meu-dia/tarefas/[id]/task-detail').then(module=>({default:module.TaskDetail})));
type Summary=DayTask;
type Context={open:(id:string)=>void;updates:Record<string,Summary>;withdrawnSeries:{id:string;from:string}[];};
const SheetContext=createContext<Context|null>(null);

/** Keeps the existing calendar mounted: opening, editing and closing never navigate. */
export function AgendaTaskSheetProvider({children}:{children:ReactNode}){
 const [id,setId]=useState<string|null>(null),[record,setRecord]=useState<TaskDetailsRecord|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[updates,setUpdates]=useState<Record<string,Summary>>({}),[withdrawnSeries,setWithdrawnSeries]=useState<{id:string;from:string}[]>([]);
 const request=useRef(0),activeId=useRef<string|null>(null),session=useRef(0),cache=useRef(new Map<string,TaskDetailsRecord>()),scroll=useRef<{node:HTMLElement;top:number;left:number}[]>([]),windowScroll=useRef({x:0,y:0});
 const update=useCallback((data:TaskDetailsRecord)=>{const cached=cache.current.get(data.task.id);if(cached&&compareTaskVersions(cached.task.updated_at,data.task.updated_at)>0)return;cache.current.set(data.task.id,data);setUpdates(previous=>previous[data.task.id]&&compareTaskVersions(previous[data.task.id].updated_at,data.task.updated_at)>0?previous:{...previous,[data.task.id]:{...data.task,details:taskSummaryDetails(data.task.details)}});},[]);
 const read=useCallback(async(taskId:string,showLoading=true,expectedSession=session.current)=>{
  const current=()=>activeId.current===taskId&&session.current===expectedSession;
  if(!current()){try{const result=await readAgendaTask(taskId);if(result.data)update(result.data);}catch{}return;}
  const ticket=++request.current;if(showLoading)setLoading(true);setError('');
  try{const result=await readAgendaTask(taskId);if(result.data)update(result.data);if(ticket!==request.current||!current())return;if(result.error||!result.data){setError(result.error??'Tarefa indisponível.');setRecord(null);return;}setRecord(cache.current.get(taskId)??result.data);}
  catch{if(ticket===request.current&&current())setError('Não foi possível carregar a tarefa. Tenta novamente.');}
  finally{if(ticket===request.current&&current())setLoading(false);}
 },[update]);
 const open=useCallback((taskId:string)=>{session.current++;activeId.current=taskId;scroll.current=Array.from(document.querySelectorAll<HTMLElement>('#agenda-week-scroll,.agenda-week-scroll,.agenda-day-scroll,[data-agenda-scroll],#admin-app-shell > div')).map(node=>({node,top:node.scrollTop,left:node.scrollLeft}));windowScroll.current={x:window.scrollX,y:window.scrollY};setId(taskId);setRecord(cache.current.get(taskId)??null);void read(taskId);},[read]);
 const close=useCallback(()=>{request.current++;session.current++;activeId.current=null;setId(null);setRecord(null);setError('');setLoading(false);requestAnimationFrame(()=>{if(activeId.current)return;for(const entry of scroll.current)if(entry.node.isConnected){entry.node.scrollTop=entry.top;entry.node.scrollLeft=entry.left;}window.scrollTo(windowScroll.current.x,windowScroll.current.y);});},[]);
 const context=useMemo(()=>({open,updates,withdrawnSeries}),[open,updates,withdrawnSeries]);const displayedSession=session.current;
 return <SheetContext.Provider value={context}>{children}{id&&<RecordSubmissionModal variant="sheet" heading="Tarefa privada" closeLabel="Fechar tarefa e voltar à agenda" onClose={close}>
  {loading&&!record&&<p role="status" className="py-6 text-sm text-ink-500">A carregar a tarefa…</p>}
  {error&&<div role="alert" className="space-y-2 py-3 text-sm"><p>{error}</p><button className="btn-outline" onClick={()=>void read(id)}>Tentar novamente</button></div>}
  {record&&!error&&<Suspense fallback={<p role="status">A abrir os detalhes…</p>}><TaskDetail key={record.task.id+':'+displayedSession} {...record} embedded onOpenRelated={open} onRefresh={async()=>{await read(id,false,displayedSession);}} onRemoved={action=>{if(action==='stop_series'&&record.task.series_id)setWithdrawnSeries(previous=>[...previous,{id:record.task.series_id!,from:record.task.occurrence_on??record.task.planned_on}]);if(action!=='stop_series'||!record.task.completed_at)setUpdates(previous=>({...previous,[id]:{...record.task,cancelled_at:new Date().toISOString(),details:taskSummaryDetails(record.task.details)}}));cache.current.delete(id);if(activeId.current===id&&session.current===displayedSession)close();}}/></Suspense>}
 </RecordSubmissionModal>}</SheetContext.Provider>;
}
export function useAgendaTaskDetail(){return useContext(SheetContext);}
export function useAgendaTaskUpdates(tasks:DayTask[]){const context=useContext(SheetContext),updates=context?.updates,withdrawn=context?.withdrawnSeries;return useMemo(()=>{if(!updates)return tasks;const ids=new Set(tasks.map(task=>task.id));const current=[...tasks.map(task=>updates[task.id]&&compareTaskVersions(updates[task.id].updated_at,task.updated_at)>=0?updates[task.id]:task),...Object.values(updates).filter(task=>!ids.has(task.id))];return current.map(task=>!task.completed_at&&task.series_id&&withdrawn?.some(series=>series.id===task.series_id&&(task.occurrence_on??task.planned_on)>=series.from)?{...task,cancelled_at:task.cancelled_at??'withdrawn'}:task);},[tasks,updates,withdrawn]);}
type TaskLinkProps=Omit<AnchorHTMLAttributes<HTMLAnchorElement>,'href'> & {taskId:string;href:string;prefetch?:boolean};
export const AgendaTaskLink=forwardRef<HTMLAnchorElement,TaskLinkProps>(function AgendaTaskLink({taskId,href,onClick,onPointerDown,prefetch=false,...props},ref){
 const sheet=useContext(SheetContext);
 return <Link {...props} href={href} ref={ref} prefetch={prefetch} onPointerDown={event=>{event.stopPropagation();onPointerDown?.(event);}} onClick={event=>{event.stopPropagation();onClick?.(event);if(event.defaultPrevented||!sheet||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.button!==0)return;event.preventDefault();sheet.open(taskId);}}/>;
});
