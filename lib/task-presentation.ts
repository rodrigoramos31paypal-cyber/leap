import {normalizeTaskDetails} from './task-details-model';

export const TASK_CATEGORY_IDENTITIES=[
 {category:'Conteúdo',emoji:'🎬',aliases:['conteudo','conteudos','criacao de conteudo','criacao de conteudos']},
 {category:'Receitas',emoji:'🍳',aliases:['receita','receitas']},
 {category:'Negócios',emoji:'💼',aliases:['negocio','negocios','comercial','projetos e negocios']},
 {category:'Stories',emoji:'📱',aliases:['stories','instagram stories']},
 {category:'Treino',emoji:'🏋️',aliases:['treino','treino pessoal']},
 {category:'Organização',emoji:'📁',aliases:['organizacao','organizacao pessoal']},
] as const;
export function taskCategoryIdentity(category:string){const key=category.normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase().replace(/\s+/g,' ');return TASK_CATEGORY_IDENTITIES.find(identity=>(identity.aliases as readonly string[]).includes(key))??null;}

/** One visual identity in the agenda, day, projects and task detail. Never rewrites saved titles. */
export function taskPresentation(task:{title:string;details?:unknown}){
 const details=normalizeTaskDetails(task.details);
 const identity=taskCategoryIdentity(details.category);
 const initial=task.title.match(/^((?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})(?:\p{Emoji_Modifier}|\uFE0F|\u200D\p{Extended_Pictographic})*)\s+/u);
 return {title:initial?task.title.slice(initial[0].length):task.title,emoji:identity?.emoji||details.emoji||initial?.[1]||'',category:identity?.category||details.category,time:details.planned_start??'',end:details.planned_end??'',times:details.scheduled_times,deadline:details.deadline_time??'',executionMode:details.execution_mode,duration:details.duration_min?`${details.duration_min} min`:'',details};
}
export function taskDetailHref(id:string){return '/admin/o-meu-dia/tarefas/'+encodeURIComponent(id);}
