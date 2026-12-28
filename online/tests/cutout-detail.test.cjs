const test=require('node:test');
const assert=require('node:assert/strict');
const {refineDetail}=require('../cutout-detail.mjs');

function fixture(w,h){
  const rgb=new Uint8ClampedArray(w*h*4).fill(255),alpha=new Uint8ClampedArray(w*h);
  function rect(x,y,width,height,color,a){
    for(let row=y;row<y+height;row++)for(let col=x;col<x+width;col++){
      const i=row*w+col;
      rgb.set(color,4*i);alpha[i]=a;
    }
  }
  return {rect,run:()=>{
    const mask=refineDetail(rgb,alpha,w,h);
    assert.equal(mask.length,w*h);
    return (x,y)=>mask[y*w+x];
  }};
}
test('a solid backdrop recovers thin attached parts and clears small holes',()=>{
  const {rect,run}=fixture(160,120);
  rect(20,20,95,80,[23,60,135],255);
  rect(115,60,30,2,[23,60,135],0);
  rect(52,30,5,5,[255,255,255],255);
  rect(49,53,44,25,[255,255,255],255);
  rect(12,12,1,1,[23,60,135],0);
  const at=run();
  assert.equal(at(132,60),255);
  assert.equal(at(54,32),0);
  assert.equal(at(60,60),255,'retain a white product label');
  assert.equal(at(12,12),0);
});
test('low contrast subjects are not punched through by a matching border',()=>{
  const {rect,run}=fixture(200,150);
  rect(20,20,150,110,[250,252,252],255);
  const at=run();
  assert.equal(at(25,70),255);
  assert.equal(at(120,50),255);
  assert.equal(at(0,0),0);
});
test('opposing edges allow a narrow channel without removing a broad pale surface',()=>{
  const {rect,run}=fixture(300,180);
  rect(0,0,300,180,[213,200,198],0);
  rect(0,0,300,10,[150,130,124],0);
  rect(100,40,140,80,[22,20,19],255);
  rect(100,75,28,6,[213,199,198],255);
  rect(100,95,50,25,[213,199,198],255);
  const at=run();
  assert.equal(at(115,78),0);
  assert.equal(at(115,70),255);
  assert.equal(at(110,110),255);
});
test('narrow and tiny images have bounded neighborhoods',()=>{
  for(const [w,h] of [[1,1],[1,80],[42,1],[2,3]]){
    const {rect,run}=fixture(w,h);
    rect(0,0,w,h,[32,65,170],128);
    assert.ok(Math.abs(run()(0,0)-128)<=2);
  }
});
