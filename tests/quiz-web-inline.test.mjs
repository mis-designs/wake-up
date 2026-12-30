import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { sceneFor } from '../master-drive.mjs';

const code = readFileSync(new URL("../quiz-workspace.js", import.meta.url), "utf8");

test("the chooser pairs each mode with Anek Bangla and leaves System untranslated",()=>{
  const page=readFileSync(new URL("../quiz.html",import.meta.url),"utf8");
  assert.match(page, /Light <span lang="bn">দিন<\/span>/);
  assert.match(page, /Dark <span lang="bn">রাত<\/span>/);
  assert.match(page, /data-theme-choice="system">System<\/button>/);
  assert.match(page, /Risposta immediata<\/strong>\s*<span lang="bn">সাথে সাথে উত্তর/);
  assert.match(page, /Correzione a fine quiz<\/strong>\s*<span lang="bn">কুইজ শেষে উত্তর দেখুন/);
  assert.doesNotMatch(page+code,/Vedi subito corretto o sbagliato|Rispondi a tutto e controlla/);
  const css=readFileSync(new URL("../quiz-live.css",import.meta.url),"utf8");
  assert.match(css, /#correction-mode-modal \[lang="bn"\]\s*\{[^}]*"Anek Bangla"/);
  assert.match(css, /\.answer-mark\s*\{[^}]*border-radius: 50%/);
});

test("feedback artwork is versioned, played once and keeps the original GIF timing",async()=>{
  const {default:sharp}=await import('sharp');
  const worker=readFileSync(new URL("../service-worker.js",import.meta.url),"utf8");
  for(const [name,ms] of [['corretto',3040],['sbagliato',2160]]){
    const bytes=readFileSync(new URL('../icons/'+name+'.webp',import.meta.url));
    const revision=createHash('sha256').update(bytes).digest('hex').slice(0,12);
    const asset='/icons/'+name+'.webp?v='+revision;
    assert.ok(code.includes(asset) && worker.includes(asset));
    const meta=await sharp(bytes,{animated:true}).metadata();
    assert.equal(meta.width,meta.pageHeight);
    assert.equal(meta.loop,1);
    assert.equal(meta.delay.reduce((a,b)=>a+b,0),ms);
  }
});

test("study and quiz load matching cached entry points and never precache optional artwork",()=>{
  const read=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
  const worker=read("service-worker.js");
  for (const [page,files] of [
    ["quiz.html",["quiz-workspace.js","quiz.js"]],
    ["study-quiz.html",["study-topic-reader.js","study-quiz.js"]],
    ["quizbank.html",["study-quiz.js"]]
  ]) {
    const scripts=[...read(page).matchAll(/<script\b[^>]*\bsrc="\/?([^"]+)"/g)].map(m=>m[1].replaceAll("&amp;","&"));
    for (const file of files) {
      const urls=scripts.filter(url=>url.startsWith(file+"?v="));
      assert.equal(urls.length,1,file);
      assert.ok(worker.includes('"/'+urls[0]+'"'),file);
    }
  }
  assert.doesNotMatch(worker,/quiz-moments\.js|master-drive\.mjs/);
  const live=read("quiz.html").match(/href="(quiz-live\.css\?[^"]+)"/);
  assert.ok(live && worker.includes('"/'+live[1]+'"'));
});

