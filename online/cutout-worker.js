// One inference per worker. Terminating the worker cancels model loading and
// releases the model and its WASM heap after a cutout.
import * as ort from './lib/ort.wasm.min.mjs';

const side=320;
const mean=[.485,.456,.406],deviation=[.229,.224,.225];

function raster(w,h){
  return new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true});
}
function input(bitmap){
  const ctx=raster(side,side);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,side,side);
  ctx.drawImage(bitmap,0,0,side,side);
  const pixels=ctx.getImageData(0,0,side,side).data;
  const area=side*side,values=new Float32Array(3*area);
  let max=1;
  for(let i=0;i<pixels.length;i+=4)max=Math.max(max,pixels[i],pixels[i+1],pixels[i+2]);
  for(let c=0;c<3;c++){
    for(let i=0;i<area;i++)values[c*area+i]=(pixels[4*i+c]/max-mean[c])/deviation[c];
  }
  return new ort.Tensor('float32',values,[1,3,side,side]);
}

// Separable box mean for the local linear edge-guided filter.
function smooth(data,w,h,r,tmp){
  for(let y=0;y<h;y++){
    const row=y*w;
    let sum=0;
    for(let x=-r;x<w;x++){
      if(x+r<w)sum+=data[row+x+r];
      if(x>r)sum-=data[row+x-r-1];
      if(x>=0)tmp[row+x]=sum/(Math.min(w-1,x+r)-Math.max(0,x-r)+1);
    }
  }
  for(let x=0;x<w;x++){
    let sum=0;
    for(let y=-r;y<h;y++){
      if(y+r<h)sum+=tmp[(y+r)*w+x];
      if(y>r)sum-=tmp[(y-r-1)*w+x];
      if(y>=0)data[y*w+x]=sum/(Math.min(h-1,y+r)-Math.max(0,y-r)+1);
    }
  }
}
function refine(bitmap,probability){
  const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  const w=Math.max(1,Math.round(bitmap.width*scale)),h=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=raster(w,h);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(bitmap,0,0,w,h);
  const image=ctx.getImageData(0,0,w,h).data;
  ctx.drawImage(probability,0,0,w,h);
  const result=ctx.getImageData(0,0,w,h),pixels=result.data;
  const n=w*h,r=Math.max(2,Math.round(Math.max(w,h)/200));
  const gray=new Float32Array(n),mask=new Float32Array(n),a=new Float32Array(n),b=new Float32Array(n),tmp=new Float32Array(n);
  const intensity=i=>(image[i*4]*.299+image[i*4+1]*.587+image[i*4+2]*.114)/255;
  for(let i=0;i<n;i++){
    gray[i]=intensity(i);mask[i]=pixels[4*i]/255;
    a[i]=gray[i]*mask[i];b[i]=gray[i]*gray[i];
  }
  for(const channel of [gray,mask,a,b])smooth(channel,w,h,r,tmp);
  for(let i=0;i<n;i++){
    a[i]=(a[i]-gray[i]*mask[i])/(b[i]-gray[i]*gray[i]+.001);
    b[i]=mask[i]-a[i]*gray[i];
  }
  smooth(a,w,h,r,tmp);smooth(b,w,h,r,tmp);
  for(let i=0;i<n;i++){
    const coverage=a[i]*intensity(i)+b[i];
    const value=255*(coverage-.08)/.84;
    pixels[4*i]=pixels[4*i+1]=pixels[4*i+2]=value;
  }
  ctx.putImageData(result,0,0);
  return ctx.canvas.transferToImageBitmap();
}
async function cutout(bitmap){
  ort.env.wasm.numThreads=1;
  ort.env.wasm.proxy=false;
  ort.env.wasm.wasmPaths=new URL('./lib/',self.location.href).href;
  const response=await fetch('/lib/u2netp.onnx');
  if(!response.ok)throw Error('模型文件加载失败，请再试一次。');
  const session=await ort.InferenceSession.create(await response.arrayBuffer(),{executionProviders:['wasm']});
  self.postMessage({stage:'正在识别主体…'});
  const output=session.outputNames[0];
  const prediction=await session.run({[session.inputNames[0]]:input(bitmap)},[output]);
  const values=prediction[output].data;
  let lo=Infinity,hi=-Infinity;
  for(const v of values){lo=Math.min(lo,v);hi=Math.max(hi,v);}
  if(!(hi-lo>.001))throw Error('没有识别出明显主体，可以添加空白蒙版后用画笔修边。');
  const ctx=raster(side,side),map=ctx.createImageData(side,side);
  for(let i=0;i<side*side;i++){
    const value=(values[i]-lo)*255/(hi-lo);
    map.data[i*4]=map.data[i*4+1]=map.data[i*4+2]=value;
    map.data[i*4+3]=255;
  }
  ctx.putImageData(map,0,0);
  self.postMessage({stage:'正在细化边缘…'});
  return refine(bitmap,ctx.canvas);
}
self.onmessage=async({data})=>{
  try{
    const result=await cutout(data);
    self.postMessage({result},[result]);
  }catch(error){
    console.error('Cutout',error);
    self.postMessage({error:/[\u4e00-\u9fff]/.test(error.message)?error.message:'本机抠图失败，请重新尝试或使用蒙版画笔。'});
  }finally{data.close();}
};
