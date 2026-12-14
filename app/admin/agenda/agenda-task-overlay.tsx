'use client';
import {createContext,useContext,useEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import Link from 'next/link';
import type {AgendaTaskDay,AgendaTaskPlacement} from '@/lib/agenda-task-layout';
import {agendaTaskDisplay,agendaTaskTitle,type AgendaTaskDisplay} from '@/lib/agenda-task-label';
import './agenda-task-overlay.css';
const Visibility=createContext(false);
export function AgendaTaskVisibility({children}:{children:ReactNode}){const [visible,setVisible]=useState(true);return <Visibility.Provider value={visible}><div data-private-task-week><label className="mb-2 flex min-h-11 w-fit cursor-pointer items-center gap-2 text-xs text-ink-500"><input type="checkbox" checked={visible} onChange={event=>setVisible(event.target.checked)} className="size-4 accent-gold-500"/>Tarefas privadas visíveis</label>{children}</div></Visibility.Provider>;}
export function AgendaTaskFrame({columns,children}:{columns:number;children:ReactNode}){const visible=useContext(Visibility);if(!columns)return <>{children}</>;return <div data-private-task-session-frame style={{position:'absolute',inset:0,right:visible?`calc(var(--agenda-task-unit) * ${columns} + 3px)`:0,pointerEvents:'none'}}>{children}</div>;}
function TaskCard({task}:{task:AgendaTaskPlacement}){
 const ref=useRef<HTMLAnchorElement>(null);const [display,setDisplay]=useState<AgendaTaskDisplay>('emoji');const [emojiSize,setEmojiSize]=useState(13);const label=agendaTaskTitle(task.title);
 useEffect(()=>{
  const node=ref.current;if(!node)return;let active=true;
  const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
  function measure(){
   if(!active||!node||!context)return;
   const style=getComputedStyle(node),heading=getComputedStyle(node.querySelector('.agenda-task-heading')!);
   const available=Math.max(0,node.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight));
   const size=Math.max(7,Math.min(13,Math.floor(available)));setEmojiSize(size);
   context.font=`400 ${size}px ${heading.fontFamily}`;const emojiWidth=context.measureText(task.emoji).width;
   context.font=`${heading.fontWeight} ${heading.fontSize} ${heading.fontFamily}`;
   setDisplay(agendaTaskDisplay({rail:task.rail,available,emojiWidth,titleWidth:context.measureText(label).width,timeWidth:context.measureText(task.time).width,hasTitle:!!label,hasTime:!!task.time}));
  }
  measure();const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measure);observer?.observe(node);void document.fonts?.ready.then(measure);
  return()=>{active=false;observer?.disconnect();};
 },[label,task.emoji,task.rail,task.time]);
 const compact=task.rail||task.point||!task.time||display!=='title'||task.visualHeight<40;
 return <Link ref={ref} prefetch={false} href={task.href} data-event-block data-private-task={task.id} data-task-point={String(task.point&&!!task.time)} data-task-rail={String(task.rail)} data-task-display={display} data-task-compact={String(compact)} className={'agenda-task-card'+(task.completed?' agenda-task-completed':'')} title={`${task.emoji} ${task.title} · ${task.day} · ${task.time||'Sem horário'}${task.duration?' · '+task.duration:''}${task.category?' · '+task.category:''}`} aria-label={`${task.title} · ${task.day} · ${task.time||'Sem horário'}${task.duration?' · '+task.duration:''} · tarefa privada`} style={task.time?{top:task.top,height:compact?44:task.height,'--agenda-task-visual-height':task.visualHeight+'px',...(task.rail?{right:`calc(var(--agenda-task-unit) * ${task.lane})`,width:'var(--agenda-task-unit)'}:{left:2,right:2})} as CSSProperties & {'--agenda-task-visual-height':string}:undefined}>
  <span className="agenda-task-face" aria-hidden="true"/>
  <span className="agenda-task-heading"><span data-task-emoji className="agenda-task-emoji" aria-hidden="true" style={{fontSize:emojiSize}}>{task.emoji}</span>{display!=='emoji'&&<span data-task-marker className="agenda-task-title">{display==='title'?label:task.time}</span>}</span>
  {!compact&&<><span className="agenda-task-time">{task.time}{task.duration?' · '+task.duration:''}</span>{task.category&&<span className="agenda-task-category">{task.category}</span>}</>}
 </Link>;
}
export function AgendaTaskDayOverlay({plan}:{plan:AgendaTaskDay}){const visible=useContext(Visibility);if(!visible)return null;return <div className="agenda-task-layer" data-private-task-day={plan.day}>{plan.timed.map(task=><TaskCard key={task.key} task={task}/>)}</div>;}
export function AgendaTaskUntimed({plans,error=false}:{plans:AgendaTaskDay[];error?:boolean}){
 const visible=useContext(Visibility);const [expanded,setExpanded]=useState(false);const tasks=plans.flatMap(plan=>plan.untimed);
 if(!visible)return null;if(error)return <p role="alert" className="px-2 py-2 text-xs text-ink-500">Não foi possível carregar as tarefas privadas. Atualiza a agenda para tentar novamente.</p>;if(!tasks.length)return null;
 const shown=expanded?tasks:tasks.slice(0,3);
 return <div className="agenda-task-untimed" aria-label="Tarefas privadas sem horário"><div className="agenda-task-untimed-header"><span>Sem horário · {tasks.length}</span>{tasks.length>3&&<button type="button" aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>{expanded?'Mostrar menos':`Ver ${tasks.length} tarefas`}</button>}</div><div className="agenda-task-untimed-items">{shown.map(task=><TaskCard key={task.key} task={task}/>)}</div></div>;
}
