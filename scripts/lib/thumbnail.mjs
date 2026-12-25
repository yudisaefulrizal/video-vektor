import path from 'node:path';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {ROOT,command,fingerprint} from './pipeline.mjs';
import {resolveGlRenderer,runWithGlFallback} from './media.mjs';

export const ENTRY='production-entry.tsx';
export const hasThumbnail=source=>existsSync(path.join(source,'Thumbnail.tsx'));
// Production entry: registers the thumbnail still, and a picture whose first frame is that thumbnail.
const code=`import React,{useState} from 'react';
import {AbsoluteFill,Composition,Sequence,continueRender,delayRender,registerRoot,staticFile} from 'remotion';
import {VisualFilm} from './Film';
import {Thumbnail} from './Thumbnail';
import timeline from './timeline.json';

const Cover:React.FC=()=>{
 const [handle]=useState(()=>delayRender('Memuat font thumbnail'));
 useState(()=>Promise.all([['Regular','400'],['Heavy','900']].map(([file,weight])=>new FontFace('Lato',\`url("\${staticFile(\`fonts/Lato-\${file}.ttf\`)}")\`,{weight}).load().then(font=>document.fonts.add(font)))).then(()=>continueRender(handle)));
 return <AbsoluteFill style={{fontFamily:'Lato'}}><Thumbnail/></AbsoluteFill>;
};
const Picture:React.FC=()=> <AbsoluteFill><VisualFilm/><Sequence durationInFrames={1} name="Thumbnail"><Cover/></Sequence></AbsoluteFill>;
registerRoot(()=> <>
 <Composition id="ProjectThumbnail" component={Cover} durationInFrames={1} fps={timeline.fps} width={1920} height={1080}/>
 <Composition id="ProjectVisual" component={Picture} durationInFrames={timeline.durationInFrames} fps={timeline.fps} width={1920} height={1080}/>
</>);
`;
// Returns the entry to render; projects without a thumbnail keep their original entry.
export function pictureEntry(source){
 if(!hasThumbnail(source))return path.join(source,'index.ts');
 const file=path.join(source,ENTRY);
 if(!existsSync(file)||readFileSync(file,'utf8')!==code)writeFileSync(file,code);
 return file;
}
export async function renderThumbnail({source,output,publicDir,env,signal}){
 if(!hasThumbnail(source))throw new Error('Thumbnail.tsx belum dibuat di folder kode proyek. Lanjutkan proses agar agen membuatnya.');
 const glInfo=resolveGlRenderer(env?.REMOTION_GL??process.env.REMOTION_GL);
 await runWithGlFallback({
  glInfo,
  signal,
  onFallback:(from,to)=>console.warn(`Thumbnail GL "${from}" gagal; fallback ke "${to}" (CPU).`),
  run:gl=>command(process.execPath,[path.join(ROOT,'node_modules/@remotion/cli/remotion-cli.js'),'still',pictureEntry(source),'ProjectThumbnail',output,'--image-format=png',`--public-dir=${publicDir}`,`--gl=${gl}`,'--log=error'],{env,signal}),
 });
}
export function visualFingerprint(p,root=ROOT){
 return fingerprint([path.relative(root,p.source),'remotion.config.ts','package-lock.json',path.relative(root,path.join(p.publicDir,'fonts'))],root);
}
