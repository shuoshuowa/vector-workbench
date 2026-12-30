// The verifier stays in this window's memory. The redirect page relays only
// a single-use authorization code to the pending, state-specific channel.
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
export async function authorize(signal,exchange){
  const popup=window.open('about:blank','_blank','popup,width=560,height=760');
  if(!popup)throw Error('popup');
  popup.opener=null;
  const state=random(),verifier=random();
  const channel=new BroadcastChannel('vq-auth-'+state);
  let timer;
  try{
    const challenge=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
    const url=new URL('https://openrouter.ai/auth');
    url.search=new URLSearchParams({
      callback_url:new URL('/auth/complete/',location.origin).href,
      code_challenge:challenge,code_challenge_method:'S256',state,
      expiration:'1-hour',key_label:'Vector Workbench AI'
    });
    signal.throwIfAborted();
    const code=await new Promise((resolve,reject)=>{
      channel.onmessage=({data})=>{
        if(data?.state!==state||typeof data.code!=='string'||!data.code||data.code.length>4096)return;
        resolve(data.code);
      };
      timer=setTimeout(()=>reject(Error('expired')),600000);
      signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true});
      popup.location.replace(url.href);
    });
    channel.close();signal.throwIfAborted();
    return await exchange({action:'router-exchange',code,verifier},signal);
  }finally{
    clearTimeout(timer);channel.close();
    try{popup.close();}catch{}
  }
}
