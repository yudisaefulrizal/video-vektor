import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {arsipAudio,normalisasiTag,pilihTag,susunKata,pilihSuara,parseSuara,narasiLengkap} from '../lib/elevenlabs.mjs';

test('intonation tags are kept only when the words stay the same',()=>{
 assert.deepEqual(pilihTag(['Halo semua.','Ada 5 kucing.'],['[excited] Halo semua!','[curious] Ada lima kucing.']),['[excited] Halo semua!','Ada 5 kucing.']);
});
test('word timing skips tags and loose punctuation',()=>{
 const characters=[...'[warm ly] Halo, - dunia!'],times=characters.map((_,i)=>i);
 const words=susunKata({characters,character_start_times_seconds:times,character_end_times_seconds:times.map(t=>t+1)});
 assert.deepEqual(words,[{text:'Halo,',start:10,end:15},{text:'dunia!',start:18,end:24}]);
});
test('the narration voice defaults to nc-tts:0 and incomplete ElevenLabs narration is detected',()=>{
 assert.equal(pilihSuara(),'nc-tts:0');assert.equal(pilihSuara('nc-tts'),'nc-tts:0');assert.equal(pilihSuara('NC-TTS'),'nc-tts:0');
 assert.equal(pilihSuara('nc-tts:1'),'nc-tts:1');assert.equal(pilihSuara('nc-tts:2'),'nc-tts:2');
 assert.deepEqual(parseSuara('nc-tts:2'),{id:'nc-tts:2',engine:'nc-tts',speaker:'2'});
 assert.equal(pilihSuara('edge'),'edge');assert.equal(pilihSuara('ElevenLabs'),'elevenlabs');assert.throws(()=>pilihSuara('local'),/tidak dikenal/);assert.throws(()=>pilihSuara('lain'),/tidak dikenal/);
 assert.equal(narasiLengkap(['Halo.'],'/tidak-ada'),false);
});
test('arsipAudio stores deduplicated flat mp3 and json pairs with nama_suara in data-audio/',t=>{
 const root=mkdtempSync(path.join(os.tmpdir(),'vv-arsip-test-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const src=path.join(root,'sample.mp3');writeFileSync(src,'fake-mp3');
 const p1=arsipAudio({voice:'voice_ABC123',voiceName:'yudi',text:'Halo semua!',taggedText:'[playful] Halo semua!',audioPath:src,root});
 assert.equal(p1,path.join(root,'data-audio','0001.mp3'));
 assert.deepEqual(JSON.parse(readFileSync(path.join(root,'data-audio','0001.json'),'utf8')),{text:'Halo semua!',tagged_text:'[playful] Halo semua!',nama_suara:'yudi'});
 const pDup=arsipAudio({voice:'voice_ABC123',voiceName:'yudi',text:'Halo semua!',audioPath:src,root});
 assert.equal(pDup,p1);
 const pOtherSpk=arsipAudio({voice:'voice_XYZ789',voiceName:'budi',text:'Halo semua!',taggedText:'[excited] Halo semua!',audioPath:src,root});
 assert.equal(pOtherSpk,path.join(root,'data-audio','0002.mp3'));
 assert.deepEqual(JSON.parse(readFileSync(path.join(root,'data-audio','0002.json'),'utf8')),{text:'Halo semua!',tagged_text:'[excited] Halo semua!',nama_suara:'budi'});
 const pFallback=arsipAudio({voice:'voice_ABC123',text:'Kalimat kedua.',taggedText:'[curious] Kalimat kedua.',audioPath:src,root});
 assert.equal(pFallback,path.join(root,'data-audio','0003.mp3'));
 assert.deepEqual(JSON.parse(readFileSync(path.join(root,'data-audio','0003.json'),'utf8')),{text:'Kalimat kedua.',tagged_text:'[curious] Kalimat kedua.',nama_suara:'voice_ABC123'});
});
test('normalisasiTag accepts bracketed or bare tag names',()=>{
 assert.equal(normalisasiTag(''), '');
 assert.equal(normalisasiTag('[excited]'), '[excited]');
 assert.equal(normalisasiTag('excited'), '[excited]');
});
