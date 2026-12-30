'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {tabPreferences}=require('../ai-session.mjs');
const server='https://models.invalid/v1';

function fixture(initial){
  let value=initial;
  const store={
    getItem:()=>value??null,
    setItem:(name,next)=>{value=next;},
    removeItem:()=>{value=null;}
  };
  return {reload:()=>tabPreferences(()=>store),store};
}
test('immediately restoring a checked form does not activate an unfinished connection',()=>{
  const {reload}=fixture(),session=reload();
  session.remember({kind:'chat',url:'https://',key:randomUUID()});
  assert.equal(reload().enabled,true);
  assert.equal(reload().current.form.url,'https://');
  assert.equal(reload().current.active,null);
  const config={kind:'generation',url:server,model:'',key:randomUUID(),preferred:{type:'image',model:'test',channel:'v1'}};
  session.remember(config);
  assert.deepEqual(reload().current.form,config);
  assert.equal(reload().current.active,null);
  session.remember(config,true);
  assert.deepEqual(reload().current.active,config);
  session.clear();
  assert.equal(reload().enabled,false);
  assert.equal(reload().current.active,null);
});
test('active settings restore the entered URL and only persist personal fields',()=>{
  const {reload,store}=fixture(),key=randomUUID(),code=randomUUID();
  reload().remember({kind:'chat',url:server,model:'demo',key,access:code,images:['sample'],prompt:'example'},true);
  const saved=reload().current;
  assert.equal(saved.active.url,server+'/chat/completions');
  assert.deepEqual(saved.form,{kind:'chat',url:server,model:'demo',key});
  assert.ok(!store.getItem().includes(code));
  assert.equal(fixture().reload().current.active,null);
});
test('the previous saved format loads as active and survives failed replacement writes',()=>{
  const {reload,store}=fixture(JSON.stringify({kind:'chat',url:server+'/chat/completions',model:'demo',key:randomUUID()}));
  const before=reload().current.active;
  assert.ok(before);
  store.setItem=()=>{throw Error('storage full');};
  const current=reload();
  assert.throws(()=>current.remember({kind:'chat',url:server,model:'other'}),/storage full/);
  assert.deepEqual(current.current.active,before);
  assert.deepEqual(reload().current.active,before);
});
test('storage restrictions are reported at save time and never treated as a successful save',()=>{
  const session=tabPreferences(()=>{throw Error('unavailable');});
  assert.equal(session.enabled,false);
  assert.throws(()=>session.remember({kind:'chat'}),/unavailable/);
  assert.equal(session.enabled,false);
});
