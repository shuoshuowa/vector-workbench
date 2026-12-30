'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,timingSafeEqual}=require('node:crypto');
const {handle}=require('../ai-worker.mjs');
const {connection}=require('../ai-protocol.mjs');
// Match the Workers timingSafeEqual extension in the local Node test process.
if(!crypto.subtle.timingSafeEqual)Object.defineProperty(crypto.subtle,'timingSafeEqual',{value:timingSafeEqual});
const site='https://editor.invalid';
async function guestGrant(code,issuedAt,mode='generation'){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code));
  return {digest:Buffer.from(hash).toString('hex'),issuedAt,expiresAt:issuedAt+48*3600000,mode};
}
test('guest codes expire exactly at 48 hours across all routes, independently of the owner',async t=>{
  const {env,request,provider,calls,send}=setup(),code=randomUUID(),start=Date.now();
  t.mock.timers.enable({apis:['Date'],now:start});
  env.AI_UPSTREAM=JSON.stringify({...provider,kind:'generation'});
  const grant=await guestGrant(code,start);
  env.AI_GUEST_ACCESS=JSON.stringify(grant);
  const login=()=>handle(request('access',{},code),env,send);
  assert.deepEqual(await (await login()).json(),{ready:true,kind:'generation',expiresAt:grant.expiresAt});
  assert.equal((await handle(request('access',{},randomUUID()),env,send)).status,401);
  t.mock.timers.tick(48*3600000-1);
  assert.equal((await login()).status,200);
  t.mock.timers.tick(1);
  for(const route of ['access','chat','models','create','test','preview','status','reference']){
    const req=request(route,{},code);
    if(route==='reference')req.headers.set('content-type','image/png');
    const res=await handle(req,env,send);
    assert.equal(res.status,401);
    assert.deepEqual(await res.json(),{error:'guest_expired'});
  }
  assert.equal((await handle(request('access'),env,send)).status,200);
  assert.equal(calls.length,0);
});
test('absent, invalid and overlong guest windows are denied; demo access cannot submit real tasks',async()=>{
  const {env,request,provider,calls,send}=setup(),code=randomUUID();
  env.AI_UPSTREAM=JSON.stringify({...provider,kind:'generation'});
  const grant=await guestGrant(code,Date.now(),'test');
  const login=()=>handle(request('access',{},code),env,send);
  for(const value of ['{}',undefined,'invalid',JSON.stringify({...grant,expiresAt:grant.expiresAt+1}),
    JSON.stringify({...grant,mode:'other'})]){
    env.AI_GUEST_ACCESS=value;
    assert.equal((await login()).status,401);
  }
  env.AI_GUEST_ACCESS=JSON.stringify(grant);
  assert.equal((await (await login()).json()).kind,'generation-test');
  for(const path of ['create','models','chat','status','preview']){
    assert.equal((await handle(request(path,{},code),env,send)).status,403);
  }
  delete env.AI_GUEST_ACCESS;
  assert.equal((await login()).status,401);
  assert.equal((await handle(request('access'),env,send)).status,200);
  assert.equal(calls.length,0);
});
function setup(){
  const access=randomUUID(),key=randomUUID();
  const provider={url:'https://service.invalid/chat',model:'sample',key};
  const env={AI_ACCESS_CODE:access,AI_UPSTREAM:JSON.stringify(provider)};
  const calls=[];
  function request(route,body={},code=access,origin=site){
    return new Request(site+'/api/ai/'+route,{
      method:'POST',headers:{origin,'content-type':'application/json',authorization:'Bearer '+code},
      body:JSON.stringify(body)
    });
  }
  async function send(url,options){
    calls.push({url,options});
    return Response.json({key,choices:[{message:{content:'ok'}}]});
  }
  return {access,key,provider,env,calls,request,send};
}
test('missing, invalid, stale and cross-site codes never reach the provider',async()=>{
  const {env,request,calls,send,access}=setup();
  for(const path of ['chat','access']){
    for(const code of ['',randomUUID()]){
      assert.equal((await handle(request(path,{text:'x'},code),env,send)).status,401);
    }
    assert.equal((await handle(request(path,{},access,'https://outside.invalid'),env,send)).status,403);
    assert.equal((await handle(request(path),{},send)).status,401);
  }
  env.AI_ACCESS_CODE=randomUUID();
  assert.equal((await handle(request('chat',{text:'x'}),env,send)).status,401);
  assert.equal(calls.length,0);
});
test('valid access without a configured provider reports setup pending and never forwards',async()=>{
  const {env,request,calls,send}=setup();
  delete env.AI_UPSTREAM;
  const response=await handle(request('access'),env,send);
  assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{error:'not_configured'});
  assert.equal(calls.length,0);
});
test('only server settings define the upstream and only the resulting text is returned',async()=>{
  const {env,request,calls,send,key,access,provider}=setup();
  const ready=await handle(request('access'),env,send);
  assert.deepEqual(await ready.json(),{ready:true,kind:'chat'});
  assert.equal(calls.length,0);
  for(const body of [{text:'x',url:site},{text:'x',model:'other'},{text:'a'.repeat(5000)},{text:'b'.repeat(30000)},{messages:[]}]){
    assert.equal((await handle(request('chat',body),env,send)).status,400);
  }
  const response=await handle(request('chat',{text:'example'}),env,send);
  assert.deepEqual(await response.json(),{text:'ok'});
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.equal(calls.length,1);
  const {url,options}=calls[0];
  assert.equal(url,provider.url);
  assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer '+key);
  assert.ok(!JSON.stringify(options).includes(access));
  assert.deepEqual(JSON.parse(options.body),{model:'sample',messages:[{role:'user',content:'example'}],stream:false});
});
test('provider errors, echoed secrets and unbounded payloads do not reach clients',async()=>{
  const {env,request,key,access}=setup();
  for(const message of [key,access,'a'.repeat(300000),null]){
    const response=await handle(request('chat',{text:'x'}),env,async()=>message?
      Response.json({choices:[{message:{content:message}}]}):new Response(key,{status:401}));
    assert.equal(response.status,502);
    assert.deepEqual(await response.json(),{error:'upstream_failed'});
  }
});
test('browser allows loopback and TLS, service rejects insecure or credential-bearing URLs',()=>{
  const {provider}=setup();
  const local={...provider,url:'http://127.0.0.1:9999/mock',key:''};
  assert.ok(connection(local));
  assert.equal(connection({...local,key:provider.key},true),null);
  for(const url of ['data:text/plain,abc','http://outside.invalid','https://name@outside.invalid','https://example.invalid/chat?abc=1']){
    assert.equal(connection({...provider,url}),null);
  }
});
test('test mode authorizes every call, permits only fixed sample jobs and hides upstream data',async()=>{
  const {provider,env,request,access}=setup();
  env.AI_UPSTREAM=JSON.stringify({kind:'generation-test',url:provider.url,key:provider.key});
  const calls=[];
  async function send(url,options){
    calls.push(url);
    assert.equal(options.headers.Authorization,'Bearer '+provider.key);
    assert.ok(!JSON.stringify(options).includes(access));
    if(options.method==='POST'){
      const data=JSON.parse(options.body);
      assert.equal(data.channel,'test');
      assert.equal(data.model,'test-'+url.split('/').pop());
      return Response.json({code:0,data:{taskId:data.model.replace('-','_')+'_sample',costCredits:0}});
    }
    assert.ok(url.includes('/generation/status?taskId=test_'));
    return Response.json({code:0,data:{status:3,outputs:[provider.key]}});
  }
  assert.equal((await handle(request('access'),env,send)).status,200);
  assert.equal((await handle(request('chat',{text:'x'}),env,send)).status,403);
  assert.equal((await handle(request('test',{type:'image'},randomUUID()),env,send)).status,401);
  for(const body of [{type:'image',channel:'paid'},{type:'other'},{type:'video',prompt:'x'},{taskId:'any'}])
    assert.equal((await handle(request('test',body),env,send)).status,400);
  assert.equal(calls.length,0);
  for(const type of ['image','video']){
    const response=await handle(request('test',{type}),env,send);
    assert.equal(response.status,200);
    const data=await response.text();
    assert.match(data,/0 积分/);
    assert.ok(!data.includes(provider.key));
  }
  assert.equal(calls.length,4);
});

