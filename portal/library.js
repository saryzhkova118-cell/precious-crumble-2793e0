const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kinds={presentation:'Презентация',worksheet:'Рабочий лист',trainer:'Тренажёр',test:'Тест',game:'Игра',other:'Другой материал'};
const defaults=['Русский язык','Математика','Окружающий мир','Литературное чтение','Подготовка в профильные школы','Другое'];
const gradeLabel=g=>Number(g)===0?'Все классы':g+' класс';
const opt=(v,l)=>'<option value="'+esc(v)+'">'+esc(l)+'</option>';
const gradeOptions=()=>[0,1,2,3,4,5,6,7,8,9,10,11].map(g=>opt(g,gradeLabel(g))).join('');
const kindOptions=()=>Object.entries(kinds).map(([v,l])=>opt(v,l)).join('');
async function api(action,data){
 const r=await fetch('/api/library/'+action,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),credentials:'same-origin'});
 const out=await r.json().catch(()=>({error:'Каталог пока недоступен'}));if(!r.ok)throw Error(out.error||'Ошибка запроса');return out;
}
export async function mountLibrary(c,catalog,say){
 let items=[],editing=null,loaded=false;
 const builtin=catalog.map(m=>({...m,kind:'trainer',builtin:true,state:'ready',shared:true,archived:false}));
 c.innerHTML='<section class="panel library"><div class="library-heading"><div><h2>Мои материалы</h2><p class="muted">Презентации, рабочие листы, тренажёры и другие материалы.</p></div><button id="library-add" disabled>+ Добавить материал</button></div><div class="library-filters"><label>Предмет<select id="lib-subject"><option value="">Все предметы</option></select></label><label>Класс<select id="lib-grade"><option value="">Все классы</option>'+gradeOptions().replace(opt(0,'Все классы'),opt(0,'Для всех классов'))+'</select></label><label>Тип<select id="lib-kind"><option value="">Все типы</option>'+kindOptions()+'</select></label><label>Поиск по теме<input type="search" id="lib-search" placeholder="Например, дроби"></label></div><div class="controls"><button id="lib-reset" class="quiet">Сбросить фильтры</button><label class="library-check"><input id="lib-archive" type="checkbox"> Показать архив</label></div><p id="lib-status" class="muted" role="status">Загрузка каталога…</p><div id="lib-list"></div></section><section id="lib-editor" class="panel" hidden></section>';
 const $=s=>c.querySelector(s), subjects=()=>Array.from(new Set([...defaults,...builtin.map(x=>x.subject),...items.map(x=>x.subject)])).sort((a,b)=>a.localeCompare(b,'ru'));
 function render(){
  const old=$('#lib-subject').value;$('#lib-subject').innerHTML=opt('','Все предметы')+subjects().map(x=>opt(x,x)).join('');$('#lib-subject').value=old;
  const s=$('#lib-subject').value,g=$('#lib-grade').value,k=$('#lib-kind').value,q=$('#lib-search').value.trim().toLocaleLowerCase('ru'),archive=$('#lib-archive').checked;
  const rows=[...builtin,...items].filter(x=>x.archived===archive&&(!s||x.subject===s)&&(!g||String(x.grade)===g)&&(!k||x.kind===k)&&(!q||(x.title+' '+(x.description||'')).toLocaleLowerCase('ru').includes(q))).sort((a,b)=>a.subject.localeCompare(b.subject,'ru')||a.grade-b.grade||a.title.localeCompare(b.title,'ru'));
  const groups=new Map();for(const x of rows){const key=x.subject+' · '+gradeLabel(x.grade);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(x)}
  $('#lib-status').textContent=(loaded?'Материалов найдено: ':'Встроенных материалов найдено: ')+rows.length;
  const link=x=>x.builtin?'/portal/?practice='+encodeURIComponent(x.id):'/api/library/open?id='+encodeURIComponent(x.id);
  $('#lib-list').innerHTML=groups.size?[...groups].map(([key,rr])=>'<h3 class="library-group">'+esc(key)+'</h3><div class="grid">'+rr.map(x=>'<article class="tile library-tile"><div class="tag">'+esc(kinds[x.kind])+'</div><h3>'+esc(x.title)+'</h3>'+(x.description?'<p>'+esc(x.description)+'</p>':'')+(x.file_name?'<p class="muted">'+esc(x.file_name)+'</p>':'')+'<p class="muted">'+(x.builtin?'Автопроверка · журнал результатов':x.state!=='ready'?'Загрузка не завершена':x.shared?'Доступ по ссылке':'Только для репетитора')+'</p><div class="controls">'+(!x.archived&&x.state==='ready'?'<a class="lib-link" href="'+esc(link(x))+'" target="_blank" rel="noopener noreferrer">'+(x.source==='file'?'Скачать':'Открыть')+'</a>':'')+(!x.archived&&x.shared&&x.state==='ready'?'<button class="quiet" data-copy="'+esc(link(x))+'">Копировать ссылку</button>':'')+(!x.builtin?'<button class="quiet" data-edit="'+esc(x.id)+'">Изменить</button><button class="quiet" data-archive="'+esc(x.id)+'">'+(x.archived?'Восстановить':'В архив')+'</button>':'')+'</div></article>').join('')+'</div>').join(''):'<p class="muted">По выбранным условиям материалов нет.</p>';
  c.querySelectorAll('[data-copy]').forEach(b=>b.onclick=async()=>{try{await navigator.clipboard.writeText(new URL(b.dataset.copy,location.origin).href);say('Ссылка скопирована')}catch{say('Не удалось скопировать ссылку; открой материал и скопируй адрес')}}); 
  c.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editor(items.find(x=>x.id===b.dataset.edit)));
  c.querySelectorAll('[data-archive]').forEach(b=>b.onclick=async()=>{const x=items.find(x=>x.id===b.dataset.archive);if(!x)return;b.disabled=true;try{await api('archive',{id:x.id,archived:!x.archived});await reload();say(x.archived?'Материал восстановлен':'Материал перемещён в архив')}catch(e){say(e.message)}finally{b.disabled=false}});
 }
 async function reload(){const r=await api('list');items=r.items;loaded=true;render()}
 function editor(x=null){
  editing=x;const panel=$('#lib-editor');panel.hidden=false;
  panel.innerHTML='<h2>'+(x?'Изменить материал':'Добавить материал')+'</h2><form id="lib-form"><label>Название<input name="title" maxlength="200" required></label><div class="library-filters three"><label>Предмет<input name="subject" list="lib-subjects" maxlength="80" required><datalist id="lib-subjects">'+subjects().map(v=>opt(v,v)).join('')+'</datalist></label><label>Класс<select name="grade">'+gradeOptions()+'</select></label><label>Тип<select name="kind">'+kindOptions()+'</select></label></div><label>Краткое описание<textarea name="description" rows="2" maxlength="1000"></textarea></label>'+(!x?'<label>Как добавить<select name="source"><option value="file">Загрузить с компьютера</option><option value="link">Добавить ссылку</option></select></label>':'')+'<label id="lib-file">Файл (до 25 МБ)<input type="file" name="file" accept=".pdf,.pptx,.docx,.xlsx,.html,.zip,.png,.jpg,.jpeg"></label><label id="lib-link">Ссылка на материал<input type="url" name="link" placeholder="https://…"></label><p class="muted" id="lib-help"></p><label class="library-check"><input type="checkbox" name="shared"> Разрешить доступ по ссылке для ученика</label><p class="muted">По умолчанию материал доступен только тебе. Перед отправкой ссылки проверь, что она открывается у ученика.</p><div class="controls"><button type="submit">Сохранить</button><button type="button" class="quiet" id="lib-cancel">Отмена</button></div><p role="status" id="lib-progress"></p></form>';
  const f=$('#lib-form'), n=f.elements;
  n.title.value=x?.title||'';n.subject.value=x?.subject||$('#lib-subject').value||'Русский язык';n.grade.value=x?.grade??($('#lib-grade').value||'3');n.kind.value=x?.kind||'presentation';n.description.value=x?.description||'';n.shared.checked=!!x?.shared;n.link.value=x?.link||'';
  function toggle(){const source=x?.source||n.source.value;$('#lib-file').hidden=!!x||source!=='file';n.file.required=!x&&source==='file';$('#lib-link').hidden=source!=='link';n.link.required=source==='link';$('#lib-help').textContent=source==='file'?'Файлы DOCX, PPTX, PDF и другие скачиваются. HTML-файл также скачивается, но не запускается как тренажёр.':'Внешние тренажёры не отправляют результаты в журнал автоматически.'}
  if(n.source)n.source.onchange=toggle;toggle();$('#lib-cancel').onclick=()=>{panel.hidden=true;editing=null};
  panel.scrollIntoView({behavior:'smooth',block:'start'});n.title.focus({preventScroll:true});
  f.onsubmit=async e=>{e.preventDefault();const button=f.querySelector('[type=submit]');button.disabled=true;$('#lib-cancel').disabled=true;const progress=$('#lib-progress');
   const b={title:n.title.value,subject:n.subject.value,grade:Number(n.grade.value),kind:n.kind.value,description:n.description.value,shared:n.shared.checked,link:n.link.value};
   try{
    progress.textContent='Сохранение…';
    if(editing)await api('edit',{...b,id:editing.id});
    else if(n.source.value==='link')await api('prepare',{...b,source:'link'});
    else {const file=n.file.files[0];if(!file||file.size<1||file.size>25*1024*1024)throw Error('Выбери файл до 25 МБ');const r=await api('prepare',{...b,source:'file',file_name:file.name,size_bytes:file.size});progress.textContent='Загрузка файла…';const uploaded=await fetch(r.url,{method:'PUT',headers:{'Content-Type':r.mime},body:file});if(!uploaded.ok)throw Error('Не удалось загрузить файл. Попробуй добавить его заново.');await api('finish',{id:r.id})}
    panel.hidden=true;editing=null;await reload();$('#lib-archive').checked=false;$('#lib-search').value='';$('#lib-subject').value='';$('#lib-grade').value='';$('#lib-kind').value='';render();say('Материал сохранён');
   }catch(e){progress.textContent=e.message;try{await reload()}catch{}}finally{button.disabled=false;const cancel=$('#lib-cancel');if(cancel)cancel.disabled=false}
  };
 }
 for(const id of ['lib-subject','lib-grade','lib-kind','lib-archive'])$('#'+id).onchange=render;
 $('#lib-search').oninput=render;$('#lib-reset').onclick=()=>{for(const id of ['lib-subject','lib-grade','lib-kind','lib-search'])$('#'+id).value='';$('#lib-archive').checked=false;render()};
 $('#library-add').onclick=()=>editor();render();
 try{await reload();$('#library-add').disabled=false}catch(e){$('#lib-status').textContent='Дополнительные материалы не загрузились: '+e.message;const retry=document.createElement('button');retry.className='quiet';retry.textContent='Повторить';retry.onclick=async()=>{try{await reload();$('#library-add').disabled=false;retry.remove()}catch(e){say(e.message)}};$('#lib-status').after(retry)}
}
