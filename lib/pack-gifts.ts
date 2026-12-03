import "server-only";
import {cache} from "react";
import {createAdminClient,createClient,getCurrentProfile} from "@/lib/supabase/server";
import {requireStaff} from "@/lib/authz";
import {getAccessibleTrainerIds} from "@/lib/trainer";
import {logError} from "@/lib/errors";
import {revalidatePath} from "next/cache";

export const claimMyPackGifts=cache(async()=>{
 const profile=await getCurrentProfile();
 if(!profile||profile.role!=="client"||profile.approval_status!=="approved"||profile.access_blocked)return;
 const db=await createClient();const {error}=await (db as any).rpc("claim_my_pack_gifts");
 if(error&&error.code!=="PGRST202")logError("claimMyPackGifts",error);
});

// Branch only for gift purchases. Standard purchase accounting stays unchanged.
export async function decideGiftPurchase(id:string,decision:"confirm"|"reject"|"cancel",reason?:string){
 const staff=await requireStaff();const db=createAdminClient() as any;
 const {data:purchase,error}=await db.from("purchases").select("id,trainer_id,gift_buyer_id").eq("id",id).maybeSingle();
 if(error?.code==="42703")return false; // staged code before grouped migration
 if(error)throw error;
 if(!purchase?.gift_buyer_id)return false;
 if(staff.role!=="owner"&&!(await getAccessibleTrainerIds()).includes(purchase.trainer_id))throw Error("Acesso restrito.");
 if(decision==="cancel"&&staff.role!=="owner")throw Error("Acesso restrito.");
 const {error:failed}=await db.rpc("leap_decide_pack_gift",{p_purchase:id,p_actor:staff.id,p_decision:decision,p_reason:reason??null});
 if(failed)throw failed;
 revalidatePath(`/admin/ofertas/${id}`);revalidatePath(`/app/oferecer/${id}`);revalidatePath("/app/oferecer");
 return true;
}

export async function ownPackGift(id:string){
 const profile=await getCurrentProfile();
 if(!profile||profile.role!=="client"||profile.approval_status!=="approved"||profile.access_blocked)return null;
 const db=createAdminClient() as any;
 const {data:gift}=await db.from("leap_pack_gifts").select("*").eq("purchase_id",id).eq("buyer_id",profile.id).maybeSingle();
 if(!gift)return null;
 const {data:purchase}=await db.from("purchases").select("id,status,amount_cents,pack_snapshot,sessions_total,payment_method,created_at").eq("id",id).eq("gift_buyer_id",profile.id).maybeSingle();
 return purchase?{...gift,purchase}:null;
}
