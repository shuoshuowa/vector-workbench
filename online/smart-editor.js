(() => {
  const bar=document.createElement('div');
  bar.className='smart-bar';
  bar.hidden=true;
  bar.innerHTML='<div><strong>智能对象</strong><span id="smartParent"></span></div><button id="smartCancel">取消返回</button><button class="primary" id="smartApply">应用并返回</button>';
  document.querySelector('.workbar').before(bar);
  const controls=document.createElement('section');
  controls.id='smartControls';
  controls.hidden=true;
  controls.innerHTML='<h3>智能对象</h3><p id="smartSource"></p><button class="primary wide" id="smartEdit">编辑内容</button><button class="outline wide" id="smartReplace">替换内容…</button><input type="file" id="smartFile" accept=".psd,.psb,.png,.jpg,.jpeg,.pdf,.ai,.svg,.eps,.vqproj" hidden>';
  $('maskBox').before(controls);
  const shortcut=document.createElement('button');
  shortcut.id='smartShortcut';shortcut.type='button';shortcut.hidden=true;
  $('selection').append(shortcut);
  for(const event of ['pointerdown','dblclick'])shortcut.addEventListener(event,e=>e.stopPropagation());
  shortcut.onclick=()=>open(chosen());
  const recover=document.createElement('button'),original=document.createElement('input');
  recover.type='button';recover.id='smartRecover';recover.className='outline wide';recover.hidden=true;
  recover.textContent='从原稿找回智能对象…';
  original.type='file';original.id='smartOriginal';original.accept='.psd,.psb';original.hidden=true;
  $('maskBox').append(recover,original);
  recover.onclick=()=>original.click();
  original.onchange=event=>{
    const file=event.target.files[0],o=chosen();event.target.value='';
    if(!file||!o||working||!allowLeave())return;
    run('正在从原稿匹配智能对象…',async()=>{
      const asset=await upload(file);
      await api('act',{action:{id:o.id,kind:'smartRecover',asset}});
      if(chosen()?.smart)await api('smartOpen',{action:{id:selected}});
    });
  };

  function inspect(o){
    recover.hidden=!!o.smart||o.type!=='image'||!/.(psd|psb|vqproj)$/i.test(doc().name);
    shortcut.hidden=!o.smart;
    controls.hidden=!o.smart;
    if(!o.smart)return;
    shortcut.textContent=o.smart.missing?'选择源文件…':'编辑智能对象';
    shortcut.title=o.smart.name;
    $('kind').textContent='智能对象';
    $('maskBox').hidden=true;
    $('colorBox').hidden=true;
    const count=VectorBrowser.smartCount(o.smart.id);
    const source=$('smartSource');
    source.textContent=(o.smart.missing?'缺少外链源文件 · ':'')+o.smart.name;
    if(count>1)source.textContent+=' · 共用 '+count+' 处';
    source.title=source.textContent;
    $('smartEdit').disabled=!!o.smart.missing;
    $('smartReplace').textContent=o.smart.missing?'选择本地源文件…':'替换内容…';
  }
  function open(o){
    if(!o?.smart||o.locked||o.hidden||working||!allowLeave())return;
    if(o.smart.missing){$('smartFile').click();return;}
    run('正在打开智能对象…',()=>api('smartOpen',{action:{id:o.id}}));
  }
  function leave(apply){
    const context=state.smartContext;
    if(!context||working)return;
    if(!apply&&(context.changed||layoutSteps.length||edits().length)&&!confirm('放弃这次智能对象的修改并返回上层？'))return;
    run(apply?'正在更新智能对象…':'正在返回上层…',async()=>{
      if(apply){
        const pending=edits();
        if(!pending.every(valid))return;
        for(const action of pending)await api('act',{action:{...action,id:selected}});
      }
      await api('smartReturn',{apply});
    });
  }
  function sync(){
    const context=state.smartContext;
    bar.hidden=!context;
    document.body.classList.toggle('editing-smart',!!context);
    if(!context)return;
    $('smartParent').textContent=context.parent+(context.instances>1?' · 同步更新 '+context.instances+' 处':'');
    $('smartParent').title=$('smartParent').textContent;
    $('modified').hidden=!context.changed&&!context.unsavedParent;
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.repeat&&!e.isComposing&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey&&
       chosen()?.smart&&tool==='select'&&!document.querySelector('dialog[open]')&&
       (e.target===document.body||e.target===$('surface')||e.target.closest('.object'))){
      e.preventDefault();e.stopImmediatePropagation();open(chosen());return;
    }
    if(!state.smartContext||e.isComposing||document.querySelector('dialog[open]'))return;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'&&!e.altKey){
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat&&!working){document.activeElement?.blur();leave(true);}
    }
  },true);
  $('smartEdit').onclick=()=>open(chosen());
  $('smartCancel').onclick=()=>leave(false);
  $('smartApply').onclick=()=>leave(true);
  $('smartReplace').onclick=()=>$('smartFile').click();
  $('smartFile').onchange=event=>{
    const file=event.target.files[0],o=chosen();event.target.value='';
    if(!file||!o?.smart||working||!allowLeave())return;
    const count=VectorBrowser.smartCount(o.smart.id);
    if(count>1&&!confirm('替换内容会同步更新 '+count+' 处引用，是否继续？'))return;
    run('正在替换智能对象内容…',async()=>{
      const asset=await upload(file);
      await api('act',{action:{id:o.id,kind:'smartReplace',asset}});
    });
  };
  function position(box){
    shortcut.hidden=!box||!chosen()?.smart||!!photoTarget||tool!=='select'||!!drag||!!pan;
    if(shortcut.hidden)return;
    const selection=$('selection').getBoundingClientRect(),view=$('viewport').getBoundingClientRect();
    const limit=view.right-shortcut.offsetWidth-8;
    shortcut.style.left=(Math.max(view.left+8,Math.min(selection.left,limit))-selection.left)+'px';
    shortcut.style.top=selection.top-view.top>=46?'-39px':'10px';
  }
  $('viewport').addEventListener('scroll',()=>position(chosen()?.hit),{passive:true});
  window.SmartEditor={inspect,open,sync,position,apply:()=>leave(true)};
  sync();
  if(chosen())inspect(chosen());
})();
