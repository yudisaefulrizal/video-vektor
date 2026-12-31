import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {mkdtempSync,rmSync,readFileSync,mkdirSync,writeFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {StudioStore} from '../lib/studio-store.mjs';
import {YouTubeAccountStore} from '../lib/youtube-auth.mjs';
import {YouTubeUploader} from '../lib/youtube-upload.mjs';
import {YouTubeContentStore} from '../lib/youtube-content.mjs';
import {YouTubeTargetStore} from '../lib/youtube-target.mjs';
import {YouTubeAutomation} from '../lib/youtube-automation.mjs';
import {pruneProjectAssets} from '../lib/prune-assets.mjs';
import {createStudioServer} from '../studio-server.mjs';

function makeJsonResponse(data,status=200){
 return {ok:status>=200&&status<300,status,json:async()=>data};
}
function fixture(t,{config={clientId:'cid-123',clientSecret:'sec-456',redirectUri:'http://localhost:8077/api/youtube/callback'},fetchFn}={}){
 const root=mkdtempSync(path.join(os.tmpdir(),'video-youtube-test-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 let now=Date.parse('2026-12-24T01:00:00Z');
 const children=[];
 const store=new StudioStore({
  root,
  now:()=>now,
  launch:()=>{const child=new EventEmitter();child.pid=process.pid;child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.kill=()=>queueMicrotask(()=>child.emit('close',1,'SIGTERM'));children.push(child);return child;}
 });
 const calls=[];
 const defaultFetch=async(url,options)=>{
  calls.push({url,options});
  if(url.startsWith('https://oauth2.googleapis.com/token')){
   const body=String(options?.body??'');
   if(body.includes('grant_type=refresh_token'))return makeJsonResponse({access_token:'new-access-token',expires_in:3600,token_type:'Bearer'});
   if(body.includes('code=code-1'))return makeJsonResponse({access_token:'at-1',refresh_token:'rt-1',expires_in:3600,token_type:'Bearer',scope:'youtube.upload youtube.readonly'});
   if(body.includes('code=code-2'))return makeJsonResponse({access_token:'at-2',refresh_token:'rt-2',expires_in:3600,token_type:'Bearer'});
   if(body.includes('code=code-1-relogin'))return makeJsonResponse({access_token:'at-1b',expires_in:3600,token_type:'Bearer'});
  }
  if(url.startsWith('https://www.googleapis.com/youtube/v3/channels')){
   const auth=options?.headers?.Authorization??'';
   if(auth.includes('at-1')||auth.includes('new-access-token'))return makeJsonResponse({items:[{id:'UCchannel001',snippet:{title:'Channel Satu',customUrl:'@channelsatu',thumbnails:{default:{url:'https://yt3.ggpht.com/a1.jpg'}}},statistics:{subscriberCount:'1200',videoCount:'15'}}]});
   if(auth.includes('at-2'))return makeJsonResponse({items:[{id:'UCchannel002',snippet:{title:'Channel Dua',customUrl:'@channeldua'},statistics:{subscriberCount:'50',videoCount:'3'}}]});
  }
  if(url.startsWith('https://www.googleapis.com/oauth2/v2/userinfo')){
   const auth=options?.headers?.Authorization??'';
   if(auth.includes('at-1'))return makeJsonResponse({email:'satu@example.com'});
   if(auth.includes('at-2'))return makeJsonResponse({email:'dua@example.com'});
  }
  if(url.startsWith('https://oauth2.googleapis.com/revoke'))return makeJsonResponse({});
  return makeJsonResponse({error:'Unexpected mock request'},500);
 };
 const youtube=new YouTubeAccountStore({root,now:()=>now,config:()=>config,fetchFn:fetchFn??defaultFetch});
 return {root,store,youtube,calls,children,setNow:v=>now=v};
}

test('unconfigured YouTube store reports configured=false and blocks auth',t=>{
 const f=fixture(t,{config:{clientId:'',clientSecret:'',redirectUri:''}});
 const snap=f.youtube.snapshot({redirectUri:'http://localhost:8077/api/youtube/callback'});
 assert.equal(snap.configured,false);
 assert.equal(snap.redirectUri,'http://localhost:8077/api/youtube/callback');
 assert.deepEqual(snap.accounts,[]);
 assert.throws(()=>f.youtube.beginAuth({redirectUri:'http://localhost:8077/api/youtube/callback'}),/GOOGLE_CLIENT_ID/);
});

test('multi-account OAuth flow validates state, persists accounts, and hides tokens',async t=>{
 const f=fixture(t);
 const authUrl1=new URL(f.youtube.beginAuth());
 const state1=authUrl1.searchParams.get('state');
 assert.ok(state1);
 assert.equal(authUrl1.searchParams.get('access_type'),'offline');

 await assert.rejects(()=>f.youtube.handleCallback({code:'code-1',state:'invalid-state'}),/tidak valid/);
 const acc1=await f.youtube.handleCallback({code:'code-1',state:state1});
 assert.equal(acc1.id,'UCchannel001');
 assert.equal(acc1.title,'Channel Satu');
 assert.equal(acc1.email,'satu@example.com');
 assert.equal(acc1.hasRefreshToken,true);
 assert.equal('accessToken' in acc1,false);
 assert.equal('refreshToken' in acc1,false);

 // State cannot be replayed
 await assert.rejects(()=>f.youtube.handleCallback({code:'code-1',state:state1}),/tidak valid/);

 // Second account
 const state2=new URL(f.youtube.beginAuth()).searchParams.get('state');
 const acc2=await f.youtube.handleCallback({code:'code-2',state:state2});
 assert.equal(acc2.id,'UCchannel002');
 assert.equal(f.youtube.snapshot().accounts.length,2);

 // Re-login same channel without new refresh_token preserves previous refreshToken
 const state3=new URL(f.youtube.beginAuth()).searchParams.get('state');
 const acc1Updated=await f.youtube.handleCallback({code:'code-1-relogin',state:state3});
 assert.equal(acc1Updated.id,'UCchannel001');
 assert.equal(acc1Updated.hasRefreshToken,true);
 const reopened=new YouTubeAccountStore({root:f.root});
 assert.equal(reopened.find('UCchannel001').refreshToken,'rt-1');
 reopened.closeDb();

 // Public snapshot never contains secrets
 const snap=f.youtube.snapshot();
 assert.equal(snap.accounts.length,2);
 for(const a of snap.accounts){
  assert.equal('accessToken' in a,false);
  assert.equal('refreshToken' in a,false);
 }

 // Expired accessToken with valid refreshToken stays 'active' even when calling publicAccount directly
 const rawAcc=f.youtube.find('UCchannel001');
 f.setNow(Date.parse('2026-12-25T01:00:00Z'));
 const pub=f.youtube.publicAccount({...rawAcc});
 assert.equal(pub.hasRefreshToken,true);
 assert.equal(pub.status,'active');
});

test('refreshAccount updates token and handles failure status',async t=>{
 const f=fixture(t);
 const state=new URL(f.youtube.beginAuth()).searchParams.get('state');
 await f.youtube.handleCallback({code:'code-1',state});
 const refreshed=await f.youtube.refreshAccount('UCchannel001');
 assert.equal(refreshed.status,'active');
 assert.equal(refreshed.lastError,null);

 // Simulate revoked refresh token
 const failing=new YouTubeAccountStore({
  root:f.root,
  config:()=>({clientId:'cid-123',clientSecret:'sec-456',redirectUri:'http://localhost:8077/api/youtube/callback'}),
  fetchFn:async()=>makeJsonResponse({error:'invalid_grant',error_description:'Token expired'},400)
 });
 await assert.rejects(()=>failing.refreshAccount('UCchannel001'),/Token gagal diperbarui/);
 const after=failing.snapshot().accounts.find(a=>a.id==='UCchannel001');
 assert.equal(after.status,'error');
 assert.match(after.lastError,/Token expired/);
});

test('HTTP server exposes YouTube auth routes and allows gated OAuth callback with valid state',async t=>{
 const f=fixture(t);
 const app=createStudioServer({root:f.root,store:f.store,youtube:f.youtube,startScheduler:false,publicHosts:['vektor.nuscode.id']});
 app.server.listen(0,'127.0.0.1');await once(app.server,'listening');t.after(()=>app.close());
 const base=`http://127.0.0.1:${app.server.address().port}`;

 // List accounts
 let res=await fetch(`${base}/api/youtube/accounts`);
 assert.equal(res.status,200);
 let body=await res.json();
 assert.equal(body.configured,true);
 assert.deepEqual(body.accounts,[]);

 // Begin auth redirects to Google
 res=await fetch(`${base}/api/youtube/auth`,{redirect:'manual'});
 assert.equal(res.status,302);
 const location=new URL(res.headers.get('location'));
 assert.equal(location.hostname,'accounts.google.com');
 const state=location.searchParams.get('state');

 // Callback even through public Host without cookie works ONLY with valid state
 const cb=await new Promise((resolve,reject)=>http.get({
  host:'127.0.0.1',
  port:app.server.address().port,
  path:`/api/youtube/callback?code=code-1&state=${encodeURIComponent(state)}`,
  headers:{Host:'vektor.nuscode.id'}
 },r=>{r.resume();resolve(r);}).on('error',reject));
 assert.equal(cb.statusCode,303);
 assert.match(cb.headers.location,/^\/#youtube\?connected=UCchannel001$/);

 // Invalid state through public Host stays gated (404)
 const blocked=await new Promise((resolve,reject)=>http.get({
  host:'127.0.0.1',
  port:app.server.address().port,
  path:'/api/youtube/callback?code=code-1&state=bad',
  headers:{Host:'vektor.nuscode.id'}
 },r=>{r.resume();resolve(r);}).on('error',reject));
 assert.equal(blocked.statusCode,404);

 // Refresh via HTTP
 res=await fetch(`${base}/api/youtube/accounts/UCchannel001/refresh`,{method:'POST'});
 assert.equal(res.status,200);
 body=await res.json();
 assert.equal(body.account.id,'UCchannel001');

 // Disconnect keeps channel in list with disconnected status and clears tokens
 res=await fetch(`${base}/api/youtube/accounts/UCchannel001/disconnect`,{method:'POST'});
 assert.equal(res.status,200);
 body=await res.json();
 assert.equal(body.account.id,'UCchannel001');
 assert.equal(body.account.status,'disconnected');
 assert.equal(body.account.hasRefreshToken,false);
 assert.equal(body.accounts.length,1);
 await assert.rejects(()=>f.youtube.getValidAccessToken('UCchannel001'),/terputus/);

 // Delete via HTTP permanently removes channel from list
 res=await fetch(`${base}/api/youtube/accounts/UCchannel001`,{method:'DELETE'});
 assert.equal(res.status,200);
 body=await res.json();
 assert.deepEqual(body.accounts,[]);
});

test('YouTubeUploader uploads video as public with thumbnail and records history',async t=>{
 const f=fixture(t);
 const state=new URL(f.youtube.beginAuth()).searchParams.get('state');
 await f.youtube.handleCallback({code:'code-1',state});

 const projectDir=path.join(f.root,'hasil','demo-video');
 mkdirSync(projectDir,{recursive:true});
 writeFileSync(path.join(projectDir,'video.mp4'),'fake-mp4-bytes');
 writeFileSync(path.join(projectDir,'thumbnail.png'),'fake-png-bytes');

 const seen=[];
 const uploader=new YouTubeUploader({
  root:f.root,
  youtube:f.youtube,
  now:()=>Date.parse('2026-12-24T02:10:00Z'),
  fetchFn:async(url,options)=>{
   seen.push({url,options});
   if(url.startsWith('https://www.googleapis.com/upload/youtube/v3/videos?')){
    const meta=JSON.parse(options.body);
    assert.equal(meta.status.privacyStatus,'public');
    assert.equal(meta.snippet.title,'Judul Demo');
    return {ok:true,status:200,headers:new Headers({location:'https://upload.example.com/session-1'}),json:async()=>({})};
   }
   if(url==='https://upload.example.com/session-1'){
    return makeJsonResponse({id:'ytVid123'});
   }
   if(url.startsWith('https://www.googleapis.com/upload/youtube/v3/thumbnails/set')){
    return makeJsonResponse({items:[{}]});
   }
   return makeJsonResponse({error:'Unexpected'},500);
  }
 });

 const app=createStudioServer({root:f.root,store:f.store,youtube:f.youtube,uploader,startScheduler:false});
 app.server.listen(0,'127.0.0.1');await once(app.server,'listening');t.after(()=>app.close());
 const base=`http://127.0.0.1:${app.server.address().port}`;

 let res=await fetch(`${base}/api/projects/demo-video/youtube-upload`,{
  method:'POST',
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({channelId:'UCchannel001',title:'Judul Demo',description:'Deskripsi demo',includeThumbnail:true})
 });
 assert.equal(res.status,201);
 let body=await res.json();
 assert.equal(body.upload.videoId,'ytVid123');
 assert.equal(body.upload.url,'https://youtu.be/ytVid123');
 assert.equal(body.upload.privacyStatus,'public');
 assert.equal(body.upload.thumbnailUploaded,true);

 res=await fetch(`${base}/api/projects/demo-video/youtube-uploads`);
 assert.equal(res.status,200);
 body=await res.json();
 assert.equal(body.uploads.length,1);
 assert.equal(body.uploads[0].channelId,'UCchannel001');
 assert.equal(seen.length,3);
});

test('channel content list supports add, produce, live status, and delete',async t=>{
 const f=fixture(t);
 const state=new URL(f.youtube.beginAuth()).searchParams.get('state');
 await f.youtube.handleCallback({code:'code-1',state});
 const app=createStudioServer({root:f.root,store:f.store,youtube:f.youtube,startScheduler:false});
 app.server.listen(0,'127.0.0.1');await once(app.server,'listening');t.after(()=>app.close());
 const base=`http://127.0.0.1:${app.server.address().port}`;

 // Initially empty
 let res=await fetch(`${base}/api/youtube/accounts/UCchannel001/content`);
 assert.equal(res.status,200);
 let body=await res.json();
 assert.equal(body.channel.id,'UCchannel001');
 assert.deepEqual(body.items,[]);

 // Add content item
 res=await fetch(`${base}/api/youtube/accounts/UCchannel001/content`,{
  method:'POST',
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({
   title:'Rahasia Laut Dalam',
   notes:'Fokus pada tekanan air',
   agent:'agy',
   skill:'kurzgesagt',
   style:'hibrid-realistis',
   audio:'nc-tts',
   resolution:'1080p'
  })
 });
 assert.equal(res.status,201);
 body=await res.json();
 const itemId=body.item.id;
 assert.equal(body.item.productionStatus,'draft');
 assert.equal(body.item.productionLabel,'Belum dibuat');
 assert.equal(body.item.publishStatus,'unpublished');
 assert.equal(body.item.publishLabel,'Belum dipublis');

 // Produce sends item to studio queue and updates live status
 res=await fetch(`${base}/api/youtube/content/${encodeURIComponent(itemId)}/produce`,{method:'POST'});
 assert.equal(res.status,201);
 body=await res.json();
 assert.equal(body.item.jobId,body.job.id);
 assert.equal(body.item.projectId,body.job.projectId);
 assert.equal(body.item.productionStatus,'running');
 // Finish mock child cleanly so app.close() does not wait for it
 f.children[0]?.emit('close',0);

 // Delete removes item from content list
 res=await fetch(`${base}/api/youtube/content/${encodeURIComponent(itemId)}`,{method:'DELETE'});
 assert.equal(res.status,200);
 body=await res.json();
 assert.deepEqual(body.items,[]);

 // Bulk import matching contoh-impor-konten.json format skips duplicates & invalid entries
 res=await fetch(`${base}/api/youtube/accounts/UCchannel001/content/import`,{
  method:'POST',
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({
   items:[
    {tema:'Literasi keuangan'},
    {tema:'Kesehatan sehari-hari'},
    {tema:'literasi keuangan'},
    {tema:'ab'}
   ],
   defaults:{agent:'agy',skill:'kurzgesagt',style:'hibrid-realistis',audio:'elevenlabs',resolution:'1080p'}
  })
 });
 assert.equal(res.status,201);
 body=await res.json();
 assert.equal(body.added,2);
 assert.equal(body.skipped.length,2);
 assert.equal(body.items.length,2);
 assert.equal(body.items[0].title,'Literasi keuangan');
 assert.equal(body.items[0].audio,'elevenlabs');
 assert.equal(body.items[1].title,'Kesehatan sehari-hari');
});

test('channel content target supports defaults, validation, save, and live stats',async t=>{
 const f=fixture(t);
 const state=new URL(f.youtube.beginAuth()).searchParams.get('state');
 await f.youtube.handleCallback({code:'code-1',state});
 const app=createStudioServer({root:f.root,store:f.store,youtube:f.youtube,startScheduler:false});
 app.server.listen(0,'127.0.0.1');await once(app.server,'listening');t.after(()=>app.close());
 const base=`http://127.0.0.1:${app.server.address().port}`;

 // Default target uses 3 slots with only Slot 3 (18:00) active
 let res=await fetch(`${base}/api/youtube/accounts/UCchannel001/target`);
 assert.equal(res.status,200);
 let body=await res.json();
 assert.equal(body.target.dailyTarget,1);
 assert.equal(body.target.minReadyStock,3);
 assert.equal(body.target.postSlots.length,3);
 assert.deepEqual(body.target.postTimes,['18:00']);
 assert.equal(body.stats.readyCount,0);
 assert.equal(body.stats.stockHealthy,false);
 assert.equal(body.stats.stockDeficit,3);

 // Duplicate active slot times rejected
 res=await fetch(`${base}/api/youtube/accounts/UCchannel001/target`,{
  method:'PUT',
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({
   minReadyStock:4,
   postSlots:[
    {time:'09:00',enabled:true},
    {time:'09:00',enabled:true},
    {time:'18:00',enabled:false}
   ]
  })
 });
 assert.equal(res.status,400);

 // Save valid 3 slots (2 active -> dailyTarget automatically 2)
 res=await fetch(`${base}/api/youtube/accounts/UCchannel001/target`,{
  method:'PUT',
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({
   enabled:true,
   minReadyStock:4,
   postSlots:[
    {time:'09:00',enabled:true},
    {time:'13:00',enabled:false},
    {time:'18:00',enabled:true}
   ],
   autoProduce:true,
   autoPublish:false
  })
 });
 assert.equal(res.status,200);
 body=await res.json();
 assert.equal(body.target.dailyTarget,2);
 assert.equal(body.target.minReadyStock,4);
 assert.deepEqual(body.target.postTimes,['09:00','18:00']);
 assert.equal(body.target.autoProduce,true);
 assert.equal(body.target.autoPublish,false);
 assert.equal(body.stats.stockDeficit,4);
 assert.ok(body.stats.nextPost?.time);

 // All slots disabled -> dailyTarget 0, nextPost null
 res=await fetch(`${base}/api/youtube/accounts/UCchannel001/target`,{
  method:'PUT',
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({
   enabled:true,
   minReadyStock:3,
   postSlots:[
    {time:'09:00',enabled:false},
    {time:'13:00',enabled:false},
    {time:'18:00',enabled:false}
   ]
  })
 });
 assert.equal(res.status,200);
 body=await res.json();
 assert.equal(body.target.dailyTarget,0);
 assert.deepEqual(body.target.postTimes,[]);
 assert.equal(body.stats.nextPost,null);
});

test('YouTubeAutomation pauses schedule on empty stock and pauses auto-produce when no drafts exist',async t=>{
 const f=fixture(t);
 // 2026-12-24 18:01 WIB = 2026-12-24T11:01:00Z
 let clock=Date.parse('2026-12-24T11:01:00Z');
 const state=new URL(f.youtube.beginAuth()).searchParams.get('state');
 await f.youtube.handleCallback({code:'code-1',state});

 const content=new YouTubeContentStore({root:f.root,now:()=>clock});
 const targets=new YouTubeTargetStore({root:f.root,now:()=>clock});
 targets.set('UCchannel001',{
  enabled:true,
  minReadyStock:2,
  autoProduce:true,
  autoPublish:true,
  postSlots:[
   {time:'09:00',enabled:false},
   {time:'13:00',enabled:false},
   {time:'18:00',enabled:true}
  ]
 });

 const uploadedCalls=[];
 const uploader=new YouTubeUploader({
  root:f.root,
  youtube:f.youtube,
  now:()=>clock,
  fetchFn:async(url,options)=>{
   uploadedCalls.push(url);
   if(url.startsWith('https://www.googleapis.com/upload/youtube/v3/videos?')){
    return {ok:true,status:200,headers:new Headers({location:'https://upload.example.com/auto-1'}),json:async()=>({})};
   }
   if(url==='https://upload.example.com/auto-1'){
    if(options?.body){for await(const _ of options.body){}}
    return makeJsonResponse({id:'autoVid001'});
   }
   return makeJsonResponse({});
  }
 });

 const auto=new YouTubeAutomation({root:f.root,store:f.store,youtube:f.youtube,uploader,content,targets,now:()=>clock});

 // No drafts and no ready stock -> both paused
 let status=auto.statusFor('UCchannel001');
 assert.equal(status.scheduleState,'paused_empty_stock');
 assert.equal(status.produceState,'paused_no_draft');
 let tick=await auto.tick();
 assert.equal(tick.produced.length,0);
 assert.equal(tick.published.length,0);

 // Add 1 draft -> auto-produce queues it immediately
 const draft=content.create('UCchannel001',{title:'Video Otomatis Pertama',agent:'agy',skill:'kurzgesagt',style:'hibrid-realistis',audio:'nc-tts',resolution:'1080p'});
 status=auto.statusFor('UCchannel001');
 assert.equal(status.produceState,'active');
 tick=await auto.tick();
 assert.equal(tick.produced.length,1);
 assert.equal(tick.produced[0].itemId,draft.id);
 // Finish mock job & write video.mp4 so it becomes ready stock
 const job=f.store.get(tick.produced[0].jobId);
 const outDir=path.join(f.root,'hasil',job.projectId);
 mkdirSync(outDir,{recursive:true});
 writeFileSync(path.join(outDir,'video.mp4'),'auto-mp4');
 f.children[0]?.emit('close',0);

 // Stock now exists -> schedule resumes and auto-publishes at due slot (18:01 WIB)
 status=auto.statusFor('UCchannel001');
 assert.equal(status.scheduleState,'active');
 tick=await auto.tick();
 assert.equal(tick.published.length,1);
 assert.equal(tick.published[0].videoId,'autoVid001');

 // Calling tick again in same slot does NOT double-post
 tick=await auto.tick();
 assert.equal(tick.published.length,0);

 // Overview exposes channel summary and recorded transition/action logs
 const overview=auto.overview();
 assert.equal(overview.channels.length,1);
 assert.ok(overview.logs.length>=3);
 assert.ok(overview.logs.some(l=>l.category==='jeda'&&/stok konten siap habis/.test(l.message)));
 assert.ok(overview.logs.some(l=>l.category==='jeda'&&/belum diproduksi|draft/.test(l.message)));
 assert.ok(overview.logs.some(l=>l.category==='publis'&&l.url==='https://youtu.be/autoVid001'));
});

test('pruneProjectAssets removes heavy production assets while preserving video, metadata, and data-audio',t=>{
 const f=fixture(t);
 const id='demo-prune';
 const outDir=path.join(f.root,'hasil',id);
 const cacheDir=path.join(f.root,'.cache/video-pipeline/projects',id);
 const dataAudio=path.join(f.root,'data-audio');
 mkdirSync(path.join(outDir,'aset'),{recursive:true});
 mkdirSync(path.join(outDir,'source'),{recursive:true});
 mkdirSync(path.join(cacheDir,'checkpoints'),{recursive:true});
 mkdirSync(path.join(cacheDir,'audio-work'),{recursive:true});
 mkdirSync(dataAudio,{recursive:true});

 writeFileSync(path.join(outDir,'video.mp4'),'final-video');
 writeFileSync(path.join(outDir,'thumbnail.png'),'thumb');
 writeFileSync(path.join(outDir,'pra-produksi.json'),'{}');
 writeFileSync(path.join(outDir,'subtitle.srt'),'1');
 writeFileSync(path.join(outDir,'audio-final.wav'),'big-wav-1');
 writeFileSync(path.join(outDir,'musik.wav'),'big-wav-2');
 writeFileSync(path.join(outDir,'narasi.wav'),'big-wav-3');
 writeFileSync(path.join(outDir,'aset','clip.mp4'),'clip');
 writeFileSync(path.join(outDir,'source','index.ts'),'ts');
 writeFileSync(path.join(cacheDir,'checkpoints','frame.png'),'chk');
 writeFileSync(path.join(cacheDir,'project.json'),'{"title":"Demo"}');
 writeFileSync(path.join(dataAudio,'0001.mp3'),'elevenlabs-keep');

 const result=pruneProjectAssets(f.root,id);
 assert.equal(result.skipped,null);
 assert.ok(result.bytes>0);
 // Kept
 assert.equal(existsSync(path.join(outDir,'video.mp4')),true);
 assert.equal(existsSync(path.join(outDir,'thumbnail.png')),true);
 assert.equal(existsSync(path.join(outDir,'pra-produksi.json')),true);
 assert.equal(existsSync(path.join(outDir,'subtitle.srt')),true);
 assert.equal(existsSync(path.join(cacheDir,'project.json')),true);
 assert.equal(existsSync(path.join(dataAudio,'0001.mp3')),true);
 // Removed
 assert.equal(existsSync(path.join(outDir,'audio-final.wav')),false);
 assert.equal(existsSync(path.join(outDir,'musik.wav')),false);
 assert.equal(existsSync(path.join(outDir,'narasi.wav')),false);
 assert.equal(existsSync(path.join(outDir,'aset')),false);
 assert.equal(existsSync(path.join(outDir,'source')),false);
 assert.equal(existsSync(path.join(cacheDir,'checkpoints')),false);
 assert.equal(existsSync(path.join(cacheDir,'audio-work')),false);
});
