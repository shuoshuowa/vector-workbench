'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {personalProfile,modelURL,discover}=require('../ai-discovery.mjs');

test('chat discovery accepts a host, version root, model list or full URL without a model',()=>{
  for(const path of ['','/','/v1','/v1/','/v1/models','/v1/chat/completions/']){
    const profile=personalProfile({url:'https://service.invalid'+path,kind:'chat'},true);
    assert.equal(modelURL(profile),'https://service.invalid/v1/models');
    assert.equal(profile.url.replace(/\/$/,''),'https://service.invalid/v1/chat/completions');
  }
  const local=personalProfile({url:'http://localhost:8080/relay/v1/chat/completions',kind:'chat'},true);
  assert.equal(modelURL(local),'http://localhost:8080/relay/v1/models');
  assert.equal(personalProfile({url:'https://service.invalid',kind:'chat'}),null);
  assert.equal(personalProfile({url:'https://service.invalid/?secret=1',kind:'chat'},true),null);
});

test('only a read-only same-provider request is made and duplicate IDs are removed',async()=>{
  const key=randomUUID();
  const profile=personalProfile({kind:'chat',url:'https://service.invalid/v1',key},true);
  const models=await discover(profile,undefined,async(target,options)=>{
    assert.equal(target,'https://service.invalid/v1/models');
    assert.equal(options.method,'GET');
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    assert.equal(options.body,undefined);
    assert.equal(options.headers.Authorization,'Bearer '+key);
    return Response.json({data:[{id:'one',input_modalities:['text','image'],context_length:128000},
      {id:'one'},{id:'two'},null,42]});
  });
  assert.deepEqual(models.map(m=>m.model),['one','two']);
  assert.match(models[0].details,/图片.*128,000/);
  assert.equal(models[1].details,'');
});

test('a catalog never displays server error bodies and never claims HTML is a connection',async()=>{
  const profile=personalProfile({kind:'chat',url:'https://service.invalid/v1',key:randomUUID()},true);
  for(const [status,expected] of [[401,/model_denied/],[403,/model_denied/],[404,/model_missing/],[429,/rate_limit/],[503,/model_http_503/],[200,/model_format/]]){
    await assert.rejects(discover(profile,null,async()=>new Response('<html>not a list</html>',{status})),expected);
  }
  await assert.rejects(discover(profile,null,async()=>Response.json({data:[{id:profile.key}]})),/model_format/);
  assert.deepEqual(await discover(profile,null,async()=>Response.json({models:[]})),[]);
});

test('media and sample connections read configuration without creating a job',async()=>{
  for(const kind of ['generation','generation-test']){
    const profile=personalProfile({kind,url:'https://service.invalid/openapi/generation/config'},true);
    const [model]=await discover(profile,null,async(target,options)=>{
      assert.equal(options.method,'GET');
      assert.equal(target,'https://service.invalid/openapi/generation/config');
      return Response.json({code:0,data:{imageConfig:[{channel:'studio',models:[{model:'large',aspectRatios:['3:2'],inputImagesMax:3,
        qualities:[{quality:'1K',pricing:{type:'fixed_total',credits:4}}]}]}]}});
    });
    assert.equal(model.limit,3);
    assert.equal(model.qualities[0].credits,4);
    assert.deepEqual(model.ratios,['3:2']);
  }
});
