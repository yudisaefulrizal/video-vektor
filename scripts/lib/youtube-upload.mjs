import {createReadStream,existsSync,lstatSync,readFileSync,statSync} from 'node:fs';
import path from 'node:path';
import {ROOT} from './pipeline.mjs';
import {buildShort,SHORT_FILE} from './short.mjs';
import {StudioError} from './studio-store.mjs';
import {openStudioDb,studioDbPath,withTransaction} from './studio-db.mjs';

const UPLOAD_INIT_URL='https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';
const THUMBNAIL_URL='https://www.googleapis.com/upload/youtube/v3/thumbnails/set';
const MAX_TITLE=100;
const MAX_DESCRIPTION=5000;
const strOrNull=v=>(v===undefined||v===null)?null:String(v);
const rowToUpload=row=>({
 kind:row.kind==='short'?'short':'video',
 videoId:row.video_id,
 url:row.url,
 channelId:row.channel_id,
 channelTitle:row.channel_title,
 title:row.title,
 privacyStatus:row.privacy_status,
 thumbnailUploaded:Boolean(row.thumbnail_uploaded),
 thumbnailError:row.thumbnail_error??null,
 uploadedAt:row.uploaded_at
});
const parseError=async response=>{
 try{
  const data=await response.json();
  return data?.error?.message||data?.error_description||data?.error||`HTTP ${response.status}`;
 }catch{return `HTTP ${response.status}`;}
};

