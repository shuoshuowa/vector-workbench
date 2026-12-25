/* Workspace chrome shared by the browser and the portable Windows app. */
(() => {
  const body = document.body;
  const start = $('start'), browse = $('browse'), sample = $('sample');
  const newButton=$('blank'),headerOpen=$('open');
  const pages = document.querySelector('.page-section');
  const inspector = document.querySelector('.properties');
  const icons = {
    eye: '<path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    off: '<path d="m3 3 18 18M9 5.5c5-2 10 1 13 6.5l-3 4M5 7.8 2 12s3.8 7 10 7q2 0 4-1M10 10a3 3 0 0 0 4 4"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/>',
    unlock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0m-4 8v2"/>',
    focus: '<rect x="2.5" y="4" width="19" height="16" rx="2"/><path d="M7 4v16M17 4v16"/>',
    save: '<path d="M4 3h13l4 4v13H3V4Z"/><path d="M7 3v6h9V3M7 20v-7h10v7"/>',
    keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15.5h8"/>',
    upload: '<path d="M3 8V5a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-4M9 21H5a2 2 0 0 1-2-2v-8h18"/><path d="m9 17 3-3 3 3m-3-3v8"/>',
    board: '<rect x="5" y="5" width="14" height="14" rx="1"/><path d="M5 2v3H2M19 2v3h3M2 19h3v3m14 0v-3h3"/>',
    marquee: '<rect x="3" y="4" width="18" height="16" rx="1" stroke-dasharray="3 3"/>'
  };
  Object.assign(paths,icons);
  function button(id,label,icon){
    const el=document.createElement('button');
    el.type='button';el.id=id;el.title=label;el.setAttribute('aria-label',label);
    el.innerHTML=svg(icon);
    return el;
  }

  // Reuse the original file picker and sample handlers, including their unsaved edits check.
  start.innerHTML=`
    <div class="start-grid">
      <section class="open-pane" aria-labelledby="openHeading">
        <div class="drop-art">${svg('upload')}</div>
        <h2 id="openHeading">打开设计稿</h2>
        <p>拖入 PDF、AI、PSD、EPS、SVG、图片或工程文件</p>
      </section>
      <button type="button" id="samplePreview" aria-label="打开折序两页说明书样稿">
        <span class="sample-art">
          <img src="/examples/fold-instructions.svg" alt="">
          <img src="/examples/fold-cover.svg" alt="折序桌面阅读架使用手册">
        </span>
        <span class="sample-caption"><b>折序 · 说明书样稿</b><span>试着编辑 ${svg('right')}</span></span>
      </button>
    </div>
    <div class="preset-heading"><h2>新建画板</h2><span id="customSize"></span></div>
    <div class="preset-list"></div>`;
  start.querySelector('.open-pane').append(browse);
  // The full preview is the interactive surface of the sample button.
  const preview=$('samplePreview');
  sample.replaceChildren(...preview.childNodes);
  sample.className='sample-preview';sample.setAttribute('aria-label',preview.getAttribute('aria-label'));
  preview.replaceWith(sample);
  const intro=document.createElement('div');intro.className='start-actions';
  const shortcuts=button('startKeys','快捷键','keyboard');shortcuts.append('快捷键');
  shortcuts.onclick=()=>$('keysHelp').click();
  const privacy=document.createElement('span');privacy.innerHTML=svg('lock')+'文件在本机处理';
  intro.append(privacy,shortcuts);document.querySelector('.appbar').append(intro);
  function placeNewButton(home){
    if(home){
      $('customSize').append(newButton);
      newButton.innerHTML='自定义尺寸 '+svg('next');
    }else if(newButton.parentElement===$('customSize')){
      headerOpen.before(newButton);
      newButton.textContent='＋ 新建';
    }
  }
  function showPresets(){
    const preset=newBoardPreset(),unit=preset.unit;
    const sizes=[
      ['默认画板',formatBoardMeasurement(preset.w,boardUnits[unit]),formatBoardMeasurement(preset.h,boardUnits[unit]),unit],
      ['商品主图',1440,1440,'px'],['A4 说明书',210,297,'mm'],['横版画面',1920,1080,'px']
    ];
    start.querySelector('.preset-list').replaceChildren(...sizes.map(([name,w,h,u])=>{
      const el=document.createElement('button');el.type='button';
      const icon=document.createElement('i'),label=document.createElement('span'),size=document.createElement('small');
      icon.style.width=(24*Math.min(1,w/h))+'px';icon.style.height=(24*Math.min(1,h/w))+'px';
      label.textContent=name;size.textContent=w+' × '+h+' '+u;
      label.append(size);el.append(icon,label);
      el.onclick=()=>{
        if(working)return;
        queuedShape=null;
        boardDialog('blank');
        $('boardUnit').value=u;dialogMM=[w*boardUnits[u],h*boardUnits[u]];showBoardMeasurements();
      };
      return el;
    }));
  }
  const viewport=$('viewport');
  viewport.addEventListener('dragover',e=>{
    if(!doc()&&e.dataTransfer.types.includes('Files'))start.classList.add('drag-file');
  });
  viewport.addEventListener('dragleave',e=>{if(!viewport.contains(e.relatedTarget))start.classList.remove('drag-file');});
  viewport.addEventListener('drop',()=>start.classList.remove('drag-file'));

  const fold=button('foldPages','折叠画板列表','up');
  pages.querySelector('.section-head').append(fold);
  function foldPages(value){
    pages.classList.toggle('folded',value);fold.setAttribute('aria-expanded',String(!value));
    fold.title=value?'展开画板列表':'折叠画板列表';fold.setAttribute('aria-label',fold.title);
  }
  foldPages(boardPreference('vq-fold-pages','0')==='1');
  fold.onclick=()=>{foldPages(!pages.classList.contains('folded'));saveBoardPreference('vq-fold-pages',pages.classList.contains('folded')?'1':'0');};
  // A preview is an implementation detail. The canvas handles pointing and shortcuts.
  for(const previewImage of [$('art'),$('miniArt')]){
    previewImage.inert=true;
    previewImage.style.pointerEvents='none';
  }
  const surface=$('surface');
  surface.tabIndex=-1;
  surface.setAttribute('role','group');
  surface.setAttribute('aria-label','画布');
  const editTarget='input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]';
  surface.addEventListener('pointerdown',event=>{
    if(doc()&&!working&&event.button===0&&!event.target.closest(editTarget)&&!event.target.closest('button,a')){
      surface.focus({preventScroll:true});
    }
  },true);
  const focus=button('focusBoard','收起两侧面板 (Tab 或 \\)','focus');
  focus.setAttribute('aria-keyshortcuts','Tab \\');
  focus.className='icon';document.querySelector('.zoom').after(focus);
  function focusBoard(on){
    body.classList.toggle('canvas-focus',on);focus.setAttribute('aria-pressed',String(on));
    focus.title=(on?'显示':'收起')+'两侧面板 (Tab 或 \\)';focus.setAttribute('aria-label',focus.title);
    if(doc())view();
  }
  function togglePanels(){
    focusBoard(!body.classList.contains('canvas-focus'));
    surface.focus({preventScroll:true});
  }
  focus.onclick=togglePanels;
  // Clicking a drawing tool should return control to the artwork. Keep keyboard
  // navigation between buttons available when activating them with Enter/Space.
  document.addEventListener('click',event=>{
    if(!event.detail||!doc()||working||body.classList.contains('board-overview'))return;
    if(event.target.closest('#dock button,.workbar .zoom button,#rulerToggle,#snapToggle')&&
       !document.activeElement.closest(editTarget)&&!document.querySelector('dialog[open]')){
      surface.focus({preventScroll:true});
    }
  });
  window.addEventListener('keydown',event=>{
    const tab=event.key==='Tab';
    if(!tab&&event.key!=='\\'&&event.code!=='Backslash')return;
    if(event.shiftKey||event.altKey||event.ctrlKey||event.metaKey||event.isComposing)return;
    if(!doc()||small()||working||body.classList.contains('board-overview')||window.BoardSampler?.active)return;
    if(document.querySelector('dialog[open]')||event.target.closest?.(editTarget))return;
    if(tab&&event.target!==body&&event.target!==surface&&event.target!==viewport)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if(!event.repeat&&!drag&&!pan&&!touchNav)togglePanels();
  },true);
  for(const [id,icon] of [['artboardQuick','board'],['marqueeMode','marquee']]){
    const el=$(id);el.setAttribute('aria-label',el.textContent);el.innerHTML=svg(icon)+'<span>'+el.textContent+'</span>';
  }
  $('artboardQuick').querySelector('span').textContent='画板';
  $('artboardQuick').className='tool labeled';
  const save=button('saveProject','保存工程 (Ctrl+Shift+S)','save');
  save.className='outline';save.insertAdjacentHTML('beforeend','<span>保存工程</span>');
  $('open').after(save);
  save.onclick=()=>window.DeliveryUI.saveProject();
  document.addEventListener('keydown',e=>{
    if(!(e.ctrlKey||e.metaKey)||!e.shiftKey||e.key.toLowerCase()!=='s'||e.altKey||e.isComposing||!doc()||document.querySelector('dialog[open]'))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(!working){document.activeElement?.blur();save.click();}
  },true);
  const keyInfo=document.createElement('p');
  keyInfo.innerHTML='Ctrl+Shift+S　保存全部画板为工作台工程<br>Tab 或 \\　收起或展开两侧面板（画布上）';
  $('keysDialog').querySelector('form').before(keyInfo);
  const top=document.createElement('button');top.type='button';top.textContent='常用';top.id='jumpContent';
  $('propJump').prepend(top);
  function jumpTo(target){
    inspector.scrollTop+=target.getBoundingClientRect().top-inspector.getBoundingClientRect().top-inspector.querySelector('.inspector-head').offsetHeight;
  }
  top.onclick=()=>{inspector.scrollTop=0;};
  $('jumpLook').onclick=()=>jumpTo($('appearancePanel'));
  $('jumpAlign').onclick=()=>jumpTo($('positionBox'));
  $('jumpAlign').textContent='布局';
  $('content').rows=3;
  $('foldPages').setAttribute('aria-controls','pages');
  $('focusBoard').setAttribute('aria-pressed','false');
  for(const input of document.querySelectorAll('#positionBox input[type=number]'))input.step='any';
  function sync(){
    const d=doc();body.classList.toggle('starting',!d);save.disabled=!d;
    window.SmartEditor?.sync();
    window.MaskEditor?.sync();
    placeNewButton(!d);
    if(!d){showPresets();if(body.classList.contains('canvas-focus'))focusBoard(false);}
    if(body.classList.contains('canvas-focus')&&(small()||body.classList.contains('board-overview')))focusBoard(false);
  }
  window.Workspace={sync};sync();
})();
