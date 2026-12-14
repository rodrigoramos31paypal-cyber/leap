import {taskPresentation,taskDetailHref} from './task-presentation';
import {lisbonInstant,shiftDay,type DayTask} from './my-day-model';
import {taskPlannedOccurrences,type TaskExecutionMode} from './task-details-model';
export type AgendaTaskAxis={stopsMin:number[];stopsY:number[]};
export type AgendaOccupiedRect={id:string;top:number;height:number;starts_at?:string;ends_at?:string;availability?:boolean};
export type AgendaTaskPlacement={id:string;key:string;day:string;title:string;emoji:string;category:string;time:string;endTime:string;duration:string;href:string;point:boolean;completed:boolean;top:number;height:number;visualHeight:number;hitHeight:number;rail:boolean;lane:number;reservedColumns:number;introClearance:number;availabilityConflict:boolean;executionMode:TaskExecutionMode;starts_at:string;ends_at:string};
export type AgendaTaskDay={day:string;timed:AgendaTaskPlacement[];untimed:AgendaTaskPlacement[];eventColumns:Record<string,number>;lanes:number};
export function agendaTaskY(axis:AgendaTaskAxis,minute:number){const xs=axis.stopsMin,ys=axis.stopsY;if(!xs.length)return 0;let i=0;while(i<xs.length-2&&xs[i+1]<minute)i++;const span=xs[i+1]-xs[i];return ys[i]+(span?(Math.max(xs[0],Math.min(xs.at(-1)!,minute))-xs[i])/span*(ys[i+1]-ys[i]):0);}
const timeFmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Lisbon',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const minuteOf=(iso:string)=>{const [h,m]=timeFmt.format(new Date(iso)).split(':').map(Number);return h*60+m;};
type Range={start:number;end:number;point:boolean};
function overlaps(a:Range,b:Range){if(a.point&&b.point)return a.start===b.start;if(a.point)return a.start>=b.start&&a.start<b.end;if(b.point)return b.start>=a.start&&b.start<a.end;return a.start<b.end&&a.end>b.start;}
const taskRange=(task:AgendaTaskPlacement):Range=>({start:Date.parse(task.starts_at),end:Date.parse(task.ends_at),point:task.point});
const pixels=(task:AgendaTaskPlacement):Range=>({start:task.top,end:task.top+(task.point?18:task.visualHeight+2),point:false});
function eventOverlap(task:AgendaTaskPlacement,event:AgendaOccupiedRect){
 if(event.starts_at&&event.ends_at)return overlaps(taskRange(task),{start:Date.parse(event.starts_at),end:Date.parse(event.ends_at),point:false});
 return overlaps({start:task.top,end:task.top+task.visualHeight+2,point:task.point},{start:event.top,end:event.top+event.height,point:false});
}
const visualEventOverlap=(task:AgendaTaskPlacement,event:AgendaOccupiedRect)=>overlaps(pixels(task),{start:event.top,end:event.top+event.height,point:false});
/** Read-only projection. Tasks never enter booking collision or availability calculations. */
export function agendaTaskLayout(tasks:DayTask[],days:string[],axis:AgendaTaskAxis,occupied:Record<string,AgendaOccupiedRect[]>={}):AgendaTaskDay[]{
 return days.map(day=>{
  const timed:AgendaTaskPlacement[]=[];const from=Date.parse(lisbonInstant(day)),to=Date.parse(lisbonInstant(shiftDay(day,1)));
  for(const task of tasks){
   if(task.cancelled_at)continue;const p=taskPresentation(task);
   for(const occurrence of taskPlannedOccurrences(task)){
    const point=occurrence.is_point,start=Date.parse(occurrence.starts_at),end=point?start:Date.parse(occurrence.ends_at);
    if(point?(start<from||start>=to):(start>=to||end<=from))continue;
    const startMin=start<from?0:minuteOf(occurrence.starts_at),endMin=end>=to?1440:minuteOf(occurrence.ends_at);
    const top=agendaTaskY(axis,startMin),visualHeight=point?0:Math.max(2,agendaTaskY(axis,endMin)-top-2);
    timed.push({id:task.id,key:`${task.id}:${day}:${occurrence.time}`,day,title:p.title,emoji:p.emoji,category:p.category,time:start<from?'00:00':occurrence.time,endTime:point?'':timeFmt.format(new Date(occurrence.ends_at)),duration:point?'':p.duration,href:taskDetailHref(task.id),point,completed:!!task.completed_at,top,height:Math.max(18,visualHeight),visualHeight,hitHeight:44,rail:false,lane:0,reservedColumns:0,introClearance:0,availabilityConflict:false,executionMode:occurrence.execution_mode,starts_at:occurrence.starts_at,ends_at:occurrence.ends_at});
   }
  }
  timed.sort((a,b)=>a.top-b.top||a.key.localeCompare(b.key));
  const events=occupied[day]??[];
  for(const task of timed){
   task.availabilityConflict=!task.completed&&task.executionMode==='manual'&&events.some(event=>event.availability!==false&&eventOverlap(task,event));
   // The visible 18px point face may need a rail; its larger touch target never creates one.
   task.rail=events.some(event=>eventOverlap(task,event)||(task.point&&visualEventOverlap(task,event)))||timed.some(other=>other!==task&&(overlaps(taskRange(task),taskRange(other))||(task.point&&overlaps(pixels(task),pixels(other)))));
  }
  const assigned:AgendaTaskPlacement[]=[];
  for(const task of timed.filter(task=>task.rail)){
   const used=new Set(assigned.filter(other=>overlaps(pixels(task),pixels(other))).map(other=>other.lane));let lane=0;while(used.has(lane))lane++;task.lane=lane;assigned.push(task);
  }
  // Session geometry stays identical with private tasks shown or hidden.
  const eventColumns:Record<string,number>={};
  for(const task of timed.filter(task=>!task.rail&&!task.point))for(const point of assigned)if(point.point&&point.top<task.top&&overlaps(pixels(task),pixels(point)))task.introClearance=Math.max(task.introClearance,point.top+18-task.top);
  for(const task of timed){
   // A compact marker must not catch taps in later free slots or another occurrence.
   const following=[...timed.filter(other=>other.top>task.top&&(!task.rail||!other.rail||other.lane===task.lane)).map(other=>other.top),...events.filter(event=>event.top>task.top).map(event=>event.top)];
   task.hitHeight=Math.max(18,Math.min(44,...following.map(top=>top-task.top),...(task.point?[]:[task.visualHeight])));
  }
  return {day,timed,untimed:[],eventColumns,lanes:Math.max(1,...timed.filter(task=>task.rail).map(task=>task.lane+1))};
 });
}

