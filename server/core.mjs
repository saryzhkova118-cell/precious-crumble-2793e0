import { createHash, randomBytes, timingSafeEqual, scryptSync } from 'node:crypto';
import { MATERIALS } from './materials.mjs';
export const digest = s => createHash('sha256').update(s).digest('hex');
export const randomToken = () => randomBytes(32).toString('base64url');
export const newStudentCode = () => randomBytes(16).toString('hex').toUpperCase().match(/.{1,8}/g).join('-');
export const codeHash = s => digest(s.replace(/[\s-]/g,'').toUpperCase());
export const uuid = s => typeof s === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
export function hashTeacherPassword(password) {
  if(typeof password !== 'string' || password.length < 20 || password.length > 256) return null;
  const salt=randomBytes(16).toString('hex');
  return salt+':'+scryptSync(password,salt,64).toString('hex');
}
export const teacherPasswordMatches = (password, stored) => {
  if(typeof password !== 'string' || password.length > 256 || typeof stored !== 'string') return false;
  const [salt, hash] = stored.split(':');
  if(!/^[a-f0-9]{32}$/.test(salt||'') || !/^[a-f0-9]{128}$/.test(hash||'')) return false;
  return timingSafeEqual(scryptSync(password,salt,64),Buffer.from(hash,'hex'));
};
const norm = v => typeof v === 'string' ? v.normalize('NFC').trim().toLocaleLowerCase('ru').replace(/\u0301/g,'') : '';
export function publicMaterial(id) {
  const m=Object.hasOwn(MATERIALS,id)?MATERIALS[id]:null; if(!m) return null;
  return {id,title:m.title,subject:m.subject,grade:m.grade,questions:m.questions.map(({id,topic,prompt,options})=>({id,topic,prompt,options}))};
}
export function gradeMaterial(id, answers) {
  const m=Object.hasOwn(MATERIALS,id)?MATERIALS[id]:null;
  if(!m || !answers || typeof answers!=='object' || Array.isArray(answers)) throw Error('Invalid answers');
  const mistakes=[];
  for(const q of m.questions) {
    if(typeof answers[q.id]!=='string'||answers[q.id].length>200||!norm(answers[q.id])) throw Error('Missing answer');
    if(norm(answers[q.id])!==norm(q.answer)) mistakes.push({id:q.id,topic:q.topic,prompt:q.prompt,answer:answers[q.id],correct:q.answer,hint:q.hint});
  }
  return {score:m.questions.length-mistakes.length,total:m.questions.length,mistakes};
}
export const catalog = Object.entries(MATERIALS).map(([id,m])=>({id,title:m.title,subject:m.subject,grade:m.grade,total:m.questions.length}));
