// Coverage of product edges in the local pixel grid. Keep the source RGB
// intact so that revealing pixels with the white brush always works.
const clamp=value=>Math.max(0,Math.min(1,value));
export const productEdges={smooth:95,trim:.45,clean:90};

function sample(data,w,h,x,y,stride=1,c=0){
  x=Math.max(0,Math.min(x,w-1));y=Math.max(0,Math.min(y,h-1));
  const ix=Math.floor(x),iy=Math.floor(y),a=x-ix,b=y-iy;
  const i=(iy*w+ix)*stride+c,j=ix<w-1?i+stride:i;
  const dy=iy<h-1?w*stride:0;
  return (1-b)*((1-a)*data[i]+a*data[j])+b*((1-a)*data[i+dy]+a*data[j+dy]);
}

// A symmetric five-tap kernel gives a stable local normal even on staircase
// diagonals. Clamp at the artboard boundary so touching it leaves no seam.
function contour(alpha,w,h){
  const horizontal=new Uint8ClampedArray(alpha.length),soft=new Uint8ClampedArray(alpha.length);
  for(let y=0;y<h;y++){
    const first=y*w,last=first+w-1;
    for(let i=first;i<=last;i++){
      horizontal[i]=(alpha[Math.max(first,i-2)]+4*alpha[Math.max(first,i-1)]+6*alpha[i]+
        4*alpha[Math.min(last,i+1)]+alpha[Math.min(last,i+2)])/16;
    }
  }
  for(let y=0;y<h;y++){
    const a=Math.max(0,y-2)*w,b=Math.max(0,y-1)*w,c=y*w,d=Math.min(h-1,y+1)*w,e=Math.min(h-1,y+2)*w;
    for(let x=0;x<w;x++)soft[c+x]=(horizontal[a+x]+4*horizontal[b+x]+6*horizontal[c+x]+4*horizontal[d+x]+horizontal[e+x])/16;
  }
  return soft;
}

// Compare a boundary sample to the two sides of the edge. Only trust a
// projection on the foreground/background color axis if the background
// is locally consistent. Specular highlights must not punch holes.
function colorFit(rgb,w,h,x,y,nx,ny,coverage,strength){
  const p=(y*w+x)*4;
  let dot=0,contrast=0,mag=0,noise=0,light=0;
  for(let c=0;c<3;c++){
    const fg=sample(rgb,w,h,x+2*nx,y+2*ny,4,c);
    const bg=sample(rgb,w,h,x-2*nx,y-2*ny,4,c);
    const outer=sample(rgb,w,h,x-3*nx,y-3*ny,4,c);
    const v=fg-bg,d=rgb[p+c]-bg;
    dot+=d*v;contrast+=v*v;mag+=d*d;noise+=(outer-bg)**2;
    light+=bg;
  }
  if(contrast<450)return coverage;
  const weight=clamp((contrast-450)/2200)*clamp(1-noise/1000)*clamp(1-(mag-dot*dot/contrast)/850);
  const estimate=clamp(dot/contrast);
  // A light backdrop already contributes to RGB in a partially covered pixel.
  // Reduce that contribution on the outer side, leaving solid highlights alone.
  const fringe=clamp((light/3-130)/95)*clamp((light/3-(rgb[p]+rgb[p+1]+rgb[p+2])/3+12)/24);
  const target=estimate*(1-strength*.86*fringe*(1-estimate));
  return coverage+strength*weight*Math.max(-.9,Math.min(.55,target-coverage));
}

export function adjustEdges(rgb,alpha,w,h,options=productEdges){
  const smooth=clamp(options.smooth/100),trim=Math.max(0,Math.min(2,options.trim));
  const clean=clamp(options.clean/100);
  const result=alpha.slice();
  if(!smooth&&!trim&&!clean)return result;
  const soft=contour(alpha,w,h);
  for(let i=0;i<alpha.length;i++){
    const center=soft[i],a=alpha[i]/255;
    if((center===0&&!a)||(center===255&&a===1))continue;
    const x=i%w,y=(i-x)/w;
    const dx=soft[x<w-1?i+1:i]-soft[x?i-1:i];
    const dy=soft[y<h-1?i+w:i]-soft[y?i-w:i];
    const grad=Math.sqrt(dx*dx+dy*dy);
    if(grad<10)continue;
    const nx=dx/grad,ny=dy/grad;
    const inside=sample(soft,w,h,x+2*nx,y+2*ny)/255;
    const outside=sample(soft,w,h,x-(2+trim)*nx,y-(2+trim)*ny)/255;
    // An isolated strand has no solid interior. Protect it, and leave broad
    // areas of partial transparency outside the edge adjustment.
    const solid=clamp((inside-.55)/.35)*clamp((.5-outside)/.38);
    if(!solid)continue;
    const local=sample(alpha,w,h,x-nx*trim,y-ny*trim)/255;
    const blurred=sample(soft,w,h,x-nx*trim,y-ny*trim);
    // A pixel covers a longer span across a diagonal than a horizontal.
    // At an exactly pixel-aligned step, the two kernel levels are 80/175.
    const width=94+18*Math.abs(2*nx*ny);
    const aa=clamp(.5+(blurred-127.5)/width);
    let coverage=local+(aa-local)*smooth;
    if(clean&&coverage>0&&center<250)coverage=colorFit(rgb,w,h,x,y,nx,ny,coverage,clean);
    if(trim)coverage=Math.min(coverage,Math.max(local,aa));
    result[i]=255*(a+solid*(coverage-a));
  }
  return result;
}

if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope&&
  self.location.pathname.endsWith('/mask-edges.mjs')){
  let source;
  self.onmessage=({data})=>{
    if(data.source)source=data.source;
    const {rgb,alpha,w,h}=source;
    const result=adjustEdges(rgb,alpha,w,h,data.options);
    self.postMessage({id:data.id,result},[result.buffer]);
  };
}
