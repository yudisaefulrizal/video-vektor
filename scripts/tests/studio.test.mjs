import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync,symlinkSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {once} from 'node:events';
import WebSocket from 'ws';
import {StudioStore} from '../lib/studio-store.mjs';
import {createStudioServer} from '../studio-server.mjs';
import {progressReporter} from '../lib/progress.mjs';
import {writeJson} from '../lib/pipeline.mjs';

function fixture(t,{maxAutoRetries=0}={}){
 const prevKey=process.env.apikey_elevenlabs,prevVoice=process.env.voiceId;
 process.env.apikey_elevenlabs='test-key';process.env.voiceId='test-voice';
 t.after(()=>{
  if(prevKey===undefined)delete process.env.apikey_elevenlabs;else process.env.apikey_elevenlabs=prevKey;
  if(prevVoice===undefined)delete process.env.voiceId;else process.env.voiceId=prevVoice;
 });
 const root=mkdtempSync(path.join(os.tmpdir(),'video-studio-test-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 let now=Date.parse('2026-11-03T03:00:00Z');const children=[];
 const launch=()=>{const child=new EventEmitter();child.pid=process.pid;child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.kill=()=>queueMicrotask(()=>child.emit('close',1,'SIGTERM'));children.push(child);return child;};
 const store=new StudioStore({root,launch,now:()=>now,maxAutoRetries});return {root,store,launch,children,setNow:value=>now=value};
}
test('schedules survive restart, run when due, and serialize production',t=>{
 const f=fixture(t),scheduledAt='2026-11-03T04:00:00Z';
 const a=f.store.create({title:'Cerita mesin uap',scheduledAt}),b=f.store.create({title:'Cerita tentang sungai',scheduledAt});
 assert.throws(()=>f.store.create({title:a.title}),/sudah ada/);
 const restored=new StudioStore({root:f.root,launch:f.launch,now:()=>Date.parse(scheduledAt)});
 assert.equal(restored.jobs.length,2);f.store.tick();assert.equal(f.children.length,0);
 restored.tick();assert.equal(f.children.length,1);assert.equal(restored.get(a.id).state,'running');restored.tick();assert.equal(f.children.length,1);
 f.children[0].emit('close',0);assert.equal(restored.get(a.id).state,'completed');restored.tick();assert.equal(f.children.length,2);assert.equal(restored.get(b.id).state,'running');
 f.children[1].emit('close',0);
});
test('schedule edits, cancellation, validation and retry preserve project identity',t=>{
 const f=fixture(t);
 assert.throws(()=>f.store.create({title:'ab'}),/3–200/);
 assert.throws(()=>f.store.create({title:'Judul video baru',scheduledAt:'not-a-date'}),/tidak valid/);
 assert.throws(()=>f.store.create({title:'Judul video baru',scheduledAt:'2020-01-01'}),/setelah/);
 const job=f.store.create({title:'Judul video baru',scheduledAt:'2026-12-01T02:00:00Z'});
 f.store.update(job.id,{scheduledAt:null});assert.equal(job.state,'queued');f.store.tick();
 assert.throws(()=>f.store.cancel(job.id),/sudah berjalan/);
 f.children[0].stderr.emit('data',Buffer.from('TTS tidak tersedia'));f.children[0].emit('close',1);
 assert.equal(job.state,'failed');assert.match(job.error,/TTS tidak tersedia/);
 f.store.retry(job.id);assert.equal(job.projectId,'hs-kt-judul-video-baru');assert.equal(job.state,'queued');
 f.store.cancel(job.id);assert.equal(job.state,'cancelled');
});
test('external pipeline lock prevents overlapping work and stale jobs can resume',t=>{
 const f=fixture(t),job=f.store.create({title:'Cerita lingkungan hidup'}),lock=path.join(f.root,'.cache/video-pipeline/pipeline.lock');
 writeJson(lock,{pid:process.pid});f.store.tick();assert.equal(f.children.length,0);rmSync(lock);f.store.tick();assert.equal(f.children.length,1);
 f.children[0].emit('close',1);job.state='running';job.pid=99999999;f.store.save();
 const recovered=new StudioStore({root:f.root,launch:f.launch,maxAutoRetries:0});recovered.tick();assert.equal(recovered.get(job.id).state,'failed');recovered.retry(job.id);assert.equal(recovered.get(job.id).state,'queued');
});
test('pipeline status reports real frames and preserves the current step on failure',t=>{
 const f=fixture(t),cache=path.join(f.root,'.cache/video-pipeline/projects/mesin-uap');
 const report=progressReporter({id:'mesin-uap',cache},'Mesin uap');report(5,'Render',{render:{completed:200,total:1000}});
 assert.deepEqual(f.store.progress('mesin-uap').render,{completed:200,total:1000});
 report(undefined,'Render terhenti',{state:'failed'});assert.equal(f.store.progress('mesin-uap').step,5);assert.equal(f.store.progress('mesin-uap').state,'failed');
});
test('job details retain renderer output alongside an owned generic status after restart',t=>{
 const f=fixture(t),job=f.store.create({title:'Sejarah beras Indonesia'});f.store.tick();
 const cache=path.join(f.root,'.cache/video-pipeline/projects',job.projectId);
 const report=progressReporter({id:job.projectId,cache},job.title);
 report(5,'node failed (1). Data proyek tetap tersimpan.',{state:'failed'});
 f.children[0].stderr.emit('data',Buffer.from('Renderer gagal pada frame 1230: WebGL context lost\n'));
 f.children[0].emit('close',1);
 assert.equal(job.state,'failed');assert.match(job.error,/node failed/);assert.match(job.error,/WebGL context lost/);
 const restored=new StudioStore({root:f.root,launch:f.launch});assert.match(restored.get(job.id).error,/WebGL context lost/);
});
test('unexpected process signals retain captured diagnostics in job details',t=>{
 const f=fixture(t),job=f.store.create({title:'Render terputus mendadak'});f.store.tick();
 f.children[0].stderr.emit('data',Buffer.from('Chrome gagal mengambil frame\n'));
 f.children[0].emit('close',null,'SIGTERM');
 assert.equal(job.state,'failed');assert.match(job.error,/SIGTERM/);assert.match(job.error,/Chrome gagal mengambil frame/);
});
test('render progress cannot displace the failure status in persisted job details',t=>{
 const f=fixture(t),job=f.store.create({title:'Render dengan banyak progres'});f.store.tick();
 const cache=path.join(f.root,'.cache/video-pipeline/projects',job.projectId);
 const report=progressReporter({id:job.projectId,cache},job.title);
 report(5,'node failed (1). Data proyek tetap tersimpan.',{state:'failed'});
 f.children[0].stderr.emit('data',Buffer.from('Browser menerima SIGTERM\n'));
 for(let i=1500;i<=1749;i++)f.children[0].stdout.emit('data',Buffer.from(`Rendered ${i}/2448, time remaining: 1m 41s\n`));
 f.children[0].emit('close',1);
 assert.match(job.error,/node failed \(1\)/);assert.match(job.error,/Browser menerima SIGTERM/);assert.match(job.error,/Rendered 1749\/2448/);assert(job.error.length<250);
});
test('HTTP API persists schedules, rejects foreign origins, and serves seekable final files only',async t=>{
 const f=fixture(t),app=createStudioServer({root:f.root,store:f.store,startScheduler:false});
 app.server.listen(0,'127.0.0.1');await once(app.server,'listening');t.after(()=>app.close());
 const base=`http://127.0.0.1:${app.server.address().port}`;
 const request=(route,method='GET',data,headers={})=>fetch(base+route,{method,headers:{...(data===undefined?{}:{'Content-Type':'application/json'}),...headers},body:data===undefined?undefined:JSON.stringify(data)});
 let response=await request('/api/jobs','POST',{title:'Video terjadwal API',scheduledAt:'2099-01-01T02:00:00Z'});assert.equal(response.status,201);const {job}=await response.json();
 response=await request(`/api/jobs/${job.id}`,'PATCH',{scheduledAt:'2099-01-02T02:00:00Z'});assert.equal(response.status,200);
 response=await request('/api/jobs','POST',{title:'Video tidak diizinkan'},{Origin:'https://example.com'});assert.equal(response.status,403);
 response=await request('/api/jobs','POST',{title:'ab'});assert.equal(response.status,400);
 response=await request(`/api/jobs/${job.id}`,'DELETE',{});assert.equal(response.status,200);assert.equal(f.store.get(job.id).state,'cancelled');
 const folder=path.join(f.root,'hasil','contoh-video');mkdirSync(folder,{recursive:true});writeFileSync(path.join(folder,'video.mp4'),'0123456789');
 response=await request('/media/contoh-video/video.mp4','GET',undefined,{Range:'bytes=2-5'});assert.equal(response.status,206);assert.equal(await response.text(),'2345');assert.equal(response.headers.get('content-range'),'bytes 2-5/10');
 response=await request('/media/contoh-video/video.mp4','HEAD');assert.equal(response.headers.get('content-length'),'10');
 response=await request('/media/contoh-video/video.mp4','GET',undefined,{Range:'bytes=99-100'});assert.equal(response.status,416);
 response=await request('/media/contoh-video/secret.txt');assert.equal(response.status,404);
 symlinkSync(path.join(f.root,'package.json'),path.join(folder,'naskah.json'));response=await request('/media/contoh-video/naskah.json');assert.equal(response.status,404);
 const socket=new WebSocket(base.replace('http:','ws:')+'/api/socket');
 const [message]=await once(socket,'message');assert.equal(JSON.parse(message.toString()).type,'state');socket.close();await once(socket,'close');
});

test('failed jobs auto-retry once by default and stop after the second failure',t=>{
 const f=fixture(t,{maxAutoRetries:1});
 const job=f.store.create({title:'Cerita auto lanjutkan'});
 f.store.tick();assert.equal(f.children.length,1);assert.equal(job.autoRetries,0);
 f.children[0].stderr.emit('data',Buffer.from('Error pertama'));f.children[0].emit('close',1);
 assert.equal(job.state,'queued');assert.equal(job.autoRetries,1);assert.match(job.error,/Error pertama/);
 f.store.tick();assert.equal(f.children.length,2);assert.equal(job.state,'running');
 f.children[1].stderr.emit('data',Buffer.from('Error kedua'));f.children[1].emit('close',1);
 assert.equal(job.state,'failed');assert.equal(job.autoRetries,1);assert.match(job.error,/Error kedua/);
 f.store.retry(job.id);assert.equal(job.autoRetries,0);assert.equal(job.state,'queued');
});

test('public domain stays hidden until the minute-based entry path opens a session',async t=>{
 const f=fixture(t);let minute=41;
 const app=createStudioServer({root:f.root,store:f.store,startScheduler:false,publicHosts:['vektor.nuscode.id'],entryPrefix:'nuscode',now:()=>new Date(2026,10,9,10,minute)});
 app.server.listen(0,'127.0.0.1');await once(app.server,'listening');t.after(()=>app.close());
 const get=(route,headers={})=>new Promise((resolve,reject)=>http.get({host:'127.0.0.1',port:app.server.address().port,path:route,headers:{Host:'vektor.nuscode.id',...headers}},res=>{res.resume();resolve(res);}).on('error',reject));
 assert.equal((await get('/api/state')).statusCode,404);
 assert.equal((await get('/')).statusCode,404);
 assert.equal((await get('/nuscode40')).statusCode,404);
 const entry=await get('/nuscode41');assert.equal(entry.statusCode,303);assert.equal(entry.headers.location,'/');
 const cookie=entry.headers['set-cookie'][0];assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);assert.match(cookie,/SameSite=Strict/);
 minute=42;const session=cookie.split(';')[0];
 assert.equal((await get('/api/state',{Cookie:session,Origin:'https://vektor.nuscode.id'})).statusCode,200);
 assert.equal((await get('/api/state',{Cookie:'vv_session='+'0'.repeat(64)})).statusCode,404);
 assert.equal((await get('/api/state',{Cookie:session,Origin:'http://vektor.nuscode.id'})).statusCode,403);
 assert.equal((await get('/api/state',{Host:'evil.example.com',Cookie:session})).statusCode,403);
 assert.equal((await get('/api/state',{Host:'localhost'})).statusCode,200);
 for(const wrong of [1,2,3,4,5])assert.equal((await get(`/nuscode${wrong}`,{'CF-Connecting-IP':'203.0.113.9'})).statusCode,404);
 assert.equal((await get('/nuscode42',{'CF-Connecting-IP':'203.0.113.9'})).statusCode,404);
 assert.equal((await get('/nuscode42',{'CF-Connecting-IP':'203.0.113.10'})).statusCode,303);
});

test('queue pauses starting new jobs when more than 3 jobs fail and resumes after recovery',t=>{
 const f=fixture(t,{maxAutoRetries:0});
 for(let i=1;i<=4;i++){
  const job=f.store.create({title:`Proyek gagal nomor ${i}`});
  f.store.tick();
  f.children.at(-1).emit('close',1);
  assert.equal(f.store.get(job.id).state,'failed');
 }
 assert.equal(f.store.failedJobCount(),4);
 assert.equal(f.store.isQueuePaused(),true);
 const pendingJob=f.store.create({title:'Proyek menunggu saat jeda'});
 f.store.tick();
 assert.equal(f.children.length,4);
 assert.equal(f.store.get(pendingJob.id).state,'queued');
 // Recovering one failed job brings count down to 3 (<= limit) and resumes
 f.store.retry(f.store.jobs[0].id);
 assert.equal(f.store.failedJobCount(),3);
 assert.equal(f.store.isQueuePaused(),false);
 f.store.tick();
 assert.equal(f.children.length,5);
});

test('paused queue auto-retries exactly 1 failed job every 1 hour regardless of result',t=>{
 const f=fixture(t,{maxAutoRetries:1});
 const t0=Date.parse('2026-11-03T03:00:00Z');
 f.setNow(t0);
 for(let i=1;i<=4;i++){
  f.store.create({title:`Proyek probe gagal ${i}`});
  f.store.tick();
  f.children.at(-1).emit('close',1);
  // maxAutoRetries=1 triggers one immediate retry before failing permanently
  f.store.tick();
  f.children.at(-1).emit('close',1);
 }
 assert.equal(f.store.failedJobCount(),4);
 assert.equal(f.store.isQueuePaused(),true);
 const beforeProbe=f.children.length;
 // After 30 minutes: still paused, no probe yet
 f.setNow(t0+30*60e3);
 f.store.tick();
 assert.equal(f.children.length,beforeProbe);
 // After 1 hour: retries exactly 1 failed job (oldest first)
 f.setNow(t0+1*3600e3);
 f.store.tick();
 assert.equal(f.children.length,beforeProbe+1);
 // Even if it fails, it does NOT auto-retry immediately and next probe waits another 1 hour
 f.children.at(-1).emit('close',1);
 f.store.tick();
 assert.equal(f.children.length,beforeProbe+1);
 // After +30 minutes (total 1.5h): still waiting
 f.setNow(t0+90*60e3);
 f.store.tick();
 assert.equal(f.children.length,beforeProbe+1);
 // After +1 hour (total 2h): retries the next 1 failed job
 f.setNow(t0+2*3600e3);
 f.store.tick();
 assert.equal(f.children.length,beforeProbe+2);
 // If it succeeds, next probe still waits 1 hour
 f.children.at(-1).emit('close',0);
 assert.equal(f.store.failedJobCount(),3);
 assert.equal(f.store.isQueuePaused(),false);
});

test('manual retry runs immediately even when queue is paused due to >3 failures',t=>{
 const f=fixture(t,{maxAutoRetries:0});
 for(let i=1;i<=4;i++){
  f.store.create({title:`Proyek manual retry ${i}`});
  f.store.tick();
  f.children.at(-1).emit('close',1);
 }
 assert.equal(f.store.failedJobCount(),4);
 assert.equal(f.store.isQueuePaused(),true);
 const target=f.store.jobs[0];
 f.store.retry(target.id);
 f.store.tick();
 assert.equal(f.children.length,5);
 assert.equal(f.store.get(target.id).state,'running');
 f.children.at(-1).emit('close',0);
 assert.equal(f.store.get(target.id).state,'completed');
});
