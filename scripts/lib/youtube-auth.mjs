import {randomBytes} from 'node:crypto';
import {chmodSync,existsSync} from 'node:fs';
import path from 'node:path';
import {ROOT,readJson,writeJson} from './pipeline.mjs';
import {StudioError} from './studio-store.mjs';

export const YOUTUBE_SCOPES=[
 'https://www.googleapis.com/auth/youtube.upload',
 'https://www.googleapis.com/auth/youtube.readonly',
 'https://www.googleapis.com/auth/userinfo.email'
];
const AUTH_URL='https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL='https://oauth2.googleapis.com/token';
const CHANNELS_URL='https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true';
const USERINFO_URL='https://www.googleapis.com/oauth2/v2/userinfo';
const REVOKE_URL='https://oauth2.googleapis.com/revoke';
const STATE_TTL_MS=10*60e3;
const read=(file,fallback=null)=>{try{return readJson(file);}catch{return fallback;}};
const parseError=async response=>{
 try{
  const data=await response.json();
  return data?.error?.message||data?.error_description||data?.error||`HTTP ${response.status}`;
 }catch{return `HTTP ${response.status}`;}
};

export function readYouTubeConfig(env=process.env){
 const clientId=String(env.GOOGLE_CLIENT_ID??'').trim();
 const clientSecret=String(env.GOOGLE_CLIENT_SECRET??'').trim();
 const redirectUri=String(env.GOOGLE_REDIRECT_URI??'').trim();
 return {clientId,clientSecret,redirectUri};
}