test("the mobile runner shares the motion guard and the reset is a labelled icon at every width",()=>{
  const html=readFileSync(new URL("../quiz.html",import.meta.url),"utf8");
  const css=readFileSync(new URL("../quiz-live.css",import.meta.url),"utf8");
  const reset=html.match(/<button id="text-size-reset"([^>]*)>([\s\S]*?)<\/button>/);
  assert.match(reset[1],/aria-label="Ripristina testo al 100%"/);
  assert.match(reset[2],/^\s*<svg[^>]*aria-hidden="true"[^>]*>.*<\/svg>\s*$/);
  assert.doesNotMatch(css,/#text-size-reset svg\s*\{[^}]*display:\s*none/);
  assert.match(css,/@media \(prefers-reduced-motion: no-preference\)\s*\{\s*body\.quiz-workspace #quiz-replay-btn:not\(\[hidden\]\)\s*\{\s*display: grid/);
});

function workspace(sceneRuntime, preferences=[]){
  const nodes=new Map(), stored=new Map(preferences), calls=[], pending=[], events={};
  function el(id) {
    if (nodes.has(id)) return nodes.get(id);
    const classes = new Set(), attrs={};
    const node={id,dataset:{},children:[],style:{setProperty:(name,value)=>attrs[name]=value},
      classList:{contains:s=>classes.has(s),add:s=>classes.add(s),remove:s=>classes.delete(s),
        toggle:(s,v)=>v?classes.add(s):classes.delete(s)},
      setAttribute:(name,value)=>attrs[name]=value,getAttribute:name=>attrs[name],removeAttribute(name){delete attrs[name];delete this[name];},focus(){},
      querySelector:sel=>el(id+sel),querySelectorAll:()=>[],addEventListener(){}};
    nodes.set(id,node);
    return node;
  }
  const doc={body:el("body"),getElementById:el,querySelector:el};
  const context=vm.createContext({
    document:doc,window:{addEventListener:(type,fn)=>events[type]=fn}, MutationObserver:class{observe(){}},
    matchMedia:()=>({matches:false,addEventListener(){}}),
    localStorage:{getItem:key=>stored.get(key),setItem:(k,v)=>stored.set(k,v)},
    AbortController, setTimeout, clearTimeout, getQuestionCorrectAnswer:q=>q.solution??null,
    QUIZBANK_MODE:false, QUIZ_API:"/api/quiz", getQuizPhone:()=>"test",getQuizDeviceId:()=>"fixture",
    fetchQuizJson:(url,opts)=>{
      calls.push({url,body:JSON.parse(opts.body)});
      return new Promise((resolve,reject)=>pending.push({resolve,reject,signal:opts.signal}));
    }
  });
  if(sceneRuntime)Object.assign(context,sceneRuntime);
  vm.runInContext(sceneRuntime ? code.replace(/import\("\.\/quiz-moments\.js[^"]*"\)/,"loadArt()") : code,context);
  const api=context.window.QuizWorkspace;
  let started=0;
  const choose=(canCheck=true,count=30)=>api.choose({canCheck,count,start(){started++;api.show({id:"first"},0,count,false);}});
  choose();
  return {el,api,calls,pending,choose,stored,events,window:context.window,started:()=>started};
}

function scenes({reduce=false,loader,preview={active:()=>true,signal:new AbortController().signal,sceneFor}}={}) {
  const timers=new Map(),plays=[];
  let requests=0;
  const art={playScene(kind,signal){ plays.push({kind,signal}); return true; }};
  const quiz=workspace({
    matchMedia:query=>({matches:reduce && query.includes("reduced-motion"),addEventListener(){}}),
    setTimeout(fn,ms){timers.set(ms,fn);return ms;},
    clearTimeout(ms){timers.delete(ms);},
    loadArt(){requests++;return loader ? loader(art) : Promise.resolve(art);}
  });
  quiz.el("mode-final-btn").onclick();
  return {...quiz,plays,requests:()=>requests,
    show:(question,correct=false)=>quiz.api.show({question,correct},1,30,false,preview),
    fire:(ms=170)=>{const fn=timers.get(ms);timers.delete(ms);return fn?.();}
  };
}

test("ordinary Admin hints, missing approval and revoked access do not activate scenes",async()=>{
  const admin=scenes({preview:null});
  admin.api.show({question:"Animali selvatici"},0,30,true);
  await admin.fire();
  assert.equal(admin.requests(),0);
  for (const preview of [Promise.resolve(undefined),{active:()=>false}]) {
    const q=scenes({preview});
    q.show("Animali selvatici");await q.fire();
    assert.equal(q.requests(),0);
  }
  const grant=new AbortController();
  const q=scenes({preview:{active:()=>!grant.signal.aborted,signal:grant.signal,sceneFor}});
  q.show("Forte vento");await q.fire();
  grant.abort();
  assert.ok(q.plays[0].signal.aborted);
  q.show("Animali selvatici");await q.fire();
  assert.equal(q.plays.length,1);
});

test("art loads once on demand and a repeated cue waits for a new quiz",async()=>{
  const q=scenes();
  for(const sentence of ["Segnale raffigurato", "trasporto di animali domestici", "catene da neve", "strada non innevata"]){
    q.show(sentence);await q.fire();
  }
  q.show("Animali selvatici");
  q.show("Altra domanda");
  await q.fire();
  assert.equal(q.requests(),0);
  for(const sentence of ["Animali selvatici","animali domestici","forte vento laterale","strade coperte di neve"]){
    q.show(sentence);await q.fire();
    q.show(sentence,true);await q.fire();
  }
  assert.deepEqual(q.plays.map(x=>x.kind),["deer","pasture","wind","snow"]);
  assert.ok(q.plays.every(x=>x.signal.aborted));
  q.choose();q.el("mode-final-btn").onclick();
  q.show("animali selvatici",true);await q.fire();
  q.api.answered(0);
  assert.equal(q.plays.length,5);
  assert.ok(q.plays[4].signal.aborted);
  assert.equal(q.requests(),1);
});

test("weather and vehicles follow only the words in the question, one effect per sentence",async()=>{
  assert.equal(sceneFor("In caso di fitta nevicata"),"snow");
  assert.equal(sceneFor("Sulle strade coperte di neve occorre montare le catene"),"snow");
  assert.equal(sceneFor("I binari tranviari"),"tram");
  assert.equal(sceneFor("Colpi di vento"),"wind");
  const q=scenes();
  for(const s of ["Il tramonto","il trasporto di animali domestici","macchina sgombraneve","catene da neve","piogge acide","il segnale raffigurato"]){
    q.show(s);await q.fire();
  }
  assert.equal(q.requests(),0);
  for(const s of ["Il sorpasso del tram","Si può sorpassare","In caso di forti piogge","Strade coperte di neve"]){
    q.show(s);await q.fire();
  }
  assert.deepEqual(q.plays.map(x=>x.kind),["tram","overtake","rain","snow"]);
  assert.equal(q.requests(),1);
});

test("motion preferences, abandoned questions and missing artwork never block answers",async()=>{
  const quiet=scenes({reduce:true});
  quiet.show("Forte vento");await quiet.fire();
  assert.equal(quiet.requests(),0);
  for(const change of [q=>q.show("La strada"),q=>q.api.dismiss(),q=>q.fire(1350)]){
    let release;
    const q=scenes({loader:art=>new Promise(resolve=>{release=()=>resolve(art);})});
    q.show("Forte vento");
    const waiting=q.fire();
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(q.api.canAnswer());
    change(q);release();await waiting;
    assert.equal(q.plays.length,0);
  }
  const offline=scenes({loader:()=>Promise.reject(Error("offline"))});
  for(const text of ["Forte vento","animali selvatici"]){
    offline.show(text);await offline.fire();
    assert.ok(offline.api.canAnswer());
  }
  assert.equal(offline.requests(),1);
  assert.equal(offline.plays.length,0);
});

test("a manual replay always belongs to the current eligible question, without another draw",async()=>{
  const q=scenes(),button=q.el("quiz-replay-btn"), grant=new AbortController();
  q.show("Animali selvatici"); await q.fire();
  assert.equal(button.hidden,false);
  for(let n=1;n<4;n++){
    button.onclick(); await q.fire(0);
    assert.ok(q.plays[n-1].signal.aborted);
    assert.equal(q.plays[n].kind,"deer");
  }
  q.show("Segnale di precedenza");await q.fire();
  assert.equal(button.hidden,true);
  button.onclick();await q.fire(0);
  assert.equal(q.plays.length,4);
  q.api.show({question:"Animali selvatici"},0,30,false,{signal:grant.signal,active:()=>!grant.signal.aborted,sceneFor});
  await q.fire();
  assert.equal(button.hidden,false);
  assert.equal(q.plays.length,4);
  button.onclick();await q.fire(0);
  grant.abort();assert.ok(q.plays.at(-1).signal.aborted);
  assert.equal(button.hidden,true);
  assert.equal(q.requests(),1);
  assert.equal(q.started(),1);
  assert.equal(q.calls.length,0);
});
test("preferences stop an active pass and suppress loading while off",async()=>{
  const q=scenes(),button=q.el("quiz-replay-btn");
  let on=false;
  q.window.MagicQuizPreferences={enabled:()=>on};
  q.show("Animali domestici");await q.fire();await Promise.resolve();
  assert.equal(q.requests(),0);assert.equal(button.hidden,true);
  on=true;q.events['magic-quiz-preferences']();
  button.onclick();await q.fire(0);assert.equal(q.plays.length,1);
  on=false;q.events['magic-quiz-preferences']();
  assert.equal(button.hidden,true);assert.ok(q.plays[0].signal.aborted);
  q.show("Animali selvatici");await q.fire();button.onclick();await q.fire(0);
  assert.equal(q.plays.length,1);
});
test("the clock and quiz stay idle until exactly one mode is chosen",()=>{
  const {el,started,api,choose}=workspace();
  assert.equal(started(),0);
  assert.equal(el("quiz-start-count").textContent,"30 domande");
  assert.equal(el("quiz-immediate-hint").hidden,true);
  assert.equal(api.canAnswer(),false);
  assert.equal(el(".quiz-container").inert,true);
  el("mode-final-btn").onclick();
  el("mode-immediate-btn").onclick();
  assert.equal(started(),1);
  assert.equal(el(".quiz-container").inert,false);
  choose(false,1);
  assert.equal(el("quiz-start-count").textContent,"1 domanda");
  assert.match(el("quiz-immediate-hint").textContent,/solo alla fine/);
  assert.equal(el("quiz-immediate-hint").hidden,false);
  assert.equal(el("mode-immediate-btn").disabled,true);
  el("mode-immediate-btn").onclick();
  assert.equal(started(),1);
});

test("revoking access closes the chooser without starting a quiz and cancels outstanding checks",()=>{
  const {el,api,pending,started,choose}=workspace();
  api.dismiss();
  el("mode-final-btn").onclick();
  assert.equal(started(),0);
  assert.equal(el("correction-mode-modal").getAttribute("aria-hidden"),"true");
  choose();
  el("mode-immediate-btn").onclick();
  api.answered(0);
  api.dismiss();
  assert.equal(pending[0].signal.aborted,true);
  assert.equal(api.canAnswer(),false);
});

test("Edge Glow follows the actual verdict and scales across quiz lengths",()=>{
  const {el,api}=workspace();
  const edge=el("quiz-edge-glow");
  for (const [totalQuestions,correct,tone] of [
    [30,30,"perfect"],[30,28,"green"],[30,27,"green"],[30,26,"mint"],[30,25,"amber"],
    [30,21,"amber"],[30,20,"red"],[30,0,"red"],[80,72,"green"],[80,71,"mint"],[1,0,"red"]
  ]) {
    api.edgeGlow.stop();
    const passingScore=Math.ceil(totalQuestions*.9);
    api.edgeGlow.result({correct,totalQuestions,passingScore,passed:correct>=passingScore});
    assert.equal(edge.hidden,false);
    assert.equal(edge.dataset.tone,tone);
    assert.equal(edge.dataset.kind,"result");
  }
});

test("Edge Glow plays once after marking, stops on navigation and respects an independent switch",async()=>{
  const {el,api,pending,events,window}=workspace();
  const edge=el("quiz-edge-glow");
  el("mode-immediate-btn").onclick();
  api.answered(0);
  assert.equal(edge.hidden,true);
  pending[0].resolve({correct:false});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(edge.dataset.tone,"amber");
  assert.equal(edge.hidden,false);
  api.show({id:"next",solution:1},1,30,false);
  assert.equal(edge.hidden,true);
  api.answered(1);
  assert.equal(edge.dataset.tone,"green");
  assert.equal(edge.hidden,false);
  window.MagicQuizPreferences={enabled:key=>key!=="edgeGlow"};
  events["magic-quiz-preferences"]();
  assert.equal(edge.hidden,true);
  api.show({id:"another",solution:1},2,30,false);
  api.answered(1);
  assert.equal(edge.hidden,true);
  assert.match(el("answer-mark-image").src,/corretto/);
  api.edgeGlow.result({correct:30,totalQuestions:30,passingScore:27,passed:true});
  assert.equal(edge.hidden,true);
});

test("the success cue waits for audio to wake, never interrupts reading or plays on a later question",async()=>{
  const {el,api,window}=workspace({performance,setTimeout:()=>0});
  let wake,played=0,reading=false;
  const param={setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}};
  window.AudioContext=class {
    state="suspended";
    currentTime=0;
    resume(){return new Promise(resolve=>{wake=()=>{this.state="running";resolve();};});}
    createGain(){return {gain:param,connect(){},disconnect(){}};}
    createOscillator(){return {frequency:param,connect:v=>v,disconnect(){},start(){played++;},stop(){}};}
    close(){this.state="closed";return Promise.resolve();}
  };
  window.MagicAudioFocus={tryBackground:()=>reading?null:()=>{}};
  el("mode-immediate-btn").onclick();
  const answer=i=>{api.show({id:i,solution:1},i,30,false);api.answered(1);};
  answer(1);
  assert.equal(played,0);
  wake();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(played,1);
  reading=true;
  answer(2);
  assert.equal(played,1);
  reading=false;
  api.edgeGlow.dispose();
  answer(3);
  api.show({id:4},4,30,false);
  wake();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(played,1);
});

test("final marking permits changes without contacting the server per answer",()=>{
  const {el,api,calls}=workspace();
  el("mode-final-btn").onclick();
  api.answered(0);
  assert.equal(api.canAnswer(),true);
  api.answered(1);
  assert.equal(calls.length,0);
  assert.ok(el("answer-feedback").classList.contains("hidden"));
  assert.equal(el("quiz-edge-glow").hidden,true);
  assert.ok(!el("answer-mark-image").src);
});

test("only the current, confirmed result animates and closing, navigation and preferences clear it", async()=>{
  const {api,el,events,window,pending}=workspace();
  const mark=el('answer-mark-image');
  el('mode-immediate-btn').onclick();
  api.answered(0);
  assert.ok(!mark.src);
  pending[0].resolve({correct:true});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(mark.src,/\/corretto\.webp/);
  mark.onload();
  assert.equal(mark.hidden,false);
  api.show({id:'next',solution:1},1,30,false);
  assert.ok(mark.hidden && !mark.src);
  api.answered(0);
  assert.match(mark.src,/\/sbagliato\.webp/);
  mark.onerror();
  assert.ok(mark.hidden && !mark.src);
  assert.equal(el('answer-feedback-text').textContent,'VERO');
  api.show({id:'third',solution:0},2,30,false);
  api.answered(0);
  assert.ok(mark.src);
  window.MagicQuizPreferences={enabled:()=>false};
  events['magic-quiz-preferences']();
  assert.ok(mark.hidden && !mark.src);
  api.show({id:'fourth',solution:1},3,30,false);
  api.answered(0);
  assert.ok(!mark.src);
  assert.ok(el('answer-feedback').classList.contains('is-wrong'));
  api.dismiss();
  assert.ok(mark.hidden && !mark.src);
});

test("late immediate marks stay attached to their own question, including false",async()=>{
  const {el,api,calls,pending}=workspace();
  el("mode-immediate-btn").onclick();
  api.answered(0);
  assert.equal(api.canAnswer(),false);
  assert.deepEqual(calls[0].body.answers,[{id:"first",answer:0}]);
  api.show({id:"second"},1,30,false);
  assert.equal(api.canAnswer(),true);
  pending[0].resolve({correct:false});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(el("answer-feedback").classList.contains("hidden"));
  api.show({id:"first"},0,30,false);
  assert.ok(!el('answer-mark-image').src);
  assert.equal(el("answer-feedback-text").textContent,"VERO");
  assert.ok(el("falso").classList.contains("is-wrong-answer"));
  assert.equal(el("vero").disabled,true);
  assert.equal(calls.length,1);
});

test("failed marking is retryable and a restart cancels in-flight checks",async()=>{
  const {el,api,pending,choose}=workspace();
  el("mode-immediate-btn").onclick();
  api.answered(1);
  pending[0].reject(Error("offline"));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(el("retry-answer").hidden,false);
  assert.ok(!el('answer-mark-image').src);
  el("retry-answer").onclick();
  assert.equal(pending.length,2);
  choose();
  assert.equal(pending[1].signal.aborted,true);
  el("mode-final-btn").onclick();
  pending[1].resolve({correct:false});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(el("answer-feedback").classList.contains("hidden"));
  assert.equal(el("vero").disabled,false);
});

test("A− and A+ scale reading only and survive navigation within one quiz",()=>{
  const {el,api,stored}=workspace();
  el("mode-final-btn").onclick();
  el("text-size-increase").onclick();
  assert.equal(el("body").getAttribute("--quiz-text-scale"),1.1);
  assert.equal(el("text-size-reset").disabled,false);
  for(let n=0;n<10;n++) el("text-size-increase").onclick();
  assert.equal(el("body").getAttribute("--quiz-text-scale"),1.6);
  assert.equal(el("text-size-increase").disabled,true);
  el("bookmark-btn").onclick();
  api.show({id:"second"},1,80,false);
  assert.equal(el("bookmark-btn").getAttribute("aria-pressed"),"false");
  assert.equal(el("body").getAttribute("--quiz-text-scale"),1.6);
  api.show({id:"first"},0,80,false);
  assert.equal(el("bookmark-btn").getAttribute("aria-pressed"),"true");
  for(let n=0;n<10;n++) el("text-size-decrease").onclick();
  assert.equal(el("body").getAttribute("--quiz-text-scale"),.85);
  assert.equal(el("text-size-decrease").disabled,true);
  assert.equal(stored.has("magicbook.quizTextScale"),false);
  el("text-size-increase").onclick();
  el("text-size-increase").onclick();
  assert.equal(el("body").getAttribute("--quiz-text-scale"),1);
});

test("each new paper starts at 100% and reset works without restarting or changing answers",()=>{
  const {el,api,choose,stored,started}=workspace(null,[["magicbook.quizTextScale","1.6"],["magicph-reader-size","xlarge"]]);
  const scale=()=>el("body").getAttribute("--quiz-text-scale");
  assert.equal(scale(),1);
  assert.equal(el("text-size-reset").disabled,true);
  el("mode-final-btn").onclick();
  el("bookmark-btn").onclick();
  for(let n=0;n<6;n++) el("text-size-increase").onclick();
  assert.equal(scale(),1.6);
  el("text-size-reset").onclick();
  assert.equal(scale(),1);
  assert.equal(el("text-size-increase").disabled,false);
  assert.equal(el("text-size-decrease").disabled,false);
  assert.equal(el("bookmark-btn").getAttribute("aria-pressed"),"true");
  assert.equal(started(),1);
  assert.equal(api.canAnswer(),true);
  el("text-size-decrease").onclick();
  assert.equal(scale(),.9);
  el("text-size-reset").onclick();
  assert.equal(scale(),1);
  assert.equal(el("text-size-reset").disabled,true);
  assert.equal(started(),1);
  el("text-size-decrease").onclick();
  choose();
  assert.equal(scale(),1);
  assert.equal(stored.get("magicph-reader-size"),"xlarge");
});
