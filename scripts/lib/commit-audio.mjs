import {execFile} from 'node:child_process';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {promisify} from 'node:util';

const execFileAsync=promisify(execFile);
const queues=new Map();

const isDisabled=(env,key)=>{
 const raw=String(env[key]??'').trim().toLowerCase();
 return raw==='0'||raw==='false'||raw==='no'||raw==='off';
};

async function runGit(cwd,args,env){
 const {stdout}=await execFileAsync('git',args,{cwd,env,maxBuffer:10*1024*1024});
 return stdout;
}

async function hasOriginRemote(cwd,env){
 try{
  const out=(await runGit(cwd,['remote'],env)).trim();
  return out.split('\n').map(s=>s.trim()).includes('origin');
 }catch{
  return false;
 }
}

async function tryPush(cwd,env){
 if(isDisabled(env,'AUTO_PUSH_DATA_AUDIO'))return {pushed:false,pushError:null};
 if(!await hasOriginRemote(cwd,env))return {pushed:false,pushError:null};
 try{
  await runGit(cwd,['push'],env);
  return {pushed:true,pushError:null};
 }catch(firstError){
  const msg=String(firstError.stderr||firstError.message||'');
  const isNonFastForward=/non-fast-forward|fetch first|rejected|behind its remote/i.test(msg);
  if(!isNonFastForward)return {pushed:false,pushError:msg.trim()||'git push gagal'};
  try{
   await runGit(cwd,['pull','--rebase','--autostash'],env);
   await runGit(cwd,['push'],env);
   return {pushed:true,pushError:null};
  }catch(retryError){
   try{await runGit(cwd,['rebase','--abort'],env);}catch{}
   const retryMsg=String(retryError.stderr||retryError.message||'git pull --rebase / push gagal');
   return {pushed:false,pushError:retryMsg.trim()};
  }
 }
}

async function performStandaloneCommit(audioDir,projectId,env){
 const status=(await runGit(audioDir,['status','--porcelain','-uall'],env)).trim();
 if(!status)return {committed:false,pushed:false,reason:'clean'};

 const files=status.split('\n').filter(Boolean).length;
 const message=`chore(data-audio): arsip audio ${projectId}`;

 await runGit(audioDir,['add','-A'],env);
 await runGit(audioDir,['commit','-m',message],env);

 const {pushed,pushError}=await tryPush(audioDir,env);
 return {committed:true,pushed,files,message,...(pushError?{pushError}:{})};
}

async function performMonorepoCommit(root,projectId,env){
 const status=(await runGit(root,['status','--porcelain','-uall','--','data-audio/'],env)).trim();
 if(!status)return {committed:false,pushed:false,reason:'clean'};

 const files=status.split('\n').filter(Boolean).length;
 const message=`chore(data-audio): arsip audio ${projectId}`;

 await runGit(root,['add','-A','--','data-audio/'],env);
 await runGit(root,['commit','--only','-m',message,'--','data-audio/'],env);
 return {committed:true,pushed:false,files,message};
}

async function performCommit(root,projectId,env){
 if(isDisabled(env,'AUTO_COMMIT_DATA_AUDIO'))return {committed:false,pushed:false,reason:'disabled'};
 const audioDir=path.join(root,'data-audio');
 if(!existsSync(audioDir))return {committed:false,pushed:false,reason:'no-data-audio'};
 if(existsSync(path.join(audioDir,'.git'))){
  return performStandaloneCommit(audioDir,projectId,env);
 }
 if(!existsSync(path.join(root,'.git')))return {committed:false,pushed:false,reason:'no-git'};
 return performMonorepoCommit(root,projectId,env);
}

/**
 * Commit (dan auto-push pada mode repo terpisah) khusus data-audio/ secara serial & non-blocking.
 * Mendukung mode repo terpisah (data-audio/.git) maupun fallback monorepo (.git di root).
 */
export function commitDataAudio(root,projectId,{env=process.env}={}){
 const key=path.resolve(root);
 const prev=queues.get(key)??Promise.resolve();
 const next=prev.catch(()=>{}).then(()=>performCommit(root,projectId,env));
 queues.set(key,next.catch(()=>{}));
 return next;
}