test('generation rechecks the price, requires explicit confirmation and signs task queries',async()=>{
  const {env,provider,request}=setup();
  env.AI_UPSTREAM=JSON.stringify({...provider,kind:'generation'});
  const option=(quality,type,credits)=>({quality,pricing:{type,credits}});
  const model={model:'demo',label:'Demo',aspectRatios:['1:1'],qualities:[option('1K','fixed_total',3)]};
  const video={...model,model:'motion',qualities:[option('HD','per_second',2)],modes:['text2video'],duration:{min:3,max:6}};
  const catalog={
    imageConfig:[{channel:'01',title:'Studio',models:[model]}],
    videoConfig:[{channel:'02',title:'Motion',models:[video,{...video,modes:['image2video']}]}]
  };
  const calls=[];
  const send=async(url,options)=>{
    assert.ok(url.startsWith(provider.url+'/generation/'));
    calls.push({url,options});
    if(url.endsWith('/config'))return Response.json({code:0,data:catalog});
    if(url.includes('/create/'))return Response.json({code:0,data:{taskId:'issued',costCredits:3}});
    return Response.json({code:0,data:{status:3,outputs:['https://assets.invalid/media.png']}});
  };
  const post=(name,body)=>handle(request(name,body),env,send);
  const {models}=await (await post('models',{})).json();
  assert.equal(models.length,2);
  assert.deepEqual(models[1].times,[3,4,5,6]);
  const order={type:'image',channel:'01',model:'demo',quality:'1K',duration:0,ratio:'1:1',prompt:'example',cost:3,requestId:randomUUID()};
  assert.equal((await post('create',order)).status,400);
  order.confirm=true;
  assert.equal((await post('create',{...order,cost:2})).status,400);
  assert.equal((await post('create',{...order,ratio:'no'})).status,400);
  assert.equal(calls.filter(c=>c.options.method==='POST').length,0);
  const ticket=await (await post('create',{...order,inputImages:['ignored']})).json();
  assert.ok(ticket.proof);
  const last=calls.at(-1);
  assert.equal(last.options.headers['Idempotency-Key'],order.requestId);
  assert.deepEqual(JSON.parse(last.options.body),{channel:'01',model:'demo',quality:'1K',n:1,prompt:'example',aspectRatio:'1:1'});
  const n=calls.length;
  assert.equal((await post('status',{...ticket,taskId:'other'})).status,400);
  assert.equal((await post('status',{taskId:ticket.taskId})).status,400);
  assert.equal(calls.length,n);
  assert.equal((await (await post('status',ticket)).json()).status,3);
  const guest=randomUUID();
  env.AI_GUEST_ACCESS=JSON.stringify(await guestGrant(guest,Date.now()));
  const visit=(action,body)=>handle(request(action,body,guest),env,send);
  assert.equal((await visit('status',ticket)).status,400);
  const guestTicket=await (await visit('create',{...order,requestId:randomUUID()})).json();
  assert.equal((await post('status',guestTicket)).status,400);
  assert.equal((await visit('status',guestTicket)).status,200);
  const movement={...order,type:'video',model:'motion',channel:'02',quality:'HD',duration:5,cost:10,requestId:randomUUID()};
  assert.equal((await post('create',movement)).status,200);
  assert.equal(JSON.parse(calls.at(-1).options.body).mode,'text2video');
});
