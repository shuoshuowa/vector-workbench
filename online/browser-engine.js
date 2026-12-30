(() => {
'use strict';
const M=VectorModel,F=VectorFormats,files=new Map();
const svgCache=new WeakMap();
let original=null,pages=[],idx=0,filename='',rev=0,serial=0,saved=0,stamp=0,preview='',selected=[],items=[],snapshots=[],cursor=0,download='',remapped={};
const current=()=>pages[idx],mapId=k=>remapped[k]||k;
const parents=[];
const previewIds=new WeakMap();let nextPreviewId=0;
function boardList(){return Artboards.list(pages).map(b=>{const p=pages[b.index];if(!previewIds.has(p))previewIds.set(p,++nextPreviewId);return {...b,ppi:+p.dataset.psdResolution||96,token:previewIds.get(p)};});}
const snapshot=()=>({smartSources:pages.smartSources,boards:Artboards.list(pages).map((b,i)=>({...b,edited:pages[i].dataset.layoutEdited==='1'})),pages:pages.map(p=>{if(!svgCache.has(p))svgCache.set(p,M.xml(p));return svgCache.get(p);}),idx,filename,stamp});
function unpackSnapshot(s){
  const roots=s.pages.map(M.parse);
  roots.smartSources=s.smartSources;
  s.boards?.forEach((b,i)=>{
    if(!roots[i])return;
    Artboards.set(roots[i],b);
    if(b.edited)roots[i].dataset.layoutEdited='1';else delete roots[i].dataset.layoutEdited;
  });
  Artboards.initialize(roots);M.resumeSerial(roots);return roots;
}
function restore(s){pages=unpackSnapshot(s);idx=s.idx;filename=s.filename;stamp=s.stamp;selected=[];}
function history(){snapshots.splice(cursor+1);snapshots.push(snapshot());while(snapshots.length>2&&(snapshots.length>12||snapshots.length*snapshots.at(-1).pages.reduce((n,s)=>n+s.length,0)>100*1024*1024))snapshots.shift();cursor=snapshots.length-1;}
function state(){const root=current(),bounds=root&&Artboards.viewBox(root);
 const parent=parents.at(-1);
 const smartContext=parent?{
   parent:parent.snap.filename,depth:parents.length,instances:parent.instances,changed:stamp!==parent.entered,
   unsavedParent:parents.some(entry=>entry.snap.stamp!==entry.saved)
 }:null;
 return {app:'vector-browser',smartContext,psd:true,realtimeBatch:true,cloneBatch:true,layoutBatch:true,historyCache:true,svgScene:true,drawingTools:1,sample:"折序 F/01 · 两页说明书",version:rev,
  document:root?{name:filename,unit:root.dataset.boardUnit||'mm',ppi:+root.dataset.psdResolution||96,effects:root.dataset.effects==='1',page:idx,pages:pages.length,width:bounds.width,height:bounds.height,items:structuredClone(items),selected:selected.length===1?selected[0]:null,selection:selected.slice(),preview,canUndo:cursor>0,canRedo:cursor<snapshots.length-1,edited:stamp!==saved,remapped:{...remapped}}:null};}
function render(){const prev=preview;preview='';if(current()){VectorEffects.refresh(current());VectorStroke.refresh(current());items=M.measure(current(),pages.smartSources);const svg=M.xml(current());preview=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));}else items=[];
  if(prev)setTimeout(()=>URL.revokeObjectURL(prev),30000);}
