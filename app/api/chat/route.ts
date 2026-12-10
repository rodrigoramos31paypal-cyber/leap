import {NextRequest,NextResponse} from 'next/server';
import {loadChatFeed} from '@/lib/chat-feed';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 const p=request.nextUrl.searchParams;
 const headers={'Cache-Control':'private, no-store, max-age=0','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
 try{const result=await loadChatFeed({clientId:p.get('cliente')??undefined,recipientId:p.get('equipa')??undefined,groupId:p.get('grupo')??undefined});return NextResponse.json(result.status===200?{messages:result.messages,reviewLinks:result.reviewLinks}:{error:result.error},{status:result.status,headers});}
 catch{return NextResponse.json({error:'Não foi possível atualizar a conversa.'},{status:503,headers});}
}
