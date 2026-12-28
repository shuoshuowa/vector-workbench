const test=require('node:test');
const assert=require('node:assert/strict');
const {adjustEdges}=require('../mask-edges.mjs');
const {refineDetail}=require('../cutout-detail.mjs');

test('fractional circle coverage reduces a white halo without changing the image',()=>{
  const w=256,h=256,rgb=new Uint8ClampedArray(w*h*4),mask=new Uint8ClampedArray(w*h),ideal=mask.slice();
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,d=90-Math.hypot(x-128,y-128),a=Math.max(0,Math.min(1,d+.5));
    rgb.set([255-200*a,255-160*a,255-200*a,255],i*4);
    mask[i]=d>=-.5?255:0;ideal[i]=255*a;
  }
  function score(data){
    let coverageError=0,fringe=0,partial=0;
    for(let i=0;i<data.length;i++){
      coverageError+=Math.abs(data[i]-ideal[i]);
      fringe+=(rgb[i*4]-55)*data[i];
      if(data[i]>0&&data[i]<255)partial++;
    }
    return {coverageError,fringe,partial};
  }
  const original=rgb.slice(),copy=mask.slice(),before=score(mask);
  for(const output of [adjustEdges(rgb,mask,w,h),refineDetail(rgb,mask.slice(),w,h)]){
    const after=score(output);
    assert.ok(after.coverageError<before.coverageError*.4);
    assert.ok(after.fringe<before.fringe*.4);
    assert.ok(after.partial>350);
    assert.equal(output[128*w+128],255);
  }
  assert.deepEqual(rgb,original);
  assert.deepEqual(mask,copy);
});

test('a staircase with no color contrast is antialiased symmetrically',()=>{
  const w=120,h=70,rgb=new Uint8ClampedArray(w*h*4).fill(255),alpha=new Uint8ClampedArray(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)alpha[y*w+x]=y>12+.36*x?255:0;
  const settings={smooth:95,trim:0,clean:0};
  const adjusted=adjustEdges(rgb,alpha,w,h,settings);
  assert.ok(adjusted.some(a=>a>0&&a<255));
  const reversed=adjustEdges(rgb,alpha.slice().reverse(),w,h,settings).reverse();
  assert.deepEqual(reversed,adjusted);
  assert.deepEqual(adjustEdges(rgb,alpha,w,h,{smooth:0,trim:0,clean:0}),alpha);
});

test('cleaning does not erase isolated one-pixel wires or the image perimeter',()=>{
  const w=64,h=32,rgb=new Uint8ClampedArray(w*h*4).fill(255),alpha=new Uint8ClampedArray(w*h);
  for(let y=0;y<h;y++){
    alpha[y*w+10]=255;
    alpha.fill(255,y*w+32,(y+1)*w);
  }
  const adjusted=adjustEdges(rgb,alpha,w,h,{trim:1,smooth:100,clean:100});
  for(let y=0;y<h;y++){
    assert.equal(adjusted[y*w+10],255);
    assert.equal(adjusted[y*w+32],0);
    assert.equal(adjusted[y*w+33],255);
    assert.equal(adjusted[y*w+w-1],255);
  }
});

test('flat semitransparent areas and touching corners are not treated as a fringe',()=>{
  for(const v of [0,25,128,210,255]){
    const alpha=new Uint8ClampedArray(100).fill(v);
    assert.deepEqual(adjustEdges(new Uint8ClampedArray(400),alpha,10,10),alpha);
  }
});
