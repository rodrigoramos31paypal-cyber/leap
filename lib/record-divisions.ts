export type RecordDivision="male"|"female";
export const divisionLabels={male:"Masculino",female:"Feminino"};
export function isRecordDivision(value:unknown):value is RecordDivision{return value==="male"||value==="female";}
