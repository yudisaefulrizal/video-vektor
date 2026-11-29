// Mengganti narasi video yang sudah jadi dengan suara ElevenLabs, lalu merender ulang dari kode proyek.
// Semua dikerjakan di salinan; hasil lama baru diganti setelah video baru lolos verifikasi.
import path from 'node:path';
import {copyFileSync,cpSync,existsSync,mkdirSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {ROOT,PROJECT_FILES,THUMBNAIL_FILE,REPORT_FILE,acquireLock,checksum,command,publish,pythonFor,readJson,writeJson,runtimeDirectory,removeGenerated,tempEnvironment} from './lib/pipeline.mjs';
import {ensureProject,projectPaths,projectEnvironment,loadEnvironment} from './lib/project.mjs';
import {renderPicture,verifyOutput} from './lib/media.mjs';
import {hasThumbnail,pictureEntry,visualFingerprint} from './lib/thumbnail.mjs';
import {progressReporter,updateProgress} from './lib/progress.mjs';
import {loadStyle,DEFAULT_STYLE} from './lib/styles.mjs';
import {pengaturan,beriTag,suara} from './lib/elevenlabs.mjs';
import {siapkanRender,tulisLaporan} from './aset/mode.mjs';
import {assemble} from './assemble.mjs';
import {exportAudio} from './export-audio.mjs';

export const bisaUpgrade=p=>[path.join(p.source,'index.ts'),path.join(p.source,'timeline.json'),p.metadata,p.timeline,p.script,p.preProduction,path.join(p.out,'video.mp4')].every(existsSync);

export async function upgradeAudio(id){
 const p=projectPaths(id);
 if(!bisaUpgrade(p))throw new Error('Proyek ini tidak bisa di-upgrade: video, naskah, atau kode proyeknya tidak lengkap.');
 const setelan=pengaturan(),release=acquireLock(p),controller=new AbortController(),signal=controller.signal;
 const stop=()=>controller.abort(new Error('Pekerjaan dihentikan.'));process.on('SIGINT',stop);process.on('SIGTERM',stop);
 const sourceTimeline=path.join(p.source,'timeline.json'),cadangan=path.join(p.cache,'timeline.sebelum-upgrade.json'),kerja=path.join(p.cache,'upgrade-audio');
 let runtime,timer,report,selesai=false;
 try{
  ensureProject(p);const meta=readJson(p.metadata);
  report=progressReporter(p,meta.title);
  const control=(()=>{try{return readJson(p.control);}catch{return null;}})();
  const jobId=process.env.PIPELINE_JOB_ID??null;
  if(!jobId||control?.jobId!==jobId)writeJson(p.control,{jobId,pid:process.pid,startedAt:new Date().toISOString(),timeoutSeconds:0,stopRequested:false});
  timer=setInterval(()=>{try{const c=readJson(p.control);if(c.stopRequested||c.timeoutSeconds>0&&Date.now()-Date.parse(c.startedAt)>=c.timeoutSeconds*1000)stop();}catch{}},1000);
  // Sisa upgrade yang terputus paksa: kembalikan timeline milik video lama.
  if(existsSync(cadangan))renameSync(cadangan,sourceTimeline);

  report(3,'Membuat narasi ElevenLabs.');
  rmSync(kerja,{recursive:true,force:true});
  const publicDir=path.join(kerja,'public'),audioDir=path.join(publicDir,'audio');
  cpSync(p.publicDir,publicDir,{recursive:true});
  runtime=runtimeDirectory(p);const stage=path.join(runtime,'stage');mkdirSync(stage);
  const baru={...p,publicDir,audioDir,timeline:path.join(kerja,'timeline.json')};
  const env={...projectEnvironment(p),...tempEnvironment(runtime,stage),PIPELINE_AUTHORED_SOURCE:'1',PIPELINE_PUBLIC_DIR:publicDir,PIPELINE_WORK_DIR:kerja,PIPELINE_SCRIPT:p.script};
  Object.assign(process.env,env);
  const naskah=readJson(p.script),teks=naskah.map(s=>s.audio_text),simpanan=path.join(p.cache,'elevenlabs'),fileTag=path.join(simpanan,'tag.json');
  let bertag;
  try{const lama=readJson(fileTag);if(JSON.stringify(lama.asli)===JSON.stringify(teks))bertag=lama.bertag;}catch{}
  if(!bertag){
   report(3,'Claude menambahkan tag intonasi.');
   try{bertag=await beriTag(teks,{signal,cwd:runtime});writeJson(fileTag,{asli:teks,bertag});}
   catch(error){signal.throwIfAborted();console.warn(`Tag intonasi gagal, narasi dibuat tanpa tag: ${error.message}`);bertag=teks;}
  }
  for(const [i,isi] of bertag.entries()){
   signal.throwIfAborted();report(3,`Membuat suara kalimat ${i+1} dari ${bertag.length}.`);
   const hasil=await suara(isi,{simpanan,setelan,signal}),file=path.join(audioDir,`scene-${i+1}.mp3`);
   copyFileSync(hasil.audio,file);
   const waktu=file.replace(/mp3$/,'json');writeJson(waktu,hasil.words);
   writeJson(file.replace(/mp3$/,'meta.json'),{engine:'elevenlabs',text:teks[i],audio:checksum(file),timing:checksum(waktu)});
  }
  const python=existsSync(path.join(ROOT,'.venv/bin/python'))?path.join(ROOT,'.venv/bin/python'):'python3';
  await command(python,[path.join(ROOT,'scripts/prepare_audio.py')],{env,signal});
  const timeline=readJson(baru.timeline),asetMode=loadStyle(meta.style??DEFAULT_STYLE).mode==='aset';
  if(!asetMode)await command(pythonFor('numpy'),[path.join(ROOT,'scripts/score.py')],{env,signal});

  copyFileSync(sourceTimeline,cadangan);copyFileSync(baru.timeline,sourceTimeline);
  if(asetMode)await siapkanRender(baru,{signal,env});
  const visual=visualFingerprint(p),gambar=path.join(stage,'visual.mp4'),video=path.join(stage,'video.mp4');
  report(6,'Merender ulang video mengikuti durasi suara baru.',{render:{completed:0,total:timeline.durationInFrames}});
  await renderPicture({entry:pictureEntry(p.source),composition:'ProjectVisual',output:gambar,timeline,publicDir,env,signal,onProgress:completed=>updateProgress(p,{render:{completed,total:timeline.durationInFrames}})});
  report(7,'Menggabungkan gambar dan audio.');
  await assemble({timeline,inputVideo:gambar,output:video,runtime,signal,title:meta.title});
  verifyOutput(video,timeline);await exportAudio({timeline,video,stage,runtime,signal});
  copyFileSync(p.preProduction,path.join(stage,'pra-produksi.json'));
  copyFileSync(path.join(stage,'kucing.id.srt'),path.join(stage,'subtitle.srt'));
  const finals=[...PROJECT_FILES];
  if(hasThumbnail(p.source)&&existsSync(path.join(p.out,THUMBNAIL_FILE))){copyFileSync(path.join(p.out,THUMBNAIL_FILE),path.join(stage,THUMBNAIL_FILE));finals.push(THUMBNAIL_FILE);}
  if(asetMode){await tulisLaporan(baru,path.join(stage,REPORT_FILE));finals.push(REPORT_FILE);}
  signal.throwIfAborted();report(8,'Mengganti hasil lama.');
  writeJson(path.join(stage,'build-manifest.json'),{version:5,sourceMode:'authored-remotion',title:meta.title,projectId:p.id,visual,files:Object.fromEntries(finals.map(name=>[name,checksum(path.join(stage,name))]))});
  publish(stage,p,{finals});selesai=true;
  cpSync(audioDir,p.audioDir,{recursive:true});copyFileSync(baru.timeline,p.timeline);
  copyFileSync(path.join(p.out,'subtitle.srt'),path.join(p.cache,'subtitle.srt'));
  writeJson(p.metadata,{...meta,audio:'elevenlabs'});
  report(8,'Audio sudah di-upgrade ke ElevenLabs.',{state:'completed'});
 }catch(error){report?.(undefined,`Upgrade audio gagal; hasil lama tidak diganti. ${error.message}`,{state:'failed'});throw error;}
 finally{
  clearInterval(timer);process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);
  try{
   if(existsSync(cadangan)){if(selesai)rmSync(cadangan);else renameSync(cadangan,sourceTimeline);}
   rmSync(kerja,{recursive:true,force:true});if(runtime)removeGenerated(runtime,p);
  }finally{release();}
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 loadEnvironment();
 const id=process.argv[process.argv.indexOf('--project')+1];
 try{if(!process.argv.includes('--project')||!id)throw new Error('Gunakan: npm run upgrade-audio -- --project <id>');await upgradeAudio(id);}
 catch(error){console.error(error.message);process.exitCode=1;}
}
