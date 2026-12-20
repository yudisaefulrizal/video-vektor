import assert from 'node:assert/strict';
import test from 'node:test';
import {pilihTag,susunKata,pilihSuara,narasiLengkap} from '../lib/elevenlabs.mjs';

test('intonation tags are kept only when the words stay the same',()=>{
 assert.deepEqual(pilihTag(['Halo semua.','Ada 5 kucing.'],['[excited] Halo semua!','[curious] Ada lima kucing.']),['[excited] Halo semua!','Ada 5 kucing.']);
});
test('word timing skips tags and loose punctuation',()=>{
 const characters=[...'[warm ly] Halo, - dunia!'],times=characters.map((_,i)=>i);
 const words=susunKata({characters,character_start_times_seconds:times,character_end_times_seconds:times.map(t=>t+1)});
 assert.deepEqual(words,[{text:'Halo,',start:10,end:15},{text:'dunia!',start:18,end:24}]);
});
test('the narration voice defaults to local TTS and incomplete ElevenLabs narration is detected',()=>{
 assert.equal(pilihSuara(),'local');assert.equal(pilihSuara('edge'),'edge');assert.equal(pilihSuara('ElevenLabs'),'elevenlabs');assert.throws(()=>pilihSuara('lain'),/tidak dikenal/);
 assert.equal(narasiLengkap(['Halo.'],'/tidak-ada'),false);
});
