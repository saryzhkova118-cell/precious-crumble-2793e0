import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID,scryptSync } from 'node:crypto';
import { handle } from '../netlify/functions/education.mjs';
import { MATERIALS } from '../server/materials.mjs';
import { gradeMaterial,publicMaterial,hashTeacherPassword,teacherPasswordMatches } from '../server/core.mjs';
const origin='https://sample.netlify.app';
const salt='a'.repeat(32),password='test-password',hash=salt+':'+scryptSync(password,salt,64).toString('hex');
function mockDb(){
 const tables={};const table=n=>tables[n]??=([]);
 const matches=(r,q)=>Object.entries(q).every(([k,v])=>['select','limit','order'].includes(k)||v.startsWith('eq.')&&String(r[k])===v.slice(3)||v.startsWith('gt.')&&String(r[k])>v.slice(3));
 return {
   list:async(n,q)=>table(n).filter(r=>matches(r,q)).map(r=>({...r})),
   insert:async(n,b)=>{const r={id:randomUUID(),created_at:new Date().toISOString(),active:true,...b};table(n).push(r);return [{...r}]},
   update:async(n,q,b)=>table(n).filter(r=>matches(r,q)).map(r=>Object.assign(r,b)),
   remove:async(n,q)=>{tables[n]=table(n).filter(r=>!matches(r,q));return []},
   rate:async()=>true
 };
}
function client(db){
 let token='';
 return {call:async(action,body,query='',cross=false)=>{
 const headers={};if(token)headers.cookie=token;if(body!==undefined){headers.origin=cross?'https://other.invalid':origin;headers['content-type']='application/json'}
 const res=await handle(new Request(origin+'/api/education/'+action+query,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)}),{params:{action},ip:'127.0.0.1'},db,hash);
 if(res.headers.has('set-cookie'))token=res.headers.get('set-cookie').split(';')[0];
 return {status:res.status,...await res.json()};
 }};
}
test('Public material strips keys; server marks incorrect answers',()=>{
 const m=publicMaterial('orfogrammy');
 assert.equal(m.questions.length,25);
 assert.equal(m.questions.some(q=>'answer' in q||'hint' in q),false);
 const answers=Object.fromEntries(MATERIALS.orfogrammy.questions.map(q=>[q.id,q.answer]));
 assert.equal(gradeMaterial('orfogrammy',answers).score,25);
 answers.o0='wrong';assert.equal(gradeMaterial('orfogrammy',answers).score,24);
 assert.equal(publicMaterial('__proto__'),null);
});
test('Teacher, code-free students, private journal, homework and revoked session',async()=>{
 const db=mockDb(),t=client(db),a=client(db),b=client(db),c=client(db);
 const oneID={surname:'Тестов',name:'Алексей',grade:3},twoID={surname:'Примерова',name:'Анна',grade:3};
 assert.equal((await a.call('dashboard')).status,401);
 assert.equal((await t.call('login',{role:'teacher',password:'incorrect'})).status,401);
 assert.equal((await t.call('login',{role:'teacher',password})).status,200);
 assert.equal((await a.call('login',{role:'student',...oneID})).status,200);
 const one=(await t.call('dashboard')).students[0];
 const two=await t.call('student',twoID);assert.equal(two.status,201);
 assert.equal('code' in two,false);
 const duplicate=await t.call('student',{...oneID,name:'  АЛЕКСЕЙ '});
 assert.equal(duplicate.student.id,one.id);
 assert.equal((await t.call('dashboard')).students.length,2);
 const assigned=await t.call('assign',{student_id:one.id,material:'orfogrammy',note:'PRIVATE TEACHER NOTE'});
 assert.equal(assigned.status,201);
 assert.equal((await b.call('login',{role:'student',...twoID})).status,200);
 assert.equal((await b.call('quiz',undefined,'?assignment='+assigned.id)).status,403);
 assert.equal((await a.call('student',twoID)).status,403);
 const d=await a.call('dashboard');
 assert.equal(d.assignments.length,1);assert.equal('note' in d.assignments[0],false);assert.equal(d.students.length,0);
 assert.equal((await b.call('dashboard')).assignments.length,0);
 assert.equal((await a.call('submit',{assignment:assigned.id,answers:{}},'',true)).status,403);
 assert.equal((await a.call('submit',{assignment:assigned.id,answers:{}})).status,400);
 const answers=Object.fromEntries(MATERIALS.orfogrammy.questions.map(q=>[q.id,q.answer]));
 const r=await a.call('submit',{assignment:assigned.id,answers,seconds:10,score:0});
 assert.equal(r.score,25);assert.equal(r.status,201);
 assert.equal((await t.call('dashboard')).results.length,1);
 assert.equal((await a.call('dashboard')).results.length,0);
 // A name is not proof of identity, so even someone entering the same name cannot read the journal.
 assert.equal((await c.call('login',{role:'student',...oneID})).status,200);
 assert.equal((await c.call('dashboard')).results.length,0);
 assert.equal((await b.call('dashboard')).results.length,0);
 assert.equal((await t.call('assignment-access',{id:assigned.id,active:false})).status,200);
 assert.equal((await a.call('quiz',undefined,'?assignment='+assigned.id)).status,403);
 assert.equal((await t.call('access',{id:one.id,operation:'disable'})).status,200);
 assert.equal((await a.call('dashboard')).status,401);
 assert.equal((await c.call('dashboard')).status,401);
 assert.equal((await a.call('login',{role:'student',...oneID})).status,401);
 assert.equal((await t.call('access',{id:one.id,operation:'enable'})).status,200);
 assert.equal((await a.call('login',{role:'student',...oneID})).status,200);
 assert.equal((await a.call('login',{role:'student',code:'test'})).status,400);
});
test('Preview password is hashed and placeholder is rejected',()=>{
 const example='unique-test-password-only';
 const hash=hashTeacherPassword(example);
 assert.notEqual(hash,example);
 assert.equal(teacherPasswordMatches(example,hash),true);
 assert.equal(teacherPasswordMatches('wrong',hash),false);
 assert.equal(hashTeacherPassword('NOT_CONFIGURED'),null);
});

