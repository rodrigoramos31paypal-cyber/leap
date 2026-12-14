import {normalizeTaskDetails,taskPlannedInterval} from './task-details-model';
import {validDay} from './my-day-model';

/** These are existing private task occurrences, never bookings or a second task list. */
export type TaskDependencyTask={id:string;title:string;planned_on:string;completed_at:string|null;cancelled_at?:string|null;details?:unknown};
export type TaskDependencySuggestion={
 id:string;task_id:string;task_title:string;predecessor_id:string;predecessor_title:string;predecessor_day:string|null;direction:'predecessor'|'dependent';
 predecessor_status:'pending'|'completed'|'cancelled'|'unavailable';relation:'saved'|'suggested';
 chronology_conflict:boolean;suggested_on:string|null;message:string;requires_approval:true;
};

/** Guard for the editor. The database repeats ownership/existence/cycle checks atomically. */
export function taskDependencySelectionError(taskId:string,predecessorId:string,tasks:TaskDependencyTask[]):string|null{
 if(taskId===predecessorId)return 'Uma tarefa não pode depender de si própria.';
 const byId=new Map(tasks.map(task=>[task.id,task]));
 const predecessor=byId.get(predecessorId);
 if(!predecessor||predecessor.cancelled_at)return 'Seleciona uma tarefa disponível.';
 const pending=[predecessorId],seen=new Set<string>();
 while(pending.length){const id=pending.pop()!;if(id===taskId)return 'Esta relação criaria um ciclo.';if(seen.has(id))continue;seen.add(id);const task=byId.get(id);if(task)pending.push(...normalizeTaskDetails(task.details).depends_on);}
 return null;
}

function chronologyConflict(task:TaskDependencyTask,predecessor:TaskDependencyTask){
 if(task.completed_at||predecessor.completed_at||predecessor.cancelled_at||!validDay(task.planned_on)||!validDay(predecessor.planned_on))return false;
 if(predecessor.planned_on>task.planned_on)return true;
 if(predecessor.planned_on<task.planned_on)return false;
 const taskInterval=taskPlannedInterval(task),previous=taskPlannedInterval(predecessor);
 return !!taskInterval&&!!previous&&Date.parse(previous.ends_at)>Date.parse(taskInterval.starts_at);
}
const clean=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const STOP=new Set('a as o os e de da das do dos em no na nos nas para por um uma ao aos com depois antes conteudo conteudos instagram receita receitas gravar gravacao video videos filmar organizar ficheiros arquivos enviar editor publicar publicacao preparar proposta resposta aguardar na no air fryer minutos min'.split(' '));
function subjectWords(title:string){return new Set(clean(title).match(/[a-z][a-z0-9]{2,}/g)?.filter(word=>!STOP.has(word))??[]);}
function stage(title:string):{family:'content'|'proposal';step:number}|null{
 const t=clean(title);
 if(/\b(gravar|filmar)\b/.test(t))return {family:'content',step:1};
 if(/\borganizar\b/.test(t)&&/\b(ficheiros|arquivos)\b/.test(t))return {family:'content',step:2};
 if(/\benviar\b/.test(t)&&/\beditor\b/.test(t))return {family:'content',step:3};
 if(/\bpublicar\b/.test(t))return {family:'content',step:4};
 if(/\bpreparar\b/.test(t)&&/\b(proposta|orcamento)\b/.test(t))return {family:'proposal',step:1};
 if(/\benviar\b/.test(t)&&/\b(proposta|orcamento)\b/.test(t))return {family:'proposal',step:2};
 if(/\baguardar\b/.test(t)&&/\bresposta\b/.test(t))return {family:'proposal',step:3};
 return null;
}
/** Deliberately conservative. Similar generic titles never establish a relationship. */
export function suggestedTaskPredecessors(task:TaskDependencyTask,tasks:TaskDependencyTask[]):TaskDependencyTask[]{
 const current=stage(task.title);if(!current||task.completed_at||task.cancelled_at)return [];
 const words=subjectWords(task.title),saved=new Set(normalizeTaskDetails(task.details).depends_on);
 return tasks.filter(candidate=>{
  if(candidate.id===task.id||candidate.cancelled_at||saved.has(candidate.id))return false;
  const previous=stage(candidate.title);if(!previous||previous.family!==current.family||previous.step!==current.step-1)return false;
  const other=subjectWords(candidate.title),shared=[...words].filter(word=>other.has(word));
  return shared.length>=3&&shared.length/Math.min(words.size,other.size)>=0.6&&!taskDependencySelectionError(task.id,candidate.id,tasks);
 }).sort((a,b)=>a.planned_on.localeCompare(b.planned_on)||a.title.localeCompare(b.title));
}

/** Pure suggestions: this function cannot move, complete, link or otherwise mutate a task. */
export function taskDependencySuggestions(task:TaskDependencyTask,tasks:TaskDependencyTask[]):TaskDependencySuggestion[]{
 const byId=new Map(tasks.map(candidate=>[candidate.id,candidate]));
 const build=(id:string,relation:'saved'|'suggested'):TaskDependencySuggestion=>{
  const predecessor=byId.get(id),status=predecessor?.cancelled_at?'cancelled':predecessor?.completed_at?'completed':predecessor?'pending':'unavailable';
  const conflict=!!predecessor&&chronologyConflict(task,predecessor),date=predecessor&&validDay(predecessor.planned_on)?predecessor.planned_on:null;
  const message=!predecessor?'A tarefa anterior está indisponível. Revê esta relação.':predecessor.cancelled_at?'A tarefa anterior foi retirada. Confirma como queres continuar.':relation==='suggested'?`Pode depender de «${predecessor.title}».${conflict?' A etapa anterior está planeada depois desta tarefa.':''} Confirma a relação antes de ajustar o plano.`:conflict?`«${predecessor.title}» está planeada depois desta etapa. Sugestão: rever o reagendamento, sem alterar automaticamente nenhuma tarefa.`:predecessor.completed_at?'Etapa anterior concluída. Esta tarefa mantém o seu próprio estado.':'A etapa anterior ainda está por confirmar. Esta tarefa mantém o seu próprio estado.';
  return {id:`${relation}:${task.id}:${id}`,task_id:task.id,task_title:task.title,predecessor_id:id,predecessor_title:predecessor?.title??'Tarefa indisponível',predecessor_day:date,direction:'predecessor',predecessor_status:status,relation,chronology_conflict:conflict,suggested_on:conflict?date:null,message,requires_approval:true};
 };
 return [...normalizeTaskDetails(task.details).depends_on.map(id=>build(id,'saved')),...suggestedTaskPredecessors(task,tasks).map(predecessor=>build(predecessor.id,'suggested'))];
}

/** Review the effect on later stages from the predecessor's detail. The action
 * target remains the dependent task_id, never the currently opened task. */
export function taskDependentSuggestions(task:TaskDependencyTask,tasks:TaskDependencyTask[]):TaskDependencySuggestion[]{
 const all=[task,...tasks.filter(candidate=>candidate.id!==task.id)],current=stage(task.title);
 return all.filter(candidate=>{
  if(candidate.id===task.id||candidate.cancelled_at)return false;
  if(normalizeTaskDetails(candidate.details).depends_on.includes(task.id))return true;
  const next=stage(candidate.title);return !!current&&!!next&&current.family===next.family&&next.step===current.step+1;
 }).flatMap(dependent=>taskDependencySuggestions(dependent,all).filter(suggestion=>suggestion.predecessor_id===task.id).map(suggestion=>({...suggestion,direction:'dependent' as const})));
}
