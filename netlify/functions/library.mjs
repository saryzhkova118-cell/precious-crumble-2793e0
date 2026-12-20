import { randomUUID } from 'node:crypto';
import { createDb } from '../../server/db.mjs';
import { digest, uuid } from '../../server/core.mjs';
const table='edu_library', bucket='edu-teacher-materials', max=25*1024*1024;
const types={pdf:'application/pdf',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',html:'text/html',zip:'application/zip',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg'};
const kinds=['presentation','worksheet','trainer','test','game','other'];
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const fail=(s,status=400)=>reply({error:s},status);
const eq=x=>'eq.'+x, clean=x=>typeof x==='string'?x.trim():'';
function metadata(b){
 const title=clean(b.title),subject=clean(b.subject),description=clean(b.description),grade=Number(b.grade);
 if(!title||title.length>200||!subject||subject.length>80||description.length>1000||b.grade===''||!Number.isInteger(grade)||grade<0||grade>11||!kinds.includes(b.kind)||typeof b.shared!=='boolean')return null;
 return {title,subject,description,grade,kind:b.kind,shared:b.shared};
}
function validLink(value){try{const u=new URL(clean(value));return u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=2048?u.href:null}catch{return null}}
export function createStorage(url,key,request=fetch,settings={}){
 const bucket=settings.bucket||"edu-teacher-materials", limit=settings.max||max, allowed=settings.types||Object.values(types);
 const root=url.replace(/\/$/,'')+'/storage/v1', headers={apikey:key,'Content-Type':'application/json'};
 if(!key.startsWith('sb_secret_'))headers.Authorization='Bearer '+key;
 const call=(path,method='GET',body,extra={})=>request(root+path,{method,headers:{...headers,...extra},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
 const requireOk=async res=>{if(!res.ok)throw Error('Storage request failed: '+res.status);return res.json()};
 async function ensureBucket(){
  const r=await call('/bucket/'+bucket);
  if(r.ok){let b=await r.json();if(b.public!==false)throw Error('Bucket not private');return}
  if(r.status!==404&&r.status!==400)throw Error('Bucket lookup failed');
  const created=await call('/bucket','POST',{id:bucket,name:bucket,public:false,file_size_limit:limit,allowed_mime_types:[...new Set(allowed)]});
  if(!created.ok){const retry=await call('/bucket/'+bucket);if(!retry.ok||(await retry.json()).public!==false)throw Error('Bucket creation failed')}
 }
 function signedPath(value){if(typeof value!=='string')throw Error('Missing signed URL');const u=new URL(value,root+'/');if(u.origin!==new URL(root).origin)throw Error('Invalid storage URL');return u.pathname.startsWith('/storage/v1/')?u.href:root+u.pathname+u.search}
 return {
  async prepare(path){await ensureBucket();const out=await requireOk(await call('/object/upload/sign/'+bucket+'/'+path,'POST',{}, {'x-upsert':'false'}));return signedPath(out.url||out.signedURL||out.signedUrl)},
  async remove(paths){if(!paths.length)return;await requireOk(await call('/object/'+bucket,'DELETE',{prefixes:paths}))},
  async size(path){const rows=await requireOk(await call('/object/list/'+bucket,'POST',{prefix:'',search:path,limit:10}));return Number(rows.find(r=>r.name===path)?.metadata?.size??-1)},
  async download(path,name){const out=await requireOk(await call('/object/sign/'+bucket+'/'+path,'POST',{expiresIn:300}));const u=new URL(signedPath(out.signedURL||out.signedUrl||out.url));u.searchParams.set('download',name);return u.href}
 };
}
export const config={path:'/api/library/:action',method:['GET','POST']};
export async function handleLibrary(req,context,db,storage){
 const action=context.params.action, u=new URL(req.url);
 if(req.method==='POST'&&req.headers.get('origin')!==u.origin)return fail('Запрос отклонён',403);
 const token=req.headers.get('cookie')?.match(/(?:^|;\s*)edu_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
 const session=token?(await db.list('edu_sessions',{token_hash:eq(digest(token)),expires_at:'gt.'+new Date().toISOString(),limit:1}))[0]:null;
 const teacher=session?.role==='teacher';
 const get=async id=>uuid(id)?(await db.list(table,{id:eq(id),limit:1}))[0]:null;
 if(action==='open'&&req.method==='GET'){
  const item=await get(u.searchParams.get('id'));
  if(!item||item.archived||item.state!=='ready'||(!teacher&&!item.shared))return fail('Материал недоступен',404);
  const target=item.source==='link'?validLink(item.link):await storage.download(item.object_path,item.file_name);
  if(!target)return fail('Материал недоступен',404);
  return new Response(null,{status:302,headers:{Location:target,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
 }
 if(!teacher)return fail('Войди как репетитор',403);
 if(action==='list'&&req.method==='GET')return reply({items:await db.list(table,{order:'subject.asc,grade.asc,title.asc',limit:1000})});
 if(req.method!=='POST')return fail('Запрос не найден',404);
 if(!req.headers.get('content-type')?.includes('application/json'))return fail('Некорректные данные');
 const raw=await req.text();if(raw.length>20000)return fail('Некорректные данные');
 let b;try{b=JSON.parse(raw)}catch{return fail('Некорректные данные')}
 if(!b||typeof b!=='object')return fail('Некорректные данные');
 if(action==='prepare'){
  const m=metadata(b);if(!m)return fail('Заполни название, предмет, класс и тип материала');
  const id=randomUUID();
  if(b.source==='link'){const link=validLink(b.link);if(!link)return fail('Введи ссылку, начинающуюся с https://');await db.insert(table,{...m,id,source:'link',link,state:'ready'});return reply({id},201)}
  const file=clean(b.file_name),ext=file.split('.').pop().toLowerCase(),mime=Object.hasOwn(types,ext)?types[ext]:null,size=Number(b.size_bytes);
  if(b.source!=='file'||!mime||file.length>200||!file.includes('.')||/[\x00-\x1f/\\]/.test(file)||!Number.isInteger(size)||size<1||size>max)return fail('Выбери поддерживаемый файл до 25 МБ');
  const path=id+'.'+ext;const url=await storage.prepare(path);
  await db.insert(table,{...m,id,source:'file',object_path:path,file_name:file,mime,size_bytes:size,state:'pending'});
  return reply({id,url,mime},201);
 }
 const item=await get(b.id);if(!item)return fail('Материал не найден',404);
 if(action==='finish'){
  if(item.archived||item.source!=='file')return fail('Материал недоступен');
  if(item.state==='ready')return reply({ok:true});
  if(await storage.size(item.object_path)!==item.size_bytes)return fail('Файл не загружен полностью. Добавь его заново.');
  await db.update(table,{id:eq(item.id)},{state:'ready'});return reply({ok:true});
 }
 if(action==='edit'){
  const m=metadata(b);if(!m)return fail('Проверь данные материала');
  if(item.source==='link'){m.link=validLink(b.link);if(!m.link)return fail('Введи ссылку, начинающуюся с https://')}
  await db.update(table,{id:eq(item.id)},m);return reply({ok:true});
 }
 if(action==='archive'&&typeof b.archived==='boolean'){await db.update(table,{id:eq(item.id)},{archived:b.archived});return reply({ok:true})}
 return fail('Запрос не найден',404);
}
export default async(req,context)=>{
 try{const env=k=>globalThis.Netlify?.env?.get(k)||process.env[k], url=env('EDU_SUPABASE_URL'), key=env('EDU_SUPABASE_SECRET')||env('EDU_SUPABASE_SEKRET');return await handleLibrary(req,context,createDb(url,key),createStorage(url,key))}
 catch(e){console.error('library request failed',e.name);return fail('Каталог временно недоступен. Попробуй позже.',503)}
};
