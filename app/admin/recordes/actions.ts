"use server";
import {requireStaff,requireOwner} from "@/lib/authz";
import {createAdminClient} from "@/lib/supabase/server";
import {getAccessibleTrainerIds} from "@/lib/trainer";
import {revalidatePath} from "next/cache";
import {validRecordDate} from "@/lib/record-date";
import {logAudit} from "@/lib/audit";

export async function deleteRecord(form:FormData){
 const staff=await requireStaff();const db=createAdminClient() as any;
 if(form.get("confirm")!=="delete")return {error:"Confirma que queres apagar este recorde."};
 const id=String(form.get("id")??"");
 const {data:record,error:readError}=await db.from("leap_records").select("id,client_id,category,value,performed_on,period,status").eq("id",id).eq("status","validated").maybeSingle();
 if(readError||!record)return {error:"Recorde indisponível."};
 if(staff.role!=="owner"){const {data:client}=await db.from("profiles").select("trainer_id").eq("id",record.client_id).maybeSingle();if(!client?.trainer_id||!(await getAccessibleTrainerIds()).includes(client.trainer_id))return {error:"Acesso restrito."};}
 if(Number(form.get("original_value"))!==record.value||String(form.get("original_date")??"")!==(record.performed_on??""))return {error:"Este resultado foi alterado entretanto. Atualiza a página antes de apagar."};
 let removal=db.from("leap_records").delete().eq("id",id).eq("status","validated").eq("value",record.value).eq("period",record.period);
 removal=record.performed_on?removal.eq("performed_on",record.performed_on):removal.is("performed_on",null);
 const {data,error}=await removal.select("id");
 if(error||!data?.length)return {error:"Não foi possível apagar. Atualiza a página e tenta novamente."};
 await logAudit("record_deleted",{targetTable:"leap_records",targetId:id,payload:{before:record}});
 revalidatePath("/app/perfil");revalidatePath("/app/recordes");revalidatePath("/app/historico");revalidatePath("/app/leaderboard/atleta/[id]","page");revalidatePath("/admin/recordes");revalidatePath(`/admin/clientes/${record.client_id}`);
 return {ok:true};
}

