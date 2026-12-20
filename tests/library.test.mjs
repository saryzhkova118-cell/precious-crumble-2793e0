import test from 'node:test';
import assert from 'node:assert/strict';
import { handleLibrary, createStorage } from '../netlify/functions/library.mjs';
const origin='https://example.netlify.app';
const cookie='edu_session='+'a'.repeat(43), studentCookie='edu_session='+'b'.repeat(43);
import { digest } from '../server/core.mjs';
function setup(){
 const items=[],sessions=[{token_hash:digest('a'.repeat(43)),role:'teacher'},{token_hash:digest('b'.repeat(43)),role:'student'}];
 const db={list:async(t,q)=>(t==='edu_sessions'?sessions:items).filter(x=>Object.entries(q).every(([k,v])=>!String(v).startsWith('eq.')||String(x[k])===v.slice(3))),insert:async(t,b)=>{items.push({...b,archived:false});return [b]},update:async(t,q,b)=>{Object.assign(items.find(x=>'eq.'+x.id===q.id),b)}};
 let size=0; const storage={prepare:async p=>'https://storage.example/'+p, size:async()=>size, download:async(p,n)=>'https://storage.example/'+p+'?download='+encodeURIComponent(n)};
 const invoke=(action,body,auth=cookie,query='',requestOrigin=origin)=>handleLibrary(new Request(origin+'/api/library/'+action+query,{method:body===undefined?'GET':'POST',headers:{cookie:auth,origin:requestOrigin,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),{params:{action}},db,storage);
 return {items,invoke,setSize:v=>size=v};
}
const base={title:'Дроби',subject:'Математика',grade:5,kind:'presentation',description:'',shared:false};
test('teacher catalog preserves private links and permits explicitly shared links only', async()=>{
 const {invoke}=setup();
 assert.equal((await invoke('list',undefined,'')).status,403);
 assert.equal((await invoke('prepare',{...base,source:'link',link:'https://example.org'},studentCookie)).status,403);
 assert.equal((await invoke('prepare',{...base,source:'link',link:'https://example.org'},cookie,'','https://other.example')).status,403);
 assert.equal((await invoke('prepare',{...base,source:'link',link:'javascript:alert(1)'})).status,400);
 const added=await (await invoke('prepare',{...base,source:'link',link:'https://example.org/deck'})).json();
 const query='?id='+added.id;
 assert.equal((await invoke('open',undefined,'',query)).status,404);
 assert.equal((await invoke('open',undefined,cookie,query)).status,302);
 await invoke('edit',{...base,id:added.id,shared:true,link:'https://example.org/deck'});
 assert.equal((await invoke('open',undefined,'',query)).headers.get('location'),'https://example.org/deck');
 await invoke('archive',{id:added.id,archived:true});
 assert.equal((await invoke('open',undefined,'',query)).status,404);
 await invoke('archive',{id:added.id,archived:false});
 assert.equal((await invoke('open',undefined,'',query)).status,302);
});
test('a shared file is inaccessible before verified upload, then downloadable', async()=>{
 const {invoke,setSize}=setup();
 assert.equal((await invoke('prepare',{...base,source:'file',file_name:'test.exe',size_bytes:100})).status,400);
 const r=await (await invoke('prepare',{...base,shared:true,source:'file',file_name:'Лист.pdf',size_bytes:100})).json();
 assert.equal(r.mime,'application/pdf');
 assert.equal((await invoke('open',undefined,'','?id='+r.id)).status,404);
 assert.equal((await invoke('finish',{id:r.id})).status,400);
 setSize(100);
 assert.equal((await invoke('finish',{id:r.id})).status,200);
 const response=await invoke('open',undefined,'','?id='+r.id);
 assert.equal(response.status,302);assert.match(response.headers.get('location'),/download=/);
});
test('Storage client resolves signed URLs without exposing the secret',async()=>{
 const requests=[];
 const storage=createStorage('https://abc.supabase.co','sb_secret_test',async(url,init)=>{
  requests.push({url,init});
  const result=url.includes('/bucket/')?{public:false}:url.includes('/upload/sign/')?{url:'/object/upload/sign/edu-teacher-materials/test.pdf?token=signed'}:{signedURL:'/object/sign/edu-teacher-materials/test.pdf?token=signed'};
  return new Response(JSON.stringify(result),{status:200})
 });
 assert.equal(await storage.prepare('test.pdf'),'https://abc.supabase.co/storage/v1/object/upload/sign/edu-teacher-materials/test.pdf?token=signed');
 const down=await storage.download('test.pdf','Тест.pdf');
 assert.equal(new URL(down).searchParams.get('download'),'Тест.pdf');
 assert.equal(new URL(down).searchParams.has('apikey'),false);
 assert.equal(JSON.parse(requests.at(-1).init.body).expiresIn,300);
});