let workspaceId=sessionStorage.getItem('vq-browser-project');if(!workspaceId){workspaceId=crypto.randomUUID();sessionStorage.setItem('vq-browser-project',workspaceId);}
const database=new Promise(resolve=>{try{const r=indexedDB.open('vq-browser-workbench',1);r.onupgradeneeded=()=>r.result.createObjectStore('tabs');r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(null);}catch{resolve(null);}});
async function persist(){
  const db=await database;if(!db)return;
  try{
    const st=db.transaction('tabs','readwrite').objectStore('tabs');
    const stack=parents.map(({snap,original,saved,id,sourceId,entered,instances})=>({snap,original,saved,id,sourceId,entered,instances}));
    if(current())st.put({snap:snapshots[cursor],idx,rev,saved,original,stack,serial},workspaceId);
    else st.delete(workspaceId);
  }catch{}
}
const ready=(async()=>{const db=await database;if(!db)return;const r=db.transaction('tabs').objectStore('tabs').get(workspaceId);const rec=await new Promise(ok=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>ok(null);});
  if(rec?.snap){restore(rec.snap);parents.push(...(rec.stack||[]));for(const p of pages)await VectorFonts.hydrate(p);original=rec.original;idx=rec.idx;rev=rec.rev;serial=rec.serial??stamp;saved=rec.saved;let pending=null;try{pending=JSON.parse(sessionStorage.getItem('vq-layout-draft')||'null');}catch{}
    const touched=new Set((pending?.version===rev?pending.steps:[])?.flat().flatMap(m=>[m.id,m.source])||[]);
    let changed=false;pages.forEach((root,i)=>{if(VectorParagraphs.prepare(root,i===idx?touched:undefined))changed=true;});
    snapshots=[changed?snapshot():rec.snap];if(changed)persist();render();}})();
