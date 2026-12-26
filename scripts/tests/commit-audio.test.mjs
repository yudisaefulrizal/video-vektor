import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {commitDataAudio} from '../lib/commit-audio.mjs';

function makeTempDir(t){
 const dir=mkdtempSync(path.join(os.tmpdir(),'video-commit-audio-test-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 return dir;
}

const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();

test('commitDataAudio skips cleanly when repo, data-audio, or flag is absent/disabled',async t=>{
 const dir=makeTempDir(t);
 assert.deepEqual(await commitDataAudio(dir,'demo-proj'),{committed:false,pushed:false,reason:'no-data-audio'});
 assert.deepEqual(await commitDataAudio(dir,'demo-proj',{env:{AUTO_COMMIT_DATA_AUDIO:'false'}}),{committed:false,pushed:false,reason:'disabled'});
 assert.deepEqual(await commitDataAudio(dir,'demo-proj',{env:{AUTO_COMMIT_DATA_AUDIO:'0'}}),{committed:false,pushed:false,reason:'disabled'});

 git(dir,'init');
 assert.deepEqual(await commitDataAudio(dir,'demo-proj'),{committed:false,pushed:false,reason:'no-data-audio'});

 mkdirSync(path.join(dir,'data-audio'),{recursive:true});
 const bare=makeTempDir(t);
 assert.deepEqual(await commitDataAudio(bare,'demo-proj'),{committed:false,pushed:false,reason:'no-data-audio'});
 mkdirSync(path.join(bare,'data-audio'),{recursive:true});
 assert.deepEqual(await commitDataAudio(bare,'demo-proj'),{committed:false,pushed:false,reason:'no-git'});
});

test('commitDataAudio standalone mode commits, auto-pushes, respects opt-out, and isolates parent repo',async t=>{
 const root=makeTempDir(t);
 const remote=makeTempDir(t);
 git(remote,'init','--bare','-b','main');

 // Parent repo with an unrelated staged file
 git(root,'init','-b','main');
 git(root,'config','user.email','test@example.com');
 git(root,'config','user.name','Test User');
 writeFileSync(path.join(root,'README.md'),'root\n');
 git(root,'add','README.md');
 git(root,'commit','-m','root init');
 writeFileSync(path.join(root,'other.txt'),'keep staged\n');
 git(root,'add','other.txt');

 // Dedicated data-audio repo pointing at local bare remote
 const audioDir=path.join(root,'data-audio');
 mkdirSync(audioDir,{recursive:true});
 git(audioDir,'init','-b','main');
 git(audioDir,'config','user.email','test@example.com');
 git(audioDir,'config','user.name','Test User');
 git(audioDir,'remote','add','origin',remote);
 writeFileSync(path.join(audioDir,'index.json'),'{}');
 git(audioDir,'add','-A');
 git(audioDir,'commit','-m','audio init');
 git(audioDir,'push','-u','origin','main');

 // New audio pair -> auto-commit + auto-push
 writeFileSync(path.join(audioDir,'0001.mp3'),'fake-mp3');
 writeFileSync(path.join(audioDir,'0001.json'),'{"text":"Halo"}');
 const res1=await commitDataAudio(root,'video-standalone');
 assert.equal(res1.committed,true);
 assert.equal(res1.pushed,true);
 assert.equal(res1.files,2);
 assert.equal(res1.message,'chore(data-audio): arsip audio video-standalone');
 assert.equal(git(remote,'log','-1','--pretty=%s'),'chore(data-audio): arsip audio video-standalone');
 assert.equal(git(root,'diff','--cached','--name-only'),'other.txt');

 // Clean no-op
 assert.deepEqual(await commitDataAudio(root,'video-standalone'),{committed:false,pushed:false,reason:'clean'});

 // AUTO_PUSH_DATA_AUDIO=false commits locally without pushing
 writeFileSync(path.join(audioDir,'0002.mp3'),'fake-mp3-2');
 const res2=await commitDataAudio(root,'video-local-only',{env:{AUTO_PUSH_DATA_AUDIO:'false'}});
 assert.equal(res2.committed,true);
 assert.equal(res2.pushed,false);
 assert.equal(res2.files,1);
 assert.equal(git(audioDir,'log','-1','--pretty=%s'),'chore(data-audio): arsip audio video-local-only');
 assert.equal(git(remote,'log','-1','--pretty=%s'),'chore(data-audio): arsip audio video-standalone');
});

test('commitDataAudio fallback monorepo mode commits only data-audio files and preserves unrelated staged changes',async t=>{
 const dir=makeTempDir(t);
 git(dir,'init');
 git(dir,'config','user.email','test@example.com');
 git(dir,'config','user.name','Test User');

 writeFileSync(path.join(dir,'README.md'),'init\n');
 git(dir,'add','README.md');
 git(dir,'commit','-m','initial');

 writeFileSync(path.join(dir,'other.txt'),'keep staged\n');
 git(dir,'add','other.txt');

 const audioDir=path.join(dir,'data-audio');
 mkdirSync(audioDir,{recursive:true});
 writeFileSync(path.join(audioDir,'0001.mp3'),'fake-mp3');
 writeFileSync(path.join(audioDir,'0001.json'),'{"text":"Halo"}');
 writeFileSync(path.join(audioDir,'index.json'),'{}');

 const result=await commitDataAudio(dir,'video-demo');
 assert.equal(result.committed,true);
 assert.equal(result.pushed,false);
 assert.equal(result.files,3);
 assert.equal(result.message,'chore(data-audio): arsip audio video-demo');

 assert.equal(git(dir,'log','-1','--pretty=%s'),'chore(data-audio): arsip audio video-demo');
 const committedFiles=git(dir,'show','--pretty=','--name-only','HEAD').split('\n').sort();
 assert.deepEqual(committedFiles,['data-audio/0001.json','data-audio/0001.mp3','data-audio/index.json']);
 assert.equal(git(dir,'diff','--cached','--name-only'),'other.txt');
 assert.deepEqual(await commitDataAudio(dir,'video-demo'),{committed:false,pushed:false,reason:'clean'});
});
