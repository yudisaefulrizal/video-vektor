import {DatabaseSync} from 'node:sqlite';
import {chmodSync,existsSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {ROOT,readJson} from './pipeline.mjs';

export const studioDbPath=(root=ROOT)=>path.join(root,'.cache/video-pipeline/studio/studio.db');

const legacyPath=(root,name)=>path.join(root,'.cache/video-pipeline/studio',name);
const strOrNull=v=>(v===undefined||v===null)?null:String(v);
const intOrNull=v=>(v===undefined||v===null||!Number.isFinite(Number(v)))?null:Math.trunc(Number(v));
const numOrZero=v=>{const n=Number(v??0);return Number.isFinite(n)?n:0;};
const boolInt=v=>v?1:0;

function readLegacy(file,fallback){
 if(!existsSync(file))return fallback;
 return readJson(file);
}

const SCHEMA_SQL=`
CREATE TABLE IF NOT EXISTS meta (
 key TEXT PRIMARY KEY,
 value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
 id TEXT PRIMARY KEY,
 seq INTEGER NOT NULL,
 kind TEXT,
 title TEXT NOT NULL,
 theme TEXT,
 project_id TEXT NOT NULL,
 notes TEXT NOT NULL DEFAULT '',
 timeout_seconds INTEGER NOT NULL DEFAULT 0,
 agent TEXT,
 audio TEXT,
 resolution TEXT,
 style TEXT,
 skill TEXT,
 scheduled_at TEXT,
 state TEXT NOT NULL,
 created_at TEXT NOT NULL,
 started_at TEXT,
 finished_at TEXT,
 pid INTEGER,
 error TEXT,
 stop_requested INTEGER NOT NULL DEFAULT 0,
 auto_retries INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_jobs_project_id ON jobs(project_id);
CREATE INDEX IF NOT EXISTS idx_jobs_state ON jobs(state);
CREATE INDEX IF NOT EXISTS idx_jobs_seq ON jobs(seq);

CREATE TABLE IF NOT EXISTS youtube_accounts (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 handle TEXT,
 email TEXT,
 avatar TEXT,
 subscriber_count TEXT,
 video_count TEXT,
 access_token TEXT,
 refresh_token TEXT,
 scope TEXT,
 token_type TEXT,
 expires_at TEXT,
 connected_at TEXT,
 disconnected_at TEXT,
 updated_at TEXT,
 last_error TEXT
);

CREATE TABLE IF NOT EXISTS youtube_targets (
 channel_id TEXT PRIMARY KEY,
 enabled INTEGER NOT NULL DEFAULT 1,
 daily_target INTEGER NOT NULL DEFAULT 1,
 post_times_json TEXT NOT NULL,
 post_slots_json TEXT NOT NULL,
 min_ready_stock INTEGER NOT NULL DEFAULT 3,
 auto_produce INTEGER NOT NULL DEFAULT 0,
 auto_publish INTEGER NOT NULL DEFAULT 0,
 updated_at TEXT
);

CREATE TABLE IF NOT EXISTS youtube_uploads (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 project_id TEXT NOT NULL,
 kind TEXT NOT NULL DEFAULT 'video',
 video_id TEXT NOT NULL,
 url TEXT NOT NULL,
 channel_id TEXT NOT NULL,
 channel_title TEXT NOT NULL,
 title TEXT NOT NULL,
 privacy_status TEXT NOT NULL DEFAULT 'public',
 thumbnail_uploaded INTEGER NOT NULL DEFAULT 0,
 thumbnail_error TEXT,
 uploaded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_youtube_uploads_project_id ON youtube_uploads(project_id, id DESC);

CREATE TABLE IF NOT EXISTS youtube_content (
 id TEXT PRIMARY KEY,
 sort_order INTEGER NOT NULL,
 channel_id TEXT NOT NULL,
 title TEXT NOT NULL,
 notes TEXT NOT NULL DEFAULT '',
 agent TEXT NOT NULL,
 skill TEXT NOT NULL,
 style TEXT NOT NULL,
 audio TEXT NOT NULL,
 resolution TEXT NOT NULL,
 timeout_seconds INTEGER NOT NULL DEFAULT 0,
 project_id TEXT,
 job_id TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_youtube_content_channel ON youtube_content(channel_id, sort_order ASC);
CREATE INDEX IF NOT EXISTS idx_youtube_content_project ON youtube_content(project_id);

CREATE TABLE IF NOT EXISTS youtube_automation_state (
 channel_id TEXT PRIMARY KEY,
 last_slot TEXT,
 schedule_state TEXT,
 produce_state TEXT
);

CREATE TABLE IF NOT EXISTS youtube_automation_logs (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 at TEXT NOT NULL,
 level TEXT NOT NULL,
 category TEXT NOT NULL,
 channel_id TEXT,
 channel_title TEXT,
 message TEXT NOT NULL,
 url TEXT
);
CREATE INDEX IF NOT EXISTS idx_youtube_automation_logs_id ON youtube_automation_logs(id DESC);

CREATE TABLE IF NOT EXISTS "eta-nc-tts" (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 jumlah_karakter INTEGER NOT NULL,
 waktu REAL NOT NULL
);
`;

export function withTransaction(db,fn){
 db.exec('BEGIN IMMEDIATE');
 try{
  const result=fn();
  db.exec('COMMIT');
  return result;
 }catch(error){
  try{db.exec('ROLLBACK');}catch{}
  throw error;
 }
}

export function migrateFromJson(db,root=ROOT,{force=false}={}){
 const existing=db.prepare('SELECT value FROM meta WHERE key = ?').get('migrated_from_json');
 if(existing&&!force){
  return {
   migrated:false,
   counts:{
    jobs:db.prepare('SELECT COUNT(*) AS n FROM jobs').get().n,
    accounts:db.prepare('SELECT COUNT(*) AS n FROM youtube_accounts').get().n,
    targets:db.prepare('SELECT COUNT(*) AS n FROM youtube_targets').get().n,
    uploads:db.prepare('SELECT COUNT(*) AS n FROM youtube_uploads').get().n,
    content:db.prepare('SELECT COUNT(*) AS n FROM youtube_content').get().n,
    automationStates:db.prepare('SELECT COUNT(*) AS n FROM youtube_automation_state').get().n,
    automationLogs:db.prepare('SELECT COUNT(*) AS n FROM youtube_automation_logs').get().n
   }
  };
 }

 const jobsFile=legacyPath(root,'jobs.json');
 const accountsFile=legacyPath(root,'youtube-accounts.json');
 const targetsFile=legacyPath(root,'youtube-targets.json');
 const uploadsFile=legacyPath(root,'youtube-uploads.json');
 const contentFile=legacyPath(root,'youtube-content.json');
 const automationFile=legacyPath(root,'youtube-automation.json');

 const jobs=existsSync(jobsFile)?readLegacy(jobsFile,[]):[];
 if(!Array.isArray(jobs))throw new Error('Data antrean studio tidak valid.');

 const accountsRaw=readLegacy(accountsFile,[]);
 const accounts=Array.isArray(accountsRaw)?accountsRaw:[];

 const targetsRaw=readLegacy(targetsFile,{});
 const targets=targetsRaw&&typeof targetsRaw==='object'&&!Array.isArray(targetsRaw)?targetsRaw:{};

 const uploadsRaw=readLegacy(uploadsFile,{});
 const uploads=uploadsRaw&&typeof uploadsRaw==='object'&&!Array.isArray(uploadsRaw)?uploadsRaw:{};

 const contentRaw=readLegacy(contentFile,[]);
 const content=Array.isArray(contentRaw)?contentRaw:[];

 const automationRaw=readLegacy(automationFile,{});
 const automation=automationRaw&&typeof automationRaw==='object'&&!Array.isArray(automationRaw)?automationRaw:{};
 const lastSlots=automation.lastSlots&&typeof automation.lastSlots==='object'?automation.lastSlots:{};
 const lastStates=automation.lastStates&&typeof automation.lastStates==='object'?automation.lastStates:{};
 const logs=Array.isArray(automation.logs)?automation.logs:[];

 const counts={jobs:0,accounts:0,targets:0,uploads:0,content:0,automationStates:0,automationLogs:0};

 withTransaction(db,()=>{
  if(force){
   db.exec(`
    DELETE FROM jobs;
    DELETE FROM youtube_accounts;
    DELETE FROM youtube_targets;
    DELETE FROM youtube_uploads;
    DELETE FROM youtube_content;
    DELETE FROM youtube_automation_state;
    DELETE FROM youtube_automation_logs;
   `);
  }

  const insertJob=db.prepare(`
   INSERT OR REPLACE INTO jobs (
    id, seq, kind, title, theme, project_id, notes, timeout_seconds,
    agent, audio, resolution, style, skill, scheduled_at, state,
    created_at, started_at, finished_at, pid, error, stop_requested, auto_retries
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  jobs.forEach((job,seq)=>{
   if(!job||typeof job!=='object'||!job.id)return;
   insertJob.run(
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
    String(job.createdAt??new Date().toISOString()),
    strOrNull(job.startedAt),
    strOrNull(job.finishedAt),
    intOrNull(job.pid),
    strOrNull(job.error),
    boolInt(job.stopRequested),
    intOrNull(job.autoRetries)??0
   );
   counts.jobs++;
  });

  const insertAccount=db.prepare(`
   INSERT OR REPLACE INTO youtube_accounts (
    id, title, handle, email, avatar, subscriber_count, video_count,
    access_token, refresh_token, scope, token_type, expires_at,
    connected_at, disconnected_at, updated_at, last_error
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for(const acc of accounts){
   if(!acc||typeof acc!=='object'||!acc.id)continue;
   insertAccount.run(
    String(acc.id),
    String(acc.title??'Channel YouTube'),
    strOrNull(acc.handle),
    strOrNull(acc.email),
    strOrNull(acc.avatar),
    strOrNull(acc.subscriberCount),
    strOrNull(acc.videoCount),
    strOrNull(acc.accessToken),
    strOrNull(acc.refreshToken),
    strOrNull(acc.scope),
    strOrNull(acc.tokenType),
    strOrNull(acc.expiresAt),
    strOrNull(acc.connectedAt),
    strOrNull(acc.disconnectedAt),
    strOrNull(acc.updatedAt),
    strOrNull(acc.lastError)
   );
   counts.accounts++;
  }

  const insertTarget=db.prepare(`
   INSERT OR REPLACE INTO youtube_targets (
    channel_id, enabled, daily_target, post_times_json, post_slots_json,
    min_ready_stock, auto_produce, auto_publish, updated_at
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for(const [channelId,target] of Object.entries(targets)){
   if(!target||typeof target!=='object')continue;
   insertTarget.run(
    String(channelId),
    target.enabled===false?0:1,
    intOrNull(target.dailyTarget)??1,
    JSON.stringify(Array.isArray(target.postTimes)?target.postTimes:[]),
    JSON.stringify(Array.isArray(target.postSlots)?target.postSlots:[]),
    intOrNull(target.minReadyStock)??3,
    boolInt(target.autoProduce),
    boolInt(target.autoPublish),
    strOrNull(target.updatedAt)
   );
   counts.targets++;
  }

  const insertUpload=db.prepare(`
   INSERT INTO youtube_uploads (
    project_id, video_id, url, channel_id, channel_title, title,
    privacy_status, thumbnail_uploaded, thumbnail_error, uploaded_at
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for(const [projectId,list] of Object.entries(uploads)){
   if(!Array.isArray(list))continue;
   // Legacy JSON stores newest first; insert in reverse so ORDER BY id DESC matches.
   for(let i=list.length-1;i>=0;i--){
    const u=list[i];
    if(!u||typeof u!=='object'||!u.videoId)continue;
    insertUpload.run(
     String(projectId),
     String(u.videoId),
     String(u.url??''),
     String(u.channelId??''),
     String(u.channelTitle??''),
     String(u.title??''),
     String(u.privacyStatus??'public'),
     boolInt(u.thumbnailUploaded),
     strOrNull(u.thumbnailError),
     String(u.uploadedAt??new Date().toISOString())
    );
    counts.uploads++;
   }
  }

  const insertContent=db.prepare(`
   INSERT OR REPLACE INTO youtube_content (
    id, sort_order, channel_id, title, notes, agent, skill, style,
    audio, resolution, timeout_seconds, project_id, job_id, created_at, updated_at
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  content.forEach((item,index)=>{
   if(!item||typeof item!=='object'||!item.id)return;
   insertContent.run(
    String(item.id),
    index,
    String(item.channelId??''),
    String(item.title??''),
    String(item.notes??''),
    String(item.agent??''),
    String(item.skill??''),
    String(item.style??''),
    String(item.audio??''),
    String(item.resolution??''),
    numOrZero(item.timeoutSeconds),
    strOrNull(item.projectId),
    strOrNull(item.jobId),
    String(item.createdAt??new Date().toISOString()),
    String(item.updatedAt??item.createdAt??new Date().toISOString())
   );
   counts.content++;
  });

  const channelIds=new Set([...Object.keys(lastSlots),...Object.keys(lastStates)]);
  const insertAutoState=db.prepare(`
   INSERT OR REPLACE INTO youtube_automation_state (
    channel_id, last_slot, schedule_state, produce_state
   ) VALUES (?, ?, ?, ?)
  `);
  for(const channelId of channelIds){
   const st=lastStates[channelId]&&typeof lastStates[channelId]==='object'?lastStates[channelId]:{};
   insertAutoState.run(
    String(channelId),
    strOrNull(lastSlots[channelId]),
    strOrNull(st.scheduleState),
    strOrNull(st.produceState)
   );
   counts.automationStates++;
  }

  const insertLog=db.prepare(`
   INSERT INTO youtube_automation_logs (
    at, level, category, channel_id, channel_title, message, url
   ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  // Legacy JSON stores newest first; insert in reverse so ORDER BY id DESC matches.
  for(let i=logs.length-1;i>=0;i--){
   const entry=logs[i];
   if(!entry||typeof entry!=='object')continue;
   insertLog.run(
    String(entry.at??new Date().toISOString()),
    String(entry.level??'info'),
    String(entry.category??'sistem'),
    strOrNull(entry.channelId),
    strOrNull(entry.channelTitle),
    String(entry.message??''),
    strOrNull(entry.url)
   );
   counts.automationLogs++;
  }

  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run('migrated_from_json',new Date().toISOString());
 });

 return {migrated:true,counts};
}

export function recordNcTtsEta(db,jumlahKarakter,waktu){
 const chars=Math.max(1,Math.trunc(Number(jumlahKarakter)||0));
 const secs=Number(waktu);
 if(!db||!Number.isFinite(secs)||secs<=0)return;
 db.prepare('INSERT INTO "eta-nc-tts" (jumlah_karakter, waktu) VALUES (?, ?)').run(chars,Math.round(secs*1000)/1000);
}
export function estimateNcTtsEta(db,jumlahKarakter){
 const chars=Math.max(1,Math.trunc(Number(jumlahKarakter)||0));
 if(!db)return {etaSeconds:Math.round((3+chars*0.04)*10)/10,samples:0,avgSecondsPerChar:0.04};
 const rows=db.prepare('SELECT jumlah_karakter, waktu FROM "eta-nc-tts" ORDER BY id DESC LIMIT 100').all();
 if(!rows.length){
  return {etaSeconds:Math.round((3+chars*0.04)*10)/10,samples:0,avgSecondsPerChar:0.04};
 }
 let sumX=0,sumY=0,sumXX=0,sumXY=0;
 for(const r of rows){
  const x=Math.max(1,Number(r.jumlah_karakter)||1);
  const y=Math.max(0,Number(r.waktu)||0);
  sumX+=x;sumY+=y;sumXX+=x*x;sumXY+=x*y;
 }
 const n=rows.length;
 const avgSecPerChar=sumX>0?sumY/sumX:0.04;
 let eta=avgSecPerChar*chars;
 if(n>=2){
  const denom=n*sumXX-sumX*sumX;
  if(denom>0){
   const slope=(n*sumXY-sumX*sumY)/denom;
   const intercept=(sumY-slope*sumX)/n;
   if(slope>0&&intercept>=0)eta=intercept+slope*chars;
  }
 }
 if(!Number.isFinite(eta)||eta<1)eta=Math.max(1,sumY/n);
 return {
  etaSeconds:Math.round(eta*10)/10,
  samples:n,
  avgSecondsPerChar:Math.round(avgSecPerChar*10000)/10000,
 };
}

export function openStudioDb(root=ROOT){
 const dbFile=studioDbPath(root);
 mkdirSync(path.dirname(dbFile),{recursive:true});
 const db=new DatabaseSync(dbFile);
 try{chmodSync(dbFile,0o600);}catch{}
 db.exec('PRAGMA journal_mode = WAL;');
 db.exec('PRAGMA synchronous = NORMAL;');
 db.exec('PRAGMA busy_timeout = 5000;');
 db.exec('PRAGMA foreign_keys = ON;');
 db.exec(SCHEMA_SQL);
 try{db.exec("ALTER TABLE youtube_uploads ADD COLUMN kind TEXT NOT NULL DEFAULT 'video';");}catch{}
 migrateFromJson(db,root);
 try{chmodSync(dbFile,0o600);}catch{}
 return db;
}
