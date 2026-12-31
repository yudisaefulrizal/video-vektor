import {existsSync,mkdirSync,renameSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {ROOT,command,readJson} from './pipeline.mjs';

export const SHORT_FILE='short.mp4';
export const SHORT_OUTRO_REL='audio-koleksi/short-outro-cta.mp3';
export const SHORT_FONT_REL='public/fonts/Lato-Heavy.ttf';
export const SHORT_CTA_TEXT='Lihat video lengkapnya';
export const SHORT_MIN_SECONDS=30;
export const SHORT_MAX_SECONDS=48;

export function pickShortSegment(timeline,{minSeconds=SHORT_MIN_SECONDS,maxSeconds=SHORT_MAX_SECONDS}={}){
 const fps=Number(timeline?.fps??30);
 const totalFrames=Number(timeline?.durationInFrames??0);
 const totalSeconds=fps>0?totalFrames/fps:0;
 const scenes=Array.isArray(timeline?.scenes)?timeline.scenes:[];
 if(!scenes.length||!fps){
  return {start:0,duration:Math.min(maxSeconds,totalSeconds||maxSeconds)};
 }
 let endSeconds=0;
 for(const scene of scenes){
  const start=Number(scene.startFrame??scene.from??0)/fps;
  const dur=Number(scene.durationInFrames??0)/fps;
  const candidateEnd=start+dur;
  if(endSeconds>=minSeconds&&candidateEnd>maxSeconds)break;
  endSeconds=candidateEnd;
  if(endSeconds>=maxSeconds)break;
 }
 if(endSeconds<=0)endSeconds=Math.min(maxSeconds,totalSeconds||maxSeconds);
 return {start:0,duration:Math.round(endSeconds*10)/10};
}

function probeDuration(file){
 try{
  const out=execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  const val=Number(out.trim());
  return Number.isFinite(val)&&val>0?val:null;
 }catch{return null;}
}

export async function buildShort({videoPath,timelinePath,outPath,root=ROOT,signal,ctaText=SHORT_CTA_TEXT}={}){
 if(!videoPath||!existsSync(videoPath))throw new Error('Berkas video.mp4 tidak ditemukan.');
 const timeline=timelinePath&&existsSync(timelinePath)?readJson(timelinePath):null;
 const seg=pickShortSegment(timeline);
 const clipDur=Math.max(1,seg.duration);
 const fadeSt=Math.max(0,Math.round((clipDur-0.4)*100)/100);
 const delayMs=Math.round(clipDur*1000);
 const outroAudio=path.join(root,SHORT_OUTRO_REL);
 const hasOutro=existsSync(outroAudio);
 const outroDur=hasOutro?Math.ceil(((probeDuration(outroAudio)??3.9)+0.1)*10)/10:3.0;
 const fontPath=path.join(root,SHORT_FONT_REL);
 const safeText=String(ctaText).replace(/[':\\]/g,'\\$&');
 const drawText=existsSync(fontPath)
  ? `,drawtext=fontfile='${fontPath.replace(/'/g,"\\'")}':text='${safeText}':fontcolor=white:fontsize=54:shadowcolor=black@0.75:shadowx=0:shadowy=4:x=(w-text_w)/2:y=1420:alpha='if(lt(t,${clipDur}),0,if(lt(t,${clipDur+0.4}),(t-${clipDur})/0.4,1))'`
  : '';

 mkdirSync(path.dirname(outPath),{recursive:true});
 const tempPath=`${outPath}.${process.pid}.tmp.mp4`;
 try{
  const args=['-y','-hide_banner','-loglevel','error','-ss',String(seg.start),'-t',String(clipDur),'-i',videoPath];
  if(hasOutro)args.push('-i',outroAudio);
  const videoFilter=`[0:v]scale=360:640:force_original_aspect_ratio=increase,crop=360:640,gblur=sigma=12,scale=1080:1920,eq=brightness=-0.14[bgb];[0:v]scale=1080:-2[fgs];[bgb][fgs]overlay=(W-w)/2:(H-h)/2,tpad=stop_mode=clone:stop_duration=${outroDur}${drawText}[outv]`;
  const filterComplex=hasOutro
   ? `${videoFilter};[0:a]afade=t=out:st=${fadeSt}:d=0.4,aresample=44100[a0];[1:a]aresample=44100,adelay=${delayMs}|${delayMs}[a1];[a0][a1]amix=inputs=2:duration=longest:normalize=0[outa]`
   : `${videoFilter};[0:a]afade=t=out:st=${fadeSt}:d=0.4,apad=pad_dur=${outroDur}[outa]`;
  args.push(
   '-filter_complex',filterComplex,
   '-map','[outv]','-map','[outa]',
   '-c:v','libx264','-preset','veryfast','-crf','23','-pix_fmt','yuv420p',
   '-c:a','aac','-b:a','128k','-movflags','+faststart',
   tempPath
  );
  await command('ffmpeg',args,{cwd:root,signal});
  renameSync(tempPath,outPath);
  return {outPath,start:seg.start,clipDuration:clipDur,outroDuration:outroDur,duration:Math.round((clipDur+outroDur)*10)/10,hasOutro};
 }finally{
  rmSync(tempPath,{force:true});
 }
}
