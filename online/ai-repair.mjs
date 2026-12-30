import {paintRepair} from './ai-paint.mjs';
import {uploadCost} from './ai-upload.mjs';
import {drawPatch,identity} from './repair-alignment.mjs';

const token=()=>doc()&&VectorBrowser.artboards()[doc().page]?.token;
const canvas=(w,h)=>PixelMask.canvas(w,h);
const png=c=>new Promise((ok,fail)=>c.toBlob(b=>b?ok(b):fail(Error('无法编码修补图片。')),'image/png'));
const image=async blob=>{
  const url=URL.createObjectURL(blob),img=new Image();img.src=url;
  try{await img.decode();return img;}catch{URL.revokeObjectURL(url);throw Error('无法读取图片。');}
};
export function contextRect(width,height,bounds,ratios){
  const gap=Math.max(64,Math.ceil(Math.max(bounds.w,bounds.h)*.45));
  let w=Math.min(width,bounds.w+2*gap),h=Math.min(height,bounds.h+2*gap);
  const distance=r=>{const [a,b]=r.split(':').map(Number);return Math.abs(Math.log(w/h*b/a));};
  const ratio=ratios.reduce((a,b)=>distance(a)<=distance(b)?a:b);
  const [a,b]=ratio.split(':').map(Number),k=a/b;
  if(w/h<k)w=Math.ceil(h*k);else h=Math.ceil(w/k);
  const start=(center,size,limit)=>Math.max(Math.min(0,limit-size),Math.min(Math.max(0,limit-size),Math.round(center-size/2)));
  return {x:start(bounds.x+bounds.w/2,w,width),y:start(bounds.y+bounds.h/2,h,height),w,h,ratio};
}

