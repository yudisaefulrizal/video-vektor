import path from 'node:path';
import {existsSync,mkdirSync,readdirSync,renameSync} from 'node:fs';
import {loadEnvFile} from 'node:process';
import {ROOT,paths,readJson,writeJson} from './pipeline.mjs';
import {DEFAULT_STYLE} from './styles.mjs';
import {LEGACY_SKILL} from './skills.mjs';

export function loadEnvironment(){
 const file=path.join(ROOT,'.env');
 if(existsSync(file))loadEnvFile(file);
}
export function projectSlug(title){
 const slug=title.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,72).replace(/-$/,'');
 if(!slug)throw new Error('Judul harus memiliki huruf atau angka untuk nama folder proyek.');
 return slug;
}
// Folder names start with the first and last character of the style and of the skill, e.g. vg-ka-<judul>.
const code=name=>{const text=String(name).replace(/[^a-z0-9]/gi,'').toLowerCase();return text[0]+text.at(-1);};
export const projectName=(title,{style,skill})=>{projectSlug(title);return projectSlug(`${code(style)} ${code(skill)} ${title}`);};
const numbered=(slug,n)=>{const suffix=n===1?'':`-${n}`;return slug.slice(0,72-suffix.length).replace(/-$/,'')+suffix;};
export function projectPaths(id,root=ROOT){
 if(!/^[a-z0-9][a-z0-9-]{0,71}$/.test(id))throw new Error('ID proyek tidak valid.');
 const base=paths(root,id);
 return {...base,id,preProduction:path.join(base.out,'pra-produksi.json'),legacyScript:path.join(base.out,'naskah.json'),script:path.join(base.cache,'naskah.json'),thumbnail:path.join(base.cache,'thumbnail.png'),metadata:path.join(base.cache,'project.json'),publicDir:path.join(base.cache,'public'),audioDir:path.join(base.cache,'public/audio'),timeline:path.join(base.cache,'timeline.json'),plan:path.join(base.cache,'animation-plan.json'),props:path.join(base.cache,'render-props.json'),source:path.join(base.out,'source'),session:path.join(base.cache,'session.json'),control:path.join(base.cache,'control.json')};
}
export function projectEnvironment(p){
 return {PIPELINE_PROJECT_ID:p.id,PIPELINE_PROJECT_DIR:p.out,PIPELINE_WORK_DIR:p.cache,PIPELINE_PUBLIC_DIR:p.publicDir};
}
export function ensureProject(p){
 for(const dir of [p.out,p.cache,p.publicDir,p.audioDir,p.reports])mkdirSync(dir,{recursive:true});
 // Call under the pipeline lock. Preserve authored code when resuming old projects.
 const legacySource=path.join(p.cache,'source');
 if(!existsSync(p.source)&&existsSync(legacySource))renameSync(legacySource,p.source);
}
const read=file=>{try{return readJson(file);}catch{return null;}};
const same=(a,b)=>String(a??'').toLowerCase()===String(b??'').toLowerCase();
// Projects without a recorded style or skill predate that choice.
const sameChoice=(meta,{style,skill})=>(meta.style??DEFAULT_STYLE)===style&&(meta.skill??LEGACY_SKILL)===skill;
// A renamed project keeps its original input as `theme`, so entering it again finds the same project.
export function findProject(theme,choice,root=ROOT){
 const dir=path.join(root,'.cache/video-pipeline/projects');if(!existsSync(dir))return null;
 return readdirSync(dir).find(id=>{const meta=read(path.join(dir,id,'project.json'));return meta&&same(meta.theme??meta.title,theme)&&sameChoice(meta,choice);})??null;
}
// The project for this theme, style and skill: the existing one, or a free folder for a new one.
export function projectId(theme,choice,root=ROOT){
 const found=findProject(theme,choice,root);if(found)return found;
 const slug=projectName(theme,choice);
 for(let n=1;;n++){
  const id=numbered(slug,n),meta=read(projectPaths(id,root).metadata);
  // Two choices can share a code; the same theme then gets a numbered folder. Other themes are rejected by belongsTo.
  if(!meta||!same(meta.theme??meta.title,theme))return id;
 }
}
export const belongsTo=(metadata,theme)=>!metadata?.title||same(metadata.theme??metadata.title,theme)||same(metadata.title,theme);
// Names the folders after the generated title. Call only when nothing else is writing to the project.
export function renameProject(p,title,choice,root=p.root){
 let slug;try{slug=projectName(title,choice);}catch{return p;}
 if(slug===p.id)return p;
 let next;
 for(let n=1;;n++){
  const id=numbered(slug,n);
  if(id===p.id)return p;
  const candidate=projectPaths(id,root);
  if(!existsSync(candidate.out)&&!existsSync(candidate.cache)){next=candidate;break;}
 }
 renameSync(p.out,next.out);
 try{renameSync(p.cache,next.cache);}catch(error){renameSync(next.out,p.out);throw error;}
 for(const [file,key] of [[next.metadata,'id'],[path.join(next.cache,'status.json'),'projectId'],[next.receipt,'projectId']]){
  const value=read(file);if(value)writeJson(file,{...value,[key]:next.id});
 }
 // The studio queue reads this to follow the project to its new folder.
 writeJson(path.join(root,'.cache/video-pipeline/studio/renames',`${p.id}.json`),{from:p.id,to:next.id,title});
 return next;
}
export function selectedProject(){
 const id=process.env.PIPELINE_PROJECT_ID;
 if(!id)throw new Error('Pilih proyek dengan --project <id> atau berikan judul.');
 return projectPaths(id);
}
