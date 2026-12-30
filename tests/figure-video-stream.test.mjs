import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {playLongCut} from '../figure-cut-player.mjs';

test('private long clip asks for one window, preloads once, cancels and skips on a distant seek', async t=>{
  const original=globalThis.MediaSource;
  t.after(()=>{if(original)globalThis.MediaSource=original;else delete globalThis.MediaSource;});
  let end=0;
  class Buffer extends EventTarget {
    buffered={get length(){return end?1:0},start:()=>0,end:()=>end};
    abort(){}
    appendBuffer(){end=120;queueMicrotask(()=>this.dispatchEvent(new Event('updateend')));}
  }
  globalThis.MediaSource=class extends EventTarget {
    static isTypeSupported(){return true}
    addSourceBuffer(){return new Buffer()}
  };
  const video=Object.assign(new EventTarget(),{currentTime:0,paused:false,ended:false});
  const controller=new AbortController(),calls=[];
  const read=(block,signal)=>{
    calls.push({block,signal});
    if(block===0)return new Response('moov...soun...moof',{headers:{'Content-Type':'video/mp4'}});
    return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
  };
  const work=playLongCut({video,duration:737.32,signal:controller.signal,read,attach:source=>queueMicrotask(()=>source.dispatchEvent(new Event('sourceopen')))});
  await tick();
  const time=(value,name='timeupdate')=>{video.currentTime=value;video.dispatchEvent(new Event(name));};
  time(85);time(104);
  assert.deepEqual(calls.map(c=>c.block),[0]);
  time(106);time(107);time(109);
  assert.deepEqual(calls.map(c=>c.block),[0,1]);
  time(730,'seeking');
  await tick();
  assert.ok(calls[1].signal.aborted);
  assert.deepEqual(calls.map(c=>c.block),[0,1,6]);
  controller.abort();
  await work;
  assert.ok(calls[2].signal.aborted);
  time(5);
  assert.equal(calls.length,3);
});
