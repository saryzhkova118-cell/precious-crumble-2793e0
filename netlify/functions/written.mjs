import { randomUUID } from 'node:crypto';
import { createDb } from '../../server/db.mjs';
import { digest, uuid, randomToken } from '../../server/core.mjs';
import { createStorage } from './library.mjs';
const table='edu_written', max=2*1024*1024, eq=x=>'eq.'+x, clean=x=>typeof x==='string'?x.trim():'';
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const fail=(s,status=400)=>reply({error:s},status);
export const config={path:'/api/written/:action',method:['GET','POST']};
export async function handleWritten(req,context,db,storage){
 const action=context.params.action,u=new URL(req.url);
 if(req.method==='POST'&&req.headers.get('origin')!==u.origin)return fail('Запрос отклонён',403);
 const token=req.headers.get('cookie')?.match(/(?:^|;\s*)edu_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
 const teacher=!!token&&(await db.list('edu_sessions',{token_hash:eq(digest(token)),expires_at:'gt.'+new Date().toISOString(),limit:1}))[0]?.role==='teacher';
 const get=async id=>uuid(id)?(await db.list(table,{id:eq(id),limit:1}))[0]:null;
 if(action==='list'&&req.method==='GET'&&teacher)return reply({items:await db.list(table,{order:'created_at.desc',limit:500})});
 if(action==='photo'&&req.method==='GET'){
  if(!teacher)return fail('Доступ закрыт',403);
  const x=await get(u.searchParams.get('id')), i=Number(u.searchParams.get('i')), p=Number.isInteger(i)&&i>=0?x?.photos?.[i]:null;
  if(!p||!['submitted','reviewed','closed'].includes(x.state))return fail('Фото недоступно',404);
  const url=await storage.download(p.path,'Работа-'+(i+1)+(p.mime==='image/png'?'.png':'.jpg'));
  return new Response(null,{status:302,headers:{Location:url,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
 }
 if(req.method!=='POST'||!req.headers.get('content-type')?.includes('application/json'))return fail('Доступ закрыт',403);
 const raw=await req.text();if(raw.length>15000)return fail('Некорректные данные');let b;try{b=JSON.parse(raw)}catch{return fail('Некорректные данные')};if(!b||typeof b!=='object')return fail('Некорректные данные');
 if(['info','reserve','finish'].includes(action)){
  if(typeof b.token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(b.token))return fail('Ссылка недействительна',404);
  const x=(await db.list(table,{token:eq(b.token),limit:1}))[0];
  if(!x||x.state==='closed')return fail('Ссылка закрыта',404);
  const active=(await db.list('edu_students',{id:eq(x.student_id),active:eq(true),select:'id',limit:1}))[0];
  if(!active)return fail('Доступ закрыт',403);
  const expired=Date.parse(x.upload_until)<Date.now();
  if(action==='info')return reply({title:x.title,subject:x.subject,instruction:x.instruction,state:x.state,expired,photos:x.state==='uploading'?x.photos.map(p=>({mime:p.mime,size:p.size})):[],comment:x.state==='reviewed'?x.comment:'',mark:x.state==='reviewed'?x.mark:''});
  if(expired||!['waiting','uploading'].includes(x.state))return fail('Приём работы закрыт',409);
  if(action==='reserve'){
   if(!Array.isArray(b.files)||b.files.length<1||b.files.length>3||b.files.some(p=>!['image/jpeg','image/png'].includes(p?.mime)||!Number.isInteger(p.size)||p.size<1||p.size>max))return fail('Выбери от 1 до 3 фотографий до 2 МБ каждая');
   let photos=x.photos;
   if(x.state==='waiting'){
    photos=b.files.map(p=>({path:randomUUID()+(p.mime==='image/png'?'.png':'.jpg'),size:p.size,mime:p.mime}));
    let rows;try{rows=await db.update(table,{id:eq(x.id),state:eq('waiting')},{state:'uploading',photos,reserved_bytes:photos.length*max})}catch{return fail('Лимит хранения фотографий достигнут. Сообщи репетитору.',409)}
    if(!rows?.length)return fail('Работа уже открыта в другом окне. Обнови страницу.',409);
   }else if(photos.length!==b.files.length||photos.some((p,i)=>p.size!==b.files[i].size||p.mime!==b.files[i].mime))return fail('Выбери те же фотографии или попроси новую ссылку',409);
   const uploads=[];for(const p of photos){let size;try{size=await storage.size(p.path)}catch{size=-1}if(size===p.size){uploads.push({done:true});continue}uploads.push({url:await storage.prepare(p.path),mime:p.mime})}
   return reply({uploads});
  }
  if(x.state!=='uploading'||!x.photos.length)return fail('Сначала загрузи фотографии');
  for(const p of x.photos){if(await storage.size(p.path)!==p.size)return fail('Не все фотографии загрузились. Повтори отправку.')}
  await db.update(table,{id:eq(x.id),state:eq('uploading')},{state:'submitted',submitted_at:new Date().toISOString()});return reply({ok:true});
 }
 if(!teacher)return fail('Войди как репетитор',403);
 if(action==='create'){
  const title=clean(b.title),subject=clean(b.subject),instruction=clean(b.instruction);
  if(!title||title.length>200||!subject||subject.length>80||instruction.length>1000||!uuid(b.student_id))return fail('Заполни данные задания');
  if(!(await db.list('edu_students',{id:eq(b.student_id),active:eq(true),limit:1}))[0])return fail('Ученик не найден');
  const x={student_id:b.student_id,title,subject,instruction,token:randomToken()};const created=(await db.insert(table,x))[0];return reply({id:created.id,token:created.token},201);
 }
 const x=await get(b.id);if(!x)return fail('Работа не найдена',404);
 if(action==='review'){
  if(!['submitted','reviewed'].includes(x.state))return fail('Работа ещё не отправлена');
  const comment=clean(b.comment),mark=clean(b.mark);
  if(!comment||comment.length>4000||mark.length>80)return fail('Заполни комментарий');
  await db.update(table,{id:eq(x.id),state:'in.(submitted,reviewed)'},{state:'reviewed',comment,mark,reviewed_at:new Date().toISOString()});return reply({ok:true});
 }
 if(action==='close'){
  // Close first, then delete only the photos belonging to this work. Never release quota on a failed delete.
  await db.update(table,{id:eq(x.id)},{state:'closed'});
  // Signed upload URLs are valid for 2 h; do not delete while one may still be in use.
  if(x.state==='uploading'||x.photos.length&&Date.now()-Date.parse(x.submitted_at||x.upload_until)<2*3600000)return reply({ok:true,retained:true});
  if(x.photos.length){await storage.remove(x.photos.map(p=>p.path));await db.update(table,{id:eq(x.id),state:eq('closed')},{photos:[],reserved_bytes:0})}
  return reply({ok:true});
 }
 return fail('Запрос не найден',404);
}
export default async(req,context)=>{
 try{const env=k=>globalThis.Netlify?.env?.get(k)||process.env[k],url=env('EDU_SUPABASE_URL'),key=env('EDU_SUPABASE_SECRET')||env('EDU_SUPABASE_SEKRET');return await handleWritten(req,context,createDb(url,key),createStorage(url,key,fetch,{bucket:'edu-written-photos',max,types:['image/jpeg','image/png']}))}
 catch(e){console.error('written request failed',e.name);return fail('Сервис временно недоступен. Попробуй позже.',503)}
};
