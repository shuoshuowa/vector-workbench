import {quote,validText} from './ai-media.mjs';
import {createReferences} from './ai-references.mjs';
import {createRepair,composeRepair,insertRepair} from './ai-repair.mjs';
import {autoAlign} from './repair-alignment.mjs';
import {adjustRepair} from './repair-adjust.mjs';
import {qualityLabel,outputOptions} from './ai-compatible.mjs';
import {createProgress} from './ai-progress.mjs';

export function createStudio(opener,call,onSettings,onModelChoice=()=>{}){
  const root=document.createElement('aside');
  root.id='aiStudio';root.hidden=true;
  root.setAttribute('aria-label','AI 创作窗口');
  root.innerHTML=`
    <header id="genDrag" title="拖动标题栏移动窗口">
      <svg viewBox="0 0 12 18" width="12" height="18" aria-hidden="true"><path d="M3 4h.1M8 4h.1M3 9h.1M8 9h.1M3 14h.1M8 14h.1" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>
      <strong>AI 创作</strong><span id="aiSource"></span>
      <button type="button" id="aiSettings">接口设置</button>
      <button id="aiMinimize" title="收起窗口" aria-label="收起窗口">−</button>
    </header>
    <div class="ai-body">
    <small id="genGuestNotice" hidden></small>
    <fieldset id="aiParameters">
      <div class="ai-choices" role="group" aria-label="生成类型">
        <button id="genImage" type="button">生成图片</button>
        <button id="genRepair" type="button">涂抹移除</button>
        <button id="genVideo" type="button">生成视频</button>
      </div>
      <label>提示词<textarea id="genPrompt" maxlength="4000" rows="4" placeholder="描述商品、背景、光线和构图"></textarea></label>
      <div class="ai-fields">
        <label>线路<select id="genLine"></select></label>
        <label>模型<select id="genModel"></select></label>
      </div>
      <div class="ai-fields">
        <label>画幅<select id="genRatio"></select></label>
        <label id="genQualityLabel">清晰度<select id="genQuality"></select></label>
        <label id="genResolutionLabel" hidden>分辨率<select id="genResolution"></select></label>
        <label id="genSecondsLabel">时长<select id="genSeconds"></select></label>
      </div>
    </fieldset>
    <label id="genAutoLabel"><input id="genAuto" type="checkbox">生成后自动插入当前画板</label>
    <div id="genConnect">
      <p>连接接口后可选择模型、查看积分价格。生成的图片可以直接放进画板。</p>
      <div class="ai-actions"><button class="outline" id="genPersonal">个人接口</button><button class="primary" id="genHosted">输入后台访问码</button></div>
    </div>
    <p id="genNote">只发送提示词和生成参数，不上传设计稿。提交后服务商会扣除积分。</p>
    <div class="ai-actions" id="genActions">
      <button type="button" id="genRefresh">刷新模型</button>
      <button type="button" id="genSubmit" class="primary" disabled>生成</button>
    </div>
    <p id="genStatus" role="status"></p>
    <button id="genRetry" class="outline" hidden>继续查询</button>
    <div id="genResult" hidden>
      <p id="genPrior" hidden>上一次的生成结果</p>
      <img id="genPreview" hidden alt="本次生成的图片">
      <button type="button" id="repairCompare" hidden>按住看修补前</button>
      <button type="button" id="repairAdjustOpen" hidden>微调对齐</button>
      <label id="genAlignLabel" hidden><input type="checkbox" id="genAlign" checked>按首张参考图的位置和范围插入</label>
      <div class="ai-actions">
        <a id="genDownload" target="_blank" rel="noreferrer noopener">打开原文件 ↗</a>
        <button type="button" class="primary" id="genInsert" hidden>插入画板</button>
      </div>
    </div></div>`;
  document.body.append(root);
  const get=id=>root.querySelector('#'+id);
  const progress=createProgress(root,opener);
  let models=[],type='image',job=null,timer=null,version=0,preview=null,loading=false,creating=false,connected=false;
  let removing=false,repairResult=false,finishing=false,compareURL=null,preferred=null;
  const bar=get('genDrag');
  let drag=null;
  function place(x,y){
    root.style.left=Math.min(Math.max(6,x),Math.max(6,innerWidth-root.offsetWidth-6))+'px';
    root.style.top=Math.min(Math.max(6,y),Math.max(6,innerHeight-root.offsetHeight-6))+'px';
    root.style.right='auto';
  }
  bar.onpointerdown=e=>{
    if(e.button!==0||e.target.closest('button'))return;
    const rect=root.getBoundingClientRect();
    drag={id:e.pointerId,x:e.clientX-rect.left,y:e.clientY-rect.top};
    bar.setPointerCapture(e.pointerId);e.preventDefault();
  };
  bar.onpointermove=e=>{if(drag?.id===e.pointerId)place(e.clientX-drag.x,e.clientY-drag.y);};
  bar.onlostpointercapture=bar.onpointercancel=bar.onpointerup=()=>{drag=null;};
  const clampWindow=()=>{
    if(!root.hidden&&root.style.left)place(root.offsetLeft,root.offsetTop);
  };
  addEventListener('resize',clampWindow);
  new ResizeObserver(clampWindow).observe(root);
  function hide(){
    root.hidden=true;opener.setAttribute('aria-expanded','false');
    progress.visibility();
    opener.focus({preventScroll:true});
  }
  get('aiMinimize').onclick=hide;
  get('genPersonal').onclick=()=>onSettings(false);
  get('genHosted').onclick=()=>onSettings(true);
  root.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'&&!e.isComposing)hide();};
  for(const event of ['keyup','paste','copy','cut','drop','dragover'])root.addEventListener(event,e=>e.stopPropagation());
  const status=(message,error=false)=>{
    get('genStatus').textContent=message;
    get('genStatus').classList.toggle('invalid',error);
  };
  const current=()=>models.find(m=>m.type===type&&m.channel===get('genLine').value&&m.model===get('genModel').value);
  const cost=()=>quote(current(),get('genQuality').value,Number(get('genSeconds').value));
  const label=()=>type==='image'?'图片':'视频';
  const repair=createRepair(root,current,update,status);
  const imagesForRequest=()=>removing?repair.draft?.items||[]:type==='image'?refs.items:[];
  const refs=createReferences(root,first=>{
    if(first&&type==='image')matchRatio(first);
    update();
  });
  function matchRatio(first){
    const ratios=current()?.ratios;
    if(!ratios?.length||!first)return;
    const distance=r=>{const [w,h]=r.split(':').map(Number);return Math.abs(Math.log(w/h*first.height/first.width));};
    get('genRatio').value=ratios.reduce((a,b)=>distance(a)<=distance(b)?a:b);
  }
  const boardToken=()=>doc()?VectorBrowser.artboards()[doc().page]?.token:null;
  let resultPlacement=null;
  function updateInsert(){
    get('genAutoLabel').hidden=removing||type!=='image'||!connected||!doc();
    if(!repairResult)get('genInsert').textContent=doc()?'插入当前画板':'打开为新画板';
    get('genAlignLabel').hidden=!resultPlacement||boardToken()!==resultPlacement.token;
  }
  function update(){
    const amount=cost(),compatible=!!current()?.compatible,locked=loading||creating||!!job||refs.busy||repair.busy||finishing;
    const images=imagesForRequest(),count=images.length;
    const extra=images.reduce((sum,r)=>sum+(refs.available(r)?0:r.cost),0);
    const over=count>(current()?.limit??0)||!!(removing&&!current()?.limit);
    refs.sync(removing?'repair':type,current());repair.sync(removing);
    get('genPrompt').parentElement.hidden=removing;
    get('genRatio').disabled=removing;
    if(removing&&repair.draft?.rect)get('genRatio').value=repair.draft.rect.ratio;
    get('aiParameters').disabled=locked;
    get('aiSettings').disabled=creating||refs.busy||repair.busy||finishing;
    updateSize();
    get('genPrompt').placeholder=count?'例如，保留图 1 的商品外观，使用图 2 的背景和光线':type==='image'?'描述商品、背景、光线和构图':'描述主体动作、镜头运动和场景变化';
    get('genRefresh').disabled=locked;
    get('genSubmit').disabled=locked||over||(!compatible&&amount===null)||
      (removing?!count||!repair.draft.format:!validText(get('genPrompt').value));
    const action=removing?'开始修补':count?'图生图':'生成'+label();
    get('genSubmit').textContent=finishing?'正在处理…':creating?'请求处理中…':job?'生成中…':action+
      (compatible||amount===null||over?'':' · 预计 '+(amount+extra)+' 积分');
    get('genNote').classList.toggle('invalid',over);
    get('genNote').textContent=over?'此模型最多支持 '+(current()?.limit||0)+' 张参考图，请减少图片或切换模型。':
      compatible?'兼容网关 · '+(count?'确认后直传 '+count+' 张参考图。':'')+'参数支持和实际费用以网关为准。':
      count?'共 '+count+' 张快照 · 素材 '+extra+' 积分 + 生成 '+amount+' 积分。确认后上传，平台保留素材 3 天。':
      removing?'请先涂抹要移除或替换的部分。':'只发送提示词和生成参数，不上传设计稿。提交后服务商会扣除积分。';
    get('genImage').setAttribute('aria-pressed',type==='image'&&!removing);
    get('genRepair').setAttribute('aria-pressed',removing);
    get('genVideo').setAttribute('aria-pressed',type==='video');
    get('genSecondsLabel').hidden=type==='image';
    get('genAuto').disabled=locked;
    updateInsert();
  }
  function options(id,list,selected){
    const el=get(id);el.replaceChildren();
    for(const [value,text] of list)el.add(new Option(text,value));
    if(list.some(([v])=>v===selected))el.value=String(selected);
  }
  let sizeKey='';
  function updateSize(){
    const m=current(),ratio=get('genRatio').value;
    const key=JSON.stringify([m?.channel,m?.model,ratio,m?.type,m?.meta?.resolutions,m?.meta?.sizes]);
    if(sizeKey===key)return;
    sizeKey=key;
    const list=outputOptions(m,ratio),index=get('genResolution').selectedIndex;
    const choice=list[index]||list[0];
    options('genResolution',list.map(value=>[value,qualityLabel(value).replace(/(\d)x(\d)/,'$1 × $2')]),choice);
    get('genResolutionLabel').hidden=!list.length;
    get('genQualityLabel').hidden=list.length>0&&m?.qualities.length===1&&m.qualities[0].name==='默认';
  }
  function chooseParams(){
    const m=current();
    options('genRatio',(m?.ratios||[]).map(x=>[x,x]),type==='image'?'1:1':'16:9');
    sizeKey='';
    options('genQuality',(m?.qualities||[]).map(q=>[q.name,qualityLabel(q.name)]));
    options('genSeconds',(m?.times||[]).map(n=>[n,n?n+' 秒':'默认']),5);
    if(type==='image'&&!removing)matchRatio(refs.items[0]);
    update();if(removing)repair.prepare();
  }
  function chooseModel(){
    const channel=get('genLine').value;
    const match=preferred?.type===type&&preferred.channel===channel?preferred.model:undefined;
    options('genModel',models.filter(m=>m.type===type&&m.channel===channel&&(!removing||m.limit>0)).map(m=>[m.model,m.label]),match);
    chooseParams();
  }
  function chooseType(next,paint=false){
    progress.leave();
    removing=paint;
    type=next;
    const lines=models.filter(m=>m.type===type&&(!removing||m.limit>0));
    const match=lines.find(m=>m.channel===preferred?.channel&&m.model===preferred?.model);
    options('genLine',[...new Map(lines.map(m=>[m.channel,m.title]))],(match||lines.find(m=>m.preferred))?.channel);
    chooseModel();
    if(connected&&!loading&&!job)status(lines.length?'':'当前没有可用的'+label()+'模型。',!lines.length);
  }
  function clearPreview(){
    get('repairAdjustOpen').onclick=null;get('repairAdjustOpen').hidden=true;
    if(compareURL)URL.revokeObjectURL(compareURL);
    compareURL=null;
    repairResult=false;get('repairCompare').hidden=true;
    get('repairCompare').onpointerdown=get('repairCompare').onlostpointercapture=null;
    get('genDownload').onclick=null;get('genDownload').removeAttribute('download');get('genDownload').textContent='打开原文件 ↗';
    if(preview)URL.revokeObjectURL(preview);
    preview=null;
    resultPlacement=null;get('genAlignLabel').hidden=true;get('genPrior').hidden=true;
    get('genPreview').onclick=null;get('genPreview').removeAttribute('title');
    get('genPreview').removeAttribute('src');
    get('genDownload').removeAttribute('href');
    get('genResult').hidden=get('genPreview').hidden=get('genInsert').hidden=true;
    get('genInsert').onclick=null;
  }
  function reset(erase=false){
    progress.clear();
    version++;clearTimeout(timer);job=null;loading=false;creating=false;
    models=[];if(erase)get('genPrompt').value='';get('genRetry').hidden=true;
    opener.classList.remove('ai-pending');hide();
    clearPreview();repair.reset(erase);refs.reset(erase);status('');
  }
  async function refresh(){
    if(loading||creating||job)return;
    const generation=version;
    loading=true;update();status('正在读取可用模型和积分价格…');
    try{
      const data=await call('models',{});
      if(version!==generation)return;
      models=data.models;loading=false;
      chooseType(models.some(m=>m.type===type)?type:models[0]?.type||'image',removing);
      if(!models.length&&data.protocol==='v1')status('目录中未识别到生成模型。请在个人接口读取模型，并为已知的生成模型指定用途。',true);
    }catch(e){
      if(version!==generation)return;
      models=[];chooseType(type,removing);
      status('读取模型失败，请检查接口、密钥或浏览器跨域权限，然后刷新模型。',true);
    }finally{if(version===generation){loading=false;update();}}
  }
  async function showRepair(data,task){
    const revision=version;
    finishing=true;update();status('正在按本地笔迹合成…');
    let url;
    try{
      progress.stage('busy','正在读取修补结果');
      const raw=data.blob||(await call('preview',data)).blob;
      if(revision!==version)return;
      url=URL.createObjectURL(raw);
      const generated=new Image();generated.src=url;await generated.decode();
      progress.stage('busy','正在对齐修补边缘');
      const automatic=await autoAlign(task.repair,generated);
      if(revision!==version)return;
      progress.stage('busy','正在合成修补图层');
      let result=await composeRepair(task.repair,generated,automatic);
      if(revision!==version)return;
      const img=get('genPreview'),link=get('genDownload'),compare=get('repairCompare'),insert=get('genInsert');
      repairResult=true;
      preview=URL.createObjectURL(result.merged);img.src=preview;
      link.href=preview;link.download='局部修补.png';link.textContent='下载合成图';
      compareURL=URL.createObjectURL(task.repair.source);
      img.title='点击放大对比';
      img.onclick=()=>{
        const zoom=document.createElement('dialog');
        zoom.className='ai-ref-preview';
        zoom.innerHTML='<img alt="修补效果"><div class="ai-actions"><button type="button" class="outline">按住看修补前</button><button type="button" class="primary">关闭</button></div>';
        const large=zoom.querySelector('img'),[before,close]=zoom.querySelectorAll('button');
        large.src=preview;before.style.touchAction='none';
        before.onpointerdown=e=>{e.preventDefault();before.setPointerCapture(e.pointerId);large.src=compareURL;};
        before.onlostpointercapture=()=>{large.src=preview;};
        close.onclick=()=>zoom.close();zoom.onclose=()=>zoom.remove();
        document.body.append(zoom);zoom.showModal();
      };
      compare.onpointerdown=e=>{e.preventDefault();compare.setPointerCapture(e.pointerId);img.src=compareURL;};
      compare.onlostpointercapture=()=>{img.src=preview;};
      get('genResult').hidden=img.hidden=compare.hidden=insert.hidden=false;
      const adjust=get('repairAdjustOpen');
      adjust.hidden=false;adjust.disabled=false;
      adjust.onclick=async()=>{
        if(finishing||creating||job)return;
        try{
          const next=await adjustRepair(task.repair,generated,result,automatic);
          if(!next||revision!==version)return;
          finishing=true;adjust.disabled=insert.disabled=true;update();
          const revised=await composeRepair(task.repair,generated,next);
          if(revision!==version)return;
          result=revised;URL.revokeObjectURL(preview);preview=URL.createObjectURL(result.merged);
          img.src=link.href=preview;status('对齐位置已更新。检查后点击「应用修补」。');
        }catch{status('调整失败，已保留之前的预览。',true);}
        finally{if(revision===version){finishing=false;adjust.disabled=insert.disabled=false;update();}}
      };
      insert.disabled=false;insert.textContent='应用修补';
      insert.onclick=async()=>{
        insert.disabled=true;
        try{
          await insertRepair(result);
          adjust.hidden=true;adjust.onclick=null;
          insert.textContent='已应用';repair.reset(true);update();status('已添加带蒙版的修补图层，可撤销。');
        }catch(e){insert.disabled=false;status(e.message,true);}
      };
      status(automatic.matched?'已按周围边缘自动对齐。可点「微调对齐」检查接缝。':'保留原始位置。如接缝错位，可点「微调对齐」。');
      progress.stage('done','修补完成','请预览后应用修补',100);
      requestAnimationFrame(()=>get('genResult').scrollIntoView({block:'nearest'}));
    }catch(e){
      if(revision===version){
        progress.stage('warning','修补结果处理失败','请检查服务商记录，避免重复提交。');
        status(e.message?.startsWith('涂抹')?e.message:'修补图像读取失败，原画板未更改。请检查网络，避免重复提交。',true);
      }
    }finally{if(url)URL.revokeObjectURL(url);finishing=false;update();}
  }
  async function showResult(data,task){
    if(task.repair)return showRepair(data,task);
    const {url,expires,proof}=data,{type:kind,placement}=task;
    const generation=version;
    const link=get('genDownload');
    if(data.contentId){
      progress.stage('done','视频已生成','点击下方按钮下载视频',100);
      link.href='#';link.textContent='下载视频';get('genResult').hidden=false;
      link.onclick=async e=>{
        e.preventDefault();
        try{
          const {blob}=await call('video-file',{taskId:data.contentId});
          if(generation!==version||link.getAttribute('href')!=='#')return;
          preview=URL.createObjectURL(blob);link.onclick=null;link.href=preview;link.download='AI 生成.mp4';link.click();
        }catch{status('下载失败，请到网关任务记录中查看视频。',true);}
      };return;
    }
    if(data.blob){
      preview=URL.createObjectURL(data.blob);
      link.download='AI 生成.'+data.blob.type.split('/')[1];link.textContent='下载原图';
    }
    const file=new URL(preview||url);
    if(!data.blob&&file.protocol!=='https:')throw Error('invalid_url');
    get('genDownload').href=file.href;get('genResult').hidden=false;
    if(kind!=='image'){progress.stage('done','视频已生成','请及时保存原文件',100);return;}
    progress.stage('busy','正在读取生成结果');
    finishing=true;update();
    try{
      const result=data.blob?data:await call('preview',{url:file.href,expires,proof});
      if(version!==generation||get('genDownload').href!==file.href)return;
      const blob=result.blob;
      if(!data.blob)preview=URL.createObjectURL(blob);
      const img=get('genPreview');img.src=preview;
      await img.decode();
      if(version!==generation||img.src!==preview)return;
      resultPlacement=placement;get('genAlign').checked=true;updateInsert();
      img.hidden=get('genInsert').hidden=get('genInsert').disabled=false;
      progress.stage('done','图片已生成','实际尺寸 '+img.naturalWidth+' × '+img.naturalHeight+' px · '+task.quality,100);
      if(!root.hidden)get('genResult').scrollIntoView({block:'nearest'});
      async function insert(automatic){
        if(working||!allowLeave())return;
        const ext=blob.type==='image/jpeg'?'jpg':blob.type.split('/')[1];
        let imageFile=new File([blob],'AI 生成图片.'+ext,{type:blob.type});
        if(ext==='webp'){
          const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
          c.getContext('2d').drawImage(img,0,0);
          const png=await new Promise(resolve=>c.toBlob(resolve,'image/png'));
          if(!png)return;
          imageFile=new File([png],'AI 生成图片.png',{type:'image/png'});
        }
        if(automatic&&(task.destination!==boardToken()||working||edits().length||window.CanvasType?.active))return;
        if(!automatic)hide();
        if(!doc())return openFile(imageFile);
        const box=get('genAlign').checked&&placement?.token===boardToken()?placement:null;
        let inserted=false;
        await run('正在插入图片…',async()=>{
          await api('act',{action:{kind:'addPicture',asset:await upload(imageFile),placement:box}});
          inserted=true;
        },'inline');
        if(automatic)status(inserted?'已作为新图层插入当前画板，可用 Ctrl+Z 撤销。':'自动插入失败，请使用下方按钮手动插入。',!inserted);
      }
      get('genInsert').onclick=()=>insert(false);
      if(task.destination!=null){
        if(boardToken()===task.destination&&!working&&!layoutSteps.length&&!edits().length&&!window.CanvasType?.active&&
           !document.body.classList.contains('board-overview')&&!document.querySelector('dialog[open]'))
          await insert(true);
        else status('画板已切换或正在编辑，结果已保留，请手动插入。');
      }
    }catch{
      if(version!==generation||get('genDownload').href!==file.href)return;
      if(!get('genPreview').hidden){
        status('图片已生成，但自动插入失败，请手动插入。',true);
      }else if(data.blob){
        clearPreview();progress.stage('warning','返回图片无法读取','请先查看网关任务记录。');
        status('未能解码返回的图片，请勿重复提交。',true);
      }else{
        progress.stage('link','已收到结果链接','预览受限，请打开原文件检查。');
        status('图片预览加载受限，请打开原文件下载后拖入画板。');
      }
    }finally{if(generation===version){finishing=false;update();}}
  }
  function schedule(){
    clearTimeout(timer);
    timer=setTimeout(poll,12000);
  }
  async function poll(){
    const task=job;
    if(!task||task.querying)return;
    if(!get('genRetry').hidden){progress.stage('busy','正在重新查询');task.polls=0;}
    get('genRetry').hidden=true;task.querying=true;
    try{
      const data=await call('status',task.ticket);
      if(task!==job)return;
      if(data.status===3){
        if(!task.repair)status(label()+'已生成'+(task.compatible?'':' · '+task.cost+' 积分')+'。请及时保存原文件。');
        await showResult(data,task);
        job=null;
      }else if(data.status===4){
        progress.stage('failed','生成失败','服务商返回失败，请查看任务记录。');
        status('任务失败，请在服务商后台查看错误和退款记录。',true);job=null;
      }else{
        progress.stage('busy',data.status===1?'排队中':'生成中',task.summary,data.progress);
        status('任务已受理，正在自动查询，请保持页面打开。');
        if(++task.polls<100)schedule();
        else{
          get('genRetry').hidden=false;progress.stage('paused','自动查询已暂停','点击继续查询，不会再次提交。');
          status('已暂停自动查询，请手动继续。');
        }
      }
    }catch{
      if(task!==job)return;
      get('genRetry').hidden=false;
      progress.stage('paused','查询暂时中断','点击继续查询，不会再次提交。');
      status('查询暂时失败，请继续查询，无需重复生成。',true);
    }finally{task.querying=false;update();}
  }
  async function submit(){
    if(get('genSubmit').disabled||loading||creating||job||refs.busy||repair.busy||finishing)return;
    const m=current(),amount=cost(),prompt=removing?repair.prompt():get('genPrompt').value.trim();
    if(removing&&(repair.draft.placement.token!==boardToken()||layoutSteps.length||edits().length)){
      status('原画板已更改。请重新在当前画面上涂抹。',true);return;
    }
    if(!m||(!m.compatible&&amount===null)||!validText(prompt))return;
    const images=imagesForRequest().slice();
    if(images.length>m.limit)return;
    const pending=images.filter(r=>!refs.available(r));
    const destination=!removing&&type==='image'&&get('genAuto').checked?boardToken():null;
    const extra=pending.reduce((sum,r)=>sum+r.cost,0);
    const body={type,prompt,channel:m.channel,model:m.model,ratio:get('genRatio').value,
      quality:get('genQuality').value,duration:Number(get('genSeconds').value),cost:amount};
    if(m.compatible&&!get('genResolutionLabel').hidden)body.resolution=get('genResolution').value;
    const title=[m.label,body.ratio,qualityLabel(body.quality),body.resolution&&qualityLabel(body.resolution),body.duration&&body.duration+' 秒'].filter(Boolean).join(' · ');
    const notice=images.length?'\n使用 '+images.length+' 张参考图，其中新上传 '+pending.length+' 张。只上传预览里的图片，素材保留 3 天。\n素材费 '+extra+' 积分，生成费 '+amount+' 积分。素材上传成功后单独扣费。':'';
    const purpose=removing?'\n发送涂抹范围和周围画面，返回后在本机按笔迹合成。':'';
    const fees=m.compatible?'\n向个人网关发送提示词和 '+images.length+' 张图片，实际费用以网关为准。':
      notice+'\n本次预计扣除 '+(amount+extra)+' 积分。';
    if(!confirm(title+purpose+fees+'确定提交吗？'))return;
    progress.start(title);
    get('genPrior').hidden=get('genResult').hidden;
    const generation=version;
    // Each response keeps its original crop even if another model or
    // aspect ratio is selected before the user adjusts or applies it.
    const repairInput=removing?{...repair.draft,rect:{...repair.draft.rect},items:[]}:null;
    let submitted=false,paid=0;
    creating=true;update();status('正在核对价格并提交，请勿刷新…');
    try{
      if(m.compatible){
        progress.stage('busy',type==='image'?'等待网关出图':'正在提交视频任务','网关处理期间请保持页面打开');
        status('正在请求个人网关，请保持页面打开…');
        const result=await call('create',{...body,confirm:true,images:images.map(item=>item.blob),
          editMask:repairInput?.maskBlob});
        if(generation!==version)return;
        clearPreview();
        const task={type,destination,compatible:true,summary:title,quality:qualityLabel(body.quality),placement:images[0]?.placement,repair:repairInput};
        if(result.taskId){
          job={...task,ticket:{taskId:result.taskId},polls:0};
          progress.stage('busy','任务已受理',title);
          status('网关已受理，稍后自动查询。');schedule();
        }else{
          status('已收到网关响应，正在读取结果。');await showResult(result,task);
          if(!task.repair&&!get('genPreview').hidden&&destination==null)status('图片已生成，请及时保存。');
        }
        return;
      }
      if(images.length){
        progress.stage('busy','正在核对模型和价格');
        const live=await call('models',{});
        if(generation!==version)return;
        const active=live.models.find(v=>v.type===type&&v.channel===m.channel&&v.model===m.model);
        if(!active||active.limit<images.length||!active.ratios.includes(body.ratio)||quote(active,body.quality,body.duration)!==amount)
          throw Error('price_changed');
        for(const [i,item] of pending.entries()){
          status('正在上传参考图 '+(i+1)+' / '+pending.length+'…');
          progress.stage('busy','正在上传参考图 '+(i+1)+' / '+pending.length);
          const receipt=await call('reference',{blob:item.blob,cost:item.cost,confirm:true});
          if(generation!==version)return;
          item.receipt=receipt;paid+=receipt.cost;
        }
        body.references=images.map(r=>r.receipt);
      }
      status('正在提交生成任务…');submitted=true;
      progress.stage('busy','正在提交任务');
      const result=await call('create',{...body,confirm:true,requestId:crypto.randomUUID()});
      if(generation!==version)return;
      clearPreview();
      job={type,destination,summary:title,quality:qualityLabel(body.quality),repair:repairInput,cost:result.cost+paid,placement:images[0]?.placement,ticket:{taskId:result.taskId,proof:result.proof},polls:0};
      progress.stage('busy','任务已受理',title);
      status('任务已受理 · '+job.cost+' 积分。请保持页面打开，稍后自动查询。');
      schedule();
    }catch(error){
      if(generation!==version)return;
      if(m.compatible){
        const messages={
          gateway_http_401:'网关拒绝了当前密钥，请检查个人接口设置。',
          gateway_http_403:'当前密钥没有调用该模型的权限。',
          gateway_http_404:'网关未开放该生成路径，请确认模型用途和可用接口。',
          gateway_http_400:'网关不接受当前参数，请检查模型、画幅或参考图数量。',
          gateway_http_429:'网关请求过于频繁或额度不足，请核对网关状态。'
        };
        const message=messages[error.message]||'未收到可用的生成结果，请先检查网关记录，避免重复扣费。';
        progress.stage(messages[error.message]?'failed':'warning',messages[error.message]?'请求失败':'结果待确认',message);
        status(message,true);
        return;
      }
      const billed=paid?'已上传素材扣除 '+paid+' 积分。':'';
      const uncertain=submitted&&!['invalid_reference','price_changed','invalid_input'].includes(error.message);
      progress.stage(uncertain?'warning':'failed',uncertain?'提交结果待确认':'未提交生成',uncertain?'请先检查任务记录，避免重复扣费。':'请查看下方的错误提示。');
      if(error.message==='invalid_reference')for(const r of images)delete r.receipt;
      status(billed+(['price_changed','upload_price_changed'].includes(error.message)?'模型、限额或价格已变更。请刷新后重新确认。':
        error.message==='invalid_reference'?'参考图链接已失效，请重新确认。':
        !submitted?'参考图准备失败，未提交生成。请核对素材扣费和网络后重试。':
        '暂时无法确认提交结果。请先查看服务商任务记录，避免重复扣费。'),true);
    }finally{if(generation===version){creating=false;update();}}
  }
  function rememberCurrent(){
    const item=current();
    if(!item||!connected)return;
    preferred={type:item.type,channel:item.channel,model:item.model};
    onModelChoice(preferred);
  }
  get('genImage').onclick=()=>{chooseType('image');rememberCurrent();};
  get('genRepair').onclick=()=>{chooseType('image',true);rememberCurrent();};
  get('genVideo').onclick=()=>{chooseType('video');rememberCurrent();};
  get('genLine').onchange=()=>{chooseModel();rememberCurrent();};
  get('genModel').onchange=()=>{chooseParams();rememberCurrent();};
  get('genQuality').onchange=get('genResolution').onchange=get('genRatio').onchange=get('genSeconds').onchange=get('genPrompt').oninput=update;
  get('genRefresh').onclick=refresh;get('genSubmit').onclick=submit;
  get('genRetry').onclick=poll;
  root.addEventListener('pointerenter',updateInsert);
  get('aiSettings').onclick=()=>{
    if(job&&!confirm('更换接口会停止本页查询，已提交的任务仍会运行。继续吗？'))return;
    onSettings();
  };
  return {root,reset,hide,show(shared,ready,choice,guestNotice=''){
    get('genGuestNotice').hidden=!shared||!guestNotice;
    get('genGuestNotice').textContent=guestNotice;
    if(!models.length){
      preferred=choice||null;
      if(preferred){type=preferred.type==='video'?'video':'image';if(type==='video')removing=false;}
    }
    connected=ready;root.hidden=false;opener.setAttribute('aria-expanded','true');
    progress.visibility();
    get('aiSource').textContent=ready?(shared?'后台已验证':'个人接口'):'未连接';
    get('genConnect').hidden=ready;
    get('genNote').hidden=get('genActions').hidden=!ready;
    for(const fields of root.querySelectorAll('.ai-fields'))fields.hidden=!ready;
    update();clampWindow();if(ready&&!models.length)refresh();
  }};
}
