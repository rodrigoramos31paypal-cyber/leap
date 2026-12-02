export type RegisterItem={id:string;kind:"pt"|"cardio"|"treino"|"recorde"|"ajuste";title:string;detail:string;date:string;status:string;origin:string;points?:number};
export const registerKinds={todos:"Todos",pt:"Com PT",cardio:"Cardio",treino:"Treinos",recorde:"Recordes",ajuste:"Ajustes PT"};
export function lisbonMonth(date:string){return new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit"}).format(new Date(date));}
export function filterRegister(items:RegisterItem[],kind:string,status:string){return items.filter(item=>(kind==="todos"||item.kind===kind)&&(status==="todos"||item.status===status)).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));}
