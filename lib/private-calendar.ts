import 'server-only';
import {requireOwner} from '@/lib/authz';
import {createClient} from '@/lib/supabase/server';
export type CalendarCategory={id:string;name:string;color:string};
export async function loadPrivateCalendar(){await requireOwner();const db=await createClient();const {data,error}=await (db as any).rpc('private_calendar_read');if(error)throw new Error('Não foi possível carregar os compromissos privados.');return data as {categories:CalendarCategory[];details:any[]};}
export function decorateCalendarBlocks(blocks:any[],data:{categories:CalendarCategory[];details:any[]}){const cats=new Map(data.categories.map(c=>[c.id,c]));const details=new Map(data.details.map(d=>[d.source_id,d]));return blocks.map(b=>({...b,private_owner:true,private_detail:details.get(b.recurring_id??b.id)??null,categories:data.categories,private_category:cats.get(details.get(b.recurring_id??b.id)?.category_id)}));}
