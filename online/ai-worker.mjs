import {complete,connection,probeMedia,readJson,validText} from './ai-protocol.mjs';
import {mediaRequest} from './ai-media.mjs';
import {httpsURL,maxImageBytes,maxReferences} from './ai-upload.mjs';

const encoder=new TextEncoder();
const responseHeaders={
  'Cache-Control':'no-store, private',
  'Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"
};
function reply(status,value){
  return Response.json(value,{status,headers:responseHeaders});
}

// The optional guest credential is a separate random bearer code. Only its
// digest and absolute validity window are bound to the Worker. No client
// timestamp or prior successful check authorizes a subsequent operation.
async function authorization(request,env){
  const secret=env.AI_ACCESS_CODE;
  const auth=request.headers.get('authorization')||'';
  if(typeof secret!=='string'||secret.length<24||auth.length>520||!auth.startsWith('Bearer '))return null;
  const bytes=value=>crypto.subtle.digest('SHA-256',encoder.encode(value));
  const [a,b]=await Promise.all([bytes(auth.slice(7)),bytes(secret)]);
  if(crypto.subtle.timingSafeEqual(a,b))return {owner:true};
  if(!env.AI_GUEST_ACCESS||auth.length<31)return null;
  let grant;
  try{grant=JSON.parse(env.AI_GUEST_ACCESS);}catch{return null;}
  const {digest,issuedAt,expiresAt,mode}=grant||{};
  if(typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest)||
    !Number.isSafeInteger(issuedAt)||!Number.isSafeInteger(expiresAt)||
    issuedAt>Date.now()||expiresAt<=issuedAt||expiresAt-issuedAt>48*3600000||
    !['test','generation'].includes(mode))return null;
  const actual=Array.from(new Uint8Array(a),v=>v.toString(16).padStart(2,'0')).join('');
  if(!matches(digest,actual))return null;
  return {digest,expiresAt,mode};
}