export class YouTubeUploader{
 constructor({root=ROOT,db,youtube,now=Date.now,fetchFn=globalThis.fetch}={}){
  this.root=root;
  this.youtube=youtube;
  this.now=now;
  this.fetch=fetchFn;
  this.file=studioDbPath(root);
  this._ownsDb=!db;
  this.db=db??openStudioDb(root);
  this._insertStmt=this.db.prepare(`
   INSERT INTO youtube_uploads (
    project_id, kind, video_id, url, channel_id, channel_title, title,
    privacy_status, thumbnail_uploaded, thumbnail_error, uploaded_at
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  this.uploads={};
  for(const row of this.db.prepare('SELECT * FROM youtube_uploads ORDER BY id DESC').all()){
   if(!this.uploads[row.project_id])this.uploads[row.project_id]=[];
   this.uploads[row.project_id].push(rowToUpload(row));
  }
  this.active=new Set();
 }
 _insertRow(projectId,entry){
  this._insertStmt.run(
   String(projectId),
   entry.kind==='short'?'short':'video',
   String(entry.videoId),
   String(entry.url??''),
   String(entry.channelId??''),
   String(entry.channelTitle??''),
   String(entry.title??''),
   String(entry.privacyStatus??'public'),
   entry.thumbnailUploaded?1:0,
   strOrNull(entry.thumbnailError),
   String(entry.uploadedAt??new Date(this.now()).toISOString())
  );
 }
 save(){
  withTransaction(this.db,()=>{
   this.db.exec('DELETE FROM youtube_uploads');
   for(const [projectId,list] of Object.entries(this.uploads)){
    if(!Array.isArray(list))continue;
    for(let i=list.length-1;i>=0;i--){
     const entry=list[i];
     if(entry&&typeof entry==='object'&&entry.videoId)this._insertRow(projectId,entry);
    }
   }
  });
 }
 closeDb(){
  if(this._ownsDb&&this.db){try{this.db.close();}catch{}this.db=null;}
 }
 listForProject(projectId){
  return Array.isArray(this.uploads[projectId])?this.uploads[projectId]:[];
 }
 recordUpload(projectId,entry){
  const list=this.listForProject(projectId);
  this._insertRow(projectId,entry);
  this.uploads[projectId]=[entry,...list];
  return entry;
 }
 resolveProjectFile(projectId,name){
  if(typeof projectId!=='string'||!/^[a-z0-9][a-z0-9-]{0,71}$/.test(projectId))throw new StudioError('ID proyek tidak valid.',400);
  const file=path.join(this.root,'hasil',projectId,name);
  if(!existsSync(file)||lstatSync(file).isSymbolicLink()||!statSync(file).isFile())return null;
  return file;
 }
 async uploadThumbnail({videoId,accessToken,thumbnailPath}){
  try{
   const buffer=readFileSync(thumbnailPath);
   const response=await this.fetch(`${THUMBNAIL_URL}?videoId=${encodeURIComponent(videoId)}&uploadType=media`,{
    method:'POST',
    headers:{
     Authorization:`Bearer ${accessToken}`,
     'Content-Type':'image/png',
     'Content-Length':String(buffer.length)
    },
    body:buffer
   });
   if(!response.ok)return {uploaded:false,error:await parseError(response)};
   return {uploaded:true,error:null};
  }catch(error){
   return {uploaded:false,error:error.message};
  }
 }
 async ensureProjectShort(projectId){
  const existing=this.resolveProjectFile(projectId,SHORT_FILE);
  if(existing)return existing;
  const videoPath=this.resolveProjectFile(projectId,'video.mp4');
  if(!videoPath)throw new StudioError('Berkas video.mp4 tidak ditemukan.',404);
  const timelinePath=path.join(this.root,'.cache/video-pipeline/projects',projectId,'timeline.json');
  const outPath=path.join(this.root,'hasil',projectId,SHORT_FILE);
  await buildShort({videoPath,timelinePath,outPath,root:this.root});
  return outPath;
 }
 async uploadProjectShort({projectId,channelId,title,mainVideoUrl=null,privacyStatus='public'}={}){
  if(!channelId)throw new StudioError('Pilih channel YouTube tujuan terlebih dahulu.',400);
  const activeKey=`${projectId}:short`;
  if(this.active.has(activeKey))throw new StudioError('Cuplikan Short ini sedang diupload ke YouTube. Tunggu hingga selesai.',409);
  const baseTitle=String(title??'').trim();
  if(!baseTitle)throw new StudioError('Judul cuplikan Short wajib diisi.',400);
  const tag=' #Shorts';
  const cleanTitle=baseTitle.toLowerCase().includes('#short')
   ? baseTitle.slice(0,MAX_TITLE)
   : `${baseTitle.slice(0,MAX_TITLE-tag.length).trim()}${tag}`;
  const cleanDescription=[
   mainVideoUrl?`Tonton video lengkapnya di sini: ${mainVideoUrl}`:'Lihat video lengkapnya di channel ini.',
   '#Shorts'
  ].join('\n\n').slice(0,MAX_DESCRIPTION);
  const privacy=['public','unlisted','private'].includes(privacyStatus)?privacyStatus:'public';
  const account=this.youtube.find(channelId);
  const shortPath=await this.ensureProjectShort(projectId);
  const fileSize=statSync(shortPath).size;

  this.active.add(activeKey);
  try{
   const accessToken=await this.youtube.getValidAccessToken(channelId);
   const initResponse=await this.fetch(UPLOAD_INIT_URL,{
    method:'POST',
    headers:{
     Authorization:`Bearer ${accessToken}`,
     'Content-Type':'application/json; charset=UTF-8',
     'X-Upload-Content-Type':'video/mp4',
     'X-Upload-Content-Length':String(fileSize)
    },
    body:JSON.stringify({
     snippet:{title:cleanTitle,description:cleanDescription,categoryId:'27'},
     status:{privacyStatus:privacy,selfDeclaredMadeForKids:false}
    })
   });
   if(!initResponse.ok){
    throw new StudioError(`Gagal memulai upload Short ke YouTube (${await parseError(initResponse)}).`,502);
   }
   const uploadUrl=initResponse.headers.get('location');
   if(!uploadUrl)throw new StudioError('YouTube tidak mengembalikan URL upload Short.',502);

   const uploadResponse=await this.fetch(uploadUrl,{
    method:'PUT',
    headers:{'Content-Type':'video/mp4','Content-Length':String(fileSize)},
    body:createReadStream(shortPath),
    duplex:'half'
   });
   if(!uploadResponse.ok){
    throw new StudioError(`Upload Short ke YouTube gagal (${await parseError(uploadResponse)}).`,502);
   }
   const result=await uploadResponse.json();
   const videoId=result?.id;
   if(!videoId)throw new StudioError('YouTube tidak mengembalikan ID video Short.',502);

   const entry={
    kind:'short',
    videoId:String(videoId),
    url:`https://youtube.com/shorts/${encodeURIComponent(String(videoId))}`,
    channelId:account.id,
    channelTitle:account.title,
    title:cleanTitle,
    privacyStatus:privacy,
    thumbnailUploaded:false,
    thumbnailError:null,
    uploadedAt:new Date(this.now()).toISOString()
   };
   return this.recordUpload(projectId,entry);
  }finally{
   this.active.delete(activeKey);
  }
 }
 async uploadProjectVideo({projectId,channelId,title,description='',includeThumbnail=true,privacyStatus='public'}={}){
  if(!channelId)throw new StudioError('Pilih channel YouTube tujuan terlebih dahulu.',400);
  const videoPath=this.resolveProjectFile(projectId,'video.mp4');
  if(!videoPath)throw new StudioError('Berkas video.mp4 tidak ditemukan.',404);
  if(this.active.has(projectId))throw new StudioError('Video ini sedang diupload ke YouTube. Tunggu hingga selesai.',409);

  const cleanTitle=String(title??'').trim().slice(0,MAX_TITLE);
  if(!cleanTitle)throw new StudioError('Judul video YouTube wajib diisi.',400);
  const cleanDescription=String(description??'').trim().slice(0,MAX_DESCRIPTION);
  const privacy=['public','unlisted','private'].includes(privacyStatus)?privacyStatus:'public';
  const account=this.youtube.find(channelId);
  const fileSize=statSync(videoPath).size;

  this.active.add(projectId);
  try{
   const accessToken=await this.youtube.getValidAccessToken(channelId);
   const initResponse=await this.fetch(UPLOAD_INIT_URL,{
    method:'POST',
    headers:{
     Authorization:`Bearer ${accessToken}`,
     'Content-Type':'application/json; charset=UTF-8',
     'X-Upload-Content-Type':'video/mp4',
     'X-Upload-Content-Length':String(fileSize)
    },
    body:JSON.stringify({
     snippet:{
      title:cleanTitle,
      description:cleanDescription,
      categoryId:'27'
     },
     status:{
      privacyStatus:privacy,
      selfDeclaredMadeForKids:false
     }
    })
   });
   if(!initResponse.ok){
    throw new StudioError(`Gagal memulai upload ke YouTube (${await parseError(initResponse)}).`,502);
   }
   const uploadUrl=initResponse.headers.get('location');
   if(!uploadUrl)throw new StudioError('YouTube tidak mengembalikan URL upload.',502);

   const uploadResponse=await this.fetch(uploadUrl,{
    method:'PUT',
    headers:{
     'Content-Type':'video/mp4',
     'Content-Length':String(fileSize)
    },
    body:createReadStream(videoPath),
    duplex:'half'
   });
   if(!uploadResponse.ok){
    throw new StudioError(`Upload video ke YouTube gagal (${await parseError(uploadResponse)}).`,502);
   }
   const result=await uploadResponse.json();
   const videoId=result?.id;
   if(!videoId)throw new StudioError('YouTube tidak mengembalikan ID video.',502);

   let thumbnailUploaded=false,thumbnailError=null;
   if(includeThumbnail){
    const thumbnailPath=this.resolveProjectFile(projectId,'thumbnail.png');
    if(thumbnailPath){
     const thumb=await this.uploadThumbnail({videoId,accessToken,thumbnailPath});
     thumbnailUploaded=thumb.uploaded;
     thumbnailError=thumb.error;
    }
   }

   const entry={
    kind:'video',
    videoId:String(videoId),
    url:`https://youtu.be/${encodeURIComponent(String(videoId))}`,
    channelId:account.id,
    channelTitle:account.title,
    title:cleanTitle,
    privacyStatus:privacy,
    thumbnailUploaded,
    thumbnailError,
    uploadedAt:new Date(this.now()).toISOString()
   };
   return this.recordUpload(projectId,entry);
  }finally{
   this.active.delete(projectId);
  }
 }
}
