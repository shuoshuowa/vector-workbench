import {complete,probeMedia} from './ai-protocol.mjs';
import {mediaRequest} from './ai-media.mjs';
import {inspectDirectory,personalProfile,studioCatalog} from './ai-discovery.mjs';
import {compatibilityRequest} from './ai-compatible.mjs';

// This is the only browser worker allowed to contact the user's own service.
// A new instance is created for a single explicit request.
self.onmessage=async({data})=>{
  try{
    if(data.action==='preview'){
      const url=new URL(data.url);
      if(url.protocol!=='https:')throw Error('invalid');
      const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)});
      if(!response.ok||Number(response.headers.get('Content-Length'))>32*1024*1024)throw Error('invalid');
      const blob=await response.blob();
      if(!/^image\/(png|jpeg|webp)$/.test(blob.type)||blob.size>32*1024*1024)throw Error('invalid');
      self.postMessage({blob});return;
    }
    const profile=personalProfile(data.profile,data.action==='inspect');
    if(!profile||new URL(profile.url).origin===self.location.origin)throw Error('configuration');
    if(data.action==='inspect'||(data.action==='models'&&profile.kind==='generation')){
      try{
        const {models,protocol,base}=await inspectDirectory(profile,AbortSignal.timeout(14000));
        if(data.action==='models'){
          self.postMessage({models:studioCatalog(models,data.profile.preferred),protocol,base});
        }else{
          const mediaCount=models.filter(m=>m.type==='image'||m.type==='video').length;
          self.postMessage({protocol,count:models.length,mediaCount,models:data.list?models:undefined});
        }
      }catch(e){
        const safe=/^(model_(denied|missing|format|http_\d{3})|rate_limit)$/.test(e.message);
        self.postMessage({error:safe?e.message:e.name==='TimeoutError'?'model_timeout':'model_network'});
      }
      return;
    }
    const signal=AbortSignal.timeout(45000);
    if(profile.kind==='generation'){
      if(data.compatible){
        self.postMessage(await compatibilityRequest(profile,data.action,data.body,AbortSignal.timeout(300000)));return;
      }
      self.postMessage(await mediaRequest(profile,data.action,data.body,signal));return;
    }
    const text=profile.kind==='generation-test'?await probeMedia(profile,data.type,signal):await complete(profile,data.text,signal);
    self.postMessage({text});
  }catch(error){
    self.postMessage({error:['price_changed','rate_limit','invalid_input','invalid_reference','upload_failed','upload_price_changed','invalid_result','gateway_error'].includes(error.message)||/^gateway_http_\d{3}$/.test(error.message)?error.message:'personal'});
  }finally{self.close();}
};
