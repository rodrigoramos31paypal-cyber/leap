import "server-only";
import {cache} from "react";
import {createAdminClient} from "@/lib/supabase/server";
import {defaultRecordDefinitions,type RecordDefinition} from "./record-categories";
export const recordDefinitions=cache(async():Promise<RecordDefinition[]>=>{
 const {data,error}=await (createAdminClient() as any).from("leap_record_categories").select("id,title,description,unit,direction,monthly,max_value,active,sort_order,division_mode").order("sort_order").order("title");
 // Allows this code to be staged before the grouped database migration.
 if(error?.code==="42P01"||error?.code==="PGRST205")return defaultRecordDefinitions;
 if(error)throw new Error("Não foi possível carregar as provas.");
 return data??[];
});
