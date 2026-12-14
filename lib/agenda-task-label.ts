/** Agenda-only visual label. The saved title and the shared task presentation stay intact. */
export function agendaTaskTitle(title:string){return title.trim().split(/\s+/).filter(Boolean).slice(0,2).join(' ');}
export type AgendaTaskDisplay='emoji'|'time'|'title';
/** Labels are whole words: if they do not fit, prefer the time or the unchanged emoji. */
export function agendaTaskDisplay(input:{rail:boolean;available:number;emojiWidth:number;titleWidth:number;timeWidth:number;hasTitle:boolean;hasTime:boolean}):AgendaTaskDisplay{
 if(input.rail)return 'emoji';
 const gap=3;
 if(input.hasTitle&&input.emojiWidth+gap+input.titleWidth<=input.available)return 'title';
 if(input.hasTime&&input.emojiWidth+gap+input.timeWidth<=input.available)return 'time';
 return 'emoji';
}
