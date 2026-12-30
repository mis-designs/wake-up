import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import english from "../lib/quiz-english.cjs";

const read = file => readFileSync(new URL("../"+file,import.meta.url),"utf8");
const rows = [...JSON.parse(read("api/_quiz-bank.json")).quiz, ...JSON.parse(read("api/_video-gallery-allbooks.json"))];

test("all local questions have a demo sentence, with original grading and audio fields intact", () => {
  const demo = english.englishRows(rows,"admin","en");
  assert.equal(demo.length,rows.length);
  demo.forEach(({question_en, ...source}, i) => {
    assert.deepEqual(source,rows[i]);
    assert.equal(typeof question_en, "string",source.question);
    assert.ok(question_en.trim() && !question_en.includes("<unk>"));
  });
  const sentence = text => english.englishRows([{question:text}],"admin","en")[0].question_en;
  assert.equal(sentence("Le autocaravan (camper) sono veicoli destinati ai lavori agricoli"),
    "Motorhomes (camper vans) are vehicles intended for agricultural work.");
  assert.equal(sentence("La carreggiata non comprende le piste ciclabili"),"The carriageway does not include cycle paths.");
  assert.equal(sentence("La sosta ma non la fermata è vietata sugli attraversamenti pedonali"),
    "Parking, but not stopping, is prohibited on pedestrian crossings.");
  assert.equal(sentence("La carreggiata comprende le piste ciclabili (testo aggiornato)"),null);
});

test("no translation without opt-in and role, including after warming the preview", () => {
  for (const [role,choice] of [["user","en"],[undefined,"en"],["admin",undefined],["admin",["en"]]]) {
    assert.equal(english.englishRows(rows,role,choice),rows);
  }
  assert.ok(rows.every(row=>!Object.hasOwn(row,"question_en")));
  const routes = JSON.parse(read("vercel.json")).rewrites;
  for (const suffix of ["",".json"]) assert.ok(routes.some(r=>r.source==="/api/_admin-quiz-en"+suffix && r.destination.includes("private_catalog")));
});

test("a confirmed provider outage allows only a matching local voice, stopped on navigation", () => {
  const spoken=[], finished=[];
  const env = {document:{hidden:false}, setTimeout,clearTimeout, addEventListener(){},
    SpeechSynthesisUtterance:class{constructor(text){this.text=text;}},
    speechSynthesis:{getVoices:()=>[{lang:"it-IT",localService:false},{lang:"bn-BD",localService:true}],
      speak:u=>spoken.push(u),cancel:()=>{}}};
  env.window=env;
  runInNewContext(read("quiz-english.js"),env);
  const reader=env.MagicQuizEnglish;
  const button={classList:{add(){},remove(){}},removeAttribute(){}};
  const play=(error,lang="bn",text="রাস্তায় গাড়ি চলছে")=>reader.speakOffline(error,lang,text,button,ok=>finished.push(ok));
  const down={speechUnavailable:true};
  assert.equal(play(new Error("unauthorized")),false);
  assert.equal(play(down,"it","La strada"),false);
  assert.equal(play(down,"bn","La strada"),false);
  assert.equal(play(down),true);
  spoken[0].onstart();const stale=spoken[0].onend;
  reader.stop(button);stale();assert.deepEqual(finished,[]);
  assert.equal(play(down),true);
  spoken[1].onstart();spoken[1].onend();assert.deepEqual(finished,[true]);
  env.document.hidden=true;assert.equal(play(down),false);
});
test("tab preference is scoped to the login, and spoken English stops on account change", () => {
  const session = {phone:"123",deviceId:"fixture",lastLogin:1,role:"admin"};
  const events = {}, tab = new Map(), spoken = [];
  let stopped = 0, redirect;
  const document = {body:{},getElementById:()=>null};
  const env = {
    document, location:{replace:target=>{redirect=target;}},
    localStorage:{getItem:key=>key==="user_session"?JSON.stringify(session):null},
    sessionStorage:{getItem:key=>tab.get(key),removeItem:key=>tab.delete(key)},
    addEventListener:(type,fn)=>{events[type]=fn;}, setTimeout,clearTimeout,
    SpeechSynthesisUtterance:class {constructor(text){ this.text=text; }},
    speechSynthesis:{getVoices:()=>[{lang:"it-IT"},{lang:"en-GB",localService:true}],speak:u=>spoken.push(u),cancel:()=>{stopped++;}}
  };
  env.window=env;
  runInNewContext(read("quiz-english.js"),env);
  const demo=env.MagicQuizEnglish, query=new URLSearchParams();
  demo.ask(query);
  assert.equal(query.size,0);
  tab.set("magicbook.quizEnglish.demo.v1",JSON.stringify(["123","fixture",1]));
  demo.ask(query);
  assert.equal(query.get("quizLanguage"),"en");
  const row = {question_en:"The carriageway does not include cycle paths."};
  demo.bind([row]);
  demo.speak(row,{classList:{add(){},remove(){}},removeAttribute(){}},()=>assert.fail("cancelled playback must not resume"));
  assert.equal(spoken[0].text,row.question_en);
  assert.equal(spoken[0].lang,"en-GB");
  session.role="user";
  events.storage({key:"user_session"});
  assert.equal(stopped,1);
  assert.equal(document.body.hidden,true);
  assert.equal(redirect,"/home");
  assert.equal(demo.enabled(),false);
  demo.bind([row]);
  assert.ok(!Object.hasOwn(row,"question_en"));
  session.role="admin";
  session.lastLogin++;
  assert.equal(demo.enabled(),false);
});
