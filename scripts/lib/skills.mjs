import {existsSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {ROOT} from './pipeline.mjs';

export const DEFAULT_SKILL='kurzgesagt';
// The original script skill; projects made before the pre-production skills were all written with it.
export const LEGACY_SKILL='hddem';
const FOLDER='skill/skill-pra-produksi',PREFIX='skill-pra-produksi-';
const NAMES={kokbisa:'Kok Bisa',kurzgesagt:'Kurzgesagt',teded:'TED-Ed',markrober:'Mark Rober',veritasium:'Veritasium',[LEGACY_SKILL]:'HDDEM'};

// Every skill-pra-produksi-<id>.md in the folder is offered, plus HDDEM.
export function listSkills(root=ROOT){
 const dir=path.join(root,FOLDER);
 const found=existsSync(dir)?readdirSync(dir).flatMap(name=>{const match=new RegExp(`^${PREFIX}([a-z0-9-]+)\\.md$`).exec(name);return match?[{id:match[1],file:`${FOLDER}/${name}`}]:[];}):[];
 if(existsSync(path.join(root,'skill/pembuat-naskah.md')))found.push({id:LEGACY_SKILL,file:'skill/pembuat-naskah.md'});
 const order=Object.keys(NAMES),rank=id=>order.includes(id)?order.indexOf(id):order.length;
 return found.map(skill=>({...skill,name:NAMES[skill.id]??skill.id})).sort((a,b)=>rank(a.id)-rank(b.id)||a.id.localeCompare(b.id));
}
export function resolveSkill(value,root=ROOT){
 const id=String(value||process.env.SKILL||DEFAULT_SKILL).trim().toLowerCase(),skill=listSkills(root).find(s=>s.id===id);
 if(!skill)throw new Error(`Skill pra-produksi tidak ditemukan: ${id}.`);
 return skill;
}