export async function editRecord(form:FormData){
 const staff=await requireStaff();const db=createAdminClient() as any;
 const id=String(form.get("id")??"");const day=String(form.get("performed_on")??"");const value=Number(form.get("value"));
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon"}).format(new Date());
 if(!validRecordDate(day,today,false)||!Number.isInteger(value)||value<1)return {error:"Indica um resultado e uma data válidos, até hoje."};
 const {data:record,error:readError}=await db.from("leap_records").select("id,client_id,category,value,performed_on,period,status").eq("id",id).eq("status","validated").maybeSingle();
 if(readError||!record)return {error:"Recorde indisponível."};
 if(staff.role!=="owner"){const {data:client}=await db.from("profiles").select("trainer_id").eq("id",record.client_id).maybeSingle();if(!client?.trainer_id||!(await getAccessibleTrainerIds()).includes(client.trainer_id))return {error:"Acesso restrito."};}
 const {data:definition}=await db.from("leap_record_categories").select("max_value,monthly").eq("id",record.category).maybeSingle();
 if(!definition||value>definition.max_value)return {error:"O resultado excede o limite desta prova."};
 if(Number(form.get("original_value"))!==record.value||String(form.get("original_date")??"")!==(record.performed_on??""))return {error:"Este resultado foi alterado entretanto. Atualiza a página antes de editar."};
 const period=definition.monthly?day.slice(0,7)+"-01":day;
 let update=db.from("leap_records").update({value,performed_on:day,period}).eq("id",id).eq("status","validated").eq("value",record.value).eq("period",record.period);
 update=record.performed_on?update.eq("performed_on",record.performed_on):update.is("performed_on",null);
 const {data,error}=await update.select("id");
 if(error||!data?.length)return {error:"Não foi possível guardar. Atualiza a página e tenta novamente."};
 await logAudit("record_edited",{targetTable:"leap_records",targetId:id,payload:{client_id:record.client_id,before:{value:record.value,performed_on:record.performed_on,period:record.period},after:{value,performed_on:day,period}}});
 revalidatePath("/app/perfil");revalidatePath("/app/recordes");revalidatePath("/app/historico");revalidatePath("/app/leaderboard/atleta/[id]","page");revalidatePath("/admin/recordes");revalidatePath(`/admin/clientes/${record.client_id}`);
 return {ok:true};
}
async function allowed(id:string){const staff=await requireStaff();const db=createAdminClient() as any;const {data:r}=await db.from("leap_records").select("id,client_id,status").eq("id",id).eq("status","pending").maybeSingle();if(!r)return null;if(staff.role!=="owner"){const {data:p}=await db.from("profiles").select("trainer_id").eq("id",r.client_id).maybeSingle();if(!p?.trainer_id||!(await getAccessibleTrainerIds()).includes(p.trainer_id))return null;}return {staff,db,r};}
export async function recordProof(id:string){const c=await allowed(id);if(!c)return {error:"Comprovativo indisponível."};const {data,error}=await c.db.from("leap_record_proofs").select("jpeg").eq("record_id",id).maybeSingle();return error||!data?{error:"Comprovativo indisponível."}:{photo:`data:image/jpeg;base64,${data.jpeg}`};}
export async function decideRecord(id:string,status:"validated"|"rejected"){if(!["validated","rejected"].includes(status))return {error:"Decisão inválida."};const c=await allowed(id);if(!c)return {error:"Registo indisponível."};const {data,error}=await c.db.from("leap_records").update({status,decided_by:c.staff.id,decided_at:new Date().toISOString()}).eq("id",id).eq("status","pending").select("id");if(error||!data?.length)return {error:"Não foi possível guardar a decisão."};revalidatePath("/app/perfil");revalidatePath("/app/recordes");revalidatePath("/app/leaderboard/atleta/[id]","page");revalidatePath("/admin/dashboard");revalidatePath("/admin/recordes");revalidatePath("/admin/leaderboard");return {ok:true};}

export async function saveRecordCategory(form:FormData){
 await requireOwner();
 const id=String(form.get("id")??"");const title=String(form.get("title")??"").trim();const description=String(form.get("description")??"").trim();
 if(!(/^[a-z0-9-]{1,60}$/i.test(id))||title.length<2||title.length>80||description.length<5||description.length>1500)return {error:"Preenche o nome e as regras da prova."};
 const divisionMode=form.get("division_mode")==="gendered"?"gendered":"general";
 const db=createAdminClient() as any;
 const {data:existing,error:lookupError}=await db.from("leap_record_categories").select("id").eq("id",id).maybeSingle();
 if(lookupError)return {error:"A gestão de provas ainda não está disponível. Tenta mais tarde."};
 if(existing){const {error}=await db.from("leap_record_categories").update({title,description,division_mode:divisionMode,active:form.get("active")==="on"}).eq("id",id);if(error)return {error:"Não foi possível guardar a prova."};}
 else{
 const unit=String(form.get("unit")),direction=String(form.get("direction"));
 if(!["seconds","repetitions","metres","steps","activities","kilograms"].includes(unit)||!["higher","lower"].includes(direction))return {error:"Escolhe a unidade e o critério de vitória."};
 const {error}=await db.from("leap_record_categories").upsert({id,title,description,division_mode:divisionMode,unit,direction,monthly:form.get("monthly")==="on",active:true,max_value:unit==="seconds"?86400:3000000,sort_order:10},{onConflict:"id",ignoreDuplicates:true});
 if(error)return {error:"Não foi possível criar a prova."};
 }
 revalidatePath("/app/recordes","layout");revalidatePath("/app/leaderboard/atleta/[id]","page");revalidatePath("/admin/recordes");return {ok:true};
}