export type AgendaBadgeRect={left:number;top:number;width:number;height:number};
export type AgendaBadgePosition={left:number;top:number;edge:'left'|'right';visible:boolean};
/** Small edge tabs avoid the actual glyphs, without changing any booking rectangle. */
export function agendaTaskBadgePosition(width:number,height:number,anchor:number,text:AgendaBadgeRect[],placed:AgendaBadgeRect[]=[]):AgendaBadgePosition{
 const badgeWidth=22,badgeHeight=24;
 const blocked=(candidate:AgendaBadgeRect)=>[...text,...placed].some(rect=>candidate.left<rect.left+rect.width+1&&candidate.left+candidate.width>rect.left-1&&candidate.top<rect.top+rect.height+1&&candidate.top+candidate.height>rect.top-1);
 for(let delta=0;delta<=44;delta+=2)for(const offset of delta?[delta,-delta]:[0])for(const edge of ['right','left'] as const){
  const candidate={left:edge==='right'?Math.max(0,width-badgeWidth):0,top:anchor+offset,width:badgeWidth,height:badgeHeight};
  if(candidate.top>=0&&candidate.top+badgeHeight<=height&&!blocked(candidate))return {left:candidate.left,top:candidate.top,edge,visible:true};
 }
 // If both edges are completely full, preserve the text and retain the anchored link.
 return {left:Math.max(0,width-1),top:anchor,edge:'right',visible:false};
}

/** Visual rows only. These spans never become bookings, blocks or availability. */
export function agendaTaskVisualIntervals(tasks:DayTask[],days:string[]){
 return tasks.filter(task=>!task.cancelled_at).flatMap(task=>taskPlannedOccurrences(task).flatMap(occurrence=>{
  const point=occurrence.is_point,start=Date.parse(occurrence.starts_at),end=point?start:Date.parse(occurrence.ends_at);
  return days.flatMap(day=>{const from=Date.parse(lisbonInstant(day)),to=Date.parse(lisbonInstant(shiftDay(day,1)));if(point?(start<from||start>=to):(start>=to||end<=from))return [];const startMin=start<from?0:minuteOf(occurrence.starts_at);return [{day,point,startMin,endMin:point?startMin:end>=to?1440:minuteOf(occurrence.ends_at)}]});
 }));
}
