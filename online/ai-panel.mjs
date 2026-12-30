import {connection,validText} from './ai-protocol.mjs';
import {createStudio} from './ai-studio.mjs';
import {authorize} from './ai-auth.mjs';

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
    <button type="button" id="aiOAuth">授权登录</button>
  </div>
  <form id="aiForm" autocomplete="off" novalidate>
    <section id="aiOAuthFields" hidden>
      <h3>OpenRouter</h3>
      <p>登录并授权后读取账户可用的图片模型，包括可用的 GPT Image 等模型。生成费用由 OpenRouter 结算，不能使用 ChatGPT 订阅抵扣。</p>
      <p>授权会在 OpenRouter 创建一把个人密钥。建议有效期 1 小时，可在授权页调整。快改只在当前页面内存中使用它，刷新后需重新授权。</p>
      <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener noreferrer">管理或撤销 OpenRouter 密钥 ↗</a>
    </section>
    <section id="aiLocalFields">
      <p>浏览器直接连接你填写的服务。没有接口也可以正常编辑文件。</p>
      <label>接口类型<select id="aiKind"><option value="chat">文字对话</option><option value="generation">图片 / 视频 · 正式生成</option><option value="generation-test">图片 / 视频 · 测试线路</option></select></label>
      <label>接口地址<input id="aiURL" type="url" placeholder="填写完整的对话接口地址" spellcheck="false" autocomplete="off"></label>
      <small>支持 HTTPS 或本机回环地址，服务需允许浏览器跨域访问。</small>
      <label id="aiModelLabel">模型名称<input id="aiModel" placeholder="填写服务商提供的模型名称" maxlength="200" spellcheck="false" autocomplete="off"></label>
      <label>个人密钥<input id="aiKey" type="password" placeholder="本机服务无需密钥时可留空" maxlength="4096" autocomplete="new-password"></label>
      <label class="ai-remember"><input type="checkbox" id="aiRemember">刷新后在本标签页保留个人配置和密钥</label>
    </section>
    <section id="aiSharedFields" hidden>
      <p>输入站点提供的访问码。验证通过后由后台代为调用服务，页面不会收到服务商密钥。</p>
      <label id="aiCodeLabel">后台访问码<input id="aiCode" type="password" placeholder="输入访问码" maxlength="512" autocomplete="new-password"></label>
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
  studio.reset();switchMode(shared??(oauthKey?'oauth':!!access));modal.showModal();
});

