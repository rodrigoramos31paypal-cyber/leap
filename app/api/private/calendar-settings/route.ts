import {NextRequest,NextResponse} from 'next/server';
import {createClient} from '@/lib/supabase/server';
import {getCurrentTrainerId} from '@/lib/trainer';
import {loadPrivateCalendar,decorateCalendarBlocks} from '@/lib/private-calendar';
import {privateOrganizationEnabled} from '@/lib/private-organization';
import {validDay,weekDays,shiftDay,lisbonInstant} from '@/lib/my-day-model';
import {recurringSkipped} from '@/lib/calendar-model';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 if(!privateOrganizationEnabled())return NextResponse.json({error:'Indisponível'},{status:404});
 const day=request.nextUrl.searchParams.get('d');if(!validDay(day))return NextResponse.json({error:'Dia inválido'},{status:400});
 try{
  // The existing private-calendar reader independently enforces owner + MFA + blocked account.
  const privateData=await loadPrivateCalendar();const trainerId=await getCurrentTrainerId();
  if(!trainerId)return NextResponse.json({error:'Treinador não encontrado'},{status:404});
  const db=await createClient(),days=weekDays(day),end=shiftDay(days[6],1);
  const [availability,rules,skips,blocks]=await Promise.all([
   db.from('trainer_availability').select('id,trainer_id,day_of_week,start_time,end_time,active').eq('trainer_id',trainerId).eq('active',true),
   (db as any).from('trainer_recurring_blocks').select('id,trainer_id,day_of_week,start_time,end_time,reason').eq('trainer_id',trainerId).eq('active',true),
   (db as any).from('trainer_recurring_block_skips').select('id,trainer_id,skip_date,recurring_id').eq('trainer_id',trainerId).gte('skip_date',days[0]).lt('skip_date',end),
   db.from('trainer_blocked_times').select('id,trainer_id,starts_at,ends_at,reason').eq('trainer_id',trainerId).lt('starts_at',lisbonInstant(end)).gt('ends_at',lisbonInstant(days[0])),
  ]);
  if([availability,rules,skips,blocks].some(r=>r.error))return NextResponse.json({error:'Não foi possível carregar os horários'},{status:500});
  const occurrences=days.flatMap(date=>(rules.data??[]).filter((r:any)=>Number(r.day_of_week)===new Date(date+'T12:00Z').getUTCDay()&&!recurringSkipped(skips.data??[],r,date)).map((r:any)=>({...r,id:'rb:'+r.id+':'+date,recurring_id:r.id,is_recurring:true,starts_at:lisbonInstant(date,r.start_time),ends_at:lisbonInstant(date,r.end_time)})));
  return NextResponse.json({trainerId,availability:availability.data??[],rules:decorateCalendarBlocks(rules.data??[],privateData),skips:skips.data??[],blocks:decorateCalendarBlocks([...occurrences,...(blocks.data??[])],privateData)}, {headers:{'Cache-Control':'private, no-store'}});
 }catch{return NextResponse.json({error:'Acesso restrito'},{status:403});}
}
