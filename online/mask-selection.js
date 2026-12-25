// One bit per mask pixel. Committed selections are immutable so multiple brush
// strokes can refer to the same region without copying full-resolution canvases.
const MaskSelection=(()=>{
  const empty=n=>new Uint8Array(Math.ceil(n/8));
  const has=(bits,i)=>(bits[i>>3]&(1<<(i&7)))!==0;
  function add(bits,i){bits[i>>3]|=1<<(i&7);}

  function wand(pixels,w,h,x,y,tolerance,connected){
    const result=empty(w*h);
    if(x<0||y<0||x>=w||y>=h)return result;
    const seed=y*w+x,offset=seed*4;
    const r=pixels[offset],g=pixels[offset+1],b=pixels[offset+2],a=pixels[offset+3];
    function matches(i){
      const p=i*4;
      if(!a||!pixels[p+3])return a===pixels[p+3];
      return Math.abs(pixels[p]-r)<=tolerance&&Math.abs(pixels[p+1]-g)<=tolerance&&
        Math.abs(pixels[p+2]-b)<=tolerance&&Math.abs(pixels[p+3]-a)<=tolerance;
    }
    if(!connected){
      for(let i=0;i<w*h;i++)if(matches(i))add(result,i);
      return result;
    }
    // Flood horizontal spans, seeding the two adjacent rows once per run.
    const pending=[seed];
    while(pending.length){
      const i=pending.pop();
      if(has(result,i))continue;
      const left=i-i%w,right=left+w;
      let start=i;
      while(start>left&&!has(result,start-1)&&matches(start-1))start--;
      let above=false,below=false;
      for(let j=start;j<right&&!has(result,j)&&matches(j);j++){
        add(result,j);
        const up=j>=w&&!has(result,j-w)&&matches(j-w);
        const down=j+w<w*h&&!has(result,j+w)&&matches(j+w);
        if(up&&!above)pending.push(j-w);
        if(down&&!below)pending.push(j+w);
        above=up;below=down;
      }
    }
    return result;
  }
  function marquee(w,h,from,to,ellipse){
    const bits=empty(w*h);
    const left=Math.min(from.x,to.x),right=Math.max(from.x,to.x);
    const top=Math.min(from.y,to.y),bottom=Math.max(from.y,to.y);
    const rx=(right-left)/2,ry=(bottom-top)/2;
    if(!rx||!ry)return bits;
    for(let y=Math.max(0,Math.ceil(top-.5));y<Math.min(h,bottom-.5);y++){
      const dy=(y+.5-top-ry)/ry;
      const span=ellipse?rx*Math.sqrt(Math.max(0,1-dy*dy)):rx;
      const first=Math.max(0,Math.ceil(left+rx-span-.5));
      const end=Math.min(w,Math.ceil(left+rx+span-.5));
      for(let x=first;x<end;x++)add(bits,y*w+x);
    }
    return bits;
  }
  function combine(previous,next,operation){
    if(operation==='subtract'&&!previous)return null;
    if(previous&&operation!=='replace'){
      for(let i=0;i<next.length;i++){
        next[i]=operation==='add'?previous[i]|next[i]:previous[i]&~next[i];
      }
    }
    return next.some(Boolean)?next:null;
  }
  function inverse(bits,count){
    const reversed=bits.map(byte=>~byte);
    if(count%8)reversed[reversed.length-1]&=(1<<(count%8))-1;
    return reversed.some(Boolean)?reversed:null;
  }
  return {has,wand,marquee,combine,inverse};
})();

// The worker keeps the original RGBA pixels while the mask editor is open.
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  let pixels;
  self.onmessage=({data})=>{
    if(data.pixels)pixels=data.pixels;
    const bits=MaskSelection.wand(pixels,data.w,data.h,data.x,data.y,data.tolerance,data.connected);
    self.postMessage({id:data.id,bits},[bits.buffer]);
  };
}
