// Work in mask pixels, never on the document or the original layer.
const distance=(rgb,p,r,g,b)=>Math.max(Math.abs(rgb[p]-r),Math.abs(rgb[p+1]-g),Math.abs(rgb[p+2]-b));
const clamp=v=>Math.max(0,Math.min(1,v));

// A studio backdrop has the same color along all four borders, and many
// pixels of the inferred background match it. Avoid keying low-contrast
// photos, where a white product may be as light as the backdrop.
function backdrop(rgb,alpha,w,h){
  if(w<16||h<16)return null;
  const border=[];
  for(let i=0;i<80;i++){
    const x=Math.floor(i*w/80),y=Math.floor(i*h/80);
    border.push(x,(h-1)*w+x,y*w,y*w+w-1);
  }
  const [r,g,b]=[0,1,2].map(c=>border.map(i=>rgb[i*4+c]).sort((a,b)=>a-b)[border.length/2]);
  if(border.filter(i=>distance(rgb,i*4,r,g,b)<=4).length<border.length*.96)return null;
  let bg=0,fg=0,match=0,contrast=0,soft=0;
  const stride=Math.max(1,Math.floor(alpha.length/40000));
  for(let i=0;i<alpha.length;i+=stride){
    const delta=distance(rgb,i*4,r,g,b);
    if(alpha[i]<32){bg++;if(delta<=5)match++;else if(delta<42)soft++;}
    if(alpha[i]>220){fg++;if(delta>48)contrast++;}
  }
  if(!bg||!fg||match<bg*.52||soft>bg*.12||contrast<fg*.72)return null;
  return {r,g,b};
}

function studio(rgb,alpha,w,h,{r,g,b}){
  const delta=new Uint8Array(alpha.length);
  for(let i=0;i<delta.length;i++)delta[i]=distance(rgb,i*4,r,g,b);
  // Recover high-contrast wires attached to the subject, even when their
  // width is below a model pixel. Do not recover detached background noise.
  const seen=new Uint8Array(alpha.length),queue=new Uint32Array(alpha.length);
  let head=0,tail=0;
  function add(i){
    if(!seen[i]&&delta[i]>=42){seen[i]=1;queue[tail++]=i;}
  }
  for(let i=0;i<alpha.length;i++)if(alpha[i]>150)add(i);
  while(head<tail){
    const i=queue[head++],x=i%w;
    if(x)add(i-1);
    if(x<w-1)add(i+1);
    if(i>=w)add(i-w);
    if(i<alpha.length-w)add(i+w);
  }
  // On a white backdrop, a white label on a dark product can look like a
  // hole. Keep sizeable enclosed regions the model marks as foreground.
  function pale(i){
    if(!seen[i]&&delta[i]<30){seen[i]=2;queue[tail++]=i;}
  }
  for(let start=0;start<alpha.length;start++){
    if(seen[start]||delta[start]>=30)continue;
    tail=0;pale(start);
    let inner=true,strong=0;
    for(let j=0;j<tail;j++){
      const i=queue[j],x=i%w;
      if(x===0||x===w-1||i<w||i>=alpha.length-w)inner=false;
      if(alpha[i]>220)strong++;
      if(x)pale(i-1);
      if(x<w-1)pale(i+1);
      if(i>=w)pale(i-w);
      if(i<alpha.length-w)pale(i+w);
    }
    if(inner&&tail>alpha.length*.002&&strong>tail*.8){
      for(let j=0;j<tail;j++)seen[queue[j]]=3;
    }
  }
  for(let i=0;i<alpha.length;i++){
    if(seen[i]===3)continue;
    const d=delta[i];
    if(d<=5){alpha[i]=0;continue;}
    if(d>48&&seen[i]===1){alpha[i]=255;continue;}
    let nearby=0;
    const x=i%w;
    for(let j=i-w;j<=i+w;j+=w){
      if(j<0||j>=alpha.length)continue;
      if(seen[j]===1)nearby=Math.max(nearby,delta[j]);
      if(x&&seen[j-1]===1)nearby=Math.max(nearby,delta[j-1]);
      if(x<w-1&&seen[j+1]===1)nearby=Math.max(nearby,delta[j+1]);
    }
    if(nearby)alpha[i]=255*clamp((d-5)/(nearby-5));
    else alpha[i]*=clamp((d-5)/24);
  }
}

