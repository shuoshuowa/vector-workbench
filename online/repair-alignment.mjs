// Transforms are always expressed in original snapshot pixels, about the
// centre of the reference crop. The mask remains in the snapshot grid.
export const identity=()=>({x:0,y:0,scale:1});
export function mappedRect(rect,t){
  return {x:rect.x+t.x+rect.w*(1-t.scale)/2,y:rect.y+t.y+rect.h*(1-t.scale)/2,
    w:rect.w*t.scale,h:rect.h*t.scale};
}
export function covers(rect,bounds,t){
  const dest=mappedRect(rect,t);
  return dest.x<=bounds.x+.001&&dest.y<=bounds.y+.001&&
    dest.x+dest.w>=bounds.x+bounds.w-.001&&dest.y+dest.h>=bounds.y+bounds.h-.001;
}
export function drawPatch(g,image,rect,t){
  const dest=mappedRect(rect,t);
  g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
  g.drawImage(image,dest.x,dest.y,dest.w,dest.h);
}

// Extract oriented edges after modest smoothing. Normalization reduces the
// influence of changes in brightness, contrast and lighting made by a model.
function gradients(pixels,w,h){
  const n=w*h,luma=new Float32Array(n),tmp=new Float32Array(n);
  for(let i=0;i<n;i++)luma[i]=pixels[4*i]*.299+pixels[4*i+1]*.587+pixels[4*i+2]*.114;
  for(let y=0;y<h;y++)for(let x=1,i=y*w+1;x<w-1;x++,i++)
    tmp[i]=(luma[i-1]+2*luma[i]+luma[i+1])/4;
  for(let i=w;i<n-w;i++)luma[i]=(tmp[i-w]+2*tmp[i]+tmp[i+w])/4;
  const dx=new Float32Array(n),dy=new Float32Array(n),power=new Float32Array(n);
  for(let i=w*2;i<n-w*2;i++){
    const a=luma[i+1]-luma[i-1],b=luma[i+w]-luma[i-w],energy=a*a+b*b;
    const norm=1/Math.sqrt(energy+64);
    dx[i]=a*norm;dy[i]=b*norm;power[i]=energy;
  }
  return {dx,dy,power,luma};
}

function bilinear(field,i,w,a,b){
  return (field[i]*(1-a)+field[i+1]*a)*(1-b)+(field[i+w]*(1-a)+field[i+w+1]*a)*b;
}

