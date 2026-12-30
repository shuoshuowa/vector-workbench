import {readJson,validText} from './ai-protocol.mjs';

// Only the isolated browser request worker uses these public provider paths.
// The OAuth grant is never substituted into a custom URL or a hosted request.
const base='https://openrouter.ai/api/v1/';
async function request(path,key,body,timeout=30000,maxBytes=4*1024*1024){
  const headers={Accept:'application/json'};
  if(key)headers.Authorization='Bearer '+key;
  if(body)headers['Content-Type']='application/json';
  const r=await fetch(base+path,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
    signal:AbortSignal.timeout(timeout),credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
  if(!r.ok)throw Error(r.status===401?'router_expired':r.status===402?'router_funds':'router_request');
  return readJson(r,maxBytes);
}
export function routerCatalog(allowed,info){
  const ids=new Set(allowed.data.map(m=>m.id)),models=[];
  for(const m of info.data){
    if(!ids.has(m.id))continue;
    const params=m.supported_parameters||{},images=params.input_references;
    const ratios=(params.aspect_ratio?.values||[]).filter(r=>/^\d+:\d+$/.test(r));
    const qualityField=['resolution','quality'].find(k=>Array.isArray(params[k]?.values)&&params[k].values.length);
    const qualities=(qualityField?params[qualityField].values:['默认']).map(name=>({name,credits:0,perSecond:false}));
    const channel=m.id.split('/')[0];
    models.push({channel,title:channel,model:m.id,label:(m.name||m.id).replace(/^[^:]+: /,''),
      ratios:ratios.length?ratios:['1:1'],fixedRatio:!ratios.length,qualities,qualityField,
      type:'image',times:[0],limit:Math.min(16,images?.max??0),minImages:images?.min??0,preferred:channel==='openai'});
  }
  if(!models.length)throw Error('router_empty');
  return models;
}
export async function routerRequest(data){
  if(data.action==='router-exchange'){
    const {key}=await request('auth/keys',null,{code:data.code,code_verifier:data.verifier,code_challenge_method:'S256'});
    if(typeof key!=='string'||!key)throw Error('router_request');
    return {key};
  }
  if(!data.key)throw Error('router_expired');
  if(data.action==='models'){
    const [allowed,catalog]=await Promise.all([
      request('models/user?output_modalities=image',data.key),
      request('images/models',data.key)
    ]);
    return {models:routerCatalog(allowed,catalog)};
  }
  const b=data.body;
  if(data.action!=='router-image'||!b?.confirm||!validText(b.prompt)||!Array.isArray(b.images))throw Error('invalid_input');
  const payload={model:b.model,prompt:b.prompt,response_format:'b64_json',n:1};
  if(!b.fixedRatio)payload.aspect_ratio=b.ratio;
  if(['resolution','quality'].includes(b.qualityField))payload[b.qualityField]=b.quality;
  if(b.images.length){
    const reader=new FileReaderSync();
    payload.input_references=b.images.map(blob=>({type:'image_url',image_url:{url:reader.readAsDataURL(blob)}}));
  }
  const response=await request('images',data.key,payload,300000,48*1024*1024);
  const item=response?.data?.[0];
  if(item?.b64_json){
    const binary=atob(item.b64_json),bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    const type=bytes[0]===255?'image/jpeg':bytes[0]===82?'image/webp':'image/png';
    return {blob:new Blob([bytes],{type})};
  }
  if(item?.url&&new URL(item.url).protocol==='https:'&&!item.url.includes(data.key))return {url:item.url};
  throw Error('router_request');
}
