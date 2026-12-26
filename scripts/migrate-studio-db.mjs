import {chmodSync,copyFileSync,existsSync,mkdirSync,statSync} from 'node:fs';
import path from 'node:path';
import {ROOT,readJson} from './lib/pipeline.mjs';
import {openStudioDb,studioDbPath} from './lib/studio-db.mjs';

const LEGACY_FILES=[
 'jobs.json',
 'youtube-accounts.json',
 'youtube-targets.json',
 'youtube-uploads.json',
 'youtube-content.json',
 'youtube-automation.json'
];

function backupLegacyJson(root){
 const studioDir=path.join(root,'.cache/video-pipeline/studio');
 const backupDir=path.join(studioDir,'backup-pre-sqlite');
 mkdirSync(backupDir,{recursive:true});
 const backedUp=[];
 for(const name of LEGACY_FILES){
  const src=path.join(studioDir,name);
  if(!existsSync(src))continue;
  const dst=path.join(backupDir,name);
  if(!existsSync(dst)){
   copyFileSync(src,dst);
   if(name==='youtube-accounts.json'){try{chmodSync(dst,0o600);}catch{}}
   backedUp.push(name);
  }
 }
 return {backupDir,backedUp};
}

function expectedCounts(root){
 const studioDir=path.join(root,'.cache/video-pipeline/studio');
 const load=(name,fallback)=>{const file=path.join(studioDir,name);return existsSync(file)?readJson(file):fallback;};
 const jobs=load('jobs.json',[]);
 const accounts=load('youtube-accounts.json',[]);
 const targets=load('youtube-targets.json',{});
 const uploads=load('youtube-uploads.json',{});
 const content=load('youtube-content.json',[]);
 const auto=load('youtube-automation.json',{});
 const stateKeys=new Set([
  ...Object.keys(auto?.lastSlots&&typeof auto.lastSlots==='object'?auto.lastSlots:{}),
  ...Object.keys(auto?.lastStates&&typeof auto.lastStates==='object'?auto.lastStates:{})
 ]);
 const uploadCount=Object.values(uploads&&typeof uploads==='object'?uploads:{}).reduce((n,list)=>n+(Array.isArray(list)?list.filter(u=>u&&u.videoId).length:0),0);
 return {
  jobs:Array.isArray(jobs)?jobs.filter(j=>j&&j.id).length:0,
  accounts:Array.isArray(accounts)?accounts.filter(a=>a&&a.id).length:0,
  targets:targets&&typeof targets==='object'&&!Array.isArray(targets)?Object.values(targets).filter(v=>v&&typeof v==='object').length:0,
  uploads:uploadCount,
  content:Array.isArray(content)?content.filter(c=>c&&c.id).length:0,
  automationStates:stateKeys.size,
  automationLogs:Array.isArray(auto?.logs)?auto.logs.filter(l=>l&&typeof l==='object').length:0
 };
}

function main(){
 const {backupDir,backedUp}=backupLegacyJson(ROOT);
 console.log(`Backup directory: ${backupDir}`);
 if(backedUp.length)console.log(`Backed up: ${backedUp.join(', ')}`);
 else console.log('Backup files already exist (skipped overwrite).');

 const db=openStudioDb(ROOT);
 const dbFile=studioDbPath(ROOT);
 try{
  const expected=expectedCounts(ROOT);
  const actual={
   jobs:db.prepare('SELECT COUNT(*) AS n FROM jobs').get().n,
   accounts:db.prepare('SELECT COUNT(*) AS n FROM youtube_accounts').get().n,
   targets:db.prepare('SELECT COUNT(*) AS n FROM youtube_targets').get().n,
   uploads:db.prepare('SELECT COUNT(*) AS n FROM youtube_uploads').get().n,
   content:db.prepare('SELECT COUNT(*) AS n FROM youtube_content').get().n,
   automationStates:db.prepare('SELECT COUNT(*) AS n FROM youtube_automation_state').get().n,
   automationLogs:db.prepare('SELECT COUNT(*) AS n FROM youtube_automation_logs').get().n
  };
  const mode=(statSync(dbFile).mode&0o777).toString(8);
  console.log(`\nDatabase: ${dbFile} (mode 0${mode})`);
  console.log('Table               | JSON | SQLite | Status');
  console.log('--------------------+------+--------+-------');
  let mismatch=false;
  for(const key of Object.keys(expected)){
   const ok=actual[key]>=expected[key];
   if(!ok)mismatch=true;
   console.log(`${key.padEnd(19)} | ${String(expected[key]).padStart(4)} | ${String(actual[key]).padStart(6)} | ${actual[key]===expected[key]?'MATCH':ok?'OK (>=)':'MISMATCH'}`);
  }
  const exactMismatch=Object.keys(expected).some(k=>actual[k]!==expected[k]);
  if(mismatch){
   console.error('\nERROR: SQLite row count is less than legacy JSON count!');
   process.exitCode=1;
  }else if(exactMismatch){
   console.log('\nNote: SQLite already contains additional rows beyond the original JSON snapshot.');
  }else{
   console.log('\nSUCCESS: 100% row-count parity verified.');
  }
 }finally{
  db.close();
 }
}

main();
