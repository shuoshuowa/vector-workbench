'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {elapsed,percent}=require('../ai-progress.mjs');
const {compatibleCatalog,outputOptions,compatibilityRequest}=require('../ai-compatible.mjs');
const {mediaRequest}=require('../ai-media.mjs');

test('an absent percentage stays indeterminate even when time passes',()=>{
  for(const v of [undefined,null,'',-1,'101%',false,'not available'])assert.equal(percent(v),null);
  assert.equal(percent('0%'),0);
  assert.equal(percent('68.7%'),68);
  assert.equal(percent(100),100);
  assert.equal(elapsed(59555),'00:59');
  assert.equal(elapsed(3601000),'60:01');
});
test('native and compatible status polling distinguish missing progress from zero',async()=>{
  const profile={url:'https://host.invalid',kind:'generation'};
  for(const [value,expected] of [[undefined,null],['43%',43],[0,0],[71,71]]){
    const body={taskId:'sample'};
    const a=await compatibilityRequest(profile,'status',body,null,async()=>Response.json({status:'running',progress:value}));
    const b=await mediaRequest(profile,'status',body,null,async()=>Response.json({code:0,data:{status:2,progress:value}}));
    assert.equal(a.progress,expected);
    assert.equal(b.progress,expected);
  }
});
test('quality options respect declared metadata and model family',()=>{
  const list=compatibleCatalog([{id:'gpt-image-2.6-sunburst'},{id:'gpt-image-2.5-flare'},{id:'gpt-image-2'},
    {id:'gpt-image-1.5'},{id:'grok-imagine-image-2.0'},{id:'gpt-image-2.6-flare',qualities:[{quality:'small'},{quality:'big'}]}]);
  const options=i=>list[i].qualities.map(q=>q.name);
  assert.deepEqual(options(0),['默认','low','medium','high','xhigh','max']);
  assert.deepEqual(options(1),options(0));
  assert.deepEqual(options(2),['默认','low','medium','high']);
  assert.deepEqual(outputOptions(list[3],'1:1'),[]);
  assert.deepEqual(options(4),['默认','low','medium']);
  assert.deepEqual(outputOptions(list[4],'1:1'),['默认','1k','2k']);
  assert.deepEqual(options(5),['small','big']);
  for(const ratio of list[0].ratios){
    const [a,b]=ratio.split(':').map(Number);
    for(const size of outputOptions(list[0],ratio)){
      const [w,h]=size.split('x').map(Number);
      assert.equal(w*b,h*a);
      assert.equal(w%16+h%16,0);
      assert.ok(w*h>=655360&&w*h<=8294400&&Math.max(w,h)<=3840);
    }
  }
});
test('the chosen dimensions and quality reach generation JSON and image edit FormData',async()=>{
  const profile={url:'https://gateway.invalid/v1',kind:'generation'};
  for(const images of [[],[new Blob(['mock'],{type:'image/png'})]]){
    const body={type:'image',model:'gpt-image-2.6-flare',prompt:'mock',quality:'xhigh',
      ratio:'16:9',resolution:'3840x2160',confirm:true,images};
    await compatibilityRequest(profile,'create',body,null,async(url,{body:payload})=>{
      const params=images.length?Object.fromEntries(payload):JSON.parse(payload);
      assert.equal(params.size,'3840x2160');assert.equal(params.quality,'xhigh');
      assert.ok(!('resolution' in params));
      return Response.json({data:[{url:'https://asset.invalid/sample.png'}]});
    });
  }
});
