import {lisbonInstant,validDay} from './my-day-model';

export type TaskChecklistItem={id:string;text:string;checked:boolean};
export type TaskResource={id:string;label:string;url?:string;kind:'link'|'material'|'reference';description?:string};
export type TaskProvenance={kind:'manual'|'assistant'|'import';source?:string;reference?:string};
export type TaskExecutionMode='manual'|'scheduled';
export type TaskDetails={planned_start:string|null;planned_end:string|null;duration_min:number|null;execution_mode:TaskExecutionMode;scheduled_times:string[];deadline_time:string|null;emoji:string;category:string;category_id:string|null;objective:string;instructions:string;location:string;assistant_notes:string;checklist:TaskChecklistItem[];resources:TaskResource[];depends_on:string[];provenance?:TaskProvenance|null};
export const MAX_TASK_SCHEDULED_TIMES=12;
export const MAX_TASK_DEPENDENCIES=20;
export const TASK_DETAILS_LIMITS={objective:2000,instructions:12000,location:240,assistant_notes:12000,category:80,emoji:16,checklist:50,checklist_text:500,resources:30,resource_label:160,resource_url:2048,resource_description:2000,json_bytes:65536} as const;
const TIME=/^([01]\d|2[0-3]):[0-5]\d$/,ID=/^[A-Za-z0-9_-]{1,80}$/,UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const isObject=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,max:number)=>Array.from(typeof v==='string'?v:'').slice(0,max).join('');
const validTime=(value:unknown):value is string=>typeof value==='string'&&TIME.test(value);
const validDuration=(value:unknown):value is number=>typeof value==='number'&&Number.isInteger(value)&&value>=1&&value<=1440;
/** Local clock end derived only from an explicit start and duration; never guesses a duration. */
export function deriveTaskPlannedEnd(start:unknown,duration:unknown):string|null{if(!validTime(start)||!validDuration(duration))return null;const [hour,minute]=start.split(':').map(Number),end=(hour*60+minute+duration)%1440;return `${String(Math.floor(end/60)).padStart(2,'0')}:${String(end%60).padStart(2,'0')}`;}
export const taskEndTime=deriveTaskPlannedEnd;
function normalizedTimes(value:unknown){return Array.isArray(value)?Array.from(new Set(value.filter(validTime))).sort().slice(0,MAX_TASK_SCHEDULED_TIMES):[];}
export function validTaskResourceUrl(value:unknown):value is string{if(typeof value!=='string'||value.length>2048||/\s/.test(value))return false;try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!!url.hostname;}catch{return false;}}

/** Defensive display adapter for old empty metadata and staged deployments. */
export function normalizeTaskDetails(value:unknown):TaskDetails{
 const d=isObject(value)?value:{};
 const execution_mode:TaskExecutionMode=d.execution_mode==='scheduled'?'scheduled':'manual',scheduled_times=normalizedTimes(d.scheduled_times);
 const planned_start=scheduled_times[0]??(validTime(d.planned_start)?d.planned_start:null);
 const duration_min=execution_mode==='scheduled'||scheduled_times.length>1?null:validDuration(d.duration_min)?d.duration_min:null;
 return {planned_start,planned_end:deriveTaskPlannedEnd(planned_start,duration_min),duration_min,execution_mode,scheduled_times,deadline_time:validTime(d.deadline_time)?d.deadline_time:null,
  emoji:text(d.emoji,16),category:text(d.category,80),category_id:typeof d.category_id==='string'&&UUID.test(d.category_id)?d.category_id:null,
  objective:text(d.objective,2000),instructions:text(d.instructions,12000),location:text(d.location,240),assistant_notes:text(d.assistant_notes,12000),
  depends_on:Array.isArray(d.depends_on)?Array.from(new Set(d.depends_on.filter((id):id is string=>typeof id==='string'&&UUID.test(id)).map(id=>id.toLowerCase()))).slice(0,MAX_TASK_DEPENDENCIES):[],
  checklist:(Array.isArray(d.checklist)?d.checklist:[]).filter(isObject).slice(0,50).map(i=>({id:text(i.id,80),text:text(i.text,500),checked:i.checked===true})),
  resources:(Array.isArray(d.resources)?d.resources:[]).filter(isObject).slice(0,30).map(r=>({id:text(r.id,80),label:text(r.label,160),kind:['link','material','reference'].includes(String(r.kind))?r.kind as TaskResource['kind']:'reference',...(validTaskResourceUrl(r.url)?{url:r.url}:{}),...(typeof r.description==='string'?{description:text(r.description,2000)}:{})})),
  provenance:isObject(d.provenance)&&['manual','assistant','import'].includes(String(d.provenance.kind))?{kind:d.provenance.kind as TaskProvenance['kind'],...(typeof d.provenance.source==='string'?{source:text(d.provenance.source,160)}:{}),...(typeof d.provenance.reference==='string'?{reference:text(d.provenance.reference,2000)}:{})}:null};
}
export const normaliseTaskDetails=normalizeTaskDetails;

