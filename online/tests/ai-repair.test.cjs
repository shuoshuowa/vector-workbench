'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {coverage,contextRect}=require('../ai-repair.mjs');
const {routerCatalog}=require('../ai-router.mjs');

test('an inward feather never reveals generated pixels outside the stroke',()=>{
  for(let i=0;i<256;i++){
    assert.equal(coverage(0,i,255),0);
    assert.equal(coverage(i,255,0),0);
    assert.ok(coverage(i,240,255)<=i);
    assert.ok(coverage(255,250,i)<=i);
    assert.equal(coverage(i,255,255),i);
  }
  assert.ok(coverage(255,150,255)<150);
});
test('all painted pixels remain inside the source crop, including corners',()=>{
  for(const [width,height] of [[1,1],[1200,320],[480,640],[2000,2000]]){
    for(const [x,y] of [[0,0],[width-1,height-1],[0,height-1],[width-1,0],[Math.floor(width/2),Math.floor(height/2)]]){
      const box={x,y,w:Math.max(1,Math.floor((width-x)/2)),h:Math.max(1,Math.floor((height-y)/2))};
      for(const ratios of [['16:9','4:3','1:1'],['3:4'],['21:9']]){
        const crop=contextRect(width,height,box,ratios);
        assert.ok(crop.x<=x&&crop.y<=y);
        assert.ok(crop.x+crop.w>=x+box.w&&crop.y+crop.h>=y+box.h);
        assert.ok(ratios.includes(crop.ratio));
      }
    }
  }
});
test('only models enabled for this authorization are listed with their supported capabilities',()=>{
  const mock={id:'example/allowed',name:'Example: Paint',supported_parameters:{
    input_references:{min:1,max:20},quality:{values:['low','high']},aspect_ratio:{values:['auto','1:1','4:3']}}};
  const allowed={data:[{id:mock.id}]};
  const options=routerCatalog(allowed,{data:[mock,{...mock,id:'example/other'}]});
  assert.equal(options.length,1);
  assert.deepEqual(options[0].ratios,['1:1','4:3']);
  assert.equal(options[0].limit,16);
  assert.equal(options[0].minImages,1);
  assert.deepEqual(options[0].qualities.map(q=>q.name),['low','high']);
  assert.throws(()=>routerCatalog({data:[]},{data:[mock]}),/router_empty/);
});
