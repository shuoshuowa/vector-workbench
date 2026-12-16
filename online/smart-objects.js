/* Keep embedded documents as Blobs outside the SVG. Multiple placements share
   one immutable source, including across history entries and artboards. */
const SmartObjects=(()=>{
  const M=VectorModel;
  const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  const imageOf=el=>el?.matches('image[data-smart-id]')?el:el?.querySelector(':scope > image[data-smart-id]');
  function importer(files){
    const links=new Map((files||[]).map(file=>[file.id,file])),keys=new Map(),sources=new Map();
    function attach(layer,image){
      const placement=layer.placedLayer,link=links.get(placement.id);
      const name=link?.name?.split(/[\\/]/).pop()||layer.name||'智能对象';
      if(!keys.has(placement.id)){
        const id=crypto.randomUUID();
        keys.set(placement.id,id);
        if(link?.data?.length)sources.set(id,{name,type:link.type,creator:link.creator,blob:new Blob([link.data])});
      }
      if(!link?.data?.length)image.dataset.smartMissing=name;
      const {transform,nonAffineTransform,width,height,resolution,warp,type,pageNumber,totalPages,crop}=placement;
      image.dataset.smartId=keys.get(placement.id);
      image.dataset.smartPlacement=JSON.stringify({transform,nonAffineTransform,width,height,resolution,warp,type,pageNumber,totalPages,crop});
    }
    return {attach,sources};
  }
  function describe(el,sources){
    const image=imageOf(el),source=sources?.get(image?.dataset.smartId);
    if(source)return {name:source.name,id:image.dataset.smartId};
    if(image?.dataset.smartMissing)return {name:image.dataset.smartMissing,id:image.dataset.smartId,missing:true};
  }
  function used(pages,sources){
    const result=new Map();
    if(!sources?.size)return result;
    for(const page of pages)for(const image of page.querySelectorAll('image[data-smart-id]')){
      const id=image.dataset.smartId;
      if(sources.has(id))result.set(id,sources.get(id));
    }
    return result;
  }
  function placementOf(image){
    const data=JSON.parse(image.dataset.smartPlacement);
    const valid=quad=>Array.isArray(quad)&&quad.length===8&&quad.every(Number.isFinite);
    if(!valid(data.transform)||(data.nonAffineTransform&&!valid(data.nonAffineTransform)))
      throw Error('智能对象的变换数据无效。');
    return data;
  }
  function affine(data){
    const quad=data.nonAffineTransform||data.transform;
    const [x,y,rx,ry,bx,by,lx,ly]=quad;
    if(!quad.every(Number.isFinite)||Math.abs(rx+lx-x-bx)>.05||Math.abs(ry+ly-y-by)>.05)return false;
    if(!data.warp||data.warp.style==='none')return true;
    const mesh=data.warp.customEnvelopeWarp?.meshPoints;
    if(data.warp.style!=='custom'||!mesh?.length||mesh.length!==data.warp.uOrder*data.warp.vOrder)return false;
    const {uOrder,vOrder}=data.warp;
    return mesh.every(({x,y},i)=>Math.abs(x-(i%uOrder)*data.width/(uOrder-1))<.05&&
      Math.abs(y-Math.floor(i/uOrder)*data.height/(vOrder-1))<.05);
  }
  function placements(pages,id){
    return pages.flatMap(page=>Array.from(page.querySelectorAll('image[data-smart-id]'))
      .filter(el=>el.dataset.smartId===id).map(image=>({page,image,data:placementOf(image)})));
  }
  async function open(source){
    const sig=new Uint8Array(await source.blob.slice(0,8).arrayBuffer());
    const header=String.fromCharCode(...sig);
    let name=source.name;
    if(header.startsWith('8BPS'))name='object.psd';
    else if(header.startsWith('%PDF'))name='object.pdf';
    else if(header.startsWith('\x89PNG'))name='object.png';
    else if(sig[0]===255&&sig[1]===216)name='object.jpg';
    const pages=await VectorFormats.open(new File([source.blob],name),true);
    if(pages.length!==1)throw Error('这个智能对象包含多块画板。请先单独编辑源文件，再替换内容。');
    return pages;
  }
  // Apply the full object plane, not the trimmed layer bitmap bounds. A rotated
  // instance can have a much larger transparent area than its current preview.
  function updatePreview(image,data,url,width,height,ppi){
    const [x,y,rx,ry,,,lx,ly]=data.nonAffineTransform||data.transform;
    const local=new DOMMatrix([(rx-x)/width,(ry-y)/width,(lx-x)/height,(ly-y)/height,x,y]);
    const prior=image.transform.baseVal.consolidate()?.matrix;
    M.transform(image,prior?new DOMMatrix([prior.a,prior.b,prior.c,prior.d,prior.e,prior.f]).multiply(local):local);
    image.setAttribute('x',0);image.setAttribute('y',0);
    image.setAttribute('width',width);image.setAttribute('height',height);
    image.setAttribute('href',url);image.setAttribute('preserveAspectRatio','none');
    delete image.dataset.smartMissing;
    image.dataset.smartPlacement=JSON.stringify({
      width,height,type:'raster',resolution:{units:'Density',value:ppi},transform:[0,0,width,0,width,height,0,height]
    });
  }
  async function apply(parent,id,content,replacementName){
    const source=parent.smartSources?.get(id),instances=placements(parent,id);
    if((!source&&!replacementName)||!instances.length)throw Error('原画板中已找不到这个智能对象。');
    if(instances.some(({data})=>!affine(data)))throw Error('该对象含透视或网格变形，暂时无法准确回写。可先导出内部工程。');
    const {blob,canvas,width,height,ppi}=await VectorFormats.embeddedPSD(content);
    const url=canvas.toDataURL('image/png');
    canvas.width=1;
    if(!url.startsWith('data:image/png'))throw Error('智能对象预览生成失败。');
    const changed=new Map();
    for(const {page} of instances)if(!changed.has(page))changed.set(page,page.cloneNode(true));
    for(const {image,data} of placements([...changed.values()],id))updatePreview(image,data,url,width,height,ppi);
    const pages=parent.map(page=>changed.get(page)||page);
    pages.smartSources=new Map(parent.smartSources);
    const name=(replacementName||source.name).replace(/\.[^.]+$/,'')+'.psb';
    pages.smartSources.set(id,{blob,name,type:'8BPB',creator:'8BIM'});
    return pages;
  }
  function placedLayer(page,el,scale,sources){
    const image=imageOf(el),id=image?.dataset.smartId;
    if(!id||!sources?.has(id))return null;
    const data=placementOf(image),m=M.world(page,image);
    function mapped(quad){
      const values=[];
      for(let i=0;i<8;i+=2){
        const pt=new DOMPoint(quad[i],quad[i+1]).matrixTransform(m);
        values.push(pt.x*scale,pt.y*scale);
      }
      return values;
    }
    data.transform=mapped(data.transform);
    if(data.nonAffineTransform)data.nonAffineTransform=mapped(data.nonAffineTransform);
    return {...data,id,placed:crypto.randomUUID()};
  }
  function offset(layer,x,y){
    if(!layer.placedLayer)return;
    for(const key of ['transform','nonAffineTransform']){
      const quad=layer.placedLayer[key];
      if(quad)layer.placedLayer[key]=quad.map((v,i)=>v+(i%2?y:x));
    }
  }
  async function linkFiles(psd,sources){
    const ids=new Set();
    function visit(layer){
      if(layer.placedLayer)ids.add(layer.placedLayer.id);
      layer.children?.forEach(visit);
    }
    visit(psd);
    if(!ids.size)return;
    psd.linkedFiles=[];
    for(const id of ids){
      const {blob,name,type,creator}=sources.get(id);
      psd.linkedFiles.push({id,name,type,creator,data:new Uint8Array(await blob.arrayBuffer())});
    }
  }
  // Keep ordinary gzip projects readable as before. For projects with smart
  // objects, place the gzip document and length-delimited source blobs side by side.
  const signature='VQSO1\n';
  function pack(project,pages,sources){
    const files=used(pages,sources);
    if(!files.size)return project;
    const manifest={document:project.size,files:[...files].map(([id,f])=>({id,name:f.name,type:f.type,creator:f.creator,size:f.blob.size}))};
    const header=new TextEncoder().encode(JSON.stringify(manifest));
    return new Blob([signature,String(header.length).padStart(10,'0'),header,project,...Array.from(files.values(),f=>f.blob)]);
  }
  async function unpack(file){
    const head=await file.slice(0,16).text(),sources=new Map();
    if(!head.startsWith(signature))return {project:file,sources};
    const length=Number(head.slice(signature.length));
    if(!Number.isSafeInteger(length)||length<=0||length>file.size-16)throw Error('工程的智能对象索引损坏。');
    let offset=16+length;
    const manifest=JSON.parse(await file.slice(16,offset).text());
    function take(n){
      if(!Number.isSafeInteger(n)||n<=0||n>file.size-offset)throw Error('工程的智能对象数据不完整。');
      const part=file.slice(offset,offset+n);offset+=n;return part;
    }
    const project=take(manifest.document);
    for(const {id,name,type,creator,size} of manifest.files){
      if(!uuid.test(id)||sources.has(id)||typeof name!=='string')throw Error('工程的智能对象索引无效。');
      sources.set(id,{name,type,creator,blob:take(size)});
    }
    return {project,sources};
  }
  return {importer,describe,used,placements,open,apply,placedLayer,offset,linkFiles,pack,unpack};
})();
