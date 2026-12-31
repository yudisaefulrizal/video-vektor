import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {existsSync,lstatSync,readFileSync,readdirSync,rmSync,statSync} from 'node:fs';
import path from 'node:path';
import {ROOT,DOWNLOAD_FILES,acquireLock,paths,readJson,writeJson} from './pipeline.mjs';
import {listSkills,resolveSkill,DEFAULT_SKILL} from './skills.mjs';
import {projectId as findOrNameProject,belongsTo} from './project.mjs';
import {signalProcessTree,waitForProcesses} from './process-tree.mjs';
import {failureDetails} from './process-output.mjs';
import {AGENTS,DEFAULT_AGENT,resolveAgent} from './agent-session.mjs';
import {pilihSuara,pengaturan} from './elevenlabs.mjs';
import {DEFAULT_STYLE,listStyles,resolveStyle} from './styles.mjs';
import {DEFAULT_RESOLUTION,RESOLUTIONS,resolveResolution} from './media.mjs';
import {pruneProjectAssets} from './prune-assets.mjs';
import {commitDataAudio} from './commit-audio.mjs';
import {openStudioDb,studioDbPath,withTransaction} from './studio-db.mjs';

const strOrNull=v=>(v===undefined||v===null)?null:String(v);
const intOrNull=v=>(v===undefined||v===null||!Number.isFinite(Number(v)))?null:Math.trunc(Number(v));
const numOrZero=v=>{const n=Number(v??0);return Number.isFinite(n)?n:0;};
const rowToJob=row=>{
 const job={
  id:row.id,
  ...(row.kind!==null?{kind:row.kind}:{}),
  title:row.title,
  ...(row.theme!==null?{theme:row.theme}:{}),
  projectId:row.project_id,
  notes:row.notes??'',
  timeoutSeconds:row.timeout_seconds??0,
  ...(row.agent!==null?{agent:row.agent}:{}),
  ...(row.audio!==null?{audio:row.audio}:{}),
  ...(row.resolution!==null?{resolution:row.resolution}:{}),
  ...(row.style!==null?{style:row.style}:{}),
  ...(row.skill!==null?{skill:row.skill}:{}),
  scheduledAt:row.scheduled_at??null,
  state:row.state,
  createdAt:row.created_at,
  startedAt:row.started_at??null,
  finishedAt:row.finished_at??null,
  pid:row.pid??null,
  error:row.error??null,
  ...(row.stop_requested?{stopRequested:true}:{}),
  autoRetries:row.auto_retries??0
 };
 return job;
};
const mtimeOf=file=>{try{return statSync(file).mtimeMs;}catch{return -1;}};

export const STEPS=['Folder proyek','Pra-produksi','Narasi','Visual & animasi','Thumbnail','Render video','Gabungkan audio','Simpan & bersihkan'];
export const MAX_FAILED_JOBS=3;
export const AUTO_RETRY_INTERVAL_MS=1*3600e3;
const FAILED_STATES=new Set(['failed','interrupted','timed_out']);
const isActive=job=>['running','stopping'].includes(job.state);
const pending=job=>['queued','scheduled'].includes(job.state);
const read=(file,fallback=null)=>{try{return readJson(file);}catch{return fallback;}};
export const isAlive=pid=>{if(!Number.isInteger(pid)||pid<=0)return false;try{process.kill(pid,0);return true;}catch(error){return error.code!=='ESRCH';}};
export class StudioError extends Error{constructor(message,status=400){super(message);this.status=status;}}

