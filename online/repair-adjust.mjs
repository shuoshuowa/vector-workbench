import {identity,drawPatch,covers} from './repair-alignment.mjs';

// The full-resolution pixels and original mask are immutable while the
// adjustment dialog is open. Moving the patch never resamples a prior edit.
export async function adjustRepair(draft,generated,result,automatic){
  const {rect,bounds,photo,mask}=draft;
  const bitmap=await createImageBitmap(result.grayBlob);
  const alpha=PixelMask.alphaCanvas(bitmap,mask.width,mask.height);
  bitmap.close();
  const pad=Math.max(48,Math.round(Math.max(bounds.w,bounds.h)*.4));
  const x=Math.max(0,bounds.x-pad),y=Math.max(0,bounds.y-pad);
  const w=Math.min(mask.width,bounds.x+bounds.w+pad)-x,h=Math.min(mask.height,bounds.y+bounds.h+pad)-y;
  const clip=PixelMask.canvas(w,h);
  clip.getContext('2d').drawImage(alpha,-x,-y);alpha.width=1;
  const layer=PixelMask.canvas(w,h),patch=layer.getContext('2d');
  const d=document.createElement('dialog');d.id='repairAdjust';
  d.setAttribute('aria-labelledby','adjustTitle');
  d.innerHTML=`
    <header class="mask-head">
      <h2 id="adjustTitle">修补对齐</h2>
      <button id="adjustCancel">取消</button>
      <button id="adjustOK" class="primary">确认位置</button>
    </header>
    <div class="adjust-layout">
      <div class="adjust-work">
        <div id="adjustViewport" tabindex="0"><div><canvas id="adjustCanvas" aria-label="拖动修补图，空格拖动画面"></canvas></div></div>
        <div class="adjust-bar">
          <button id="adjustCompare" class="outline">按住看原图</button>
          <button id="adjustMinus" aria-label="缩小">−</button>
          <button id="adjustFit" title="适应窗口"></button>
          <button id="adjustPlus" aria-label="放大">＋</button>
        </div>
      </div>
      <section class="adjust-options">
        <strong>移动修补内容</strong>
        <p>拖动图片对齐接缝，笔迹范围保持不动。</p>
        <div class="adjust-xy">
          <label>水平偏移 (px)<input id="adjustX" type="number" step="0.25"></label>
          <label>垂直偏移 (px)<input id="adjustY" type="number" step="0.25"></label>
        </div>
        <label class="adjust-scale">缩放 <output id="adjustValue"></output>
          <input id="adjustScale" type="range" min="85" max="115" step="0.05">
        </label>
        <label class="adjust-outline"><input type="checkbox" id="adjustEdges">显示笔迹边界</label>
        <div class="mask-actions">
          <button class="outline" id="adjustAuto">自动对齐</button>
          <button class="outline" id="adjustReset">原始位置</button>
        </div>
        <p id="adjustHint">方向键移动 1 px，按住 Shift 移动 0.25 px。滚轮缩放，按住空格平移画面。</p>
        <p id="adjustMessage" role="status"></p>
      </section>
    </div>`;
  const get=id=>d.querySelector('#'+id),c=get('adjustCanvas'),view=get('adjustViewport');
  c.width=w;c.height=h;
  const g=c.getContext('2d');
  let t={...result.transform},compare=false,zoom=1,space=false,drag=null,outline=null,chosen=null,frame=null;
  function draw(){
    frame=null;
    g.clearRect(0,0,w,h);g.drawImage(photo,-x,-y);
    if(compare)return;
    patch.save();patch.clearRect(0,0,w,h);
    patch.translate(-x,-y);drawPatch(patch,generated,rect,t);
    patch.restore();patch.save();
    patch.globalCompositeOperation='destination-in';patch.drawImage(clip,0,0);patch.restore();
    g.drawImage(layer,0,0);
    if(get('adjustEdges').checked){
      if(!outline){
        outline=PixelMask.canvas(w,h);
        const o=outline.getContext('2d');o.drawImage(clip,0,0);
        o.globalCompositeOperation='destination-in';
        for(const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]])o.drawImage(clip,dx,dy);
        o.globalCompositeOperation='source-out';o.drawImage(clip,0,0);
        o.globalCompositeOperation='source-in';o.fillStyle='#fe2a58';o.fillRect(0,0,w,h);
      }
      g.drawImage(outline,0,0);
    }
  }
  function paint(){if(frame===null)frame=requestAnimationFrame(draw);}
  const round=n=>Math.round(n*1000)/1000;
  const ranges={x:Math.max(5,rect.w*.15),y:Math.max(5,rect.h*.15)};
  function sync(inputs=true){
    if(inputs){
      get('adjustX').value=round(t.x);get('adjustY').value=round(t.y);
      get('adjustScale').value=t.scale*100;
    }
    get('adjustValue').value=round(t.scale*100)+'%';
    const ok=covers(rect,bounds,t);
    get('adjustOK').disabled=!ok;
    get('adjustMessage').textContent=ok?'':'偏移过大，修补图无法覆盖完整笔迹。';
    paint();
  }
  function change(dx,dy){
    t.x=Math.max(-ranges.x,Math.min(ranges.x,t.x+dx));
    t.y=Math.max(-ranges.y,Math.min(ranges.y,t.y+dy));
    sync();
  }
  for(const axis of ['x','y']){
    const field=get('adjust'+axis.toUpperCase());
    field.oninput=()=>{if(Number.isFinite(field.valueAsNumber)){t[axis]=field.valueAsNumber;sync(false);}};
    field.onchange=()=>sync();
  }
  get('adjustScale').oninput=e=>{t.scale=e.target.valueAsNumber/100;sync(false);};
  get('adjustEdges').onchange=paint;
  get('adjustReset').onclick=()=>{t=identity();sync();};
  get('adjustAuto').onclick=()=>{t={...automatic};sync();};
  get('adjustAuto').disabled=!automatic.matched;
  get('adjustAuto').title=automatic.matched?'恢复自动估算的位置':'未找到可靠的匹配，请手动微调';
  function setZoom(next,px,py){
    if(drag)return;
    const b=view.getBoundingClientRect(),old=c.getBoundingClientRect();
    px??=b.left+view.clientWidth/2;py??=b.top+view.clientHeight/2;
    const u=(px-old.left)/zoom,v=(py-old.top)/zoom;
    zoom=Math.min(24,Math.max(.01,next));
    c.style.width=w*zoom+'px';c.style.height=h*zoom+'px';
    const now=c.getBoundingClientRect();
    view.scrollLeft+=now.left+u*zoom-px;view.scrollTop+=now.top+v*zoom-py;
    get('adjustFit').textContent=Math.round(zoom*100)+'%';
  }
  const fit=()=>setZoom(Math.min(3,(view.clientWidth-32)/w,(view.clientHeight-32)/h));
  get('adjustFit').onclick=fit;get('adjustMinus').onclick=()=>setZoom(zoom/1.3);get('adjustPlus').onclick=()=>setZoom(zoom*1.3);
  view.onwheel=e=>{e.preventDefault();setZoom(zoom*Math.exp(-.16*Math.sign(e.deltaY)),e.clientX,e.clientY);};
  view.onpointerdown=e=>{
    if(drag||e.button>1)return;
    e.preventDefault();view.focus({preventScroll:true});view.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,pan:space||e.target!==c||e.button===1};
  };
  view.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    drag.x=e.clientX;drag.y=e.clientY;
    if(drag.pan){view.scrollLeft-=dx;view.scrollTop-=dy;}
    else change(dx/zoom,dy/zoom);
  };
  view.onlostpointercapture=view.onpointerup=view.onpointercancel=()=>{drag=null;};
  const before=get('adjustCompare');
  before.onpointerdown=e=>{e.preventDefault();before.setPointerCapture(e.pointerId);compare=true;paint();};
  before.onlostpointercapture=before.onpointercancel=()=>{compare=false;paint();};
  d.onkeydown=e=>{
    if(e.target.closest('input')||e.isComposing)return;
    const step=e.shiftKey ? .25 : 1;
    const moves={ArrowRight:[step,0],ArrowLeft:[-step,0],ArrowDown:[0,step],ArrowUp:[0,-step]};
    if(moves[e.key])change(...moves[e.key]);
    else if(e.key===' '){if(e.target===before){compare=true;paint();}else space=true;}
    else return;
    e.preventDefault();e.stopPropagation();
  };
  d.onkeyup=e=>{if(e.key===' '){space=compare=false;paint();}};
  const blur=()=>{space=compare=false;paint();};
  return new Promise(resolve=>{
    get('adjustCancel').onclick=()=>d.close();
    get('adjustOK').onclick=()=>{if(covers(rect,bounds,t)){chosen=t;d.close();}};
    d.onclose=()=>{
      removeEventListener('resize',fit);removeEventListener('blur',blur);
      cancelAnimationFrame(frame);clip.width=layer.width=c.width=1;if(outline)outline.width=1;
      d.remove();resolve(chosen);
    };
    document.body.append(d);d.showModal();fit();sync();view.focus({preventScroll:true});
    addEventListener('resize',fit);addEventListener('blur',blur);
  });
}
