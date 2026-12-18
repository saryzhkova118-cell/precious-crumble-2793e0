import { cp, mkdir, readdir, rm } from 'node:fs/promises';
await rm('dist',{recursive:true,force:true});
await mkdir('dist',{recursive:true});
for(const f of await readdir('.',{withFileTypes:true}))if(f.isFile()&&f.name.endsWith('.html'))await cp(f.name,'dist/'+f.name);
await cp('portal','dist/portal',{recursive:true});
