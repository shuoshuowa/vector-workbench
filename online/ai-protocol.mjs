// No API URL, model or credential is bundled with the client.
export function connection(input,hosted=false,discovery=false){
  if(!input||typeof input.url!=='string')return null;
  const kind=input.kind??'chat';
  if(!['chat','generation-test','generation'].includes(kind))return null;
  let url;
  try{url=new URL(input.url.trim());}catch{return null;}
  const loopback=['localhost','127.0.0.1'].includes(url.hostname);
  if(url.protocol!=='https:'&&!(loopback&&!hosted&&url.protocol==='http:'))return null;
  if((hosted&&loopback)||url.username||url.password||url.search||url.hash)return null;
  const model=typeof input.model==='string'?input.model.trim():'',key=typeof input.key==='string'?input.key.trim():'';
  if((kind==='chat'&&!model&&(hosted||!discovery))||model.length>200||key.length>4096||/[^\x21-\x7E]/.test(key)||(hosted&&!key))return null;
  return {url:url.href,model,key,kind};
}

export const validText=text=>typeof text==='string'&&text.trim().length>0&&text.length<=4000;

export async function readJson(response,limit){
  if(!response.body||Number(response.headers.get('content-length'))>limit)throw Error('size');
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let bytes=0,body='';
  try{
    while(true){
      const chunk=await reader.read();
      if(chunk.done)break;
      bytes+=chunk.value.length;
      if(bytes>limit){await reader.cancel();throw Error('size');}
      body+=decoder.decode(chunk.value,{stream:true});
    }
    return JSON.parse(body+decoder.decode());
  }finally{reader.releaseLock();}
}

// The caller cannot override the route, model, messages, or request headers.
export async function complete(profile,text,signal,send=fetch){
  if(profile.kind!=='chat'||!validText(text))throw Error('invalid');
  const headers={'Content-Type':'application/json'};
  if(profile.key)headers.Authorization='Bearer '+profile.key;
  const response=await send(profile.url,{
    method:'POST',headers,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',
    cache:'no-store',signal,
    body:JSON.stringify({model:profile.model,messages:[{role:'user',content:text}],stream:false})
  });
  if(!response.ok)throw Error('upstream');
  const result=await readJson(response,256*1024);
  const content=result?.choices?.[0]?.message?.content;
  if(typeof content!=='string'||!content.trim()||(profile.key&&content.includes(profile.key)))throw Error('response');
  return content;
}

// The test adapter accepts a media type only. Never pass through arbitrary
// request bodies, model IDs, asset URLs or task IDs from an untrusted caller.
export async function probeMedia(profile,type,signal,send=fetch){
  if(profile.kind!=='generation-test'||!['image','video'].includes(type))throw Error('invalid');
  const root=profile.url.replace(/\/+$/,'');
  const headers={Accept:'application/json'};
  if(profile.key)headers.Authorization='Bearer '+profile.key;
  async function call(path,body){
    const response=await send(root+path,{
      method:body?'POST':'GET',headers:body?{...headers,'Content-Type':'application/json'}:headers,
      body:body?JSON.stringify(body):undefined,
      redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal
    });
    if(!response.ok)throw Error('upstream');
    const result=await readJson(response,256*1024);
    if(result?.code!==0||!result.data)throw Error('upstream');
    return result.data;
  }
  const options=type==='image'?{aspectRatio:'1:1',quality:'1K',n:1}:
    {aspectRatio:'16:9',quality:'720p',duration:5,mode:'text2video'};
  const job=await call('/generation/create/'+type,{
    channel:'test',model:'test-'+type,prompt:'API connectivity test',...options
  });
  if(typeof job.taskId!=='string'||!job.taskId.startsWith('test_'+type+'_')||job.costCredits!==0)
    throw Error('unexpected_job');
  const result=await call('/generation/status?taskId='+encodeURIComponent(job.taskId));
  if(result.status!==3||!Array.isArray(result.outputs)||!result.outputs.length)
    throw Error('unexpected_status');
  return (type==='image'?'图片':'视频')+'测试通过 · 已创建并查询到固定样例 · 0 积分';
}
