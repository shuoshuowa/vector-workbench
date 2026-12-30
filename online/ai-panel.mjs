import {validText} from './ai-protocol.mjs';
import {tabPreferences} from './ai-session.mjs';
import {personalProfile} from './ai-discovery.mjs';
import {createStudio} from './ai-studio.mjs';

const get=id=>document.getElementById(id);
const opener=document.createElement('button');
opener.id='aiOpen';
opener.type='button';
opener.title='AI 创作';
opener.setAttribute('aria-label',opener.title);
opener.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8.5 3Q9.5 10 16 11Q9.5 12 8.5 19Q7.5 12 1 11Q7.5 10 8.5 3Z" fill="currentColor"/><path d="M15.5 1v6m-3-3h6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>AI<span> 创作</span>';
opener.setAttribute('aria-controls','aiStudio');
opener.setAttribute('aria-expanded','false');
document.querySelector('.appbar .brand').append(opener);
const modal=document.createElement('dialog');
modal.id='aiPanel';
modal.setAttribute('aria-labelledby','aiTitle');
modal.innerHTML=`
  <header><h2 id="aiTitle">AI 接口设置</h2>
    <button type="button" id="aiClose" aria-label="关闭">×</button>
  </header>
  <div class="ai-choices" role="group" aria-label="选择连接方式">
    <button type="button" id="aiPersonal">个人接口</button>
    <button type="button" id="aiHosted">后台接口</button>
  </div>
  <form id="aiForm" autocomplete="off" novalidate>
    <section id="aiLocalFields">
      <p>浏览器直连你填写的服务。测试和读取模型只查询目录，不发送提示词或图片。</p>
      <label>接口类型<select id="aiKind"><option value="chat">文字对话</option><option value="generation">图片 / 视频 · 正式生成</option><option value="generation-test">图片 / 视频 · 测试线路</option></select></label>
      <label>接口地址<input id="aiURL" type="url" placeholder="基础地址或完整的对话接口地址" spellcheck="false" autocomplete="off"></label>
      <small id="aiProtocolHint">支持 HTTPS 或本机地址，服务需允许浏览器跨域访问。</small>
      <label>个人密钥<input id="aiKey" type="password" placeholder="本机服务无需密钥时可留空" maxlength="4096" autocomplete="new-password"></label>
      <div class="ai-probes">
        <button type="button" id="aiTestConnection" class="outline">测试连接</button>
        <button type="button" id="aiReadModels" class="outline">读取模型</button>
      </div>
      <div id="aiProbeResult" role="status" aria-live="polite" hidden></div>
      <label id="aiListLabel" hidden>可用模型<select id="aiModelPicker"></select></label>
      <label id="aiPurposeLabel" hidden>模型用途<select id="aiPurpose">
        <option value="">请选择生成类型</option><option value="image">生成图片</option><option value="video">生成视频</option>
      </select></label>
      <small id="aiCapabilities" hidden></small>
      <label id="aiModelLabel">模型名称<input id="aiModel" placeholder="读取后选择，或手动填写模型名称" maxlength="200" spellcheck="false" autocomplete="off"></label>
      <small id="aiSavedChoice" hidden></small>
      <label class="ai-remember"><input type="checkbox" id="aiRemember" autocomplete="off">自动保存到本标签页，刷新后保留配置和密钥</label>
    </section>
    <section id="aiSharedFields" hidden>
      <p>输入站点提供的访问码。验证通过后由后台代为调用服务，页面不会收到服务商密钥。</p>
      <label id="aiCodeLabel">后台访问码<input id="aiCode" type="password" placeholder="输入访问码" maxlength="512" autocomplete="new-password"></label>
      <p id="aiGuestNotice" hidden></p>
      <small>验证只在本页有效。刷新页面或切回个人接口后需重新验证。</small>
    </section>
    <p id="aiMessage" role="status"></p>
    <div class="ai-actions">
      <button type="button" id="aiClear">清除配置</button>
      <button type="submit" class="primary" id="aiSave">暂存并使用</button>
    </div>
  </form>
  <button type="button" id="aiCreate" class="primary" hidden>进入 AI 生成</button>
  <details id="aiTrial" hidden>
    <summary>试用当前接口</summary>
    <div id="aiTextTrial">
      <p>只发送下方文字，服务商可能按用量收费。</p>
      <textarea id="aiText" rows="3" maxlength="4000" aria-label="试用文字" placeholder="输入一段文字测试接口"></textarea>
      <div class="ai-actions"><small id="aiTarget"></small><button id="aiSend" type="button" class="outline">发送</button></div>
    </div>
    <div id="aiMediaTrial" hidden>
      <p>使用测试线路检查任务创建和结果查询。返回固定样例，不上传画板，不生成正式作品。</p>
      <div class="ai-actions"><button id="aiImageTest" type="button" class="outline">测试图片接口</button><button id="aiVideoTest" type="button" class="outline">测试视频接口</button></div>
    </div>
    <output id="aiAnswer" aria-live="polite"></output>
  </details>`;
