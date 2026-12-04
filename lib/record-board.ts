import {bestRecordRows,type RecordDefinition} from "./record-categories";
export type BoardRow={id:string;client_id:string;category:string;period:string;value:number;decided_at:string;division?:string|null;name:string};
export function recordBoardGroups<T extends BoardRow>(rows:T[],definitions:RecordDefinition[],month:string,filter?:string){
 return definitions.filter(d=>d.active).flatMap(definition=>{
  const leaders=(definition.division_mode==="gendered"?["male","female"]:["general"]).flatMap(division=>{
   if((filter==="male"||filter==="female")&&division!==filter)return [];
   const sorted=bestRecordRows(rows,definition,month,division);const seen=new Set<string>();
   return sorted.filter(r=>{if(r.value!==sorted[0]?.value||seen.has(r.client_id))return false;seen.add(r.client_id);return true;}).map(row=>({row,division}));
  });
  return leaders.length?[{definition,leaders}]:[];
 });
}
export function clientRecordCount<T extends BoardRow>(rows:T[],definitions:RecordDefinition[],month:string,id:string){
 return recordBoardGroups(rows,definitions,month).reduce((sum,g)=>sum+new Set(g.leaders.filter(r=>r.row.client_id===id).map(r=>r.division)).size,0);
}
