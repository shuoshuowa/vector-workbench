(() => {
  const formats=$('format'),dialog=document.createElement('dialog');dialog.id='deliveryDialog';
  dialog.innerHTML='<form><h2>导出</h2><div class="delivery-kinds"><label><input type="radio" name="deliveryKind" value="image">图片</label><label><input type="radio" name="deliveryKind" value="source" checked>可编辑源文件</label></div><div class="delivery-grid"><label>导出范围<select id="deliveryRange"><option value="all">全部画板</option><option value="current">当前画板</option><option value="custom">指定画板</option><option value="element">选中元素</option></select></label><label id="deliverySource">文件格式</label><label id="deliveryImage" hidden>图片格式<select id="rasterFormat"><option value="png">PNG · 支持透明</option><option value="jpg">JPG · 白色底图</option></select></label><label id="deliveryScale" hidden>输出倍率<select id="rasterScale"><option value="1">1× 原尺寸</option><option value="2">2×</option><option value="3">3×</option></select></label></div><fieldset id="deliveryBoards" hidden><legend>选择画板</legend><div class="board-check-tools"><button type="button" data-check="all">全选</button><button type="button" data-check="none">清空</button></div><div id="boardChecklist"></div></fieldset><p id="deliverySummary" role="status"></p><div class="end-actions"><button type="button" data-delivery-cancel>取消</button><button id="confirmDelivery" type="submit" class="primary">导出</button></div></form>';
  document.body.append(dialog);$('deliverySource').append(formats);
  formats.querySelector('[value="psd-all"]').remove();formats.querySelector('[value="psd"]').textContent='Photoshop PSD';formats.querySelector('[value="svg"]').textContent='SVG';formats.querySelector('[value="eps"]').textContent='EPS · 文字转曲';formats.querySelector('[value="ai-kit"]').textContent='Illustrator 画板包 (ZIP)';
  formats.prepend(new Option('矢量快改工程 (.vqproj)','vqproj'));formats.value='pdf';
  const imageMode=()=>dialog.querySelector('[name=deliveryKind]:checked').value==='image';
  const checks=$('boardChecklist');
  const selectedBoards=()=>Array.from(checks.querySelectorAll('input:checked'),box=>Number(box.value));
  function populateBoards(){
    const fragment=document.createDocumentFragment();
    for(const board of VectorBrowser.artboards()){
      const label=document.createElement('label'),box=document.createElement('input'),name=document.createElement('span');
      box.type='checkbox';box.value=board.index;box.checked=board.index===doc().page;
      name.textContent=(board.index+1)+' · '+board.name;name.title=name.textContent;
      label.append(box,name);fragment.append(label);
    }
    checks.replaceChildren(fragment);
  }
  function update(){
    const img=imageMode(),r=$('deliveryRange'),d=doc();if(!d)return;
    $('deliveryImage').hidden=$('deliveryScale').hidden=!img;$('deliverySource').hidden=img;
    const singleFormat=!img&&['svg','eps'].includes(formats.value);
    r.querySelector('[value=element]').disabled=!chosen();
    r.querySelector('[value=all]').disabled=d.pages>1&&singleFormat;
    r.querySelector('[value=custom]').disabled=d.pages<2||singleFormat;
    if(r.selectedOptions[0]?.disabled)r.value='current';
    const custom=r.value==='custom',indices=custom?selectedBoards():[];
    $('deliveryBoards').hidden=!custom;
    $('confirmDelivery').disabled=custom&&!indices.length;
    const count=custom?indices.length:r.value==='all'?d.pages:1;
    const board=VectorBrowser.artboards()[custom?indices[0]:d.page];
    let msg;
    if(!count)msg='请至少选择一块画板。';
    else if(img&&count>1)msg='将按画板顺序生成 '+count+' 张图片，打包为 ZIP。';
    else if(img&&r.value==='element')msg='按所选元素边界导出一张图片，包含描边与投影。';
    else if(img){
      const k=(+board.ppi||96)/25.4*Number($('rasterScale').value);
      msg=board.name+' · '+Math.max(1,Math.round(board.w*k))+' × '+Math.max(1,Math.round(board.h*k))+' px';
    }
    else if(formats.value==='vqproj')msg='保存可编辑工程 · '+(r.value==='element'?'选中元素':count+' 块画板');
    else if(formats.value==='ai-kit')msg='解压后在 Illustrator 中运行附带脚本，再另存为 AI。';
    else if(formats.value==='eps')msg='EPS 会把文字转为轮廓。';
    else msg=r.value==='element'?'仅导出选中的元素。':count>1?'将导出 '+count+' 块画板。':'仅导出「'+board.name+'」。';
    if(count&&r.value!=='element'&&(img||formats.value!=='vqproj')&&d.items.some(o=>o.hidden))
      msg+=' 隐藏对象仅保留在工作台工程中。';
    $('deliverySummary').textContent=msg;
  }
  dialog.querySelector('.board-check-tools').onclick=e=>{
    if(!e.target.dataset.check)return;
    for(const box of checks.querySelectorAll('input'))box.checked=e.target.dataset.check==='all';
    update();
  };
  function open(range){
    if(working||!doc()||dialog.open||!edits().every(valid))return;
    populateBoards();$('deliveryRange').value=range||(doc().pages>1?'all':'current');
    update();dialog.showModal();
  }
  $('export').lastChild.textContent='导出…';$('export').onclick=()=>open();
  const element=document.createElement('button');element.type='button';element.id='exportElement';element.className='wide';element.textContent='导出此元素…';$('props').querySelector('.bottom-actions').before(element);element.onclick=()=>{if(chosen())open('element');};
  dialog.addEventListener('change',update);dialog.querySelector('[data-delivery-cancel]').onclick=()=>dialog.close();
  function deliver(format,range,factor=1){
    if(!doc()||working)return;
    const pending=edits(),indices=range==='custom'?selectedBoards():undefined;
    if(!pending.every(valid)||range==='element'&&!chosen()||range==='custom'&&!indices.length)return;
    if(dialog.open)dialog.close();
    run(format==='vqproj'?'正在保存工程…':'正在导出…',async()=>{
      for(const a of pending)await api('act',{action:{...a,id:selected}});
      if(layoutSteps.length)await commitLayout();
      const data=await api('export',{format,range,indices,factor,elementId:range==='element'?chosen()?.id:undefined});
      const link=document.createElement('a');link.href=data.download;link.download=data.downloadName;
      document.body.append(link);link.click();link.remove();
      $('message').textContent='已生成 '+data.downloadName;
    });
  }
  dialog.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    deliver(imageMode()?$('rasterFormat').value:formats.value,$('deliveryRange').value,+$('rasterScale').value);
  };

  const rename=document.createElement('dialog');rename.id='renameDialog';rename.innerHTML='<form><h2>重命名画板</h2><label>画板名称<input id="renameValue" maxlength="128" required autocomplete="off"></label><div class="end-actions"><button type="button">取消</button><button id="saveBoardName" type="submit" class="primary">保存名称</button></div></form>';document.body.append(rename);
  let index=0;const button=document.createElement('button');button.id='renameBoard';button.textContent='重命名';button.title='重命名当前画板 (F2)';$('pageSize').after(button);
  function showName(i){if(state.smartContext)return;const board=VectorBrowser.artboards()[i];if(!board||working||rename.open||!allowLeave())return;index=i;$('renameValue').setCustomValidity('');$('renameValue').value=board.name;rename.showModal();$('renameValue').select();}
  button.onclick=()=>showName(doc()?.page);rename.querySelector('[type=button]').onclick=()=>rename.close();
  rename.querySelector('form').onsubmit=e=>{e.preventDefault();const name=$('renameValue').value.trim();if(!name){$('renameValue').setCustomValidity('请输入画板名称');$('renameValue').reportValidity();return;}rename.close();
    if(name!==VectorBrowser.artboards()[index]?.name)run('正在重命名画板…',()=>api('boards',{op:'change',index,name}),'inline');};
  $('renameValue').oninput=()=>$('renameValue').setCustomValidity('');
  for(const box of [$('pages'),$('pageDock'),$('overviewList')])box?.addEventListener('contextmenu',e=>{const item=e.target.closest('[data-page],[data-index],[data-ab-row]');if(!item)return;e.preventDefault();showName(Number(item.dataset.page??item.dataset.index??item.dataset.abRow));});
  $('boardTitle').title='双击重命名画板';$('boardTitle').ondblclick=()=>showName(doc()?.page);
  document.addEventListener('keydown',e=>{if(e.key==='F2'&&!e.isComposing&&!e.target.closest('input,textarea,select,[contenteditable=true]')&&!document.querySelector('dialog[open]')){e.preventDefault();showName(doc()?.page);}},true);
  window.DeliveryUI={saveProject:()=>state.smartContext?window.SmartEditor.apply():deliver('vqproj','all'),update(){button.disabled=!doc();const d=doc();if(d)$('boardTitle').textContent=VectorBrowser.artboards()[d.page]?.name||'画板';}};window.DeliveryUI.update();
})();