document.body.append(modal);
const studio=createStudio(opener,generationRequest,shared=>{
  studio.reset();switchMode(shared??!!access);modal.showModal();
},rememberChoice);

const preferences=tabPreferences();
let guestNotice='';
let personal=preferences.current.active,access='',hosted=false,hostedKind='',busy=false,controller=null;
let found=[],preferred=null,route=null;
let displayURL=preferences.current.form?.url||'';
function formValues(){
  return {kind:get('aiKind').value,url:get('aiURL').value,key:get('aiKey').value,
    model:get('aiModel').value,preferred};
}
function savedChoice(){
  const value=get('aiSavedChoice');
  value.hidden=hosted||!preferred||found.length>0||get('aiKind').value!=='generation';
  value.textContent=value.hidden?'':'已选'+(preferred.type==='video'?'视频':'图片')+'模型 · '+preferred.model;
}
function rememberChoice(choice){
  if(hosted||access||personal?.kind!=='generation')return;
  personal.preferred=choice;
  if(preferences.enabled&&!preferences.draft){
    try{preferences.remember({...personal,url:displayURL||personal.url},true);}
    catch{get('genStatus').textContent='当前模型已切换，但浏览器未能保存本次选择。';}
  }
}
function syncPersonal(applied=false){
  const keep=get('aiRemember').checked;
  try{
    if(keep)preferences.remember(formValues(),applied);
    else if(preferences.enabled)preferences.clear();
  }catch{
    get('aiRemember').checked=preferences.enabled;
    note(keep?'浏览器未能保存本次配置，请检查标签页存储空间和权限。':'未能清除本标签页的配置，请检查浏览器存储权限。',true);
    return false;
  }
  get('aiSave').textContent=keep?'使用此配置':'暂存并使用';
  return true;
}
function rememberEdit(){
  if(hosted||!modal.open||!get('aiRemember').checked)return;
  const current=formProfile();
  const applied=!!personal&&!!current&&['kind','url','key','model'].every(k=>current[k]===personal[k])
    &&JSON.stringify(current.preferred)===JSON.stringify(personal.preferred);
  if(syncPersonal(applied)){
    note(applied?'已自动保存，刷新本标签页后恢复。':'已自动保存到本标签页，点击「使用此配置」启用。');
  }
}
function note(text,error=false){
  get('aiMessage').textContent=text;
  get('aiMessage').classList.toggle('invalid',error);
}
function render(){
  const active=hosted?!!access:!!personal;
  const media=(hosted?hostedKind:personal?.kind)==='generation-test';
  const creation=(hosted?hostedKind:personal?.kind)==='generation';
  get('aiTitle').textContent='AI 接口设置';
  get('aiCreate').hidden=!active||!creation;
  get('aiLocalFields').hidden=hosted;
  get('aiSharedFields').hidden=!hosted;
  get('aiPersonal').setAttribute('aria-pressed',!hosted);
  get('aiHosted').setAttribute('aria-pressed',hosted);
  get('aiSave').textContent=hosted?(access?'退出后台':'验证并使用'):get('aiRemember').checked?'使用此配置':'暂存并使用';
  get('aiCode').disabled=!!access;
  get('aiCodeLabel').hidden=!!access;
  get('aiGuestNotice').hidden=!guestNotice;
  get('aiGuestNotice').textContent=guestNotice;
  get('aiTrial').hidden=!active||creation;
  get('aiMediaTrial').hidden=!media;
  get('aiTextTrial').hidden=media;
  get('aiTrial').open=active&&media;
  get('aiTarget').textContent=hosted?'后台接口':personal?new URL(personal.url).host:'';
  opener.dataset.active=access?'hosted':personal?'personal':'none';
  opener.title=access?'AI 创作 · 后台已解锁':personal?'AI 创作 · 个人接口':'打开 AI 创作窗口';
}
function kindChanged(){
  const media=get('aiKind').value!=='chat';
  get('aiModelLabel').hidden=media||!!found[get('aiModelPicker').value];
  get('aiURL').placeholder=media?'填写服务地址，自动识别接口协议':'填写基础地址或完整的对话接口地址';
  get('aiProtocolHint').textContent=media?'支持 /v1 兼容网关和 /openapi 原生接口。可填写完整地址。':'支持 HTTPS 或本机地址，服务需允许浏览器跨域访问。';
}
function enterStudio(){
  if(modal.open)modal.close();
  hosted=!!access;
  studio.show(!!access,(access?hostedKind:personal?.kind)==='generation',hosted?null:personal?.preferred,guestNotice);
}
get('aiCreate').onclick=enterStudio;
get('aiKind').onchange=kindChanged;
function switchMode(shared){
  if(busy)return;
  if(!shared){access='';hostedKind='';guestNotice='';}
  hosted=shared;
  const stored=preferences.current.form;
  const values=stored||personal;
  resetProbe();preferred=values?.preferred||null;
  get('aiKind').value=values?.kind||'chat';kindChanged();
  get('aiURL').value=stored?.url||displayURL||personal?.url||'';
  get('aiModel').value=values?.model||'';
  get('aiKey').value=values?.key||'';
  get('aiRemember').checked=preferences.enabled;
  get('aiCode').value='';
  get('aiTrial').open=false;
  get('aiText').value=get('aiAnswer').textContent='';
  render();savedChoice();
  if(!shared&&preferences.enabled){
    if(preferences.draft)get('aiTrial').hidden=get('aiCreate').hidden=true;
    note(preferences.draft?'已恢复本标签页的填写内容，点击「使用此配置」启用。':'已在本标签页保存，刷新后恢复。');
    return;
  }
  note(access?'后台接口已解锁。':shared?'验证前仍使用个人接口。':personal?'当前使用个人接口。':'默认使用个人接口，配置仅在本页暂存。');
}
function setBusy(value){
  busy=value;
  for(const id of ['aiSave','aiClear','aiPersonal','aiHosted','aiSend','aiImageTest','aiVideoTest','aiTestConnection','aiReadModels'])get(id).disabled=value;
  get('aiForm').inert=value;
}
async function service(path,code,body,signal){
  const upload=path==='reference'&&body.confirm===true;
  const headers=upload?{'Content-Type':'image/png','X-Confirm-Reference':'yes','X-Reference-Credits':String(body.cost)}:
    {'Content-Type':'application/json'};
  const response=await fetch('/api/ai/'+path,{
    method:'POST',headers:{...headers,Authorization:'Bearer '+code},
    body:upload?body.blob:JSON.stringify(body),signal,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'
  });
  if(path==='preview'&&response.ok)return {blob:await response.blob()};
  const result=await response.json();
  if(!response.ok)throw Error(result.error);
  return result;
}
function direct(data,signal){
  return new Promise((resolve,reject)=>{
    const worker=new Worker('/ai-client.mjs',{type:'module'});
    const fail=()=>{worker.terminate();reject(Error('personal'));};
    worker.onerror=fail;
    signal.addEventListener('abort',fail,{once:true});
    worker.onmessage=({data:reply})=>{
      worker.terminate();
      if(reply.error)reject(Error(reply.error));
      else resolve(reply);
    };
    worker.postMessage(data);
  });
}
async function generationRequest(action,body){
  const signal=AbortSignal.timeout(route?.protocol==='v1'&&['create','video-file'].includes(action)?310000:50000);
  if(action==='preview'){
    try{return await direct({action,url:body.url},signal);}
    catch(e){if(!hosted||!body.proof)throw e;}
  }
  if(!hosted){
    const profile=personal;
    if(action==='models'){
      const data=await direct({profile,action,body},signal);
      if(new URL(data.base).origin!==new URL(profile.url).origin)throw Error('invalid_input');
      if(profile===personal&&!hosted)route={protocol:data.protocol,url:data.base};
      return data;
    }
    if(!route)throw Error('missing_models');
    return direct({profile:{...profile,url:route.url},compatible:route.protocol==='v1',action,body},signal);
  }
  try{return await service(action,access,body,signal);}
  catch(e){
    if(['access_denied','guest_expired','not_configured','mode_unavailable'].includes(e.message)){
      studio.reset();leaveHosted(failure(e));
      if(!modal.open)modal.showModal();
    }
    throw e;
  }
}
function probeStatus(message,state){
  const el=get('aiProbeResult');
  el.dataset.state=state;el.textContent=message;el.hidden=!message;
  const button=get('aiTestConnection');
  button.textContent=state==='success'?'✓ 连接成功':'测试连接';
  button.classList.toggle('connected',state==='success');
}
function resetProbe(){
  found=[];preferred=null;
  get('aiSavedChoice').hidden=true;
  get('aiPurposeLabel').hidden=true;
  get('aiPurpose').value='';
  get('aiModelPicker').replaceChildren();
  get('aiListLabel').hidden=get('aiCapabilities').hidden=true;
  get('aiCapabilities').textContent='';
  probeStatus('','');kindChanged();
}
function formProfile(probe=false){
  const p=personalProfile({kind:get('aiKind').value,url:get('aiURL').value,
    key:get('aiKey').value,model:probe?'':get('aiModel').value},probe);
  if(!p||new URL(p.url).origin===location.origin)return null;
  if(p.kind==='generation'&&preferred)p.preferred=preferred;
  return p;
}
function selectModel(){
  const item=found[get('aiModelPicker').value];
  const chat=get('aiKind').value==='chat';
  const info=get('aiCapabilities');
  get('aiSavedChoice').hidden=true;
  get('aiPurposeLabel').hidden=!item?.compatible||item.basis==='declared';
  get('aiModelLabel').hidden=!chat||!!item;
  info.hidden=!item;
  if(!item){if(chat)get('aiModel').focus();return;}
  if(chat){
    get('aiModel').value=item.model;
    info.textContent=item.details||'服务仅返回了模型名称。';
  }else if(item.compatible){
    const purpose=item.type==='unknown'?'':item.type;
    get('aiPurpose').value=purpose;
    preferred=purpose?{type:purpose,channel:item.channel,model:item.model}:null;
    const basis=item.basis==='declared'?'网关已声明生成类型。':item.basis==='name'?'按名称推测用途，可手动调整。':'网关未标注生成用途，请确认模型支持后选择。';
    info.textContent=basis+'费用以网关为准。';
  }else{
    preferred={type:item.type,channel:item.channel,model:item.model};
    const rates=item.qualities.map(q=>q.name+' · '+q.credits+' 积分'+(q.perSecond?'/秒':'')).join('，');
    const extra=item.type==='image'?(item.limit?'最多 '+item.limit+' 张参考图':'仅文生图'):
      '时长 '+(item.times.length>8?item.times[0]+'–'+item.times.at(-1):item.times.join(' / '))+' 秒';
    info.textContent=[extra,'画幅 '+item.ratios.join('、'),rates].join(' ｜ ');
  }
}
function populateModels(items){
  const picker=get('aiModelPicker'),chat=get('aiKind').value==='chat';
  const previous=get('aiModel').value.trim();
  const selected=items.findIndex(m=>chat?m.model===previous:
    m.type===preferred?.type&&m.channel===preferred?.channel&&m.model===preferred?.model);
  found=items;picker.replaceChildren();
  get('aiListLabel').hidden=!items.length;
  if(!items.length){selectModel();return;}
  const options=document.createDocumentFragment();
  for(const [i,item] of items.entries()){
    const text=chat?item.model:(item.type==='image'?'图片':item.type==='video'?'视频':'未标注')+' · '+
      (item.compatible?item.model:item.title+' / '+item.label);
    options.append(new Option(text,String(i)));
  }
  if(chat)options.append(new Option('手动填写模型名称','manual'));
  picker.append(options);
  picker.value=selected>=0?String(selected):chat&&previous?'manual':'0';
  selectModel();
}
function probeError(error){
  const messages={
    model_denied:'密钥无效或没有读取模型的权限，请检查密钥和账号权限。',
    model_missing:'未找到模型目录。请核对地址是否包含正确的版本路径，例如 /v1 或 /openapi。',
    model_format:'服务响应格式不匹配，请检查接口类型和地址。',
    model_timeout:'连接超时，请检查服务是否运行。',
    rate_limit:'请求过于频繁，请稍后重试。'
  };
  if(/^model_http_\d{3}$/.test(error.message))return '服务返回 HTTP '+error.message.slice(-3)+'，请检查服务状态。';
  return messages[error.message]||'未能连接。请检查地址、网络和服务的跨域设置。';
}
async function probe(list){
  if(busy||hosted)return;
  const profile=formProfile(true);
  if(!profile){
    probeStatus('请填写 HTTPS 或本机接口地址，地址中不要包含账号、密钥或查询参数。','error');
    get('aiURL').focus();return;
  }
  const start=performance.now(),request=controller=new AbortController();
  const timer=setTimeout(()=>request.abort(),16000);
  setBusy(true);probeStatus(list?'正在读取模型…':'正在测试连接…','loading');
  try{
    const result=await direct({action:'inspect',profile,list},request.signal);
    if(!modal.open||request.signal.aborted)return;
    const elapsed=Math.round(performance.now()-start);
    if(list){
      populateModels(result.models);
      get('aiTrial').hidden=get('aiCreate').hidden=true;
      note('暂存后使用当前设置。');
      rememberEdit();
    }
    const detected=result.protocol==='v1'?'已识别兼容网关':result.protocol==='native'?'已识别原生接口':'对话目录可用';
    probeStatus(detected+' · '+(list?'已读取 ':'共 ')+result.count+' 个模型 · '+elapsed+' ms'+
      (result.protocol==='v1'&&!result.mediaCount?'。目录未标注可用的图片或视频模型。':''),'success');
  }catch(e){
    if(modal.open){
      resetProbe();
      probeStatus(request.signal.aborted?'连接超时，请重试。':probeError(e),'error');
    }
  }finally{
    clearTimeout(timer);controller=null;setBusy(false);
  }
}
get('aiTestConnection').onclick=()=>probe(false);
get('aiReadModels').onclick=()=>probe(true);
get('aiModelPicker').onchange=()=>{selectModel();rememberEdit();};
get('aiPurpose').onchange=()=>{
  const item=found[get('aiModelPicker').value],type=get('aiPurpose').value;
  preferred=type&&item?{model:item.model,type,channel:'v1'}:null;
  rememberEdit();
};
function leaveHosted(reason){
  access='';switchMode(false);
  note(reason+' 已切回个人接口。',true);
}
function failure(error){
  switch(error.message){
    case 'access_denied':return '访问码无效。';
    case 'guest_expired':return '临时访问码已到期，请联系站点管理员。';
    case 'not_configured':return '访问码正确，站点尚未配置后台服务。';
    case 'static_only':return '当前是纯静态版，后台未启用。';
    case 'personal':return '个人接口未返回可用结果，请检查接口地址、模型、密钥和跨域设置。';
    default:return '请求未完成，请检查服务状态。';
  }
}
get('aiForm').onsubmit=async event=>{
  event.preventDefault();
  if(busy)return;
  if(!hosted){
    const profile=formProfile();
    if(!profile){
      note(get('aiKind').value==='chat'&&!get('aiModel').value.trim()?'请先读取模型或手动填写模型名称。':'请核对服务地址及密钥，地址中不要包含账号或查询参数。',true);return;
    }
    if(profile.kind==='generation'&&!get('aiPurposeLabel').hidden&&!preferred){
      note('请选择支持图片或视频生成的模型和用途。',true);return;
    }
    if(profile.kind==='generation-test'&&/\/v1\/?$/i.test(new URL(profile.url).pathname)){
      note('兼容网关不提供星辰的固定测试线路，请选择正式生成后使用测试连接。',true);return;
    }
    const keep=get('aiRemember').checked;
    if(!syncPersonal(true))return;
    displayURL=get('aiURL').value;
    studio.reset();route=null;personal=profile;
    switchMode(false);
    note(keep?'已启用并保存，刷新本标签页后恢复。':'个人配置已暂存，刷新页面后清除。');
    if(personal.kind==='generation')enterStudio();
    return;
  }
  if(access){switchMode(false);return;}
  const code=get('aiCode').value.trim();
  get('aiCode').value='';
  if(!/^[!-~]+$/.test(code)){leaveHosted('请输入有效的访问码。');return;}
  setBusy(true);note('正在验证访问码…');
  const request=controller=new AbortController();
  const timer=setTimeout(()=>request.abort(),15000);
  try{
    const result=await service('access',code,{},request.signal);
    if(result.ready!==true||request.signal.aborted)throw Error('invalid');
    studio.reset();access=code;hostedKind=result.kind;
    guestNotice=Number.isSafeInteger(result.expiresAt)?'临时访问 · '+new Date(result.expiresAt).toLocaleString('zh-CN',{hour12:false})+' 到期（本地时间）':'';
    render();note('后台接口已解锁。');
    if(hostedKind==='generation')enterStudio();
  }catch(e){
    if(modal.open){setBusy(false);leaveHosted(failure(e));}
  }finally{clearTimeout(timer);controller=null;setBusy(false);}
};
async function sendTrial(type){
  const text=get('aiText').value.trim();
  if(busy||!(hosted?access:personal))return;
  if(!type&&!validText(text)){get('aiText').focus();return;}
  const body=type?{type}:{text};
  const request=controller=new AbortController();
  const timer=setTimeout(()=>request.abort(),50000);
  setBusy(true);get('aiAnswer').textContent='正在等待回复…';
  try{
    const result=hosted?(await service(type?'test':'chat',access,body,request.signal)).text:(await direct({profile:personal,...body},request.signal)).text;
    if(!request.signal.aborted)get('aiAnswer').textContent=result;
  }catch(e){
    if(hosted&&['access_denied','guest_expired','not_configured'].includes(e.message)){
      setBusy(false);leaveHosted(failure(e));
    }else get('aiAnswer').textContent=failure(e);
  }finally{clearTimeout(timer);controller=null;setBusy(false);}
}
get('aiSend').onclick=()=>sendTrial();
get('aiImageTest').onclick=()=>sendTrial('image');
get('aiVideoTest').onclick=()=>sendTrial('video');
get('aiClear').onclick=()=>{
  try{preferences.clear();}catch{note('浏览器未能清除配置，请检查存储权限。',true);return;}
  displayURL='';
  studio.reset(true);personal=null;route=null;switchMode(false);note('已清除个人配置和本页后台授权。');
};
get('aiPersonal').onclick=()=>switchMode(false);
get('aiHosted').onclick=()=>switchMode(true);
get('aiForm').oninput=e=>{
  if(hosted)return;
  if(e.target.id==='aiRemember'){
    if(e.target.checked)rememberEdit();
    else if(syncPersonal())note('已关闭自动保存，刷新后不再保留个人配置和密钥。');
    return;
  }
  if(['aiURL','aiKind','aiKey'].includes(e.target.id))resetProbe();
  get('aiTrial').hidden=get('aiCreate').hidden=true;
  if(get('aiRemember').checked)rememberEdit();
  else note('点击「暂存并使用」启用，刷新后清除。');
};
get('aiClose').onclick=()=>modal.close();
modal.onclose=()=>{
  if(modal.open)return;
  controller?.abort();
  resetProbe();
  for(const id of ['aiCode','aiKey','aiText','aiURL','aiModel'])get(id).value='';
  get('aiAnswer').textContent='';
};
opener.onclick=()=>{
  if(busy)return;
  if(!studio.root.hidden){studio.hide();return;}
  if(!access&&preferences.draft){switchMode(false);modal.showModal();return;}
  if((access?hostedKind:personal?.kind)==='generation'||(!personal&&!access))enterStudio();
  else{switchMode(!!access);modal.showModal();}
};
render();