/** Small list/agenda payload. It is never a full metadata replacement for saving. */
export function taskSummaryDetails(value:unknown){
 const raw=isObject(value)?value:{};
 const d=normalizeTaskDetails({planned_start:raw.planned_start,duration_min:raw.duration_min,execution_mode:raw.execution_mode,scheduled_times:raw.scheduled_times,deadline_time:raw.deadline_time,emoji:raw.emoji,category:raw.category,category_id:raw.category_id,provenance:raw.provenance});
 return {planned_start:d.planned_start,planned_end:d.planned_end,duration_min:d.duration_min,execution_mode:d.execution_mode,scheduled_times:d.scheduled_times,deadline_time:d.deadline_time,emoji:d.emoji,category:d.category,category_id:d.category_id,...(raw.depends_on!==undefined?{depends_on:normalizeTaskDetails({depends_on:raw.depends_on}).depends_on}:{}),provenance:d.provenance?{kind:d.provenance.kind,...(d.provenance.source?{source:d.provenance.source}:{})}:null};
}

/** Invalid input is rejected before normalization, never silently saved after truncation. */
export function validateTaskDetails(value:unknown):string|null{
 const invalid='Confirma os detalhes da tarefa.';
 if(!isObject(value))return invalid;
 try{if(new TextEncoder().encode(JSON.stringify(value)).length>65536)return invalid;}catch{return invalid;}
 const allowed=['planned_start','planned_end','duration_min','execution_mode','scheduled_times','deadline_time','emoji','category','category_id','objective','instructions','location','assistant_notes','checklist','resources','depends_on','provenance'];
 if(Object.keys(value).some(k=>!allowed.includes(k)))return invalid;
 for(const [key,max] of Object.entries({emoji:16,category:80,objective:2000,instructions:12000,location:240,assistant_notes:12000}))if(key in value&&(typeof value[key]!=='string'||Array.from(value[key] as string).length>max))return invalid;
 if(value.planned_start!=null&&(typeof value.planned_start!=='string'||!TIME.test(value.planned_start)))return invalid;
 if(value.duration_min!=null&&(typeof value.duration_min!=='number'||!Number.isInteger(value.duration_min)||value.duration_min<1||value.duration_min>1440))return invalid;
 if(value.planned_end!=null&&!validTime(value.planned_end)||value.deadline_time!=null&&!validTime(value.deadline_time))return invalid;
 if(value.execution_mode!==undefined&&!['manual','scheduled'].includes(String(value.execution_mode)))return invalid;
 if(value.scheduled_times!==undefined&&(!Array.isArray(value.scheduled_times)||value.scheduled_times.length>MAX_TASK_SCHEDULED_TIMES||value.scheduled_times.some(time=>!validTime(time))))return invalid;
 const times=normalizedTimes(value.scheduled_times),start=times[0]??value.planned_start;
 if(times.length&&value.planned_start!=null&&value.planned_start!==times[0])return invalid;
 if((value.execution_mode==='scheduled'||times.length>1)&&(value.duration_min!=null||value.planned_end!=null))return invalid;
 if(value.planned_end!=null&&value.planned_end!==deriveTaskPlannedEnd(start,value.duration_min))return invalid;
 if(value.category_id!=null&&(typeof value.category_id!=='string'||!UUID.test(value.category_id)))return invalid;
 if(value.depends_on!==undefined&&(!Array.isArray(value.depends_on)||value.depends_on.length>MAX_TASK_DEPENDENCIES||value.depends_on.some(id=>typeof id!=='string'||!UUID.test(id))||new Set((value.depends_on as string[]).map(id=>id.toLowerCase())).size!==value.depends_on.length))return 'Confirma as tarefas relacionadas.';
 for(const key of ['checklist','resources'])if(key in value&&!Array.isArray(value[key]))return invalid;
 if(Array.isArray(value.checklist)){
  if(value.checklist.length>50)return invalid;const ids=new Set<string>();
  for(const item of value.checklist){if(!isObject(item)||typeof item.id!=='string'||!ID.test(item.id)||ids.has(item.id)||typeof item.text!=='string'||!item.text.trim()||Array.from(item.text).length>500||typeof item.checked!=='boolean'||Object.keys(item).some(k=>!['id','text','checked'].includes(k)))return invalid;ids.add(item.id);}
 }
 if(Array.isArray(value.resources)){
  if(value.resources.length>30)return invalid;const ids=new Set<string>();
  for(const item of value.resources){if(!isObject(item)||typeof item.id!=='string'||!ID.test(item.id)||ids.has(item.id)||typeof item.label!=='string'||!item.label.trim()||Array.from(item.label).length>160||!['link','material','reference'].includes(String(item.kind))||item.url!==undefined&&!validTaskResourceUrl(item.url)||item.description!==undefined&&(typeof item.description!=='string'||Array.from(item.description).length>2000)||Object.keys(item).some(k=>!['id','label','url','kind','description'].includes(k)))return invalid;ids.add(item.id);}
 }
 if(value.provenance!=null){const p=value.provenance;if(!isObject(p)||!['manual','assistant','import'].includes(String(p.kind))||Object.keys(p).some(k=>!['kind','source','reference'].includes(k)))return invalid;for(const [key,max]of [['source',160],['reference',2000]]as const)if(p[key]!==undefined&&(typeof p[key]!=='string'||Array.from(p[key] as string).length>max))return invalid;}
 return null;
}

