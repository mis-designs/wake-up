import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const focus = read('audio-focus.js');
const lesson = read('study-word-reader.js');
const word = (it='Trova')=>({it,speechToken:'proof-'+it});
const clip = {ok:true,json:async()=>({audio:'AA==',mimeType:'audio/mpeg'})};

function fixture(){
  const calls=[], speakers=[], denied=[], revoked=[], timers=new Map(), utterances=[];
  let now=0,id=0;
  const synth=Object.assign(new EventTarget(),{
    voices:[], getVoices(){return this.voices;}, cancel(){this.cancelled=true;}, speak(u){utterances.push(u);}
  });
  const window={speechSynthesis:synth,SpeechSynthesisUtterance:class{ constructor(text){this.text=text;} }};
  const document={hidden:false};
  const context=vm.createContext({
    window,document,AbortController,
    Date:{now:()=>now}, URL:{revokeObjectURL:url=>revoked.push(url)},
    Audio:class extends EventTarget{
      constructor(url){super();this.url=url;speakers.push(this);}
      pause(){this.paused=true;}
      play(){
        if(service.block) return Promise.reject({name:'NotAllowedError'});
        this.dispatchEvent(new Event('playing'));
        return Promise.resolve();
      }
    },
    setTimeout(fn,delay){timers.set(++id,{fn,delay});return id;},
    clearTimeout(key){timers.delete(key);}
  });
  vm.runInContext(focus,context);
  vm.runInContext(lesson,context);
  const service={
    request(token,signal){calls.push({token,signal});return this.load();},
    load:()=>clip, audioUrl:()=> 'blob:word'+speakers.length
  };
  const voice=context.createLessonPronunciation(service,status=>denied.push(status));
  function row(it){
    const changes=[], update=value=>changes.push(value);
    return {press:()=>voice.listen(word(it),update),changes};
  }
  function fire(ms){
    const next=[...timers.values()].find(x=>x.delay===ms);
    assert.ok(next);next.fn();
  }
  return {service,row,fire,voice,calls,denied,speakers,revoked,utterances,synth,document,
    focus:window.MagicAudioFocus, tick:ms=>{now+=ms;}};
}

test('word audio stays lazy, deduplicates taps, expires at ten minutes and clears on close',async()=>{
  const q=fixture();
  const a=q.row('Trova');
  assert.equal(q.calls.length,0);
  await Promise.all([a.press(),a.press()]);
  assert.equal(q.calls.length,1);
  assert.equal(q.speakers.length,1);
  q.speakers[0].dispatchEvent(new Event('ended'));
  assert.equal(a.changes.at(-1),'idle');
  assert.deepEqual(q.revoked,['blob:word0']);
  await q.row('Trova').press();
  assert.equal(q.calls.length,1);
  q.tick(600000);
  await q.row('Trova').press();
  assert.equal(q.calls.length,2);
  q.voice.stop(true);
  await a.press();
  assert.equal(q.calls.length,3);
  assert.equal(q.speakers.filter(x=>!x.paused).length,1);
  q.voice.stop(true);
  assert.equal(q.revoked.length,4);
});
test('cache is bounded to 24 and hidden views never start speech',async()=>{
  const q=fixture();
  for(let i=0;i<25;i++) await q.row('word'+i).press();
  await q.row('word0').press();
  assert.equal(q.calls.length,26);
  q.document.hidden=true;
  await q.row('Metri').press();assert.equal(q.calls.length,26);
});
test('a later row, a voice from another section or closing cancels work, even if a stale response arrives',async()=>{
  const q=fixture();
  const a=q.row('Fondo'),b=q.row('Metri');
  let done;
  q.service.load=()=>new Promise(resolve=>{done=resolve;});
  const first=a.press();
  q.service.load=()=>clip;
  await b.press();
  assert.ok(q.calls[0].signal.aborted);
  done(clip);await first;
  assert.equal(q.speakers.length,1);
  assert.equal(a.changes.at(-1),'idle');
  assert.equal(b.changes.at(-1),'playing');
  const other=q.focus.beginTransient({key:'other'});
  assert.ok(q.speakers[0].paused);
  q.speakers[0].dispatchEvent(new Event('error'));
  assert.ok(q.focus.isCurrent(other));
  assert.equal(q.utterances.length,0);
  q.service.load=()=>new Promise(resolve=>{done=resolve;});
  const pending=a.press();
  q.voice.stop(true);
  done(clip);await pending;
  assert.ok(q.calls.at(-1).signal.aborted);
  assert.equal(q.speakers.length,1);
});
test('a blocked first play can be retried from memory without a second request',async()=>{
  const q=fixture(),a=q.row('Fondo');
  q.service.block=true;await a.press();
  assert.equal(a.changes.at(-1),'ready');
  q.service.block=false;await a.press();
  assert.equal(a.changes.at(-1),'playing');assert.equal(q.calls.length,1);
  await a.press();assert.equal(a.changes.at(-1),'idle');
});
test('timeout aborts the request and a delayed Italian voice takes over only once',async()=>{
  const q=fixture(),a=q.row('Velocità');
  let done;
  q.service.load=()=>new Promise(resolve=>{done=resolve;});
  const pending=a.press();q.fire(6500);
  assert.ok(q.calls[0].signal.aborted);
  q.synth.voices=[{lang:'en-US',default:true},{lang:'it-CH'},{lang:'it_IT',localService:true}];
  q.synth.dispatchEvent(new Event('voiceschanged'));
  q.synth.dispatchEvent(new Event('voiceschanged'));
  done(clip);await pending;
  assert.equal(q.speakers.length,0);assert.equal(q.utterances.length,1);
  const u=q.utterances[0];
  assert.equal(u.voice,q.synth.voices[2]);assert.equal(u.lang,'it-IT');assert.equal(u.text,'Velocità');
  u.onstart();assert.equal(a.changes.at(-1),'playing');
  q.voice.stop();assert.ok(q.synth.cancelled);
  u.onerror();assert.equal(a.changes.at(-1),'idle');
});
test('missing Italian reports a retriable error. Expired access never falls back to local speech',async()=>{
  const q=fixture(),a=q.row('Trova');
  q.synth.voices=[{lang:'en-US',default:true}];
  q.service.load=()=>({ok:false,status:503});
  await a.press();q.fire(1400);
  assert.equal(a.changes.at(-1),'error');assert.equal(q.utterances.length,0);
  q.synth.voices.push({lang:'it-IT'});
  q.synth.dispatchEvent(new Event('voiceschanged'));assert.equal(q.utterances.length,0);
  q.service.load=()=>({ok:false,status:403});
  await a.press();assert.deepEqual(q.denied,[403]);assert.equal(q.utterances.length,0);
});