// Feathering is strictly inward: an untouched pixel always has zero coverage.
export function coverage(ink,soft,alpha){
  if(!ink||!alpha)return 0;
  return Math.min(ink,alpha,Math.max(1,Math.round(soft*soft/255)));
}
export function guideCanvas(draft,rect,kind){
  const scale=Math.min(1,2048/Math.max(rect.w,rect.h));
  const width=Math.max(1,Math.round(rect.w*scale)),height=Math.max(1,Math.round(rect.h*scale));
  const c=canvas(width,height),g=c.getContext('2d');
  const mask=kind==='mask';
  g.fillStyle=mask?'black':'white';g.fillRect(0,0,width,height);
  g.scale(width/rect.w,height/rect.h);g.translate(-rect.x,-rect.y);
  if(kind==='edit-mask'){
    // The native edit endpoint expects transparent holes and an opaque
    // protected area. Match the exact raster grid of the uploaded image.
    g.globalCompositeOperation='destination-out';g.drawImage(draft.mask,0,0);
    const data=g.getImageData(0,0,width,height);
    for(let i=3;i<data.data.length;i+=4)data.data[i]=data.data[i]<255?0:255;
    g.putImageData(data,0,0);
    return c;
  }
  if(!mask)g.drawImage(draft.photo,0,0);
  if(kind!=='source'){
    const stencil=canvas(draft.mask.width,draft.mask.height),ctx=stencil.getContext('2d');
    ctx.drawImage(draft.mask,0,0);
    ctx.globalCompositeOperation='source-in';ctx.fillStyle=mask?'#fff':'#ff00dc';
    ctx.fillRect(0,0,stencil.width,stencil.height);g.drawImage(stencil,0,0);stencil.width=1;
  }
  return c;
}
async function reference(draft,rect,kind){
  const c=guideCanvas(draft,rect,kind);
  const blob=await png(c);c.width=1;
  return {blob,cost:uploadCost(blob.size),preview:URL.createObjectURL(blob)};
}
export async function composeRepair(draft,generated,transform=identity()){
  const {photo,mask,rect,feather,placement}=draft;
  const w=mask.width,h=mask.height;
  const base=canvas(w,h),g=base.getContext('2d',{willReadFrequently:true});g.drawImage(photo,0,0);
  const before=g.getImageData(0,0,w,h);
  const layer=canvas(w,h),patch=layer.getContext('2d');
  drawPatch(patch,generated,rect,transform);
  const gray=canvas(w,h),m=gray.getContext('2d',{willReadFrequently:true});
  if(feather)m.filter='blur('+feather+'px)';
  m.drawImage(mask,0,0);m.filter='none';
  const ink=mask.getContext('2d').getImageData(0,0,w,h).data;
  const values=m.getImageData(0,0,w,h),data=values.data;
  let any=false;
  for(let i=0;i<data.length;i+=4){
    const a=coverage(ink[i+3],feather?data[i+3]:255,before.data[i+3]);
    if(a)any=true;
    data[i]=data[i+1]=data[i+2]=a;data[i+3]=255;
  }
  if(!any)throw Error('涂抹区域没有可用像素，请加粗画笔或减小羽化。');
  m.putImageData(values,0,0);
  const layerBlob=await png(layer),grayBlob=await png(gray);
  // The adjustment is a separate image with a grayscale mask. The flattened
  // preview is rendered locally with the same coverage, never the raw response.
  const alpha=PixelMask.alphaCanvas(gray,w,h);
  patch.globalCompositeOperation='destination-in';patch.drawImage(alpha,0,0);
  g.drawImage(layer,0,0);
  const merged=await png(base);
  gray.width=alpha.width=layer.width=base.width=1;
  return {merged,layerBlob,grayBlob,placement,transform};
}
export async function insertRepair(result){
  if(!doc()||token()!==result.placement.token||working||edits().length||layoutSteps.length||
      window.CanvasType?.active||document.body.classList.contains('board-overview'))
    throw Error('原画板已切换或更改，已暂停回填。可下载合成图或返回原画板。');
  let success=false;
  await run('正在添加局部修补图层…',async()=>{
    const asset=await upload(new File([result.layerBlob],'repair.png',{type:'image/png'}));
    const maskAsset=await upload(new File([result.grayBlob],'mask.png',{type:'image/png'}));
    await api('act',{action:{kind:'repairPatch',asset,maskAsset,placement:result.placement}});success=true;
  },'inline');
  if(!success)throw Error('回填失败，原图已保留。');
}
async function capture(layer){
  if(!doc()||working||document.body.classList.contains('board-overview'))throw Error('请先打开图片或进入一块画板。');
  if(layer&&(!chosen()||chosen().hidden))throw Error('请先选中一个可见图层。');
  const pending=edits();
  if(!pending.every(valid))throw Error('请先完成右侧属性修改。');
  let result;
  await run('正在本机准备修补画面…',async()=>{
    for(const action of pending)await api('act',{action:{...action,id:selected}});
    if(layoutSteps.length)await commitLayout();
    const id=layer?chosen()?.id:null;
    if(layer&&!id)throw Error('请重新选择要修补的图层。');
    const {blob,bounds}=await VectorBrowser.reference({id});
    result={photo:await image(blob),source:blob,placement:{...bounds,token:token()},layer};
    document.getElementById('message').textContent='涂抹需要修改的部分';
  },'inline');
  if(!result)throw Error('无法读取画面，请重试。');
  return result;
}

