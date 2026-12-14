import {bestRecordRows,type RecordDefinition} from "./record-categories";
import {recordBoardGroups,type BoardRow} from "./record-board";

export type ProfileRecordRow=BoardRow & {performed_on?:string|null;admin?:boolean};
export type ProfileRecord={definition:RecordDefinition;division:string;row:ProfileRecordRow;shared?:boolean;period?:string};

// Current titles use the public board only. Personal history may also contain
// the authenticated owner's private results, including closed months.
export function profileRecordResults(visible:ProfileRecordRow[],personal:ProfileRecordRow[],definitions:RecordDefinition[],month:string,clientId:string){
 const current:ProfileRecord[]=recordBoardGroups(visible,definitions,month).flatMap(({definition,leaders})=>leaders
  .filter(({row})=>row.client_id===clientId)
  .map(({row,division})=>({definition,division,row,shared:leaders.filter(leader=>leader.division===division).length>1})));
 const seen=new Set<string>();
 const own=[...visible,...personal].filter(row=>{
  if(row.client_id!==clientId||seen.has(row.id))return false;
  seen.add(row.id);return true;
 });
 const bests:ProfileRecord[]=definitions.flatMap(definition=>(definition.division_mode==="gendered"?["male","female"]:["general"]).flatMap(division=>{
  const periods=definition.monthly?Array.from(new Set(own.filter(row=>row.category===definition.id).map(row=>row.period))).sort().reverse():[month];
  return periods.flatMap(period=>{
   const row=bestRecordRows(own,definition,period,division)[0];
   return row?[{definition,division,row,period:definition.monthly?period:undefined}]:[];
  });
 }));
 return {current,personal:bests};
}
