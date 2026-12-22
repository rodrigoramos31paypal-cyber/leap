const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const React = require('react');
function load(path, mocks) {
  const {outputText} = ts.transpileModule(fs.readFileSync(path,'utf8'), {fileName:path,compilerOptions:{
    module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.ReactJSX,
  }});
  const result = {};
  new Function('exports','require',outputText)(result, name=>mocks[name]??require(name));
  return result;
}
const chat = load('lib/chat.ts',{'server-only':{},'@/lib/authz':{},'@/lib/trainer':{},'@/lib/supabase/server':{}});
const groupChat = load('lib/group-chat.ts',{'server-only':{},'@/lib/authz':{},'@/lib/chat':chat,'@/lib/supabase/server':{}});
const uuid = n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const groupId = uuid(100), viewerId=uuid(200);
function ChatPanel() {}
function Link() {}
function findNodes(tree, type) {
  if(!React.isValidElement(tree))return [];
  if(tree.type===type)return [tree.props];
  return React.Children.toArray(tree.props.children).flatMap(child=>findNodes(child,type));
}
function setup({allowed=true,staff=true,cancelled=false,overrides={},bookingError=false}={}) {
  const messages = Array.from({length:52},(_,i)=>({id:uuid(52-i),group_id:groupId,created_at:'2026-12-18T08:40:00Z'}));
  const booking={id:uuid(90),client_id:uuid(1),partner_client_id:uuid(2),partner2_client_id:null,
    cancelled_by:uuid(2),cancellation_reason:'Confidencial',late_cancel_review:'pending',...overrides};
  if(cancelled)Object.assign(messages[0],{sender_id:uuid(2),kind:'cancellation',booking_id:booking.id,body:'A sessão de grupo foi cancelada.'});
  const bookingQueries=[];
  const viewer={staff,id:staff?viewerId:uuid(1)};
  const readBatches=[];
  const db={from(table){
    const filters={};
    const query={
      select(){return query;},eq(key,value){filters[key]=value;return query;},
      order(k,{ascending}){assert.equal(ascending,false);assert.ok(['id','created_at'].includes(k));return query;},
      limit(n){assert.ok([50,51].includes(n));filters.limit=n;return query;},
      or(expression){
        const id=expression.match(/id\.lt\.([a-f0-9-]+)\)$/)[1];
        const stamp=messages[0].created_at;
        assert.equal(expression,'created_at.lt.'+stamp+',and(created_at.eq.'+stamp+',id.lt.'+id+')');
        filters.before=id;return query;
      },
      async maybeSingle(){
        assert.equal(filters.group_id,groupId);
        return {data:messages.find(m=>m.id===filters.id)??null};
      },
      async in(key,ids){
        if(table==='bookings'){
          assert.ok(staff);assert.equal(key,'id');assert.deepEqual(ids,[booking.id]);
          assert.equal(filters.trainer_id,uuid(80));assert.equal(filters.status,'cancelled');
          bookingQueries.push(ids);return bookingError?{error:'error'}:{data:[booking]};
        }
        assert.equal(table,'leap_group_chat_reads');assert.equal(filters.reader_id,viewer.id);
        assert.equal(key,'message_id');readBatches.push(ids);return {data:[]};
      },
      then(resolve){
        assert.equal(table,'leap_group_chat_messages');assert.equal(filters.group_id,groupId);
        resolve({data:messages.filter(m=>!filters.before||m.id<filters.before).slice(0,filters.limit)});
      },
    };
    return query;
  }};
  const groups={...groupChat,groupContext:async id=>allowed&&id===groupId?{db,group:{members:[uuid(1),uuid(2)],staff_id:viewerId,trainer_id:uuid(80)},viewer}:null,groupNames:async()=>({})};
  const {GroupChatThread}=load('components/group-chat-thread.tsx',{
    '@/components/booking-requests':{BookingRequests:()=>null},
    'next/link':{default:Link},'./chat-panel':{ChatPanel},'@/lib/chat':chat,
    '@/lib/group-chat':groups,
  });
  const feed=load('lib/chat-feed.ts',{'server-only':{},'@/lib/group-chat':groups,'@/lib/chat':chat});
  const route=load('app/api/chat/route.ts',{'@/lib/chat-feed':feed,'next/server':{NextResponse:Response}});
  const poll=()=>route.GET({nextUrl:new URL('https://leap.test/api/chat?grupo='+groupId)});
  return {GroupChatThread,readBatches,bookingQueries,poll};
}
for(const staff of [true,false])test((staff?'PT':'Partner')+' receives the same authorised cancellation fields on the page and API',async()=>{
  const {GroupChatThread,bookingQueries,poll}=setup({staff,cancelled:true});
  const base=staff?'/admin/mensagens':'/app/mensagens';
  const panel=findNodes(await GroupChatThread({base,id:groupId}),ChatPanel)[0];
  const response=await poll();
  assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/private, no-store/);
  const update=await response.json();
  for(const payload of [panel,update]){
    assert.deepEqual(payload.reviewLinks,staff?{[uuid(90)]:'/admin/clientes/'+uuid(1)+'?tab=sessoes&review='+uuid(90)}:{});
    assert.deepEqual(payload.privateReasons,staff?{[uuid(52)]:'Confidencial'}:{});
    assert.doesNotMatch(JSON.stringify(payload.messages),/Confidencial|review=|cancellation_reason/);
    if(!staff)assert.doesNotMatch(JSON.stringify(payload),/Confidencial|review=|cancellation_reason/);
  }
  assert.equal(bookingQueries.length,staff?2:0);
});
test('no disclosure after a participant or the cancelling account changes, or a failed booking lookup',async()=>{
  for(const overrides of [{partner_client_id:uuid(9)},{partner2_client_id:uuid(8)},{cancelled_by:uuid(1)}]){
    const result=await (await setup({cancelled:true,overrides}).poll()).json();
    assert.deepEqual(result.reviewLinks,{});assert.deepEqual(result.privateReasons,{});
  }
  const result=await setup({cancelled:true,bookingError:true}).poll();
  assert.equal(result.status,503);assert.doesNotMatch(await result.text(),/Confidencial/);
});
test('an adjudicated cancellation has no pending link and the default reason is omitted',async()=>{
  const {poll}=setup({cancelled:true,overrides:{late_cancel_review:'approved',cancellation_reason:'Cancelado pelo cliente'}});
  const result=await (await poll()).json();
  assert.deepEqual(result.reviewLinks,{});assert.deepEqual(result.privateReasons,{});
});
test('ordinary group messages do not request cancellation data',async()=>{
  const {poll,bookingQueries}=setup();
  assert.equal((await poll()).status,200);assert.equal(bookingQueries.length,0);
});

