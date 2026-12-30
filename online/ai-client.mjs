import {complete,connection,probeMedia} from './ai-protocol.mjs';
import {mediaRequest} from './ai-media.mjs';
import {discover} from './ai-discovery.mjs';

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
    const profile=connection(data.profile,false,data.action==='inspect');
    if(!profile||new URL(profile.url).origin===self.location.origin)throw Error('configuration');
    if(data.action==='inspect'){
      try{
        const models=await discover(profile,AbortSignal.timeout(14000));
        self.postMessage(data.list?{models,count:models.length}:{count:models.length});
      }catch(e){
        const safe=/^(model_(denied|missing|format|http_\d{3})|rate_limit)$/.test(e.message);
        self.postMessage({error:safe?e.message:e.name==='TimeoutError'?'model_timeout':'model_network'});
      }
      return;
    }
    const signal=AbortSignal.timeout(45000);
    if(profile.kind==='generation'){
      self.postMessage(await mediaRequest(profile,data.action,data.body,signal));return;
    }
    const text=profile.kind==='generation-test'?await probeMedia(profile,data.type,signal):await complete(profile,data.text,signal);
    self.postMessage({text});
  }catch(error){
    self.postMessage({error:['price_changed','rate_limit','invalid_input','invalid_reference','upload_failed','upload_price_changed'].includes(error.message)?error.message:'personal'});
  }finally{self.close();}
};
