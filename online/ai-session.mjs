import {personalProfile} from './ai-discovery.mjs';

const name='vq-ai-personal-v1';
const text=value=>typeof value==='string'?value:'';

// Keep only the fields in the personal connection form. In particular, an
// access code, task, prompt, complete model directory or image never belongs here.
function fields(value){
  if(!value||!['chat','generation','generation-test'].includes(value.kind))return null;
  const result={kind:value.kind,url:text(value.url),key:text(value.key),
    model:value.kind==='chat'?text(value.model):''};
  const selected=value.preferred;
  if(value.kind==='generation'&&['image','video'].includes(selected?.type)&&text(selected.channel)&&text(selected.model)){
    result.preferred={type:selected.type,channel:selected.channel,model:selected.model};
  }
  return result;
}
export function restorePersonal(value){
  const form=fields(value);
  if(!form)return {form:null,active:null};
  // Previous versions stored only explicitly applied settings.
  const active=value.draft===true?null:personalProfile(form);
  if(active&&form.preferred)active.preferred=form.preferred;
  return {form,active};
}

export function tabPreferences(storage=()=>sessionStorage){
  let last=null;
  try{last=JSON.parse(storage().getItem(name));}catch{}
  function write(value){
    const target=storage();
    if(value===null)target.removeItem(name);
    else target.setItem(name,JSON.stringify(value));
    last=value;
  }
  return {
    get current(){return restorePersonal(last);},
    get enabled(){return !!last;},
    get draft(){return !!last?.draft;},
    remember(value,applied=false){
      const form=fields(value);
      if(!form)throw Error('个人接口类型无效');
      // A single write preserves the previous value if quota is exhausted.
      write({...form,draft:!applied});
    },
    clear(){write(null);}
  };
}
