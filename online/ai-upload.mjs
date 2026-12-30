import {readJson} from './ai-protocol.mjs';

const MiB=1024*1024;
export const maxImageBytes=20*MiB;
export const uploadCost=size=>Math.ceil(size/(3*MiB));
export const maxReferences=32;

export function httpsURL(value){
  try{
    const u=new URL(value);
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash;
  }catch{return false;}
}

// Both connection modes use the same flow. Provider authentication is sent
// only to the configured API, never to the pre-signed storage endpoint.
export async function uploadReference(profile,{blob,cost,confirm},signal,send=fetch){
  if(profile.kind!=='generation'||confirm!==true||!(blob instanceof Blob)||
     blob.size<8||blob.size>maxImageBytes||blob.type!=='image/png'||cost!==uploadCost(blob.size))
    throw Error('invalid_input');
  const magic=new Uint8Array(await blob.slice(0,8).arrayBuffer());
  if(magic.join(',')!=='137,80,78,71,13,10,26,10')throw Error('invalid_input');
  const root=profile.url.replace(/\/+$/,'');
  async function post(action,body){
    const headers={'Content-Type':'application/json'};
    if(profile.key)headers.Authorization='Bearer '+profile.key;
    const response=await send(root+'/uploads/'+action,{
      method:'POST',headers,body:JSON.stringify(body),signal,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer'
    });
    if(!response.ok)throw Error('upload_failed');
    const result=await readJson(response,64*1024);
    if(result?.code!==0||!result.data)throw Error('upload_failed');
    return result.data;
  }
  const slot=await post('presign',{filename:'reference.png',contentType:blob.type,size:blob.size});
  if(slot.expectedCostCredits!==cost)throw Error('upload_price_changed');
  if(slot.method!=='PUT'||!httpsURL(slot.uploadUrl)||!slot.fileKey||typeof slot.headers!=='object')throw Error('upload_failed');
  const headers=new Headers(slot.headers);
  if(headers.has('authorization')||headers.has('cookie')||
     (headers.has('content-length')&&Number(headers.get('content-length'))!==blob.size)||
     (headers.has('content-type')&&headers.get('content-type')!==blob.type))throw Error('upload_failed');
  // The browser sets Content-Length from the original Blob automatically.
  headers.delete('Content-Length');
  headers.set('Content-Type',blob.type);
  const put=await send(slot.uploadUrl,{method:'PUT',headers,body:blob,signal,
    redirect:'error',credentials:'omit',referrerPolicy:'no-referrer'});
  if(!put.ok)throw Error('upload_failed');
  const item=await post('complete',{fileKey:slot.fileKey});
  if(!httpsURL(item.url)||item.fileKey!==slot.fileKey||item.size!==blob.size||
     item.contentType!==blob.type||item.costCredits!==cost)throw Error('upload_failed');
  return {url:item.url,cost:item.costCredits,expires:Date.now()+3600000};
}