test('Updated materials keep all original exercise groups, images and multiple-answer grading',async()=>{
 const ortho=publicMaterial('orfogrammy'),words=publicMaterial('slovarnye'),nature=publicMaterial('prirodnye');
 assert.equal(ortho.questions.length,25);
 assert.equal(words.questions.length,17);
 assert.equal(new Set(words.questions.map(v=>v.group)).size,10);
 assert.equal(nature.questions.length,15);
 assert.equal(nature.questions.filter(q=>q.multiple).length,3);
 const art1=(await import('../portal/art-o.js')).default,art2=(await import('../portal/art-s.js')).default;
 assert.equal(ortho.questions.every(q=>art1[q.image]?.startsWith('data:image/webp;base64,')),true);
 assert.equal(words.questions.every(q=>art2[q.image]?.startsWith('data:image/webp;base64,')),true);
 assert.equal(nature.questions.some(q=>'answer' in q||'hint' in q),false);
 const answers=Object.fromEntries(MATERIALS.prirodnye.questions.map(q=>[q.id,Array.isArray(q.answer)?[...q.answer].reverse():q.answer]));
 assert.equal(gradeMaterial('prirodnye',answers).score,15);
 answers.n6=['Большую часть острова занимает ледник','На равнине преобладают высокие ели'];
 const r=gradeMaterial('prirodnye',answers);assert.equal(r.score,14);assert.equal(r.mistakes[0].topic,'Арктические пустыни и тундра');
 assert.equal(typeof r.mistakes[0].correct,'string');
 answers.n6=['Тундра','Тундра'];assert.throws(()=>gradeMaterial('prirodnye',answers));
});
test('Free practice writes an unassigned result and never exposes the journal',async()=>{
 const db=mockDb(),a=client(db),t=client(db);
 const q=await a.call('free-quiz',undefined,'?material=orfogrammy');
 assert.equal(q.status,200);assert.equal(q.material.id,'orfogrammy');assert.equal(q.material.questions.some(x=>'answer' in x),false);
 const answers=Object.fromEntries(MATERIALS.orfogrammy.questions.map(q=>[q.id,q.answer]));answers.o0='wrong';
 const b={surname:'Тестов',name:'Алексей',grade:3,attempt_id:randomUUID(),material:'orfogrammy',answers,seconds:12,score:25};
 assert.equal((await a.call('free-submit',b,'',true)).status,403);
 assert.equal((await a.call('free-submit',{...b,answers:{}})).status,400);
 const r=await a.call('free-submit',b);assert.equal(r.status,201);assert.equal(r.score,24);
 assert.equal((await a.call('free-submit',b)).status,200);
 assert.equal((await a.call('dashboard')).status,401);
 await t.call('login',{role:'teacher',password});
 const d=await t.call('dashboard');assert.equal(d.results.length,1);assert.equal(d.results[0].assignment_id,null);assert.equal(d.assignments.length,0);assert.equal(d.students.length,1);
});
