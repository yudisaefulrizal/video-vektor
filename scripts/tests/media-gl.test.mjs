import test from 'node:test';
import assert from 'node:assert/strict';
import {hasUsableGpu,resolveGlRenderer,runWithGlFallback} from '../lib/media.mjs';

test('hasUsableGpu returns true when /dev/dri render node is accessible on Linux',()=>{
 const gpu=hasUsableGpu({
  platform:'linux',
  exists:p=>p==='/dev/dri',
  readdir:()=>['card1','renderD128'],
  access:()=>{},
  exec:()=>{throw new Error('no nvidia');},
 });
 assert.equal(gpu,true);
});

test('hasUsableGpu falls back to nvidia-smi when /dev/dri is unavailable',()=>{
 const gpu=hasUsableGpu({
  platform:'linux',
  exists:()=>false,
  exec:()=>Buffer.from('GPU 0'),
 });
 assert.equal(gpu,true);
});

test('hasUsableGpu returns false when neither DRM render node nor nvidia-smi works',()=>{
 const gpu=hasUsableGpu({
  platform:'linux',
  exists:p=>p==='/dev/dri',
  readdir:()=>['renderD128'],
  access:()=>{throw new Error('EACCES');},
  exec:()=>{throw new Error('no nvidia');},
 });
 assert.equal(gpu,false);
});

test('resolveGlRenderer selects angle with swangle fallback when auto and GPU exists',()=>{
 const res=resolveGlRenderer('auto',{platform:'linux',exists:()=>true,readdir:()=>['renderD128'],access:()=>{}});
 assert.deepEqual(res,{gl:'angle',auto:true,fallback:'swangle'});
});

test('resolveGlRenderer selects swangle directly when auto and no GPU exists',()=>{
 const res=resolveGlRenderer('',{platform:'linux',exists:()=>false,exec:()=>{throw new Error('no gpu');}});
 assert.deepEqual(res,{gl:'swangle',auto:true,fallback:null});
});

test('resolveGlRenderer respects explicit REMOTION_GL value',()=>{
 assert.deepEqual(resolveGlRenderer('swangle'),{gl:'swangle',auto:false,fallback:null});
 assert.deepEqual(resolveGlRenderer('ANGLE'),{gl:'angle',auto:false,fallback:null});
});

test('runWithGlFallback retries with fallback renderer on failure',async()=>{
 const calls=[];
 const result=await runWithGlFallback({
  glInfo:{gl:'angle',auto:true,fallback:'swangle'},
  run:async gl=>{
   calls.push(gl);
   if(gl==='angle')throw new Error('WebGL context failed');
   return 'ok';
  },
 });
 assert.equal(result,'ok');
 assert.deepEqual(calls,['angle','swangle']);
});

test('runWithGlFallback does not retry when aborted',async()=>{
 const controller=new AbortController();
 controller.abort();
 const calls=[];
 await assert.rejects(
  runWithGlFallback({
   glInfo:{gl:'angle',auto:true,fallback:'swangle'},
   signal:controller.signal,
   run:async gl=>{calls.push(gl);throw new Error('aborted');},
  }),
  /aborted/,
 );
 assert.deepEqual(calls,['angle']);
});
