'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'..','pixel-mask.js'),'utf8');

function fixture(){
  const images=[],resources=new Map();
  const make=(localName,attributes={})=>({
    localName,attributes,dataset:{},
    getAttribute(key){return this.attributes[key]??null;},
    hasAttribute(key){return key in this.attributes;},
    setAttribute(key,value){this.attributes[key]=value;},
    removeAttribute(key){delete this.attributes[key];},
    matches(){return localName==='mask'&&!!attributes['data-pixel-resource'];},
    get id(){return attributes.id;},
    append(node){node.parentElement=this;this.firstElementChild=node;this.childElementCount=1;},
    remove(){resources.delete(this.id);if(this.parentElement)this.parentElement.childElementCount=0;}
  });
  const page={
    prepend(defs){resources.set(defs.firstElementChild.id,defs.firstElementChild);},
    querySelectorAll(selector){return selector.startsWith('image')?images:resources.values();},
    getElementById(id){return resources.get(id);}
  };
  const masks=vm.runInNewContext(code+'\nPixelMask',{VectorModel:{make},crypto});
  const layer=make('image',{href:'data:image/png;base64,source'});
  images.push(layer);
  return {masks,layer,page,images,resources};
}

test('mask changes never rewrite the original pixels or a duplicate sharing the mask',()=>{
  const {masks,layer,page,images,resources}=fixture();
  const url='data:image/png;base64,mask';
  masks.change(page,layer,'set',url);
  const copy={...layer,attributes:{...layer.attributes},dataset:{...layer.dataset}};
  images.push(copy);
  masks.change(page,copy,'toggle');
  assert.equal(masks.source(page,copy).enabled,false);
  assert.equal(masks.source(page,layer).enabled,true);
  masks.change(page,layer,'set',url+'new');
  assert.equal(masks.source(page,copy).mask,url);
  assert.equal(masks.source(page,layer).mask,url+'new');
  masks.change(page,layer,'remove');
  assert.equal(masks.source(page,layer).url,'data:image/png;base64,source');
  assert.equal(resources.size,1);
  masks.change(page,copy,'remove');
  assert.equal(resources.size,0);
});

test('invalid input does not replace an existing mask',()=>{
  const {masks,layer,page}=fixture();
  const url='data:image/png;base64,original';
  masks.change(page,layer,'set',url);
  assert.throws(()=>masks.change(page,layer,'set',''),/无效/);
  assert.equal(masks.source(page,layer).mask,url);
});
