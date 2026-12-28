import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import vm from 'node:vm';

const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const moduleSource=read('video-episodes.mjs');

function setup(enabled=false){
  let saved=enabled?'yes':'no',stopped=0;
  const jobs=[],states=[],applied=[];
  class Worker{
    constructor(url){assert.equal(url,'/video-speech-worker.mjs?v=1')}
    postMessage(data){jobs.push({worker:this,data})}
    terminate(){stopped++}
  }
  const el=()=>({
    children:[],append(...children){this.children.push(...children)},
    classList:{add(){},remove(){}},setAttribute(){},removeAttribute(){}
  });
  const button=(textContent,onclick)=>({...el(),textContent,onclick});
  const controls=vm.runInNewContext('('+moduleSource.slice(moduleSource.indexOf('function speechControls('),moduleSource.indexOf('// One timeline.'))+')',{
    Worker,el,button,setTimeout,clearTimeout,localStorage:{getItem:()=>saved,setItem:(k,v)=>{saved=v}}
  });
  function upload(){
    const abort=new AbortController();
    const area=controls({root:{isConnected:true},source:'file',duration:90,signal:abort.signal,apply:e=>applied.push(e),
      pending:value=>states.push(value),canStart:()=>true});
    return {abort,button:area.children[1]};
  }
  return {upload,jobs,states,applied,stops:()=>stopped};
}

test('speech is opt-in. Start at most one job per upload and stop on cancel, failure or skip',()=>{
  const {jobs,states,applied,upload,stops}=setup();
  const first=upload();
  assert.equal(jobs.length,0);
  first.button.onclick();
  assert.equal(jobs.length,1);
  assert.deepEqual(Object.keys(jobs[0].data),['file','duration']);
  jobs[0].worker.onmessage({data:{through:40}});
  jobs[0].worker.onmessage({data:{error:'audio'}});
  assert.equal(jobs.length,1);
  assert.equal(stops(),1);
  assert.deepEqual(states,[true,false]);
  const next=upload();
  assert.equal(jobs.length,2);
  next.abort.abort();
  assert.equal(jobs[1].worker.onmessage,null);
  assert.equal(stops(),2);
  const third=upload();
  third.button.onclick();
  assert.equal(stops(),3);
  assert.equal(applied.length,0);
  third.button.onclick();
  upload();
  assert.equal(jobs.length,3);
});

test('one completed job yields only the proposed titles, once',()=>{
  const {upload,jobs,applied,stops}=setup(true);
  const {abort}=upload();
  const topics=[{start:0,label:'Curve'},{start:20,label:'Frenata'}];
  jobs[0].worker.onmessage({data:{done:true,topics}});
  abort.abort();
  assert.deepEqual(applied,[topics]);
  assert.equal(stops(),1);
});

test('student installation does not load the speech model, worker or vocabulary',()=>{
  assert.doesNotMatch(read('service-worker.js'),/video-speech-|vendor\/quiz-video\/speech-/);
  const job=read('video-speech-worker.mjs');
  assert.doesNotMatch(job,/https?:\/\/|postMessage\(\{cues/);
  const dir='../vendor/quiz-video/speech-1/bn/';
  assert.equal(statSync(new URL(dir+'model_int8.onnx',import.meta.url)).size,56224554);
  assert.ok(statSync(new URL(dir+'ort-wasm-simd-threaded.wasm',import.meta.url)).size>10000000);
});
