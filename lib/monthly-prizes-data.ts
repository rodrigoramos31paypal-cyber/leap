import "server-only";
import {createAdminClient} from "@/lib/supabase/server";
import {defaultPrizes,type MonthlyPrizes} from "./monthly-prizes";
export async function monthlyPrizes(month:string):Promise<MonthlyPrizes>{
 const {data,error}=await (createAdminClient() as any).from("leap_monthly_prizes").select("month_start,enabled,title1,extra1,title2,extra2,title3,extra3,updated_at").lte("month_start",month+"-01").order("month_start",{ascending:false}).limit(1).maybeSingle();
 if(error&&!["42P01","PGRST205"].includes(error.code))return {month,sourceMonth:null,enabled:false,prizes:defaultPrizes,updatedAt:null,unavailable:true};
 return data?{month,sourceMonth:data.month_start.slice(0,7),enabled:data.enabled,prizes:[1,2,3].map(place=>({place,title:data[`title${place}`],extra:data[`extra${place}`]})),updatedAt:data.updated_at}:{month,sourceMonth:null,enabled:true,prizes:defaultPrizes,updatedAt:null};
}
