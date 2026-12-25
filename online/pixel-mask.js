/* A mask is a grayscale PNG in the image's local coordinate system. Keep
   Photoshop's layer pixels and its mask separate, even when duplicating layers. */
const PixelMask=(()=>{
  const M=VectorModel;
  const href=el=>el?.getAttribute('href')||el?.getAttributeNS('http://www.w3.org/1999/xlink','href');
  function canvas(width,height){
    const c=document.createElement('canvas');
    c.width=width;c.height=height;
    return c;
  }
  function picture(el){
    if(!el)return null;
    if(el.localName==='image')return el;
    if(!['image','mask'].includes(el.dataset.kind))return null;
    return [...el.querySelectorAll('image')].find(n=>!n.closest('defs,mask,clipPath'))||null;
  }
  function resource(page,image){
    const id=image?.dataset.pixelMask;
    if(!id)return null;
    const mask=page.getElementById(id);
    return mask?.matches('mask[data-pixel-resource]')?mask:null;
  }
  function source(page,el){
    const image=picture(el),url=href(image);
    if(!url?.startsWith('data:image/'))throw Error('请选择含有原图的图片图层。');
    const mask=resource(page,image);
    return {url,mask:href(mask?.firstElementChild),enabled:image.hasAttribute('mask')};
  }
  function collect(page){
    const used=new Set(Array.from(page.querySelectorAll('image[data-pixel-mask]'),n=>n.dataset.pixelMask));
    for(const mask of page.querySelectorAll('mask[data-pixel-resource]')){
      if(used.has(mask.id))continue;
      const defs=mask.parentElement;mask.remove();
      if(defs.localName==='defs'&&!defs.childElementCount)defs.remove();
    }
  }
  function attach(page,image,url,enabled=true){
    const id='pixel'+crypto.randomUUID(),defs=M.make('defs');
    const mask=M.make('mask',{id,'data-pixel-resource':'1',maskUnits:'objectBoundingBox',
      maskContentUnits:'objectBoundingBox','mask-type':'luminance',x:0,y:0,width:1,height:1});
    mask.append(M.make('image',{x:0,y:0,width:1,height:1,preserveAspectRatio:'none',href:url}));
    defs.append(mask);page.prepend(defs);
    image.dataset.pixelMask=id;
    if(enabled)image.setAttribute('mask','url(#'+id+')');
    else image.removeAttribute('mask');
  }
  function change(page,el,operation,url){
    const image=picture(el);
    if(!image)throw Error('没有可以编辑蒙版的图片。');
    const current=resource(page,image);
    if(operation==='set'){
      if(!url?.startsWith('data:image/png'))throw Error('蒙版数据无效。');
      if(image.hasAttribute('mask')&&!current)throw Error('请先处理原有的 SVG 蒙版。');
      attach(page,image,url);
    }else if(current&&operation==='toggle'){
      if(image.hasAttribute('mask'))image.removeAttribute('mask');
      else image.setAttribute('mask','url(#'+current.id+')');
    }else if(current&&operation==='remove'){
      image.removeAttribute('mask');delete image.dataset.pixelMask;
    }else throw Error('当前图片没有可用的蒙版。');
    collect(page);
  }
  function fromPSD(page,image,layer){
    const m=layer.mask;
    if(!m?.canvas||!layer.canvas||m.fromVectorData)return;
    const out=canvas(layer.canvas.width,layer.canvas.height),ctx=out.getContext('2d');
    const gray=m.defaultColor??0;
    ctx.fillStyle='rgb('+[gray,gray,gray].join(',')+')';ctx.fillRect(0,0,out.width,out.height);
    ctx.drawImage(m.canvas,(m.left||0)-(layer.left||0),(m.top||0)-(layer.top||0));
    if(m.userMaskDensity!=null&&m.userMaskDensity<1){
      ctx.fillStyle='white';ctx.globalAlpha=1-m.userMaskDensity;ctx.fillRect(0,0,out.width,out.height);
    }
    attach(page,image,out.toDataURL(),!m.disabled);
    out.width=1;
  }
  function alphaCanvas(gray,width,height){
    const c=canvas(width,height),ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(gray,0,0,width,height);
    const pixels=ctx.getImageData(0,0,width,height),data=pixels.data;
    for(let i=0;i<data.length;i+=4){
      data[i+3]=data[i];data[i]=data[i+1]=data[i+2]=255;
    }
    ctx.putImageData(pixels,0,0);return c;
  }
  function grayscale(alpha){
    const c=canvas(alpha.width,alpha.height),ctx=c.getContext('2d');
    ctx.fillStyle='black';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(alpha,0,0);
    return c;
  }
  async function toPSD(page,el,layer,scale){
    const image=picture(el),mask=resource(page,image);
    if(!mask)return;
    const src=await VectorFormats.image(href(mask.firstElementChild)),m=M.world(page,image);
    const c=canvas(layer.canvas.width,layer.canvas.height),ctx=c.getContext('2d');
    ctx.fillStyle='black';ctx.fillRect(0,0,c.width,c.height);
    ctx.setTransform(m.a*scale,m.b*scale,m.c*scale,m.d*scale,m.e*scale-layer.left,m.f*scale-layer.top);
    ctx.drawImage(src,image.x.baseVal.value,image.y.baseVal.value,image.width.baseVal.value,image.height.baseVal.value);
    layer.mask={canvas:c,top:layer.top,left:layer.left,defaultColor:0,disabled:!image.hasAttribute('mask')};
  }
  // Flatten just the pixels of the PDF drawing copy. The attached working
  // document continues to carry the unmodified image and grayscale channel.
  async function pdf(copy){
    for(const image of copy.querySelectorAll('image[data-pixel-mask][mask]')){
      const mask=resource(copy,image);
      if(!mask)continue;
      const [src,gray]=await Promise.all([VectorFormats.image(href(image)),VectorFormats.image(href(mask.firstElementChild))]);
      const w=src.naturalWidth,h=src.naturalHeight,c=canvas(w,h),ctx=c.getContext('2d');
      ctx.drawImage(src,0,0);ctx.globalCompositeOperation='destination-in';
      ctx.drawImage(alphaCanvas(gray,w,h),0,0);
      image.removeAttributeNS('http://www.w3.org/1999/xlink','href');
      image.setAttribute('href',c.toDataURL());image.removeAttribute('mask');c.width=1;
    }
  }
  return {canvas,picture,resource,source,collect,change,fromPSD,alphaCanvas,grayscale,toPSD,pdf};
})();
