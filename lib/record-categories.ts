export type RecordDefinition={division_mode?:"general"|"gendered";id:string;title:string;description:string;unit:"seconds"|"repetitions"|"metres"|"steps"|"activities";direction:"higher"|"lower";monthly:boolean;max_value:number;active:boolean;sort_order:number};
export const defaultRecordDefinitions:RecordDefinition[]=[
{id:"plank",title:"Prancha",description:"Duração contínua, com técnica e tempo confirmados pelo PT.",unit:"seconds",direction:"higher",monthly:false,max_value:86400,active:true,sort_order:0},
{id:"run1",title:"1 km",description:"Passadeira com inclinação de 1%. Conta o menor tempo.",unit:"seconds",direction:"lower",monthly:false,max_value:86400,active:true,sort_order:1},
{id:"run5",title:"5 km",description:"Corrida no exterior. Conta o menor tempo.",unit:"seconds",direction:"lower",monthly:false,max_value:86400,active:true,sort_order:2},
{id:"steps",title:"Passos no mês",description:"Envia o resumo do mês com o total de passos visível. Conta o maior total aprovado.",unit:"steps",direction:"higher",monthly:true,max_value:3000000,active:true,sort_order:3},
];
export const recordUnits={seconds:"Tempo",repetitions:"Repetições",metres:"Metros",steps:"Passos",activities:"Atividades"};
export function formatRecord(value:number,definition:RecordDefinition){return definition.unit==="seconds"?`${Math.floor(value/60)} min ${String(value%60).padStart(2,"0")} s`:`${value.toLocaleString("pt-PT")} ${recordUnits[definition.unit].toLowerCase()}`;}
export function bestRecordRows<T extends {category:string;period:string;value:number;decided_at:string;id:string}>(all:T[],definition:RecordDefinition,month:string,division?:string){return all.filter(r=>(definition.division_mode!=="gendered"||(r as T & {division?:string}).division===division)&&r.category===definition.id&&(!definition.monthly||r.period===month)).sort((a,b)=>(definition.direction==="lower"?a.value-b.value:b.value-a.value)||a.decided_at.localeCompare(b.decided_at)||a.id.localeCompare(b.id));}
