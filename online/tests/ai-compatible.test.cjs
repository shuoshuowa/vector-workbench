'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {personalProfile,inspectDirectory,studioCatalog}=require('../ai-discovery.mjs');
const {compatibilityRequest}=require('../ai-compatible.mjs');
const origin='https://gateway.invalid';
const profile=personalProfile({url:origin+'/v1',key:randomUUID(),kind:'generation'});
const listing={data:[{id:'example',supported_endpoint_types:['image-generation']},{id:'movie',supported_endpoint_types:['openai-video']},
  {id:'custom-id'},{id:'gpt-image-2'},{id:'sora-2'}]};
test('version URLs and full media paths reach the versioned model list with no paid probe',async()=>{
  for(const path of ['/v1','/v1/','/v1/models','/v1/images/generations','/v1/images/edits','/v1/videos','/v1/chat/completions']){
    const p=personalProfile({...profile,url:origin+'/relay'+path},true);
    const data=await inspectDirectory(p,null,async(url,options)=>{
      assert.equal(url,origin+'/relay/v1/models');
      assert.equal(options.method,'GET');
      assert.equal(options.body,undefined);
      assert.equal(options.headers.Authorization,'Bearer '+profile.key);
      return Response.json(listing);
    });
    assert.equal(data.base,origin+'/relay/v1');
    assert.equal(data.protocol,'v1');
    assert.equal(data.models[0].basis,'declared');
    assert.equal(data.models[1].type,'video');
    assert.equal(data.models[2].basis,'name');
    assert.equal(data.models[3].type,'video');
    assert.equal(data.models[4].type,'unknown');
    assert.equal(studioCatalog(data.models).length,4);
    assert.equal(studioCatalog(data.models,{model:'custom-id',type:'image'})[0].basis,'manual');
  }
});
test('unversioned URL probes are read-only and stop on authentication failure',async()=>{
  const p=personalProfile({...profile,url:origin+'/prefix'});
  const paths=[];
  const result=await inspectDirectory(p,null,async(url,opts)=>{
    paths.push(url);assert.equal(opts.method,'GET');
    return url.endsWith('/models')?Response.json(listing):new Response('',{status:404});
  });
  assert.deepEqual(paths,[origin+'/prefix/generation/config',origin+'/prefix/models']);
  assert.equal(result.base,origin+'/prefix');
  let calls=0;
  await assert.rejects(inspectDirectory(p,null,async()=>{calls++;return new Response('',{status:401});}),/model_denied/);
  assert.equal(calls,1);
});
test('image generation uses JSON and edits use the original PNGs in a single multipart request',async()=>{
  const body={model:'sample',type:'image',ratio:'1:1',quality:'默认',prompt:'scene',confirm:true};
  let calls=0;
  const send=async(url,options)=>{
    calls++;
    assert.equal(options.redirect,'error');
    assert.equal(options.method,'POST');
    assert.equal(options.headers.Authorization,'Bearer '+profile.key);
    if(url.endsWith('/generations')){
      assert.equal(url,origin+'/v1/images/generations');
      assert.deepEqual(JSON.parse(options.body),{model:'sample',prompt:'scene',size:'1024x1024',n:1});
      return Response.json({data:[{b64_json:'iVBORw0KGgo='}]});
    }
    assert.equal(url,origin+'/v1/images/edits');
    assert.equal(options.headers['Content-Type'],undefined);
    assert.equal(options.body.getAll('image[]').length,2);
    return Response.json({data:[{url:'https://asset.invalid/image.png'}]});
  };
  const first=await compatibilityRequest(profile,'create',body,null,send);
  assert.equal(first.blob.type,'image/png');
  const image=new Blob(['sample'],{type:'image/png'});
  assert.ok((await compatibilityRequest(profile,'create',{...body,images:[image,image]},null,send)).url);
  await assert.rejects(compatibilityRequest(profile,'create',{...body,confirm:false},null,send),/invalid_input/);
  assert.equal(calls,2);
});
test('failure does not retry a charge or fall back to a different provider',async()=>{
  let calls=0;
  await assert.rejects(compatibilityRequest(profile,'create',{type:'image',confirm:true,prompt:'x',model:'sample'},null,async()=>{
    calls++;return new Response('',{status:404});
  }),/gateway_http_404/);
  assert.equal(calls,1);
});
test('video jobs use matching status and download paths',async()=>{
  const send=async(url,options)=>{
    if(options.method==='POST'){
      assert.equal(url,origin+'/v1/videos');
      assert.equal(JSON.parse(options.body).seconds,'8');
      return Response.json({id:'clip-1'});
    }
    if(url.endsWith('/content'))return new Response('mock',{headers:{'content-type':'video/mp4'}});
    assert.equal(url,origin+'/v1/videos/clip-1');
    return Response.json({status:'completed'});
  };
  const ticket=await compatibilityRequest(profile,'create',{type:'video',duration:8,ratio:'16:9',model:'example',confirm:true,prompt:'scene'},null,send);
  const ready=await compatibilityRequest(profile,'status',ticket,null,send);
  assert.equal(ready.contentId,ticket.taskId);
  assert.equal((await compatibilityRequest(profile,'video-file',ticket,null,send)).blob.type,'video/mp4');
});
