import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL("../quiz-workspace.js", import.meta.url), "utf8");

function workspace(){
  const nodes=new Map(), stored=new Map(), calls=[], pending=[], events={};
  function el(id) {
    if (nodes.has(id)) return nodes.get(id);
    const classes = new Set(), attrs={};
    const node={id,dataset:{},children:[],style:{setProperty:(name,value)=>attrs[name]=value},
      classList:{contains:s=>classes.has(s),add:s=>classes.add(s),remove:s=>classes.delete(s),
        toggle:(s,v)=>v?classes.add(s):classes.delete(s)},
      setAttribute:(name,value)=>attrs[name]=value,getAttribute:name=>attrs[name],focus(){},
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
  vm.runInContext(code,context);
  const api=context.window.QuizWorkspace;
  let started=0;
  const choose=(canCheck=true,count=30)=>api.choose({canCheck,count,start(){started++;api.show({id:"first"},0,count,false);}});
  choose();
  return {el,api,calls,pending,choose,stored,started:()=>started};
}

test("the clock and quiz stay idle until exactly one mode is chosen",()=>{
  const {el,started,api,choose}=workspace();
  assert.equal(started(),0);
  assert.equal(el("quiz-start-count").textContent,"30 domande");
  assert.equal(api.canAnswer(),false);
  assert.equal(el(".quiz-container").inert,true);
  el("mode-final-btn").onclick();
  el("mode-immediate-btn").onclick();
  assert.equal(started(),1);
  assert.equal(el(".quiz-container").inert,false);
  choose(false,1);
  assert.equal(el("quiz-start-count").textContent,"1 domanda");
  assert.match(el("quiz-immediate-hint").textContent,/solo alla fine/);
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

test("final marking permits changes without contacting the server per answer",()=>{
  const {el,api,calls}=workspace();
  el("mode-final-btn").onclick();
  api.answered(0);
  assert.equal(api.canAnswer(),true);
  api.answered(1);
  assert.equal(calls.length,0);
  assert.ok(el("answer-feedback").classList.contains("hidden"));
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

test("A− and A+ scale reading only, respect the limits and survive navigation",()=>{
  const {el,api,stored}=workspace();
  el("mode-final-btn").onclick();
  el("text-size-increase").onclick();
  assert.equal(stored.get("magicbook.quizTextScale"),"1.1");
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
  assert.equal(stored.get("magicbook.quizTextScale"),"0.85");
});
