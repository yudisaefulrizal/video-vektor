import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync,statSync,writeFileSync,utimesSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {openStudioDb,studioDbPath} from '../lib/studio-db.mjs';
import {StudioStore} from '../lib/studio-store.mjs';
import {YouTubeAccountStore} from '../lib/youtube-auth.mjs';
import {YouTubeTargetStore} from '../lib/youtube-target.mjs';
import {YouTubeUploader} from '../lib/youtube-upload.mjs';
import {YouTubeContentStore} from '../lib/youtube-content.mjs';
import {YouTubeAutomation} from '../lib/youtube-automation.mjs';

function makeTempRoot(t){
 const root=mkdtempSync(path.join(os.tmpdir(),'video-studio-db-test-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 return root;
}

test('legacy JSON files migrate cleanly, idempotently, and with mode 0600',t=>{
 const root=makeTempRoot(t);
 const studioDir=path.join(root,'.cache/video-pipeline/studio');
 mkdirSync(studioDir,{recursive:true});

 writeFileSync(path.join(studioDir,'jobs.json'),JSON.stringify([
  {id:'job-1',title:'Video Satu',projectId:'video-satu',state:'completed',createdAt:'2026-12-01T00:00:00Z',autoRetries:0},
  {id:'job-2',kind:'upgrade',title:'Video Dua',theme:'Tema Dua',projectId:'video-dua',state:'failed',createdAt:'2026-12-02T00:00:00Z',error:'Boom',stopRequested:true,autoRetries:1}
 ]));
 writeFileSync(path.join(studioDir,'youtube-accounts.json'),JSON.stringify([
  {id:'UC1',title:'Channel 1',accessToken:'at-1',refreshToken:'rt-1',connectedAt:'2026-12-01T00:00:00Z'}
 ]));
 writeFileSync(path.join(studioDir,'youtube-targets.json'),JSON.stringify({
  UC1:{enabled:true,dailyTarget:2,postTimes:['09:00','18:00'],postSlots:[{label:'Slot 1 (Pagi)',time:'09:00',enabled:true},{label:'Slot 2 (Siang)',time:'13:00',enabled:false},{label:'Slot 3 (Malam)',time:'18:00',enabled:true}],minReadyStock:4,autoProduce:true,autoPublish:false,updatedAt:'2026-12-02T00:00:00Z'}
 }));
 writeFileSync(path.join(studioDir,'youtube-uploads.json'),JSON.stringify({
  'video-satu':[
   {videoId:'v-newest',url:'https://youtu.be/v-newest',channelId:'UC1',channelTitle:'Channel 1',title:'Newest',privacyStatus:'public',thumbnailUploaded:true,thumbnailError:null,uploadedAt:'2026-12-03T00:00:00Z'},
   {videoId:'v-older',url:'https://youtu.be/v-older',channelId:'UC1',channelTitle:'Channel 1',title:'Older',privacyStatus:'public',thumbnailUploaded:false,thumbnailError:'err',uploadedAt:'2026-12-02T00:00:00Z'}
  ]
 }));
 writeFileSync(path.join(studioDir,'youtube-content.json'),JSON.stringify([
  {id:'c-top',channelId:'UC1',title:'Top Item',notes:'',agent:'agy',skill:'kurzgesagt',style:'hibrid-realistis',audio:'nc-tts',resolution:'1080p',timeoutSeconds:0,projectId:null,jobId:null,createdAt:'2026-12-03T00:00:00Z',updatedAt:'2026-12-03T00:00:00Z'},
  {id:'c-bot',channelId:'UC1',title:'Bottom Item',notes:'n',agent:'agy',skill:'kurzgesagt',style:'hibrid-realistis',audio:'elevenlabs',resolution:'1080p',timeoutSeconds:30,projectId:'video-satu',jobId:'job-1',createdAt:'2026-12-01T00:00:00Z',updatedAt:'2026-12-01T00:00:00Z'}
 ]));
 writeFileSync(path.join(studioDir,'youtube-automation.json'),JSON.stringify({
  lastSlots:{UC1:'2026-12-03|09:00'},
  lastStates:{UC1:{scheduleState:'active',produceState:'sufficient'}},
  logs:[
   {at:'2026-12-03T02:00:00Z',level:'success',category:'publis',channelId:'UC1',channelTitle:'Channel 1',message:'Newest log',url:'https://youtu.be/v-newest'},
   {at:'2026-12-01T02:00:00Z',level:'info',category:'sistem',channelId:null,channelTitle:null,message:'Older log',url:null}
  ]
 }));

 // First open triggers migration
 const db1=openStudioDb(root);
 const mode=statSync(studioDbPath(root)).mode&0o777;
 assert.equal(mode,0o600);
 db1.close();

 // Second open must be idempotent (no duplicated rows)
 const db2=openStudioDb(root);
 t.after(()=>db2.close());

 const store=new StudioStore({root,db:db2});
 assert.deepEqual(store.jobs.map(j=>j.id),['job-1','job-2']);
 assert.equal(store.jobs[1].kind,'upgrade');
 assert.equal(store.jobs[1].theme,'Tema Dua');
 assert.equal(store.jobs[1].stopRequested,true);

 const yt=new YouTubeAccountStore({root,db:db2});
 assert.equal(yt.accounts.length,1);
 assert.equal(yt.find('UC1').refreshToken,'rt-1');

 const targets=new YouTubeTargetStore({root,db:db2});
 assert.equal(targets.get('UC1').minReadyStock,4);
 assert.equal(targets.get('UC1').autoProduce,true);
 assert.equal(targets.get('UC1').autoPublish,false);

 const uploader=new YouTubeUploader({root,db:db2,youtube:yt});
 assert.deepEqual(uploader.listForProject('video-satu').map(u=>u.videoId),['v-newest','v-older']);
 assert.equal(uploader.listForProject('video-satu')[0].thumbnailUploaded,true);

 const content=new YouTubeContentStore({root,db:db2});
 assert.deepEqual(content.items.map(i=>i.id),['c-top','c-bot']);
 assert.equal(content.items[1].projectId,'video-satu');

 const auto=new YouTubeAutomation({root,db:db2,store,youtube:yt,uploader,content,targets});
 assert.equal(auto.state.lastSlots.UC1,'2026-12-03|09:00');
 assert.equal(auto.state.lastStates.UC1.scheduleState,'active');
 assert.deepEqual(auto.state.logs.map(l=>l.message),['Newest log','Older log']);
});

test('all six stores persist mutations across restarts',t=>{
 const root=makeTempRoot(t);
 const db1=openStudioDb(root);
 const store1=new StudioStore({root,db:db1});
 const yt1=new YouTubeAccountStore({root,db:db1});
 const targets1=new YouTubeTargetStore({root,db:db1});
 const uploader1=new YouTubeUploader({root,db:db1,youtube:yt1});
 const content1=new YouTubeContentStore({root,db:db1});
 const auto1=new YouTubeAutomation({root,db:db1,store:store1,youtube:yt1,uploader:uploader1,content:content1,targets:targets1});

 const job=store1.create({title:'Persistensi SQLite',audio:'nc-tts'});
 yt1.accounts.push({id:'UC-persist',title:'Persist Ch',refreshToken:'rt-x',connectedAt:'2026-12-01T00:00:00Z'});
 yt1.save();
 targets1.set('UC-persist',{enabled:true,minReadyStock:5,autoProduce:true,autoPublish:true,postSlots:[{time:'09:00',enabled:true},{time:'13:00',enabled:false},{time:'18:00',enabled:false}]});
 uploader1.recordUpload(job.projectId,{videoId:'vid-p',url:'https://youtu.be/vid-p',channelId:'UC-persist',channelTitle:'Persist Ch',title:'Persist',privacyStatus:'public',thumbnailUploaded:true,thumbnailError:null,uploadedAt:'2026-12-02T00:00:00Z'});
 const item1=content1.create('UC-persist',{title:'Item Pertama',audio:'nc-tts'});
 const {added}=content1.bulkCreate('UC-persist',[{tema:'Bulk Satu'},{tema:'Bulk Dua'}],{audio:'nc-tts'});
 assert.equal(added.length,2);
 content1.linkJob(item1.id,job);
 auto1.state.lastSlots['UC-persist']='2026-12-02|09:00';
 auto1.save();
 auto1.addLog({level:'info',category:'sistem',channelId:'UC-persist',channelTitle:'Persist Ch',message:'Test log'});
 db1.close();

 const db2=openStudioDb(root);
 t.after(()=>db2.close());
 const store2=new StudioStore({root,db:db2});
 const yt2=new YouTubeAccountStore({root,db:db2});
 const targets2=new YouTubeTargetStore({root,db:db2});
 const uploader2=new YouTubeUploader({root,db:db2,youtube:yt2});
 const content2=new YouTubeContentStore({root,db:db2});
 const auto2=new YouTubeAutomation({root,db:db2,store:store2,youtube:yt2,uploader:uploader2,content:content2,targets:targets2});

 assert.equal(store2.jobs.length,1);
 assert.equal(store2.jobs[0].id,job.id);
 assert.equal(yt2.find('UC-persist').refreshToken,'rt-x');
 assert.equal(targets2.get('UC-persist').minReadyStock,5);
 assert.equal(uploader2.listForProject(job.projectId)[0].videoId,'vid-p');
 assert.deepEqual(content2.items.map(i=>i.title),['Bulk Satu','Bulk Dua','Item Pertama']);
 assert.equal(content2.find(item1.id).projectId,job.projectId);
 assert.equal(auto2.state.lastSlots['UC-persist'],'2026-12-02|09:00');
 assert.equal(auto2.state.logs[0].message,'Test log');
});

test('StudioStore.results cache detects add, modify, and delete cleanly',t=>{
 const root=makeTempRoot(t);
 const store=new StudioStore({root});
 t.after(()=>store.closeDb());

 const proj='demo-cache';
 const outDir=path.join(root,'hasil',proj);
 const cacheDir=path.join(root,'.cache/video-pipeline/projects',proj);
 mkdirSync(outDir,{recursive:true});
 mkdirSync(cacheDir,{recursive:true});
 const videoFile=path.join(outDir,'video.mp4');
 const metaFile=path.join(cacheDir,'project.json');

 writeFileSync(videoFile,'12345');
 writeFileSync(metaFile,JSON.stringify({title:'Judul Awal'}));
 let res=store.results();
 assert.equal(res.length,1);
 assert.equal(res[0].title,'Judul Awal');

 // Same stats -> same cached object reference
 const resAgain=store.results();
 assert.equal(resAgain[0],res[0]);

 // Modifying project.json updates mtime and invalidates cache
 writeFileSync(metaFile,JSON.stringify({title:'Judul Baru'}));
 const future=new Date(Date.now()+5000);
 utimesSync(metaFile,future,future);
 res=store.results();
 assert.equal(res[0].title,'Judul Baru');

 // Deleting hasil/<proj> clears it from results and cache
 rmSync(outDir,{recursive:true,force:true});
 assert.deepEqual(store.results(),[]);
 assert.equal(store._resultsCache.has(proj),false);
});

test('YouTubeContentStore.listForChannel calls store.results() at most once',t=>{
 const root=makeTempRoot(t);
 const db=openStudioDb(root);
 t.after(()=>db.close());
 const content=new YouTubeContentStore({root,db});
 content.create('UC-ch',{title:'Konten Satu',audio:'nc-tts'});
 content.create('UC-ch',{title:'Konten Dua',audio:'nc-tts'});
 content.create('UC-ch',{title:'Konten Tiga',audio:'nc-tts'});

 let calls=0;
 const fakeStore={
  jobs:[],
  results(){calls++;return [];}
 };
 const items=content.listForChannel('UC-ch',{store:fakeStore});
 assert.equal(items.length,3);
 assert.equal(calls,1);
});
