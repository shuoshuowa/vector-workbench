import {complete,connection,probeMedia} from './ai-protocol.mjs';
import {mediaRequest} from './ai-media.mjs';
import {routerRequest} from './ai-router.mjs';

// This is the only browser worker allowed to contact the user's own service.
// A new instance is created for a single explicit request.
self.onmessage=async({data})=>{
  try{
    if(data.router||data.action==='router-exchange'){
      self.postMessage(await routerRequest(data));return;
    }
    if(data.action==='preview'){
      const url=new URL(data.url);
      if(url.protocol!=='https:')throw Error('invalid');
      const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000)});
      if(!response.ok||Number(response.headers.get('Content-Length'))>32*1024*1024)throw Error('invalid');
      const blob=await response.blob();
      if(!/^image\/(png|jpeg|webp)$/.test(blob.type)||blob.size>32*1024*1024)throw Error('invalid');
      self.postMessage({blob});return;
    }
    const profile=connection(data.profile);
    if(!profile||new URL(profile.url).origin===self.location.origin)throw Error('configuration');
    const signal=AbortSignal.timeout(45000);
    if(profile.kind==='generation'){
      self.postMessage(await mediaRequest(profile,data.action,data.body,signal));return;
    }
    const text=profile.kind==='generation-test'?await probeMedia(profile,data.type,signal):await complete(profile,data.text,signal);
    self.postMessage({text});
  }catch(error){
    self.postMessage({error:['price_changed','rate_limit','invalid_input','invalid_reference','upload_failed','upload_price_changed','router_expired','router_funds','router_empty','router_request'].includes(error.message)?error.message:'personal'});
  }finally{self.close();}
};
