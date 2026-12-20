import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const code = readFileSync(new URL("../study-topic-reader.js", import.meta.url), "utf8");
const source = code.slice(code.indexOf("let animalArtwork;"), code.indexOf("function mount("));

function setup(preview={active:()=>true,signal:new AbortController().signal}) {
  let loads = 0;
  const timers = new Map(), plays = [];
  const lifetime = new AbortController();
  const context = {
    window: new EventTarget(), document: {hidden:false}, scrollY:100,
    motion: new EventTarget(), lifetime, AbortController,
    dock: {getBoundingClientRect: () => ({bottom:160})},
    setTimeout(fn, ms) { timers.set(ms,fn); return ms; },
    clearTimeout(ms) { timers.delete(ms); },
    loadArt() {
      loads++;
      return Promise.resolve({
        playRowAnimal(kind,card,dock,signal) {
          plays.push({kind,signal});
          return true;
        }
      });
    }
  };
  const cues = runInNewContext(source.replace(/import\("\.\/quiz-moments\.js[^"]*"\)/,"loadArt()") +
    "\nrowAnimals(dock,motion,lifetime.signal)",context);
  return {
    ...context, plays, loads:()=>loads,
    open:(search,top=310)=>cues.show({dataset:{search},getBoundingClientRect:()=>({top})},preview),
    scroll:y=>{ context.scrollY=y; context.window.dispatchEvent(new Event("scroll")); },
    async tick(){ const fn=timers.get(135);timers.delete(135);await fn?.(); }
  };
}

test("study drawings require the live Master admin grant",async()=>{
  for (const role of [null,Promise.resolve(undefined),{active:()=>false}]) {
    const q=setup(role);
    q.open("animali selvatici");await q.tick();
    assert.equal(q.loads(),0);
  }
  const grant=new AbortController();
  const q=setup({active:()=>!grant.signal.aborted,signal:grant.signal});
  q.open("animali selvatici");await q.tick();
  grant.abort();
  assert.ok(q.plays[0].signal.aborted);
  q.open("animali domestici");await q.tick();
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
  q.open("animali domestici");await q.tick();
  q.lifetime.abort();
  assert.equal(q.plays[1].signal.aborted,true);
  assert.deepEqual(q.plays.map(item=>item.kind),["deer","cow"]);
  assert.equal(q.loads(),1);
});