function shiftUnique(e){const c=M.clone(e);e.after(c);return c;}
async function editSmart(id){
  const info=SmartObjects.describe(row(id),pages.smartSources);
  if(!info?.id||info.missing)throw Error('找不到嵌入源文件，请从原始 PSD 重新打开。');
  const source=pages.smartSources.get(info.id);
  const instances=SmartObjects.placements(pages,info.id).length;
  const child=await SmartObjects.open(source);
  Artboards.initialize(child);
  const entered=++serial;
  parents.push({snap:snapshot(),roots:pages,snapshots,cursor,saved,original,id,sourceId:info.id,instances,entered});
  pages=child;idx=0;filename=source.name;original=null;
  stamp=saved=entered;selected=[];remapped={};snapshots=[];cursor=0;history();
}
async function leaveSmart(apply){
  const parent=parents.at(-1);
  if(!parent)throw Error('已经位于主文档。');
  const changed=apply&&stamp!==parent.entered;
  const roots=parent.roots||unpackSnapshot(parent.snap);
  if(!parent.roots)for(const p of roots)await VectorFonts.hydrate(p);
  // Prepare all placements before committing, so failures leave the nested document open.
  const next=changed?await SmartObjects.apply(roots,parent.sourceId,pages):roots;
  parents.pop();
  pages=next;idx=parent.snap.idx;filename=parent.snap.filename;original=parent.original;
  saved=parent.saved;stamp=parent.snap.stamp;selected=[parent.id];remapped={};
  snapshots=parent.snapshots||[parent.snap];cursor=parent.cursor??0;
  if(changed){snapshots[cursor]=parent.snap;stamp=++serial;history();}
}
function row(k){const e=M.find(current(),mapId(k));if(!e)throw Error('对象已发生变化，请重新选择。');return e;}
function paintTarget(e){if(e.dataset.kind==='mask')return M.clipRect(current(),e)||e;return e;}
async function action(a){
  const p=current(),v=p.viewBox.baseVal;M.mount(p);let e=a.id?row(a.id):null;
  if(parents.length&&['pageAdd','pageCopy','pageDelete'].includes(a.kind))throw Error('智能对象内容使用单个画板。');
  switch(a.kind){
    case 'pixelMask':{
      const file=files.get(a.asset);
      try{
        PixelMask.change(p,e,a.operation,file?await F.dataURL(file):null);
      }finally{
        if(a.asset)files.delete(a.asset);
      }
      break;
    }
    case 'smartRecover':{
      const file=files.get(a.asset);
      try{
        if(!file||!/.(psd|psb)$/i.test(file.name))throw Error('请选择原始 PSD 或 PSB 文件。');
        SmartObjects.reconnect(pages,e,await F.open(file));
      }finally{files.delete(a.asset);}
      break;
    }
    case 'smartReplace':{
      const f=files.get(a.asset),info=SmartObjects.describe(e,pages.smartSources);
      if(!f||!info?.id)throw Error('请重新选择智能对象和替换文件。');
      const content=await F.open(f,true);
      if(content.length!==1)throw Error('请选择单画板文件替换内容。');
      pages=await SmartObjects.apply(pages,info.id,content,f.name);
      break;
    }
    case 'shape':case 'rectangle':e=M.newShape(a);p.append(e);break;
    case 'layerState':{
      if(a.field==='lock'){
        if(a.enabled)e.dataset.vqLocked='1';else delete e.dataset.vqLocked;
      }else if(a.field==='hide'){
        // A hidden clipping base also hides its contents, while keeping each child's own visibility.
        const stack=e.parentElement.hasAttribute('data-psd-base')?e.closest('[data-psd-clip-stack]'):null;
        const target=stack||e;
        if(a.enabled){
          e.dataset.vqHidden='1';target.dataset.vqHidden='1';
          target.dataset.previousDisplay=target.getAttribute('display')||'';
          target.setAttribute('display','none');
        }else{
          delete e.dataset.vqHidden;delete target.dataset.vqHidden;
          if(target.dataset.previousDisplay)target.setAttribute('display',target.dataset.previousDisplay);
          else target.removeAttribute('display');
          delete target.dataset.previousDisplay;
        }
      }else throw Error('未知图层操作。');
      return (a.ids||[]).map(mapId).filter(id=>id!==M.id(e)||!a.enabled);
    }
    case 'addText':e=M.mark(M.make('text',{x:0,y:0,transform:'translate('+v.width*.35+' '+v.height*.45+')','font-size':16*M.PT,'font-family':'sans-serif',fill:'#000000'}),'text');e.textContent='新增文字';p.append(e);VectorParagraphs.store(e,{x:0,y:0,width:40,leading:1.2});break;
    case 'text':M.setText(e,a);break;
    case 'appearance':VectorEffects.commit(p,e,a.fx);break;
    case 'typeStyle':VectorTextStyle.commit(p,e,a.style);break;
    case 'paragraph':VectorParagraphs.store(e,a.frame);M.setText(e,{value:e.dataset.text??e.textContent});break;
    case 'geometry':M.geom(p,e,a);break;
    case 'round':M.setCornerRadius(M.cornerAxes(p,e),a.radii??a.r);break;
    case 'stroke':{const t=paintTarget(e),m=M.world(p,e);const width=a.width*M.PT/(Math.hypot(m.c,m.d)||1),ink=a.color||t.dataset.strokeInk||t.style.stroke||'#242735';if(VectorStroke.eligible(t)){VectorStroke.store(t,a.position||t.dataset.strokePosition||(getComputedStyle(t).stroke==='none'?'outside':'center'),ink,width,a.enabled);}else{t.style.stroke=a.enabled?ink:'none';t.style.strokeWidth=width+'px';}break;}
    case 'color':{const f=VectorEffects.read(e);if(f){e.dataset.solidFill=a.color;if(f.gradient)VectorEffects.commit(p,e,{...f,gradient:null});}}for(const t of [e,...e.querySelectorAll('tspan')])t.style.fill=a.enabled===false?'none':a.color;break;
    case 'duplicate':{e=shiftUnique(e);M.move(p,e,new DOMMatrix().translate(3,3));break;}
    case 'delete':e.remove();PixelMask.collect(p);return [];
    case 'order':{const nodes=a.ids?.length?a.ids.map(row):[e];VectorStack.reorder(p,nodes,a.direction,a.source?row(a.source):null);return nodes.map(M.id);}
    case 'pageAdd':case 'pageCopy':idx=Artboards.modify(pages,idx,{op:a.kind==='pageAdd'?'add':'duplicate'});current().dataset.layoutEdited='1';return [];
    case 'pageDelete':if(pages.length<=1)throw Error('至少需要一页');pages.splice(idx,1);idx=Math.min(idx,pages.length-1);return [];
    case 'pageSize':if(validBoardUnit(a.unit)&&a.unit!==(p.dataset.boardUnit||'mm')){p.dataset.boardUnit=a.unit;p.dataset.unitChanged='1';}p.setAttribute('width',a.w+'mm');p.setAttribute('height',a.h+'mm');p.setAttribute('viewBox','0 0 '+a.w+' '+a.h);return [];
    case 'importArtwork':{
      const f=files.get(a.asset);if(!f)throw Error('请重新选取源文件。');
      if(/^image\/(png|jpeg)/.test(f.type))return action({kind:'addPicture',asset:a.asset});
      const roots=await F.open(f),src=roots[(a.sheet||1)-1];if(!src)throw Error('源文件没有该页。');e=M.mark(M.make('g'),'group',f.name);
      if(roots.smartSources?.size)pages.smartSources=new Map([...(pages.smartSources||[]),...roots.smartSources]);
      const tree=M.clone(src);for(const n of tree.querySelectorAll('[data-vq]'))n.removeAttribute('data-vq');
      e.append(...tree.childNodes);p.append(e);const b=M.box(p,e),s=Math.min(1,v.width*.8/b.w,v.height*.8/b.h);M.geom(p,e,{x:(v.width-b.w*s)/2,y:(v.height-b.h*s)/2,w:b.w*s,h:b.h*s});break;}
    case 'repairPatch':{
      const source=files.get(a.asset),mask=files.get(a.maskAsset),box=a.placement;
      try{
        if(!source||!mask||!box||box.token!==boardList()[idx]?.token)throw Error('画板已更改，请重新选择修补区域。');
        if(![box.x,box.y,box.w,box.h].every(Number.isFinite)||box.w<=0||box.h<=0)throw Error('修补区域无效。');
        const [data,gray]=await Promise.all([F.dataURL(source),F.dataURL(mask)]);
        e=M.mark(M.make('image',{x:box.x,y:box.y,width:box.w,height:box.h,href:data,preserveAspectRatio:'none'}),'image','AI 局部修补');
        p.append(e);PixelMask.change(p,e,'set',gray);
      }finally{files.delete(a.asset);files.delete(a.maskAsset);}
      break;
    }
    case 'addPicture':case 'picture':{const f=files.get(a.asset);if(!f)throw Error('请重新选取图片');const data=await F.dataURL(f),im=await F.image(data),ratio=Math.min(v.width*.65/im.width,v.height*.65/im.height,25.4/96),w=im.width*ratio,h=im.height*ratio;
      let rect={x:(v.width-w)/2,y:(v.height-h)/2,width:w,height:h};
      const box=a.placement;
      if(a.kind==='addPicture'&&box&&box.token===boardList()[idx]?.token&&[box.x,box.y,box.w,box.h].every(Number.isFinite)&&box.w>0&&box.h>0){
        const fit=Math.min(box.w/im.width,box.h/im.height);
        rect={x:box.x+(box.w-im.width*fit)/2,y:box.y+(box.h-im.height*fit)/2,width:im.width*fit,height:im.height*fit};
      }
      const pic=M.mark(M.make('image',{...rect,href:data}),'image',f.name);p.append(pic);if(e){e=M.frame(p,e,pic,true);pic.remove();}else e=pic;break;}
    case 'usePhoto':{const src=row(a.source),pic=src.localName==='image'?src:src.querySelector('image');if(!pic)throw Error('请选择一张图片');e=M.frame(p,e,pic,false);break;}
    case 'crop':{const pic=e.querySelector('image');if(!pic)throw Error('这个图片框没有照片。');const b=M.box(p,pic),cx=b.x+b.w/2,cy=b.y+b.h/2;M.move(p,pic,new DOMMatrix().translate(cx+a.dx,cy+a.dy).scale(a.factor).translate(-cx,-cy));break;}
    case 'release':{const pic=e.querySelector('image');if(!pic)throw Error('请选择图片框。');const mat=M.world(p,pic);e.before(pic);M.transform(pic,M.world(p,pic.parentElement).inverse().multiply(mat));M.mark(pic,'image');e.remove();e=pic;break;}
    case 'multi':{const nodes=a.ids.map(row);if(a.operation==='group'){const g=M.mark(M.make('g'),'group');p.append(g);for(const n of nodes){const t=M.world(p,n);g.append(n);M.transform(n,t);n.dataset.member=n.dataset.kind;n.removeAttribute('data-vq');}e=g;}
      else if(a.operation==='move'){for(const n of nodes)M.move(p,n,new DOMMatrix().translate(a.dx,a.dy));return nodes.map(M.id);}
      else throw Error('请选择有效的多选操作。');break;}
    case 'ungroup':{const result=[];for(const n of [...e.children]){const drawable=!['defs','style','title'].includes(n.localName),mat=drawable?M.world(p,n):null;e.before(n);if(drawable){M.transform(n,M.world(p,n.parentElement).inverse().multiply(mat));M.mark(n,n.dataset.member||({text:'text',image:'image',rect:'rect',g:'group'})[n.localName]||'shape');result.push(M.id(n));}}e.remove();return result;}
    case 'duplicateLayer':{const layer=e.closest('[data-layer]')||p;const g=M.make('g',{'data-layer':(layer.dataset.layer||'画板对象')+' 副本'});for(const c of layer.children)g.append(M.clone(c));p.append(g);return M.drawables(g).map(M.id);}
    default:throw Error('浏览器版暂不支持此操作。');
  }return e?[M.id(e)]:[];
}
async function bundledExample(){
  const response=await fetch('/examples/fold-guide.pdf');
  if(!response.ok)throw Error('示例载入失败，请重试。');
  return new File([await response.blob()],'fold-guide.pdf',{type:'application/pdf'});
}
async function request(route,opts={}){
 await ready;const u=new URL(route,location.origin),cmd=u.pathname.slice(5);
 if(cmd==='state')return state();
 if(cmd==='fonts')return F.fonts();
 if(cmd==='upload'){const asset=crypto.randomUUID();files.set(asset,opts.body);return {asset};}
 const a=JSON.parse(opts.body||'{}');if(a.version!==rev)throw Error('画板已更新，请重试。');
 if(cmd==='smartOpen'||cmd==='smartReturn'){
   if(cmd==='smartOpen')await editSmart(a.action.id);
   else await leaveSmart(a.apply);
   files.clear();rev++;render();persist();return state();
 }
 if(parents.length&&['open','close','blank','boards'].includes(cmd))throw Error('请先应用或取消智能对象的修改。');
 if(cmd==='export'){const delivery=a.range?await VectorDelivery.output(pages,idx,filename,{...a,original}):null;const result=delivery?delivery.blob:await F.output(pages,idx,a.format,original);if(download)URL.revokeObjectURL(download);download=URL.createObjectURL(result);const complete=!a.range||a.range==='all'||(a.range==='current'&&pages.length===1);
   if(complete&&(a.format==='vqproj'||a.format==='pdf'&&!pages.some(page=>page.querySelector('[data-vq-hidden]'))))saved=stamp;
   rev++;persist();const multi=['pdf','psd-all','ai-kit'].includes(a.format),ext=({'psd-all':'psd','ai-kit':'zip'})[a.format]||a.format;const filenameOut=filename.replace(/\.[^.]+$/,'')+'-编辑版'+(multi?'':'-第'+(idx+1)+'页')+'.'+ext;return {...state(),download,downloadName:delivery?.name||filenameOut};}
 if(cmd==='boardUnit'){
   const p=current();
   if(!p||!validBoardUnit(a.unit))throw Error('请选择有效的画板单位。');
   if(a.unit!==(p.dataset.boardUnit||'mm')){
     p.dataset.boardUnit=a.unit;p.dataset.unitChanged='1';svgCache.delete(p);
     stamp=++serial;history();rev++;persist();
   }
   return state();
 }
 if(cmd==='boards'){
   const prior=snapshot(),old=current(),edited=pages[a.index??idx],size=edited?.getAttribute('viewBox');
   try{idx=Artboards.modify(pages,idx,a);current().dataset.layoutEdited='1';selected=[];stamp=++serial;
     const resized=a.op==='change'&&size!==edited.getAttribute('viewBox');if(resized){svgCache.delete(edited);previewIds.delete(edited);}
     history();if(current()!==old||resized)render();rev++;persist();return state();
   }catch(e){restore(prior);render();throw e;}
 }
 if(cmd==='page'){if(!pages[a.page])throw Error('页面不存在。');idx=a.page;selected=[];}
 else if(cmd==='close'){pages=[];original=null;idx=0;filename='';selected=[];snapshots=[];cursor=0;files.clear();}
 else if(cmd==='open'||cmd==='blank'){const f=cmd==='open'&&a.sample?await bundledExample():files.get(a.asset),next=cmd==='open'?await F.open(f):[M.board(a.w,a.h,validBoardUnit(a.unit)?a.unit:'mm')];if(!next.length)throw Error('文件没有可用画板。');original=f&&/\.(pdf|ai)$/i.test(f.name)&&new TextDecoder().decode(await f.slice(0,1024).arrayBuffer()).includes('%PDF-')?f:null;
    pages=next;Artboards.initialize(pages);pages.forEach((p,i)=>{delete p.dataset.layoutEdited;delete p.dataset.unitChanged;VectorEffects.refresh(p);VectorStroke.refresh(p);if(original&&!p.rebuildPdfText)p.dataset.sourcePage=i;else delete p.dataset.sourcePage;});idx=next.active||0;filename=f?.name||'未命名画板';snapshots=[];cursor=0;stamp=saved=++serial;selected=f&&/\.(png|jpe?g)$/i.test(f.name)?M.drawables(current()).slice(0,1).map(M.id):[];history();files.clear();}
 else if(cmd==='undo'||cmd==='redo'){const pos=cursor+(cmd==='undo'?-1:1);if(!snapshots[pos])throw Error('没有可用记录');cursor=pos;restore(snapshots[pos]);}
 else{const prior=snapshot(),bounds=a.action?.kind==='pageSize'&&Artboards.viewBox(current()),sameSize=bounds&&a.action.w===bounds.width&&a.action.h===bounds.height;remapped={};try{
   if(cmd==='act')selected=await action(a.action);
   else if(cmd==='edits'||cmd==='layout'){for(const c of a.changes||a.moves||[]){if(c.kind==='create'){const [key]=await action(c.action);remapped[c.id]=key;selected=[key];}
     else if(c.kind==='clone'){const src=row(c.source),n=shiftUnique(src);M.move(current(),n,new DOMMatrix().translate(c.dx,c.dy));const key=M.id(n);remapped[c.id]=key;selected=[key];}
     else selected=await action({kind:'geometry',...c});}}
   else throw Error('未知操作。');if(!['pageAdd','pageCopy','pageDelete'].includes(a.action?.kind)){if(!sameSize)delete current().dataset.sourcePage;svgCache.delete(current());previewIds.delete(current());}stamp=++serial;history();if(a.action?.asset)files.delete(a.action.asset);
 }catch(err){restore(prior);render();throw err;}}
 if(['open','blank','close'].includes(cmd))VectorFonts.retain(pages);
 rev++;render();persist();return state();
}
window.VectorBrowser={request,maskThumbnail:id=>current()?.getElementById(id)?.firstElementChild?.getAttribute('href'),maskSource:id=>PixelMask.source(current(),row(id)),smartCount:id=>SmartObjects.placements(pages,id).length,artboards:boardList,artPreview:i=>new Blob([svgCache.get(pages[i])||M.xml(pages[i])],{type:'image/svg+xml'}),scene:()=>M.scene(current()),sourceHits:(...point)=>M.sourceHits(current(),...point)};
window.VectorBrowser.reference=options=>VectorDelivery.reference(current(),options);
// Thumbnails share work between list rebuilds. A page preview URL identifies
// the committed revision and is never used as the layer's actual artwork.
const tileCache=new Map(),tileJobs=new Map(),tileTasks=new WeakMap();
let activeTiles=0;
function pumpTiles(){
  while(activeTiles<2&&tileJobs.size){
    const [tile,job]=tileJobs.entries().next().value;
    tileJobs.delete(tile);
    if(job.revision!==preview||!job.tile.isConnected)continue;
    const cached=tileCache.get(job.key);
    if(cached){cached.then(job.apply);continue;}
    activeTiles++;
    const pending=VectorDelivery.thumbnail(current(),job.id).catch(()=>null);
    tileCache.set(job.key,pending);
    if(tileCache.size>240)tileCache.delete(tileCache.keys().next().value);
    pending.then(job.apply).finally(()=>{activeTiles--;pumpTiles();});
  }
}
const tileObserver=new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(!entry.isIntersecting)continue;
    tileObserver.unobserve(entry.target);
    const job=tileTasks.get(entry.target);
    if(!job||!job.tile.isConnected)continue;
    const cached=tileCache.get(job.key);
    if(cached)cached.then(job.apply);
    else tileJobs.set(job.tile,job);
  }
  pumpTiles();
},{rootMargin:'100px'});
window.VectorBrowser.beginTiles=()=>{tileObserver.disconnect();tileJobs.clear();};
window.VectorBrowser.layerTile=(tile,item,revision)=>{
  const id=item.cloneOf||item.id,key=revision+'|'+id;
  tile.classList.add('layer-picture');
  const icon=tile.firstElementChild;
  const apply=url=>{
    if(!url||!tile.isConnected)return;
    const img=new Image();img.alt='';img.src=url;img.draggable=false;
    icon?.remove();tile.prepend(img);
  };
  tileTasks.set(tile,{id,revision,key,tile,apply});
  tileObserver.observe(tile);
};
})();
