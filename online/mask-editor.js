(() => {
  const panel=document.createElement('section');
  panel.id='pixelMaskBox';panel.hidden=true;
  panel.innerHTML=`
    <h3>图层蒙版 <small id="pixelMaskState"></small></h3>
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
      <h2 id="maskTitle">蒙版画笔</h2>
      <button id="maskUndo" title="撤销笔画 (Ctrl+Z)" aria-label="撤销笔画">${svg('undo')}</button>
      <button id="maskRedo" title="重做笔画 (Ctrl+Shift+Z)" aria-label="重做笔画">${svg('redo')}</button>
      <button id="maskCancel">取消</button><button id="maskApply" class="primary">应用蒙版</button>
    </div>
    <div class="mask-main">
      <div class="mask-work">
        <div id="maskViewport" tabindex="0" aria-label="画笔修边区域">
          <div id="maskPlane"><canvas id="maskCanvas" aria-label="涂抹修改图片蒙版"></canvas><i id="brushRing" hidden></i></div>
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
        <div class="mask-actions" role="group" aria-label="画笔模式">
          <button id="maskErase" aria-pressed="true">隐藏</button>
          <button id="maskRestore" aria-pressed="false">恢复</button>
        </div>
        <div id="brushControls"></div>
        <div class="mask-actions"><button id="maskInvert" class="outline">反相</button><button id="maskReset" class="outline">全部显示</button></div>
        <p class="mask-shortcuts">X 切换隐藏与恢复<br>[ 和 ] 调整笔刷大小<br>滚轮缩放，空格拖动画面</p>
        <p id="maskStatus" role="status"></p>
      </div>
    </div>`;
  document.body.append(progress,dialog);
  const viewport=$('maskViewport'),plane=$('maskPlane'),view=$('maskCanvas'),ring=$('brushRing');
  const ctx=view.getContext('2d');
  let session=null,job=null,mode='erase',space=false,hand=false;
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
    $('editPixelMask').textContent=mask?'画笔修边':'添加蒙版';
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
    progress.querySelector('p').textContent='正在加载本机抠图模型…';
    progress.showModal();
    return new Promise((resolve,reject)=>{
      const worker=new Worker('/cutout-worker.js',{type:'module'});
      job={worker,cancel:()=>resolve(null)};
      worker.onerror=e=>{e.preventDefault();reject(Error('模型加载失败。请检查网络，或使用蒙版画笔。'));};
      worker.onmessage=({data})=>{
        if(data.stage)progress.querySelector('p').textContent=data.stage;
        if(data.error)reject(Error(data.error));
        if(data.result)resolve(data.result);
      };
      worker.postMessage(bitmap,[bitmap]);
    }).finally(()=>{job?.worker.terminate();job=null;progress.close();});
  }
  progress.querySelector('button').onclick=()=>job?.cancel();
  progress.oncancel=e=>{e.preventDefault();job?.cancel();};
  function start(action){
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
        $('message').textContent='已生成图层蒙版，可用「画笔修边」调整';
        return;
      }
      const alpha=source.mask?PixelMask.alphaCanvas(await VectorFormats.image(source.mask),w,h):PixelMask.canvas(w,h);
      const g=alpha.getContext('2d');
      if(!source.mask){g.fillStyle='white';g.fillRect(0,0,w,h);}
      if(action==='invert'){invert(g,w,h);return commit(id,'set',PixelMask.grayscale(alpha));}
      const base=PixelMask.canvas(w,h);base.getContext('2d').drawImage(alpha,0,0);
      session={id,img,w,h,base,alpha,g,undo:[],redo:[],zoom:1,gesture:null};
      view.width=w;view.height=h;
      $('maskStatus').textContent=scale<1?'蒙版分辨率 '+w+' × '+h+'，原图保留原尺寸。':'';
      $('maskView').value='cutout';space=false;setHand(false);setMode('erase');historyUI();
      dialog.showModal();fit();paint();viewport.focus({preventScroll:true});
    },'inline');
  }
  $('cutout').onclick=()=>start('auto');
  $('editPixelMask').onclick=()=>start('brush');
  $('togglePixelMask').onclick=()=>start('toggle');
  $('removePixelMask').onclick=()=>start('remove');
  $('invertPixelMask').onclick=()=>start('invert');
  $('editPixelMask').title='蒙版画笔 (B)';
  document.addEventListener('keydown',e=>{
    if(e.key.toLowerCase()!=='b'||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||e.repeat||working)return;
    if(!chosen()?.canMask||document.querySelector('dialog[open]')||document.body.classList.contains('board-overview'))return;
    if(e.target.closest('input,select,textarea,[contenteditable=true]')||photoTarget||window.BoardSampler?.active)return;
    e.preventDefault();start('brush');
  });
  function close(){
    dialog.close();ring.hidden=true;session=null;view.width=view.height=1;
  }
  $('maskCancel').onclick=close;
  dialog.oncancel=e=>{e.preventDefault();close();};
  $('maskApply').onclick=()=>{
    if(working||!session)return;
    const {alpha,id}=session;
    run('正在写入蒙版…',async()=>{
      dialog.inert=true;
      try{await commit(id,'set',PixelMask.grayscale(alpha));close();}
      catch(e){$('maskStatus').textContent=e.message;}
      finally{dialog.inert=false;}
    },'inline');
  };

  function paint(rect){
    const {img,w,h,alpha}=session;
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
  function zoom(next,x,y){
    const s=session,box=viewport.getBoundingClientRect(),before=view.getBoundingClientRect();
    x??=box.left+viewport.clientWidth/2;y??=box.top+viewport.clientHeight/2;
    const u=(x-before.left)/s.zoom,v=(y-before.top)/s.zoom;
    s.zoom=Math.min(32,Math.max(.01,next));
    view.style.width=s.w*s.zoom+'px';view.style.height=s.h*s.zoom+'px';
    const after=view.getBoundingClientRect();
    viewport.scrollLeft+=after.left+u*s.zoom-x;viewport.scrollTop+=after.top+v*s.zoom-y;
    $('maskFit').textContent=Math.round(s.zoom*100)+'%';ring.hidden=true;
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
    $('maskPan').setAttribute('aria-pressed',String(on));ring.hidden=true;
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
    for(let n=1;n<=steps;n++)g.drawImage(stamp,Math.round(from.x+dx*n/steps-r),Math.round(from.y+dy*n/steps-r));
    g.restore();
  }
  function replay(g,stroke){
    const {w,h}=session;
    if(stroke.mode==='invert'){invert(g,w,h);return;}
    if(stroke.mode==='reset'){g.fillStyle='white';g.fillRect(0,0,w,h);return;}
    const stamp=dab(stroke);
    stroke.points.forEach((point,i)=>line(g,stroke,stroke.points[i-1]||point,point,stamp));
  }
  function historyUI(){
    $('maskUndo').disabled=!session.undo.length;$('maskRedo').disabled=!session.redo.length;
  }
  function record(stroke){
    const {undo,redo,base}=session;
    undo.push(stroke);redo.length=0;
    if(undo.length>80)replay(base.getContext('2d'),undo.shift());
    historyUI();
  }
  function rebuild(){
    const {base,g,w,h,undo}=session;
    g.clearRect(0,0,w,h);g.drawImage(base,0,0);for(const stroke of undo)replay(g,stroke);
    paint();historyUI();
  }
  $('maskUndo').onclick=()=>{
    if(!session.undo.length||session.gesture)return;
    session.redo.push(session.undo.pop());rebuild();
  };
  $('maskRedo').onclick=()=>{
    if(!session.redo.length||session.gesture)return;
    const stroke=session.redo.pop();session.undo.push(stroke);replay(session.g,stroke);paint();historyUI();
  };
  for(const [id,op] of [['maskInvert','invert'],['maskReset','reset']])$(id).onclick=()=>{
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
  viewport.onpointerdown=e=>{
    if(session.gesture||e.button>1)return;
    const pan=hand||space||e.button===1;
    if(!pan&&e.target!==view)return;
    e.preventDefault();viewport.focus({preventScroll:true});viewport.setPointerCapture(e.pointerId);
    if(pan)session.gesture={id:e.pointerId,x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
    else{
      if($('maskView').value==='source'){$('maskView').value='cutout';paint();}
      const stroke={...brush,mode:e.altKey?(mode==='erase'?'restore':'erase'):mode,points:[]};
      session.gesture={id:e.pointerId,stroke,stamp:dab(stroke)};draw(e);
    }
  };
  viewport.onpointermove=e=>{
    const gesture=session.gesture;
    if(gesture&&gesture.id!==e.pointerId)return;
    if(gesture&&!gesture.stroke){
      viewport.scrollLeft=gesture.left+gesture.x-e.clientX;viewport.scrollTop=gesture.top+gesture.y-e.clientY;return;
    }
    if(gesture)draw(e);
    const bounds=plane.getBoundingClientRect();
    ring.hidden=space||hand||e.pointerType==='touch'||(!gesture&&e.target!==view);
    ring.style.left=e.clientX-bounds.left+'px';ring.style.top=e.clientY-bounds.top+'px';
    ring.style.width=ring.style.height=brush.size*session.zoom+'px';
  };
  function end(e){
    const gesture=session?.gesture;
    if(!gesture||gesture.id!==e.pointerId)return;
    if(gesture.stroke){
      if(e.type==='pointerup')draw(e);
      record(gesture.stroke);
    }
    session.gesture=null;ring.hidden=true;
  }
  viewport.onpointerup=viewport.onpointercancel=viewport.onlostpointercapture=end;
  viewport.onpointerleave=()=>{ring.hidden=true;};
  dialog.onkeydown=e=>{
    if(e.isComposing)return;
    const key=e.key.toLowerCase(),cmd=e.ctrlKey||e.metaKey;
    if(cmd&&key==='s'){if(!e.repeat)$('maskApply').click();}
    else if(cmd&&key==='z')(e.shiftKey?$('maskRedo'):$('maskUndo')).click();
    else if(cmd&&key==='y')$('maskRedo').click();
    else if(!cmd&&key==='x')setMode(mode==='erase'?'restore':'erase');
    else if(!cmd&&(key==='['||key===']')){
      const size=$('brush-size');
      size.value=brush.size+(key==='['?-1:1)*Math.max(1,Math.round(brush.size*.15));size.oninput();
    }else if(key===' '&&!e.target.closest('select,input,button:focus-visible')){space=true;setHand(hand);}
    else return;
    e.preventDefault();e.stopPropagation();
  };
  dialog.onkeyup=e=>{if(e.key===' '){space=false;setHand(hand);}};
  window.addEventListener('blur',()=>{if(session){space=false;setHand(hand);}});
  window.MaskEditor={inspect,appendThumbnail,sync};
  sync();
  if(chosen())inspect(chosen());
})();
