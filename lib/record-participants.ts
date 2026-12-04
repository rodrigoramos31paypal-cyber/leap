import {bestRecordRows,type RecordDefinition} from "./record-categories";

type ParticipantRow={id:string;client_id:string;category:string;period:string;value:number;decided_at:string;division?:string|null};

// One best approved result per person; the caller applies visibility/status guards.
export function recordParticipants<T extends ParticipantRow>(rows:T[],definition:RecordDefinition,month:string,division?:string){
 const seen=new Set<string>();
 const best=bestRecordRows(rows,definition,month,division).filter(row=>{if(seen.has(row.client_id))return false;seen.add(row.client_id);return true;});
 let position=0;
 return best.map((row,index)=>{if(index===0||row.value!==best[index-1].value)position=index+1;return {...row,position,holdsRecord:row.value===best[0].value};});
}
