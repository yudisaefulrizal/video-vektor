import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {ROOT,command} from './pipeline.mjs';

export const RESOLUTIONS={
 '480p':{id:'480p',label:'480p',width:854,height:480,scale:854/1920},
 '720p':{id:'720p',label:'720p',width:1280,height:720,scale:1280/1920},
 '1080p':{id:'1080p',label:'1080p',width:1920,height:1080,scale:1},
};
export const DEFAULT_RESOLUTION='1080p';
export function resolveResolution(value){
 const key=value===undefined||value===null||value===''?DEFAULT_RESOLUTION:String(value).trim().toLowerCase();
 const spec=RESOLUTIONS[key];
 if(!spec)throw new Error(`Resolusi tidak dikenal: ${value}. Pilih 480p, 720p, atau 1080p.`);
 return spec;
}

export function probe(file){return JSON.parse(execFileSync('ffprobe',['-v','error','-show_format','-show_streams','-of','json',file],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));}
export function verifyOutput(file,timeline,{width=1920,height=1080}={}){
 const info=probe(file),video=info.streams.find(s=>s.codec_type==='video'),audio=info.streams.find(s=>s.codec_type==='audio');
 assert(video&&audio,'The film must contain video and audio');
 assert.equal(video.codec_name,'h264');assert.equal(video.width,width);assert.equal(video.height,height);
 assert.equal(video.r_frame_rate,`${timeline.fps}/1`);assert.equal(Number(video.nb_frames),timeline.durationInFrames);
 assert(['yuv420p','yuvj420p'].includes(video.pix_fmt));assert.equal(audio.codec_name,'aac');assert.equal(audio.channels,2);
 assert(Math.abs(Number(info.format.duration)-timeline.durationInFrames/timeline.fps)<.15);
 return {frames:Number(video.nb_frames),duration:Number(info.format.duration),width:video.width,height:video.height};
}
export function verifyPicture(file,timeline,{width=1920,height=1080}={}){
 const info=probe(file),video=info.streams.find(s=>s.codec_type==='video');
 assert(video);assert.equal(video.codec_name,'h264');assert.equal(video.width,width);assert.equal(video.height,height);assert.equal(video.r_frame_rate,`${timeline.fps}/1`);
 assert.equal(Number(video.nb_frames),timeline.durationInFrames);
}
export async function renderPicture({entry,composition,output,timeline,publicDir,env,signal,onProgress,resolution=DEFAULT_RESOLUTION}){
 const spec=resolveResolution(resolution);
 let buffer='',lastUpdate=0;
 const log=onProgress?{write(chunk){
  const lines=(buffer+chunk.toString()).split(/[\r\n]/);buffer=lines.pop();
  for(const line of lines){
   const match=/Rendered (\d+)\/(\d+)/.exec(line);
   if(match&&Date.now()-lastUpdate>=1000){lastUpdate=Date.now();onProgress(Number(match[1]));}
  }
 }}:undefined;
 const concurrency=Number(env?.REMOTION_CONCURRENCY??process.env.REMOTION_CONCURRENCY);
 await command(process.execPath,[path.join(ROOT,'node_modules/@remotion/cli/remotion-cli.js'),'render',entry,composition,output,...(publicDir?[`--public-dir=${publicDir}`]:[]),...(spec.scale!==1?[`--scale=${spec.scale}`]:[]),`--gl=${process.env.REMOTION_GL??'angle'}`,...(Number.isInteger(concurrency)&&concurrency>0?[`--concurrency=${concurrency}`]:[]),'--muted',`--log=${onProgress?'info':'error'}`],{env,signal,log});
 verifyPicture(output,timeline,{width:spec.width,height:spec.height});onProgress?.(timeline.durationInFrames);
}
