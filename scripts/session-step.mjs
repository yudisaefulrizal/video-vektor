import path from 'node:path';
import {copyFileSync,cpSync,existsSync,mkdirSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {ROOT,PROJECT_FILES,THUMBNAIL_FILE,REPORT_FILE,checksum,command,publish,pythonFor,readJson,writeJson,tempEnvironment} from './lib/pipeline.mjs';
import {ensureProject,projectPaths,projectEnvironment,loadEnvironment} from './lib/project.mjs';
import {DEFAULT_RESOLUTION,renderPicture,resolveResolution,verifyPicture,verifyOutput} from './lib/media.mjs';
import {assemble} from './assemble.mjs';
import {exportAudio} from './export-audio.mjs';
import {lintSource} from './lib/lint-source.mjs';
import {loadPreProduction} from './lib/pre-production.mjs';
import {hasThumbnail,pictureEntry,renderThumbnail,visualFingerprint} from './lib/thumbnail.mjs';
import {updateProgress} from './lib/progress.mjs';
import {agentLabel,DEFAULT_AGENT} from './lib/agent-session.mjs';
import {loadStyle,DEFAULT_STYLE} from './lib/styles.mjs';
import {parseSuara,siapkanNarasi} from './lib/elevenlabs.mjs';
import {siapkanRender,tulisLaporan} from './aset/mode.mjs';

loadEnvironment();
const args=process.argv.slice(2),value=flag=>args[args.indexOf(flag)+1];
if(!args.includes('--project')||!args.includes('--stage'))throw new Error('Berikan --project dan --stage audio/thumbnail/render/finish.');
const p=projectPaths(value('--project')),stageName=value('--stage'),session=readJson(p.session),meta=readJson(p.metadata);
const lock=readJson(p.lock);if(lock.pid!==session.pid)throw new Error('Sesi produksi tidak lagi aktif.');
ensureProject(p);
const runtime=session.runtime,stage=session.stage;
if(!runtime?.startsWith(p.runtime+path.sep)||!stage?.startsWith(runtime+path.sep))throw new Error('Folder kerja sesi tidak valid.');
Object.assign(process.env,projectEnvironment(p),{PIPELINE_AUTHORED_SOURCE:'1'});
const env={...projectEnvironment(p),...tempEnvironment(runtime,stage),PIPELINE_AUTHORED_SOURCE:'1'},controller=new AbortController();
const stop=()=>controller.abort();process.on('SIGTERM',stop);process.on('SIGINT',stop);
const signal=controller.signal,report=(step,message,extra={})=>{console.log(message);updateProgress(p,{step,message,...extra});};
const timeline=()=>readJson(p.timeline);
const assetMode=()=>loadStyle(meta.style??DEFAULT_STYLE).mode==='aset';
const res=resolveResolution(meta.resolution);
let partial;
function picture(){
 pictureEntry(p.source);const visual=visualFingerprint(p);
 const cache=path.join(p.checkpoints,res.id===DEFAULT_RESOLUTION?visual:`${visual}-${res.id}`);
 mkdirSync(cache,{recursive:true});return {visual,file:path.join(cache,'visual.mp4')};
}
function existingVideo(visual){
 try{const receipt=readJson(p.receipt),file=path.join(p.out,'video.mp4');if(!session.force&&receipt.sourceMode==='authored-remotion'&&receipt.visual===visual&&(receipt.resolution??DEFAULT_RESOLUTION)===res.id&&checksum(file)===receipt.files['video.mp4'])return file;}catch{}
 return null;
}
try{
 if(stageName==='audio'){
  report(3,'Menyiapkan narasi, timing kata, dan musik.');
  const pre=loadPreProduction(p.preProduction,{skill:meta.skill,theme:meta.theme});
  writeJson(p.script,pre.naskah);writeJson(p.metadata,{...meta,title:pre.judul});updateProgress(p,{title:pre.judul});
  cpSync(path.join(ROOT,'public/fonts'),path.join(p.publicDir,'fonts'),{recursive:true});
  if(existsSync(path.join(ROOT,'public/globe')))cpSync(path.join(ROOT,'public/globe'),path.join(p.publicDir,'globe'),{recursive:true});
  const python=existsSync(path.join(ROOT,'.venv/bin/python'))?path.join(ROOT,'.venv/bin/python'):'python3';
  const {engine,speaker}=parseSuara(meta.audio);
  if(engine==='elevenlabs')await siapkanNarasi({teks:pre.naskah.map(s=>s.audio_text),audioDir:p.audioDir,simpanan:path.join(p.cache,'elevenlabs'),signal,cwd:stage,lapor:pesan=>report(3,pesan)});
  await command(python,[path.join(ROOT,'scripts/prepare_audio.py')],{env:{...env,PIPELINE_SCRIPT:p.script,TTS_ENGINE:engine,...(speaker!==null?{NC_TTS_SPEAKER:speaker}:{})},signal});
  const noScore=!loadStyle(meta.style??DEFAULT_STYLE).latar;
  await command(pythonFor('numpy'),[path.join(ROOT,'scripts/score.py')],{env:noScore?{...env,PIPELINE_NO_SCORE:'1'}:env,signal});
  copyFileSync(p.timeline,path.join(p.source,'timeline.json'));
  copyFileSync(path.join(stage,'kucing.id.srt'),path.join(p.cache,'subtitle.srt'));
  writeFileSync(path.join(p.source,'Root.tsx'),`import React from 'react';\nimport {Composition} from 'remotion';\nimport {Film,VisualFilm} from './Film';\nimport timeline from './timeline.json';\nexport const Root:React.FC=()=> <>\n<Composition id="ProjectFilm" component={Film} durationInFrames={timeline.durationInFrames} fps={timeline.fps} width={1920} height={1080}/>\n<Composition id="ProjectVisual" component={VisualFilm} durationInFrames={timeline.durationInFrames} fps={timeline.fps} width={1920} height={1080}/>\n</>;\n`);
  report(4,`${agentLabel(session.agent??DEFAULT_AGENT)} ${assetMode()?'mencari dan memeriksa footage, lalu menyusun animasi':'menyusun kode adegan Remotion + Three.js'} dalam sesi yang sama.`);
 }else if(stageName==='thumbnail'){
  report(5,'Membuat thumbnail video.');
  rmSync(p.thumbnail,{force:true});
  await renderThumbnail({source:p.source,output:p.thumbnail,publicDir:p.publicDir,env,signal});
  report(5,'Thumbnail siap dan dipasang pada frame pertama video.');
 }else if(stageName==='render'){
  // Memvalidasi rencana visual, menulis data aset ke kode proyek, dan mencampur suara latar.
  if(assetMode())await siapkanRender(p,{signal,env});
  const t=timeline(),{visual,file}=picture();
  if(existingVideo(visual)){report(6,'Gambar final yang sama masih tersedia.',{render:{completed:t.durationInFrames,total:t.durationInFrames}});}
  else if(!session.force&&existsSync(file)){verifyPicture(file,t,{width:res.width,height:res.height});report(6,'Gambar video utuh sudah tersedia.',{render:{completed:t.durationInFrames,total:t.durationInFrames}});}
  else{
   const problems=lintSource(p.source);
   if(problems.length)throw new Error(`Pemeriksaan kode gagal sebelum render:\n${problems.join('\n')}`);
   partial=path.join(path.dirname(file),'visual.partial.mp4');
   report(6,`Merender seluruh video (${res.id}) dalam satu proses Remotion.`,{render:{completed:0,total:t.durationInFrames}});
   await renderPicture({entry:pictureEntry(p.source),composition:'ProjectVisual',output:partial,timeline:t,publicDir:p.publicDir,env,signal,resolution:res.id,onProgress:completed=>updateProgress(p,{render:{completed,total:t.durationInFrames}})});
   signal.throwIfAborted();renameSync(partial,file);
   report(6,'Render video utuh selesai.',{render:{completed:t.durationInFrames,total:t.durationInFrames}});
  }
 }else if(stageName==='finish'){
  const t=timeline(),{visual,file}=picture(),video=path.join(stage,'video.mp4'),inputVideo=existingVideo(visual)??file;
  if(!existsSync(inputVideo))throw new Error('Gambar video utuh belum tersedia. Jalankan render terlebih dahulu.');
  verifyPicture(inputVideo,t,{width:res.width,height:res.height});
  report(7,'Menggabungkan gambar dan audio.');
  await assemble({timeline:t,inputVideo,output:video,runtime,signal,title:meta.title});
  verifyOutput(video,t,{width:res.width,height:res.height});await exportAudio({timeline:t,video,stage,runtime,signal});
  copyFileSync(p.preProduction,path.join(stage,'pra-produksi.json'));
  const finals=[...PROJECT_FILES];
  if(hasThumbnail(p.source)){
   if(!existsSync(p.thumbnail))throw new Error('Thumbnail belum tersedia. Jalankan tahap thumbnail terlebih dahulu.');
   copyFileSync(p.thumbnail,path.join(stage,THUMBNAIL_FILE));finals.push(THUMBNAIL_FILE);
  }
  if(assetMode()){await tulisLaporan(p,path.join(stage,REPORT_FILE));finals.push(REPORT_FILE);}
  const subtitle=path.join(stage,'kucing.id.srt');if(existsSync(subtitle))renameSync(subtitle,path.join(stage,'subtitle.srt'));else copyFileSync(path.join(p.cache,'subtitle.srt'),path.join(stage,'subtitle.srt'));
  signal.throwIfAborted();report(8,'Menyimpan hasil final dan membersihkan file sementara.');
  writeJson(path.join(stage,'build-manifest.json'),{version:5,sourceMode:'authored-remotion',title:meta.title,projectId:p.id,resolution:res.id,visual,files:Object.fromEntries(finals.map(name=>[name,checksum(path.join(stage,name))]))});
  publish(stage,p,{finals});report(8,'Video, naskah, dan audio final siap.',{state:'completed'});
 }else throw new Error('Tahap tidak dikenal. Gunakan audio, thumbnail, render, atau finish.');
}catch(error){
 const message=`Tahap ${stageName} gagal: ${error.message}`;
 writeJson(path.join(p.cache,'failure.json'),{stage:stageName,parentPid:session.pid,pid:process.pid,at:new Date().toISOString(),message,stack:error.stack});
 console.error(error.stack??message);process.exitCode=1;
}
finally{if(partial)rmSync(partial,{force:true});process.removeListener('SIGTERM',stop);process.removeListener('SIGINT',stop);}
