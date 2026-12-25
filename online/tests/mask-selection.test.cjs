const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../mask-selection.js'),'utf8');
const {has,wand,marquee,combine,inverse}=vm.runInNewContext(source+'\nMaskSelection');
const indices=bits=>bits?Array.from({length:bits.length*8},(_,i)=>i).filter(i=>has(bits,i)):[];
const row=values=>Uint8ClampedArray.from(values.flatMap(v=>[v,v,v,255]));

test('wand samples the seed, not a chain of slightly different colors',()=>{
  const p=row([10,20,30,40,10]);
  assert.deepEqual(indices(wand(p,5,1,0,0,10,true)),[0,1]);
  assert.deepEqual(indices(wand(p,5,1,0,0,10,false)),[0,1,4]);
  assert.deepEqual(indices(wand(p,5,1,0,0,30,true)),[0,1,2,3,4]);
});

test('connected spans follow bends, excluding diagonals and row wrap',()=>{
  const p=row([
    1,0,0,1,1,
    1,1,1,0,0,
    1,0,1,1,1,
    1,1,1,0,1
  ]);
  const expected=[0,5,6,7,10,12,13,14,15,16,17,19];
  for(const i of expected)assert.deepEqual(indices(wand(p,5,4,i%5,Math.floor(i/5),0,true)),expected);
});

test('transparent source pixels remain separate even at maximum tolerance',()=>{
  const p=Uint8ClampedArray.of(0,0,0,0, 50,20,30,0, 0,0,0,255);
  assert.deepEqual(indices(wand(p,3,1,0,0,255,true)),[0,1]);
  assert.deepEqual(indices(wand(p,3,1,2,0,255,false)),[2]);
});

test('reverse, clipped, elliptical and empty marquees use pixel centers',()=>{
  const shape=(x,y,a,b,ellipse)=>indices(marquee(4,4,{x,y},{x:a,y:b},ellipse));
  assert.deepEqual(shape(2,3,-2,1),[4,5,8,9]);
  assert.deepEqual(shape(3,2,7,8),[11,15]);
  assert.deepEqual(shape(1,2,1,4),[]);
  assert.deepEqual(shape(4,4,0,0,true),[1,2,4,5,6,7,8,9,10,11,13,14]);
});

test('selection history is immutable, with no phantom pixels in the tail byte',()=>{
  const box=(a,b)=>marquee(5,2,{x:a,y:0},{x:b,y:2},false);
  const original=box(0,3);
  assert.deepEqual(indices(combine(original,box(2,4),'add')),[0,1,2,3,5,6,7,8]);
  assert.deepEqual(indices(combine(original,box(2,4),'subtract')),[0,1,5,6]);
  assert.deepEqual(indices(combine(original,box(2,4),'replace')),[2,3,7,8]);
  assert.deepEqual(indices(inverse(original,10)),[3,4,8,9]);
  assert.equal(inverse(box(0,5),10),null);
  assert.equal(combine(original,box(0,5),'subtract'),null);
  assert.equal(combine(null,box(0,5),'subtract'),null);
  assert.deepEqual(indices(original),[0,1,2,5,6,7]);
});