export function registerPatch(source,output,mask,w,h,rect,bounds){
  const idle={...identity(),matched:false};
  if(Math.min(w,h)<24)return idle;
  const ref=gradients(source,w,h),dst=gradients(output,w,h);
  const margin=Math.max(3,Math.ceil(Math.max(w,h)*.008));
  // Sum table lets us exclude strokes, their edges and transparent padding
  // in constant time per sample. The content to be removed is never an anchor.
  const stride=w+1,blocked=new Uint32Array(stride*(h+1));
  for(let y=0;y<h;y++){
    let count=0;
    for(let x=0;x<w;x++){
      const p=(y*w+x)*4;
      if(mask[p+3]||source[p+3]<248)count++;
      blocked[(y+1)*stride+x+1]=blocked[y*stride+x+1]+count;
    }
  }
  const cx=(w-1)/2,cy=(h-1)/2,step=Math.max(4,Math.ceil(Math.max(w,h)/30));
  const points=[];
  let xx=0,yy=0,xy=0,weight=0;
  const mx=(bounds.x+bounds.w/2-rect.x)*w/rect.w-.5;
  const my=(bounds.y+bounds.h/2-rect.y)*h/rect.h-.5;
  for(let top=margin;top<h-margin;top+=step)for(let left=margin;left<w-margin;left+=step){
    let best=120,index=-1;
    for(let y=top;y<Math.min(h-margin,top+step);y++)for(let x=left;x<Math.min(w-margin,left+step);x++){
      const i=y*w+x;
      if(ref.power[i]<=best)continue;
      const a=(y-margin)*stride+x-margin,b=a+2*margin+1,c=a+(2*margin+1)*stride,d=c+2*margin+1;
      if(blocked[d]+blocked[a]!==blocked[b]+blocked[c])continue;
      best=ref.power[i];index=i;
    }
    if(index<0)continue;
    const x=index%w,y=(index-x)/w,gx=ref.dx[index],gy=ref.dy[index];
    const distance=((x-mx)/w)**2+((y-my)/h)**2;
    const k=Math.min(1,Math.sqrt(best)/32)/(1+5*distance);
    points.push({x:x-cx,y:y-cy,gx,gy,k,brightness:ref.luma[index]});
    xx+=k*gx*gx;yy+=k*gy*gy;xy+=k*gx*gy;weight+=k;
  }
  if(points.length<16||xx*yy-xy*xy<.012*(xx+yy)**2)return idle;
  const maxX=Math.min(w*.12,Math.max(4,Math.max(w,h)*.055));
  const maxY=Math.min(h*.12,Math.max(4,Math.max(w,h)*.055));
  // Compare the unchanged border in the original against a candidate
  // inverse mapping. Penalize large moves so repeated patterns prefer zero.
  function score(x,y,scale){
    let total=0,support=0,match=0;
    for(const p of points){
      const u=(p.x-x)/scale+cx,v=(p.y-y)/scale+cy;
      if(u<2||v<2||u>=w-3||v>=h-3)continue;
      const ix=Math.floor(u),iy=Math.floor(v),i=iy*w+ix;
      const a=bilinear(dst.dx,i,w,u-ix,v-iy),b=bilinear(dst.dy,i,w,u-ix,v-iy);
      const dot=a*p.gx+b*p.gy;
      const tone=bilinear(dst.luma,i,w,u-ix,v-iy)-p.brightness;
      // Parallel gradients can have nearly the same direction one pixel
      // either side of an edge. Include its intensity profile for fine alignment.
      total+=p.k*(.65*Math.max(-.45,dot)+.35/(1+tone*tone/225));support+=p.k;
      if(dot>.56)match+=p.k;
    }
    if(support<weight*.68)return -1;
    const similarity=total/support;
    return .8*similarity+.2*match/support-.0015*Math.hypot(x,y)-.35*Math.abs(scale-1);
  }
  const baseline=score(0,0,1);
  if(baseline>.987)return idle;
  let best={x:0,y:0,scale:1,score:baseline};
  function attempt(x,y,scale){
    if(Math.abs(x)>maxX||Math.abs(y)>maxY||Math.abs(scale-1)>.045)return;
    const value=score(x,y,scale);
    if(value>best.score)best={x,y,scale,score:value};
  }
  for(const s of [1,.98,1.02,.96,1.04])
    for(let y=-Math.floor(maxY);y<=maxY;y++)
      for(let x=-Math.floor(maxX);x<=maxX;x++)attempt(x,y,s);
  for(const k of [1,.5,.25,.125,.0625]){
    const prior=best;
    for(let z=-1;z<=1;z++)for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)
      attempt(prior.x+x*k,prior.y+y*k,prior.scale+z*.01*k);
  }
  if(best.score<.59||best.score-baseline<.02)return idle;
  const adjustment={x:best.x*rect.w/w,y:best.y*rect.h/h,scale:best.scale,matched:true};
  if(!covers(rect,bounds,adjustment))return idle;
  return adjustment;
}

export async function autoAlign(draft,generated){
  const {rect,photo,mask,bounds}=draft;
  const k=Math.min(1,420/Math.max(rect.w,rect.h));
  const w=Math.max(1,Math.round(k*rect.w)),h=Math.max(1,Math.round(k*rect.h));
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';
  function sample(image,local){
    g.clearRect(0,0,w,h);
    if(local)g.drawImage(image,-rect.x*w/rect.w,-rect.y*h/rect.h,mask.width*w/rect.w,mask.height*h/rect.h);
    else g.drawImage(image,0,0,w,h);
    return g.getImageData(0,0,w,h).data;
  }
  const source=sample(photo,true),output=sample(generated,false),ink=sample(mask,true);
  c.width=1;
  // Alignment is an enhancement. If the worker is unavailable, preserve
  // the original coordinates and allow a manual adjustment.
  return new Promise(resolve=>{
    let worker,timer;
    function finish(value){clearTimeout(timer);worker?.terminate();resolve(value);}
    try{
      worker=new Worker(new URL('./repair-alignment.mjs',import.meta.url),{type:'module'});
      worker.onmessage=event=>finish(event.data);
      worker.onerror=e=>{e.preventDefault();finish(identity());};
      timer=setTimeout(()=>finish(identity()),7000);
      worker.postMessage([source,output,ink,w,h,rect,bounds],[source.buffer,output.buffer,ink.buffer]);
    }catch{finish(identity());}
  });
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  self.onmessage=event=>self.postMessage(registerPatch(...event.data));
}