const storage='vq-ai-personal-v1';
let personal=null,access='',hosted=false,hostedKind='',busy=false,controller=null;
let oauth=false,oauthKey='';
try{personal=connection(JSON.parse(sessionStorage.getItem(storage)));}catch{}
const saved=()=>{try{return !!sessionStorage.getItem(storage);}catch{return false;}};
function note(text,error=false){
  get('aiMessage').textContent=text;
  get('aiMessage').classList.toggle('invalid',error);
}
function render(){
  const active=oauth?!!oauthKey:hosted?!!access:!!personal;
  const media=(hosted?hostedKind:personal?.kind)==='generation-test';
  const creation=oauth||(hosted?hostedKind:personal?.kind)==='generation';
  get('aiTitle').textContent='AI 接口设置';
  get('aiCreate').hidden=!active||!creation;
  get('aiLocalFields').hidden=hosted||oauth;
  get('aiOAuthFields').hidden=!oauth;
  get('aiSharedFields').hidden=!hosted;
  get('aiPersonal').setAttribute('aria-pressed',!hosted&&!oauth);
  get('aiOAuth').setAttribute('aria-pressed',oauth);
  get('aiHosted').setAttribute('aria-pressed',hosted);
  get('aiSave').textContent=oauth?(oauthKey?'断开本页授权':'登录 OpenRouter'):hosted?(access?'退出后台':'验证并使用'):'暂存并使用';
  get('aiCode').disabled=!!access;
  get('aiCodeLabel').hidden=!!access;
  get('aiTrial').hidden=!active||creation;
  get('aiMediaTrial').hidden=!media;
  get('aiTextTrial').hidden=media;
  get('aiTrial').open=active&&media;
  get('aiTarget').textContent=hosted?'后台接口':personal?new URL(personal.url).host:'';
  opener.dataset.active=oauthKey||access?'hosted':personal?'personal':'none';
  opener.title=oauthKey?'AI 创作 · OpenRouter':access?'AI 创作 · 后台已解锁':personal?'AI 创作 · 个人接口':'打开 AI 创作窗口';
}
function kindChanged(){
  const media=get('aiKind').value!=='chat';
  get('aiModelLabel').hidden=media;
  get('aiURL').placeholder=media?'填写原生 API 基础地址，包含 /openapi':'填写完整的对话接口地址';
}
function enterStudio(){
  if(modal.open)modal.close();
  hosted=!!access;
  studio.show(!!access,!!oauthKey||(access?hostedKind:personal?.kind)==='generation',!!oauthKey);
}
get('aiCreate').onclick=enterStudio;
get('aiKind').onchange=kindChanged;
function switchMode(shared){
  if(busy)return;
  oauth=shared==='oauth';
  if(!oauth)oauthKey='';
  shared=shared===true;
  if(!shared){access='';hostedKind='';}
  hosted=shared;
  get('aiKind').value=personal?.kind||'chat';kindChanged();
  get('aiURL').value=personal?.url||'';
  get('aiModel').value=personal?.model||'';
  get('aiKey').value=personal?.key||'';
  get('aiRemember').checked=saved();
  get('aiCode').value='';
  get('aiTrial').open=false;
  get('aiText').value=get('aiAnswer').textContent='';
  render();
  note(access?'后台接口已解锁。':shared?'验证前仍使用个人接口。':personal?'当前使用个人接口。':'默认使用个人接口，配置仅在本页暂存。');
  if(oauth)note(oauthKey?'已授权。断开仅清除本页凭据，撤销请到 OpenRouter。':'登录后将自动读取图片模型。');
}
function setBusy(value){
  busy=value;
  for(const id of ['aiSave','aiClear','aiPersonal','aiHosted','aiOAuth','aiSend','aiImageTest','aiVideoTest'])get(id).disabled=value;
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
  const signal=AbortSignal.timeout(action==='router-image'?310000:50000);
  if(action==='preview'){
    try{return await direct({action,url:body.url},signal);}
    catch(e){if(!hosted||!body.proof)throw e;}
  }
  if(oauthKey){
    if(!['router-image','models'].includes(action))throw Error('invalid_input');
    try{return await direct({action,body,router:true,key:oauthKey},signal);}
    catch(e){
      if(e.message==='router_expired'){
        oauthKey='';studio.reset();switchMode('oauth');note('授权失效，请重新登录。',true);
        if(!modal.open)modal.showModal();
      }
      throw e;
    }
  }
  if(!hosted)return direct({profile:personal,action,body},signal);
  try{return await service(action,access,body,signal);}
  catch(e){
    if(['access_denied','not_configured','mode_unavailable'].includes(e.message)){
      studio.reset();leaveHosted(failure(e));
      if(!modal.open)modal.showModal();
    }
    throw e;
  }
}
function leaveHosted(reason){
  access='';switchMode(false);
  note(reason+' 已切回个人接口。',true);
}
function failure(error){
  switch(error.message){
    case 'access_denied':return '访问码无效。';
    case 'not_configured':return '访问码正确，站点尚未配置后台服务。';
    case 'static_only':return '当前是纯静态版，后台未启用。';
    case 'personal':return '个人接口未返回可用结果，请检查接口地址、模型、密钥和跨域设置。';
    default:return '请求未完成，请检查服务状态。';
  }
}
get('aiForm').onsubmit=async event=>{
  event.preventDefault();
  if(busy)return;
  if(oauth){
    if(oauthKey){
      oauthKey='';studio.reset(true);switchMode('oauth');note('已断开本页授权。需要彻底撤销时，请在 OpenRouter 删除相应密钥。');
      return;
    }
    const request=controller=new AbortController();
    setBusy(true);note('请在新窗口中完成授权，关闭本对话框可取消。');
    try{
      const result=await authorize(request.signal,direct);
      if(!request.signal.aborted&&modal.open){
        oauthKey=result.key;studio.reset();render();enterStudio();
      }
    }catch(e){
      if(modal.open)note(e.message==='popup'?'浏览器阻止了授权窗口，请允许本站弹窗。':'未完成授权。请检查网络或重新登录。',true);
    }finally{controller=null;setBusy(false);}
    return;
  }
  if(!hosted){
    const profile=connection({kind:get('aiKind').value,url:get('aiURL').value,model:get('aiModel').value,key:get('aiKey').value});
    if(!profile||new URL(profile.url).origin===location.origin){
      note('请填写完整的其他服务地址和模型名。地址中不能包含账号、密码或查询参数。',true);return;
    }
    const keep=get('aiRemember').checked;
    try{
      sessionStorage.removeItem(storage);
      if(keep)sessionStorage.setItem(storage,JSON.stringify(profile));
    }catch{if(keep){note('浏览器限制了标签页存储，请取消勾选后重试。',true);return;}}
    studio.reset();personal=profile;
    switchMode(false);
    note(keep?'个人配置已暂存在本标签页。':'个人配置已暂存，刷新页面后清除。');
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
    if(hosted&&['access_denied','not_configured'].includes(e.message)){
      setBusy(false);leaveHosted(failure(e));
    }else get('aiAnswer').textContent=failure(e);
  }finally{clearTimeout(timer);controller=null;setBusy(false);}
}
get('aiSend').onclick=()=>sendTrial();
get('aiImageTest').onclick=()=>sendTrial('image');
get('aiVideoTest').onclick=()=>sendTrial('video');
get('aiClear').onclick=()=>{
  try{sessionStorage.removeItem(storage);}catch{}
  studio.reset(true);personal=null;switchMode(false);note('已清除个人配置和本页后台授权。');
};
get('aiPersonal').onclick=()=>switchMode(false);
get('aiHosted').onclick=()=>switchMode(true);
get('aiOAuth').onclick=()=>switchMode('oauth');
get('aiForm').oninput=()=>{
  if(!hosted){get('aiTrial').hidden=get('aiCreate').hidden=true;note('暂存后使用这次修改。');}
};
get('aiClose').onclick=()=>modal.close();
modal.onclose=()=>{
  controller?.abort();
  for(const id of ['aiCode','aiKey','aiText','aiURL','aiModel'])get(id).value='';
  get('aiAnswer').textContent='';
};
opener.onclick=()=>{
  if(busy)return;
  if(!studio.root.hidden){studio.hide();return;}
  if(oauthKey||(access?hostedKind:personal?.kind)==='generation'||(!personal&&!access))enterStudio();
  else{switchMode(!!access);modal.showModal();}
};
render();
