const {test}=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('fs')
const {NextRequest}=require('next/server')
function load(path,stubs){
 const out={}
 new Function('exports','require',ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(out,k=>stubs[k]??require(k))
 return out
}
for(const role of ['client','owner',null,'blocked']){
 test('admin with renewed cookie: '+role,async()=>{
 const middleware=load('lib/supabase/middleware.ts',{'@supabase/ssr':{createServerClient:(url,key,{cookies})=>({
 auth:{async getClaims(){cookies.setAll([{name:'sb-test-auth-token',value:'new',options:{path:'/',secure:true}}]);return {data:{claims:{sub:'fixture'}}}}},
 from(){return this},select(){return this},eq(){return this},single(){return {data:role?{role,access_blocked:role==='blocked'}:null}}
 })}})
 const r=await middleware.updateSession(new NextRequest('https://leap.test/admin/dashboard',{headers:{cookie:'sb-test-auth-token=old'}}))
 assert.equal(r.cookies.get('sb-test-auth-token').value,'new')
 assert.equal(r.cookies.get('sb-test-auth-token').secure,true)
 assert.match(r.headers.get('cache-control'),/no-store/)
 assert.equal(r.status,role===null?503:role==='owner'?200:307)
 if(r.status===307)assert.equal(new URL(r.headers.get('location')).pathname,role==='client'?'/app/dashboard':'/auth/force-logout')
 })
}
test('logout only on requesting device; prevent cross-site request',async()=>{
 let sessions=['phone','computer'],filters=[]
 const server={auth:{getUser:()=>({data:{user:{id:'fixture'}}}),signOut:async opts=>{sessions=opts?.scope==='local'?['phone']:[]}},from(){return Object.create(this,{then:{value:fn=>fn()}})},delete(){return this},eq(...v){filters.push(v);return this}}
 const {POST}=load('app/auth/logout/route.ts',{'@/lib/supabase/server':{createClient:()=>server},'@/lib/mfa':{clearTrustedDevice:async()=>{}},'@/lib/utils':{publicBaseUrl:()=> 'https://leap.test'}})
 const req=site=>new NextRequest('https://leap.test/auth/logout',{method:'POST',headers:{'sec-fetch-site':site},body:JSON.stringify({endpoint:'https://test.invalid/computer'})})
 assert.equal((await POST(req('cross-site'))).status,403);assert.equal(sessions.length,2)
 assert.equal((await POST(req('same-origin'))).status,303);assert.deepEqual(sessions,['phone']);assert.deepEqual(filters,[['user_id','fixture'],['endpoint','https://test.invalid/computer']])
})
test('expired cached claims cannot prevent the next renewal',async()=>{
 let calls=0
 const {updateSession}=load('lib/supabase/middleware.ts',{'@supabase/ssr':{createServerClient:()=>({auth:{async getClaims(){calls++;return {data:{claims:{sub:'fixture',exp:Math.floor(Date.now()/1000)}}}}}})}})
 for(let i=0;i<2;i++)await updateSession(new NextRequest('https://leap.test/app/dashboard',{headers:{cookie:'sb-test-auth-token=old'}}))
 assert.equal(calls,2)
})
