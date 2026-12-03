import {bestRecordRows,type RecordDefinition} from "./record-categories";

export function recordHolderIds(rows:{id:string;client_id:string;category:string;period:string;value:number;decided_at:string;division?:string|null}[],definitions:RecordDefinition[],month:string):Set<string>{
 const holders=new Set<string>();
 for(const definition of definitions.filter(d=>d.active)){
  for(const division of definition.division_mode==="gendered"?["male","female"]:["general"]){
   const sorted=bestRecordRows(rows,definition,month,division);
   if(!sorted.length)continue;
   for(const row of sorted){if(row.value!==sorted[0].value)break;holders.add(row.client_id);}
  }
 }
 return holders;
}
