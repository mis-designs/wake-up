import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { S3Client } from "@aws-sdk/client-s3";
import { neonConfig } from "@neondatabase/serverless";
import { quizAudioCatalog } from "../api/quiz-audio-catalog.mjs";

Object.assign(process.env, {
  SESSION_SECRET: "local-only", GAS_ACCESS_URL: "https://access.invalid/", GAS_SECRET: "fixture",
  ADMIN_PHONE_NUMBERS: "", BOOK_R2_ACCOUNT_ID: "book", BOOK_R2_BUCKET: "book",
  BOOK_R2_ACCESS_KEY_ID: "local", BOOK_R2_SECRET_ACCESS_KEY: "local",
  QUIZ_AUDIO_R2_BUCKET:"audio", QUIZ_AUDIO_R2_ACCOUNT_ID:"audio",
  DATABASE_URL: "postgresql://test:test@unit-test.neon.tech/test"
});
const {default: pages} = await import("../api/getPages.js");
const {default: login} = await import("../api/auth.js");
const {default: quiz} = await import("../api/quiz.js");
const {default: bank} = await import("../api/quizbank.js");
const student = {phone:"390000000001",deviceId:"fixture-device-123"};
async function call(handler, fields, access = "", cookie = "", method = "POST") {
  const res = {headers:{},setHeader(k,v){this.headers[k]=v},status(status){this.code=status;return this},json(body){this.body=body}};
  await handler({method,headers:{authorization:"Bearer "+access,cookie},
    [method === "GET" ? "query" : "body"]:{...student,...fields}},res);
  return res;
}

test("a slow read-only renewal can finish after ten seconds, without a second check or stale grant",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  let calls=0, finish, transport;
  t.mock.method(globalThis,"fetch",(_url,options)=>{
    calls++;transport=options.signal;
    return new Promise((resolve,reject)=>{
      finish=()=>resolve(Response.json({success:true}));
      transport.addEventListener("abort",()=>reject(new DOMException("timeout","AbortError")));
    });
  });
  const validate=()=>call(pages,{action:"validate"});
  const waiting=Promise.all([validate(),validate()]);
  await new Promise(setImmediate);t.mock.timers.tick(11_500);
  assert.equal(calls,1);assert.equal(transport.aborted,false);
  finish();assert.ok((await waiting).every(r=>r.code===200 && r.body.accessToken));
  const stalled=validate();
  await new Promise(setImmediate);t.mock.timers.tick(14_000);
  const response=await stalled;
  assert.equal(calls,2);assert.equal(transport.aborted,true);
  assert.equal(response.code,503);assert.equal(response.body.accessToken,undefined);
  assert.equal(response.headers["Set-Cookie"],undefined);
});
test("ten simultaneous book checks share one read, no registration or outage is cached",async t=>{
  let count=0, status=200;
  t.mock.method(globalThis,"fetch",async () => {
    count++;
    return Response.json({success:true}, {status});
  });
  const validate = (extra={}) => call(pages,{action:"validate",...extra});
  const results=await Promise.all(Array.from({length:10},()=>validate()));
  assert.equal(count,1);
  assert.ok(results.every(x=>x.code===200 && x.body.accessToken));
  const r=results[0];
  const firstSheet=await call(bank,{action:"refreshQuizSession"},r.body.accessToken,r.headers["Set-Cookie"].split(";")[0]);
  assert.equal(firstSheet.code,200);
  assert.equal(count,1,"same verified student starts QuizBank without calling Google again");
  await Promise.all([validate(),validate({deviceId:"other-device-123"}),validate({registerDevice:true})]);
  assert.equal(count,4);
  for (status of [429,503]) {
    const failed=await validate();
    assert.equal(failed.code,503);
    assert.equal(failed.headers["Retry-After"],"5");
    assert.equal(failed.headers["Set-Cookie"],undefined);
    assert.equal(failed.body.accessToken,undefined);
  }
  status=200;
  assert.equal((await validate()).code,200);
  assert.equal(count,7);
});