// Flood only narrow openings connected to a confident, smooth background.
// Require contrasting foreground on opposite sides before cutting into an
// opaque area. This protects pale surfaces that happen to match the backdrop.
function clearChannels(rgb,alpha,w,h){
  const reach=Math.max(6,Math.round(Math.max(w,h)*.032)),limit=reach*4;
  const seen=new Uint8Array(alpha.length),queue=new Uint32Array(Math.min(alpha.length,(limit*2+1)**2));
  let startX,startY,tail,r,g,b;
  function wall(i,step,n){
    for(let k=1;k<=n;k++){
      const j=i+k*step;
      if(alpha[j]>190&&distance(rgb,j*4,r,g,b)>42)return true;
    }
    return false;
  }
  function visit(i){
    if(seen[i]||alpha[i]<8||distance(rgb,i*4,r,g,b)>10)return;
    const x=i%w,y=(i-x)/w;
    if(Math.abs(x-startX)>limit||Math.abs(y-startY)>limit)return;
    if(alpha[i]>100&&
      !(wall(i,-w,Math.min(y,reach))&&wall(i,w,Math.min(h-y-1,reach)))&&
      !(wall(i,-1,Math.min(x,reach))&&wall(i,1,Math.min(w-x-1,reach))))return;
    seen[i]=1;queue[tail++]=i;
  }
  for(let i=w+1;i<alpha.length-w-1;i++){
    if(alpha[i]>=8||i%w===0||i%w===w-1)continue;
    if(alpha[i+1]<8&&alpha[i-1]<8&&alpha[i+w]<8&&alpha[i-w]<8)continue;
    const p=i*4;
    r=rgb[p];g=rgb[p+1];b=rgb[p+2];
    if(distance(rgb,p-4,r,g,b)>7||distance(rgb,p+4,r,g,b)>7||
      distance(rgb,p-w*4,r,g,b)>7||distance(rgb,p+w*4,r,g,b)>7)continue;
    startX=i%w;startY=(i-startX)/w;
    queue[0]=i;tail=1;
    for(let head=0;head<tail;head++){
      const j=queue[head],x=j%w;
      if(x)visit(j-1);
      if(x<w-1)visit(j+1);
      if(j>=w)visit(j-w);
      if(j<alpha.length-w)visit(j+w);
    }
  }
  for(let i=0;i<alpha.length;i++)if(seen[i])alpha[i]=0;
}

// Resolve mixed pixels against nearby foreground/background colors. Restrict
// corrections to the uncertain band and avoid sharpening low-contrast edges.
function edgeMatte(rgb,alpha,w,h){
  const result=new Uint8ClampedArray(alpha.length);
  const radius=Math.max(2,Math.ceil(Math.max(w,h)/512));
  const offsets=[];
  for(const step of [1,radius,radius*2]){
    for(let dy=-step;dy<=step;dy+=step)for(let dx=-step;dx<=step;dx+=step)
      if(dx||dy)offsets.push([dx,dy,dy*w+dx]);
  }
  for(let i=0;i<alpha.length;i++){
    const a=alpha[i];
    if(a<=7)continue;
    if(a>=248){result[i]=255;continue;}
    const x=i%w,y=(i-x)/w;
    let fg=-1,bg=-1;
    for(const [dx,dy,shift] of offsets){
      if(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h)continue;
      const j=i+shift;
      if(alpha[j]<20&&bg<0)bg=j*4;
      if(alpha[j]>235&&fg<0)fg=j*4;
      if(fg>=0&&bg>=0)break;
    }
    let coverage=clamp((a-10)/235);
    if(bg>=0&&fg>=0){
      let dot=0,norm=0,mag=0;
      for(let c=0;c<3;c++){
        const v=rgb[fg+c]-rgb[bg+c],d=rgb[i*4+c]-rgb[bg+c];
        dot+=v*d;norm+=v*v;mag+=d*d;
      }
      if(norm>400){
        const trust=clamp((norm-400)/2400)*clamp(1-(mag-dot*dot/norm)/1250);
        const fit=clamp(dot/norm);
        // Limit the pull of a misleading reflection on polished metal.
        coverage+=trust*.9*Math.max(-.55,Math.min(.55,fit-coverage));
      }
    }
    result[i]=255*clamp((coverage-.04)/.92);
  }
  return result;
}

export function refineDetail(rgb,alpha,w,h){
  const color=backdrop(rgb,alpha,w,h);
  if(color)studio(rgb,alpha,w,h,color);
  else clearChannels(rgb,alpha,w,h);
  return edgeMatte(rgb,alpha,w,h);
}
