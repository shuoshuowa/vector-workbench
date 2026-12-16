'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

function fixture(){
  const pages=['封面','目录','封底'].map(name=>({name,querySelector:()=>null}));
  const context={
    Artboards:{list:items=>items},
    VectorModel:{xml:page=>page.name},SmartObjects:{pack:doc=>doc},
    VectorFormats:{output:(items,active,format)=>({items,active,format})},
    Blob,Response,CompressionStream
  };
  const source=fs.readFileSync(path.join(__dirname,'..','delivery.js'),'utf8');
  const delivery=vm.runInNewContext(source+'\nVectorDelivery',context);
  return (format,indices)=>delivery.output(pages,2,'说明书.pdf',{format,indices,range:'custom'});
}

test('a subset follows board order and maps the active board to the exported document',async()=>{
  const deliver=fixture();
  const {blob}=await deliver('psd',[2,0,2]);
  assert.equal(blob.format,'psd-all');
  assert.equal(blob.active,1);
  assert.deepEqual(Array.from(blob.items,item=>item.name),['封面','封底']);
  const project=await deliver('vqproj',[1,0]);
  const saved=await new Response(project.blob.stream().pipeThrough(new DecompressionStream('gzip'))).json();
  assert.equal(saved.active,0);
  assert.deepEqual(saved.pages,['封面','目录']);
});

test('empty and stale board choices fail instead of exporting other pages',async()=>{
  const deliver=fixture();
  for(const indices of [[],[0,3],[null],['1']])await assert.rejects(deliver('pdf',indices),/重新选择导出画板/);
});
