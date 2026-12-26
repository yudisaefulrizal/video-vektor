import {ROOT} from './pipeline.mjs';
import {StudioError} from './studio-store.mjs';
import {openStudioDb,studioDbPath,withTransaction} from './studio-db.mjs';

const TIME_RE=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const strOrNull=v=>(v===undefined||v===null)?null:String(v);
const parseJsonArray=raw=>{try{const v=JSON.parse(raw);return Array.isArray(v)?v:[];}catch{return [];}};

export const SLOT_LABELS=['Slot 1 (Pagi)','Slot 2 (Siang)','Slot 3 (Malam)'];
export const DEFAULT_SLOTS=[
 {label:SLOT_LABELS[0],time:'09:00',enabled:false},
 {label:SLOT_LABELS[1],time:'13:00',enabled:false},
 {label:SLOT_LABELS[2],time:'18:00',enabled:true}
];

export const DEFAULT_TARGET={
 enabled:true,
 dailyTarget:1,
 postTimes:['18:00'],
 postSlots:DEFAULT_SLOTS.map(s=>({...s})),
 minReadyStock:3,
 autoProduce:false,
 autoPublish:false,
 updatedAt:null
};

function wibDateKey(ms){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{
  timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'
 }).formatToParts(new Date(ms)).map(p=>[p.type,p.value]));
 return `${parts.year}-${parts.month}-${parts.day}`;
}
function wibMinutesNow(ms){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{
  timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
 }).formatToParts(new Date(ms)).map(p=>[p.type,p.value]));
 return Number(parts.hour)*60+Number(parts.minute);
}
function toMinutes(hhmm){
 const [h,m]=hhmm.split(':').map(Number);
 return h*60+m;
}
function deriveFromSlots(slots){
 const postTimes=slots.filter(s=>s.enabled).map(s=>s.time).sort();
 return {postTimes,dailyTarget:postTimes.length};
}
function slotsFromLegacyTimes(times){
 const clean=(Array.isArray(times)?times:[]).map(t=>String(t??'').trim()).filter(t=>TIME_RE.test(t));
 return DEFAULT_SLOTS.map((def,i)=>{
  if(clean[i])return {label:def.label,time:clean[i],enabled:true};
  return {...def,enabled:false};
 });
}

