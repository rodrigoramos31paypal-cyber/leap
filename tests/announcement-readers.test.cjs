const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
function load(path, imports){
  const api={};
  const source=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022
  }}).outputText;
  new Function('exports','require',source)(api,id=>{
    if (!(id in imports)) throw Error(id);
    return imports[id];
  });
  return api;
}

test('announcement names require active owner with a current session and MFA before any reads',async()=>{
  let viewer=null,session=null,aal='aal1',calls=0;
  const server={
    getCurrentProfile:async()=>viewer,getAuthUser:async()=>session,
    createAdminClient(){calls++;return {}}
  };
  const auth=load('lib/authz.ts',{
    '@/lib/supabase/server':server,'@/lib/mfa':{getAalInfo:async()=>({currentLevel:aal,hasMfa:true}),isDeviceTrusted:async()=>false}
  });
  const api=load('lib/announcement-readers.ts',{'server-only':{},'@/lib/authz':auth,'@/lib/supabase/server':server});
  for (const profile of [null,{role:'client'},{role:'trainer'},{role:'owner',access_blocked:true},{role:'owner',id:'a'}]){
    viewer=profile;
    await assert.rejects(api.announcementReaders('one'));
  }
  session={id:'a'};await assert.rejects(api.announcementReaders('one'));
  assert.equal(calls,0);
  aal='aal2';await api.announcementReaders('one');assert.equal(calls,1);
});

test('readers scoped to one post, name only, stable order, pagination, no fabricated empty result',async()=>{
  const all=Array.from({length:216},(_,i)=>({client_id:'id'+i,read_at:'2027-01-01T10:00:00Z',profile:{full_name:'Pessoa '+i}}));
  const calls=[];
  let fail=false;
  const db={from(table){
    const c={table,order:[]};calls.push(c);
    return { select(s){c.select=s;return this},eq(k,v){c.filter=[k,v];return this},
      order(k,opt){c.order.push([k,opt]);return this},
      range(i,j){return fail?{error:'offline'}:{data:all.slice(i,j+1)}} };
  }};
  const api=load('lib/announcement-readers.ts',{'server-only':{},'@/lib/authz':{requireOwner:async()=>{}},'@/lib/supabase/server':{createAdminClient:()=>db}});
  const rows=await api.announcementReaders('one');
  assert.equal(rows.length,216);assert.equal(calls.length,2);
  assert.deepEqual(rows[215],{id:'id215',at:all[215].read_at,name:'Pessoa 215'});
  for(const c of calls){
    assert.equal(c.table,'leap_announcement_reads');
    assert.deepEqual(c.filter,['announcement_id','one']);
    assert.equal(c.select,'client_id,read_at,profile:profiles!client_id(full_name)');
    assert.deepEqual(c.order,[['read_at',{ascending:false}],['client_id',undefined]]);
  }
  all.length=0;assert.deepEqual(await api.announcementReaders('empty'),[]);
  fail=true;assert.equal(await api.announcementReaders('offline'),null);
});
