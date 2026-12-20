import {mountWritten} from './written.js';
import { mountLibrary } from './library.js';
import orthoArt from './art-o.js';
import wordArt from './art-s.js';
import wordArt4 from './art-4.js';
const illustrations={...orthoArt,...wordArt,...wordArt4};
const app=document.querySelector('#app'), logout=document.querySelector('#logout'), notice=document.querySelector('#notice');
const practice=new URLSearchParams(location.search).get("practice");
let model=null,mode='teacher',page='overview',filter='',timer;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=d=>d?new Date(d.includes('T')?d:d+'T00:00:00').toLocaleDateString('ru-RU'):'Без срока';
const material=id=>model?.catalog.find(m=>m.id===id)?.title||({'orfogrammy':'Орфограммы в корне','slovarnye':'Словарные слова','slovarnye4':'Словарный квест · 4 класс'}[id]||id);
const student=id=>model?.students.find(s=>s.id===id)?.nickname||'—';
async function api(action,data,query=''){
 const r=await fetch('/api/education/'+action+query,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),credentials:'same-origin'});
 const out=await r.json().catch(()=>({error:'Сервис пока недоступен'}));
 if(!r.ok)throw Object.assign(Error(out.error||'Ошибка запроса'),{status:r.status});return out;
}
function say(s){notice.textContent=s;clearTimeout(timer);timer=setTimeout(()=>notice.textContent='',5500)}
async function action(button,fn){button.disabled=true;try{await fn()}catch(e){say(e.message)}finally{button.disabled=false}}
function gradeOptions(){return '<option value="">Выбери класс</option>'+Array.from({length:11},(_,i)=>'<option value="'+(i+1)+'">'+(i+1)+' класс</option>').join('')}
function identityFields(){return '<div class="grid"><div><label for="surname">Фамилия</label><input id="surname" name="surname" required maxlength="40" autocomplete="family-name"></div><div><label for="name">Имя</label><input id="name" name="name" required maxlength="40" autocomplete="given-name"></div><div><label for="grade">Класс</label><select id="grade" name="grade" required>'+gradeOptions()+'</select></div></div>'}
function login(message=''){
 logout.hidden=true;model=null;
 app.innerHTML='<section class="panel login"><h1>Личный кабинет</h1><p class="muted">Выбери, как хочешь войти.</p><div class="controls"><button id="teacher" class="'+(mode==='teacher'?'':'quiet')+'">Репетитор</button><button id="student" class="'+(mode==='student'?'':'quiet')+'">Ученик</button></div><form id="login">'+(mode==='teacher'?'<label for="credential">Пароль</label><input id="credential" name="password" type="password" autocomplete="current-password" required maxlength="256"><p class="muted">Только для Светланы Анатольевны</p>':identityFields()+'<p class="muted">Вводи свои данные. Результаты отправляются в журнал репетитора. В тестовой версии используй вымышленные данные.</p>')+'<button>Войти</button></form>'+(message?'<p class="notice">'+esc(message)+'</p>':'')+'</section>';
 for(const id of ['teacher','student'])document.querySelector('#'+id).onclick=()=>{mode=id;login(message)};
 document.querySelector('#login').onsubmit=e=>{e.preventDefault();const fields=Object.fromEntries(new FormData(e.currentTarget));action(e.currentTarget.querySelector('button'),async()=>{await api('login',{role:mode,...fields});page='overview';await refresh()})};
}
async function refresh(){if(practice){await renderFreeStart();return}try{model=await api('dashboard');logout.hidden=false;render()}catch(e){if(e.status===401||e.status===403)login();else login(e.message)}}
logout.onclick=()=>action(logout,async()=>{await api('logout',{});login()});
const teacherNav=[['overview','Обзор'],['students','Мои ученики'],['library','Мои материалы'],['materials','Домашние задания'],['written','Письменные работы'],['journal','Журнал'],['analytics','Статистика ошибок']];
function render(){
 if(model.role==='student'){renderStudent();return}
 app.innerHTML='<div class="hero"><p class="tag">Личный кабинет репетитора</p><h1>Светлана Анатольевна</h1><p>Ученики, домашние задания и результаты в одном месте.</p></div><nav class="nav" aria-label="Разделы">'+teacherNav.map(([id,name])=>'<button class="quiet" data-nav="'+id+'" '+(page===id?'aria-current="page"':'')+'>'+name+'</button>').join('')+'</nav><div id="content"></div>';
 app.querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>{page=b.dataset.nav;render()});
 const c=document.querySelector('#content');
 if(page==='overview'){
   const avg=model.results.length?Math.round(model.results.reduce((n,r)=>n+100*r.score/r.total,0)/model.results.length):0;
   c.innerHTML='<div class="grid">'+[['Активные ученики',model.students.filter(s=>s.active).length],['Назначено заданий',model.assignments.filter(a=>a.active).length],['Попыток выполнено',model.results.length],['Средний результат',model.results.length?avg+'%':'—']].map(([l,v])=>'<div class="tile"><div class="muted">'+l+'</div><div class="metric">'+v+'</div></div>').join('')+'</div><section class="panel"><h2>Последние результаты</h2>'+journal(model.results.slice(0,5))+'</section>';
 }
 if(page==='students'){
   c.innerHTML='<section class="panel"><h2>Добавить ученика</h2><p class="muted">Ученики также появятся здесь автоматически после входа. Пока используй вымышленные данные.</p><form id="create-student">'+identityFields()+'<button>Добавить ученика</button></form></section><section class="panel"><h2>Мои ученики</h2>'+(!model.students.length?'<p class="muted">Ученики пока не добавлены.</p>':'<div class="grid">'+model.students.map(s=>'<article class="tile"><h3>'+esc(s.nickname)+'</h3><p>'+s.grade+' класс · <span class="status">'+(s.active?'Доступ открыт':'Доступ закрыт')+'</span></p><div class="controls"><button class="quiet" data-id="'+s.id+'" data-op="'+(s.active?'disable':'enable')+'">'+(s.active?'Закрыть доступ':'Открыть доступ')+'</button></div></article>').join('')+'</div>')+'</section>';
   c.querySelector('#create-student').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);action(e.target.querySelector('button'),async()=>{await api('student',Object.fromEntries(f));await refresh();say('Ученик добавлен')})};
   c.querySelectorAll('[data-op]').forEach(b=>b.onclick=()=>action(b,async()=>{await api('access',{id:b.dataset.id,operation:b.dataset.op});await refresh()}));
 }
 if(page==='written'){mountWritten(c,model,say);return}
 if(page==='library'){mountLibrary(c,model.catalog,say);return}
 if(page==='materials'){
   c.innerHTML='<section class="panel"><h2>Библиотека тренажёров</h2><div class="grid">'+model.catalog.map(m=>'<article class="tile"><span class="tag">'+m.grade+' класс · '+esc(m.subject)+'</span><h3>'+esc(m.title)+'</h3><p>'+esc(m.description||m.total+' вопросов')+'</p><p class="muted">Автопроверка · журнал результатов</p></article>').join('')+'</div><h2>Назначить домашнее задание</h2>'+(!model.students.some(s=>s.active)?'<p>Сначала добавь ученика.</p>':'<form id="assign"><div class="grid"><div><label for="student-id">Ученик</label><select name="student_id" id="student-id">'+model.students.filter(s=>s.active).map(s=>'<option value="'+s.id+'">'+esc(s.nickname)+'</option>').join('')+'</select></div><div><label for="material">Тема</label><select id="material" name="material">'+model.catalog.map(m=>'<option value="'+m.id+'">'+esc(m.title)+'</option>').join('')+'</select></div><div><label for="due">Срок</label><input id="due" name="due_date" type="date"></div></div><label for="note">Заметка для репетитора (необязательно)</label><textarea id="note" name="note" maxlength="500" rows="2"></textarea><button>Выдать задание</button></form>')+'</section><section class="panel"><h2>Выданные задания</h2>'+(!model.assignments.length?'<p class="muted">Пока заданий нет.</p>':'<div class="grid">'+model.assignments.map(a=>'<article class="tile"><h3>'+esc(material(a.material))+'</h3><p>'+esc(student(a.student_id))+' · '+fmt(a.due_date)+'</p><p>'+esc(a.note)+'</p><button class="quiet" data-assign="'+a.id+'" data-active="'+!a.active+'">'+(a.active?'Закрыть доступ':'Открыть доступ')+'</button></article>').join('')+'</div>')+'</section>';
   const f=c.querySelector('#assign');if(f)f.onsubmit=e=>{e.preventDefault();action(f.querySelector('button'),async()=>{await api('assign',Object.fromEntries(new FormData(f)));say('Задание назначено');await refresh()})};
   c.querySelectorAll('[data-assign]').forEach(b=>b.onclick=()=>action(b,async()=>{await api('assignment-access',{id:b.dataset.assign,active:b.dataset.active==='true'});await refresh()}));
 }
 if(page==='journal'||page==='analytics'){
   c.innerHTML='<section class="panel"><h2>'+ (page==='journal'?'Журнал результатов':'Статистика ошибок')+'</h2><label for="filter">Ученик</label><select id="filter"><option value="">Все ученики</option>'+model.students.map(s=>'<option value="'+s.id+'" '+(filter===s.id?'selected':'')+'>'+esc(s.nickname)+'</option>').join('')+'</select><div id="report"></div></section>';
   const update=()=>{const rows=model.results.filter(r=>!filter||r.student_id===filter);c.querySelector('#report').innerHTML=page==='journal'?journal(rows):analytics(rows)};
   c.querySelector('#filter').onchange=e=>{filter=e.target.value;update()};update();
 }
}
function journal(rows){return !rows.length?'<p class="muted">Результатов пока нет.</p>':'<div class="tablewrap"><table><thead><tr><th>Дата</th><th>Ученик</th><th>Тема</th><th>Результат</th><th>Время</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+fmt(r.created_at)+'</td><td>'+esc(student(r.student_id))+'</td><td>'+esc(material(r.material))+(r.assignment_id===null?' <small>(самостоятельно)</small>':'')+'</td><td>'+r.score+' / '+r.total+' ('+Math.round(r.score/r.total*100)+'%)</td><td>'+Math.floor(r.duration_seconds/60)+' мин '+r.duration_seconds%60+' сек</td></tr>').join('')+'</tbody></table></div>'}
function analytics(rows){const counts={};for(const r of rows)for(const m of r.mistakes)counts[m.topic]=(counts[m.topic]||0)+1;return '<p>Попыток: '+rows.length+'</p>'+(!Object.keys(counts).length?'<p class="muted">Ошибок пока нет.</p>':Object.entries(counts).sort((a,b)=>b[1]-a[1]).map(([t,n])=>'<p><strong>'+esc(t)+'</strong>: '+n+' ошибок</p><progress value="'+n+'" max="'+Math.max(...Object.values(counts))+'"></progress>').join(''))}
function renderStudent(){
 app.innerHTML='<section class="hero"><h1>Привет, '+esc(model.nickname)+'!</h1><p>Выполняй задания. После проверки увидишь свой результат и объяснения.</p></section><section class="panel"><h2>Мои домашние задания</h2>'+(!model.assignments.some(a=>a.active)?'<p>Пока нет доступных заданий. Попроси Светлану Анатольевну назначить тебе задание.</p>':'<div class="grid">'+model.assignments.filter(a=>a.active).map(a=>'<article class="tile"><h3>'+esc(material(a.material))+'</h3><p>Срок: '+fmt(a.due_date)+'</p><button data-quiz="'+a.id+'">Начать</button></article>').join('')+'</div>')+'</section>';
 app.querySelectorAll('[data-quiz]').forEach(b=>b.onclick=()=>action(b,async()=>quiz(await api('quiz',undefined,'?assignment='+encodeURIComponent(b.dataset.quiz)))));
}
async function renderFreeStart(){
 logout.hidden=true;model=null;
 app.innerHTML='<section class="panel"><p>Загрузка тренажёра…</p></section>';
 try{
   const q=await api('free-quiz',undefined,'?material='+encodeURIComponent(practice));
   app.innerHTML='<section class="panel login"><h1>'+esc(q.material.title)+'</h1><p>'+esc(q.material.description||'')+'</p><form id="free-start">'+identityFields()+'<p class="muted">Укажи свои данные. После выполнения результат будет отправлен Светлане Анатольевне в закрытый журнал.</p><button>Начать</button></form></section>';
   document.querySelector('#free-start').onsubmit=e=>{e.preventDefault();quiz({...q,free:true,identity:Object.fromEntries(new FormData(e.currentTarget)),attempt_id:crypto.randomUUID()})};
 }catch(e){app.innerHTML='<section class="panel"><h1>Тренажёр недоступен</h1><p>'+esc(e.message)+'</p><button id="retry">Повторить</button></section>';document.querySelector('#retry').onclick=renderFreeStart}
}
function mistakes(r){return r.mistakes.length?'<ul>'+r.mistakes.map(m=>'<li><strong>'+esc(m.prompt)+'</strong><br>Твой ответ: '+esc(m.answer)+'; верно: '+esc(m.correct)+'. '+esc(m.hint)+'</li>').join('')+'</ul>':'<p class="ok">Все ответы верны!</p>'}
function quiz(q){
 const started=Date.now(),answers=Object.create(null),m=q.material,groups=[];
 for(const question of m.questions){const group=question.group??question.id;let entry=groups.find(g=>g.id===group);if(!entry){entry={id:group,questions:[]};groups.push(entry)}entry.questions.push(question)}
 let index=0;
 function draw(){
  const group=groups[index],first=group.questions[0],level=first.level||1;
  app.innerHTML='<section class="panel quiz-panel"><div class="quiz-top"><button class="quiet" id="back">К заданиям</button><span class="tag">'+esc(m.subject)+' · '+m.grade+' класс</span></div><h1>'+esc(m.title)+'</h1><p class="muted">'+esc(m.description||'')+'</p><div class="level-path">'+(m.levels||[]).map((name,i)=>'<div class="level-chip '+(i===level-1?'active':'')+'"><strong>Уровень '+(i+1)+'</strong><span>'+esc(name)+'</span></div>').join('')+'</div><div class="quiz-progress"><span>Задание '+(index+1)+' из '+groups.length+'</span><span>'+Math.round(index/groups.length*100)+'%</span></div><progress max="'+groups.length+'" value="'+index+'"></progress><h2 class="quiz-instruction">'+esc(first.instruction||'Ответь на вопрос')+'</h2><form id="quiz-step">'+group.questions.map(v=>{
   const prev=answers[v.id],art=illustrations[v.image],options=v.options||[];
   return '<fieldset class="question task-card">'+(v.context?'<p class="clue">'+esc(v.context)+'</p>':'')+'<legend class="sr-only">'+esc(v.topic)+'</legend><div class="task-layout '+(art?'with-art':'')+'">'+(art?'<div class="task-picture"><img src="'+esc(art)+'" alt="Иллюстрация к заданию"></div>':'')+'<div class="task-body"><p class="task-prompt">'+esc(v.prompt)+'</p>'+(options.length?'<div class="option-list">'+options.map(o=>'<label class="choice"><input '+(v.multiple?'type="checkbox"':'type="radio" required')+' name="'+esc(v.id)+'" value="'+esc(o)+'" '+((v.multiple?Array.isArray(prev)&&prev.includes(o):prev===o)?'checked':'')+'><span>'+esc(o)+'</span></label>').join('')+'</div>':'<label class="answer-label">Ответ<input required name="'+esc(v.id)+'" maxlength="200" autocomplete="off" spellcheck="false" autocapitalize="off" value="'+esc(prev||'')+'"></label>')+'</div></div></fieldset>';
  }).join('')+'<p class="muted">Ответы проверяются после завершения всех заданий.</p><div class="quiz-actions"><button type="button" class="quiet" id="previous" '+(index===0?'disabled':'')+'>Назад</button><button type="submit">'+(index===groups.length-1?'Проверить и отправить результат':'Далее')+'</button></div></form></section>';
  document.querySelector('#back').onclick=()=>{if(confirm('Вернуться к заданиям? Ответы в этой попытке не сохранятся.'))q.free?renderFreeStart():renderStudent()};
  const f=document.querySelector('#quiz-step');
  function capture(validate){
   const data=new FormData(f);
   for(const v of group.questions){
    const value=v.multiple?data.getAll(v.id):data.get(v.id);
    if(validate&&(v.multiple?value.length!==2:!String(value??'').trim())){say(v.multiple?'Выбери два ответа.':'Ответь на все вопросы.');return false}
    if(v.multiple?value.length:String(value??'').trim())answers[v.id]=value;
    else delete answers[v.id];
   }
   return true;
  }
  document.querySelector('#previous').onclick=()=>{capture(false);index--;draw();window.scrollTo(0,0)};
  f.onsubmit=e=>{e.preventDefault();if(!capture(true))return;if(index<groups.length-1){index++;draw();window.scrollTo(0,0);return}
   action(f.querySelector('[type=submit]'),async()=>{
    const seconds=Math.round((Date.now()-started)/1000);
    const r=q.free?await api('free-submit',{...q.identity,material:m.id,attempt_id:q.attempt_id,answers,seconds}):await api('submit',{assignment:q.assignment,answers,seconds});
    app.innerHTML='<section class="panel quiz-panel"><h1>Результат</h1><div class="result-score">'+r.score+' из '+r.total+'</div><p>Результат записан в журнал.</p><h2>Работа над ошибками</h2>'+mistakes(r)+'<button id="return">'+(q.free?'В начало':'В личный кабинет')+'</button></section>';
    document.querySelector('#return').onclick=refresh;window.scrollTo(0,0)
   })
  }
 }
 draw();window.scrollTo(0,0)
}

refresh();
