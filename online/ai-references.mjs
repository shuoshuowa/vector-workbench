import {maxImageBytes,maxReferences,uploadCost} from './ai-upload.mjs';

const board=()=>doc()?VectorBrowser.artboards()[doc().page]:null;
function selectArea(){
  const paper=document.getElementById('paper'),rect=paper.getBoundingClientRect();
  if(!rect.width||!rect.height||document.body.classList.contains('board-overview'))
    throw Error('请先进入要框选的画板。');
  return new Promise(resolve=>{
    const cover=document.createElement('div');
    cover.id='aiCapture';cover.tabIndex=0;
    cover.innerHTML='<div>在画板内拖动框选 <button type="button">取消</button></div><i hidden></i>';
    const outline=cover.querySelector('i'),viewport=document.getElementById('viewport').getBoundingClientRect();
    document.body.append(cover);cover.focus({preventScroll:true});
    const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
    let start=null,area=null;
    const coords=e=>({
      x:clamp(e.clientX,Math.max(rect.left,viewport.left),Math.min(rect.right,viewport.right)),
      y:clamp(e.clientY,Math.max(rect.top,viewport.top),Math.min(rect.bottom,viewport.bottom))
    });
    function finish(value){
      removeEventListener('resize',cancel);removeEventListener('blur',cancel);
      removeEventListener('keydown',onKey,true);cover.remove();resolve(value);
    }
    const cancel=()=>finish(null);
    function onKey(e){e.stopPropagation();e.preventDefault();if(e.key==='Escape')cancel();}
    addEventListener('keydown',onKey,true);addEventListener('blur',cancel);addEventListener('resize',cancel);
    cover.querySelector('button').onclick=cancel;
    cover.onpointerdown=e=>{
      if(start||e.button!==0||e.target!==cover)return;
      const p=coords(e);
      if(p.x!==e.clientX||p.y!==e.clientY)return;
      e.preventDefault();start={...p,id:e.pointerId};cover.setPointerCapture(e.pointerId);
    };
    cover.onpointermove=e=>{
      if(start?.id!==e.pointerId)return;
      const p=coords(e),x=Math.min(start.x,p.x),y=Math.min(start.y,p.y);
      const w=Math.abs(p.x-start.x),h=Math.abs(p.y-start.y);
      outline.hidden=false;
      Object.assign(outline.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
      area=w>=3&&h>=3?{x:(x-rect.left)/rect.width,y:(y-rect.top)/rect.height,w:w/rect.width,h:h/rect.height}:null;
    };
    cover.onpointerup=e=>{
      if(start?.id!==e.pointerId)return;
      cover.onpointermove(e);finish(area);
    };
    cover.onpointercancel=cancel;
  });
}
async function pngCanvas(image){
  const w=image.width,h=image.height;
  const k=Math.min(1,4096/Math.max(w,h),Math.sqrt(12e6/(w*h)));
  const c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
  const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(image,0,0,c.width,c.height);
  const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));
  c.width=c.height=1;
  if(!blob)throw Error('无法转换这张图片。');
  return blob;
}
async function snapshot(source){
  let blob=source.blob;
  let image=await createImageBitmap(blob);
  try{
    if(source.local||blob.size>maxImageBytes){
      blob=await pngCanvas(image);
      while(blob.size>maxImageBytes){
        const next=document.createElement('canvas');
        next.width=Math.max(1,Math.round(image.width*.75));next.height=Math.max(1,Math.round(image.height*.75));
        next.getContext('2d').drawImage(image,0,0,next.width,next.height);
        image.close();image=await createImageBitmap(next);next.width=1;
        blob=await pngCanvas(image);
      }
    }
  }finally{image.close();}
  image=await createImageBitmap(blob);
  try{
    const {width,height}=image;
    return {...source,width,height,blob,cost:uploadCost(blob.size),preview:URL.createObjectURL(blob)};
  }finally{image.close();}
}
function preview(item){
  const d=document.createElement('dialog');d.className='ai-ref-preview';
  const img=document.createElement('img'),name=document.createElement('p'),close=document.createElement('button');
  img.src=item.preview;img.alt=item.label;
  name.textContent=item.label+' · '+item.width+' × '+item.height+' px';
  close.textContent='关闭';close.onclick=()=>d.close();d.onclose=()=>d.remove();
  d.append(img,name,close);document.body.append(d);d.showModal();
}
export function createReferences(root,onChange){
  const el=document.createElement('div');
  el.id='aiReferences';
  el.innerHTML=`
    <div class="ref-title"><strong>参考图</strong><small id="refCount"></small><button type="button" id="refClear">清空</button></div>
    <div id="refList"></div>
    <div class="ref-actions">
      <button type="button" id="refBoard">当前画板</button>
      <button type="button" id="refLayers">选中图层</button>
      <button type="button" id="refRegion">框选区域</button>
      <button type="button" id="refFile">本地图片</button>
    </div>
    <input type="file" id="refInput" hidden accept="image/png,image/jpeg,image/webp" multiple>
    <div id="refMessage" role="status"></div>`;
  root.querySelector('#genPrompt').parentElement.after(el);
  const get=id=>el.querySelector('#'+id);
  const items=[];
  let busy=false,epoch=0;
  const available=item=>item.receipt?.expires>Date.now()+60000;
  const charge=()=>items.reduce((sum,item)=>sum+(available(item)?0:item.cost),0);
  function draw(){
    get('refList').replaceChildren();
    get('refClear').hidden=!items.length;
    items.forEach((item,i)=>{
      const tile=document.createElement('div');tile.className='ref-tile';
      const view=document.createElement('button');view.type='button';view.className='ref-thumb';
      const img=document.createElement('img'),caption=document.createElement('span');
      img.src=item.preview;img.alt='';caption.textContent='图 '+(i+1);
      view.title=item.label+' · '+item.width+' × '+item.height+' px，点击预览';
      view.setAttribute('aria-label',view.title);view.append(img,caption);view.onclick=()=>preview(item);
      const remove=document.createElement('button');remove.type='button';remove.className='ref-remove';remove.textContent='×';
      remove.setAttribute('aria-label','移除第 '+(i+1)+' 张参考图');
      remove.onclick=()=>{items.splice(i,1);URL.revokeObjectURL(item.preview);draw();};
      tile.append(view,remove);
      if(i){
        const first=document.createElement('button');first.type='button';first.textContent='←';first.className='ref-first';
        first.title='移到前一位';first.onclick=()=>{items.splice(i,1);items.splice(i-1,0,item);draw();};
        tile.append(first);
      }
      get('refList').append(tile);
    });
    get('refMessage').textContent='';onChange(items[0]);
  }
  function reset(clear){
    epoch++;busy=false;
    if(clear){for(const r of items)URL.revokeObjectURL(r.preview);items.length=0;}
    else for(const r of items)delete r.receipt;
    draw();
  }
  async function add(source,files=[]){
    if(busy||working||root.querySelector('#aiParameters').disabled)return;
    const rev=epoch;busy=true;onChange();
    get('refMessage').textContent='正在本机读取…';
    const batch=[];
    try{
      if(source==='file'){
        if(files.length+items.length>maxReferences)throw Error('请减少参考图数量。');
        for(const file of files){
          if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('请选择 PNG、JPEG 或 WebP 图片。');
          batch.push(await snapshot({label:file.name,blob:file,local:true}));
        }
      }else{
        if(!doc())throw Error('请先打开文件或新建画板。');
        if(document.body.classList.contains('board-overview'))throw Error('请先退出画板总览。');
        if(source==='layers'&&!pickedIds().length)throw Error('先在画板上选择一个或多个可见图层。');
        const pending=edits();
        if(!pending.every(valid))throw Error('请先完成右侧属性修改。');
        let area=null;
        if(source==='region'){
          const token=board().token;
          root.hidden=true;
          try{area=await selectArea();}finally{root.hidden=false;}
          if(!area){get('refMessage').textContent='';return;}
          if(board()?.token!==token)throw Error('画板已切换，请重新框选。');
        }
        let problem;
        await run('正在读取参考图…',async()=>{
          for(const a of pending)await api('act',{action:{...a,id:selected}});
          if(layoutSteps.length)await commitLayout();
          const ids=source==='layers'?pickedIds().slice():[null];
          const b=board();
          try{
            if(!ids.length||ids.length+items.length>maxReferences)throw Error('请重新选择图层或减少参考图数量。');
            for(const id of ids){
              const layer=id==null?null:doc().items.find(item=>item.id===id);
              if(id!=null&&(!layer||layer.hidden))throw Error('请选择可见图层。');
              const {blob,bounds}=await VectorBrowser.reference({id,area});
              const label=layer?.name||(area?'框选区域 · ':'画板 · ')+b.name;
              batch.push(await snapshot({blob,label,placement:{...bounds,token:b.token}}));
            }
          }catch(e){problem=e;}
          document.getElementById('message').textContent=problem?'未添加参考图':'参考图已在本机准备好';
        },'inline');
        if(problem)throw problem;
        if(!batch.length)throw Error('请处理当前画板的编辑提示后重试。');
      }
      if(rev===epoch){items.push(...batch);batch.length=0;draw();}
    }catch(e){
      get('refMessage').textContent=e.message||'读取图片失败，请重试。';
    }finally{
      for(const r of batch)URL.revokeObjectURL(r.preview);
      if(rev===epoch){busy=false;onChange();}
    }
  }
  for(const [id,source] of [['refBoard','board'],['refLayers','layers'],['refRegion','region']])
    get(id).onclick=()=>add(source);
  get('refClear').onclick=()=>reset(true);
  get('refFile').onclick=()=>get('refInput').click();
  get('refInput').onchange=e=>{const files=[...e.target.files];e.target.value='';if(files.length)add('file',files);};
  root.addEventListener('dragover',e=>e.preventDefault());
  root.addEventListener('drop',e=>{
    e.preventDefault();
    if(!el.hidden&&e.dataTransfer.files.length)add('file',[...e.dataTransfer.files]);
  });
  root.addEventListener('paste',e=>{
    if(!el.hidden&&e.clipboardData.files.length){e.preventDefault();add('file',[...e.clipboardData.files]);}
  });
  return {items,charge,available,reset,get busy(){return busy;},
    sync(type,model){
      el.hidden=type!=='image';
      const limit=model?.limit;
      get('refCount').textContent=items.length+(limit==null?' 张':' / '+limit+' 张');
      get('refClear').hidden=!items.length;
      get('refCount').classList.toggle('invalid',items.length>limit);
    }};
}