type DetailedTask={title:string;planned_on:string;details?:unknown};
export type TaskPlannedOccurrence={starts_at:string;ends_at:string;is_point:boolean;execution_mode:TaskExecutionMode;time:string};
/** Multiple markers retain one task identity. A deadline alone is never a scheduled occurrence. */
export function taskPlannedOccurrences(task:DetailedTask):TaskPlannedOccurrence[]{const d=normalizeTaskDetails(task.details);if(!validDay(task.planned_on))return [];const times=d.scheduled_times.length?d.scheduled_times:d.planned_start?[d.planned_start]:[];return times.map(time=>{const start=lisbonInstant(task.planned_on,time);return {starts_at:start,ends_at:new Date(Date.parse(start)+(d.duration_min??0)*60000).toISOString(),is_point:d.duration_min===null,execution_mode:d.execution_mode,time};});}
export function taskPlannedInterval(task:DetailedTask):{starts_at:string;ends_at:string;is_point:boolean}|null{const first=taskPlannedOccurrences(task)[0];return first?{starts_at:first.starts_at,ends_at:first.ends_at,is_point:first.is_point}:null;}
export function taskDetailsSummary(task:DetailedTask){const d=normalizeTaskDetails(task.details);return {title:task.title,label:d.emoji?`${d.emoji} ${task.title}`:task.title,emoji:d.emoji,category:d.category,planned_start:d.planned_start,planned_end:d.planned_end,duration_min:d.duration_min,execution_mode:d.execution_mode,scheduled_times:d.scheduled_times,deadline_time:d.deadline_time,checklist_done:d.checklist.filter(i=>i.checked).length,checklist_total:d.checklist.length,resource_count:d.resources.length};}
