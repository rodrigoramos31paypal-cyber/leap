import "server-only";
import {visibleRecords} from "./records";
import {recordDefinitions} from "./record-definitions";
import {recordHolderIds} from "./record-holders";
import {logError} from "./errors";

export async function visibleRecordHolderIds():Promise<Set<string>|null>{
 try{
  const [rows,definitions]=await Promise.all([visibleRecords(),recordDefinitions()]);
  const month=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon"}).format(new Date()).slice(0,7)+"-01";
  return recordHolderIds(rows,definitions,month);
 }catch(error){logError("visibleRecordHolderIds",error);return null;}
}
