import {taskPresentation,taskDetailHref} from './task-presentation';
import {lisbonInstant,shiftDay,type DayTask} from './my-day-model';
import {taskPlannedInterval} from './task-details-model';
export type AgendaTaskAxis={stopsMin:number[];stopsY:number[]};
export type AgendaOccupiedRect={id:string;top:number;height:number};
export type AgendaTaskPlacement={id:string;key:string;day:string;title:string;emoji:string;category:string;time:string;duration:string;href:string;point:boolean;completed:boolean;top:number;height:number;visualHeight:number;rail:boolean;lane:number};
export type AgendaTaskDay={day:string;timed:AgendaTaskPlacement[];untimed:AgendaTaskPlacement[];eventColumns:Record<string,number>;lanes:number};
export function agendaTaskY(axis:AgendaTaskAxis,minute:number){const xs=axis.stopsMin,ys=axis.stopsY;if(!xs.length)return 0;let i=0;while(i<xs.length-2&&xs[i+1]<minute)i++;const span=xs[i+1]-xs[i];return ys[i]+(span?(Math.max(xs[0],Math.min(xs.at(-1)!,minute))-xs[i])/span*(ys[i+1]-ys[i]):0);}
const timeFmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Lisbon',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const minuteOf=(iso:string)=>{const [h,m]=timeFmt.format(new Date(iso)).split(':').map(Number);return h*60+m;};
const intersects=(a:{top:number;height:number},b:{top:number;height:number})=>a.top<b.top+b.height&&a.top+a.height>b.top;
/** Read-only projection. It never feeds tasks into booking collision or availability calculations. */
export function agendaTaskLayout(tasks:DayTask[],days:string[],axis:AgendaTaskAxis,occupied:Record<string,AgendaOccupiedRect[]>={}):AgendaTaskDay[]{
 return days.map(day=>{
  const timed:AgendaTaskPlacement[]=[],untimed:AgendaTaskPlacement[]=[];const from=Date.parse(lisbonInstant(day)),to=Date.parse(lisbonInstant(shiftDay(day,1)));
  for(const task of tasks){
   if(task.cancelled_at)continue;const p=taskPresentation(task);const interval=taskPlannedInterval(task);const point=p.details.duration_min===null;
   const base={id:task.id,key:task.id+':'+day,day,title:p.title,emoji:p.emoji,category:p.category,time:p.time,duration:p.duration,href:taskDetailHref(task.id),point,completed:!!task.completed_at,top:0,height:44,visualHeight:0,rail:false,lane:0};
   if(!interval){if(task.planned_on===day)untimed.push(base);continue;}
   const start=Date.parse(interval.starts_at),end=point?start:Date.parse(interval.ends_at);
   if(point?(start<from||start>=to):(start>=to||end<=from))continue;
   const startMin=start<from?0:minuteOf(interval.starts_at),endMin=end>=to?1440:minuteOf(interval.ends_at);
   const top=agendaTaskY(axis,startMin);const visualHeight=point?0:Math.max(2,agendaTaskY(axis,endMin)-top-2);const height=Math.max(44,visualHeight);
   timed.push({...base,time:start<from?'00:00':p.time,top,height,visualHeight});
  }
  timed.sort((a,b)=>a.top-b.top||a.id.localeCompare(b.id));
  for(const task of timed)task.rail=(occupied[day]??[]).some(event=>intersects(task,event))||timed.some(other=>other!==task&&intersects(task,other));
  const live:{end:number;lane:number}[]=[];
  for(const task of timed.filter(task=>task.rail)){for(let i=live.length-1;i>=0;i--)if(live[i].end<=task.top)live.splice(i,1);const used=new Set(live.map(item=>item.lane));let lane=0;while(used.has(lane))lane++;task.lane=lane;live.push({end:task.top+task.height,lane});}
  const eventColumns:Record<string,number>={};for(const event of occupied[day]??[])for(const task of timed)if(task.rail&&intersects(task,event))eventColumns[event.id]=Math.max(eventColumns[event.id]??0,task.lane+1);
  return {day,timed,untimed,eventColumns,lanes:Math.max(1,...timed.filter(task=>task.rail).map(task=>task.lane+1))};
 });
}

/** Visual rows only. These spans never become bookings, blocks or availability. */
export function agendaTaskVisualIntervals(tasks:DayTask[],days:string[]){
 return tasks.filter(task=>!task.cancelled_at).flatMap(task=>{const interval=taskPlannedInterval(task);if(!interval)return [];const point=taskPresentation(task).details.duration_min===null;const start=Date.parse(interval.starts_at),end=point?start:Date.parse(interval.ends_at);return days.flatMap(day=>{const from=Date.parse(lisbonInstant(day)),to=Date.parse(lisbonInstant(shiftDay(day,1)));if(point?(start<from||start>=to):(start>=to||end<=from))return [];return [{day,point,startMin:start<from?0:minuteOf(interval.starts_at),endMin:point?(start<from?0:minuteOf(interval.starts_at)):end>=to?1440:minuteOf(interval.ends_at)}]});});
}
