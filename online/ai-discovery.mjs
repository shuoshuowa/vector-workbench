import {connection,readJson} from './ai-protocol.mjs';
import {catalog} from './ai-media.mjs';
import {compatibleCatalog,compatibleModel} from './ai-compatible.mjs';

// Keep custom endpoints as entered. A bare host or version root is shorthand
// for its compatible chat endpoint. Probe only the matching origin.
export function personalProfile(input,probe=false){
  const p=connection(input,false,probe);
  if(!p)return null;
  const url=new URL(p.url);
  const path=url.pathname.replace(/\/+$/,'');
  if(p.kind==='chat'){
    if(!path)url.pathname='/v1/chat/completions';
    else if(/\/v\d+(?:beta\d*)?$/i.test(path))url.pathname=path+'/chat/completions';
    else if(path.endsWith('/models'))url.pathname=path.slice(0,-'/models'.length)+'/chat/completions';
  }else{
    url.pathname=path.replace(/\/(?:generation\/config|models|images\/(?:generations|edits)|videos|chat\/completions)$/i,'')||'/';
  }
  p.url=url.href;
  return p;
}

export function modelURL(profile){
  const url=new URL(profile.url);
  const path=url.pathname.replace(/\/+$/,'');
  if(profile.kind!=='chat')url.pathname=path+(/\/v1$/i.test(path)?'/models':'/generation/config');
  else if(path.endsWith('/chat/completions'))url.pathname=path.slice(0,-'/chat/completions'.length)+'/models';
  else url.pathname=path+'/models';
  return url.href;
}

function chatModels(value){
  const entries=Array.isArray(value)?value:value?.data??value?.models;
  if(!Array.isArray(entries)||value?.error)throw Error('model_format');
  const unique=new Map();
  for(const record of entries){
    const id=typeof record==='string'?record:record?.id??record?.model??record?.name;
    if(typeof id!=='string'||!id.trim()||id.length>200||unique.has(id))continue;
    const details=[];
    const labels={text:'文字',image:'图片',video:'视频',audio:'音频',tools:'工具调用',vision:'视觉',thinking:'推理',completion:'生成'};
    const describe=list=>Array.isArray(list)?list.filter(s=>typeof s==='string'&&s.length<=60).map(s=>Object.hasOwn(labels,s)?labels[s]:s).join('、'):'';
    const input=describe(record.architecture?.input_modalities??record.input_modalities);
    const output=describe(record.architecture?.output_modalities??record.output_modalities);
    const capabilities=describe(record.capabilities);
    const context=record.context_length??record.context_window;
    if(input)details.push('输入 '+input);
    if(output)details.push('输出 '+output);
    if(capabilities)details.push(capabilities);
    if(Number.isSafeInteger(context)&&context>0)details.push('上下文 '+context.toLocaleString('zh-CN')+' tokens');
    unique.set(id,{model:id.trim(),label:id.trim(),details:details.join(' · ')});
  }
  if(entries.length&&!unique.size)throw Error('model_format');
  return [...unique.values()];
}

async function readDirectory(profile,url,signal,send){
  const headers={Accept:'application/json'};
  if(profile.key)headers.Authorization='Bearer '+profile.key;
  const response=await send(url,{
    method:'GET',headers,signal,cache:'no-store',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer'
  });
  if([401,403].includes(response.status))throw Error('model_denied');
  if([404,405,501].includes(response.status))throw Error('model_missing');
  if(response.status===429)throw Error('rate_limit');
  if(!response.ok)throw Error('model_http_'+response.status);
  return readJson(response,8*1024*1024).catch(()=>{throw Error('model_format');});
}

export async function inspectDirectory(profile,signal,send=fetch){
  const root=profile.url.replace(/\/+$/,'');
  const path=new URL(root).pathname.replace(/\/+$/,'');
  const explicitV1=/\/v1$/i.test(path);
  const native=/\/openapi$/i.test(path);
  const sources=profile.kind==='chat'?[[modelURL(profile),'chat',profile.url]]:
    explicitV1?[[root+'/models','v1',root]]:
    native?[[root+'/generation/config','native',root]]:
    path?[[root+'/generation/config','native',root],[root+'/models','v1',root],[root+'/v1/models','v1',root+'/v1']]:
    [[root+'/v1/models','v1',root+'/v1'],[root+'/generation/config','native',root],[root+'/openapi/generation/config','native',root+'/openapi']];
  let failure;
  for(const [url,protocol,base] of sources){
    try{
      const data=await readDirectory(profile,url,signal,send);
      let models;
      if(protocol==='native'){
        if(data?.code!==0||!(Array.isArray(data.data?.imageConfig)||Array.isArray(data.data?.videoConfig)))throw Error('model_format');
        models=catalog(data.data);
      }else{
        const all=chatModels(data);
        models=protocol==='chat'?all:compatibleCatalog(Array.isArray(data)?data:data.data??data.models);
      }
      if(profile.key&&profile.key.length>=8&&JSON.stringify(models).includes(profile.key))throw Error('model_format');
      return {protocol,base,models};
    }catch(error){
      // A missing route can also fail its CORS preflight. Only continue
      // with read-only paths under this same user-provided base.
      if(error instanceof TypeError&&!signal?.aborted){failure=error;continue;}
      if(!['model_missing','model_format'].includes(error.message))throw error;
      failure=error;
    }
  }
  throw failure;
}
export async function discover(profile,signal,send=fetch){
  return (await inspectDirectory(profile,signal,send)).models;
}
export function studioCatalog(list,preferred){
  const known=list.filter(m=>m.type!=='unknown');
  const override=list.find(m=>m.compatible&&m.model===preferred?.model);
  if(override&&['image','video'].includes(preferred.type)&&
    !known.some(m=>m.model===preferred.model&&m.type===preferred.type))
    known.unshift(compatibleModel(override,preferred.type));
  return known;
}
