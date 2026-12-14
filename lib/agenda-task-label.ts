/** Agenda-only abbreviation. The saved title and the shared presentation stay intact. */
export function agendaTaskTitle(title:string,category=''){
 if(/\bairbrush\b/iu.test(title))return 'AirBrush';
 if(/\bstor(?:y|ies)\b/iu.test(title))return 'Story';
 if(/\bgravar\b/iu.test(title)&&(/\b(?:receita|wrap)\b/iu.test(title)||/^receitas?$/iu.test(category.trim())))return 'Gravar receita';
 if(/\breel\b/iu.test(title)&&/\b(?:preparar|capa|descri[cç][aã]o)\b/iu.test(title))return 'Preparar Reel';
 if(/\bpublicar\b/iu.test(title)&&/\breel\b/iu.test(title))return 'Publicar Reel';
 if(/\borganizar\b/iu.test(title)&&/\bficheiros\b/iu.test(title))return 'Organizar ficheiros';
 return title.replace(/\s*[·|]\s*(?=.*\b\d{1,2}:\d{2}\b).*$/u,'').trim().split(/\s+/).filter(Boolean).slice(0,4).join(' ');
}
export type AgendaTaskDisplay='card'|'title'|'time'|'emoji';
export type AgendaTaskLabel={display:AgendaTaskDisplay;lines:string[];marker:string;showTime:boolean;showDuration:boolean};
type LabelInput={title:string;category?:string;time:string;duration:string;rail:boolean;point:boolean;available:number;height:number;emojiWidth:number;timeWidth:number;durationWidth:number;measure:(text:string)=>number};

/** Fit complete words to actual pixels, including one word per line on a narrow day. */
export function agendaTaskWordLines(title:string,available:number,maxLines:number,measure:(text:string)=>number){
 if(maxLines<1)return [];
 const lines:string[]=[];let current='';
 for(const word of agendaTaskTitle(title).split(' ').filter(Boolean)){
  if(measure(word)>available)continue;
  const candidate=current?current+' '+word:word;
  if(measure(candidate)<=available){current=candidate;continue;}
  if(current)lines.push(current);
  if(lines.length>=maxLines)return lines;
  current=word;
 }
 if(current&&lines.length<maxLines)lines.push(current);
 return lines;
}

/** Interval cards use their real height; points and rails remain horizontal labels. */
export function agendaTaskLabel(input:LabelInput):AgendaTaskLabel{
 const title=agendaTaskTitle(input.title,input.category);
 const gap=input.emojiWidth?3:0;
 const withTime=!!input.time&&input.emojiWidth+gap+input.timeWidth<=input.available;
 const empty:AgendaTaskLabel={display:'emoji',lines:[],marker:'',showTime:false,showDuration:false};
 if(input.rail)return empty;
 if(!input.point&&withTime){
  const lines=agendaTaskWordLines(title,input.available,Math.min(3,Math.floor((input.height-21)/11)),input.measure);
  if(lines.length){
   const showDuration=!!input.duration&&input.durationWidth<=input.available&&21+lines.length*11+11<=input.height;
   return {display:'card',lines,marker:'',showTime:true,showDuration};
  }
 }
 const marker=title+(input.time?' · '+input.time:'');
 if(input.available>=110&&marker&&input.emojiWidth+gap+input.measure(marker)<=input.available)return {...empty,display:'title',marker};
 return withTime?{...empty,display:'time',marker:input.time}:empty;
}