export class StudioStore{
 constructor({root=ROOT,db,now=Date.now,launch,maxAutoRetries=1,maxFailedJobs=MAX_FAILED_JOBS,autoRetryIntervalMs=AUTO_RETRY_INTERVAL_MS}={}){
  this.root=root;this.now=now;this.maxAutoRetries=maxAutoRetries;this.maxFailedJobs=maxFailedJobs;this.autoRetryIntervalMs=autoRetryIntervalMs;this.base=path.join(root,'.cache/video-pipeline');
  this.file=studioDbPath(root);
  this._ownsDb=!db;
  this.db=db??openStudioDb(root);
  this._upsertJobStmt=this.db.prepare(`
   INSERT OR REPLACE INTO jobs (
    id, seq, kind, title, theme, project_id, notes, timeout_seconds,
    agent, audio, resolution, style, skill, scheduled_at, state,
    created_at, started_at, finished_at, pid, error, stop_requested, auto_retries
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  this._deleteProjectJobsStmt=this.db.prepare('DELETE FROM jobs WHERE project_id = ?');
  this._getMetaStmt=this.db.prepare('SELECT value FROM meta WHERE key = ?');
  this._setMetaStmt=this.db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)');
  this._delMetaStmt=this.db.prepare('DELETE FROM meta WHERE key = ?');
  this.jobs=this.db.prepare('SELECT * FROM jobs ORDER BY seq ASC').all().map(rowToJob);
  this._resultsCache=new Map();
  this.launch=launch??(job=>spawn(process.execPath,[...(job.kind==='upgrade'?[path.join(ROOT,'scripts/upgrade-audio.mjs'),'--project',job.projectId]:[path.join(ROOT,'scripts/video.mjs'),'--title',job.title,'--id',job.projectId,'--timeout',String(job.timeoutSeconds??0),...(job.agent?['--agent',job.agent]:[]),...(job.style?['--style',job.style]:[]),...(job.skill?['--skill',job.skill]:[]),...(job.audio?['--audio',job.audio]:[]),...(job.resolution?['--resolution',job.resolution]:[]),...(job.notes?['--notes',job.notes]:[])])],{cwd:root,env:{...process.env,PIPELINE_JOB_ID:job.id},stdio:['ignore','pipe','pipe'],detached:false}));
  this.closing=false;this.child=null;this.deleting=new Set();
 }
 _getMeta(key){try{return this._getMetaStmt.get(key)?.value??null;}catch{return null;}}
 _setMeta(key,value){try{if(value===null||value===undefined)this._delMetaStmt.run(key);else this._setMetaStmt.run(key,String(value));}catch{}}
 _manualRetryIds(){
  try{const raw=this._getMeta('manual_retry_ids');const arr=raw?JSON.parse(raw):[];return Array.isArray(arr)?arr.map(String):[];}catch{return [];}
 }
 _addManualRetryId(id){
  const ids=this._manualRetryIds();
  if(!ids.includes(id)){ids.push(id);this._setMeta('manual_retry_ids',JSON.stringify(ids));}
 }
 _removeManualRetryId(id){
  const ids=this._manualRetryIds();
  const next=ids.filter(x=>x!==id);
  if(next.length!==ids.length)this._setMeta('manual_retry_ids',next.length?JSON.stringify(next):null);
 }
 pickManualRetryJob(){
  const ids=this._manualRetryIds();
  if(!ids.length)return null;
  const keep=[];let chosen=null;
  for(const id of ids){
   const job=this.jobs.find(j=>j.id===id);
   if(!job||!pending(job))continue;
   keep.push(id);
   if(!chosen&&(!job.scheduledAt||Date.parse(job.scheduledAt)<=this.now()))chosen=job;
  }
  if(keep.length!==ids.length)this._setMeta('manual_retry_ids',keep.length?JSON.stringify(keep):null);
  return chosen;
 }
 lastFailedRetryMs(){
  const saved=this._getMeta('last_failed_retry_at');
  if(saved){const ms=Date.parse(saved);if(Number.isFinite(ms))return ms;}
  let latest=0;
  for(const job of this.jobs){
   if(!FAILED_STATES.has(job.state))continue;
   const ms=Date.parse(job.finishedAt??job.createdAt??'');
   if(Number.isFinite(ms)&&ms>latest)latest=ms;
  }
  return latest;
 }
 nextAutoRetryAt(){
  if(!this.isQueuePaused()||!(this.autoRetryIntervalMs>0))return null;
  const last=this.lastFailedRetryMs();
  const next=last>0?last+this.autoRetryIntervalMs:this.now()+this.autoRetryIntervalMs;
  return new Date(Math.max(next,this.now())).toISOString();
 }
 pickFailedRetryJob(){
  if(!this.isQueuePaused()||!(this.autoRetryIntervalMs>0))return null;
  const activeProbeId=this._getMeta('active_probe_job_id');
  if(activeProbeId){
   const probe=this.jobs.find(j=>j.id===activeProbeId);
   if(probe&&pending(probe))return probe;
   this._setMeta('active_probe_job_id',null);
  }
  const now=this.now();
  const last=this.lastFailedRetryMs();
  if(last>0&&now-last<this.autoRetryIntervalMs)return null;
  const candidate=this.jobs
   .filter(j=>FAILED_STATES.has(j.state)&&!this.deleting.has(j.projectId)&&!this.jobs.some(o=>o.id!==j.id&&o.projectId===j.projectId&&(pending(o)||isActive(o))))
   .sort((a,b)=>(Date.parse(a.finishedAt??a.createdAt??0)||0)-(Date.parse(b.finishedAt??b.createdAt??0)||0))[0];
  if(!candidate)return null;
  Object.assign(candidate,{state:'queued',scheduledAt:null,startedAt:null,finishedAt:null,pid:null,error:null,stopRequested:false,autoRetries:this.maxAutoRetries});
  this.saveJob(candidate);
  this._setMeta('last_failed_retry_at',new Date(now).toISOString());
  this._setMeta('active_probe_job_id',candidate.id);
  return candidate;
 }
 _writeJobRow(job,seq){
  this._upsertJobStmt.run(
   String(job.id),
   seq,
   strOrNull(job.kind),
   String(job.title??''),
   strOrNull(job.theme),
   String(job.projectId??''),
   String(job.notes??''),
   numOrZero(job.timeoutSeconds),
   strOrNull(job.agent),
   strOrNull(job.audio),
   strOrNull(job.resolution),
   strOrNull(job.style),
   strOrNull(job.skill),
   strOrNull(job.scheduledAt),
   String(job.state??'queued'),
   String(job.createdAt??new Date(this.now()).toISOString()),
   strOrNull(job.startedAt),
   strOrNull(job.finishedAt),
   intOrNull(job.pid),
   strOrNull(job.error),
   job.stopRequested?1:0,
   intOrNull(job.autoRetries)??0
  );
 }
 saveJob(job){
  const seq=this.jobs.indexOf(job);
  if(seq<0){this.save();return;}
  this._writeJobRow(job,seq);
 }
 deleteProjectJobs(projectId){
  this._deleteProjectJobsStmt.run(projectId);
 }
 save(){
  withTransaction(this.db,()=>{
   const keep=new Set(this.jobs.map(job=>String(job.id)));
   const existing=this.db.prepare('SELECT id FROM jobs').all();
   const del=this.db.prepare('DELETE FROM jobs WHERE id = ?');
   for(const row of existing)if(!keep.has(row.id))del.run(row.id);
   this.jobs.forEach((job,seq)=>this._writeJobRow(job,seq));
  });
 }
 invalidateResults(projectId){
  if(projectId)this._resultsCache.delete(projectId);
  else this._resultsCache.clear();
 }
 progress(projectId){return read(path.join(this.base,'projects',projectId,'status.json'));}
 locked(){const lock=read(path.join(this.base,'pipeline.lock'));return lock&&isAlive(lock.pid)?lock:null;}
 validateTitle(value,choice){
  if(typeof value!=='string')throw new StudioError('Masukkan judul video.');
  const title=value.trim().replace(/\s+/g,' ');
  if(title.length<3||title.length>200)throw new StudioError('Tema harus berisi 3–200 karakter.');
  let projectId;try{projectId=findOrNameProject(title,choice,this.root);}catch(error){throw new StudioError(error.message);}
  if(this.deleting.has(projectId))throw new StudioError('Proyek sedang dihapus. Tunggu hingga selesai.',409);
  const metadata=read(path.join(this.base,'projects',projectId,'project.json'));
  if(!belongsTo(metadata,title))throw new StudioError('Judul ini menghasilkan nama folder yang sudah digunakan. Pilih judul yang lebih spesifik.',409);
  return {title,projectId};
 }
 schedule(value){
  if(value===null||value===undefined||value==='')return null;
  if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))throw new StudioError('Tanggal dan waktu jadwal tidak valid.');
  const time=Date.parse(value);if(time<=this.now())throw new StudioError('Pilih jadwal setelah waktu sekarang.');
  return new Date(time).toISOString();
 }
 notes(value){const text=String(value??'').trim();if(text.length>2000)throw new StudioError('Catatan maksimal 2000 karakter.');return text;}
 timeout(value){const seconds=Number(value??0);if(!Number.isFinite(seconds)||seconds<0)throw new StudioError('Timeout harus angka positif atau 0 untuk tanpa batas.');return seconds;}
 controlFile(projectId){return path.join(this.base,'projects',projectId,'control.json');}
 agent(value){try{return resolveAgent(value);}catch(error){throw new StudioError(error.message);}}
 style(value){try{return resolveStyle(value);}catch(error){throw new StudioError(error.message);}}
 skill(value){try{return resolveSkill(value).id;}catch(error){throw new StudioError(error.message);}}
 voice(value){try{const id=pilihSuara(value);if(id==='elevenlabs')pengaturan();return id;}catch(error){throw new StudioError(error.message);}}
 resolution(value){try{return resolveResolution(value).id;}catch(error){throw new StudioError(error.message);}}
 create({title,notes='',scheduledAt,timeoutSeconds=0,agent,style,skill,audio,resolution}={}){
  const choice={style:this.style(style),skill:this.skill(skill)};
  const source=this.validateTitle(title,choice),when=this.schedule(scheduledAt);
  if(this.jobs.some(job=>job.projectId===source.projectId&&(pending(job)||isActive(job))))throw new StudioError('Proyek ini sudah ada dalam antrean atau sedang diproses.',409);
  const job={id:randomUUID(),...source,notes:this.notes(notes),timeoutSeconds:this.timeout(timeoutSeconds),agent:this.agent(agent),audio:this.voice(audio),resolution:this.resolution(resolution),...choice,scheduledAt:when,state:when?'scheduled':'queued',createdAt:new Date(this.now()).toISOString(),startedAt:null,finishedAt:null,pid:null,error:null,autoRetries:0};
  this.jobs.push(job);this.save();return job;
 }
 upgrade(projectId){
  const result=this.results().find(r=>r.id===projectId);
  if(!result)throw new StudioError('Video tidak ditemukan.',404);
  if(result.audio==='elevenlabs')throw new StudioError('Video ini sudah memakai audio ElevenLabs.',409);
  if(!result.upgrade)throw new StudioError('Proyek ini tidak bisa di-upgrade karena data atau kode proyeknya tidak lengkap.',409);
  if(this.deleting.has(projectId))throw new StudioError('Proyek sedang dihapus.',409);
  if(this.jobs.some(job=>job.projectId===projectId&&(pending(job)||isActive(job)))||this.external()?.projectId===projectId)throw new StudioError('Proyek ini sudah ada dalam antrean atau sedang diproses.',409);
  const job={id:randomUUID(),kind:'upgrade',title:result.title,projectId,timeoutSeconds:0,scheduledAt:null,state:'queued',createdAt:new Date(this.now()).toISOString(),startedAt:null,finishedAt:null,pid:null,error:null,autoRetries:0};
  this.jobs.push(job);this.save();return job;
 }
 get(id){const job=this.jobs.find(job=>job.id===id);if(!job)throw new StudioError('Pekerjaan tidak ditemukan.',404);return job;}
 update(id,body){
  if(id.startsWith('external-')){
   const external=this.external();if(external?.id!==id||!external.projectId)throw new StudioError('Proses aktif tidak ditemukan.',404);
   const file=this.controlFile(external.projectId),control=read(file);if(!control)throw new StudioError('Proses ini belum mendukung pengaturan timeout.');
   if(!Object.hasOwn(body,'timeoutSeconds'))throw new StudioError('Berikan timeout.');
   writeJson(file,{...control,timeoutSeconds:this.timeout(body.timeoutSeconds)});return external;
  }
  const job=this.get(id),hasSchedule=Object.hasOwn(body,'scheduledAt'),hasTimeout=Object.hasOwn(body,'timeoutSeconds');
  if(!hasSchedule&&!hasTimeout)throw new StudioError('Berikan jadwal atau timeout.');
  if(hasSchedule&&!pending(job))throw new StudioError('Jadwal hanya dapat diubah sebelum proses berjalan.',409);
  const when=hasSchedule?this.schedule(body.scheduledAt):job.scheduledAt;
  const seconds=hasTimeout?this.timeout(body.timeoutSeconds):job.timeoutSeconds??0;
  if(hasSchedule){job.scheduledAt=when;job.state=when?'scheduled':'queued';}
  if(hasTimeout){job.timeoutSeconds=seconds;if(isActive(job)){const file=this.controlFile(job.projectId),control=read(file);if(control?.jobId===job.id)writeJson(file,{...control,timeoutSeconds:seconds});}}
  this.save();return job;
 }
 stop(id,{force=false}={}){
  const job=id.startsWith('external-')?this.external():this.get(id);
  if(!job||job.id!==id||!isActive(job))throw new StudioError('Tidak ada pekerjaan aktif untuk dihentikan.',409);
  const pid=job.external?this.locked()?.pid:job.pid;
  if(job.projectId){const file=this.controlFile(job.projectId),control=read(file);if(control)writeJson(file,{...control,stopRequested:true});}
  if(!job.external){job.stopRequested=true;job.state='stopping';this.save();}
  signalProcessTree(pid,force?'SIGKILL':'SIGTERM');return job;
 }

 cancel(id){const job=this.get(id);if(!pending(job))throw new StudioError('Pekerjaan yang sudah berjalan tidak dapat dibatalkan dari antrean.',409);job.state='cancelled';job.finishedAt=new Date(this.now()).toISOString();this.save();return job;}
 async remove(id){
  const job=id.startsWith('external-')?this.external():this.get(id);
  if(!job||job.id!==id||!job.projectId)throw new StudioError('Proyek tidak ditemukan.',404);
  await this.removeProject(job.projectId);return job;
 }
 async removeProject(projectId){
  if(typeof projectId!=='string'||!/^[a-z0-9][a-z0-9-]{0,71}$/.test(projectId))throw new StudioError('ID proyek tidak valid.');
  if(this.deleting.size)throw new StudioError('Tunggu sampai penghapusan proyek sebelumnya selesai.',409);
  const p=paths(this.root,projectId);
  const check=target=>{
   const relative=path.relative(this.root,target);
   if(!relative||relative.startsWith('..')||path.isAbsolute(relative))throw new StudioError('Lokasi proyek tidak valid.');
   let current=this.root;
   for(const part of relative.split(path.sep)){current=path.join(current,part);if(existsSync(current)&&lstatSync(current).isSymbolicLink())throw new StudioError('Folder proyek tidak boleh berupa symlink.');}
  };
  check(p.cache);check(p.out);check(p.runtime);
  if(!this.jobs.some(job=>job.projectId===projectId)&&!existsSync(p.cache)&&!existsSync(p.out))throw new StudioError('Proyek tidak ditemukan.',404);
  this.deleting.add(projectId);let release=()=>{};
  try{
   const session=read(path.join(p.cache,'session.json')),lock=read(p.lock),external=this.external();
   const pids=new Set(this.jobs.filter(job=>job.projectId===projectId&&isActive(job)&&job.pid!==process.pid&&(job.pid===this.child?.pid||job.pid===lock?.pid)&&isAlive(job.pid)).map(job=>job.pid));
   if(external?.projectId===projectId)pids.add(external.pid??lock.pid);
   if(lock?.projectId===projectId&&lock.pid!==process.pid&&isAlive(lock.pid))pids.add(lock.pid);
   if(this.locked()&&!external?.projectId&&!lock?.projectId&&projectId==='kucing-tidak-berguna')throw new StudioError('Hentikan pipeline dari terminal sebelum menghapus proyek ini.',409);
   const targets=[p.out,p.cache];
   if(projectId==='kucing-tidak-berguna')for(const name of ['build-manifest.json','reports','checkpoints','runtime','audio-work'])targets.push(path.join(this.base,name));
   if(projectId==='kucing-tidak-berguna')targets.push(path.join(this.root,'public/audio'),path.join(this.root,'public/timeline.json'));
   targets.forEach(check);
   const stopped=[...new Set([...pids].flatMap(pid=>signalProcessTree(pid,'SIGKILL')))];
   await waitForProcesses(stopped);
   if(lock&&pids.has(lock.pid)&&read(p.lock)?.token===lock.token)rmSync(p.lock,{force:true});
   const current=this.locked();
   if(!current)release=acquireLock(p);
   else if(current.projectId===projectId||this.external()?.projectId===projectId)throw new StudioError('Proyek kembali berjalan. Hapus kembali setelah proses terhenti.',409);
   if(existsSync(p.runtime))for(const name of readdirSync(p.runtime)){
    if(!/^r-[A-Za-z0-9]{6}$/.test(name))continue;
    const dir=path.join(p.runtime,name);if(lstatSync(dir).isSymbolicLink())continue;
    const owner=read(path.join(dir,'.pipeline-owner.json'));
    if(owner?.root===this.root&&(owner.projectId===projectId||!owner.projectId&&session?.runtime===dir))targets.push(dir);
   }
   targets.forEach(check);
   for(const target of targets)rmSync(target,{recursive:true,force:true});
   const last=path.join(this.base,'last-project.json');if(read(last)?.id===projectId)rmSync(last,{force:true});
   this.jobs=this.jobs.filter(job=>job.projectId!==projectId);this.deleteProjectJobs(projectId);this.invalidateResults(projectId);
   return {projectId};
  }finally{try{release();}finally{this.deleting.delete(projectId);}}
 }
 retry(id){
  const job=this.get(id);if(!['failed','interrupted','stopped','timed_out'].includes(job.state))throw new StudioError('Pekerjaan ini tidak memerlukan pengulangan.',409);
  if(this.deleting.has(job.projectId))throw new StudioError('Proyek sedang dihapus.',409);
  if(this.jobs.some(other=>other.id!==id&&other.projectId===job.projectId&&(pending(other)||isActive(other))))throw new StudioError('Proyek ini sudah ada dalam antrean.',409);
  Object.assign(job,{state:'queued',scheduledAt:null,startedAt:null,finishedAt:null,pid:null,error:null,stopRequested:false,autoRetries:0});this._addManualRetryId(job.id);this.save();return job;
 }
 applyRenames(){
  const dir=path.join(this.base,'studio/renames');if(!existsSync(dir))return;
  for(const name of readdirSync(dir)){
   if(!name.endsWith('.json'))continue;
   const file=path.join(dir,name),move=read(file);
   if(move?.from&&move.to){
    let changed=false;
    for(const job of this.jobs)if(job.projectId===move.from){Object.assign(job,{projectId:move.to,theme:job.theme??job.title,title:move.title??job.title});changed=true;}
    if(changed){this.save();this.invalidateResults(move.from);this.invalidateResults(move.to);}
   }
   rmSync(file,{force:true});
  }
 }
 results(){
  const dir=path.join(this.root,'hasil');if(!existsSync(dir)){this._resultsCache.clear();return [];}
  const seen=new Set();
  const list=readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory()&&/^[a-z0-9][a-z0-9-]{0,71}$/.test(e.name)).flatMap(e=>{
   const folder=path.join(dir,e.name),video=path.join(folder,'video.mp4');
   if(!existsSync(video)||lstatSync(video).isSymbolicLink())return [];
   seen.add(e.name);
   const videoStat=statSync(video);
   const cache=path.join(this.base,'projects',e.name);
   const metaFile=path.join(cache,'project.json');
   const receiptFile=path.join(cache,'build-manifest.json');
   const legacyReceiptFile=e.name==='kucing-tidak-berguna'?path.join(this.base,'build-manifest.json'):null;
   const timelineFile=path.join(cache,'timeline.json');
   const preFile=path.join(folder,'pra-produksi.json');
   const laporan=path.join(folder,'laporan-aset.txt');
   const poster=existsSync(path.join(cache,'reports/poster.png'))||e.name==='kucing-tidak-berguna'&&existsSync(path.join(this.base,'reports/poster.png'));
   const files=DOWNLOAD_FILES.filter(name=>existsSync(path.join(folder,name))&&!lstatSync(path.join(folder,name)).isSymbolicLink());
   const upgradeFiles=existsSync(path.join(folder,'source/index.ts'))&&existsSync(path.join(folder,'source/timeline.json'))&&existsSync(path.join(cache,'naskah.json'));
   const sig=[
    videoStat.mtimeMs,videoStat.size,
    mtimeOf(metaFile),mtimeOf(receiptFile),legacyReceiptFile?mtimeOf(legacyReceiptFile):-1,
    mtimeOf(timelineFile),mtimeOf(preFile),mtimeOf(laporan),
    poster?1:0,upgradeFiles?1:0,files.join(',')
   ].join('|');
   const cached=this._resultsCache.get(e.name);
   if(cached&&cached.sig===sig)return [cached.entry];

   const meta=read(metaFile);
   const receipt=read(receiptFile)??(legacyReceiptFile?read(legacyReceiptFile):null);
   const timeline=read(timelineFile);
   const title=meta?.title??receipt?.title??e.name.replace(/-/g,' ');
   const pre=read(preFile);
   let kredit='';
   if(files.includes('laporan-aset.txt')){
    try{const text=readFileSync(laporan,'utf8'),pos=text.indexOf('\nKREDIT\n');if(pos!==-1)kredit=text.slice(pos+8).trim();}catch{}
   }
   const caption=kredit?`${title}\n\nKredit aset:\n${kredit}`:title;
   const entry={id:e.name,title,caption,promptThumbnail:typeof pre?.prompt_thumbnail==='string'?pre.prompt_thumbnail:null,updatedAt:new Date(videoStat.mtimeMs).toISOString(),duration:timeline?timeline.durationInFrames/timeline.fps:null,size:videoStat.size,files,poster,audio:meta?.audio??null,resolution:meta?.resolution??receipt?.resolution??DEFAULT_RESOLUTION,
    upgrade:Boolean(meta&&meta.audio!=='elevenlabs'&&timeline&&files.includes('pra-produksi.json')&&upgradeFiles)?{characters:(timeline.scenes??[]).reduce((n,s)=>n+String(s.audio_text??'').length,0)}:null};
   this._resultsCache.set(e.name,{sig,entry});
   return [entry];
  }).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  for(const key of this._resultsCache.keys())if(!seen.has(key))this._resultsCache.delete(key);
  return list;
 }
 external(){
  const lock=this.locked();if(!lock||lock.pid===process.pid)return null;
  const dir=path.join(this.base,'projects');
  if(existsSync(dir))for(const e of readdirSync(dir,{withFileTypes:true})){
   if(!e.isDirectory()||!/^[a-z0-9][a-z0-9-]{0,71}$/.test(e.name))continue;
   const status=this.progress(e.name);if(status?.pid===lock.pid)return {id:`external-${lock.pid}`,title:status.title,projectId:e.name,state:read(this.controlFile(e.name))?.stopRequested||['stopped','timed_out'].includes(status.state)?'stopping':'running',external:true,pid:lock.pid,timeoutSeconds:read(this.controlFile(e.name))?.timeoutSeconds??0,startedAt:read(this.controlFile(e.name))?.startedAt??status.startedAt,progress:status};
  }
  return {id:`external-${lock.pid}`,title:lock.projectId?.replace(/-/g,' ')??'Pipeline dari terminal',projectId:lock.projectId??null,pid:lock.pid,state:'running',external:true,progress:null};
 }
 snapshot(){
  const running=this.jobs.find(isActive);
  let active=null;
  if(running){const status=this.progress(running.projectId);active={...running,title:status?.pid===running.pid&&status.title||running.title,progress:status?.pid===running.pid?status:null};}
  else active=this.external();
  const latest=this.jobs.filter(job=>job.state==='completed').at(-1);
  const failedCount=this.failedJobCount();
  return {steps:STEPS,active,lastCompleted:latest??null,jobs:this.jobs,failedCount,maxFailedJobs:this.maxFailedJobs,queuePaused:this.isQueuePaused(),nextAutoRetryAt:this.nextAutoRetryAt(),results:this.results(),agents:AGENTS,defaultAgent:(()=>{try{return resolveAgent();}catch{return DEFAULT_AGENT;}})(),styles:listStyles(),defaultStyle:(()=>{try{return resolveStyle();}catch{return DEFAULT_STYLE;}})(),skills:listSkills(this.root).map(({id,name})=>({id,name})),defaultSkill:(()=>{try{return resolveSkill().id;}catch{return DEFAULT_SKILL;}})(),resolutions:Object.values(RESOLUTIONS).map(({id,label,width,height})=>({id,label,width,height})),defaultResolution:DEFAULT_RESOLUTION,timezone:'Asia/Jakarta'};
 }
 failedJobCount(){return this.jobs.filter(job=>FAILED_STATES.has(job.state)).length;}
 isQueuePaused(){return this.maxFailedJobs>=0&&this.failedJobCount()>this.maxFailedJobs;}
 start(){this.tick();this.timer=setInterval(()=>this.tick(),1000);}
 tick(){
  if(this.closing||this.deleting.size)return;
  this.applyRenames();
  const running=this.jobs.find(isActive);
  if(running){
   if(!this.child&&!isAlive(running.pid)){
    const status=this.progress(running.projectId);
    this.finish(running,status?.pid===running.pid&&status.state==='completed'?0:1,'Proses sebelumnya terhenti. Lanjutkan untuk memakai naskah dan kode yang sudah tersimpan.');
   }
   return;
  }
  if(this.child||this.locked())return;
  let next;
  if(this.isQueuePaused()){
   next=this.pickManualRetryJob()??this.pickFailedRetryJob();
   if(!next)return;
  }else{
   next=this.jobs.filter(job=>pending(job)&&(!job.scheduledAt||Date.parse(job.scheduledAt)<=this.now())).sort((a,b)=>(Date.parse(a.scheduledAt??a.createdAt)-Date.parse(b.scheduledAt??b.createdAt)))[0];
   if(!next)return;
  }
  Object.assign(next,{state:'running',startedAt:new Date(this.now()).toISOString(),finishedAt:null,error:null,stopRequested:false});
  writeJson(this.controlFile(next.projectId),{jobId:next.id,startedAt:next.startedAt,timeoutSeconds:next.timeoutSeconds??0,stopRequested:false});this.save();
  let tail='',stderr='';
  try{
   const child=this.launch(next);this.child=child;next.pid=child.pid;this.save();
   const capture=data=>{tail=(tail+data.toString()).slice(-8000);};child.stdout?.on('data',capture);child.stderr?.on('data',data=>{stderr=(stderr+data.toString()).slice(-8000);capture(data);});
   let settled=false;
   const done=(code,message)=>{if(settled)return;settled=true;this.child=null;this.finish(next,code,[message,tail.includes(stderr)?tail:`${stderr}\n${tail}`].filter(Boolean).join('\n'));};
   child.once('error',error=>done(1,error.message));child.once('close',(code,signal)=>done(code??1,signal?`Proses terhenti (${signal}). Naskah dan kode dapat dilanjutkan.`:undefined));
  }catch(error){this.child=null;this.finish(next,1,error.message);}
 }
 finish(job,code,message){
  if(!this.jobs.includes(job))return;
  this.applyRenames();
  const status=this.progress(job.projectId);
  const owned=status?.pid===job.pid;
  job.state=job.stopRequested?'stopped':owned&&['stopped','timed_out'].includes(status.state)?status.state:code===0?'completed':this.closing?'interrupted':'failed';
  job.finishedAt=new Date(this.now()).toISOString();
  const summary=owned?String(status.message??'').trim():'',detail=String(message??'').trim();
  const error=failureDetails(summary,detail);
  job.error=job.state==='completed'?null:job.state==='stopped'?'Dihentikan oleh pengguna.':job.state==='timed_out'?summary:error||'Proses terhenti. Naskah, audio, dan kode tetap tersedia.';
  if(this._getMeta('active_probe_job_id')===job.id)this._setMeta('active_probe_job_id',null);
  const wasManualRetry=this._manualRetryIds().includes(job.id);
  this._removeManualRetryId(job.id);
  if(job.state==='failed'&&!this.closing&&!this.deleting.has(job.projectId)&&!(wasManualRetry&&this.isQueuePaused())&&(job.autoRetries??0)<this.maxAutoRetries){
   Object.assign(job,{state:'queued',scheduledAt:null,startedAt:null,finishedAt:null,pid:null,stopRequested:false,autoRetries:(job.autoRetries??0)+1});
  }
  if(job.state==='completed'&&job.projectId){
   this.invalidateResults(job.projectId);
   try{
    const cleaned=pruneProjectAssets(this.root,job.projectId);
    if(cleaned.removed.length)console.log(`Bersihkan aset ${job.projectId}: hemat ${(cleaned.bytes/1048576).toFixed(1)} MB (${cleaned.removed.length} item).`);
   }catch(error){console.error(`Gagal membersihkan aset ${job.projectId}:`,error.message);}
   commitDataAudio(this.root,job.projectId).then(res=>{
    if(res.committed)console.log(`Auto-commit data-audio (${job.projectId}): ${res.files} file${res.pushed?' (pushed)':''}.`);
    if(res.pushError)console.warn(`Auto-push data-audio gagal (${job.projectId}):`,res.pushError);
   }).catch(error=>{console.warn(`Auto-commit data-audio gagal (${job.projectId}):`,error.message);});
  }
  this.saveJob(job);
 }
 closeDb(){
  if(this._ownsDb&&this.db){try{this.db.close();}catch{}this.db=null;}
 }
 async close(){
  this.closing=true;clearInterval(this.timer);
  const running=this.jobs.find(isActive);
  if(running){const child=this.child;const done=child?new Promise(resolve=>child.once('close',resolve)):null;this.stop(running.id);if(done)await done;}
  this.closeDb();
 }
}
