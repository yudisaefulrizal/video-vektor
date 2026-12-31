import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {readJson,writeJson} from '../lib/pipeline.mjs';
import {adoptLegacyScript,loadPreProduction} from '../lib/pre-production.mjs';
import {listSkills,resolveSkill} from '../lib/skills.mjs';
import {findProject,projectId,projectName,projectPaths,renameProject} from '../lib/project.mjs';
import {StudioStore} from '../lib/studio-store.mjs';

const naskah=[{audio_text:'Halo.',motion_description:'Layar.'}];
function temp(t){const root=mkdtempSync(path.join(os.tmpdir(),'video-pre-test-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return root;}

test('all pre-production skills and HDDEM are offered, Kurzgesagt by default',()=>{
 assert.deepEqual(listSkills().map(s=>s.id),['kokbisa','kurzgesagt','teded','markrober','veritasium','hddem']);
 assert.equal(resolveSkill().id,'kurzgesagt');assert.throws(()=>resolveSkill('tidak-ada'),/tidak ditemukan/);
});
test('pre-production output is validated; HDDEM keeps the input as title and prompt; old scripts are wrapped',t=>{
 const root=temp(t),file=path.join(root,'pra-produksi.json'),legacy=path.join(root,'naskah.json');
 writeJson(file,naskah);assert.throws(()=>loadPreProduction(file),/harus berupa objek/);
 writeJson(file,{judul:'Lain',prompt_thumbnail:'Lain',naskah});
 assert.equal(loadPreProduction(file,{skill:'kokbisa',theme:'Tema asli'}).judul,'Lain');
 assert.equal(loadPreProduction(file,{skill:'hddem',theme:'Tema asli'}).prompt_thumbnail,'Tema asli');
 rmSync(file);writeJson(legacy,naskah);
 assert(adoptLegacyScript({legacy,file,title:'Proyek lama'}));assert.deepEqual(readJson(file).naskah,naskah);
});
test('folders follow the generated title, avoid collisions, and the studio queue follows',t=>{
 const root=temp(t),p=projectPaths('tema-awal',root);
 mkdirSync(path.join(root,'hasil/aa-ka-judul-baru'),{recursive:true});
 mkdirSync(p.out,{recursive:true});writeFileSync(path.join(p.out,'video.mp4'),'x');
 const choice={style:'animasi-sederhana',skill:'kokbisa'};
 writeJson(p.metadata,{id:p.id,title:'Judul Baru',theme:'Tema awal',...choice});
 const store=new StudioStore({root,launch:()=>{}});
 const job=store.create({title:'Tema awal',audio:'nc-tts',...choice});
 const next=renameProject(p,'Judul Baru',choice);
 assert.equal(next.id,'aa-ka-judul-baru-2');assert(!existsSync(p.out)&&!existsSync(p.cache));
 assert.equal(readFileSync(path.join(next.out,'video.mp4'),'utf8'),'x');
 assert.equal(findProject('tema awal',choice,root),'aa-ka-judul-baru-2');
 store.applyRenames();assert.equal(job.projectId,'aa-ka-judul-baru-2');assert.equal(job.title,'Judul Baru');assert.equal(job.theme,'Tema awal');
 assert.equal(store.validateTitle('Tema awal',choice).projectId,'aa-ka-judul-baru-2');
});
test('one theme gets a separate project per style and skill',t=>{
 const root=temp(t),choice={style:'animasi-sederhana',skill:'kokbisa'};
 assert.equal(projectName('Kopi',choice),'aa-ka-kopi');
 assert.equal(projectName('Kopi',{style:'lowpoly-3d-terang',skill:'veritasium'}),'lg-vm-kopi');
 writeJson(projectPaths('aa-ka-kopi',root).metadata,{title:'Kopi',theme:'Kopi',...choice});
 assert.equal(projectId('kopi',choice,root),'aa-ka-kopi');
 assert.equal(projectId('Kopi',{...choice,skill:'teded'},root),'aa-td-kopi');
 // A different choice with the same code must not reuse the folder.
 assert.equal(projectId('Kopi',{...choice,skill:'kopiluwaka'},root),'aa-ka-kopi-2');
});
