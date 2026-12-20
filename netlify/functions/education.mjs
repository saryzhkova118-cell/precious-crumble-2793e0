import { createDb } from '../../server/db.mjs';
import { digest, randomToken, studentIdentity, teacherPasswordMatches, hashTeacherPassword, uuid, publicMaterial, gradeMaterial, catalog } from '../../server/core.mjs';
const tables={s:'edu_students',a:'edu_assignments',r:'edu_attempts',t:'edu_sessions'};
const eq=x=>'eq.'+x, first=a=>a?.[0], clean=s=>String(s??'').trim();
const headers={'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff'};
const reply=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{...headers,...extra}});
const fail=(msg,status=400)=>reply({error:msg},status);
const cookie=(token,age)=>'edu_session='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age;
const filter=(id)=>({id:eq(id)});
const uuidFilter=(id)=>uuid(id)?filter(id):null;
const sessionToken=req=>req.headers.get('cookie')?.match(/(?:^|;\s*)edu_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
export const config={path:'/api/education/:action',method:['GET','POST']};
export async function handle(req,context,db,passwordHash) {
 const action=context.params.action;const requestOrigin=req.headers.get('origin');
 if(req.method==='POST' && requestOrigin!==new URL(req.url).origin)return fail('Запрос отклонён',403);
 const read=async()=>{if(!req.headers.get('content-type')?.includes('application/json'))throw Error('Invalid input');const raw=await req.text();if(raw.length>25000)throw Error('Invalid input');return JSON.parse(raw)};
 const token=sessionToken(req);
 const lookup=async()=>token?first(await db.list(tables.t,{token_hash:eq(digest(token)),expires_at:'gt.'+new Date().toISOString(),limit:1})):null;
 // Names and class are self-reported, not proof of identity.
 const findOrRegister=async identity=>{
   const query={code_hash:eq(identity.code_hash),limit:1};
   let row=first(await db.list(tables.s,query));
   if(!row){try{row=first(await db.insert(tables.s,identity))}catch(e){row=first(await db.list(tables.s,query));if(!row)throw e}}
   return row;
 };
 if(action==='login' && req.method==='POST'){
   const body=await read();
   if(!await db.rate(digest('login:'+context.ip),12))return fail('Слишком много попыток. Попробуйте позже.',429);
   let role,student_id=null,nickname='Светлана Анатольевна';
   if(body.role==='teacher'&&teacherPasswordMatches(body.password,passwordHash))role='teacher';
   if(body.role==='student'){
      const identity=studentIdentity(body);if(!identity)return fail('Укажи фамилию, имя и класс');
      const s=await findOrRegister(identity);
      if(s?.active){role='student';student_id=s.id;nickname=identity.nickname;}
   }
   if(!role)return fail('Неверные данные для входа',401);
   if(token)await db.remove(tables.t,{token_hash:eq(digest(token))});
   const val=randomToken(),age=43200;
   await db.insert(tables.t,{token_hash:digest(val),role,student_id,expires_at:new Date(Date.now()+age*1000).toISOString()});
   return reply({role,nickname},200,{'Set-Cookie':cookie(val,age)});
 }
 if(action==='logout' && req.method==='POST'){
   if(token)await db.remove(tables.t,{token_hash:eq(digest(token))});
   return reply({ok:true},200,{'Set-Cookie':cookie('',0)});
 }
 if(action==='free-quiz'&&req.method==='GET'){
   const material=publicMaterial(new URL(req.url).searchParams.get('material'));
   return material?reply({material}):fail('Тренажёр не найден',404);
 }
 if(action==='free-submit'&&req.method==='POST'){
   const b=await read(),identity=studentIdentity(b);
   if(!identity||!uuid(b.attempt_id)||!publicMaterial(b.material))return fail('Проверь данные ученика и задания');
   let result;try{result=gradeMaterial(b.material,b.answers)}catch{return fail('Ответь на все вопросы')}
   if(!await db.rate(digest('free-ip:'+context.ip),180)||!await db.rate(digest('free-student:'+identity.code_hash),30))return fail('Лимит попыток. Попробуй позже.',429);
   const student=await findOrRegister(identity);if(!student?.active)return fail('Доступ отключён',403);
   const entry={id:b.attempt_id,...result,assignment_id:null,student_id:student.id,material:b.material,duration_seconds:Math.min(86400,Math.max(0,Math.round(Number(b.seconds)||0)))};
   const existing=async()=>first(await db.list(tables.r,{id:eq(b.attempt_id),limit:1}));
   const same=r=>r&&r.student_id===student.id&&r.material===b.material&&r.assignment_id===null&&r.score===result.score&&r.total===result.total;
   let old=await existing();
   if(old)return same(old)?reply(result):fail('Попытка уже записана',409);
   try{await db.insert(tables.r,entry)}catch(e){old=await existing();if(!same(old))throw e;return reply(result)}
   return reply(result,201);
 }
 const session=await lookup();if(!session)return fail('Войдите в личный кабинет',401);
 const teacher=session.role==='teacher';
 const student=!teacher?first(await db.list(tables.s,{...filter(session.student_id),active:eq(true),select:'id,nickname,grade',limit:1})):null;
 if(!teacher&&!student)return fail('Доступ отключён',403);
 const own=teacher?{}:{student_id:eq(student.id)};
 if(action==='dashboard'&&req.method==='GET'){
   const assignments=await db.list(tables.a,{...own,...(teacher?{}:{active:eq(true)}),order:'created_at.desc',limit:1000,select:teacher?'id,student_id,material,due_date,note,active,created_at':'id,material,active,due_date'});
   const results=teacher?await db.list(tables.r,{order:'created_at.desc',limit:1000,select:'id,assignment_id,student_id,material,score,total,mistakes,duration_seconds,created_at'}):[];
   const students=teacher?await db.list(tables.s,{select:'id,nickname,grade,active',order:'nickname.asc',limit:1000}):[];
   return reply({role:session.role,nickname:teacher?'Светлана Анатольевна':student.nickname,students,assignments:teacher?assignments:assignments.map(({id,material,active,due_date})=>({id,material,active,due_date})),results,catalog:teacher?catalog:catalog.filter(m=>assignments.some(a=>a.material===m.id&&a.active))});
 }
 if(action==='student'&&req.method==='POST'&&teacher){
   const identity=studentIdentity(await read());if(!identity)return fail('Укажи фамилию, имя и класс');
   const s=await findOrRegister(identity);
   return reply({student:{id:s.id,nickname:s.nickname,grade:s.grade}},201);
 }
 if(action==='access'&&req.method==='POST'&&teacher){
   const b=await read(),f=uuidFilter(b.id);if(!f||!['enable','disable'].includes(b.operation))return fail('Неверные данные');
   const s=first(await db.list(tables.s,{...f,select:'id',limit:1}));if(!s)return fail('Ученик не найден',404);
   await db.update(tables.s,f,{active:b.operation==='enable'});
   await db.remove(tables.t,{student_id:eq(b.id)});
   return reply({ok:true});
 }
 if(action==='assign'&&req.method==='POST'&&teacher){
   const b=await read(),note=clean(b.note),due=b.due_date||null;
   if(!uuid(b.student_id)||!publicMaterial(b.material)||note.length>500||due&&!/^\d{4}-\d{2}-\d{2}$/.test(due))return fail('Проверь данные задания');
   const s=first(await db.list(tables.s,{id:eq(b.student_id),active:eq(true),select:'id',limit:1}));if(!s)return fail('Ученик не найден',404);
   const a=first(await db.insert(tables.a,{student_id:b.student_id,material:b.material,note,due_date:due}));
   return reply({id:a.id},201);
 }
 if(action==='assignment-access'&&req.method==='POST'&&teacher){
   const b=await read();if(!uuid(b.id)||typeof b.active!=='boolean')return fail('Неверные данные');
   await db.update(tables.a,filter(b.id),{active:b.active});return reply({ok:true});
 }
 if((action==='quiz'&&req.method==='GET'||action==='submit'&&req.method==='POST')&&!teacher){
   const b=action==='submit'?await read():Object.fromEntries(new URL(req.url).searchParams);
   if(!uuid(b.assignment))return fail('Задание не найдено',404);
   const a=first(await db.list(tables.a,{id:eq(b.assignment),student_id:eq(student.id),active:eq(true),limit:1}));
   if(!a)return fail('Нет доступа к заданию',403);
   if(action==='quiz')return reply({assignment:a.id,material:publicMaterial(a.material)});
   if(!await db.rate(digest('attempt:'+student.id),30))return fail('Лимит попыток. Попробуй позже.',429);
   let result;try{result=gradeMaterial(a.material,b.answers)}catch{return fail('Ответь на все вопросы')}
   const duration=Math.min(86400,Math.max(0,Math.round(Number(b.seconds)||0)));
   await db.insert(tables.r,{...result,assignment_id:a.id,student_id:student.id,material:a.material,duration_seconds:duration});
   return reply(result,201);
 }
 return fail('Действие недоступно',403);
}
let previewPasswordHash;
export default async(req,context)=>{
 try{
   const env=k=>globalThis.Netlify?.env?.get(k)||process.env[k];
   // The hash is preferred. For the initial test, a unique password can be stored in Netlify's secret store.
   const password=env('EDU_TEACHER_PASSWORD_HASH') || (previewPasswordHash ??= hashTeacherPassword(env('EDU_TEACHER_PASSWORD')));
   const secret=env('EDU_SUPABASE_SECRET') || env('EDU_SUPABASE_SEKRET');
   if(!password || !secret?.startsWith('sb_secret_'))return fail('Платформа ещё не настроена',503);
   return await handle(req,context,createDb(env('EDU_SUPABASE_URL'),secret),password);
 }catch(e){if(e instanceof SyntaxError||e.message==='Invalid input')return fail('Некорректные данные');console.error('education request failed',e.name);return fail('Сервис временно недоступен. Попробуйте позже.',503)}
};
