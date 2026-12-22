import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { sceneFor } from "../master-drive.mjs";

const code = readFileSync(new URL("../study-topic-reader.js", import.meta.url), "utf8");
const source = code.slice(code.indexOf("let artwork;"), code.indexOf("function mount("));

function setup(preview={active:()=>true,signal:new AbortController().signal,sceneFor}) {
  let loads = 0, now = 0, id = 0;
  const timers = new Map(), plays = [];
  const lifetime = new AbortController();
  const context = {
    window: new EventTarget(), document: {hidden:false}, scrollY:100,
    motion: new EventTarget(), lifetime, AbortController,
    dock: {getBoundingClientRect: () => ({bottom:160})},
    performance: {now:()=>now},
    setTimeout(fn, ms) { timers.set(++id,{at:now+ms,fn}); return id; },
    clearTimeout(handle) { timers.delete(handle); },
    loadArt() {
      loads++;
      return Promise.resolve({
        playRowMoment(kind,card,dock,signal,cancel,complete) {
          plays.push({kind,signal,card,complete,at:now});
          return true;
        }
      });
    }
  };
  const cues = runInNewContext(source.replace(/import\("\.\/quiz-moments\.js[^"]*"\)/,"loadArt()") +
    "\nrowMoments(dock,motion,lifetime.signal)",context);
  return {
    ...context, plays, loads:()=>loads,
    open:(search,top=310)=>cues.show({isConnected:true,dataset:{search},getBoundingClientRect:()=>({top})},preview),
    stop:cues.stop, pending:()=>timers.size,
    scroll:y=>{ context.scrollY=y; context.window.dispatchEvent(new Event("scroll")); },
    async tick(ms=1000) {
      const end=now+ms;
      while(timers.size) {
        const [handle,task]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];
        if(task.at>end)break;
        timers.delete(handle);
        now=task.at;
        await task.fn();
      }
      now=end;
    }
  };
}

test("switching off during a crossing or the repeat delay cancels both animation and wake-up",async()=>{
  for (const inDelay of [false,true]) {
    let enabled=false,wakes=0;
    const q=setup({active:()=>true,signal:new AbortController().signal,sceneFor,output:()=>wakes++});
    q.window.MagicQuizPreferences={enabled:()=>enabled};
    q.open("animali selvatici");await q.tick();
    assert.equal(q.loads(),0);
    enabled=true;q.open("animali selvatici");await q.tick();
    if (inDelay) q.plays[0].complete();
    enabled=false;q.window.dispatchEvent(new Event('magic-quiz-preferences'));
    assert.ok(q.plays[0].signal.aborted);
    await q.tick(32000);
    assert.equal(q.plays.length,1);assert.equal(q.pending(),0);assert.equal(wakes,0);
  }
});
test("study drawings require a live effects grant",async()=>{
  for (const role of [null,Promise.resolve(undefined),{active:()=>false}]) {
    const q=setup(role);
    q.open("animali selvatici");await q.tick();
    assert.equal(q.loads(),0);
  }
  const grant=new AbortController();
  const q=setup({active:()=>!grant.signal.aborted,signal:grant.signal,sceneFor});
  q.open("animali selvatici");await q.tick();
  grant.abort();
  assert.ok(q.plays[0].signal.aborted);
  q.open("animali domestici");await q.tick(16000);
  assert.equal(q.plays.length,1);
});

test("study rows load no art for unrelated, obstructed, skipped or motion-reduced questions",async()=>{
  const q=setup();
  q.open("la strada");await q.tick();
  q.open("trasporto di animali domestici");await q.tick();
  q.open("animali selvatici",180);await q.tick();
  q.open("animali selvatici");q.scroll(130);await q.tick();
  q.motion.matches=true;
  q.open("animali domestici");await q.tick();
  assert.equal(q.loads(),0);
});

test("one module for repeated row openings, stopped on scroll or reader exit",async()=>{
  const q=setup();
  q.open("animali selvatici");q.scroll(100);await q.tick();
  assert.equal(q.plays[0].signal.aborted,false);
  q.scroll(115);
  assert.equal(q.plays[0].signal.aborted,true);
  q.open("animali selvatici");await q.tick();
  q.open("animali domestici");await q.tick(14000);
  q.lifetime.abort();
  assert.equal(q.plays[1].signal.aborted,true);
  assert.deepEqual(q.plays.map(item=>item.kind),["deer","pasture"]);
  assert.equal(q.loads(),1);
});

test("a single timer repeats after each complete pass, never during playback",async()=>{
  for(const sentence of ["animali selvatici","il tram","il sorpasso","pioggia","strade innevate","forte vento"]){
    const q=setup();
    q.open(sentence);
    await q.tick(999);
    assert.equal(q.loads(),0);
    await q.tick(1);
    for(let i=0;i<2;i++){
      assert.equal(q.pending(),0);
      await q.tick(2600);
      q.plays[i].complete();
      assert.ok(q.plays[i].signal.aborted);
      assert.equal(q.pending(),1);
      await q.tick(14999);
      assert.equal(q.plays.length,i+1);
      await q.tick(1);
    }
    assert.deepEqual(q.plays.map(p=>p.at),[1000,18600,36200]);
    assert.equal(q.loads(),1);
    q.stop();
    assert.equal(q.pending(),0);
  }
});

test("replay prepares output silently ahead of its deadline and cancels on interaction",async()=>{
  let wakes=0;
  const q=setup({active:()=>true,signal:new AbortController().signal,sceneFor,output:()=>wakes++});
  q.open("pioggia");await q.tick();
  q.plays[0].complete();
  await q.tick(14299);
  assert.equal(wakes,0);
  await q.tick(1);
  assert.equal(wakes,1);
  assert.equal(q.plays.length,1);
  q.stop();
  await q.tick(900);
  assert.equal(q.plays.length,1);
  assert.equal(q.pending(),0);
});

test("only the latest relevant question plays when the shared pause ends",async()=>{
  const q=setup();
  q.open("animali selvatici prima");await q.tick();
  q.plays[0].complete();
  await q.tick(6000);
  q.open("animali selvatici seconda");await q.tick(1000);
  q.open("animali selvatici terza");await q.tick(7999);
  assert.equal(q.plays.length,1);
  await q.tick(1);
  assert.equal(q.plays[1].card.dataset.search,"animali selvatici terza");
  q.plays[1].complete();
  q.open("segnale generico");
  await q.tick(31000);
  assert.equal(q.plays.length,2);
  assert.equal(q.pending(),0);
});

test("leaving, losing access or interacting during the pause prevents a replay",async()=>{
  for(const stop of [(q)=>q.scroll(102),q=>q.stop(),q=>q.lifetime.abort(),q=>q.motion.dispatchEvent(new Event("change")),
      q=>q.window.dispatchEvent(new Event("pagehide")),q=>q.window.dispatchEvent(new Event("pointerdown")),
      q=>{q.document.hidden=true;},(q,grant)=>grant.abort(),q=>{q.plays[0].card.isConnected=false;}]){
    const grant=new AbortController();
    const q=setup({active:()=>!grant.signal.aborted,signal:grant.signal,sceneFor});
    q.open("in caso di pioggia",185); await q.tick();
    q.plays[0].complete();
    stop(q,grant);
    await q.tick(30000);
    assert.equal(q.plays.length,1);
    assert.equal(q.pending(),0);
  }
});