test("one login, no additional verification for first sheet, one renewal for long quiz audio",async t=>{
  let now=Date.now(), calls=0;
  t.mock.method(Date,"now",()=>now);
  t.mock.method(globalThis,"fetch",async () => {calls++;return Response.json({success:true})});
  const initial=await call(login,{action:"login"});
  const token=initial.body.accessToken;
  assert.equal(initial.code,200);
  const opened=await call(bank,{action:"refreshQuizSession"},token,initial.headers["Set-Cookie"].split(";")[0]);
  assert.equal(opened.code,200);assert.equal(calls,1);
  now=initial.body.accessTokenExpiresAt+1;
  const prev=neonConfig.fetchFunction;
  t.after(()=>{neonConfig.fetchFunction=prev});
  neonConfig.fetchFunction=async()=>Response.json({command:"SELECT",rowCount:0,fields:[],rows:[]});
  const row=quizAudioCatalog.rows.find(q=>q.id==="cap1_q17");
  const check=access=>call(quiz,{action:"getQuizAudioStatus",questionId:row.id,question:row.question,figure:row.figure,quizAudioIdentityVersion:2},access);
  const first=await check(token);
  assert.equal(first.code,200);
  assert.ok(first.headers["X-Access-Token"]);
  for (let i=0;i<10;i++) assert.equal((await check(first.headers["X-Access-Token"])).code,200);
  assert.equal(calls,2);
});

test("a separate audio bucket cannot cause four probes per missing figure",async t=>{
  t.mock.method(globalThis,"fetch",async()=>Response.json({success:true}));
  const token=(await call(login,{action:"login"})).body.accessToken;
  const calls=[];
  t.mock.method(S3Client.prototype,"send",async command=>{
    calls.push([command.input.Bucket,command.input.Prefix]);
    return {Contents:[{Key:"explanations/fig164_1.jpeg"},{Key:"private.png"}]};
  });
  const list=()=>call(quiz,{action:"getExplanationFigures"},token,"","GET");
  const [a,b]=await Promise.all([list(),list()]);
  assert.equal(a.body.complete,true);
  assert.deepEqual(b.body.figures,["fig164"]);
  assert.equal(b.body.files.fig164.file,"fig164_1.jpeg");
  assert.deepEqual(calls,[["book","explanations/"]]);
});

test("returning home uses only the remaining five minutes and suspends in the background",()=>{
  const source=readFileSync(new URL("../script.js",import.meta.url),"utf8");
  let now=600000, checks=0, timer;
  const listeners={};
  const events={addEventListener:(name,fn)=>listeners[name]=fn};
  const ctx=vm.createContext({document:events,window:events,Date:{now:()=>now},Storage:{get:()=>"true"},KEYS:{},
    isAccessTokenUsable:()=>true,getCurrentSessionPhone:()=>student.phone,getCurrentSessionDeviceId:()=>student.deviceId,
    ACCESS_VALIDATION_INTERVAL_MS:300000,ACCESS_TOKEN_REFRESH_SKEW_MS:60000,accessValidationTimer:null,
    validateRestoredSession:()=>checks++,setTimeout(fn,ms){timer={fn,ms};return 1},clearTimeout(){timer=null}});
  vm.runInContext(source.slice(source.indexOf("let nextAccessCheckAt"),source.indexOf("async function ensureAccessToken(")),ctx);
  ctx.startAccessValidationTimer(now-290000);
  assert.equal(checks,0); assert.equal(timer.ms,10000);
  events.hidden=true;listeners.visibilitychange();assert.equal(timer,null);
  now+=120000;events.hidden=false;listeners.visibilitychange();listeners.pageshow({persisted:true});
  assert.equal(checks,1);assert.equal(timer.ms,300000);
  ctx.startAccessValidationTimer(0);assert.equal(checks,2);
});
