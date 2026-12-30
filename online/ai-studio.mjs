import {quote,validText} from './ai-media.mjs';

export function createStudio(opener,call,onSettings){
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
    <fieldset id="aiParameters">
      <div class="ai-choices" role="group" aria-label="生成类型">
        <button id="genImage" type="button">生成图片</button>
        <button id="genVideo" type="button">生成视频</button>
      </div>
      <label>提示词<textarea id="genPrompt" maxlength="4000" rows="4" placeholder="描述商品、背景、光线和构图"></textarea></label>
      <div class="ai-fields">
        <label>线路<select id="genLine"></select></label>
        <label>模型<select id="genModel"></select></label>
      </div>
      <div class="ai-fields">
        <label>画幅<select id="genRatio"></select></label>
        <label>清晰度<select id="genQuality"></select></label>
        <label id="genSecondsLabel">时长<select id="genSeconds"></select></label>
      </div>
    </fieldset>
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
      <img id="genPreview" hidden alt="本次生成的图片">
      <div class="ai-actions">
        <a id="genDownload" target="_blank" rel="noreferrer noopener">打开原文件 ↗</a>
        <button type="button" class="primary" id="genInsert" hidden>插入画板</button>
      </div>
    </div></div>`;
  document.body.append(root);
  const get=id=>root.querySelector('#'+id);
  let models=[],type='image',job=null,timer=null,version=0,preview=null,loading=false,creating=false,connected=false;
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
  function update(){
    const amount=cost(),locked=loading||creating||!!job;
    get('aiParameters').disabled=locked;
    get('aiSettings').disabled=creating;
    opener.classList.toggle('ai-pending',creating||!!job);
    get('genPrompt').placeholder=type==='image'?'描述商品、背景、光线和构图':'描述主体动作、镜头运动和场景变化';
    get('genRefresh').disabled=locked;
    get('genSubmit').disabled=locked||amount===null||!validText(get('genPrompt').value);
    get('genSubmit').textContent=creating?'正在提交…':job?'生成中…':'生成'+label()+(amount===null?'':' · 预计 '+amount+' 积分');
    get('genImage').setAttribute('aria-pressed',type==='image');
    get('genVideo').setAttribute('aria-pressed',type==='video');
    get('genSecondsLabel').hidden=type==='image';
    get('genInsert').textContent=doc()?'插入当前画板':'打开为新画板';
  }
  function options(id,list,selected){
    const el=get(id);el.replaceChildren();
    for(const [value,text] of list)el.add(new Option(text,value));
    if(list.some(([v])=>v===selected))el.value=String(selected);
  }
  function chooseParams(){
    const m=current();
    options('genRatio',(m?.ratios||[]).map(x=>[x,x]),type==='image'?'1:1':'16:9');
    options('genQuality',(m?.qualities||[]).map(q=>[q.name,q.name]));
    options('genSeconds',(m?.times||[]).map(n=>[n,n+' 秒']),5);
    update();
  }
  function chooseModel(){
    options('genModel',models.filter(m=>m.type===type&&m.channel===get('genLine').value).map(m=>[m.model,m.label]));
    chooseParams();
  }
  function chooseType(next){
    type=next;
    const lines=models.filter(m=>m.type===type);
    options('genLine',[...new Map(lines.map(m=>[m.channel,m.title]))],lines.find(m=>m.preferred)?.channel);
    chooseModel();
    if(connected&&!loading&&!job)status(lines.length?'':'当前没有可用的'+label()+'模型。',!lines.length);
  }
  function clearPreview(){
    if(preview)URL.revokeObjectURL(preview);
    preview=null;
    get('genPreview').removeAttribute('src');
    get('genDownload').removeAttribute('href');
    get('genResult').hidden=get('genPreview').hidden=get('genInsert').hidden=true;
    get('genInsert').onclick=null;
  }
  function reset(erase=false){
    version++;clearTimeout(timer);job=null;loading=false;creating=false;
    models=[];if(erase)get('genPrompt').value='';get('genRetry').hidden=true;
    opener.classList.remove('ai-pending');hide();
    clearPreview();status('');
  }
  async function refresh(){
    if(loading||creating||job)return;
    const generation=version;
    loading=true;update();status('正在读取可用模型和积分价格…');
    try{
      const data=await call('models',{});
      if(version!==generation)return;
      models=data.models;loading=false;
      chooseType(models.some(m=>m.type===type)?type:models[0]?.type||'image');
    }catch{
      if(version!==generation)return;
      models=[];chooseType(type);
      status('读取模型失败，请检查接口、密钥或浏览器跨域权限，然后刷新模型。',true);
    }finally{if(version===generation){loading=false;update();}}
  }
  function showResult(url,kind){
    const file=new URL(url);
    if(file.protocol!=='https:')throw Error('invalid_url');
    const generation=version;
    get('genDownload').href=file.href;get('genResult').hidden=false;
    if(kind!=='image')return;
    call('preview',{url:file.href}).then(async result=>{
      if(version!==generation||get('genDownload').href!==file.href)return;
      const blob=result.blob;
      preview=URL.createObjectURL(blob);
      const img=get('genPreview');img.src=preview;
      await img.decode();
      if(version!==generation||img.src!==preview)return;
      img.hidden=get('genInsert').hidden=false;
      get('genInsert').onclick=async()=>{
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
        hide();
        if(!doc())return openFile(imageFile);
        await run('正在插入图片…',async()=>api('act',{action:{kind:'addPicture',asset:await upload(imageFile)}}),'inline');
      };
    }).catch(()=>{
      if(version===generation&&get('genDownload').href===file.href)
        status('图片已生成。预览加载受限，请打开原文件下载后拖入画板。');
    });
  }
  function schedule(){
    clearTimeout(timer);
    timer=setTimeout(poll,12000);
  }
  async function poll(){
    const task=job;
    if(!task||task.querying)return;
    get('genRetry').hidden=true;task.querying=true;
    try{
      const data=await call('status',task.ticket);
      if(task!==job)return;
      if(data.status===3){
        showResult(data.url,task.type);
        status(label()+'已生成 · '+task.cost+' 积分。请及时保存原文件。');
        job=null;
      }else if(data.status===4){
        status('任务失败，请在服务商后台查看错误和退款记录。',true);job=null;
      }else{
        status((data.status===1?'排队中':'生成中')+' · '+data.progress+'% · 请保持页面打开。');
        if(++task.polls<100)schedule();
        else get('genRetry').hidden=false;
      }
    }catch{
      if(task!==job)return;
      get('genRetry').hidden=false;
      status('查询暂时失败，请继续查询，无需重复生成。',true);
    }finally{task.querying=false;update();}
  }
  async function submit(){
    if(loading||creating||job)return;
    const m=current(),amount=cost(),prompt=get('genPrompt').value.trim();
    if(amount===null||!validText(prompt))return;
    const body={type,prompt,channel:m.channel,model:m.model,ratio:get('genRatio').value,
      quality:get('genQuality').value,duration:Number(get('genSeconds').value),cost:amount};
    const title=m.label+' · '+body.quality+' · '+body.ratio+(body.duration?' · '+body.duration+' 秒':'');
    if(!confirm(title+'\n本次真实生成预计扣除 '+amount+' 积分，确定提交吗？'))return;
    const generation=version;
    creating=true;update();status('正在核对价格并提交，请勿刷新…');
    try{
      const result=await call('create',{...body,confirm:true,requestId:crypto.randomUUID()});
      if(generation!==version)return;
      clearPreview();
      job={type,cost:result.cost,ticket:{taskId:result.taskId,proof:result.proof},polls:0};
      status('任务已受理 · '+result.cost+' 积分。请保持页面打开，稍后自动查询。');
      schedule();
    }catch(error){
      if(generation!==version)return;
      status(error.message==='price_changed'?'模型或价格已变更，未提交。请刷新模型后重新确认。':
        '暂时无法确认提交结果。请先查看服务商任务记录，避免重复扣费。',true);
    }finally{if(generation===version){creating=false;update();}}
  }
  get('genImage').onclick=()=>chooseType('image');
  get('genVideo').onclick=()=>chooseType('video');
  get('genLine').onchange=chooseModel;
  get('genModel').onchange=chooseParams;
  get('genQuality').onchange=get('genSeconds').onchange=get('genPrompt').oninput=update;
  get('genRefresh').onclick=refresh;get('genSubmit').onclick=submit;
  get('genRetry').onclick=poll;
  get('aiSettings').onclick=()=>{
    if(job&&!confirm('更换接口会停止本页查询，已提交的任务仍会运行。继续吗？'))return;
    onSettings();
  };
  return {root,reset,hide,show(shared,ready){
    connected=ready;root.hidden=false;opener.setAttribute('aria-expanded','true');
    get('aiSource').textContent=ready?(shared?'后台已验证':'个人接口'):'未连接';
    get('genConnect').hidden=ready;
    get('genNote').hidden=get('genActions').hidden=!ready;
    for(const fields of root.querySelectorAll('.ai-fields'))fields.hidden=!ready;
    update();clampWindow();if(ready&&!models.length)refresh();
  }};
}