test('session history explicitly separates shared and private destinations for a Duo or Trio',async()=>{
  const entries=['individual','dupla','tripla','tripla'].map((session_type,i)=>({
    id:uuid(20+i),session_type,status:'cancelled',starts_at:'2026-12-19T10:00:00Z',
    partner_client_id:i?uuid(2):null,partner2_client_id:i===2?uuid(3):null,
  }));
  const query={select(fields){assert.match(fields,/partner2_client_id/);return query;},
    or(){return query;},order(){return query;},limit:async()=>({data:entries})};
  const {default:Historical}=load('app/app/historico/page.tsx',{
    '@/components/client-register':{},'@/lib/client-register-data':{},'@/lib/client-register':{},
    '@/lib/ranking-periods':{currentPeriodLisbon:()=>'',periodsDownTo:()=>[]},
    'next/navigation':{},'next/link':{default:Link},'./actions':{},
    '@/lib/supabase/server':{getSessionUser:async()=>({id:uuid(1)}),createClient:async()=>({from:()=>query})},
    '@/lib/utils':{formatDateTime:v=>v},'@/components/pending-submit-button':{},'@/lib/calendar-token':{},
  });
  const page=await Historical({searchParams:Promise.resolve({tab:'sessoes'})});
  const tab=React.Children.toArray(page.props.children).find(el=>el.type.name==='SessoesTab');
  const links=findNodes(await tab.type(tab.props),Link);
  for(const [i,b] of entries.entries()){
    const same=links.filter(link=>link.href.includes(b.id));
    const shared=i===1||i===2;
    assert.equal(same.length,shared?2:1);
    assert.equal(same[0].href,'/app/mensagens?treino='+b.id);
    assert.equal(same[0].children.at(-1),shared?'Abrir conversa de grupo':'Enviar mensagem ao PT');
    if(shared){
      assert.equal(same[1].href,'/app/mensagens?treino='+b.id+'&privado=1');
      assert.equal(same[1].children,'Mensagem privada ao PT');
    }
  }
});

