'use client';
import {createContext,useContext,useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {AgendaTaskSheetProvider,AgendaTaskLink,useAgendaTaskUpdates} from './agenda-task-sheet';
import {agendaTaskLayout,type AgendaTaskAxis,type AgendaOccupiedRect} from '@/lib/agenda-task-layout';
import type {DayTask} from '@/lib/my-day-model';
import {agendaTaskBadgePosition,type AgendaTaskDay,type AgendaTaskPlacement,type AgendaBadgePosition,type AgendaBadgeRect} from '@/lib/agenda-task-layout';
import {agendaTaskLabel,type AgendaTaskLabel} from '@/lib/agenda-task-label';
import './agenda-task-overlay.css';
const Visibility=createContext<{visible:boolean;setVisible:(visible:boolean)=>void}|null>(null);
export function AgendaTaskVisibility({children}:{children:ReactNode}){const [visible,setState]=useState(true);useEffect(()=>{try{setState(sessionStorage.getItem('leap.agenda.tasks.v1')!=='hidden');}catch{}},[]);function setVisible(value:boolean){setState(value);try{sessionStorage.setItem('leap.agenda.tasks.v1',value?'visible':'hidden');}catch{}}return <Visibility.Provider value={{visible,setVisible}}><AgendaTaskSheetProvider><div data-private-task-week>{children}</div></AgendaTaskSheetProvider></Visibility.Provider>;}
export function useAgendaTaskVisibility(){return useContext(Visibility)?.visible??false;}
export function AgendaTaskToggle(){const state=useContext(Visibility);if(!state)return null;return <button type="button" role="switch" aria-checked={state.visible} aria-label="Tarefas privadas" onClick={()=>state.setVisible(!state.visible)} className="agenda-task-toggle"><span>Tarefas</span><span className="agenda-task-toggle-track" aria-hidden="true"><span/></span></button>;}
/** Private task markers never resize the existing session card or hit area. */
export function AgendaTaskFrame({children}:{columns:number;children:ReactNode}){return <>{children}</>;}
const EMPTY_LABEL:AgendaTaskLabel={display:'emoji',lines:[],marker:'',showTime:false,showDuration:false};
function TaskCard({task,badge}:{task:AgendaTaskPlacement;badge?:AgendaBadgePosition}){
 const ref=useRef<HTMLAnchorElement>(null);const [label,setLabel]=useState<AgendaTaskLabel>(EMPTY_LABEL);const [emojiSize,setEmojiSize]=useState(13);
 useEffect(()=>{
  const node=ref.current;if(!node)return;let active=true;
  const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
  function measure(){
   if(!active||!node||!context)return;
   const style=getComputedStyle(node),heading=getComputedStyle(node.querySelector('.agenda-task-heading')!);
   const available=Math.max(0,node.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight));
   const size=Math.max(7,Math.min(13,Math.floor(available)));setEmojiSize(task.rail?16:size);
   context.font=`400 ${size}px ${heading.fontFamily}`;const emojiWidth=task.emoji?context.measureText(task.emoji).width:0;
   context.font=`400 8px ${heading.fontFamily}`;const timeWidth=context.measureText(task.time).width,durationWidth=context.measureText(task.duration).width;
   context.font=`600 9px ${heading.fontFamily}`;
   setLabel(agendaTaskLabel({title:task.title,category:task.category,time:task.time,duration:task.duration,rail:task.rail,point:task.point,available,height:task.visualHeight-(task.introClearance??0),emojiWidth,timeWidth,durationWidth,measure:text=>context.measureText(text).width}));
  }
  measure();const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measure);observer?.observe(node);void document.fonts?.ready.then(measure);
  return()=>{active=false;observer?.disconnect();};
 },[task.title,task.category,task.emoji,task.rail,task.point,task.time,task.duration,task.visualHeight,task.introClearance]);
 const compact=label.display!=='card';
 const fullTime=task.time+(task.endTime?'–'+task.endTime:'');const conflict=task.availabilityConflict?' · Conflito de disponibilidade':'';
 const emoji=task.emoji&&<span data-task-emoji className="agenda-task-emoji" aria-hidden="true" style={{fontSize:emojiSize}}>{task.emoji}</span>;
 const side=badge?.edge==='left'?{left:0}:{right:0};
 return <>
 {task.rail&&<span data-task-time-anchor data-task-occurrence={task.key} data-task-time={task.time} className="agenda-task-time-anchor" style={{top:task.top,...side}} aria-hidden="true"/>}
 {task.rail&&badge&&badge.top!==task.top&&<span className="agenda-task-connector" style={{top:Math.min(task.top,badge.top+12),height:Math.abs(task.top-badge.top-12),...side}} aria-hidden="true"/>}
 <AgendaTaskLink ref={ref} taskId={task.id} prefetch={false} href={task.href} data-event-block data-private-task={task.id} data-task-occurrence={task.key} data-task-badge={String(task.rail)} data-task-badge-fallback={String(task.rail&&!!badge&&!badge.visible)} data-task-point={String(task.point)} data-task-rail={String(task.rail)} data-task-display={label.display} data-task-compact={String(compact)} data-task-availability-conflict={String(task.availabilityConflict)} className={'agenda-task-card'+(task.completed?' agenda-task-completed':'')} title={`${task.emoji} ${task.title} · ${task.day} · ${fullTime}${task.duration?' · '+task.duration:''}${task.category?' · '+task.category:''}${conflict}`} aria-label={`${task.title} · ${task.day} · ${fullTime}${task.duration?' · '+task.duration:''} · tarefa privada${conflict}`} style={task.rail?{top:badge?.top??task.top,left:badge?.left??0,width:badge?.visible?22:1,height:badge?.visible?24:14,visibility:badge?'visible':'hidden'}:{top:task.top,height:compact?(task.hitHeight??44):task.height,left:2,right:2,paddingTop:2+(task.introClearance??0)} as CSSProperties}>
  <span className="agenda-task-face" aria-hidden="true"/>
  {compact?<span className="agenda-task-heading">{emoji}{label.marker&&<span data-task-marker className="agenda-task-title">{label.marker}</span>}</span>:<>
   <span className="agenda-task-meta">{emoji}{label.showTime&&<span className="agenda-task-time">{task.time}</span>}</span>
   <span className="agenda-task-heading"><span data-task-marker className="agenda-task-title">{label.lines.map((line,index)=><span className="agenda-task-title-line" key={index}>{line}</span>)}</span></span>
   {label.showDuration&&<span className="agenda-task-duration">{task.duration}</span>}
  </>}
  {task.availabilityConflict&&<span data-task-conflict-indicator className="agenda-task-conflict-indicator" aria-hidden="true"/>}
 </AgendaTaskLink>
 </>;
}
export function AgendaTaskDayOverlay({plan:initialPlan,sourceTasks=[],axis,occupied}:{plan:AgendaTaskDay;sourceTasks?:DayTask[];axis?:AgendaTaskAxis;occupied?:Record<string,AgendaOccupiedRect[]>}){
 const liveTasks=useAgendaTaskUpdates(sourceTasks);
 const plan=useMemo(()=>axis?agendaTaskLayout(liveTasks,[initialPlan.day],axis,occupied)[0]:initialPlan,[liveTasks,initialPlan,axis,occupied]);
 const visible=useContext(Visibility)?.visible,ref=useRef<HTMLDivElement>(null);const [badges,setBadges]=useState<Record<string,AgendaBadgePosition>>({});
 useEffect(()=>{
  const layer=ref.current,column=layer?.closest<HTMLElement>('[data-daycol]');if(!visible||!layer||!column)return;let active=true;
  const measure=()=>{
   if(!active)return;const bounds=column.getBoundingClientRect(),text:AgendaBadgeRect[]=[];
   const walker=document.createTreeWalker(column,NodeFilter.SHOW_TEXT);
   while(walker.nextNode()){
    const node=walker.currentNode,parent=node.parentElement,block=parent?.closest<HTMLElement>('[data-event-block]');
    if(!node.textContent?.trim()||!block||parent?.closest('[data-task-badge="true"]'))continue;
    const clip=block.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(node);
    for(const rect of Array.from(range.getClientRects())){const left=Math.max(rect.left,clip.left,bounds.left),right=Math.min(rect.right,clip.right,bounds.right),top=Math.max(rect.top,clip.top,bounds.top),bottom=Math.min(rect.bottom,clip.bottom,bounds.bottom);if(right>left&&bottom>top)text.push({left:left-bounds.left,top:top-bounds.top,width:right-left,height:bottom-top});}
   }
   // WebKit can capture touches on the outer edge while the scroll indicator
   // is showing. Keep the centre of an edge badge clear of that strip.
   const edgeInset=column.nextElementSibling?0:bounds.width>=100?16:6;
   const badgeArea=Math.max(22,bounds.width-edgeInset);
   const placed:AgendaBadgeRect[]=[],next:Record<string,AgendaBadgePosition>={};
   for(const task of plan.timed.filter(task=>task.rail)){const position=agendaTaskBadgePosition(badgeArea,bounds.height,task.top,text,placed);next[task.key]=position;placed.push({...position,width:position.visible?22:1,height:position.visible?24:14});}
   setBadges(previous=>JSON.stringify(previous)===JSON.stringify(next)?previous:next);
  };
  measure();const resize=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measure);resize?.observe(column);
  const changes=new MutationObserver(measure);changes.observe(column,{childList:true,subtree:true,characterData:true});void document.fonts?.ready.then(measure);
  return()=>{active=false;resize?.disconnect();changes.disconnect();};
 },[plan,visible]);
 if(!visible)return null;return <div ref={ref} className="agenda-task-layer" data-private-task-day={plan.day}>{plan.timed.map(task=><TaskCard key={task.key} task={task} badge={badges[task.key]}/>)}</div>;
}
/** Untimed tasks belong to My Day. Only a failed read needs space above this grid. */
export function AgendaTaskUntimed({error=false}:{plans:AgendaTaskDay[];error?:boolean}){const visible=useContext(Visibility)?.visible;return visible&&error?<p role="alert" className="px-2 py-2 text-xs text-ink-500">Não foi possível carregar as tarefas privadas. Atualiza a agenda para tentar novamente.</p>:null;}
