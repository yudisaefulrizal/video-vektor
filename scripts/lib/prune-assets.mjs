import {existsSync,lstatSync,readdirSync,rmSync,statSync} from 'node:fs';
import path from 'node:path';

const OUT_REMOVE=['audio-final.wav','musik.wav','narasi.wav','aset','source'];
const CACHE_REMOVE=['checkpoints','audio-work','runtime','aset','public'];

function isSafeChild(root,target){
 const relative=path.relative(root,target);
 if(!relative||relative.startsWith('..')||path.isAbsolute(relative))return false;
 let current=root;
 for(const part of relative.split(path.sep)){
  current=path.join(current,part);
  if(existsSync(current)&&lstatSync(current).isSymbolicLink())return false;
 }
 return true;
}

function measureBytes(target){
 if(!existsSync(target)||lstatSync(target).isSymbolicLink())return 0;
 const st=statSync(target);
 if(st.isFile())return st.size;
 if(!st.isDirectory())return 0;
 let total=0;
 for(const name of readdirSync(target)){
  total+=measureBytes(path.join(target,name));
 }
 return total;
}

/**
 * Menghapus aset/cache besar setelah video selesai produksi, sambil menyisakan
 * video.mp4, thumbnail.png, metadata teks kecil, dan tidak menyentuh folder global data-audio/.
 */
export function pruneProjectAssets(root,projectId,{dryRun=false}={}){
 if(typeof projectId!=='string'||!/^[a-z0-9][a-z0-9-]{0,71}$/.test(projectId)){
  return {removed:[],bytes:0,skipped:'invalid_project_id'};
 }
 const outDir=path.join(root,'hasil',projectId);
 const videoFile=path.join(outDir,'video.mp4');
 if(!existsSync(videoFile)||!isSafeChild(root,videoFile)||!statSync(videoFile).isFile()||statSync(videoFile).size<=0){
  return {removed:[],bytes:0,skipped:'video_missing'};
 }
 const cacheDir=path.join(root,'.cache/video-pipeline/projects',projectId);
 const candidates=[
  ...OUT_REMOVE.map(name=>path.join(outDir,name)),
  ...CACHE_REMOVE.map(name=>path.join(cacheDir,name))
 ];
 const removed=[];
 let bytes=0;
 for(const target of candidates){
  if(!existsSync(target)||!isSafeChild(root,target))continue;
  bytes+=measureBytes(target);
  if(!dryRun)rmSync(target,{recursive:true,force:true});
  removed.push(path.relative(root,target));
 }
 return {removed,bytes,skipped:null};
}