test('the coach review link finds an older booking on page three and stays there after opening',async()=>{
  function LateCancelReview(){}
  function ScrollToSession(){}
  const b={id:uuid(90),starts_at:'2025-11-10T09:00:00Z',status:'cancelled',late_cancel_review:'pending'};
  const ranges=[];
  const db={
    rpc:()=>({data:null,maybeSingle:async()=>({data:null})}),
    from(table){
      let head=false;
      const q={
        select(fields,opts){head=opts?.head;return q;},
        or(expr){assert.match(expr,/partner2_client_id/);return q;},
        eq(field,id){assert.equal(id,table==='profiles'?uuid(1):b.id);return q;},
        single:async()=>({data:{id:uuid(1),full_name:'Cliente A',email:'a@example.test'}}),
        maybeSingle:async()=>({data:b}),
        lt(){return q;},gt(){return q;},order(){return q;},
        then(resolve){assert.equal(head,true);resolve({count:23});},
        range(first,last){ranges.push([first,last]);return {data:[b],count:24};},
      };
      return q;
    },
  };
  const mocks={
    'next/link':{default:Link},'next/navigation':{},'@/lib/utils':{formatDateTime:v=>v,BOOKING_STATUS:{}},
    '@/lib/supabase/server':{createClient:async()=>db,createAdminClient:()=>db,getCurrentProfile:async()=>({id:viewerId,role:'owner'})},
    '@/lib/credits':{getClientCredits:async()=>({total:1})},'./late-cancel-review':{LateCancelReview},
    './scroll-to-session':{ScrollToSession},'@/lib/notes':{getMyNotesMapForBookings:async()=>new Map(),getClientNotesMapForBookings:async()=>new Map()},
  };
  const page=load('app/admin/clientes/[id]/page.tsx',new Proxy(mocks,{get:(m,k)=>m[k]??(k.startsWith('.')||k.startsWith('@/')?{}:undefined)})).default;
  for(const key of ['review','session']){
    const tree=await page({params:{id:uuid(1)},searchParams:{tab:'sessoes',[key]:b.id}});
    const review=findNodes(tree,LateCancelReview)[0];
    assert.equal(review.autoOpen,key==='review');assert.equal(review.bookingId,b.id);
    assert.equal(findNodes(tree,ScrollToSession)[0].id,'sess-'+b.id);
  }
  assert.deepEqual(ranges,[[20,29],[20,29]]);
});
for(const base of ['/admin/mensagens','/app/mensagens'])test(base+' pages the same group by time and id and reads only displayed messages',async()=>{
  const {GroupChatThread,readBatches}=setup();
  const current=await GroupChatThread({base,id:groupId});
  const panel=findNodes(current,ChatPanel)[0];
  assert.equal(panel.latest,true);
  assert.equal(panel.messages.length,50);
  assert.equal(panel.messages[0].id,uuid(3));
  assert.ok(findNodes(current,Link).some(l=>l.href===base+'?grupo='+groupId+'&antes='+uuid(3)));
  const previous=await GroupChatThread({base,id:groupId,before:uuid(3)});
  const old=findNodes(previous,ChatPanel)[0];
  assert.equal(old.latest,false);
  assert.deepEqual(old.messages.map(m=>m.id),[uuid(1),uuid(2)]);
  assert.ok(findNodes(previous,Link).some(l=>l.href===base+'?grupo='+groupId));
  assert.deepEqual(readBatches.map(b=>b.length),[50,2]);
  assert.equal(new Set(readBatches.flat()).size,52);
  const external=await GroupChatThread({base,id:groupId,before:uuid(800)});
  assert.equal(findNodes(external,ChatPanel)[0].latest,true);
});
test('unrelated viewer cannot query the group, history or read receipts',async()=>{
  const {GroupChatThread,readBatches}=setup({allowed:false});
  assert.equal(findNodes(await GroupChatThread({base:'/admin/mensagens',id:groupId,before:uuid(3)}),ChatPanel).length,0);
  assert.equal(readBatches.length,0);
});
test('the admin badge uses the authenticated chat identity and tolerates a failed count',async()=>{
  const trainerId='a444e83b-e56a-4d5f-95d0-ea0976f01a89';
  let response={data:2,error:null};
  const {countUnreadStaffMessages}=load('app/app/mensagens/actions.ts',{
    '@/lib/reactivation':{},'@/lib/authz':{requireStaff:async()=>({id:trainerId})},
    '@/lib/supabase/server':{createAdminClient:()=>({rpc:async(name,params)=>{
      assert.equal(name,'leap_staff_chat_unread');
      assert.deepEqual(params,{p_staff:'c4a7bb71-540e-4d41-ad53-c49f7085602b'});
      return response;
    }})},'@/lib/chat':chat,'@/lib/rate-limit':{},'next/cache':{},'@/lib/prospect-email':{},'@/lib/email':{},
  });
  assert.equal(await countUnreadStaffMessages(),2);
  response={data:0,error:null};
  assert.equal(await countUnreadStaffMessages(),0);
  response={data:null,error:{message:'Offline'}};
  assert.equal(await countUnreadStaffMessages(),null);
});
