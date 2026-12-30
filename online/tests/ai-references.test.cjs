'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,timingSafeEqual}=require('node:crypto');
const {handle}=require('../ai-worker.mjs');
const {uploadCost,uploadReference,maxImageBytes}=require('../ai-upload.mjs');
if(!crypto.subtle.timingSafeEqual)Object.defineProperty(crypto.subtle,'timingSafeEqual',{value:timingSafeEqual});

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
const site='https://studio.invalid',root='https://provider.invalid/compat',store='https://store.invalid/';
const profile={kind:'generation',url:root,key:randomUUID()};
const env={AI_UPSTREAM:JSON.stringify(profile),AI_ACCESS_CODE:randomUUID()};
const request=(path,body,code=env.AI_ACCESS_CODE)=>{
  const binary=Buffer.isBuffer(body);
  const headers=binary?{'content-type':'image/png','content-length':String(body.length),'x-confirm-reference':'yes','x-reference-credits':'1'}:
    {'content-type':'application/json'};
  return new Request(site+'/api/ai/'+path,{method:'POST',headers:{...headers,origin:site,authorization:'Bearer '+code},
    body:binary?body:JSON.stringify(body)});
};
function service(){
  const calls=[];
  let count=0;
  const ok=data=>Response.json({code:0,data});
  const send=async(url,options)=>{
    const headers=new Headers(options.headers);
    calls.push({url,options});
    if(url.startsWith(store)){
      assert.equal(headers.has('Authorization'),false);
      if(options.method==='PUT'){
        assert.deepEqual(Buffer.from(await options.body.arrayBuffer()),png);
        assert.equal(headers.get('x-cos-forbid-overwrite'),'true');
        return new Response(null,{status:200});
      }
      return new Response(png,{headers:{'content-type':'image/png','content-length':String(png.length)}});
    }
    assert.equal(headers.get('Authorization'),'Bearer '+profile.key);
    assert.ok(!JSON.stringify(options).includes(env.AI_ACCESS_CODE));
    if(url===root+'/uploads/presign'){
      assert.deepEqual(JSON.parse(options.body),{size:png.length,filename:'reference.png',contentType:'image/png'});
      return ok({fileKey:'tmp/'+(++count),method:'PUT',uploadUrl:store+count+'?signature=presigned',
        expectedCostCredits:1,headers:{'Content-Type':'image/png','Content-Length':String(png.length),'x-cos-forbid-overwrite':'true'}});
    }
    if(url===root+'/uploads/complete'){
      const {fileKey}=JSON.parse(options.body);
      return ok({fileKey,url:store+fileKey+'?signature=complete',contentType:'image/png',size:png.length,costCredits:1});
    }
    if(url.endsWith('/config'))return ok({imageConfig:[{channel:'sample',models:[{model:'basic',inputImagesMax:2,
      qualities:[{quality:'1K',pricing:{type:'fixed_total',credits:4}}],aspectRatios:['1:1']}]}]});
    if(url.endsWith('/create/image'))return ok({taskId:'result',costCredits:4});
    if(url.endsWith('status?taskId=result'))return ok({status:3,outputs:[store+'output.png']});
    throw Error('Unexpected mock request');
  };
  return {calls,send};
}

test('each image is billed separately and the upload requires explicit authorization',async()=>{
  assert.equal(uploadCost(3*1024*1024),1);
  assert.equal(uploadCost(3*1024*1024+1),2);
  assert.equal(uploadCost(maxImageBytes),7);
  const {send,calls}=service();
  const bad=request('reference',png);
  bad.headers.delete('x-confirm-reference');
  assert.equal((await handle(bad,env,send)).status,400);
  assert.equal((await handle(request('reference',png,randomUUID()),env,send)).status,401);
  assert.equal((await handle(request('reference',Buffer.alloc(20)),env,send)).status,400);
  assert.equal(calls.length,0);
  const blob=new Blob([png],{type:'image/png'});
  await assert.rejects(uploadReference(profile,{blob,cost:1,confirm:true},null,async()=>{
    calls.push('presign');return Response.json({code:0,data:{expectedCostCredits:2}});
  }),/upload_price_changed/);
  assert.deepEqual(calls,['presign']);
});
test('ordered uploaded references reach the image model, foreign receipts and excessive counts do not',async()=>{
  const {send,calls}=service();
  const post=async(path,body)=>handle(request(path,body),env,send);
  const first=await (await post('reference',png)).json(),second=await (await post('reference',png)).json();
  assert.ok(first.proof&&second.proof);
  assert.deepEqual(calls.map(c=>c.options.method),['POST','PUT','POST','POST','PUT','POST']);
  const order={requestId:randomUUID(),confirm:true,type:'image',channel:'sample',model:'basic',
    prompt:'mock',cost:4,duration:0,quality:'1K',ratio:'1:1'};
  for(const references of [[{...first,url:store+'other'}],[first,second,first],[{...second,expires:0}]]){
    assert.equal((await post('create',{...order,references})).status,400);
  }
  assert.equal(calls.filter(c=>c.url.endsWith('/create/image')).length,0);
  const ticket=await (await post('create',{...order,references:[second,first]})).json();
  assert.deepEqual(JSON.parse(calls.at(-1).options.body).inputImages,[second.url,first.url]);
  const result=await (await post('status',ticket)).json();
  assert.equal((await post('preview',{...result,url:store+'other'})).status,403);
  const preview=await post('preview',result);
  assert.equal(preview.status,200);
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()),png);
});
