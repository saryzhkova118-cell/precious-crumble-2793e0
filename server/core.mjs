import { createHash, randomBytes, timingSafeEqual, scryptSync } from 'node:crypto';
import { MATERIALS } from './materials.mjs';
export const digest = s => createHash('sha256').update(s).digest('hex');
export const randomToken = () => randomBytes(32).toString('base64url');
export function studentIdentity(body) {
  const part=value=>typeof value==='string'?value.normalize('NFC').trim().replace(/\s+/g,' '):'';
  const surname=part(body.surname),name=part(body.name),grade=Number(body.grade);
  const valid=v=>v.length>=1&&v.length<=40&&/^[\p{L}][\p{L}\p{M} '’-]*$/u.test(v);
  const nickname=surname+' '+name;
  if(!valid(surname)||!valid(name)||nickname.length>60||!Number.isInteger(grade)||grade<1||grade>11)return null;
  const identity_hash=digest(JSON.stringify(['guest-v1',surname.toLocaleLowerCase('ru'),name.toLocaleLowerCase('ru'),grade]));
  return {nickname,grade,code_hash:identity_hash};
}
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
  return {id,title:m.title,subject:m.subject,grade:m.grade,levels:m.levels,description:m.description,questions:m.questions.map(({id,topic,prompt,options,context,image,group,level,instruction,multiple})=>({id,topic,prompt,options,context,image,group,level,instruction,multiple}))};
}
export function gradeMaterial(id, answers) {
  const m=Object.hasOwn(MATERIALS,id)?MATERIALS[id]:null;
  if(!m || !answers || typeof answers!=='object' || Array.isArray(answers)) throw Error('Invalid answers');
  const mistakes=[];
  for(const q of m.questions) {
    const value=answers[q.id],multiple=Array.isArray(q.answer);
    if(multiple){
      if(!Array.isArray(value)||!value.length||value.length>q.options.length||value.some(v=>typeof v!=='string'||v.length>200||!norm(v))||new Set(value.map(norm)).size!==value.length)throw Error('Missing answer');
      const comparable=v=>JSON.stringify(v.map(norm).sort());
      if(comparable(value)!==comparable(q.answer))mistakes.push({id:q.id,topic:q.topic,prompt:q.prompt,answer:value.join('; '),correct:q.answer.join('; '),hint:q.hint});
    }else{
      if(typeof value!=='string'||value.length>200||!norm(value))throw Error('Missing answer');
      if(norm(value)!==norm(q.answer))mistakes.push({id:q.id,topic:q.topic,prompt:q.prompt,answer:value,correct:q.answer,hint:q.hint});
    }
  }
  return {score:m.questions.length-mistakes.length,total:m.questions.length,mistakes};
}
export const catalog = Object.entries(MATERIALS).map(([id,m])=>({id,title:m.title,subject:m.subject,grade:m.grade,total:m.questions.length,groups:new Set(m.questions.map(q=>q.group??q.id)).size,description:m.description}));
