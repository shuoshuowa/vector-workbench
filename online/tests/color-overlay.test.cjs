'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'..','appearance.js'),'utf8');
const effects=vm.runInNewContext(code+'\nVectorEffects',{VectorModel:{},getComputedStyle:()=>({stroke:'none'})});
const solid={enabled:true,present:true,blendMode:'normal',color:{r:149.000006,g:197.9961,b:71.0038},opacity:1};

test('PSD color overlay survives independently of the layer opacity and original pixels',()=>{
  const fx=effects.fromPsd({opacity:.5,effects:{solidFill:[solid]}},25.4/72);
  assert.equal(fx.overlay.color,'#95c647');
  assert.equal(fx.overlay.alpha,1);
  const original={dataset:{vq:'1',vqFx:JSON.stringify(fx)},matches:()=>false};
  const copy={style:{},removeAttribute(){},querySelector:()=>null};
  const layer=effects.psdStyle(original,{querySelector:()=>copy},72);
  assert.equal(layer.opacity,.5);
  assert.equal(layer.effects.solidFill[0].opacity,1);
  assert.deepEqual(Object.values(layer.effects.solidFill[0].color),[149,198,71]);
  assert.equal(copy.style.filter,'none');
});
test('hidden Photoshop effects stay off and zero opacity stays zero',()=>{
  assert.equal(effects.fromPsd({effects:{disabled:true,solidFill:[solid]}},1),null);
  assert.equal(effects.fromPsd({effects:{solidFill:[{...solid,enabled:false}]}},1),null);
  assert.equal(effects.fromPsd({effects:{solidFill:[{...solid,opacity:0}]}},1).overlay.alpha,0);
});
