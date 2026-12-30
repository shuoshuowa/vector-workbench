import {readJson,validText} from './ai-protocol.mjs';
import {percent} from './ai-progress.mjs';

// Personal OpenAI-compatible gateways expose IDs, sometimes without any
// capability metadata. Treat name matches as hints, not a price or permission.
const strings=value=>Array.isArray(value)?value.filter(v=>typeof v==='string'):[];
const IMAGE_ID=/(?:^|[\/:._-])(?:gpt[-_]?image|dall[-_]?e|image|imagen\d*|flux|sdxl|stable[-_]?diffusion|seedream|nano[-_]?banana|recraft|ideogram|text2image|txt2img)(?:[\/:._-]|\d|$)/i;
const VIDEO_ID=/(?:^|[\/:._-])(?:video|sora|veo|seedance|kling|hailuo|text2video|t2v|wan[.\d-]*t2v)(?:[\/:._-]|\d|$)/i;
const fields=(m,type)=>{
  const caps=[...strings(m.supported_endpoint_types),...strings(m.output_modalities),
    ...strings(m.architecture?.output_modalities),...strings(m.capabilities)].map(s=>s.toLowerCase());
  return type==='image'?caps.some(v=>/^(image|images|images\/generations|image[-_]generation|openai[-_]image)$/.test(v)):
    caps.some(v=>/^(videos?|openai[-_]video|video[-_]generation)$/.test(v));
};
export const qualityLabel=name=>({
  '默认':'默认',auto:'自动',low:'低 · 快速',medium:'中 · 标准',high:'高 · 精细',xhigh:'超高',max:'最高',
  standard:'标准',hd:'高清', '1k':'1K','2k':'2K','4k':'4K'
})[String(name).toLowerCase()]||String(name);
function qualityOptions(id){
  if(/grok-imagine-image-2\.0/i.test(id))return ['默认','low','medium'];
  if(/grok-imagine-image/i.test(id))return ['默认'];
  if(/dall[-_]?e[-_]?3/i.test(id))return ['默认','standard','hd'];
  if(/dall[-_]?e[-_]?2/i.test(id))return ['默认','standard'];
  const list=['默认','low','medium','high'];
  if(/gpt[-_]image[-_]2\.[56][-_](?:flare|sunburst)/i.test(id))list.push('xhigh','max');
  return list;
}
const largeSizes={
  '1:1':['1536x1536','2048x2048','2880x2880'],
  '3:2':['1920x1280','2304x1536','3456x2304'],
  '2:3':['1280x1920','1536x2304','2304x3456'],
  '16:9':['2048x1152','2560x1440','3840x2160'],
  '9:16':['1152x2048','1440x2560','2160x3840']
};
export function outputOptions(model,ratio){
  if(!model?.compatible||model.type!=='image')return [];
  const meta=model.meta||{};
  if(meta.resolutions?.length)return ['默认',...meta.resolutions.filter(x=>x!=='默认')];
  if(meta.sizes?.length){
    const [a,b]=ratio.split(':').map(Number);
    return meta.sizes.filter(value=>{
      const [w,h]=value.split('x').map(Number);return Math.abs(w/h-a/b)<.01;
    });
  }
  if(/grok-imagine-image/i.test(model.model))return ['默认','1k','2k'];
  if(/gpt[-_]image[-_]2(?:$|[.\-_])/i.test(model.model)&&sizes[ratio])return [sizes[ratio],...largeSizes[ratio]];
  return [];
}
export function compatibleModel(model,type,basis='manual'){
  const video=type==='video',meta=model.meta||{};
  const choices=meta.ratios?.length?meta.ratios:video?['16:9','9:16']:['1:1','3:2','2:3','16:9','9:16'];
  const qualities=meta.qualities?.length?meta.qualities:video?['默认']:qualityOptions(model.model);
  return {...model,type,basis,compatible:true,channel:'v1',title:'兼容接口 /v1',
    limit:video?0:meta.limit??(/dall[-_]?e[-_]?3/i.test(model.model)?0:16),
    ratios:choices,times:video?(meta.times?.length?meta.times:[0,4,8,12]):[0],
    qualities:qualities.map(name=>({name,credits:null,perSecond:false}))};
}
export function compatibleCatalog(items){
  const result=[],others=[];
  for(const record of items){
    const m=typeof record==='string'?{id:record}:record;
    const id=m?.id??m?.model??m?.name;
    if(typeof id!=='string'||!id.trim()||id.length>200)continue;
    const params=m.supported_parameters||{};
    const limit=m.inputImagesMax??m.max_input_images??params.input_references?.max;
    const meta={
      ratios:strings(m.aspectRatios??m.aspect_ratios??params.aspect_ratio?.values).filter(v=>/^\d{1,3}:\d{1,3}$/.test(v)),
      qualities:[...new Set(strings(Array.isArray(m.qualities)?m.qualities.map(q=>q?.quality??q):params.quality?.values).filter(s=>s.length<=40))],
      resolutions:strings(m.resolutions??params.resolution?.values).filter(s=>s.length<=40),
      sizes:strings(m.sizes??params.size?.values).filter(s=>/^\d{2,5}x\d{2,5}$/.test(s)),
      times:(Array.isArray(m.duration?.options)?m.duration.options:[]).filter(n=>Number.isInteger(n)&&n>0),
      limit:Number.isInteger(limit)&&limit>=0?Math.min(limit,32):null
    };
    const item={model:id.trim(),label:id.trim(),meta,compatible:true};
    const types=['image','video'].filter(type=>fields(m,type));
    if(types.length){for(const type of types)result.push(compatibleModel(item,type,'declared'));continue;}
    if(VIDEO_ID.test(id))result.push(compatibleModel(item,'video','name'));
    else if(IMAGE_ID.test(id))result.push(compatibleModel(item,'image','name'));
    else others.push({...item,type:'unknown'});
  }
  return [...new Map([...result,...others].map(m=>[m.type+'|'+m.model,m])).values()];
}

