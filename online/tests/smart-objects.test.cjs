'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'..','smart-objects.js'),'utf8');
const smart=vm.runInNewContext(code+'\nSmartObjects',{VectorModel:{drawables:page=>page},crypto,Blob,TextEncoder});

test('embedded sources are shared and only referenced data is packaged',async()=>{
  const original=new Uint8Array([56,66,80,83,0,2,0,255]);
  const reader=smart.importer([{id:'asset',name:'标题.psb',data:original},{id:'extra',name:'unused.psb',data:original}]);
  const place=id=>{
    const image={dataset:{}};
    reader.attach({placedLayer:{id,type:'raster',transform:[0,0,10,0,10,5,0,5]}},image);
    return image;
  };
  const first=place('asset'),second=place('asset');
  place('extra');
  assert.equal(first.dataset.smartId,second.dataset.smartId);
  const pages=[{querySelectorAll:()=>[first]},{querySelectorAll:()=>[second]}];
  const packed=smart.pack(new Blob(['doc']),pages,reader.sources);
  const {project,sources}=await smart.unpack(packed);
  assert.equal(await project.text(),'doc');
  assert.equal(sources.size,1);
  const entry=sources.get(first.dataset.smartId);
  assert.equal(entry.name,'标题.psb');
  assert.deepEqual(new Uint8Array(await entry.blob.arrayBuffer()),original);
  await assert.rejects(smart.unpack(packed.slice(0,-1)),/不完整/);
});

test('legacy projects pass through and multi-artboard placement offsets include both quads',async()=>{
  const project=new Blob(['old project']);
  assert.equal((await smart.unpack(project)).project,project);
  const quad=[1,2,11,3,10,7,0,6],layer={placedLayer:{transform:quad,nonAffineTransform:quad}};
  smart.offset(layer,80,-10);
  for(const points of Object.values(layer.placedLayer))assert.deepEqual([...points],[81,-8,91,-7,90,-3,80,-4]);
});

test('recovery requires a unique matching source and preserves the edited transform',()=>{
  const image=(id,href)=>({
    localName:'image',matches:()=>!!id,querySelector:()=>null,
    dataset:{kind:'image',name:'标题',smartId:id,smartPlacement:id?'source transform':undefined},
    getAttribute:key=>key==='href'?href:'100'
  });
  const target=image(null,'original'),pages=[];
  target.getAttribute=k=>k==='transform'?'translate(25 0)':k==='href'?'original':'100';
  const input=[[image('one','different')]];
  input.smartSources=new Map([['one',{}],['two',{}]]);
  assert.throws(()=>smart.reconnect(pages,target,input),/唯一匹配/);
  input[0].push(image('one','original'),image('two','original'));
  assert.throws(()=>smart.reconnect(pages,target,input),/唯一匹配/);
  input[0].pop();
  smart.reconnect(pages,target,input);
  assert.equal(target.dataset.smartId,'one');
  assert.equal(pages.smartSources.size,1);
  assert.equal(target.getAttribute('transform'),'translate(25 0)');
});
