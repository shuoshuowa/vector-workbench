import {readJson,validText} from './ai-protocol.mjs';
import {percent} from './ai-progress.mjs';
import {uploadReference,httpsURL,maxReferences} from './ai-upload.mjs';
export {validText};

const array=v=>Array.isArray(v)?v:[];
const name=v=>typeof v==='string'||typeof v==='number'?String(v).slice(0,150):'';
function durations(range){
  if(array(range?.options).length)return range.options.filter(n=>Number.isInteger(n)&&n>0);
  const {min,max}=range||{};
  if(!Number.isInteger(min)||!Number.isInteger(max)||min<1||max<min||max-min>600)return [];
  return Array.from({length:max-min+1},(_,i)=>min+i);
}

// Only offer text-to-image and text-to-video options with explicit prices.
export function catalog(config){
  const models=[];
  for(const type of ['image','video']){
    for(const line of array(config[type+'Config'])){
      const channel=name(line.channel);
      if(!channel||channel==='test')continue;
      for(const item of array(line.models)){
        if(type==='video'&&!array(item.modes).includes('text2video'))continue;
        if(type==='image'&&item.n&&(item.n.min>1||item.n.max<1))continue;
        const times=type==='video'?durations(item.duration):[0];
        const ratios=array(item.aspectRatios).filter(v=>typeof v==='string'&&/^\d+:\d+$/.test(v));
        const qualities=[];
        for(const q of array(item.qualities)){
          const pricing=q.pricing;
          if(!q.quality||!Number.isFinite(pricing?.credits)||pricing.credits<0)continue;
          if(pricing.type!=='fixed_total'&&!(type==='video'&&pricing.type==='per_second'))continue;
          qualities.push({name:name(q.quality),credits:pricing.credits,perSecond:pricing.type==='per_second'});
        }
        if(!item.model||!times.length||!ratios.length||!qualities.length)continue;
        const limit=type==='image'&&Number.isInteger(item.inputImagesMax)?Math.max(0,Math.min(maxReferences,item.inputImagesMax)):0;
        models.push({type,channel,title:name(line.title)||channel,model:name(item.model),limit,
          label:name(item.label)||name(item.model),qualities,times,ratios,preferred:!!line.defaultOption});
      }
    }
  }
  return models;
}
export function quote(model,quality,seconds){
  const q=model?.qualities.find(item=>item.name===quality);
  if(!q||!model.times.includes(seconds))return null;
  return q.credits*(q.perSecond?seconds:1);
}

async function call(profile,route,signal,send,payload,id){
  const headers={Accept:'application/json'};
  if(profile.key)headers.Authorization='Bearer '+profile.key;
  if(payload){headers['Content-Type']='application/json';headers['Idempotency-Key']=id;}
  const target=profile.url.replace(/\/+$/,'')+'/generation/'+route;
  const browser=typeof WorkerGlobalScope!=='undefined';
  const response=await send(target,{
    method:payload?'POST':'GET',headers,body:payload?JSON.stringify(payload):undefined,
    signal,redirect:'error',
    ...(browser?{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'}:{cf:{cacheTtl:0}})
  }).catch(()=>{throw Error('upstream_network');});
  if(!response.ok)throw Error(response.status===429?'rate_limit':'provider_http_'+response.status);
  const value=await readJson(response,1024*1024).catch(()=>{throw Error('provider_format');});
  if(value?.code!==0||!value.data)throw Error('provider_code_'+(Number.isSafeInteger(value?.code)?value.code:'unknown'));
  return value.data;
}
export async function mediaRequest(profile,action,body,signal,send=fetch){
  if(profile.kind!=='generation')throw Error('mode_unavailable');
  if(action==='reference')return uploadReference(profile,body,signal,send);
  if(action==='status'){
    if(typeof body.taskId!=='string'||!body.taskId||body.taskId.length>300)throw Error('invalid_input');
    const status=await call(profile,'status?taskId='+encodeURIComponent(body.taskId),signal,send);
    if(![1,2,3,4].includes(status.status))throw Error('upstream_failed');
    const result={status:status.status,progress:percent(status.progress)};
    if(status.status===3){
      const url=new URL(array(status.outputs)[0]);
      if(url.protocol!=='https:'||url.username||url.password)throw Error('upstream_failed');
      result.url=url.href;
    }
    return result;
  }
  if(action==='models')return {models:catalog(await call(profile,'config',signal,send))};
  if(action!=='create'||!validText(body?.prompt)||body.confirm!==true||
    typeof body.requestId!=='string'||!/^([a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12})$/i.test(body.requestId))
    throw Error('invalid_input');
  const options=catalog(await call(profile,'config',signal,send));
  const model=options.find(m=>m.type===body.type&&m.channel===body.channel&&m.model===body.model);
  const cost=quote(model,body.quality,body.duration);
  if(cost===null||cost!==body.cost||!model.ratios.includes(body.ratio))throw Error('price_changed');
  const payload={channel:model.channel,model:model.model,prompt:body.prompt.trim(),quality:body.quality,aspectRatio:body.ratio};
  if(body.references!==undefined){
    if(!Array.isArray(body.references)||body.references.length>model.limit||
       body.references.some(r=>!httpsURL(r?.url)||!Number.isFinite(r.expires)||r.expires<=Date.now()))
      throw Error('invalid_reference');
    if(body.references.length)payload.inputImages=body.references.map(r=>r.url);
  }
  if(model.type==='image')payload.n=1;
  else Object.assign(payload,{mode:'text2video',duration:body.duration});
  const job=await call(profile,'create/'+model.type,signal,send,payload,body.requestId);
  if(typeof job.taskId!=='string'||!job.taskId||job.taskId.length>300)throw Error('upstream_failed');
  return {taskId:job.taskId,cost:Number.isFinite(job.costCredits)?job.costCredits:cost};
}
