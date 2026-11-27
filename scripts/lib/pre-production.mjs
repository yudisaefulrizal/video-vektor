import {existsSync} from 'node:fs';
import {readJson,writeJson} from './pipeline.mjs';
import {LEGACY_SKILL} from './skills.mjs';

const text=value=>typeof value==='string'&&value.trim().length>0;
export function validatePreProduction(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||!text(value.judul)||!text(value.prompt_thumbnail))throw new Error('pra-produksi.json harus berupa objek dengan judul, prompt_thumbnail, dan naskah.');
 const {naskah}=value;
 if(!Array.isArray(naskah)||!naskah.length||naskah.some(s=>!text(s?.audio_text)||typeof s.motion_description!=='string'))throw new Error('Naskah harus berupa array dengan audio_text dan motion_description pada setiap elemen.');
 return value;
}
// Reads the skill output; HDDEM keeps the user's input as both title and thumbnail prompt.
export function loadPreProduction(file,{skill,theme}={}){
 const value=validatePreProduction(readJson(file));
 if(skill===LEGACY_SKILL&&theme&&(value.judul!==theme||value.prompt_thumbnail!==theme)){
  const fixed={...value,judul:theme,prompt_thumbnail:theme};writeJson(file,fixed);return fixed;
 }
 return value;
}
// Older projects only have naskah.json; wrap it so they can be resumed without rewriting the script.
export function adoptLegacyScript({legacy,file,title}){
 if(existsSync(file)||!existsSync(legacy))return false;
 writeJson(file,{judul:title,prompt_thumbnail:title,naskah:readJson(legacy)});return true;
}
