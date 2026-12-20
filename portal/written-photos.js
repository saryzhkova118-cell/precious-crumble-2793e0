const limit=2*1024*1024;
async function compress(file){
 if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw Error('Выбери фото JPG, PNG или WebP.');
 // Strip photo metadata and reduce size before uploading, while retaining readable handwriting.
 const img=await createImageBitmap(file);
 try{const c=document.createElement('canvas'),s=Math.min(1,1800/Math.max(img.width,img.height));c.width=Math.max(1,Math.round(img.width*s));c.height=Math.max(1,Math.round(img.height*s));const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
 for(const q of [.88,.76,.62]){const data=await new Promise(r=>c.toBlob(r,'image/jpeg',q));if(data&&data.size<=limit)return data}throw Error('Фото слишком большое. Сфотографируй одну страницу отдельно.')}finally{img.close()}
}
export async function preparePhotos(files,progress=()=>{}){
 if(files.length<1||files.length>3)throw Error('Выбери от одной до трёх фотографий.');
 progress('Подготовка фотографий…');
 const images=[];for(const file of files)images.push(await compress(file));return images;
}
export async function sendPhotos(api,token,images,progress=()=>{}){
 const r=await api('reserve',{token,files:images.map(x=>({mime:x.type,size:x.size}))});
 for(let i=0;i<images.length;i++){
  progress('Фото '+(i+1)+' из '+images.length+'…');
  if(r.uploads[i].done)continue;
  const res=await fetch(r.uploads[i].url,{method:'PUT',body:images[i],headers:{'Content-Type':r.uploads[i].mime}});
  if(!res.ok)throw Error('Не удалось загрузить фото. Попробуй ещё раз.');
 }
 await api('finish',{token});
}
