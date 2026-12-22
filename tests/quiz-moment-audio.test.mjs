import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
const focus=read("audio-focus.js");
const artwork=read("quiz-moments.js").replaceAll("export function ","function ");

function setup() {
  const page={}, document=new EventTarget();
  document.querySelectorAll=()=>[];
  const timers=new Map(),plays=[];
  const setTimeout=(fn,ms)=>{timers.set(ms,fn);return ms;};
  const clearTimeout=ms=>timers.delete(ms);
  const api=Function("window","document","setTimeout","clearTimeout",
    focus+"\n"+artwork+"\nreturn {playCue,soundBuffer,durations};")(page,document,setTimeout,clearTimeout);
  const context=Object.assign(new EventTarget(),{
    currentTime:10,state:"running",destination:{},
    createBuffer(channels,length,rate){
      const samples=Array.from({length:channels},()=>new Float32Array(length));
      return {getChannelData:i=>samples[i],duration:length/rate};
    },
    createBufferSource(){
      const entry={connect(){},disconnect(){this.detached=true;},start(){plays.push(this);},stop(end){this.stopAt=end;}};
      return entry;
    },
    createGain(){return {connect(){},disconnect(){},gain:{setValueCurveAtTime(samples,start,length){
      plays.at(-1).release={samples,start,length};
    }}};}
  });
  const start=(output=()=>context)=>{
    const controller=new AbortController();
    api.playCue("rain",2600,controller.signal,output);
    return controller;
  };
  return {...api,focus:page.MagicAudioFocus,context,plays,start,timers,document};
}

test("all seven backgrounds are bounded stereo with silent edges and gradual attack and release",()=>{
  const {soundBuffer,durations,context}=setup();
  assert.equal(Object.keys(durations).length,7);
  for(const [kind,duration] of Object.entries(durations)){
    const buffer=soundBuffer(context,kind,duration);
    assert.equal(buffer,soundBuffer(context,kind,duration));
    assert.ok(Math.abs(buffer.duration-duration/1000)<.0001);
    for(const channel of [0,1]){
      const data=buffer.getChannelData(channel);
      const peak=samples=>samples.reduce((a,b)=>Math.max(a,Math.abs(b)),0);
      assert.ok(data[0]===0 && data.at(-1)===0);
      assert.ok(peak(data)>.01 && peak(data)<=.141,kind);
      assert.ok(peak(data.slice(0,720))<.01 && peak(data.slice(-720))<.01,kind);
    }
  }
});

test("voice, media or navigation start one soft release and never cut the source at the current sample",()=>{
  for(const trigger of ["voice","media","pointer"]){
    const {plays,start,focus,context,document}=setup();
    const pass=start();
    context.currentTime=10.72;
    if(trigger==="voice") focus.beginTransient({key:"it"});
    if(trigger==="media") document.dispatchEvent(new Event("play"));
    if(trigger==="pointer") pass.abort();
    const sound=plays[0],release=sound.release;
    assert.equal(release.start,10.72);
    assert.equal(release.length,.24);
    assert.equal(release.samples[0],1);
    assert.equal(release.samples.at(-1),0);
    assert.ok(release.samples.every((x,i,a)=>i===0||x<a[i-1]));
    assert.ok(sound.stopAt>=release.start+release.length);
    assert.ok(!sound.detached);
    pass.abort();
    assert.equal(sound.release,release);
    sound.onended();
    assert.ok(sound.detached);
    assert.equal(plays.length,1);
  }
});

test("replay during the short release has its own sound and still yields to speech",()=>{
  const {start,focus,plays}=setup();
  start().abort();
  start();
  assert.equal(plays.length,2);
  plays[0].onended();
  focus.beginTransient({key:"it"});
  assert.equal(plays[1].release.length,.24);
  start();
  assert.equal(plays.length,2);
});

test("speech has priority, delayed audio stays silent and an unavailable output cannot block study",()=>{
  const {plays,start,focus,context,timers}=setup();
  const token=focus.beginTransient({key:"bn"});
  start();
  assert.ok(focus.isCurrent(token));
  focus.cancelAll();
  start(()=>{throw Error("locked");});
  context.state="suspended";
  start();
  timers.get(220)();
  context.state="running";
  context.dispatchEvent(new Event("statechange"));
  assert.equal(plays.length,0);
  start();
  assert.equal(plays.length,1);
  plays[0].onended();
  start();
  assert.equal(plays.length,2);
});
