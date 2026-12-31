import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {WebSocketServer,WebSocket} from 'ws';
import {createReadStream,existsSync,lstatSync,mkdtempSync,readFileSync,readdirSync,rmSync,statSync} from 'node:fs';
import os from 'node:os';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {ROOT,DOWNLOAD_FILES} from './lib/pipeline.mjs';
import {loadEnvironment} from './lib/project.mjs';
import {StudioStore,StudioError} from './lib/studio-store.mjs';
import {openStudioDb,recordNcTtsEta,estimateNcTtsEta} from './lib/studio-db.mjs';
import {YouTubeAccountStore} from './lib/youtube-auth.mjs';
import {YouTubeUploader} from './lib/youtube-upload.mjs';
import {YouTubeContentStore} from './lib/youtube-content.mjs';
import {YouTubeTargetStore} from './lib/youtube-target.mjs';
import {YouTubeAutomation} from './lib/youtube-automation.mjs';
import {DEFAULT_STYLE,listStyles,loadStyle,resolveStyle} from './lib/styles.mjs';

const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ttf':'font/ttf','.mp4':'video/mp4','.wav':'audio/wav','.json':'application/json; charset=utf-8','.srt':'application/x-subrip; charset=utf-8'};
function fileResponse(req,res,file,root,download=false,downloadName=null){
 let current=root;
 for(const part of path.relative(root,file).split(path.sep)){current=path.join(current,part);if(existsSync(current)&&lstatSync(current).isSymbolicLink())throw new StudioError('Berkas tidak tersedia.',404);}
 if(!existsSync(file)||!statSync(file).isFile())throw new StudioError('Berkas tidak ditemukan.',404);
 const size=statSync(file).size,headers={'Content-Type':types[path.extname(file)]??'application/octet-stream','Accept-Ranges':'bytes','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'};
 if(download)headers['Content-Disposition']=`attachment; filename="${downloadName??path.basename(file)}"`;
 let start=0,end=size-1,code=200;
 if(req.headers.range){
  const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
  if(!match||(!match[1]&&!match[2])){res.writeHead(416,{'Content-Range':`bytes */${size}`});res.end();return;}
  start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=size){res.writeHead(416,{'Content-Range':`bytes */${size}`});res.end();return;}
  code=206;headers['Content-Range']=`bytes ${start}-${end}/${size}`;
 }
 headers['Content-Length']=Math.max(0,end-start+1);res.writeHead(code,headers);
 if(req.method==='HEAD'||size===0){res.end();return;}
 const stream=createReadStream(file,{start,end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
}
async function body(req,maxBytes=16384){
 if(!req.headers['content-type']?.startsWith('application/json'))throw new StudioError('Gunakan data JSON.',415);
 let data='';for await(const chunk of req){data+=chunk;if(Buffer.byteLength(data)>maxBytes)throw new StudioError('Permintaan terlalu besar.',413);}
 try{const value=JSON.parse(data);if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}catch{throw new StudioError('Data JSON tidak valid.');}
}
// Public domains that reach the studio through an HTTPS tunnel; override with STUDIO_PUBLIC_HOSTS (comma-separated).
const publicHostsFromEnv=()=>(process.env.STUDIO_PUBLIC_HOSTS??'vektor.nuscode.id').split(',').map(h=>h.trim().toLowerCase()).filter(Boolean);
const SESSION_COOKIE='vv_session',SESSION_MS=12*3600e3,FAIL_LIMIT=5,FAIL_WINDOW_MS=10*60e3,LOCK_MS=15*60e3;
const escapeRegex=text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function createStudioServer({root=ROOT,db,store,youtube,uploader,content,targets,startScheduler=true,publicHosts=publicHostsFromEnv(),entryPrefix=process.env.STUDIO_ENTRY_PREFIX??'nuscode',now=()=>new Date()}={}){
 const ownsDb=!db&&(!store||!youtube||!uploader||!content||!targets);
 const sharedDb=db??(ownsDb?openStudioDb(root):undefined);
 const studioStore=store??new StudioStore({root,db:sharedDb});
 const youtubeStore=youtube??new YouTubeAccountStore({root,db:sharedDb});
 const uploaderStore=uploader??new YouTubeUploader({root,db:sharedDb,youtube:youtubeStore});
 const contentStore=content??new YouTubeContentStore({root,db:sharedDb});
 const targetsStore=targets??new YouTubeTargetStore({root,db:sharedDb});
 store=studioStore;youtube=youtubeStore;uploader=uploaderStore;content=contentStore;targets=targetsStore;
 const sockets=new WebSocketServer({noServer:true});let last='',timer;
 const isLocal=req=>/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test((req.headers.host??'').toLowerCase());
 const allowed=req=>{
  const host=(req.headers.host??'').toLowerCase(),origin=req.headers.origin;
  if(isLocal(req))return !origin||origin===`http://${host}`;
  if(publicHosts.includes(host))return !origin||origin===`https://${host}`;
  return false;
 };
 // Public access needs a session, opened by visiting /<prefix><current server minute> (e.g. /nuscode41 at hh:41).
 const sessions=new Map(),failures=new Map();
 const entryPattern=new RegExp(`^/${escapeRegex(entryPrefix)}(\\d{1,2})/?$`);
 const clientKey=req=>String(req.headers['cf-connecting-ip']??req.headers['x-forwarded-for']??req.socket.remoteAddress??'').split(',')[0].trim();
 const sessionOf=req=>{
  const token=/(?:^|;\s*)vv_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie??'')?.[1],expires=token&&sessions.get(token);
  if(!expires)return false;if(expires<Date.now()){sessions.delete(token);return false;}return true;
 };
 const tryEntry=(req,res,pathname)=>{
  const match=entryPattern.exec(pathname);if(!match||req.method!=='GET')return false;
  const key=clientKey(req),record=failures.get(key),t=Date.now();
  if(record?.lockedUntil>t)return false;
  if(Number(match[1])!==now().getMinutes()){
   const fresh=record&&t-record.first<FAIL_WINDOW_MS?record:{first:t,count:0};fresh.count++;
   if(fresh.count>=FAIL_LIMIT){fresh.lockedUntil=t+LOCK_MS;console.warn(`Akses studio dikunci 15 menit untuk ${key||'klien'} setelah ${FAIL_LIMIT} percobaan salah.`);}
   failures.set(key,fresh);return false;
  }
  failures.delete(key);
  for(const [token,expires] of sessions)if(expires<t)sessions.delete(token);
  const token=randomBytes(32).toString('hex');sessions.set(token,t+SESSION_MS);
  res.writeHead(303,{Location:'/','Set-Cookie':`${SESSION_COOKIE}=${token}; Path=/; Max-Age=${SESSION_MS/1000}; HttpOnly; Secure; SameSite=Strict`,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  res.end();return true;
 };
 const gated=req=>!isLocal(req)&&!sessionOf(req);
 const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
 const broadcast=()=>{try{const state=JSON.stringify(store.snapshot());if(state!==last){last=state;for(const client of sockets.clients)if(client.readyState===WebSocket.OPEN)client.send(`{"type":"state","data":${state}}`);}}catch(error){console.error('Status studio:',error.message);}};
 const automation=new YouTubeAutomation({root,db:sharedDb,store,youtube,uploader,content,targets,now:()=>now().getTime(),onChange:broadcast});
 const defaultRedirectUri=req=>`${isLocal(req)?'http':'https'}://${req.headers.host}/api/youtube/callback`;
 const server=http.createServer(async(req,res)=>{
  try{
   const host=req.headers.host??'';
   if(!allowed(req))throw new StudioError('Asal permintaan tidak diizinkan.',403);
   const url=new URL(req.url,`http://${host}`),pathname=decodeURIComponent(url.pathname);
   const isValidOAuthCallback=req.method==='GET'&&pathname==='/api/youtube/callback'&&youtube.hasValidState(url.searchParams.get('state'));
   if(gated(req)&&!isValidOAuthCallback){if(!tryEntry(req,res,url.pathname)){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end('Not Found');}return;}
   res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
   if(req.method==='GET'&&pathname==='/api/state'){json(res,store.snapshot());return;}
   if(req.method==='GET'&&pathname==='/api/tts/speakers'){
    const ncRoot=path.resolve(root,process.env.NC_TTS_ROOT||'nc-tts');
    const speakersPath=path.join(ncRoot,'assets','speakers.json');
    let rawSpeakers={yudi:0,id2:1,id3:2};
    if(existsSync(speakersPath)){
     try{const raw=JSON.parse(readFileSync(speakersPath,'utf8'));if(raw&&typeof raw==='object'&&!Array.isArray(raw))rawSpeakers=raw;}catch{}
    }
    const speakers=Object.entries(rawSpeakers)
     .map(([name,id])=>({id:Number(id),name,label:`${name} (ID ${id})`}))
     .filter(item=>Number.isInteger(item.id)&&item.id>=0)
     .sort((a,b)=>a.id-b.id);
    const envSpk=(process.env.NC_TTS_SPEAKER??'0').trim();
    const matched=speakers.find(s=>String(s.id)===envSpk||s.name===envSpk);
    const defaultSpeaker=matched?String(matched.id):String(speakers[0]?.id??0);
    json(res,{speakers,defaultSpeaker,defaultSteps:8,defaultCfgScale:2.0});return;
   }
   if(req.method==='GET'&&pathname==='/api/tts/eta'){
    const chars=Number.parseInt(url.searchParams.get('chars')??'0',10);
    json(res,estimateNcTtsEta(sharedDb,Number.isFinite(chars)?chars:0));return;
   }
   if(req.method==='POST'&&pathname==='/api/tts'){
    const payload=await body(req,32768);
    const text=String(payload.text??'').trim();
    if(!text)throw new StudioError('Teks tidak boleh kosong.',400);
    if(text.length>5000)throw new StudioError('Teks maksimal 5000 karakter.',400);
    const ncRoot=path.resolve(root,process.env.NC_TTS_ROOT||'nc-tts');
    const scriptPath=path.join(ROOT,'scripts','nc_tts.py');
    const ncVenvPy=path.join(ncRoot,'.venv','bin','python');
    const rootVenvPy=path.join(ROOT,'.venv','bin','python');
    const pyBin=process.env.NC_TTS_PYTHON?.trim()||(existsSync(ncVenvPy)?ncVenvPy:(existsSync(rootVenvPy)?rootVenvPy:'python3'));
    const speaker=String(payload.speaker??process.env.NC_TTS_SPEAKER??'0').trim()||'0';
    const steps=8;
    const cfgScale=2.0;
    const pauseRaw=Number(payload.pauseMs??process.env.NC_TTS_PAUSE_MS??'350');
    const pauseMs=Number.isFinite(pauseRaw)?Math.min(2000,Math.max(0,pauseRaw)):350;
    const seedRaw=Number.parseInt(payload.seed??process.env.NC_TTS_SEED??'-1',10);
    const seed=Number.isFinite(seedRaw)?seedRaw:-1;
    const tempDir=mkdtempSync(path.join(os.tmpdir(),'vv-tts-'));
    const startMs=Date.now();
    try{
     const wavPath=path.join(tempDir,'output.wav');
     const timingPath=path.join(tempDir,'output.json');
     const jobs=JSON.stringify([{text,wav:wavPath,timing:timingPath}]);
     await new Promise((resolve,reject)=>{
      const child=spawn(pyBin,[scriptPath],{
       cwd:ROOT,
       env:{
        ...process.env,
        NC_TTS_ROOT:ncRoot,
        NC_TTS_SPEAKER:speaker,
        NC_TTS_STEPS:String(steps),
        NC_TTS_CFG_SCALE:String(cfgScale),
        NC_TTS_PAUSE_MS:String(pauseMs),
        NC_TTS_SEED:String(seed),
        NC_TTS_DEVICE:process.env.NC_TTS_DEVICE||'auto',
       },
       stdio:['pipe','pipe','pipe'],
      });
      let stderr='';
      child.stderr.on('data',chunk=>{stderr+=chunk;if(stderr.length>4000)stderr=stderr.slice(-4000);});
      child.on('error',err=>reject(new StudioError(`Gagal menjalankan NC-TTS (${pyBin}): ${err.message}`,500)));
      child.on('close',code=>{
       if(code===0)resolve();
       else reject(new StudioError(`Sintesis NC-TTS gagal (${code}): ${stderr.trim()||'Periksa instalasi dependensi di nc-tts/.venv.'}`,500));
      });
      child.stdin.write(jobs);
      child.stdin.end();
     });
     if(!existsSync(wavPath))throw new StudioError('Output audio tidak dihasilkan.',500);
     const elapsedSec=(Date.now()-startMs)/1000;
     recordNcTtsEta(sharedDb,text.length,elapsedSec);
     const wavBuf=readFileSync(wavPath);
     let duration='';
     try{
      const words=JSON.parse(readFileSync(timingPath,'utf8'));
      if(Array.isArray(words)&&words.length)duration=String(words[words.length-1].end??'');
     }catch{}
     res.writeHead(200,{
      'Content-Type':'audio/wav',
      'Content-Length':wavBuf.length,
      'Content-Disposition':'attachment; filename="nc-tts.wav"',
      'Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff',
      'X-TTS-Speaker':speaker,
      'X-Process-Seconds':elapsedSec.toFixed(3),
      ...(duration?{'X-Audio-Duration':duration}:{}),
     });
     res.end(wavBuf);
    }finally{
     rmSync(tempDir,{recursive:true,force:true});
    }
    return;
   }
   if(req.method==='GET'&&pathname==='/api/styles'){
    const imgExts=new Set(['.jpg','.jpeg','.png','.webp']);
    const defaultStyle=(()=>{try{return resolveStyle(undefined,root);}catch{return DEFAULT_STYLE;}})();
    const list=listStyles(root).map(({id})=>{
     const info=loadStyle(id,root);
     const previews=[];
     const collect=sub=>{
      const dir=sub?path.join(info.dir,sub):info.dir;
      if(!existsSync(dir)||lstatSync(dir).isSymbolicLink())return;
      for(const entry of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
       if(!entry.isFile()||!imgExts.has(path.extname(entry.name).toLowerCase()))continue;
       const rel=sub?`${sub}/${entry.name}`:entry.name;
       previews.push(`/style-preview/${encodeURIComponent(id)}/${rel.split('/').map(encodeURIComponent).join('/')}`);
      }
     };
     collect('');collect('referensi');collect('contoh');
     return {
      id:info.id,
      name:info.name,
      description:info.description,
      mode:info.mode,
      hibrid:info.hibrid,
      latar:info.latar,
      isDefault:info.id===defaultStyle,
      exampleRelative:info.exampleRelative,
      previews:previews.slice(0,3)
     };
    });
    json(res,{defaultStyle,styles:list});return;
   }
   const styleDetailRoute=/^\/api\/styles\/([a-z0-9][a-z0-9-]{0,47})(\/file)?$/.exec(pathname);
   if(req.method==='GET'&&styleDetailRoute){
    const [,styleId,isFile]=styleDetailRoute;
    const info=loadStyle(styleId,root);
    if(isFile){
     const rel=String(url.searchParams.get('path')??'').replace(/\\/g,'/');
     if(!rel||rel.includes('..')||path.isAbsolute(rel))throw new StudioError('Path berkas tidak valid.',400);
     const target=path.join(info.example,rel);
     const relative=path.relative(info.example,target);
     if(!relative||relative.startsWith('..')||path.isAbsolute(relative))throw new StudioError('Path berkas tidak valid.',400);
     if(!existsSync(target)||lstatSync(target).isSymbolicLink()||!statSync(target).isFile())throw new StudioError('Berkas tidak ditemukan.',404);
     const allowedExts=new Set(['.ts','.tsx','.js','.mjs','.css','.json','.md']);
     if(!allowedExts.has(path.extname(target).toLowerCase()))throw new StudioError('Tipe berkas tidak didukung.',400);
     const contentText=readFileSync(target,'utf8').slice(0,120000);
     json(res,{path:rel,content:contentText});return;
    }
    const imgExts=new Set(['.jpg','.jpeg','.png','.webp']);
    const previews=[];
    const collectImg=sub=>{
     const dir=sub?path.join(info.dir,sub):info.dir;
     if(!existsSync(dir)||lstatSync(dir).isSymbolicLink())return;
     for(const entry of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
      if(!entry.isFile()||!imgExts.has(path.extname(entry.name).toLowerCase()))continue;
      const rel=sub?`${sub}/${entry.name}`:entry.name;
      previews.push({name:rel,url:`/style-preview/${encodeURIComponent(styleId)}/${rel.split('/').map(encodeURIComponent).join('/')}`});
     }
    };
    collectImg('');collectImg('referensi');collectImg('contoh');
    const codeExts=new Set(['.ts','.tsx','.js','.mjs','.css','.json']);
    const videoExts=new Set(['.mp4']);
    const files=[],clips=[];
    const walkCode=(dir,depth=0)=>{
     if(depth>3||files.length>=40||!existsSync(dir)||lstatSync(dir).isSymbolicLink())return;
     for(const entry of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
      const full=path.join(dir,entry.name);
      if(lstatSync(full).isSymbolicLink())continue;
      if(entry.isDirectory())walkCode(full,depth+1);
      else if(entry.isFile()){
       const ext=path.extname(entry.name).toLowerCase();
       const rel=path.relative(info.example,full).split(path.sep).join('/');
       if(videoExts.has(ext)){
        clips.push({name:entry.name,url:`/style-preview/${encodeURIComponent(styleId)}/contoh/${rel.split('/').map(encodeURIComponent).join('/')}`});
       }else if(files.length<40&&codeExts.has(ext)){
        files.push(rel);
       }
      }
     }
    };
    walkCode(info.example);
    const defaultStyle=(()=>{try{return resolveStyle(undefined,root);}catch{return DEFAULT_STYLE;}})();
    json(res,{
     id:info.id,
     name:info.name,
     description:info.description,
     mode:info.mode,
     hibrid:info.hibrid,
     latar:info.latar,
     isDefault:info.id===defaultStyle,
     exampleRelative:info.exampleRelative,
     guide:info.guide,
     previews,
     clips,
     files
    });return;
   }
   if(req.method==='GET'&&pathname==='/api/youtube/automation'){json(res,automation.overview());return;}
   if(req.method==='POST'&&pathname==='/api/youtube/automation/tick'){
    const result=await automation.tick();
    json(res,{result,...automation.overview()});return;
   }
   if(req.method==='GET'&&pathname==='/api/youtube/accounts'){json(res,youtube.snapshot({redirectUri:defaultRedirectUri(req)}));return;}
   if(req.method==='GET'&&pathname==='/api/youtube/auth'){
    try{
     const authUrl=youtube.beginAuth({redirectUri:defaultRedirectUri(req)});
     res.writeHead(302,{Location:authUrl,'Cache-Control':'no-store'});res.end();
    }catch(error){
     if(req.headers.accept?.includes('application/json')){json(res,{error:error.message},error.status??400);return;}
     res.writeHead(303,{Location:`/#youtube?error=${encodeURIComponent(error.message)}`,'Cache-Control':'no-store'});res.end();
    }
    return;
   }
   if(req.method==='GET'&&pathname==='/api/youtube/callback'){
    try{
     const account=await youtube.handleCallback({code:url.searchParams.get('code'),state:url.searchParams.get('state'),error:url.searchParams.get('error')});
     res.writeHead(303,{Location:`/#youtube?connected=${encodeURIComponent(account.id)}`,'Cache-Control':'no-store'});res.end();
    }catch(error){
     res.writeHead(303,{Location:`/#youtube?error=${encodeURIComponent(error.message)}`,'Cache-Control':'no-store'});res.end();
    }
    return;
   }
   const ytAccountRoute=/^\/api\/youtube\/accounts\/([A-Za-z0-9_-]{3,80})(\/refresh|\/disconnect|\/content\/import|\/content|\/target)?$/.exec(pathname);
   if(ytAccountRoute){
    const [,accountId,action]=ytAccountRoute;
    if(req.method==='POST'&&action==='/refresh'){
     const account=await youtube.refreshAccount(accountId);
     json(res,{account,...youtube.snapshot({redirectUri:defaultRedirectUri(req)})});return;
    }
    if(req.method==='POST'&&action==='/disconnect'){
     const account=youtube.disconnect(accountId);
     json(res,{account,...youtube.snapshot({redirectUri:defaultRedirectUri(req)})});return;
    }
    if(action==='/content/import'){
     if(req.method!=='POST')throw new StudioError('Metode tidak diizinkan.',405);
     const channel=youtube.publicAccount({...youtube.find(accountId)});
     const payload=await body(req,131072);
     const {added,skipped}=content.bulkCreate(accountId,payload.items,payload.defaults??{});
     json(res,{channel,added:added.length,skipped,items:content.listForChannel(accountId,{store,uploader})},201);return;
    }
    if(action==='/content'){
     const channel=youtube.publicAccount({...youtube.find(accountId)});
     if(req.method==='GET'){
      json(res,{channel,items:content.listForChannel(accountId,{store,uploader})});return;
     }
     if(req.method==='POST'){
      const created=content.create(accountId,await body(req));
      json(res,{channel,item:content.enrich(created,{store,uploader}),items:content.listForChannel(accountId,{store,uploader})},201);return;
     }
     throw new StudioError('Metode tidak diizinkan.',405);
    }
    if(action==='/target'){
     const channel=youtube.publicAccount({...youtube.find(accountId)});
     if(req.method==='GET'){
      json(res,{channel,target:targets.get(accountId),stats:targets.stats(accountId,{content,store,uploader}),automation:automation.statusFor(accountId)});return;
     }
     if(req.method==='PUT'){
      const target=targets.set(accountId,await body(req));
      json(res,{channel,target,stats:targets.stats(accountId,{content,store,uploader}),automation:automation.statusFor(accountId)});return;
     }
     throw new StudioError('Metode tidak diizinkan.',405);
    }
    if(req.method==='DELETE'&&!action){
     const removed=youtube.remove(accountId);
     json(res,{removed,...youtube.snapshot({redirectUri:defaultRedirectUri(req)})});return;
    }
    throw new StudioError('Metode tidak diizinkan.',405);
   }
   const ytContentRoute=/^\/api\/youtube\/content\/([a-z0-9-]+)(\/produce)?$/.exec(pathname);
   if(ytContentRoute){
    const [,itemId,action]=ytContentRoute;
    if(req.method==='DELETE'&&!action){
     const removed=content.remove(itemId);
     json(res,{removed,items:content.listForChannel(removed.channelId,{store,uploader})});return;
    }
    if(req.method==='POST'&&action==='/produce'){
     const existing=content.find(itemId);
     const job=store.create({
      title:existing.title,
      notes:existing.notes,
      agent:existing.agent,
      skill:existing.skill,
      style:existing.style,
      audio:existing.audio,
      resolution:existing.resolution,
      timeoutSeconds:existing.timeoutSeconds??0
     });
     const updated=content.linkJob(itemId,job);
     store.tick();broadcast();
     json(res,{job,item:content.enrich(updated,{store,uploader}),items:content.listForChannel(existing.channelId,{store,uploader})},201);return;
    }
    throw new StudioError('Metode tidak diizinkan.',405);
   }
   if(req.method==='GET'&&pathname==='/api/assets'){
    const globeFiles=['earth-day.jpg','earth-night.jpg','earth-bump.png','earth-specular.png'];
    const globeReady=globeFiles.every(f=>existsSync(path.join(root,'public/globe',f)));
    const petaCache=existsSync(path.join(root,'.cache/video-pipeline/peta/negara.geojson'));
    const timelineReady=existsSync(path.join(root,'src/timeline/Timeline.tsx'));
    const datavizReady=existsSync(path.join(root,'src/dataviz/DataViz.tsx'));
    const maplibreReady=existsSync(path.join(root,'src/maps/CinematicMap.tsx'))&&existsSync(path.join(root,'node_modules/maplibre-gl/dist/maplibre-gl.mjs'));
    const wilayahFile=path.join(root,'public/globe/wilayah.json');
    let wilayahCount=0;
    if(existsSync(wilayahFile)){try{wilayahCount=JSON.parse(readFileSync(wilayahFile,'utf8')).wilayah?.length??0;}catch{}}
    json(res,{assets:[
     {id:'map',name:'Map (MapLibre Satelit)',category:'3D & Peta',badge:`Satelit · ${wilayahCount} wilayah`,ready:maplibreReady,interactive:true,previewId:'maplibre',component:'src/maps/CinematicMap.tsx',description:'Satu modul peta satelit asli (Esri World Imagery) dengan mode globe 3D, zoom level kota dengan pitch 3D, rute berantai great-circle, marker kota berurutan, dan batas wilayah GeoJSON dari public/globe/wilayah.json.',textures:['https://server.arcgisonline.com (Satelit)','public/globe/wilayah.json'],props:['tema: "satelit"','proyeksi: "globe" | "mercator"','wilayah: [{id, nama, warna, rings, bbox}]','titik: [{id, nama, lon, lat, warna, mulai}]','rute: [{dari, ke, warna, mulai, selesai}]','kamera: [{saat, lon, lat, zoom, pitch, bearing}]']},
     {id:'timeline-sejarah',name:'Timeline Sejarah',category:'Kronologi & Cerita',badge:'Siap pakai',ready:timelineReady,interactive:true,previewId:'timeline',component:'src/timeline/Timeline.tsx',description:'Garis waktu sinematik dengan kamera pan otomatis, badge era, kartu milestone bergantian atas-bawah, dan 3 tema visual (gelap, hangat, terang).',textures:[],props:['tema: "gelap" | "hangat" | "terang"','acara: [{tahun, judul, deskripsi, era, warna, sorot}]','fokusIndex, autoPan, jarak','judul, subjudul']},
     {id:'data-viz-dinamis',name:'Data Viz Dinamis',category:'Grafik & Skala',badge:'3 mode',ready:datavizReady,interactive:true,previewId:'dataviz',component:'src/dataviz/DataViz.tsx',description:'Satu modul grafik untuk Line Chart progresif, Perbandingan Skala proporsional (lingkaran/batang + rasio otomatis), dan Counter angka besar animasi.',textures:[],props:['mode: "line" | "skala" | "counter"','tema: "gelap" | "hangat" | "terang"','titik / skala / counter, bentukSkala','judul, subjudul, sumber, satuan, desimal']},
     {id:'peta-wilayah',name:'Peta 2D Wilayah',category:'3D & Peta',badge:'Tersedia',ready:petaCache,interactive:false,component:'styles/realistis/contoh/komponen/Peta.tsx',description:'Peta vektor datar berbasis Natural Earth dan OpenStreetMap Nominatim dengan zoom halus dan label wilayah.',textures:['.cache/video-pipeline/peta/negara.geojson'],props:['nama, titik, bbox, wilayah, latar, latarBbox','tanda: [{nama, titik, detik}]']}
    ]});
    return;
   }
   if(req.method==='POST'&&pathname==='/api/jobs'){const job=store.create(await body(req));json(res,{job},201);store.tick();broadcast();return;}
   const projectRoute=/^\/api\/projects\/([a-z0-9][a-z0-9-]{0,71})$/.exec(pathname);
   if(req.method==='DELETE'&&projectRoute){await body(req);const project=await store.removeProject(projectRoute[1]);json(res,{project});store.tick();broadcast();return;}
   const ytUploadsRoute=/^\/api\/projects\/([a-z0-9][a-z0-9-]{0,71})\/youtube-uploads$/.exec(pathname);
   if(req.method==='GET'&&ytUploadsRoute){json(res,{uploads:uploader.listForProject(ytUploadsRoute[1])});return;}
   const ytUploadRoute=/^\/api\/projects\/([a-z0-9][a-z0-9-]{0,71})\/youtube-upload$/.exec(pathname);
   if(req.method==='POST'&&ytUploadRoute){
    const payload=await body(req);
    const upload=await uploader.uploadProjectVideo({
     projectId:ytUploadRoute[1],
     channelId:payload.channelId,
     title:payload.title,
     description:payload.description,
     includeThumbnail:payload.includeThumbnail!==false,
     privacyStatus:'public'
    });
    json(res,{upload,uploads:uploader.listForProject(ytUploadRoute[1])},201);return;
   }
   const ytShortUploadRoute=/^\/api\/projects\/([a-z0-9][a-z0-9-]{0,71})\/youtube-upload-short$/.exec(pathname);
   if(req.method==='POST'&&ytShortUploadRoute){
    const payload=await body(req);
    const projectId=ytShortUploadRoute[1];
    const mainUpload=uploader.listForProject(projectId).find(u=>u.kind!=='short'&&(!payload.channelId||u.channelId===payload.channelId));
    const upload=await uploader.uploadProjectShort({
     projectId,
     channelId:payload.channelId,
     title:payload.title??mainUpload?.title,
     mainVideoUrl:payload.mainVideoUrl??mainUpload?.url??null,
     privacyStatus:'public'
    });
    json(res,{upload,uploads:uploader.listForProject(projectId)},201);return;
   }
   const genShortRoute=/^\/api\/projects\/([a-z0-9][a-z0-9-]{0,71})\/generate-short$/.exec(pathname);
   if(req.method==='POST'&&genShortRoute){
    await body(req);
    const outPath=await uploader.ensureProjectShort(genShortRoute[1]);
    json(res,{ok:true,file:outPath,url:`/media/${encodeURIComponent(genShortRoute[1])}/short.mp4`},201);return;
   }
   const upgradeRoute=/^\/api\/projects\/([a-z0-9][a-z0-9-]{0,71})\/upgrade-audio$/.exec(pathname);
   if(req.method==='POST'&&upgradeRoute){await body(req);const job=store.upgrade(upgradeRoute[1]);json(res,{job},201);store.tick();broadcast();return;}
   const jobRoute=/^\/api\/jobs\/([a-z0-9-]+)(\/retry|\/stop)?$/.exec(pathname);
   if(jobRoute){
    let job;
    if(req.method==='PATCH'&&!jobRoute[2])job=store.update(jobRoute[1],await body(req));
    else if(req.method==='DELETE'&&!jobRoute[2]){
     await body(req);const current=jobRoute[1].startsWith('external-')?null:store.get(jobRoute[1]);
     job=current&&['queued','scheduled'].includes(current.state)?store.cancel(current.id):await store.remove(jobRoute[1]);
    }
    else if(req.method==='POST'&&jobRoute[2]==='/retry'){await body(req);job=store.retry(jobRoute[1]);}
    else if(req.method==='POST'&&jobRoute[2]==='/stop')job=store.stop(jobRoute[1],await body(req));
    else throw new StudioError('Metode tidak diizinkan.',405);
    json(res,{job});store.tick();broadcast();return;
   }
   if(!['GET','HEAD'].includes(req.method))throw new StudioError('Metode tidak diizinkan.',405);
   const media=/^\/media\/([a-z0-9][a-z0-9-]{0,71})\/([\w.-]+)$/.exec(pathname);
   if(media){
    const [,id,name]=media;let file;
    if(DOWNLOAD_FILES.includes(name))file=path.join(root,'hasil',id,name);
    else if(name==='poster.png'){
     file=path.join(root,'.cache/video-pipeline/projects',id,'reports/poster.png');
     if(!existsSync(file)&&id==='kucing-tidak-berguna')file=path.join(root,'.cache/video-pipeline/reports/poster.png');
    }else throw new StudioError('Berkas tidak tersedia.',404);
    const downloadName=name==='video.mp4'?`${id}.mp4`:`${id}-${name}`;
    fileResponse(req,res,file,root,url.searchParams.has('download'),downloadName);return;
   }
   const stylePreview=/^\/style-preview\/([a-z0-9][a-z0-9-]{0,47})\/((?:referensi|contoh)\/)?([\w.-]+\.(?:jpg|jpeg|png|webp|mp4))$/i.exec(pathname);
   if(stylePreview){
    const [,styleId,sub='',name]=stylePreview;
    const styleRoot=path.join(root,'styles',styleId);
    const file=path.join(styleRoot,sub,name);
    fileResponse(req,res,file,styleRoot);return;
   }
   const assets={
    '/':'studio/index.html',
    '/app.js':'studio/app.js',
    '/globe-viewer.js':'studio/globe-viewer.js',
    '/maplibre-viewer.js':'studio/maplibre-viewer.js',
    '/asset-viewers.js':'studio/asset-viewers.js',
    '/style-previews.js':'studio/style-previews.js',
    '/three-style-examples.js':'studio/three-style-examples.js',
    '/vendor/maplibre/maplibre-gl.mjs':'node_modules/maplibre-gl/dist/maplibre-gl.mjs',
    '/vendor/maplibre/maplibre-gl-worker.mjs':'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs',
    '/vendor/maplibre/maplibre-gl-shared.mjs':'node_modules/maplibre-gl/dist/maplibre-gl-shared.mjs',
    '/vendor/maplibre/maplibre-gl.css':'node_modules/maplibre-gl/dist/maplibre-gl.css',
    '/style.css':'studio/style.css',
    '/fonts/regular.ttf':'public/fonts/Lato-Regular.ttf',
    '/fonts/heavy.ttf':'public/fonts/Lato-Heavy.ttf',
    '/globe/earth-day.jpg':'public/globe/earth-day.jpg',
    '/globe/earth-night.jpg':'public/globe/earth-night.jpg',
    '/globe/earth-bump.png':'public/globe/earth-bump.png',
    '/globe/earth-specular.png':'public/globe/earth-specular.png',
    '/globe/wilayah.json':'public/globe/wilayah.json',
    '/vendor/three/three.module.js':'node_modules/three/build/three.module.js',
    '/vendor/three/three.core.js':'node_modules/three/build/three.core.js',
   };
   if(!assets[pathname])throw new StudioError('Halaman tidak ditemukan.',404);
   const tileHosts='https://server.arcgisonline.com https://tiles.openfreemap.org https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com';
   res.setHeader('Content-Security-Policy',`default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self'; img-src 'self' data: blob: ${tileHosts} https://yt3.ggpht.com https://lh3.googleusercontent.com; media-src 'self' blob:; connect-src 'self' ws://${host} wss://${host} ${tileHosts}; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`);
   fileResponse(req,res,path.join(root,assets[pathname]),root);
  }catch(error){if(res.headersSent){res.destroy();return;}json(res,{error:error instanceof URIError?'Alamat tidak valid.':error.message},error.status??(error instanceof URIError?400:500));}
 });
 server.on('upgrade',(req,socket,head)=>{
  if(!allowed(req)||gated(req)||req.url!=='/api/socket'){socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;}
  sockets.handleUpgrade(req,socket,head,client=>{
   client.on('error',()=>client.terminate());
   client.send(JSON.stringify({type:'state',data:store.snapshot()}));
  });
 });
 server.on('listening',()=>{if(startScheduler){store.start();automation.start();}timer=setInterval(broadcast,1000);});
 const close=async()=>{clearInterval(timer);automation.stop();await store.close();automation.closeDb();for(const client of sockets.clients)client.terminate();sockets.close();server.closeIdleConnections();await new Promise(resolve=>server.close(resolve));if(ownsDb&&sharedDb){try{sharedDb.close();}catch{}}};
 return {server,store,automation,close};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 loadEnvironment();const port=Number(process.env.PORT??8077);
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('PORT harus berupa angka 1–65535.');
 const app=createStudioServer();
 app.server.on('error',error=>{console.error(error.code==='EADDRINUSE'?`Port ${port} sudah digunakan. Tutup proses tersebut atau atur PORT lain.`:error.message);process.exitCode=1;});
 app.server.listen(port,'127.0.0.1',()=>console.log(`Video Vektor siap: http://localhost:${port}\nJadwal mengikuti WIB. Tekan Ctrl+C untuk berhenti.`));
 let stopping=false;
 const stop=async()=>{if(stopping)return;stopping=true;await app.close();};
 process.on('SIGINT',stop);process.on('SIGTERM',stop);
}