export class YouTubeTargetStore{
 constructor({root=ROOT,db,now=Date.now}={}){
  this.root=root;
  this.now=now;
  this.file=studioDbPath(root);
  this._ownsDb=!db;
  this.db=db??openStudioDb(root);
  this._upsertStmt=this.db.prepare(`
   INSERT OR REPLACE INTO youtube_targets (
    channel_id, enabled, daily_target, post_times_json, post_slots_json,
    min_ready_stock, auto_produce, auto_publish, updated_at
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  this.targets={};
  for(const row of this.db.prepare('SELECT * FROM youtube_targets').all()){
   this.targets[row.channel_id]={
    enabled:Boolean(row.enabled),
    dailyTarget:row.daily_target,
    postTimes:parseJsonArray(row.post_times_json),
    postSlots:parseJsonArray(row.post_slots_json),
    minReadyStock:row.min_ready_stock,
    autoProduce:Boolean(row.auto_produce),
    autoPublish:Boolean(row.auto_publish),
    updatedAt:row.updated_at??null
   };
  }
 }
 _writeRow(channelId,record){
  this._upsertStmt.run(
   String(channelId),
   record.enabled===false?0:1,
   Number.isInteger(record.dailyTarget)?record.dailyTarget:1,
   JSON.stringify(Array.isArray(record.postTimes)?record.postTimes:[]),
   JSON.stringify(Array.isArray(record.postSlots)?record.postSlots:[]),
   Number.isInteger(record.minReadyStock)?record.minReadyStock:3,
   record.autoProduce?1:0,
   record.autoPublish?1:0,
   strOrNull(record.updatedAt)
  );
 }
 save(){
  withTransaction(this.db,()=>{
   const keep=new Set(Object.keys(this.targets));
   const existing=this.db.prepare('SELECT channel_id FROM youtube_targets').all();
   const del=this.db.prepare('DELETE FROM youtube_targets WHERE channel_id = ?');
   for(const row of existing)if(!keep.has(row.channel_id))del.run(row.channel_id);
   for(const [channelId,record] of Object.entries(this.targets)){
    if(record&&typeof record==='object')this._writeRow(channelId,record);
   }
  });
 }
 closeDb(){
  if(this._ownsDb&&this.db){try{this.db.close();}catch{}this.db=null;}
 }
 get(channelId){
  const saved=this.targets[channelId];
  if(!saved||typeof saved!=='object'){
   return {...DEFAULT_TARGET,postTimes:[...DEFAULT_TARGET.postTimes],postSlots:DEFAULT_SLOTS.map(s=>({...s}))};
  }
  const postSlots=Array.isArray(saved.postSlots)&&saved.postSlots.length===3
   ? saved.postSlots.map((s,i)=>({
     label:SLOT_LABELS[i],
     time:TIME_RE.test(String(s?.time??'').trim())?String(s.time).trim():DEFAULT_SLOTS[i].time,
     enabled:Boolean(s?.enabled)
    }))
   : slotsFromLegacyTimes(saved.postTimes);
  const {postTimes,dailyTarget}=deriveFromSlots(postSlots);
  return {
   ...DEFAULT_TARGET,
   ...saved,
   postSlots,
   postTimes,
   dailyTarget
  };
 }
 normalize(input={}){
  const minReadyStock=Number(input.minReadyStock??DEFAULT_TARGET.minReadyStock);
  if(!Number.isInteger(minReadyStock)||minReadyStock<0||minReadyStock>50){
   throw new StudioError('Target stok konten siap minimal harus bilangan bulat 0–50.',400);
  }
  let postSlots;
  if(Array.isArray(input.postSlots)){
   if(input.postSlots.length!==3)throw new StudioError('Harus terdiri dari tepat 3 slot jadwal posting.',400);
   postSlots=input.postSlots.map((s,i)=>{
    const time=String(s?.time??'').trim();
    if(!TIME_RE.test(time))throw new StudioError(`Format jam posting tidak valid pada ${SLOT_LABELS[i]}: ${time}. Gunakan format HH:MM.`,400);
    return {label:SLOT_LABELS[i],time,enabled:Boolean(s?.enabled)};
   });
  }else if(Array.isArray(input.postTimes)){
   for(const t of input.postTimes){
    const s=String(t??'').trim();
    if(s&&!TIME_RE.test(s))throw new StudioError(`Format jam posting tidak valid: ${s}. Gunakan format HH:MM.`,400);
   }
   postSlots=slotsFromLegacyTimes(input.postTimes);
  }else{
   postSlots=DEFAULT_SLOTS.map(s=>({...s}));
  }
  const activeTimes=postSlots.filter(s=>s.enabled).map(s=>s.time);
  if(new Set(activeTimes).size!==activeTimes.length){
   throw new StudioError('Jam pada slot posting yang aktif tidak boleh sama.',400);
  }
  const {postTimes,dailyTarget}=deriveFromSlots(postSlots);
  return {
   enabled:input.enabled!==false,
   dailyTarget,
   postTimes,
   postSlots,
   minReadyStock,
   autoProduce:Boolean(input.autoProduce),
   autoPublish:Boolean(input.autoPublish),
   updatedAt:new Date(this.now()).toISOString()
  };
 }
 set(channelId,input={}){
  if(!channelId||typeof channelId!=='string')throw new StudioError('Channel tidak valid.',400);
  const record=this.normalize(input);
  this.targets[channelId]=record;
  this._writeRow(channelId,record);
  return record;
 }
 computeNextPost(postTimes){
  if(!Array.isArray(postTimes)||!postTimes.length)return null;
  const nowMin=wibMinutesNow(this.now());
  const sorted=[...postTimes].sort();
  const todaySlot=sorted.find(t=>toMinutes(t)>nowMin);
  if(todaySlot)return {time:todaySlot,label:`Hari ini, ${todaySlot} WIB`};
  return {time:sorted[0],label:`Besok, ${sorted[0]} WIB`};
 }
 stats(channelId,{content,store,uploader}={}){
  const target=this.get(channelId);
  const items=content?content.listForChannel(channelId,{store,uploader}):[];
  const todayKey=wibDateKey(this.now());
  const draftItems=items.filter(i=>i.productionStatus==='draft');
  const inProgressItems=items.filter(i=>['queued','scheduled','running','stopping'].includes(i.productionStatus));
  const failedItems=items.filter(i=>['failed','interrupted','stopped','timed_out'].includes(i.productionStatus));
  const readyItems=items.filter(i=>i.productionStatus==='completed'&&i.publishStatus!=='published');
  const publishedItems=items.filter(i=>i.publishStatus==='published');
  const publishedToday=publishedItems.filter(i=>i.publishedAt&&wibDateKey(Date.parse(i.publishedAt))===todayKey).length;
  const readyCount=readyItems.length;
  const dailyRemaining=Math.max(0,target.dailyTarget-publishedToday);
  const stockDeficit=Math.max(0,target.minReadyStock-readyCount);
  return {
   totalItems:items.length,
   draftCount:draftItems.length,
   inProgressCount:inProgressItems.length,
   failedCount:failedItems.length,
   readyCount,
   publishedCount:publishedItems.length,
   publishedToday,
   dailyRemaining,
   dailyMet:target.dailyTarget>0?publishedToday>=target.dailyTarget:true,
   stockDeficit,
   stockHealthy:readyCount>=target.minReadyStock,
   nextPost:this.computeNextPost(target.postTimes),
   readyItems:readyItems.map(i=>({
    id:i.id,
    title:i.title,
    projectId:i.projectId,
    style:i.style,
    resolution:i.resolution,
    audio:i.audio,
    updatedAt:i.updatedAt
   }))
  };
 }
}
