import {normalizeTaskDetails} from './task-details-model';

/** One visual identity in the agenda, day, projects and task detail. Never rewrites saved titles. */
export function taskPresentation(task:{title:string;details?:unknown}){
 const details=normalizeTaskDetails(task.details);
 const initial=task.title.match(/^((?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})(?:\p{Emoji_Modifier}|\uFE0F|\u200D\p{Extended_Pictographic})*)\s+/u);
 return {title:initial?task.title.slice(initial[0].length):task.title,emoji:details.emoji||initial?.[1]||'📌',category:details.category,time:details.planned_start??'',duration:details.duration_min?`${details.duration_min} min`:'',details};
}
export function taskDetailHref(id:string){return '/admin/o-meu-dia/tarefas/'+encodeURIComponent(id);}
