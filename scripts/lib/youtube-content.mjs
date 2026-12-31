import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {ROOT} from './pipeline.mjs';
import {SHORT_FILE} from './short.mjs';
import {StudioError} from './studio-store.mjs';
import {openStudioDb,studioDbPath,withTransaction} from './studio-db.mjs';
import {DEFAULT_AGENT,resolveAgent} from './agent-session.mjs';
import {DEFAULT_SKILL,resolveSkill} from './skills.mjs';
import {DEFAULT_STYLE,resolveStyle} from './styles.mjs';
import {DEFAULT_RESOLUTION,resolveResolution} from './media.mjs';
import {pilihSuara} from './elevenlabs.mjs';

const strOrNull=v=>(v===undefined||v===null)?null:String(v);
const rowToItem=row=>({
 id:row.id,
 channelId:row.channel_id,
 title:row.title,
 notes:row.notes??'',
 agent:row.agent,
 skill:row.skill,
 style:row.style,
 audio:row.audio,
 resolution:row.resolution,
 timeoutSeconds:row.timeout_seconds??0,
 projectId:row.project_id??null,
 jobId:row.job_id??null,
 createdAt:row.created_at,
 updatedAt:row.updated_at
});
const PRODUCTION_LABELS={
 draft:'Belum dibuat',
 queued:'Menunggu',
 scheduled:'Terjadwal',
 running:'Berjalan',
 stopping:'Menghentikan',
 stopped:'Dihentikan',
 timed_out:'Batas waktu',
 completed:'Selesai',
 failed:'Gagal',
 interrupted:'Terhenti'
};

