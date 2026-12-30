import {connection,readJson} from './ai-protocol.mjs';
import {catalog} from './ai-media.mjs';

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
  }else if(path.endsWith('/generation/config')){
    url.pathname=path.slice(0,-'/generation/config'.length)||'/';
  }
  p.url=url.href;
  return p;
}

export function modelURL(profile){
  const url=new URL(profile.url);
  const path=url.pathname.replace(/\/+$/,'');
  if(profile.kind!=='chat')url.pathname=path+'/generation/config';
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

export async function discover(profile,signal,send=fetch){
  const headers={Accept:'application/json'};
  if(profile.key)headers.Authorization='Bearer '+profile.key;
  const response=await send(modelURL(profile),{
    method:'GET',headers,signal,cache:'no-store',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer'
  });
  if([401,403].includes(response.status))throw Error('model_denied');
  if([404,405,501].includes(response.status))throw Error('model_missing');
  if(response.status===429)throw Error('rate_limit');
  if(!response.ok)throw Error('model_http_'+response.status);
  const result=await readJson(response,8*1024*1024).catch(()=>{throw Error('model_format');});
  let models;
  if(profile.kind==='chat')models=chatModels(result);
  else{
    if(result?.code!==0||!(Array.isArray(result.data?.imageConfig)||Array.isArray(result.data?.videoConfig)))throw Error('model_format');
    models=catalog(result.data);
  }
  if(profile.key&&profile.key.length>=8&&JSON.stringify(models).includes(profile.key))throw Error('model_format');
  return models;
}
