import {complete,connection,probeMedia,readJson,validText} from './ai-protocol.mjs';
import {mediaRequest} from './ai-media.mjs';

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

async function authorized(request,secret){
  const auth=request.headers.get('authorization')||'';
  if(typeof secret!=='string'||secret.length<24||auth.length>520||!auth.startsWith('Bearer '))return false;
  const bytes=value=>crypto.subtle.digest('SHA-256',encoder.encode(value));
  const [a,b]=await Promise.all([bytes(auth.slice(7)),bytes(secret)]);
  return crypto.subtle.timingSafeEqual(a,b);
}

// Bind a task to this gateway so an access code cannot browse unrelated jobs.
async function taskProof(profile,taskId){
  const key=await crypto.subtle.importKey('raw',encoder.encode(profile.key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig=await crypto.subtle.sign('HMAC',key,encoder.encode('vq-generated-task/v1/'+taskId));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}
async function generation(profile,action,body,signal,send){
  if(action==='status'){
    if(typeof body?.taskId!=='string'||body.taskId.length>300||typeof body.proof!=='string')throw Error('invalid_input');
    const expected=encoder.encode(await taskProof(profile,body.taskId));
    const actual=encoder.encode(body.proof);
    if(expected.byteLength!==actual.byteLength||!crypto.subtle.timingSafeEqual(expected,actual))throw Error('invalid_input');
  }
  const result=await mediaRequest(profile,action,body,signal,send);
  if(action==='create')result.proof=await taskProof(profile,result.taskId);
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
  if(!['access','chat','test','models','create','status'].includes(action)||url.search)return reply(404,{error:'not_found'});
  if(request.method!=='POST')return reply(405,{error:'post_required'});
  if(request.headers.get('origin')!==url.origin)return reply(403,{error:'origin'});
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return reply(415,{error:'json_required'});
  if(!await authorized(request,env.AI_ACCESS_CODE))return reply(401,{error:'access_denied'});
  let profile;
  try{profile=connection(JSON.parse(env.AI_UPSTREAM),true);}catch{}
  if(!profile||profile.key===env.AI_ACCESS_CODE||new URL(profile.url).origin===url.origin)
    return reply(503,{error:'not_configured'});
  if(url.pathname==='/api/ai/access')return reply(200,{ready:true,kind:profile.kind});
  const media=action==='test';
  const required=media?'generation-test':action==='chat'?'chat':'generation';
  if(profile.kind!==required)return reply(403,{error:'mode_unavailable'});
  let body;
  try{body=await readJson(request,24*1024);}catch{return reply(400,{error:'invalid_input'});}
  if(required!=='generation'&&(!(media?['image','video'].includes(body?.type):validText(body?.text))||Object.keys(body).length!==1))
    return reply(400,{error:'invalid_input'});
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
  try{
    if(required==='generation'){
      const result=await generation(profile,action,body,controller.signal,send);
      const value=JSON.stringify(result);
      if(value.includes(profile.key)||value.includes(env.AI_ACCESS_CODE))throw Error('echo');
      return reply(200,result);
    }
    const text=media?await probeMedia(profile,body.type,controller.signal,send):await complete(profile,body.text,controller.signal,send);
    if(text.includes(env.AI_ACCESS_CODE))throw Error('echo');
    return reply(200,{text});
  }catch(error){
    if(['invalid_input','price_changed','rate_limit'].includes(error.message))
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
