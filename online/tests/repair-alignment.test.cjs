'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {registerPatch,mappedRect,covers,identity}=require('../repair-alignment.mjs');
const {compatibilityRequest}=require('../ai-compatible.mjs');

function scene(shiftX,shiftY,zoom=1){
  const w=205,h=173,rect={x:41,y:17,w,h},bounds={x:116,y:73,w:60,h:60};
  const source=new Uint8ClampedArray(w*h*4),generated=source.slice(),mask=source.slice();
  const value=(x,y)=>110+47*Math.cos(x*.18+y*.093)+34*Math.sin(y*.45-x*.02)+
    28*Math.cos(.002*x*y)+23*Math.sin(x*.07-.011*y*y);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4;
    const mx=(x-(w-1)/2-shiftX)/zoom+(w-1)/2;
    const my=(y-(h-1)/2-shiftY)/zoom+(h-1)/2;
    const brush=x>=75&&x<135&&y>=56&&y<116;
    if(brush)mask[i+3]=255;
    source.fill(value(x,y),i,i+3);
    generated.fill(brush?10:4+value(mx,my),i,i+3);
    source[i+3]=generated[i+3]=255;
  }
  return {source,generated,mask,w,h,rect,bounds};
}
function estimate(s){
  return registerPatch(s.source,s.generated,s.mask,s.w,s.h,s.rect,s.bounds);
}
test('a replacement inside the brush does not move an already aligned patch',()=>{
  assert.deepEqual(estimate(scene(0,0)),{...identity(),matched:false});
});
test('translation is corrected in the opposite direction, including subpixel motion',()=>{
  for(const [x,y] of [[1,0],[-.5,.5],[5,-3],[-6,3]]){
    const t=estimate(scene(x,y));
    assert.ok(t.matched,JSON.stringify({x,y,t}));
    assert.ok(Math.hypot(t.x+x,t.y+y)<.25,JSON.stringify({x,y,t}));
    assert.ok(Math.abs(t.scale-1)<.004);
  }
});
test('small scale changes and translations are registered together',()=>{
  const t=estimate(scene(3,-2,1.024));
  assert.ok(t.matched);
  assert.ok(Math.abs(1.024*t.scale-1)<.004);
  assert.ok(Math.hypot(t.x+3*t.scale,t.y-2*t.scale)<.3);
});
test('textureless or fully masked samples do not force a correction',()=>{
  for(const key of ['source','generated','mask']){
    const s=scene(4,4);
    s[key].fill(255);assert.equal(estimate(s).matched,false);
  }
});
test('preview and output share the crop centre and cannot leave a gap over the brush',()=>{
  const {rect,bounds}=scene(0,0);
  assert.deepEqual(mappedRect(rect,identity()),rect);
  const t={x:1.25,y:-.5,scale:1.02},out=mappedRect(rect,t);
  assert.equal(out.x+out.w/2,rect.x+rect.w/2+t.x);
  assert.equal(out.y+out.h/2,rect.y+rect.h/2+t.y);
  assert.equal(covers(rect,bounds,t),true);
  assert.equal(covers(rect,bounds,{...t,x:90}),false);
});
test('native repair submits one source and a separate PNG mask, never an image pair',async()=>{
  const profile={kind:'generation',url:'https://service.invalid/v1'};
  const image=new Blob(['example'],{type:'image/png'});
  const request={type:'image',model:'demo',prompt:'mock',confirm:true,images:[image],editMask:image};
  let calls=0;
  const send=async(url,options)=>{
    calls++;
    assert.equal(url,profile.url+'/images/edits');
    assert.equal(options.body.get('mask').type,'image/png');
    assert.equal(options.body.getAll('image').length,1);
    assert.equal(options.body.has('image[]'),false);
    return Response.json({data:[{url:'https://asset.invalid/result.png'}]});
  };
  await compatibilityRequest(profile,'create',request,null,send);
  await assert.rejects(compatibilityRequest(profile,'create',{...request,images:[image,image]},null,send),/invalid_input/);
  assert.equal(calls,1);
});
