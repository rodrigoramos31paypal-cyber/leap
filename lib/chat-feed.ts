import 'server-only';
import {chatContext,isChatId,type ChatMessage} from '@/lib/chat';
import {groupContext} from '@/lib/group-chat';
export async function loadChatFeed(target:{clientId?:string;recipientId?:string;groupId?:string}){
 const {clientId,recipientId,groupId}=target;
 if([clientId,recipientId,groupId].some(id=>id!==undefined&&!isChatId(id))||groupId&&(clientId||recipientId)||clientId&&recipientId)return {status:400 as const,error:'Conversa inválida.'};
 if(groupId){
  const context=await groupContext(groupId);if(!context)return {status:403 as const,error:'Esta conversa não está disponível.'};
  const {db,viewer}=context;const {data,error}=await db.from('leap_group_chat_messages').select('id,sender_id,body,created_at,booking_id,booking_starts_at,rescheduled_from,kind').eq('group_id',groupId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(50);
  if(error)return {status:503 as const,error:'Não foi possível atualizar a conversa.'};
  const rows=(data??[]) as ChatMessage[];const reads=rows.length?await db.from('leap_group_chat_reads').select('message_id').eq('reader_id',viewer.id).in('message_id',rows.map(m=>m.id)):{data:[],error:null};
  if(reads.error)return {status:503 as const,error:'Não foi possível atualizar a conversa.'};
  const read=new Set((reads.data??[]).map((r:{message_id:string})=>r.message_id));
  return {status:200 as const,reviewLinks:{} as Record<string,string>,messages:rows.reverse().map(m=>({...m,read_at:read.has(m.id)?m.created_at:null}))};
 }
 const context=await chatContext(clientId,recipientId);if(!context)return {status:403 as const,error:'Esta conversa não está disponível.'};
 const {data,error}=await (context.db as any).from('leap_chat_messages').select('id,sender_id,body,created_at,booking_id,booking_starts_at,rescheduled_from,read_at,kind').eq('client_id',context.clientId).eq('staff_id',context.staffId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(50);
 if(error)return {status:503 as const,error:'Não foi possível atualizar a conversa.'};
 const messages=((data??[]) as ChatMessage[]).reverse();const cancellations=messages.flatMap(m=>m.kind==='cancellation'&&m.booking_id?[m.booking_id]:[]);
 const pending=context.staff&&cancellations.length?await context.db.from('bookings').select('id,client_id').in('id',cancellations).eq('late_cancel_review','pending'):{data:[],error:null};
 if(pending.error)return {status:503 as const,error:'Não foi possível atualizar a conversa.'};
 return {status:200 as const,messages,reviewLinks:Object.fromEntries((pending.data??[]).map((b:{id:string;client_id:string})=>[b.id,'/admin/clientes/'+b.client_id+'?tab=sessoes&review='+b.id])) as Record<string,string>};
}