export class YouTubeContentStore{
 constructor({root=ROOT,db,now=Date.now}={}){
  this.root=root;
  this.now=now;
  this.file=studioDbPath(root);
  this._ownsDb=!db;
  this.db=db??openStudioDb(root);
  this._upsertStmt=this.db.prepare(`
   INSERT OR REPLACE INTO youtube_content (
    id, sort_order, channel_id, title, notes, agent, skill, style,
    audio, resolution, timeout_seconds, project_id, job_id, created_at, updated_at
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  this._updateLinkStmt=this.db.prepare('UPDATE youtube_content SET job_id = ?, project_id = ?, updated_at = ? WHERE id = ?');
  this._deleteStmt=this.db.prepare('DELETE FROM youtube_content WHERE id = ?');
  this._minOrderStmt=this.db.prepare('SELECT MIN(sort_order) AS min_order FROM youtube_content');
  this.items=this.db.prepare('SELECT * FROM youtube_content ORDER BY sort_order ASC').all().map(rowToItem);
 }
 _writeRow(item,order){
  this._upsertStmt.run(
   String(item.id),
   order,
   String(item.channelId??''),
   String(item.title??''),
   String(item.notes??''),
   String(item.agent??''),
   String(item.skill??''),
   String(item.style??''),
   String(item.audio??''),
   String(item.resolution??''),
   Number.isFinite(Number(item.timeoutSeconds??0))?Number(item.timeoutSeconds??0):0,
   strOrNull(item.projectId),
   strOrNull(item.jobId),
   String(item.createdAt??new Date(this.now()).toISOString()),
   String(item.updatedAt??item.createdAt??new Date(this.now()).toISOString())
  );
 }
 save(){
  withTransaction(this.db,()=>{
   const keep=new Set(this.items.map(item=>String(item.id)));
   const existing=this.db.prepare('SELECT id FROM youtube_content').all();
   for(const row of existing)if(!keep.has(row.id))this._deleteStmt.run(row.id);
   this.items.forEach((item,order)=>this._writeRow(item,order));
  });
 }
 closeDb(){
  if(this._ownsDb&&this.db){try{this.db.close();}catch{}this.db=null;}
 }
 find(id){
  const item=this.items.find(x=>x.id===id);
  if(!item)throw new StudioError('Konten tidak ditemukan.',404);
  return item;
 }
 normalizeVariables(input={}){
  const title=String(input.title??'').trim().replace(/\s+/g,' ');
  if(title.length<3||title.length>200)throw new StudioError('Tema harus berisi 3–200 karakter.',400);
  const notes=String(input.notes??'').trim();
  if(notes.length>2000)throw new StudioError('Catatan maksimal 2000 karakter.',400);
  let agent=DEFAULT_AGENT,skill=DEFAULT_SKILL,style=DEFAULT_STYLE,audio='nc-tts:0',resolution=DEFAULT_RESOLUTION;
  try{agent=resolveAgent(input.agent);}catch(e){throw new StudioError(e.message,400);}
  try{skill=resolveSkill(input.skill).id;}catch(e){throw new StudioError(e.message,400);}
  try{style=resolveStyle(input.style);}catch(e){throw new StudioError(e.message,400);}
  try{audio=pilihSuara(input.audio);}catch(e){throw new StudioError(e.message,400);}
  try{resolution=resolveResolution(input.resolution).id;}catch(e){throw new StudioError(e.message,400);}
  const timeoutSeconds=Number(input.timeoutSeconds??0);
  if(!Number.isFinite(timeoutSeconds)||timeoutSeconds<0)throw new StudioError('Timeout harus angka positif atau 0.',400);
  return {title,notes,agent,skill,style,audio,resolution,timeoutSeconds};
 }
 create(channelId,input={}){
  if(!channelId||typeof channelId!=='string')throw new StudioError('Channel tidak valid.',400);
  const vars=this.normalizeVariables(input);
  const isoNow=new Date(this.now()).toISOString();
  const item={
   id:randomUUID(),
   channelId,
   ...vars,
   projectId:null,
   jobId:null,
   createdAt:isoNow,
   updatedAt:isoNow
  };
  const minOrder=this._minOrderStmt.get()?.min_order??0;
  this._writeRow(item,minOrder-1);
  this.items.unshift(item);
  return item;
 }
 bulkCreate(channelId,entries,defaults={}){
  if(!channelId||typeof channelId!=='string')throw new StudioError('Channel tidak valid.',400);
  if(!Array.isArray(entries)||!entries.length)throw new StudioError('Data impor harus berupa array JSON yang tidak kosong.',400);
  if(entries.length>200)throw new StudioError('Maksimal 200 tema per kali impor.',400);
  const existingTitles=new Set(
   this.items.filter(x=>x.channelId===channelId).map(x=>x.title.trim().toLowerCase())
  );
  const added=[],skipped=[];
  const isoNow=new Date(this.now()).toISOString();
  // Insert in reverse so the first item in JSON appears at the top of the list
  for(const raw of entries){
   const rawTitle=typeof raw==='string'?raw:(raw?.tema??raw?.title??'');
   const cleanTitle=String(rawTitle).trim().replace(/\s+/g,' ');
   if(cleanTitle.length<3||cleanTitle.length>200){
    skipped.push({tema:cleanTitle||'(kosong)',reason:'Tema harus 3–200 karakter'});
    continue;
   }
   const key=cleanTitle.toLowerCase();
   if(existingTitles.has(key)){
    skipped.push({tema:cleanTitle,reason:'Sudah ada di daftar'});
    continue;
   }
   const rawObj=typeof raw==='object'&&raw!==null?raw:{};
   const vars=this.normalizeVariables({
    title:cleanTitle,
    notes:rawObj.catatan??rawObj.notes??defaults.notes??'',
    agent:rawObj.agent??defaults.agent,
    skill:rawObj.skill??defaults.skill,
    style:rawObj.style??defaults.style,
    audio:rawObj.audio??defaults.audio,
    resolution:rawObj.resolution??defaults.resolution,
    timeoutSeconds:rawObj.timeoutSeconds??defaults.timeoutSeconds??0
   });
   const item={
    id:randomUUID(),
    channelId,
    ...vars,
    projectId:null,
    jobId:null,
    createdAt:isoNow,
    updatedAt:isoNow
   };
   added.push(item);
   existingTitles.add(key);
  }
  if(added.length){
   withTransaction(this.db,()=>{
    const minOrder=this._minOrderStmt.get()?.min_order??0;
    const base=minOrder-added.length;
    added.forEach((item,i)=>this._writeRow(item,base+i));
   });
   this.items=[...added,...this.items];
  }
  return {added,skipped};
 }
 linkJob(id,job){
  const item=this.find(id);
  item.jobId=job.id;
  item.projectId=job.projectId;
  item.updatedAt=new Date(this.now()).toISOString();
  this._updateLinkStmt.run(strOrNull(item.jobId),strOrNull(item.projectId),item.updatedAt,item.id);
  return item;
 }
 remove(id){
  const index=this.items.findIndex(x=>x.id===id);
  if(index<0)throw new StudioError('Konten tidak ditemukan.',404);
  const [removed]=this.items.splice(index,1);
  this._deleteStmt.run(removed.id);
  return removed;
 }
 syncProjectIds(store){
  const jobs=store?.jobs??[];
  if(!jobs.length||!this.items.length)return 0;
  const jobsById=new Map(jobs.map(j=>[j.id,j]));
  const updates=[];
  const isoNow=new Date(this.now()).toISOString();
  for(const item of this.items){
   if(!item.jobId)continue;
   const job=jobsById.get(item.jobId);
   if(job?.projectId&&job.projectId!==item.projectId){
    item.projectId=job.projectId;
    item.updatedAt=isoNow;
    updates.push(item);
   }
  }
  if(updates.length){
   withTransaction(this.db,()=>{
    for(const item of updates){
     this._updateLinkStmt.run(strOrNull(item.jobId),strOrNull(item.projectId),item.updatedAt,item.id);
    }
   });
  }
  return updates.length;
 }
 enrich(item,{store,uploader,resultsById,jobs}={}){
  let productionStatus='draft';
  let result=null;
  let effectiveProjectId=item.projectId??null;
  if(store){
   const jobList=jobs??store.jobs??[];
   const relatedJobs=jobList.filter(j=>(item.jobId&&j.id===item.jobId)||(item.projectId&&j.projectId===item.projectId));
   const latestJob=relatedJobs.sort((a,b)=>String(b.createdAt??'').localeCompare(String(a.createdAt??'')))[0];
   if(latestJob?.projectId)effectiveProjectId=latestJob.projectId;
   if(resultsById){
    result=effectiveProjectId?resultsById.get(effectiveProjectId)??null:null;
   }else{
    const results=store.results?.()??[];
    result=effectiveProjectId?results.find(r=>r.id===effectiveProjectId)??null:null;
   }
   if(result)productionStatus='completed';
   else if(latestJob)productionStatus=latestJob.state;
  }
  let publishStatus='unpublished',publishLabel='Belum dipublis',publishedUrl=null,publishedAt=null,publishedChannelTitle=null;
  let shortPublishStatus='unpublished',shortPublishLabel='Belum dipublis',shortPublishedUrl=null,shortPublishedAt=null;
  const hasShort=Boolean(effectiveProjectId&&existsSync(path.join(this.root,'hasil',effectiveProjectId,SHORT_FILE)));
  if(uploader&&effectiveProjectId){
   const uploads=uploader.listForProject(effectiveProjectId);
   const mainUploads=uploads.filter(u=>u.kind!=='short');
   const shortUploads=uploads.filter(u=>u.kind==='short');
   const match=mainUploads.find(u=>u.channelId===item.channelId)??mainUploads[0];
   if(match){
    publishStatus='published';
    publishLabel=match.privacyStatus==='public'?'Public':match.privacyStatus;
    publishedUrl=match.url;
    publishedAt=match.uploadedAt;
    publishedChannelTitle=match.channelTitle;
   }
   const shortMatch=shortUploads.find(u=>u.channelId===item.channelId)??shortUploads[0];
   if(shortMatch){
    shortPublishStatus='published';
    shortPublishLabel=shortMatch.privacyStatus==='public'?'Public':shortMatch.privacyStatus;
    shortPublishedUrl=shortMatch.url;
    shortPublishedAt=shortMatch.uploadedAt;
   }
  }
  return {
   ...item,
   projectId:effectiveProjectId,
   productionStatus,
   productionLabel:PRODUCTION_LABELS[productionStatus]??productionStatus,
   hasResult:Boolean(result),
   hasShort,
   publishStatus,
   publishLabel,
   publishedUrl,
   publishedAt,
   publishedChannelTitle,
   shortPublishStatus,
   shortPublishLabel,
   shortPublishedUrl,
   shortPublishedAt
  };
 }
 listForChannel(channelId,{store,uploader}={}){
  const filtered=this.items.filter(x=>x.channelId===channelId);
  if(!store||!filtered.length)return filtered.map(x=>this.enrich(x,{store,uploader}));
  const results=store.results?.()??[];
  const resultsById=new Map(results.map(r=>[r.id,r]));
  const jobs=store.jobs??[];
  return filtered.map(x=>this.enrich(x,{store,uploader,resultsById,jobs}));
 }
}
