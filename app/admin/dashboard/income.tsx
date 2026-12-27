import {createAdminClient,createClient} from "@/lib/supabase/server";
import {requireOwner} from "@/lib/authz";
import {lisbonToday,shiftDay} from "@/lib/my-day-model";
import {Revenue} from "@/components/leap-charts";

export async function Income({ids,start,end,owner,total,previous,month,mini,active}:{mini?:boolean;active:number;ids:string[];start:string;end:string;owner:boolean;total:number;previous:number|null;month:string}){
 const db=await createClient();
 if(owner) await requireOwner();
 const [sales,plans]=await Promise.all([
 (db as any).from("purchases").select("confirmed_at,amount_cents,gift_buyer_id",{count:"exact"}).in("trainer_id",ids).eq("status","confirmed").neq("payment_method","complimentary").gte("confirmed_at",start).lt("confirmed_at",end),
 owner?(createAdminClient() as any).from("nutrition_orders").select("confirmed_at,amount_cents,stripe_refunded_cents",{count:"exact"}).or("stripe_mode.is.null,stripe_mode.neq.test").gte("confirmed_at",start).lt("confirmed_at",end):null
 ]);
 const groups=[0,0,0,0];
 let packs=0,gifts=0,extra=0;
 const unavailable=mini?null:<p className="card p-3">Não foi possível reconciliar os valores. Consulta os pagamentos confirmados.</p>;
 if(sales.error||sales.count!==sales.data?.length||plans?.error||plans?.count!==plans?.data?.length)return unavailable;
 function add(at:string,cents:number){
 const day=Number(lisbonToday(new Date(at)).slice(8));groups[Math.min(3,Math.floor((day-1)/7))]+=cents;
 }
 for(const r of sales.data){const amount=Number(r.amount_cents);add(r.confirmed_at,amount);if(r.gift_buyer_id)gifts+=amount;else packs+=amount}
 for(const r of plans?.data??[]){const amount=Number(r.amount_cents)-Number(r.stripe_refunded_cents);add(r.confirmed_at,amount);extra+=amount}
 if(total!==packs+gifts+extra)return unavailable;
 if(mini){
   let sum=0;
   const points=[0,...groups.map(v=>sum+=v)].map((v,i)=>[i*35,29-26*v/Math.max(1,total)].join(",")).join(" ");
   return <svg viewBox="0 0 140 32" className="my-1 h-7 w-full text-gold-600 dark:text-gold-300" role="img" aria-label="Receita acumulada no mês"><polyline points={points} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/></svg>
 }
 return <Revenue activeClients={active} key={month} last={Number(shiftDay(lisbonToday(new Date(end)),-1).slice(8))} groups={groups} packs={packs} gifts={gifts} extra={owner?extra:null} previous={previous}/>
}