// Bind a task to this gateway so an access code cannot browse unrelated jobs.
async function taskProof(profile,taskId,namespace='vq-generated-task/v1/'){
  const key=await crypto.subtle.importKey('raw',encoder.encode(profile.key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const scope=profile.guest?'guest/'+profile.guest+'/':'';
  const sig=await crypto.subtle.sign('HMAC',key,encoder.encode(scope+namespace+taskId));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}
function matches(expected,provided){
  if(typeof provided!=='string')return false;
  const a=encoder.encode(expected),b=encoder.encode(provided);
  return a.length===b.length&&crypto.subtle.timingSafeEqual(a,b);
}
// Only a recent URL from a verified job result can be read here.
// Never forward authorization headers to the asset host.
async function preview(profile,body,signal,send){
  if(!httpsURL(body?.url)||!Number.isSafeInteger(body.expires)||body.expires<Date.now()||
    !matches(await taskProof(profile,body.expires+'|'+body.url,'vq-preview/v1/'),body.proof))
    return reply(403,{error:'invalid_preview'});
  const result=await send(body.url,{method:'GET',headers:{Accept:'image/png,image/jpeg,image/webp'},redirect:'manual',signal});
  const type=result.headers.get('content-type')?.split(';')[0];
  const length=Number(result.headers.get('content-length'));
  if(!result.ok||!['image/png','image/jpeg','image/webp'].includes(type)||!(length>0&&length<=32*1024*1024))
    return reply(502,{error:'preview_failed'});
  return new Response(result.body,{headers:{...responseHeaders,'Content-Type':type}});
}
async function generation(profile,action,body,signal,send){
  if(action==='create'&&body?.references!==undefined){
    if(!Array.isArray(body.references)||body.references.length>maxReferences)throw Error('invalid_reference');
    for(const ref of body.references){
      if(typeof ref?.proof!=='string'||typeof ref.url!=='string'||!Number.isFinite(ref.expires))throw Error('invalid_reference');
      const expected=await taskProof(profile,ref.expires+'|'+ref.url,'vq-reference/v1/');
      if(!matches(expected,ref.proof))throw Error('invalid_reference');
    }
  }
  if(action==='status'){
    if(typeof body?.taskId!=='string'||body.taskId.length>300||typeof body.proof!=='string')throw Error('invalid_input');
    if(!matches(await taskProof(profile,body.taskId),body.proof))throw Error('invalid_input');
  }
  const result=await mediaRequest(profile,action,body,signal,send);
  if(action==='reference')result.proof=await taskProof(profile,result.expires+'|'+result.url,'vq-reference/v1/');
  if(action==='create')result.proof=await taskProof(profile,result.taskId);
  if(action==='status'&&result.url){
    result.expires=Date.now()+10*60*1000;
    result.proof=await taskProof(profile,result.expires+'|'+result.url,'vq-preview/v1/');
  }
  return result;
}
export async function handle(request,env,send=fetch){
  const url=new URL(request.url);
  if(url.pathname==='/ai-client.mjs'){
    const asset=await env.ASSETS.fetch(request);
    const headers=new Headers(asset.headers);
    headers.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; connect-src https: http://localhost:* http://127.0.0.1:*");
    return new Response(asset.body,{status:asset.status,headers});
  }
  if(!url.pathname.startsWith('/api/ai/'))return env.ASSETS.fetch(request);
  const action=url.pathname.slice('/api/ai/'.length);
  if(!['access','chat','test','models','create','status','reference','preview'].includes(action)||url.search)return reply(404,{error:'not_found'});
  if(request.method!=='POST')return reply(405,{error:'post_required'});
  if(request.headers.get('origin')!==url.origin)return reply(403,{error:'origin'});
  const upload=action==='reference',mime=request.headers.get('content-type')||'';
  if(upload?mime!=='image/png':!/^application\/json(?:;|$)/i.test(mime))return reply(415,{error:'invalid_type'});
  const grant=await authorization(request,env);
  if(!grant)return reply(401,{error:'access_denied'});
  if(!grant.owner&&Date.now()>=grant.expiresAt)return reply(401,{error:'guest_expired'});
  let profile;
  try{profile=connection(JSON.parse(env.AI_UPSTREAM),true);}catch{}
  if(!profile||profile.key===env.AI_ACCESS_CODE||new URL(profile.url).origin===url.origin)
    return reply(503,{error:'not_configured'});
  if(!grant.owner){
    if(profile.kind!=='generation')return reply(403,{error:'mode_unavailable'});
    profile.guest=grant.digest;
    if(grant.mode==='test')profile.kind='generation-test';
    const forward=send;
    send=(...args)=>{
      if(Date.now()>=grant.expiresAt)throw Error('guest_expired');
      return forward(...args);
    };
  }
  if(action==='access')return reply(200,grant.owner?{ready:true,kind:profile.kind}:
    {ready:true,kind:profile.kind,expiresAt:grant.expiresAt});
  const media=action==='test';
  const required=media?'generation-test':action==='chat'?'chat':'generation';
  if(profile.kind!==required)return reply(403,{error:'mode_unavailable'});
  let body;
  if(upload){
    const length=Number(request.headers.get('content-length'));
    if(!Number.isSafeInteger(length)||length<8||length>maxImageBytes||request.headers.get('x-confirm-reference')!=='yes')
      return reply(400,{error:'invalid_input'});
    body={blob:await request.blob(),cost:Number(request.headers.get('x-reference-credits')),confirm:true};
  }else try{body=await readJson(request,action==='create'?192*1024:24*1024);}catch{return reply(400,{error:'invalid_input'});}
  if(required!=='generation'&&(!(media?['image','video'].includes(body?.type):validText(body?.text))||Object.keys(body).length!==1))
    return reply(400,{error:'invalid_input'});
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
  try{
    if(required==='generation'){
      if(action==='preview')return await preview(profile,body,controller.signal,send);
      const result=await generation(profile,action,body,controller.signal,send);
      const value=JSON.stringify(result);
      if(value.includes(profile.key)||value.includes(env.AI_ACCESS_CODE)||value.includes(request.headers.get('authorization').slice(7)))throw Error('echo');
      return reply(200,result);
    }
    const text=media?await probeMedia(profile,body.type,controller.signal,send):await complete(profile,body.text,controller.signal,send);
    if(text.includes(env.AI_ACCESS_CODE))throw Error('echo');
    return reply(200,{text});
  }catch(error){
    if(error.message==='guest_expired')return reply(401,{error:'guest_expired'});
    if(['invalid_input','price_changed','rate_limit','invalid_reference','upload_failed','upload_price_changed'].includes(error.message))
      return reply(error.message==='rate_limit'?429:400,{error:error.message});
    if(/^provider_(http_\d{3}|code_(-?\d+|unknown)|format)$|^upstream_network$/.test(error.message))
      return reply(502,{error:error.message});
    return reply(502,{error:'upstream_failed'});
  }finally{clearTimeout(timer);}
}

// Manual redirects work with older Workers compatibility dates too.
// Both adapters reject non-success responses without following Location.
function upstream(target,{headers,method,body,signal}){
  return fetch(target,{method,headers,body,signal,redirect:'manual',cf:{cacheTtl:0}});
}
export default {fetch:(request,env)=>handle(request,env,upstream)};