const sizes={'1:1':'1024x1024','3:2':'1536x1024','2:3':'1024x1536','16:9':'1536x864','9:16':'864x1536'};
const safeId=id=>typeof id==='string'&&/^[\w.:~-]{1,400}$/.test(id);
function resultURL(value,profile){
  const u=new URL(value);
  if(u.protocol!=='https:'||u.username||u.password||(profile.key&&u.href.includes(profile.key)))throw Error('invalid_result');
  return u.href;
}
function decodeImage(value){
  const raw=atob(value.replace(/^data:image\/(?:png|jpeg|webp);base64,/,'')),bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  const type=bytes[0]===137?'image/png':bytes[0]===255?'image/jpeg':bytes[0]===82?'image/webp':null;
  if(!type)throw Error('invalid_result');
  return new Blob([bytes],{type});
}

export async function compatibilityRequest(profile,action,body,signal,send=fetch){
  const base=profile.url.replace(/\/+$/,'');
  if(profile.kind!=='generation')throw Error('invalid_input');
  const headers={Accept:'application/json'};
  if(profile.key)headers.Authorization='Bearer '+profile.key;
  async function request(path,payload){
    const form=payload instanceof FormData;
    if(payload&&!form)headers['Content-Type']='application/json';
    const response=await send(base+path,{method:payload?'POST':'GET',headers,
      body:form?payload:payload?JSON.stringify(payload):undefined,
      redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal});
    if(!response.ok)throw Error('gateway_http_'+response.status);
    if(action==='video-file'){
      if(!response.headers.get('content-type')?.startsWith('video/'))throw Error('invalid_result');
      return {blob:await response.blob()};
    }
    const json=await readJson(response,56*1024*1024);
    if(json?.error)throw Error('gateway_error');
    return json;
  }
  if(action==='video-file'||action==='status'){
    if(!safeId(body?.taskId)||['.','..'].includes(body.taskId))throw Error('invalid_input');
    const path='/videos/'+encodeURIComponent(body.taskId);
    if(action==='video-file')return request(path+'/content');
    const result=await request(path);
    const state=String(result.status||'').toLowerCase();
    if(['failed','cancelled','canceled','expired','error'].includes(state))return {status:4};
    if(['completed','success','succeeded'].includes(state)){
      const url=result.video_url??result.url??result.output?.url??result.data?.[0]?.url;
      return url?{status:3,url:resultURL(url,profile)}:{status:3,contentId:body.taskId};
    }
    if(!['queued','pending','in_progress','processing','running','submitted'].includes(state))throw Error('invalid_result');
    return {status:state==='queued'?1:2,progress:percent(result.progress)};
  }
  if(action!=='create'||!body?.confirm||!validText(body.prompt)||!body.model||!['image','video'].includes(body.type))
    throw Error('invalid_input');
  const params={model:body.model,prompt:body.prompt.trim()};
  if(body.type==='video'){
    if(body.images?.length)throw Error('invalid_input');
    if(body.duration)params.seconds=String(body.duration);
    if(body.ratio==='16:9'||body.ratio==='9:16')params.size=body.ratio==='16:9'?'1280x720':'720x1280';
    const video=await request('/videos',params);
    const taskId=video.id??video.task_id;
    if(!safeId(taskId))throw Error('invalid_result');
    return {taskId};
  }
  params.n=1;
  if(body.resolution&&body.resolution!=='默认'){
    if(/^\d{2,5}x\d{2,5}$/.test(body.resolution))params.size=body.resolution;
    else{
      params.resolution=body.resolution;
      params.aspect_ratio=body.ratio;
    }
  }else if(sizes[body.ratio])params.size=sizes[body.ratio];
  if(body.quality&&body.quality!=='默认')params.quality=body.quality;
  const images=body.images||[];
  if(body.editMask&&(images.length!==1||!(body.editMask instanceof Blob)||body.editMask.type!=='image/png'))
    throw Error('invalid_input');
  let result;
  if(images.length){
    const form=new FormData();
    for(const [key,value] of Object.entries(params))form.append(key,String(value));
    for(const [i,blob] of images.entries()){
      if(!(blob instanceof Blob)||blob.type!=='image/png')throw Error('invalid_input');
      form.append(images.length>1?'image[]':'image',blob,'reference-'+(i+1)+'.png');
    }
    if(body.editMask)form.append('mask',body.editMask,'edit-mask.png');
    result=await request('/images/edits',form);
  }else result=await request('/images/generations',params);
  const image=result.data?.[0];
  if(image?.b64_json)return {blob:decodeImage(image.b64_json)};
  if(image?.url)return {url:resultURL(image.url,profile)};
  throw Error('invalid_result');
}
