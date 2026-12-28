(() => {
  const panel=document.createElement('section');
  panel.id='pixelMaskBox';panel.hidden=true;
  panel.innerHTML=`
    <h3>图层蒙版 <small id="pixelMaskState"></small></h3>
    <div class="mask-actions" id="cutoutQuality" role="group" aria-label="抠图精度">
      <button data-quality="fast" title="轻量模型，适合快速预览">快速</button>
      <button data-quality="detail" title="高分辨率识别，并根据原图颜色修整边缘">精细</button>
    </div>
    <p id="cutoutInfo"></p>
    <div class="mask-actions">
      <button id="cutout" class="primary">一键抠图</button>
      <button id="editPixelMask" class="outline">添加蒙版</button>
    </div>
    <div id="maskOptions" class="mask-actions" hidden>
      <button id="togglePixelMask">停用</button>
      <button id="invertPixelMask">反相</button>
      <button id="removePixelMask">移除蒙版</button>
    </div>
    <label id="gridOption" hidden><input type="checkbox" id="maskGrid">预览透明网格</label>`;
  $('maskBox').before(panel);
  const progress=document.createElement('dialog');
  progress.id='maskProgress';
  progress.innerHTML='<h2>一键抠图</h2><progress aria-label="正在本机处理"></progress><p role="status"></p><div class="end-actions"><button>取消</button></div>';
  const dialog=document.createElement('dialog');
  dialog.id='maskEditor';dialog.setAttribute('aria-labelledby','maskTitle');
  dialog.innerHTML=`
    <div class="mask-head">
      <h2 id="maskTitle">编辑蒙版</h2>
      <button id="maskUndo" title="撤销 (Ctrl+Z)" aria-label="撤销蒙版操作">${svg('undo')}</button>
      <button id="maskRedo" title="重做 (Ctrl+Shift+Z)" aria-label="重做蒙版操作">${svg('redo')}</button>
      <button id="maskCancel">取消</button><button id="maskApply" class="primary">应用蒙版</button>
    </div>
    <div class="mask-main">
      <div class="mask-work">
        <div id="maskViewport" tabindex="0" aria-label="蒙版编辑区域">
          <div id="maskPlane"><canvas id="maskCanvas" aria-label="选择或涂抹图片区域"></canvas><canvas id="maskOutline" aria-hidden="true" hidden></canvas><i id="brushRing" hidden></i></div>
        </div>
        <div class="mask-viewbar">
          <select id="maskView" aria-label="蒙版预览方式">
            <option value="cutout">透明背景</option><option value="dark">黑色背景</option>
            <option value="light">白色背景</option><option value="overlay">红色覆盖</option>
            <option value="mask">黑白蒙版</option><option value="source">原图</option>
          </select>
          <button id="maskMinus" aria-label="缩小">${svg('minus')}</button>
          <button id="maskFit" title="适应窗口"></button>
          <button id="maskPlus" aria-label="放大">${svg('plus')}</button>
          <button id="maskPan" aria-pressed="false" title="平移 (空格)" aria-label="平移">${svg('hand')}</button>
        </div>
      </div>
      <div class="mask-inspector">
        <div class="mask-tools" role="group" aria-label="蒙版工具">
          <button data-mask-tool="brush" title="画笔 (B)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 18 3a2 2 0 0 1 3 3l-11 9M9 14c-4-1-5 2-5 4 0 1-1 2-2 3 6 1 11-2 7-7Z"/></svg>画笔</button>
          <button data-mask-tool="wand" title="魔棒 (W)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 19 12-12 3 3L6 22zM12 10l3 3M6 3v5M3.5 5.5h5M18 2v3m-1.5-1.5h3M20 14v5m-2.5-2.5h5"/></svg>魔棒</button>
          <button data-mask-tool="rect" title="矩形选框 (M)">${svg('marquee')}矩形</button>
          <button data-mask-tool="ellipse" title="椭圆选框 (Shift+M)"><svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="12" rx="10" ry="8" stroke-dasharray="3 2"/></svg>椭圆</button>
          <button data-mask-tool="edge" title="净边，调整白边、毛边和锯齿 (E)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20C3 6 16 18 16 4M6 22c0-10 13 0 13-14M6 3v6M3 6h6"/></svg>净边</button>
        </div>
        <div id="edgeControls" hidden>
          <div>
            <label class="mask-setting">去白边<output id="cleanValue"></output><input type="range" min="0" max="100" value="90" id="edgeClean"></label>
            <label class="mask-setting">平滑<output id="smoothValue"></output><input type="range" min="0" max="100" value="85" id="edgeSmooth"></label>
            <label class="mask-setting">收边<output id="trimValue"></output><input type="range" min="0" max="2" step="0.05" value="0.30" id="edgeTrim"></label>
          </div>
          <div>
            <button id="edgeCompare" class="outline" aria-pressed="false">按住看调整前</button>
            <div class="mask-actions"><button id="edgeDiscard">取消调整</button><button id="edgeKeep" class="primary">保留调整</button></div>
            <p id="edgeState" role="status"></p>
          </div>
        </div>
        <div id="selectionTools" hidden>
          <div class="mask-actions" role="group" aria-label="选区组合">
            <button data-selection-op="replace">新选</button>
            <button data-selection-op="add">加选</button>
            <button data-selection-op="subtract">减选</button>
          </div>
          <div id="wandSettings">
            <label class="mask-setting">容差 <output id="toleranceValue">28</output><input id="wandTolerance" type="range" min="0" max="255" value="28"></label>
            <label class="mask-connected"><input id="wandConnected" type="checkbox" checked>只选相连区域</label>
          </div>
          <label class="mask-setting">羽化 <output id="featherValue">0 px</output><input id="maskFeather" type="range" min="0" max="20" step=".5" value="0"></label>
        </div>
        <div id="brushModes" class="mask-actions" role="group" aria-label="画笔模式">
          <button id="maskErase" aria-pressed="true">隐藏</button>
          <button id="maskRestore" aria-pressed="false">恢复</button>
        </div>
        <div id="brushControls"></div>
        <div id="selectionActions" hidden>
          <div class="mask-actions">
            <button id="hideRegion" class="primary">隐藏选区</button>
            <button id="restoreRegion" class="outline">恢复选区</button>
          </div>
          <div class="mask-actions">
            <button id="inverseRegion" title="反选 (Ctrl+Shift+I)">反选</button>
            <button id="clearRegion" title="取消选择 (Ctrl+D)">取消选择</button>
          </div>
        </div>
        <div id="wholeMask" class="mask-actions"><button id="maskInvert" class="outline">反相</button><button id="maskReset" class="outline">全部显示</button></div>
        <p id="maskHint" class="mask-shortcuts"></p>
        <p id="maskStatus" role="status"></p>
      </div>
    </div>`;
  document.body.append(progress,dialog);
  const viewport=$('maskViewport'),plane=$('maskPlane'),view=$('maskCanvas'),ring=$('brushRing');
  const ctx=view.getContext('2d');
  const overlay=$('maskOutline');
  const tools=dialog.querySelectorAll('[data-mask-tool]'),operations=dialog.querySelectorAll('[data-selection-op]');
  let session=null,job=null,mode='erase',space=false,hand=false;
  const qualityButtons=panel.querySelectorAll('[data-quality]');
  let quality;
  function chooseQuality(value){
    quality=value==='fast'?'fast':'detail';
    for(const button of qualityButtons)button.setAttribute('aria-pressed',button.dataset.quality===quality);
    $('cutoutInfo').textContent=quality==='detail'?'自动净边 · 首次加载约 47 MB':'320 px 识别 · 适合快速预览';
  }
  const compact=matchMedia('(max-width: 720px)').matches||navigator.deviceMemory<=4;
  chooseQuality(boardPreference('vq-cutout-quality',compact?'fast':'detail'));
  for(const button of qualityButtons)button.onclick=()=>{
    chooseQuality(button.dataset.quality);
    saveBoardPreference('vq-cutout-quality',quality);
  };
  $('maskGrid').checked=boardPreference('vq-mask-grid','1')==='1';
  $('maskGrid').onchange=()=>{
    saveBoardPreference('vq-mask-grid',$('maskGrid').checked?'1':'0');
    sync();
  };
  function sync(){
    const show=$('maskGrid').checked&&doc()?.items.some(o=>!o.hidden&&o.pixelMask?.enabled);
    $('paper').classList.toggle('mask-checker',!!show);
  }
  const brush={size:40,hardness:75,flow:100};
  for(const [key,label,unit,min,max] of [['size','大小','px',1,600],['hardness','硬度','%',0,100],['flow','流量','%',1,100]]){
    const field=document.createElement('label'),input=document.createElement('input'),output=document.createElement('output');
    input.id='brush-'+key;input.type='range';input.min=min;input.max=max;input.value=brush[key];
    input.setAttribute('aria-label','画笔'+label);
    field.append(label,output,input);$('brushControls').append(field);
    input.oninput=()=>{
      brush[key]=input.valueAsNumber;output.value=brush[key]+' '+unit;
      if(session)ring.style.width=ring.style.height=brush.size*session.zoom+'px';
    };
    input.oninput();
  }

  function inspect(o){
    panel.hidden=!o.canMask;
    if(!o.canMask)return;
    const mask=o.pixelMask;
    $('pixelMaskState').textContent=mask?(mask.enabled?'已启用':'已停用'):'';
    $('maskOptions').hidden=!mask;
    $('gridOption').hidden=!mask;
    $('togglePixelMask').textContent=mask?.enabled?'停用':'启用';
    $('editPixelMask').textContent=mask?'精细修边':'添加蒙版';
    $('cutout').textContent=mask?'重新抠图':'一键抠图';
    $('cutout').className=mask?'outline':'primary';
    $('editPixelMask').className=mask?'primary':'outline';
  }
  function appendThumbnail(row,o){
    if(!o.pixelMask)return;
    const button=document.createElement('button');
    button.type='button';button.className='mask-thumb';button.disabled=o.locked||o.hidden;
    button.title=o.pixelMask.enabled?'编辑图层蒙版':'蒙版已停用，点击编辑';
    button.setAttribute('aria-label','编辑蒙版 '+o.name);
    button.classList.toggle('disabled-mask',!o.pixelMask.enabled);
    const url=VectorBrowser.maskThumbnail(o.pixelMask.id);
    if(url)button.style.backgroundImage='url("'+url+'")';
    button.onclick=()=>{pick(o,true,false);if(chosen()?.id===o.id)start('brush');};
    row.querySelector('.object').after(button);
  }
  async function commit(id,operation,gray){
    const action={id,kind:'pixelMask',operation};
    if(gray){
      const blob=await new Promise(resolve=>gray.toBlob(resolve,'image/png'));
      if(!blob)throw Error('无法生成蒙版，请缩小原图后重试。');
      action.asset=await upload(new File([blob],'mask.png',{type:'image/png'}));
    }
    await api('act',{action});
  }
  function segment(bitmap){
    const meter=progress.querySelector('progress');
    meter.removeAttribute('value');
    progress.querySelector('h2').textContent=quality==='detail'?'精细抠图':'快速抠图';
    progress.querySelector('p').textContent='正在加载本机抠图模型…';
    progress.showModal();
    return new Promise((resolve,reject)=>{
      const worker=new Worker('/cutout-worker.js',{type:'module'});
      job={worker,cancel:()=>resolve(null)};
      worker.onerror=e=>{e.preventDefault();reject(Error('本机抠图失败，请检查网络或尝试快速模式。'));};
      worker.onmessage=({data})=>{
        if(data.stage){
          progress.querySelector('p').textContent=data.stage;
          if(data.progress!=null)meter.value=data.progress;
          else meter.removeAttribute('value');
        }
        if(data.error)reject(Error(data.error));
        if(data.result)resolve(data.result);
      };
      worker.postMessage({bitmap,quality},[bitmap]);
    }).finally(()=>{job?.worker.terminate();job=null;progress.close();});
  }
  progress.querySelector('button').onclick=()=>job?.cancel();
  progress.oncancel=e=>{e.preventDefault();job?.cancel();};
  function start(action,tool='brush'){
    const o=chosen();
    if(!o?.canMask||working||o.locked||o.hidden||!allowLeave())return;
    if(action==='auto'&&o.pixelMask&&!confirm('重新识别主体会替换当前蒙版。是否继续？'))return;
    if(action==='remove'&&!confirm('移除蒙版并显示原图？可以撤销此操作。'))return;
    run('正在准备图层蒙版…',async()=>{
      if(layoutSteps.length)await commitLayout();
      const id=selected;
      if(action==='remove'||action==='toggle')return commit(id,action);
      const source=VectorBrowser.maskSource(id);
      const img=await VectorFormats.image(source.url);
      const scale=Math.min(1,Math.sqrt(16000000/(img.naturalWidth*img.naturalHeight)),8192/Math.max(img.naturalWidth,img.naturalHeight));
      const w=Math.max(1,Math.round(img.naturalWidth*scale)),h=Math.max(1,Math.round(img.naturalHeight*scale));
      if(action==='auto'){
        const bitmap=await createImageBitmap(img);
        const result=await segment(bitmap);
        if(!result){$('message').textContent='已取消抠图';return;}
        const gray=PixelMask.canvas(w,h),g=gray.getContext('2d');
        g.drawImage(result,0,0,w,h);result.close();
        await commit(id,'set',gray);
        $('message').textContent=quality==='detail'?'已自动净边，可在「精细修边」里调整边缘':'已生成图层蒙版，可用魔棒、选框或画笔修边';
        return;
      }
      const alpha=source.mask?PixelMask.alphaCanvas(await VectorFormats.image(source.mask),w,h):PixelMask.canvas(w,h);
      const g=alpha.getContext('2d');
      if(!source.mask){g.fillStyle='white';g.fillRect(0,0,w,h);}
      if(action==='invert'){invert(g,w,h);return commit(id,'set',PixelMask.grayscale(alpha));}
      const base=PixelMask.canvas(w,h);base.getContext('2d').drawImage(alpha,0,0);
      session={id,img,w,h,base,alpha,g,undo:[],redo:[],zoom:1,gesture:null,
        region:null,operation:'replace',revision:0,pending:false,wand:null};
      view.width=w;view.height=h;
      $('maskStatus').textContent=scale<1?'蒙版分辨率 '+w+' × '+h+'，原图保留原尺寸。':'';
      $('maskView').value='cutout';space=false;setMode('erase');chooseTool(tool);historyUI();
      dialog.showModal();fit();paint();viewport.focus({preventScroll:true});
    },'inline');
  }
  $('cutout').onclick=()=>start('auto');
  $('editPixelMask').onclick=()=>start('brush');
  $('togglePixelMask').onclick=()=>start('toggle');
  $('removePixelMask').onclick=()=>start('remove');
  $('invertPixelMask').onclick=()=>start('invert');
  $('editPixelMask').title='画笔 B · 魔棒 W · 选框 M · 净边 E';
  document.addEventListener('keydown',e=>{
    const key=e.key.toLowerCase();
    if(!['b','w'].includes(key)||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||e.repeat||working)return;
    if(!chosen()?.canMask||document.querySelector('dialog[open]')||document.body.classList.contains('board-overview'))return;
    if(e.target.closest('input,select,textarea,[contenteditable=true]')||photoTarget||window.BoardSampler?.active)return;
    e.preventDefault();start('brush',key==='w'?'wand':'brush');
  });
  function close(){
    clearTimeout(session?.timer);session?.worker?.terminate();
    session?.edge?.worker.terminate();
    viewport.classList.remove('painting');
    overlay.width=overlay.height=1;overlay.hidden=true;
    dialog.close();ring.hidden=true;session=null;view.width=view.height=1;
  }
  $('maskCancel').onclick=close;
  dialog.oncancel=e=>{
    e.preventDefault();
    if(working)return;
    if(session?.edge){finishEdge(false);return;}
    if(session?.region||session?.pending)clearSelection();
    else close();
  };
  $('maskApply').onclick=()=>{
    if(working||!session||session.pending||session.gesture)return;
    if(session.edge&&!finishEdge(true))return;
    if(session.region&&session.undo.at(-1)?.mode==='select'){
      $('maskStatus').textContent='选区还没修改蒙版。请先隐藏、恢复或取消选择。';
      return;
    }
    const {alpha,id}=session;
    run('正在写入蒙版…',async()=>{
      dialog.inert=true;
      try{await commit(id,'set',PixelMask.grayscale(alpha));close();}
      catch(e){$('maskStatus').textContent=e.message;}
      finally{dialog.inert=false;}
    },'inline');
  };

  function paint(rect){
    const {img,w,h,edge}=session;
    const alpha=edge?.result&&!edge.compare?edge.preview:session.alpha;
    const [x,y,width,height]=rect||[0,0,w,h];
    ctx.save();ctx.beginPath();ctx.rect(x,y,width,height);ctx.clip();ctx.clearRect(x,y,width,height);
    const kind=$('maskView').value;
    if(kind==='mask'){
      ctx.fillStyle='black';ctx.fillRect(x,y,width,height);ctx.drawImage(alpha,0,0);
    }else if(kind==='overlay'){
      ctx.fillStyle='rgba(238,38,70,.64)';ctx.fillRect(x,y,width,height);
      ctx.globalCompositeOperation='destination-out';ctx.drawImage(alpha,0,0);
      ctx.globalCompositeOperation='destination-over';ctx.drawImage(img,0,0,w,h);
    }else{
      ctx.drawImage(img,0,0,w,h);
      if(kind!=='source'){ctx.globalCompositeOperation='destination-in';ctx.drawImage(alpha,0,0);}
    }
    ctx.restore();view.dataset.preview=kind;
  }
  $('maskView').onchange=()=>paint();
  function showTools(){
    const {tool,operation,region,pending,edge}=session,painting=tool==='brush';
    viewport.dataset.tool=tool;
    for(const el of tools)el.setAttribute('aria-pressed',el.dataset.maskTool===tool);
    for(const el of operations)el.setAttribute('aria-pressed',el.dataset.selectionOp===operation);
    $('brushModes').hidden=$('brushControls').hidden=!painting;
    $('edgeControls').hidden=!edge;
    $('selectionTools').hidden=painting||!!edge;
    $('wandSettings').hidden=tool!=='wand';
    $('selectionActions').hidden=!!edge||(painting&&!region&&!pending);
    $('wholeMask').hidden=!!region||pending||!!edge;
    for(const id of ['hideRegion','restoreRegion','inverseRegion'])$(id).disabled=!region||pending;
    $('clearRegion').disabled=!region&&!pending;
    $('maskApply').disabled=pending||!!edge?.busy;
    const active=document.activeElement;
    if(dialog.open&&(!dialog.contains(active)||active.disabled||active.closest('[hidden]')))viewport.focus({preventScroll:true});
    $('maskHint').textContent=edge?
      (region?'仅调整选区内的边缘。':'')+'用黑底检查白边，白底检查暗边。细小零件建议少量收边。':
      pending?'正在选取相近颜色…':painting?
      (region?'画笔只影响选区内。Ctrl+D 取消选择。':'[ ] 调整大小，X 切换隐藏和恢复。按住空格拖动画布。'):
      (tool==='wand'?'点击原图取色，调节容差扩大或缩小范围。':'在图片上拖出选框。')+
      ' Shift 加选，Alt 减选。Delete 隐藏，Ctrl+D 取消选择。';
  }
  function chooseTool(tool){
    if(session.gesture||session.pending)return;
    if(session.edge&&(tool==='edge'||!finishEdge(true)))return;
    if(tool==='edge'){startEdge();return;}
    session.tool=tool;
    setHand(false);showTools();updateRing();
  }
  for(const el of tools)el.onclick=()=>chooseTool(el.dataset.maskTool);
  for(const el of operations)el.onclick=()=>{session.operation=el.dataset.selectionOp;showTools();};
  function stopWand(){
    clearTimeout(session.timer);session.revision++;session.pending=false;session.wand=null;
  }
  // An edge adjustment always reads the same starting mask. Preview changes
  // never accumulate, and one confirmed adjustment creates one history step.
  function putCoverage(g,coverage){
    const {w,h}=session,pixels=g.createImageData(w,h);
    const rgba=new Uint32Array(pixels.data.buffer);
    for(let i=0;i<coverage.length;i++)rgba[i]=0x00ffffff|(coverage[i]<<24);
    g.putImageData(pixels,0,0);
  }
  function edgeOptions(){
    const smooth=$('edgeSmooth').valueAsNumber,trim=$('edgeTrim').valueAsNumber,clean=$('edgeClean').valueAsNumber;
    $('cleanValue').value=clean+'%';$('smoothValue').value=smooth+'%';$('trimValue').value=trim.toFixed(2)+' px';
    return {smooth,trim,clean};
  }
  function edgeUI(edge){
    $('maskApply').disabled=$('edgeKeep').disabled=edge.busy;
    $('edgeCompare').disabled=!edge.result;
    $('edgeCompare').setAttribute('aria-pressed',edge.compare);
    $('edgeState').textContent=edge.busy?'正在计算边缘…':edge.compare?'调整前':edge.changed?
      (session.region?'选区内预览':'调整后'):'当前范围内没有可调整的边缘';
  }
  function startEdge(){
    const s=session,{w,h}=s;
    stopWand();
    s.worker?.terminate();s.worker=null;
    const previous=s.tool,previousView=$('maskView').value;
    const fail=()=>{
      if(session!==s||s.edge!==edge)return;
      finishEdge(false);$('maskStatus').textContent='无法预览净边，请重试或使用画笔。';
    };
    let edge;
    try{
      const worker=new Worker('/mask-edges.mjs',{type:'module'});
      edge=s.edge={worker,previous,previousView,preview:PixelMask.canvas(w,h),busy:true,compare:false,id:1};
      s.tool='edge';setHand(false);
      if(!['light','dark'].includes(previousView))$('maskView').value='dark';
      $('maskStatus').textContent='';
      showTools();historyUI();edgeUI(edge);scheduleOutline();paint();
      const rgbCanvas=PixelMask.canvas(w,h),g=rgbCanvas.getContext('2d');
      g.fillStyle='white';g.fillRect(0,0,w,h);g.drawImage(s.img,0,0,w,h);
      const rgb=g.getImageData(0,0,w,h).data;
      rgbCanvas.width=rgbCanvas.height=1;
      const data=s.g.getImageData(0,0,w,h).data;
      const alpha=new Uint8ClampedArray(w*h);
      for(let i=0;i<alpha.length;i++)alpha[i]=data[i*4+3];
      worker.onerror=fail;
      worker.onmessage=({data})=>{
        if(s!==session||s.edge!==edge)return;
        if(data.id!==edge.id){
          worker.postMessage({id:edge.id,options:edgeOptions()});return;
        }
        const {result}=data;
        let changed=false;
        for(let i=0;i<result.length;i++){
          if(s.region&&!MaskSelection.has(s.region,i))result[i]=alpha[i];
          if(result[i]!==alpha[i])changed=true;
        }
        edge.changed=changed;edge.busy=false;edge.result=result;
        putCoverage(edge.preview.getContext('2d'),result);
        edgeUI(edge);paint();
      };
      worker.postMessage({source:{rgb,alpha,w,h},id:edge.id,options:edgeOptions()},[rgb.buffer]);
    }catch{
      if(edge)fail();
      else $('maskStatus').textContent='净边工具加载失败，请刷新后重试。';
    }
  }
  function scheduleEdge(){
    const edge=session?.edge;
    if(!edge)return;
    const options=edgeOptions();
    edge.id++;
    if(!edge.busy)edge.worker.postMessage({id:edge.id,options});
    edge.busy=true;edgeUI(edge);
  }
  for(const id of ['edgeSmooth','edgeTrim','edgeClean'])$(id).oninput=scheduleEdge;
  function compareEdge(on){
    const edge=session?.edge;
    if(!edge||edge.compare===on)return;
    edge.compare=on;edgeUI(edge);paint();
  }
  const comparison=$('edgeCompare');
  comparison.onpointerdown=e=>{
    e.preventDefault();comparison.setPointerCapture(e.pointerId);compareEdge(true);
  };
  comparison.onpointerup=comparison.onpointercancel=comparison.onlostpointercapture=comparison.onblur=()=>compareEdge(false);
  comparison.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();compareEdge(true);}};
  comparison.onkeyup=()=>compareEdge(false);
  function finishEdge(keep){
    const s=session,edge=s.edge;
    if(!edge||s.gesture||(keep&&edge.busy))return false;
    edge.worker.terminate();
    s.edge=null;s.tool=edge.previous;
    if(keep&&edge.changed){
      putCoverage(s.g,edge.result);
      record({mode:'edges',coverage:edge.result});
    }
    edge.preview.width=edge.preview.height=1;
    $('maskView').value=edge.previousView;
    showTools();historyUI();scheduleOutline();paint();
    return true;
  }
  $('edgeKeep').onclick=()=>finishEdge(true);
  $('edgeDiscard').onclick=()=>finishEdge(false);
  function selectRegion(bits,sample=null){
    const s=session;
    if(!sample)stopWand();
    if(sample?.change)sample.change.after=bits;
    else if(bits||s.region){
      const change={mode:'select',before:s.region,after:bits};
      record(change);
      if(sample)sample.change=change;
    }
    s.region=bits;
    $('maskStatus').textContent=bits?'':sample?'没有剩余选区':'';
    showTools();scheduleOutline();
  }
  function clearSelection(){selectRegion(null);}
  $('clearRegion').onclick=clearSelection;
  $('inverseRegion').onclick=()=>selectRegion(MaskSelection.inverse(session.region,session.w*session.h));
  $('maskFeather').oninput=e=>{$('featherValue').value=e.target.value+' px';};
  function requestWand(delay=0){
    const s=session;
    if(!s?.wand)return;
    clearTimeout(s.timer);
    const id=++s.revision;
    s.pending=true;showTools();
    function failed(){
      if(session!==s)return;
      s.worker?.terminate();s.worker=null;
      stopWand();showTools();
      $('maskStatus').textContent='魔棒取色失败，请重试或使用选框。';
    }
    s.timer=setTimeout(()=>{
      if(session!==s||id!==s.revision)return;
      const {w,h,wand:{x,y}}=s;
      const data={id,w,h,x,y,tolerance:$('wandTolerance').valueAsNumber,connected:$('wandConnected').checked};
      try{
        if(!s.worker){
          const source=PixelMask.canvas(w,h),g=source.getContext('2d');
          g.drawImage(s.img,0,0,w,h);
          data.pixels=g.getImageData(0,0,w,h).data;
          source.width=source.height=1;
          s.worker=new Worker('/mask-selection.js');
          s.worker.onerror=failed;
          s.worker.onmessage=({data:result})=>{
            if(session!==s||result.id!==s.revision)return;
            s.pending=false;
            const sample=s.wand;
            selectRegion(MaskSelection.combine(sample.previous,result.bits,sample.operation),sample);
          };
        }
        s.worker.postMessage(data,data.pixels?[data.pixels.buffer]:[]);
      }catch{failed();}
    },delay);
  }
  $('wandTolerance').oninput=e=>{
    $('toleranceValue').value=e.target.value;
    requestWand(90);
  };
  $('wandConnected').onchange=()=>requestWand();

  // Sample the selection at screen resolution. Even at 3200% zoom the overlay
  // only needs to cover the part of the image visible inside the viewport.
  function scheduleOutline(){
    const s=session;
    if(!s||s.frame)return;
    s.frame=requestAnimationFrame(()=>{
      s.frame=null;
      if(s===session)outline(s);
    });
  }
  function outline({w,h,region,gesture}){
    const drag=gesture?.marquee?gesture:null;
    if(drag?.operation==='replace')region=null;
    overlay.hidden=true;
    if(session.edge||(!region&&!drag))return;
    const area=view.getBoundingClientRect(),box=viewport.getBoundingClientRect(),origin=plane.getBoundingClientRect();
    const left=Math.max(area.left,box.left),top=Math.max(area.top,box.top);
    const width=Math.ceil(Math.min(area.right,box.left+viewport.clientWidth)-left);
    const height=Math.ceil(Math.min(area.bottom,box.top+viewport.clientHeight)-top);
    if(width<=0||height<=0)return;
    overlay.width=width;overlay.height=height;
    overlay.style.left=left-origin.left+'px';overlay.style.top=top-origin.top+'px';
    const g=overlay.getContext('2d'),dx=area.left-left,dy=area.top-top,sx=area.width/w,sy=area.height/h;
    if(region){
      const image=g.createImageData(width,height),data=image.data;
      const stride=width+2,visible=new Uint8Array(stride*(height+2));
      const columns=Int32Array.from({length:stride},(_,x)=>Math.floor((x-.5-dx)/sx));
      for(let y=0;y<height+2;y++){
        const row=Math.floor((y-.5-dy)/sy);
        if(row<0||row>=h)continue;
        for(let x=0;x<stride;x++){
          const col=columns[x];
          if(col>=0&&col<w&&MaskSelection.has(region,row*w+col))visible[y*stride+x]=1;
        }
      }
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const i=(y+1)*stride+x+1,p=(y*width+x)*4;
        if(!visible[i])continue;
        if(!visible[i-1]||!visible[i+1]||!visible[i-stride]||!visible[i+stride]){
          data[p]=data[p+1]=data[p+2]=((x+y)>>2)&1?255:20;data[p+3]=255;
        }else{
          data[p]=93;data[p+1]=76;data[p+2]=255;data[p+3]=52;
        }
      }
      g.putImageData(image,0,0);
    }
    if(drag){
      const x=dx+drag.from.x*sx,y=dy+drag.from.y*sy;
      const a=(drag.to.x-drag.from.x)*sx,b=(drag.to.y-drag.from.y)*sy;
      g.beginPath();
      if(drag.ellipse)g.ellipse(x+a/2,y+b/2,Math.abs(a/2),Math.abs(b/2),0,0,2*Math.PI);
      else g.rect(x,y,a,b);
      g.fillStyle=drag.operation==='subtract'?'#fa505046':'#5d4cff35';g.fill();
      g.strokeStyle='white';g.lineWidth=2;g.stroke();g.strokeStyle='#151629';g.lineWidth=1;g.setLineDash([4,4]);g.stroke();
    }
    overlay.hidden=false;
  }
  viewport.addEventListener('scroll',scheduleOutline);
  new ResizeObserver(scheduleOutline).observe(viewport);
  function stencil(region){
    const {w,h}=session;
    if(session.stencilRegion!==region){
      const c=session.stencil??=PixelMask.canvas(w,h),g=c.getContext('2d');
      const image=g.createImageData(w,h),rgba=new Uint32Array(image.data.buffer);
      for(let i=0;i<rgba.length;i++)if(MaskSelection.has(region,i))rgba[i]=0xffffffff;
      g.putImageData(image,0,0);
      session.stencilRegion=region;
    }
    return session.stencil;
  }
  function showResult(){
    if($('maskView').value==='source'){$('maskView').value='cutout';paint();}
  }
  // Extend the edge pixels before blurring. Transparent padding would leave
  // a strip of residual background along the image boundary when erasing.
  function paintRegion(g,stroke){
    const source=stencil(stroke.region),{width:w,height:h}=source;
    g.save();g.globalCompositeOperation=stroke.action==='erase'?'destination-out':'source-over';
    if(!stroke.feather)g.drawImage(source,0,0);
    else{
      const pad=Math.ceil(stroke.feather*3);
      const padded=PixelMask.canvas(w+2*pad,h+2*pad),edge=padded.getContext('2d');
      edge.imageSmoothingEnabled=false;
      edge.drawImage(source,pad,pad);
      edge.drawImage(source,0,0,1,h,0,pad,pad,h);
      edge.drawImage(source,w-1,0,1,h,w+pad,pad,pad,h);
      edge.drawImage(padded,0,pad,padded.width,1,0,0,padded.width,pad);
      edge.drawImage(padded,0,pad+h-1,padded.width,1,0,pad+h,padded.width,pad);
      g.filter='blur('+stroke.feather+'px)';
      g.drawImage(padded,-pad,-pad);
      padded.width=padded.height=1;
    }
    g.restore();
  }
  function fillRegion(action){
    const s=session;
    if(s.pending||s.gesture||!s.region)return;
    const stroke={mode:'fill',action,region:s.region,feather:$('maskFeather').valueAsNumber};
    stopWand();showResult();replay(s.g,stroke);record(stroke);s.region=null;
    $('maskStatus').textContent='';
    paint();showTools();scheduleOutline();
  }
  $('hideRegion').onclick=()=>fillRegion('erase');
  $('restoreRegion').onclick=()=>fillRegion('restore');
  function zoom(next,x,y){
    const s=session,box=viewport.getBoundingClientRect(),before=view.getBoundingClientRect();
    x??=box.left+viewport.clientWidth/2;y??=box.top+viewport.clientHeight/2;
    const u=(x-before.left)/s.zoom,v=(y-before.top)/s.zoom;
    s.zoom=Math.min(32,Math.max(.01,next));
    view.style.width=s.w*s.zoom+'px';view.style.height=s.h*s.zoom+'px';
    const after=view.getBoundingClientRect();
    viewport.scrollLeft+=after.left+u*s.zoom-x;viewport.scrollTop+=after.top+v*s.zoom-y;
    $('maskFit').textContent=Math.round(s.zoom*100)+'%';updateRing();
    scheduleOutline();
  }
  function fit(){
    if(!session)return;
    const {w,h}=session;
    zoom(Math.min((viewport.clientWidth-48)/w,(viewport.clientHeight-48)/h,4));
    viewport.scrollLeft=viewport.scrollTop=0;
  }
  $('maskMinus').onclick=()=>zoom(session.zoom/1.25);
  $('maskPlus').onclick=()=>zoom(session.zoom*1.25);
  $('maskFit').onclick=fit;
  viewport.onwheel=e=>{
    e.preventDefault();if(session.gesture)return;
    zoom(session.zoom*Math.exp(-Math.sign(e.deltaY)*.19),e.clientX,e.clientY);
  };
  function setHand(on){
    hand=on;viewport.classList.toggle('panning',hand||space);
    $('maskPan').setAttribute('aria-pressed',String(on));updateRing();
  }
  function setMode(next){
    mode=next;setHand(false);
    $('maskErase').setAttribute('aria-pressed',String(mode==='erase'));
    $('maskRestore').setAttribute('aria-pressed',String(mode==='restore'));
  }
  $('maskErase').onclick=()=>setMode('erase');
  $('maskRestore').onclick=()=>setMode('restore');
  $('maskPan').onclick=()=>setHand(!hand);
  function invert(g,w,h){
    g.save();g.globalCompositeOperation='xor';g.fillStyle='white';g.fillRect(0,0,w,h);g.restore();
  }
  function dab(stroke){
    const stamp=PixelMask.canvas(stroke.size,stroke.size),g=stamp.getContext('2d'),r=stroke.size/2;
    if(stroke.size===1){g.fillStyle='white';g.fillRect(0,0,1,1);return stamp;}
    if(stroke.hardness===100)g.fillStyle='white';
    else{
      const gradient=g.createRadialGradient(r,r,r*stroke.hardness/100,r,r,r);
      gradient.addColorStop(0,'white');gradient.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gradient;
    }
    g.beginPath();g.arc(r,r,r,0,Math.PI*2);g.fill();return stamp;
  }
  function line(g,stroke,from,to,stamp){
    const r=stroke.size/2,dx=to.x-from.x,dy=to.y-from.y;
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/Math.max(1,r*.22)));
    g.save();g.globalCompositeOperation=stroke.mode==='erase'?'destination-out':'source-over';g.globalAlpha=stroke.flow/100;
    const clip=stroke.region?stencil(stroke.region):null;
    const temp=clip?(session.scratch??=PixelMask.canvas(1,1).getContext('2d')):null;
    if(temp&&temp.canvas.width!==stroke.size)temp.canvas.width=temp.canvas.height=stroke.size;
    for(let n=1;n<=steps;n++){
      const x=Math.round(from.x+dx*n/steps-r),y=Math.round(from.y+dy*n/steps-r);
      if(temp){
        temp.globalCompositeOperation='copy';temp.drawImage(stamp,0,0);
        temp.globalCompositeOperation='destination-in';temp.drawImage(clip,-x,-y);
      }
      g.drawImage(temp?.canvas||stamp,x,y);
    }
    g.restore();
  }
  function replay(g,stroke){
    const {w,h}=session;
    if(stroke.mode==='edges'){putCoverage(g,stroke.coverage);return;}
    if(stroke.mode==='select')return;
    if(stroke.mode==='fill'){paintRegion(g,stroke);return;}
    if(stroke.mode==='invert'){invert(g,w,h);return;}
    if(stroke.mode==='reset'){g.fillStyle='white';g.fillRect(0,0,w,h);return;}
    const stamp=dab(stroke);
    stroke.points.forEach((point,i)=>line(g,stroke,stroke.points[i-1]||point,point,stamp));
  }
  function historyUI(){
    $('maskUndo').disabled=!session.edge&&!session.undo.length;$('maskRedo').disabled=!!session.edge||!session.redo.length;
  }
  function record(stroke){
    const {undo,redo,base,w,h}=session;
    undo.push(stroke);redo.length=0;
    const bytes=op=>op.coverage?.byteLength||(op.mode==='select'?Math.ceil(w*h/8):0);
    while(undo.length>80||undo.reduce((n,op)=>n+bytes(op),0)>48*1024*1024)
      replay(base.getContext('2d'),undo.shift());
    historyUI();
  }
  function rebuild(){
    const {base,g,w,h,undo}=session;
    g.clearRect(0,0,w,h);g.drawImage(base,0,0);for(const stroke of undo)replay(g,stroke);
    paint();historyUI();
  }
  function historyStep(back){
    const s=session,from=back?s.undo:s.redo,to=back?s.redo:s.undo;
    if(s.gesture)return;
    if(s.edge){finishEdge(false);return;}
    if(s.pending){stopWand();showTools();return;}
    if(!from.length)return;
    stopWand();
    const stroke=from.pop();to.push(stroke);
    if(stroke.mode==='select')s.region=back?stroke.before:stroke.after;
    else{
      if(stroke.mode==='fill')s.region=back?stroke.region:null;
      if(back)rebuild();
      else{replay(s.g,stroke);paint();}
    }
    $('maskStatus').textContent='';
    showTools();historyUI();scheduleOutline();
  }
  $('maskUndo').onclick=()=>historyStep(true);
  $('maskRedo').onclick=()=>historyStep(false);
  for(const [id,op] of [['maskInvert','invert'],['maskReset','reset']])$(id).onclick=()=>{
    stopWand();showResult();
    const stroke={mode:op};replay(session.g,stroke);record(stroke);paint();
  };
  function position(e){
    const rect=view.getBoundingClientRect(),s=session;
    return {x:(e.clientX-rect.left)*s.w/rect.width,y:(e.clientY-rect.top)*s.h/rect.height};
  }
  function draw(e){
    const {stroke,stamp}=session.gesture,to=position(e),from=stroke.points.at(-1)||to;
    if(from!==to&&from.x===to.x&&from.y===to.y)return;
    line(session.g,stroke,from,to,stamp);stroke.points.push(to);
    const pad=stroke.size/2+2;
    paint([Math.floor(Math.min(to.x,from.x)-pad),Math.floor(Math.min(to.y,from.y)-pad),
      Math.ceil(Math.abs(to.x-from.x)+pad*2+1),Math.ceil(Math.abs(to.y-from.y)+pad*2+1)]);
  }
  function updateRing(e){
    if(!session)return;
    if(e)session.pointer={x:e.clientX,y:e.clientY,touch:e.pointerType==='touch'};
    const {pointer,tool,gesture,zoom}=session;
    ring.hidden=true;
    if(!pointer||pointer.touch||tool!=='brush'||hand||space||gesture?.pan)return;
    const area=view.getBoundingClientRect();
    if(pointer.x<area.left||pointer.x>=area.right||pointer.y<area.top||pointer.y>=area.bottom)return;
    const bounds=plane.getBoundingClientRect();
    ring.style.left=pointer.x-bounds.left+'px';ring.style.top=pointer.y-bounds.top+'px';
    ring.style.width=ring.style.height=brush.size*zoom+'px';ring.hidden=false;
  }
  viewport.onpointerdown=e=>{
    const s=session;
    if(!s||s.gesture||e.button>1)return;
    const pan=hand||space||e.button===1||!!s.edge;
    const shape=s.tool==='rect'||s.tool==='ellipse';
    if(!pan&&(s.pending||(e.target!==view&&!(shape&&e.target===plane))))return;
    e.preventDefault();viewport.focus({preventScroll:true});
    const operation=e.altKey?'subtract':e.shiftKey?'add':s.operation,from=position(e);
    if(!pan&&s.tool==='wand'){
      s.wand={x:Math.min(s.w-1,Math.max(0,Math.floor(from.x))),y:Math.min(s.h-1,Math.max(0,Math.floor(from.y))),
        operation,previous:s.region};
      requestWand();return;
    }
    viewport.setPointerCapture(e.pointerId);
    if(pan)s.gesture={pan:true,id:e.pointerId,x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
    else if(s.tool!=='brush'){
      s.gesture={id:e.pointerId,marquee:true,from,to:from,operation,ellipse:s.tool==='ellipse'};
    }else{
      stopWand();showResult();$('maskStatus').textContent='';
      const stroke={...brush,mode:e.altKey?(mode==='erase'?'restore':'erase'):mode,points:[],region:s.region};
      s.gesture={id:e.pointerId,stroke,stamp:dab(stroke)};
      viewport.classList.add('painting');draw(e);
    }
    updateRing(e);
  };
  viewport.onpointermove=e=>{
    const gesture=session?.gesture;
    if(gesture&&gesture.id!==e.pointerId)return;
    updateRing(e);
    if(gesture?.pan){
      viewport.scrollLeft=gesture.left+gesture.x-e.clientX;viewport.scrollTop=gesture.top+gesture.y-e.clientY;return;
    }
    if(gesture?.marquee){gesture.to=position(e);scheduleOutline();}
    if(gesture?.stroke)draw(e);
  };
  function end(e){
    const gesture=session?.gesture;
    if(!gesture||gesture.id!==e.pointerId)return;
    if(gesture.stroke){
      if(e.type==='pointerup'){draw(e);record(gesture.stroke);}
      else rebuild();
    }else if(gesture.marquee&&e.type==='pointerup'){
      const {w,h,region}=session;
      const shape=MaskSelection.marquee(w,h,gesture.from,position(e),gesture.ellipse);
      selectRegion(MaskSelection.combine(region,shape,gesture.operation));
    }
    session.gesture=null;viewport.classList.remove('painting');updateRing(e);scheduleOutline();
  }
  viewport.onpointerup=viewport.onpointercancel=viewport.onlostpointercapture=end;
  viewport.onpointerleave=()=>{if(session)session.pointer=null;ring.hidden=true;};
  window.addEventListener('keydown',e=>{
    if(!dialog.open||!session||working||e.isComposing)return;
    const key=e.key.toLowerCase(),cmd=e.ctrlKey||e.metaKey;
    if(session.gesture){
      if(key==='escape')viewport.releasePointerCapture(session.gesture.id);
      e.preventDefault();e.stopPropagation();return;
    }
    if(cmd&&key==='s'){if(!e.repeat)$('maskApply').click();}
    else if(cmd&&key==='z')(e.shiftKey?$('maskRedo'):$('maskUndo')).click();
    else if(cmd&&key==='y')$('maskRedo').click();
    else if(!cmd&&!e.altKey&&['w','b','m','e'].includes(key))
      chooseTool(key==='w'?'wand':key==='b'?'brush':key==='e'?'edge':e.shiftKey?'ellipse':'rect');
    else if(session.edge){
      if(cmd&&key==='d'||key==='delete'||key==='backspace')e.preventDefault();
      return;
    }
    else if(cmd&&key==='d')clearSelection();
    else if(cmd&&e.shiftKey&&key==='i')$('inverseRegion').click();
    else if(!cmd&&(key==='delete'||key==='backspace'))fillRegion('erase');
    else if(!cmd&&key==='x'){chooseTool('brush');setMode(mode==='erase'?'restore':'erase');}
    else if(!cmd&&(key==='['||key===']')){
      const size=$('brush-size');
      size.value=brush.size+(key==='['?-1:1)*Math.max(1,Math.round(brush.size*.15));size.oninput();
    }else if(key===' '&&!e.target.closest('select,input,button:focus-visible')){space=true;setHand(hand);}
    else return;
    e.preventDefault();e.stopPropagation();
  },true);
  dialog.onkeyup=e=>{if(e.key===' '){space=false;setHand(hand);}};
  window.addEventListener('blur',()=>{if(session){space=false;setHand(hand);compareEdge(false);}});
  window.MaskEditor={inspect,appendThumbnail,sync};
  sync();
  if(chosen())inspect(chosen());
})();
