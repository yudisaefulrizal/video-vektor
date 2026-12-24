import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {ROOT,readJson,writeJson} from './pipeline.mjs';
import {StudioError} from './studio-store.mjs';
import {DEFAULT_AGENT,resolveAgent} from './agent-session.mjs';
import {DEFAULT_SKILL,resolveSkill} from './skills.mjs';
import {DEFAULT_STYLE,resolveStyle} from './styles.mjs';
import {DEFAULT_RESOLUTION,resolveResolution} from './media.mjs';
import {pilihSuara} from './elevenlabs.mjs';

const read=(file,fallback=null)=>{try{return readJson(file);}catch{return fallback;}};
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
 constructor({root=ROOT,now=Date.now}={}){
  this.root=root;
  this.now=now;
  this.file=path.join(root,'.cache/video-pipeline/studio/youtube-content.json');
  const data=read(this.file,[]);
  this.items=Array.isArray(data)?data:[];
 }
 save(){
  writeJson(this.file,this.items);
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
  let agent=DEFAULT_AGENT,skill=DEFAULT_SKILL,style=DEFAULT_STYLE,audio='elevenlabs',resolution=DEFAULT_RESOLUTION;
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
  this.items.unshift(item);
  this.save();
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
   this.items=[...added,...this.items];
   this.save();
  }
  return {added,skipped};
 }
 linkJob(id,job){
  const item=this.find(id);
  item.jobId=job.id;
  item.projectId=job.projectId;
  item.updatedAt=new Date(this.now()).toISOString();
  this.save();
  return item;
 }
 remove(id){
  const index=this.items.findIndex(x=>x.id===id);
  if(index<0)throw new StudioError('Konten tidak ditemukan.',404);
  const [removed]=this.items.splice(index,1);
  this.save();
  return removed;
 }
 enrich(item,{store,uploader}={}){
  let productionStatus='draft';
  let result=null;
  if(store){
   const jobs=store.jobs??[];
   const results=store.results?.()??[];
   result=item.projectId?results.find(r=>r.id===item.projectId):null;
   const relatedJobs=jobs.filter(j=>(item.jobId&&j.id===item.jobId)||(item.projectId&&j.projectId===item.projectId));
   const latestJob=relatedJobs.sort((a,b)=>String(b.createdAt??'').localeCompare(String(a.createdAt??'')))[0];
   if(result)productionStatus='completed';
   else if(latestJob)productionStatus=latestJob.state;
  }
  let publishStatus='unpublished',publishLabel='Belum dipublis',publishedUrl=null,publishedAt=null,publishedChannelTitle=null;
  if(uploader&&item.projectId){
   const uploads=uploader.listForProject(item.projectId);
   const match=uploads.find(u=>u.channelId===item.channelId)??uploads[0];
   if(match){
    publishStatus='published';
    publishLabel=match.privacyStatus==='public'?'Public':match.privacyStatus;
    publishedUrl=match.url;
    publishedAt=match.uploadedAt;
    publishedChannelTitle=match.channelTitle;
   }
  }
  return {
   ...item,
   productionStatus,
   productionLabel:PRODUCTION_LABELS[productionStatus]??productionStatus,
   hasResult:Boolean(result),
   publishStatus,
   publishLabel,
   publishedUrl,
   publishedAt,
   publishedChannelTitle
  };
 }
 listForChannel(channelId,{store,uploader}={}){
  return this.items
   .filter(x=>x.channelId===channelId)
   .map(x=>this.enrich(x,{store,uploader}));
 }
}
