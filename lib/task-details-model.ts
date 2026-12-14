import {lisbonInstant,validDay} from './my-day-model';

export type TaskChecklistItem={id:string;text:string;checked:boolean};
export type TaskResource={id:string;label:string;url?:string;kind:'link'|'material'|'reference';description?:string};
export type TaskProvenance={kind:'manual'|'assistant'|'import';source?:string;reference?:string};
export type TaskDetails={planned_start:string|null;duration_min:number|null;emoji:string;category:string;category_id:string|null;objective:string;instructions:string;location:string;assistant_notes:string;checklist:TaskChecklistItem[];resources:TaskResource[];provenance?:TaskProvenance|null};
export const TASK_DETAILS_LIMITS={objective:2000,instructions:12000,location:240,assistant_notes:12000,category:80,emoji:16,checklist:50,checklist_text:500,resources:30,resource_label:160,resource_url:2048,resource_description:2000,json_bytes:65536} as const;
const TIME=/^([01]\d|2[0-3]):[0-5]\d$/,ID=/^[A-Za-z0-9_-]{1,80}$/,UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const isObject=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,max:number)=>Array.from(typeof v==='string'?v:'').slice(0,max).join('');
export function validTaskResourceUrl(value:unknown):value is string{if(typeof value!=='string'||value.length>2048||/\s/.test(value))return false;try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!!url.hostname;}catch{return false;}}

/** Defensive display adapter for old empty metadata and staged deployments. */
export function normalizeTaskDetails(value:unknown):TaskDetails{
 const d=isObject(value)?value:{};
 return {planned_start:typeof d.planned_start==='string'&&TIME.test(d.planned_start)?d.planned_start:null,duration_min:typeof d.duration_min==='number'&&Number.isInteger(d.duration_min)&&d.duration_min>=1&&d.duration_min<=1440?d.duration_min:null,
  emoji:text(d.emoji,16),category:text(d.category,80),category_id:typeof d.category_id==='string'&&UUID.test(d.category_id)?d.category_id:null,
  objective:text(d.objective,2000),instructions:text(d.instructions,12000),location:text(d.location,240),assistant_notes:text(d.assistant_notes,12000),
  checklist:(Array.isArray(d.checklist)?d.checklist:[]).filter(isObject).slice(0,50).map(i=>({id:text(i.id,80),text:text(i.text,500),checked:i.checked===true})),
  resources:(Array.isArray(d.resources)?d.resources:[]).filter(isObject).slice(0,30).map(r=>({id:text(r.id,80),label:text(r.label,160),kind:['link','material','reference'].includes(String(r.kind))?r.kind as TaskResource['kind']:'reference',...(validTaskResourceUrl(r.url)?{url:r.url}:{}),...(typeof r.description==='string'?{description:text(r.description,2000)}:{})})),
  provenance:isObject(d.provenance)&&['manual','assistant','import'].includes(String(d.provenance.kind))?{kind:d.provenance.kind as TaskProvenance['kind'],...(typeof d.provenance.source==='string'?{source:text(d.provenance.source,160)}:{}),...(typeof d.provenance.reference==='string'?{reference:text(d.provenance.reference,2000)}:{})}:null};
}
export const normaliseTaskDetails=normalizeTaskDetails;

/** Small list/agenda payload. It is never a full metadata replacement for saving. */
export function taskSummaryDetails(value:unknown){
 const raw=isObject(value)?value:{};
 const d=normalizeTaskDetails({planned_start:raw.planned_start,duration_min:raw.duration_min,emoji:raw.emoji,category:raw.category,category_id:raw.category_id,provenance:raw.provenance});
 return {planned_start:d.planned_start,duration_min:d.duration_min,emoji:d.emoji,category:d.category,category_id:d.category_id,provenance:d.provenance?{kind:d.provenance.kind,...(d.provenance.source?{source:d.provenance.source}:{})}:null};
}

/** Invalid input is rejected before normalization, never silently saved after truncation. */
export function validateTaskDetails(value:unknown):string|null{
 const invalid='Confirma os detalhes da tarefa.';
 if(!isObject(value))return invalid;
 try{if(new TextEncoder().encode(JSON.stringify(value)).length>65536)return invalid;}catch{return invalid;}
 const allowed=['planned_start','duration_min','emoji','category','category_id','objective','instructions','location','assistant_notes','checklist','resources','provenance'];
 if(Object.keys(value).some(k=>!allowed.includes(k)))return invalid;
 for(const [key,max] of Object.entries({emoji:16,category:80,objective:2000,instructions:12000,location:240,assistant_notes:12000}))if(key in value&&(typeof value[key]!=='string'||Array.from(value[key] as string).length>max))return invalid;
 if(value.planned_start!=null&&(typeof value.planned_start!=='string'||!TIME.test(value.planned_start)))return invalid;
 if(value.duration_min!=null&&(typeof value.duration_min!=='number'||!Number.isInteger(value.duration_min)||value.duration_min<1||value.duration_min>1440))return invalid;
 if(value.category_id!=null&&(typeof value.category_id!=='string'||!UUID.test(value.category_id)))return invalid;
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
export function taskPlannedInterval(task:DetailedTask):{starts_at:string;ends_at:string;is_point:boolean}|null{const d=normalizeTaskDetails(task.details);if(!d.planned_start||!validDay(task.planned_on))return null;const start=lisbonInstant(task.planned_on,d.planned_start);return {starts_at:start,ends_at:new Date(Date.parse(start)+(d.duration_min??0)*60000).toISOString(),is_point:d.duration_min===null};}
export function taskDetailsSummary(task:DetailedTask){const d=normalizeTaskDetails(task.details);return {title:task.title,label:d.emoji?`${d.emoji} ${task.title}`:task.title,emoji:d.emoji,category:d.category,planned_start:d.planned_start,duration_min:d.duration_min,checklist_done:d.checklist.filter(i=>i.checked).length,checklist_total:d.checklist.length,resource_count:d.resources.length};}
