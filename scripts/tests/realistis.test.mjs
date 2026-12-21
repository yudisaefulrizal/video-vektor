import assert from 'node:assert/strict';
import test from 'node:test';
import {periksaRencana,susunScene} from '../../styles/realistis/contoh/lib/susun.mjs';
import {daftarSuasana,pilihLatar,titikMuncul} from '../aset/audio.mjs';
import {isiLaporan} from '../aset/mode.mjs';
import {loadStyle} from '../lib/styles.mjs';

const kata=teks=>teks.split(' ').map((text,i)=>({text,start:i,end:i+.5}));
const timeline={fps:30,scenes:[{from:0,durationInFrames:120,audioLead:12,captions:[{words:kata('satu dua tiga')}]}]};
const klip={file:'aset/a.mp4',media:'video',sidik:'x',disetujui:true,sumber:'https://contoh.test/v',kredit:'Cuplikan: Kanal'};
const rencana=extra=>({suasana:'alam',scenes:[{aset:{id:'a',jenis:'video'},...extra}]});

test('the realistic style uses asset mode; other styles keep authored code',()=>{
 assert.equal(loadStyle('realistis').mode,'aset');assert.equal(loadStyle('animasi-sederhana').mode,'kode');
});
test('an asset is only used after it passes inspection',()=>{
 assert.deepEqual(periksaRencana(timeline,rencana(),{a:klip}),[]);
 assert.match(periksaRencana(timeline,rencana(),{a:{...klip,disetujui:false}})[0],/belum lolos/);
 assert.match(periksaRencana(timeline,rencana(),{})[0],/belum diambil/);
 assert.match(periksaRencana(timeline,{scenes:[{}]},{})[0],/kosong/);
 assert.match(periksaRencana(timeline,{scenes:[]},{})[0],/1 elemen/);
});
test('animation timing follows the narration words, including the lead-in',()=>{
 const [s]=susunScene(timeline,rencana({lapisan:[{jenis:'label',saat:'dua'}]}),{a:klip});
 assert.equal(s.lapisan[0].detik,1.4);assert.deepEqual(titikMuncul([s],30),[1.4]);
 assert.match(periksaRencana(timeline,rencana({lapisan:[{jenis:'label',saat:'empat'}]}),{a:klip})[0],/tidak ada dalam narasi/);
});
test('background audio comes from the collection and the report lists sources and fallbacks',()=>{
 assert(daftarSuasana().includes('alam'));assert.throws(()=>pilihLatar({suasana:'tidak-ada'}),/tidak ditemukan/);
 const text=isiLaporan(susunScene(timeline,rencana({cadangan:'Video tidak lolos.'}),{a:klip}),pilihLatar({suasana:'alam'}));
 assert.match(text,/contoh\.test/);assert.match(text,/CADANGAN: Video tidak lolos/);assert.match(text,/Suara latar/);
});
test('the no-backsound variant shares the realistic style but drops background audio',()=>{
 const asli=loadStyle('realistis'),tanpa=loadStyle('realistis-no-backsound');
 assert.equal(tanpa.mode,'aset');assert.equal(tanpa.example,asli.example);assert(tanpa.guide.startsWith(asli.guide));
 assert.equal(asli.latar,true);assert.equal(tanpa.latar,false);
 assert.doesNotMatch(isiLaporan(susunScene(timeline,rencana(),{a:klip}),null),/Suara latar/);
});