export class YouTubeAccountStore{
 constructor({root=ROOT,now=Date.now,fetchFn=globalThis.fetch,config=()=>readYouTubeConfig()}={}){
  this.root=root;
  this.now=now;
  this.fetch=fetchFn;
  this.getConfig=config;
  this.file=path.join(root,'.cache/video-pipeline/studio/youtube-accounts.json');
  this.pendingStates=new Map();
  const data=read(this.file,[]);
  this.accounts=Array.isArray(data)?data:[];
 }
 save(){
  writeJson(this.file,this.accounts);
  try{if(existsSync(this.file))chmodSync(this.file,0o600);}catch{}
 }
 config(){
  const raw=this.getConfig()??{};
  return {
   clientId:String(raw.clientId??'').trim(),
   clientSecret:String(raw.clientSecret??'').trim(),
   redirectUri:String(raw.redirectUri??'').trim()
  };
 }
 configured(){
  const cfg=this.config();
  return Boolean(cfg.clientId&&cfg.clientSecret);
 }
 resolveRedirectUri(fallback=''){
  return this.config().redirectUri||String(fallback??'').trim();
 }
 pruneStates(){
  const t=this.now();
  for(const [state,entry] of this.pendingStates)if(entry.expiresAt<=t)this.pendingStates.delete(state);
 }
 hasValidState(state){
  this.pruneStates();
  return typeof state==='string'&&this.pendingStates.has(state);
 }
 publicAccount(account){
  const expiresAt=account.expiresAt??null;
  const expired=expiresAt?Date.parse(expiresAt)<=this.now():false;
  const hasRefreshToken=Boolean(account.refreshToken||account.hasRefreshToken);
  const hasTokens=Boolean(account.accessToken||hasRefreshToken);
  let status='active';
  if(account.disconnectedAt||!hasTokens)status='disconnected';
  else if(account.lastError)status='error';
  else if(expired&&!hasRefreshToken)status='expired';
  return {
   id:account.id,
   title:account.title,
   handle:account.handle??null,
   email:account.email??null,
   avatar:account.avatar??null,
   subscriberCount:account.subscriberCount??null,
   videoCount:account.videoCount??null,
   connectedAt:account.connectedAt??null,
   disconnectedAt:account.disconnectedAt??null,
   updatedAt:account.updatedAt??null,
   expiresAt,
   hasRefreshToken,
   status,
   lastError:account.lastError??null
  };
 }
 snapshot({redirectUri=''}={}){
  return {
   configured:this.configured(),
   redirectUri:this.resolveRedirectUri(redirectUri),
   accounts:this.accounts.map(a=>this.publicAccount({
    ...a,
    hasRefreshToken:Boolean(a.refreshToken)
   })).sort((a,b)=>(b.connectedAt??'').localeCompare(a.connectedAt??''))
  };
 }
 beginAuth({redirectUri=''}={}){
  const cfg=this.config();
  if(!cfg.clientId||!cfg.clientSecret)throw new StudioError('GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum diatur di file .env.',400);
  const resolvedRedirect=cfg.redirectUri||String(redirectUri??'').trim();
  if(!resolvedRedirect)throw new StudioError('Redirect URI OAuth tidak tersedia.',400);
  this.pruneStates();
  const state=randomBytes(24).toString('hex');
  this.pendingStates.set(state,{redirectUri:resolvedRedirect,expiresAt:this.now()+STATE_TTL_MS});
  const params=new URLSearchParams({
   client_id:cfg.clientId,
   redirect_uri:resolvedRedirect,
   response_type:'code',
   scope:YOUTUBE_SCOPES.join(' '),
   access_type:'offline',
   include_granted_scopes:'true',
   prompt:'consent select_account',
   state
  });
  return `${AUTH_URL}?${params.toString()}`;
 }
 async fetchChannelInfo(accessToken){
  const response=await this.fetch(CHANNELS_URL,{headers:{Authorization:`Bearer ${accessToken}`}});
  if(!response.ok)throw new StudioError(`Gagal mengambil data channel YouTube (${await parseError(response)}).`,502);
  const data=await response.json();
  const channel=data?.items?.[0];
  if(!channel?.id)throw new StudioError('Akun Google ini belum memiliki channel YouTube. Buat channel di YouTube terlebih dahulu lalu coba lagi.',400);
  const snippet=channel.snippet??{},stats=channel.statistics??{};
  const thumb=snippet.thumbnails?.default?.url||snippet.thumbnails?.medium?.url||snippet.thumbnails?.high?.url||null;
  return {
   id:String(channel.id),
   title:String(snippet.title??'Channel YouTube'),
   handle:snippet.customUrl?String(snippet.customUrl):null,
   avatar:thumb?String(thumb):null,
   subscriberCount:stats.hiddenSubscriberCount?null:(stats.subscriberCount??null),
   videoCount:stats.videoCount??null
  };
 }
 async fetchEmail(accessToken){
  try{
   const response=await this.fetch(USERINFO_URL,{headers:{Authorization:`Bearer ${accessToken}`}});
   if(!response.ok)return null;
   const data=await response.json();
   return data?.email?String(data.email):null;
  }catch{return null;}
 }
 async exchangeCode({code,redirectUri}){
  const cfg=this.config();
  if(!cfg.clientId||!cfg.clientSecret)throw new StudioError('GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum diatur di file .env.',400);
  const body=new URLSearchParams({
   code:String(code),
   client_id:cfg.clientId,
   client_secret:cfg.clientSecret,
   redirect_uri:redirectUri,
   grant_type:'authorization_code'
  });
  const response=await this.fetch(TOKEN_URL,{
   method:'POST',
   headers:{'Content-Type':'application/x-www-form-urlencoded'},
   body:body.toString()
  });
  if(!response.ok)throw new StudioError(`Gagal menukar kode OAuth Google (${await parseError(response)}).`,502);
  return response.json();
 }
 async handleCallback({code,state,error}={}){
  this.pruneStates();
  const pending=typeof state==='string'?this.pendingStates.get(state):null;
  if(!pending)throw new StudioError('Sesi login OAuth tidak valid atau sudah kedaluwarsa. Silakan coba tambah akun lagi.',400);
  this.pendingStates.delete(state);
  if(error)throw new StudioError(error==='access_denied'?'Login dibatalkan oleh pengguna.':`Login Google gagal: ${String(error)}`,400);
  if(!code)throw new StudioError('Kode otorisasi dari Google tidak ditemukan.',400);
  const tokenData=await this.exchangeCode({code,redirectUri:pending.redirectUri});
  if(!tokenData?.access_token)throw new StudioError('Google tidak mengembalikan access token.',502);
  const channel=await this.fetchChannelInfo(tokenData.access_token);
  const email=await this.fetchEmail(tokenData.access_token);
  const isoNow=new Date(this.now()).toISOString();
  const expiresIn=Number(tokenData.expires_in??0);
  const expiresAt=Number.isFinite(expiresIn)&&expiresIn>0?new Date(this.now()+expiresIn*1000).toISOString():null;
  const index=this.accounts.findIndex(a=>a.id===channel.id);
  const existing=index>=0?this.accounts[index]:null;
  const record={
   ...channel,
   email:email??existing?.email??null,
   accessToken:String(tokenData.access_token),
   refreshToken:tokenData.refresh_token?String(tokenData.refresh_token):(existing?.refreshToken??null),
   scope:String(tokenData.scope??YOUTUBE_SCOPES.join(' ')),
   tokenType:String(tokenData.token_type??'Bearer'),
   expiresAt,
   connectedAt:existing?.connectedAt??isoNow,
   disconnectedAt:null,
   updatedAt:isoNow,
   lastError:null
  };
  if(index>=0)this.accounts[index]=record;
  else this.accounts.push(record);
  this.save();
  return this.publicAccount({...record,hasRefreshToken:Boolean(record.refreshToken)});
 }
 find(id){
  const account=this.accounts.find(a=>a.id===id);
  if(!account)throw new StudioError('Akun YouTube tidak ditemukan.',404);
  return account;
 }
 async refreshToken(account){
  const cfg=this.config();
  if(!cfg.clientId||!cfg.clientSecret)throw new StudioError('GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum diatur di file .env.',400);
  if(!account.refreshToken)throw new StudioError('Refresh token tidak tersedia. Silakan login ulang akun ini.',400);
  const body=new URLSearchParams({
   client_id:cfg.clientId,
   client_secret:cfg.clientSecret,
   refresh_token:account.refreshToken,
   grant_type:'refresh_token'
  });
  const response=await this.fetch(TOKEN_URL,{
   method:'POST',
   headers:{'Content-Type':'application/x-www-form-urlencoded'},
   body:body.toString()
  });
  if(!response.ok){
   const message=await parseError(response);
   account.lastError=`Token gagal diperbarui (${message}). Silakan login ulang.`;
   account.updatedAt=new Date(this.now()).toISOString();
   this.save();
   throw new StudioError(account.lastError,401);
  }
  const tokenData=await response.json();
  if(!tokenData?.access_token)throw new StudioError('Google tidak mengembalikan access token baru.',502);
  account.accessToken=String(tokenData.access_token);
  const expiresIn=Number(tokenData.expires_in??0);
  account.expiresAt=Number.isFinite(expiresIn)&&expiresIn>0?new Date(this.now()+expiresIn*1000).toISOString():null;
  account.updatedAt=new Date(this.now()).toISOString();
  account.lastError=null;
  this.save();
  return account.accessToken;
 }
 async getValidAccessToken(id){
  const account=this.find(id);
  if(account.disconnectedAt||(!account.accessToken&&!account.refreshToken)){
   throw new StudioError('Akun YouTube ini sedang terputus. Silakan hubungkan kembali terlebih dahulu.',401);
  }
  const expiresAt=account.expiresAt?Date.parse(account.expiresAt):0;
  if(account.accessToken&&expiresAt-this.now()>60e3)return account.accessToken;
  return this.refreshToken(account);
 }
 async refreshAccount(id){
  const account=this.find(id);
  if(account.disconnectedAt||(!account.accessToken&&!account.refreshToken)){
   throw new StudioError('Akun YouTube ini sedang terputus. Silakan hubungkan kembali terlebih dahulu.',400);
  }
  try{
   const token=account.refreshToken?await this.refreshToken(account):account.accessToken;
   const channel=await this.fetchChannelInfo(token);
   Object.assign(account,channel,{updatedAt:new Date(this.now()).toISOString(),lastError:null});
   this.save();
   return this.publicAccount({...account,hasRefreshToken:Boolean(account.refreshToken)});
  }catch(error){
   account.lastError=error.message;
   account.updatedAt=new Date(this.now()).toISOString();
   this.save();
   throw error;
  }
 }
 disconnect(id){
  const account=this.find(id);
  const tokenToRevoke=account.refreshToken||account.accessToken;
  const isoNow=new Date(this.now()).toISOString();
  account.accessToken=null;
  account.refreshToken=null;
  account.expiresAt=null;
  account.disconnectedAt=isoNow;
  account.updatedAt=isoNow;
  account.lastError=null;
  this.save();
  if(tokenToRevoke){
   Promise.resolve().then(()=>this.fetch(REVOKE_URL,{
    method:'POST',
    headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({token:tokenToRevoke}).toString()
   })).catch(()=>{});
  }
  return this.publicAccount({...account,hasRefreshToken:false});
 }
 remove(id){
  const index=this.accounts.findIndex(a=>a.id===id);
  if(index<0)throw new StudioError('Akun YouTube tidak ditemukan.',404);
  const [removed]=this.accounts.splice(index,1);
  this.save();
  const tokenToRevoke=removed.refreshToken||removed.accessToken;
  if(tokenToRevoke){
   Promise.resolve().then(()=>this.fetch(REVOKE_URL,{
    method:'POST',
    headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({token:tokenToRevoke}).toString()
   })).catch(()=>{});
  }
  return {id:removed.id,title:removed.title};
 }
}