export function createRepair(root,current,change,status){
  const panel=document.createElement('section');panel.id='repairPanel';panel.hidden=true;
  panel.innerHTML=`
    <div class="repair-pick">
      <button type="button" id="repairBoard">涂抹当前画板</button>
      <button type="button" id="repairLayer">涂抹选中图层</button>
    </div>
    <div id="repairDraft" hidden>
      <button type="button" id="repairEdit" title="继续涂抹"><canvas></canvas><span>继续涂抹</span></button>
      <div><strong id="repairScope"></strong><p id="repairInfo"></p><button id="repairClear" type="button">清除区域</button></div>
    </div>
    <p id="repairHelp">红色笔迹标记修改范围。AI 会参考周围画面，未涂抹部分保留原图。</p>
    <label id="repairNativeLabel" hidden><input type="checkbox" id="repairNative" checked>使用接口原生蒙版</label>
    <label>修改要求（选填）<textarea id="repairPrompt" rows="2" maxlength="1500" placeholder="留空自动移除杂物，补齐周围纹理"></textarea></label>`;
  root.querySelector('#aiParameters .ai-choices').after(panel);
  const get=id=>panel.querySelector('#'+id);
  let draft=null,busy=false,epoch=0;
  function release(){
    if(draft){
      URL.revokeObjectURL(draft.photo.src);
      for(const item of draft.items)URL.revokeObjectURL(item.preview);
    }
    draft=null;get('repairDraft').hidden=true;get('repairHelp').hidden=false;
  }
  async function paint(mode){
    if(busy||working)return;
    const version=epoch;busy=true;change();status('');
    let source;
    try{
      source=mode==='edit'?draft:await capture(mode==='layer');
      if(version!==epoch||!source)return;
      const ink=await paintRepair(source.photo,mode==='edit'?draft:null);
      if(!ink||version!==epoch)return;
      const photo=source.photo;
      if(mode==='edit'){for(const ref of draft.items)URL.revokeObjectURL(ref.preview);}
      else release();
      draft={...source,...ink,items:[],format:''};
      const c=get('repairEdit').querySelector('canvas'),g=c.getContext('2d');
      const scale=240/Math.max(photo.naturalWidth,photo.naturalHeight);
      c.width=Math.max(1,Math.round(photo.naturalWidth*scale));c.height=Math.max(1,Math.round(photo.naturalHeight*scale));
      g.drawImage(photo,0,0,c.width,c.height);g.globalAlpha=.62;g.drawImage(ink.mask,0,0,c.width,c.height);
      get('repairScope').textContent=source.layer?'选中图层':'当前画板';
      get('repairDraft').hidden=false;get('repairHelp').hidden=true;
      get('repairInfo').textContent='已选修改范围，生成前可继续涂抹。';
    }catch(e){status(e.message,true);}
    finally{
      if(source&&source.photo!==draft?.photo)URL.revokeObjectURL(source.photo.src);
      busy=false;change();
      if(version===epoch&&draft)prepare();
    }
  }
  async function prepare(){
    const model=current();
    const native=model?.compatible&&/gpt[-_]image/i.test(model.model);
    get('repairNativeLabel').hidden=!native;
    if(!draft||busy||panel.hidden)return;
    if(!model?.limit)return;
    const {width,height}=draft.mask;
    const rect=contextRect(width,height,draft.bounds,model.ratios);
    const editMask=native&&get('repairNative').checked;
    const pair=model.limit>=2,format=rect.ratio+'-'+(editMask?'native':pair?'pair':'marked');
    if(draft.format===format)return;
    const original=draft,version=epoch;
    busy=true;change();
    try{
      const kinds=editMask?['source']:pair?['source','mask']:['marked'];
      const maskBlob=editMask?await png(guideCanvas(original,rect,'edit-mask')):null;
      const items=await Promise.all(kinds.map(k=>reference(original,rect,k)));
      if(version!==epoch||original!==draft){for(const item of items)URL.revokeObjectURL(item.preview);return;}
      for(const item of draft.items)URL.revokeObjectURL(item.preview);
      Object.assign(draft,{items,rect,format,maskBlob});
      get('repairInfo').textContent=editMask?'将发送局部原图和独立的透明蒙版。':pair?'发送局部原图和黑白蒙版。只回填笔迹内的内容。':'该模型支持单图，将发送带标记的局部图。';
    }catch{original.format='';status('准备蒙版失败，请重新涂抹。',true);}
    finally{busy=false;change();}
  }
  get('repairEdit').onclick=()=>paint('edit');
  get('repairNative').onchange=prepare;
  get('repairBoard').onclick=()=>paint('board');
  get('repairLayer').onclick=()=>paint('layer');
  get('repairClear').onclick=()=>{release();change();status('');};
  return {
    get draft(){return draft;},get busy(){return busy;},prepare,
    sync(active){panel.hidden=!active;},
    reset(clear){epoch++;if(clear){release();get('repairPrompt').value='';}else for(const r of draft?.items||[])delete r.receipt;},
    prompt(){
      const task=get('repairPrompt').value.trim()||'彻底移除标记区域中的物体、文字或污点，用周围纹理自然补全被遮挡的背景。';
      const guide=draft.maskBlob?'仅编辑蒙版透明区域，保留其余画面。':draft.items.length===2?'图1是原始画面，图2是与图1严格对齐的黑白蒙版。只修改图2的白色部分，黑色部分保留。':'仅修改亮洋红色标记覆盖的部分，彻底去掉标记颜色。';
      return guide+'编辑要求：'+task+' 保持相机、构图、比例、材质、光线与边缘像素位置一致，禁止平移、缩放、裁切。只输出修补完成的同尺寸彩色图，不输出标记、蒙版、边框或说明。';
    }
  };
}