export async function confirmRecordDivision(id:string,division:string){if(!["male","female"].includes(division))return {error:"Escolhe uma categoria."};const staff=await requireStaff();const db=createAdminClient() as any;const {data:record}=await db.from("leap_records").select("client_id,division").eq("id",id).maybeSingle();if(!record||record.division)return {error:"O resultado já foi classificado ou não está disponível."};if(staff.role!=="owner"){const {data:p}=await db.from("profiles").select("trainer_id").eq("id",record.client_id).maybeSingle();if(!p?.trainer_id||!(await getAccessibleTrainerIds()).includes(p.trainer_id))return {error:"Acesso restrito."};}const {data,error}=await db.from("leap_records").update({division}).eq("id",id).is("division",null).select("id");if(error||!data?.length)return {error:"Não foi possível confirmar a categoria."};revalidatePath("/app/perfil");revalidatePath("/app/recordes");revalidatePath("/app/leaderboard/atleta/[id]","page");revalidatePath("/admin/recordes");revalidatePath("/admin/leaderboard");return {ok:true};}
export async function correctClientRecordDivision(clientId:string,division:string,originalDivision?:string|null){
 if(!["male","female"].includes(division))return {error:"Escolhe uma categoria."};
 const staff=await requireStaff();const db=createAdminClient() as any;
 const {data:client,error:readError}=await db.from("profiles").select("trainer_id,record_division").eq("id",clientId).eq("role","client").maybeSingle();
 if(readError||!client||staff.role!=="owner"&&!(await getAccessibleTrainerIds()).includes(client.trainer_id))return {error:"Acesso restrito."};
 if(originalDivision!==undefined&&originalDivision!==(client.record_division??null))return {error:"A categoria foi alterada entretanto. Atualiza a página."};
 let update=db.from("profiles").update({record_division:division}).eq("id",clientId);
 update=client.record_division?update.eq("record_division",client.record_division):update.is("record_division",null);
 const {data,error}=await update.select("id");
 if(error||!data?.length)return {error:"Não foi possível guardar. Atualiza a página e tenta novamente."};
 await logAudit("client_record_division_corrected",{targetTable:"profiles",targetId:clientId,payload:{before:client.record_division??null,after:division}});
 revalidatePath("/app/perfil");revalidatePath("/app/recordes");revalidatePath("/app/perfil/definicoes");revalidatePath("/admin/recordes");revalidatePath("/admin/clientes/"+clientId);return {ok:true};
}

export async function correctRecordDivision(form:FormData){
 const staff=await requireStaff();const db=createAdminClient() as any;
 const id=String(form.get("id")??"");const division=String(form.get("division")??"");
 if(!["male","female"].includes(division))return {error:"Escolhe uma categoria."};
 const {data:record,error:readError}=await db.from("leap_records").select("id,client_id,category,division,status").eq("id",id).in("status",["pending","validated"]).maybeSingle();
 if(readError||!record)return {error:"Resultado indisponível."};
 if(staff.role!=="owner"){const {data:client}=await db.from("profiles").select("trainer_id").eq("id",record.client_id).maybeSingle();if(!client?.trainer_id||!(await getAccessibleTrainerIds()).includes(client.trainer_id))return {error:"Acesso restrito."};}
 const {data:definition}=await db.from("leap_record_categories").select("division_mode").eq("id",record.category).maybeSingle();
 if(definition?.division_mode!=="gendered")return {error:"Esta prova tem classificação geral."};
 if(String(form.get("original_division")??"")!==(record.division??""))return {error:"A categoria foi alterada entretanto. Atualiza a página."};
 let update=db.from("leap_records").update({division}).eq("id",id).eq("status",record.status);
 update=record.division?update.eq("division",record.division):update.is("division",null);
 const {data,error}=await update.select("id");
 if(error||!data?.length)return {error:"Não foi possível guardar. Atualiza a página e tenta novamente."};
 await logAudit("record_division_corrected",{targetTable:"leap_records",targetId:id,payload:{client_id:record.client_id,before:record.division??null,after:division}});
 revalidatePath("/app/perfil");revalidatePath("/app/recordes");revalidatePath("/app/leaderboard/atleta/[id]","page");revalidatePath("/admin/recordes");revalidatePath("/admin/leaderboard");revalidatePath("/admin/clientes/"+record.client_id);return {ok:true};
}
