// A selection is edited locally. Only the committed strokes become a mask.
function canvas(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
export function paintRepair(photo,initial){
  return new Promise(resolve=>{
    const d=document.createElement('dialog'),w=photo.naturalWidth,h=photo.naturalHeight;
    d.id='repairEditor';d.setAttribute('aria-labelledby','paintTitle');
    d.innerHTML=`
      <header class="mask-head">
        <h2 id="paintTitle">涂抹移除</h2>
        <button id="paintUndo" title="撤销 Ctrl+Z" aria-label="撤销笔画">${svg('undo')}</button>
        <button id="paintRedo" title="重做 Ctrl+Shift+Z" aria-label="重做笔画">${svg('redo')}</button>
        <button id="paintCancel">取消</button>
        <button id="paintDone" class="primary">完成涂抹</button>
      </header>
      <div class="paint-layout">
        <div id="paintViewport" tabindex="0" aria-label="修补画布">
          <div class="paint-plane"><div id="paintBoard"><canvas id="paintInk" aria-label="在图片上涂抹"></canvas><i id="paintRing" hidden></i></div></div>
        </div>
        <aside class="paint-options">
          <div class="ai-choices" role="group" aria-label="工具">
            <button id="paintAdd" aria-pressed="true">涂抹</button>
            <button id="paintSubtract" aria-pressed="false">擦除笔迹</button>
          </div>
          <label class="mask-setting">画笔大小<output id="paintSizeLabel"></output>
            <input id="paintSize" type="range" min="1" max="${Math.max(100,Math.min(600,Math.ceil(Math.max(w,h)/3)))}" value="${initial?.size||Math.max(5,Math.round(Math.max(w,h)/20))}">
          </label>
          <label class="mask-setting">向内羽化<output id="paintFeatherLabel"></output>
            <input id="paintFeather" type="range" min="0" max="12" step=".5" value="${initial?.feather??1.5}">
          </label>
          <div class="mask-actions"><button class="outline" id="paintClear">清空笔迹</button><button class="outline" id="paintHand">平移</button></div>
          <div class="paint-zoom"><button id="paintOut" aria-label="缩小">−</button><button id="paintFit" title="适应窗口"></button><button id="paintIn" aria-label="放大">＋</button></div>
          <p>涂满需要移除的部分，稍微盖住边缘。只有红色区域会被替换。</p>
          <p class="paint-help">滚轮缩放，空格拖动。按住 Alt 临时切换工具，方括号调整大小。</p>
          <p id="paintStatus" role="status"></p>
        </aside>
      </div>`;
    const get=id=>d.querySelector('#'+id);
    const view=get('paintViewport'),board=get('paintBoard'),ink=get('paintInk'),ring=get('paintRing');
    ink.width=w;ink.height=h;
    const source=photo.cloneNode();source.draggable=false;source.alt='原图';board.prepend(source);
    const g=ink.getContext('2d',{willReadFrequently:true}),base=canvas(w,h);
    if(initial)base.getContext('2d').drawImage(initial.mask,0,0);
    let zoom=1,erase=false,hand=false,space=false,drag=null,pointer=null,answer=null;
    const history=[],future=[];
    function ui(){
      get('paintUndo').disabled=!history.length;get('paintRedo').disabled=!future.length;
      get('paintAdd').setAttribute('aria-pressed',!erase&&!hand);
      get('paintSubtract').setAttribute('aria-pressed',erase&&!hand);
      get('paintHand').setAttribute('aria-pressed',hand);
      get('paintSizeLabel').value=get('paintSize').value+' px';
      get('paintFeatherLabel').value=get('paintFeather').value+' px';
      get('paintFit').textContent=Math.round(100*zoom)+'%';
      view.classList.toggle('move',hand||space||!!drag?.pan);cursor();
    }
    function cursor(){
      ring.hidden=true;
      if(!pointer||space||hand||drag?.pan||pointer.touch)return;
      const rect=board.getBoundingClientRect(),x=pointer.x-rect.left,y=pointer.y-rect.top;
      if(x<0||x>=rect.width||y<0||y>=rect.height)return;
      ring.style.left=x+'px';ring.style.top=y+'px';
      ring.style.width=ring.style.height=Math.max(4,zoom*get('paintSize').valueAsNumber)+'px';
      ring.hidden=false;
    }
    function size(next,x,y){
      if(drag)return;
      const rect=view.getBoundingClientRect(),area=board.getBoundingClientRect();
      x??=rect.left+rect.width/2;y??=rect.top+rect.height/2;
      const u=(x-area.left)/zoom,v=(y-area.top)/zoom;
      zoom=Math.max(.01,Math.min(32,next));
      board.style.width=w*zoom+'px';board.style.height=h*zoom+'px';
      const now=board.getBoundingClientRect();
      view.scrollLeft+=now.left+u*zoom-x;view.scrollTop+=now.top+v*zoom-y;ui();
    }
    function fit(){
      if(!d.open)return;
      size(Math.min(4,(view.clientWidth-32)/w,(view.clientHeight-32)/h));
      view.scrollLeft=view.scrollTop=0;
    }
    function line(ctx,stroke,a,b){
      ctx.save();ctx.globalCompositeOperation=stroke.erase?'destination-out':'source-over';
      ctx.fillStyle=ctx.strokeStyle='#ff294f';ctx.lineWidth=stroke.size;ctx.lineCap='round';
      ctx.beginPath();
      if(!a){ctx.arc(b.x,b.y,stroke.size/2,0,Math.PI*2);ctx.fill();}
      else{ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
      ctx.restore();
    }
    function replay(ctx,item){
      if(item.clear)ctx.clearRect(0,0,w,h);
      else item.points.forEach((b,i)=>line(ctx,item,item.points[i-1],b));
    }
    function redraw(){
      g.clearRect(0,0,w,h);g.drawImage(base,0,0);
      history.forEach(item=>replay(g,item));ui();
    }
    function record(item){
      history.push(item);future.length=0;
      if(history.length>80)replay(base.getContext('2d'),history.shift());
      get('paintStatus').textContent='';ui();
    }
    function point(e){
      const r=ink.getBoundingClientRect();
      return {x:(e.clientX-r.left)*w/r.width,y:(e.clientY-r.top)*h/r.height};
    }
    function draw(e){
      const b=point(e),s=drag.stroke,a=s.points.at(-1);
      if(a&&a.x===b.x&&a.y===b.y)return;
      line(g,s,a,b);s.points.push(b);
    }
    view.onpointerdown=e=>{
      if(drag||e.button>1)return;
      const pan=hand||space||e.button===1;
      if(!pan&&e.target!==ink)return;
      e.preventDefault();view.focus({preventScroll:true});view.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,pan,x:e.clientX,y:e.clientY,left:view.scrollLeft,top:view.scrollTop};
      if(!pan){drag.stroke={points:[],size:get('paintSize').valueAsNumber,erase:e.altKey?!erase:erase};draw(e);}
      ui();
    };
    view.onpointermove=e=>{
      if(drag&&drag.id!==e.pointerId)return;
      pointer={x:e.clientX,y:e.clientY,touch:e.pointerType==='touch'};cursor();
      if(drag?.pan){view.scrollLeft=drag.left+drag.x-e.clientX;view.scrollTop=drag.top+drag.y-e.clientY;}
      else if(drag)draw(e);
    };
    function end(e){
      if(!drag||drag.id!==e.pointerId)return;
      if(drag.stroke){
        if(e.type==='pointerup'){draw(e);record(drag.stroke);}
        else redraw();
      }
      drag=null;ui();
    }
    view.onpointerup=view.onpointercancel=view.onlostpointercapture=end;
    view.onpointerleave=()=>{pointer=null;cursor();};
    view.onwheel=e=>{e.preventDefault();size(zoom*Math.exp(-Math.sign(e.deltaY)*.18),e.clientX,e.clientY);};
    get('paintUndo').onclick=()=>{if(!drag&&history.length){future.push(history.pop());redraw();}};
    get('paintRedo').onclick=()=>{if(!drag&&future.length){history.push(future.pop());redraw();}};
    get('paintClear').onclick=()=>{if(!drag){record({clear:true});redraw();}};
    get('paintIn').onclick=()=>size(zoom*1.25);get('paintOut').onclick=()=>size(zoom/1.25);
    get('paintFit').onclick=fit;
    get('paintSize').oninput=get('paintFeather').oninput=ui;
    get('paintAdd').onclick=()=>{hand=erase=false;ui();};
    get('paintSubtract').onclick=()=>{hand=false;erase=true;ui();};
    get('paintHand').onclick=()=>{hand=!hand;ui();};
    d.onkeydown=e=>{
      if(e.isComposing)return;
      const key=e.key.toLowerCase(),cmd=e.ctrlKey||e.metaKey;
      if(cmd&&key==='z')get(e.shiftKey?'paintRedo':'paintUndo').click();
      else if(cmd&&key==='y')get('paintRedo').click();
      else if(!cmd&&(key==='['||key===']')){
        const bar=get('paintSize');bar.value=bar.valueAsNumber+(key==='['?-1:1)*Math.ceil(bar.valueAsNumber*.12);ui();
      }else if(!cmd&&key===' '&&!e.target.closest('button,input')){space=true;ui();}
      else if(!cmd&&['x','b','e'].includes(key)){hand=false;erase=key==='x'?!erase:key==='e';ui();}
      else return;
      e.stopPropagation();e.preventDefault();
    };
    d.onkeyup=e=>{if(e.key===' '){space=false;ui();}};
    const blur=()=>{space=false;ui();};
    get('paintCancel').onclick=()=>d.close();
    get('paintDone').onclick=()=>{
      if(drag)return;
      const data=g.getImageData(0,0,w,h).data;
      let left=w,right=-1,top=h,bottom=-1;
      for(let i=3;i<data.length;i+=4)if(data[i]){
        const k=i>>2,x=k%w,y=(k-x)/w;
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
      if(right<left){get('paintStatus').textContent='请先涂抹要修改的部分。';return;}
      const check=canvas(w,h),test=check.getContext('2d',{willReadFrequently:true});
      test.drawImage(photo,0,0);test.globalCompositeOperation='destination-in';test.drawImage(ink,0,0);
      const visible=test.getImageData(left,top,right-left+1,bottom-top+1).data;
      check.width=1;
      let found=false;
      for(let i=3;i<visible.length;i+=4)if(visible[i]){found=true;break;}
      if(!found){get('paintStatus').textContent='当前笔迹只覆盖了透明部分，请涂抹图片内容。';return;}
      answer={mask:ink,size:get('paintSize').valueAsNumber,feather:get('paintFeather').valueAsNumber,
        bounds:{x:left,y:top,w:right-left+1,h:bottom-top+1}};
      d.close();
    };
    d.onclose=()=>{
      removeEventListener('resize',fit);removeEventListener('blur',blur);
      base.width=1;d.remove();resolve(answer);
    };
    document.body.append(d);d.showModal();redraw();fit();view.focus({preventScroll:true});
    addEventListener('resize',fit);addEventListener('blur',blur);
  });
}
