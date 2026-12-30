// The clock measures elapsed time. Only a reported value advances the bar.
export function percent(value){
  if(typeof value==='string'&&/^\d+(\.\d+)?%?$/.test(value.trim()))value=Number(value.trim().replace('%',''));
  if(!Number.isFinite(value)||value<0||value>100)return null;
  return Math.floor(value);
}
export function elapsed(milliseconds){
  const seconds=Math.max(0,Math.floor(milliseconds/1000));
  return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
}

export function createProgress(root,opener){
  const box=document.createElement('section');
  box.id='genProgress';box.hidden=true;
  box.innerHTML=`
    <div class="gen-stage">
      <i class="gen-icon" aria-hidden="true"></i>
      <strong id="genPhase" role="status"></strong>
      <span id="genPercent"></span>
      <time id="genElapsed" aria-label="已用时间"></time>
      <button id="genReveal" type="button" hidden>查看结果</button>
    </div>
    <div class="gen-track" role="progressbar" aria-label="生成进度" aria-valuemin="0" aria-valuemax="100"><i></i></div>
    <div class="gen-detail"></div>`;
  root.querySelector('#genDrag').after(box);
  const peek=document.createElement('button');
  peek.type='button';peek.id='genPeek';peek.hidden=true;
  peek.innerHTML='<i class="gen-icon" aria-hidden="true"></i><strong></strong><span></span>';
  document.body.append(peek);
  const title=box.querySelector('strong'),clock=box.querySelector('time'),track=box.querySelector('.gen-track');
  const pct=box.querySelector('#genPercent'),detail=box.querySelector('.gen-detail'),reveal=box.querySelector('button');
  const short=peek.querySelector('strong'),miniClock=peek.querySelector('span');
  let started=0,interval=null,active=false,summary='',finishedAt=null;
  function tick(){
    const time=elapsed((finishedAt??Date.now())-started);
    clock.textContent=time;
    miniClock.textContent=[pct.textContent,time].filter(Boolean).join(' · ');
  }
  function focusResult(){
    const el=root.querySelector(reveal.hidden?'#genStatus':'#genResult');
    if(el&&!el.hidden)el.scrollIntoView({block:'nearest',behavior:'smooth'});
  }
  reveal.onclick=focusResult;
  peek.onclick=()=>{opener.click();if(!active)focusResult();};
  function visibility(){
    if(!root.hidden)peek.hidden=true;
    else if(active)peek.hidden=false;
  }
  function clear(){
    clearInterval(interval);interval=null;active=false;box.hidden=peek.hidden=true;
    opener.classList.remove('ai-pending');finishedAt=null;started=0;summary='';
  }
  function stage(state,label,description='',value=null){
    const n=percent(value);
    active=state==='busy'||state==='paused';
    box.hidden=false;box.dataset.state=peek.dataset.state=state;
    title.textContent=short.textContent=label;
    detail.textContent=description||summary;
    opener.classList.toggle('ai-pending',active);
    reveal.hidden=state!=='done'&&state!=='link';
    track.hidden=state!=='busy';
    pct.textContent=n==null?'':n+'%';
    if(n==null){
      track.removeAttribute('aria-valuenow');track.firstElementChild.style.width='';
    }else{
      track.setAttribute('aria-valuenow',String(n));track.firstElementChild.style.width=n+'%';
    }
    if(!active){
      finishedAt=Date.now();clearInterval(interval);interval=null;
    }
    tick();peek.hidden=!root.hidden;
  }
  function start(text){
    clear();started=Date.now();summary=text;
    stage('busy','正在准备请求');interval=setInterval(tick,1000);
  }
  function leave(){
    if(!active)clear();
  }
  return {start,stage,clear,visibility,leave};
}
