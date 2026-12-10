import {NextResponse} from 'next/server';
import {countUnreadStaffMessages} from '@/app/app/mensagens/actions';
export const dynamic='force-dynamic';
export async function GET(){const headers={'Cache-Control':'private, no-store, max-age=0','Vary':'Cookie'};try{const count=await countUnreadStaffMessages();return NextResponse.json({unread:count},{status:count===null?503:200,headers});}catch{return NextResponse.json({error:'Acesso indisponível.'},{status:403,headers});}}
