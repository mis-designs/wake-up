import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const secret = "all-quiz-local-fixture";
Object.assign(process.env, { SESSION_SECRET: secret, GAS_ACCESS_URL: "https://access.invalid/", GAS_SECRET: "fixture" });
const { default: handler } = await import("../api/quiz.js");
const rows = JSON.parse(readFileSync(new URL("../api/_video-gallery-allbooks.json", import.meta.url)));
const phone = "393330001234", deviceId = "sample-device";
const payload = Buffer.from(JSON.stringify({ purpose:"access", role:"user", phone, deviceId, exp:Date.now()+900000 })).toString("base64url");
const access = payload + "." + createHmac("sha256",secret).update(payload).digest("base64url");
async function call(method, attrs, session = "") {
  const req = { method, headers: { authorization:"Bearer "+access, "x-quiz-session":session },
    [method === "GET" ? "query":"body"]:{phone,deviceId,...attrs} };
  const res = { statusCode:200, headers:{}, setHeader(name,value){this.headers[name.toLowerCase()]=value;},
    status(code){this.statusCode=code;return this;}, json(body){this.body=body;return this;}, end(bytes){this.body=bytes;return this;} };
  await handler(req,res);
  return res;
}
test("overlapping All Quiz draws validate once without caching access, failures or the draw", async t => {
  let answer={success:true}, count=0;
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(new URL(url).host,"access.invalid");
    count++;
    await new Promise(setImmediate);
    return Response.json(answer);
  });
  const start = () => call("GET",{action:"getQuiz",mode:"allquiz",chapters:"1"});
  const group = await Promise.all(Array.from({length:10},start));
  assert.ok(group.every(r=>r.statusCode===200));
  assert.equal(count,1);
  assert.notEqual(group[0].body.quiz,group[1].body.quiz);
  answer={success:false,error:"device_replaced"};
  assert.equal((await start()).statusCode,403);assert.equal(count,2);
  answer={success:true};assert.equal((await start()).statusCode,200);assert.equal(count,3);
});
test("included catalogue draws and grades the issued questions in every selection mode", async t => {
  let account = {success:true};
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(new URL(url).host,"access.invalid");
    return Response.json(account);
  });
  const draw = chapters => call("GET",{action:"getQuiz",mode:"allquiz",chapters});
  for (const [chapters, flags] of [["", {}], ["2", {All_quiz:0}], ["2,5,21", {All_quiz:1}]]) {
    account = {success:true, ...flags};
    const {statusCode,body} = await draw(chapters);
    assert.equal(statusCode,200);
    assert.equal(new Set(body.quiz.map(row=>row.id)).size,30);
    assert.ok(body.quiz.every(row=>(!chapters || chapters.split(",").includes(row.chapter)) && !("correct" in row)));
    const answers = body.quiz.map(({id})=>({id,answer:Number(rows.find(row=>row.id===id).correct)}));
    const check = answer => call("POST",{action:"checkQuizAnswer",answers:[answer]},body.quizSessionToken);
    assert.deepEqual((await check(answers[0])).body,{correct:true});
    assert.deepEqual((await check({...answers[0],answer:1-answers[0].answer})).body,{correct:false});
    assert.equal((await check({id:"not-issued",answer:0})).statusCode,400);
    const grade = answers => call("POST",{action:"checkQuiz",answers},body.quizSessionToken);
    assert.equal((await grade(answers)).body.correct,30);
    assert.equal((await grade([...answers.slice(1), answers[1]])).statusCode,400);
    const refreshed = await call("POST",{action:"refreshQuizSession", mode:"allquiz"},body.quizSessionToken);
    assert.equal(refreshed.statusCode,200);
    assert.equal((await call("POST",{action:"checkQuiz",answers},refreshed.body.quizSessionToken)).body.correct,30);
  }
  assert.equal((await draw("26")).statusCode,400);
  for (const [error, status] of [["expired",401], ["device_mismatch",403]]) {
    account = {success:false, error};
    assert.equal((await draw("")).statusCode,status);
  }
  assert.equal((await call("POST",{action:"refreshQuizSession",mode:"allquiz"})).statusCode,401);
});

test("every video figure offers a practice question from that exact illustration", async () => {
  const { figureVideoPractice } = await import("../lib/all-quiz.mjs");
  const figures = JSON.parse(readFileSync(new URL("../lib/figure-video-catalog.json", import.meta.url)));
  for (const {number} of figures) {
    const prompt = figureVideoPractice(number);
    assert.ok(rows.some(row => row.figure === "/img_sign/" + number + ".png" &&
      row.question === prompt.question && row.correct === prompt.correct));
  }
  assert.equal(figureVideoPractice(999999), null);
});

test("Magic Book immediate feedback checks only a single issued answer, including after renewal",async t=>{
  t.mock.method(globalThis,"fetch",async () => Response.json({success:true}));
  for (const mode of ["","exam30","exam80"]) {
    const {body,statusCode} = await call("GET",{action:"getQuiz",chapters:"1",mode});
    assert.equal(statusCode,200);
    assert.equal(body.quiz.length,mode==="exam80"?80:30);
    assert.ok(body.quiz.every(row=>!("correct" in row)));
    const {id} = body.quiz[0];
    const check = (answers,session=body.quizSessionToken) => call("POST",{action:"checkQuizAnswer",answers},session);
    const a = [{id,answer:0}];
    assert.equal((await check(a,"invalid")).statusCode,401);
    assert.equal((await check([...a,...a])).statusCode,400);
    assert.equal((await check([{id:"not-in-draw",answer:1}])).statusCode,400);
    assert.equal((await check([{id,answer:null}])).statusCode,400);
    const first = await check(a);
    assert.equal(first.statusCode,200);
    assert.deepEqual(Object.keys(first.body),["correct"]);
    const renewal = await call("POST",{action:"refreshQuizSession",mode},body.quizSessionToken);
    assert.equal(renewal.statusCode,200);
    assert.deepEqual((await check([{id,answer:1}],renewal.body.quizSessionToken)).body,{correct:!first.body.correct});
    const result = await call("POST",{action:"checkQuiz",answers:body.quiz.map(({id})=>({id,answer:0}))},body.quizSessionToken);
    assert.equal(result.body.results[0].correct,first.body.correct);
  }
});

test("quiz photos require a session, share one index and fetch just the chosen image",async t=>{
  const {default:bridge}=await import("../lib/classroom-bridge.cjs");
  const index = t.mock.method(bridge,"forward",async (_source,query)=>{
    assert.equal(query.action,"catalogue");
    return {images:[{wordKey:"fixture-road",italian:"strada",bangla:"রাস্তা",updatedAt:2}]};
  });
  let downloads=0;
  t.mock.method(globalThis,"fetch",async input=>{
    const url=new URL(input);
    if(url.host==="access.invalid") return Response.json({success:true});
    assert.equal(url.pathname,"/api/dictionary-images");
    assert.equal(url.searchParams.get("wordKey"),"fixture-road");
    downloads++;
    return new Response("mock-photo",{headers:{"Content-Type":"image/webp"}});
  });
  for (const action of ["quizPhotoIndex","quizPhoto"]) {
    assert.equal((await call("POST",{action},"bad-token")).statusCode,401);
  }
  assert.equal(index.mock.callCount(),0);
  const {body:{quizSessionToken}}=await call("GET",{action:"getQuiz",chapters:"1",mode:"exam30"});
  const request = (action,questionId)=>call("POST",{action,questionId},quizSessionToken);
  const results=await Promise.all([request("quizPhotoIndex"),request("quizPhotoIndex")]);
  const [photo]=results[0].body.images;
  assert.deepEqual(results[1].body.images,[photo]);
  assert.deepEqual(Object.keys(photo).sort(),["bangla","id","italian"]);
  assert.match(photo.id,/^[0-9a-f]{24}$/);
  assert.equal((await request("quizPhoto","missing")).statusCode,404);
  assert.equal(downloads,0);
  const response=await request("quizPhoto",photo.id);
  assert.equal(response.body.toString(),"mock-photo");
  assert.equal(response.headers["cache-control"],"private, no-store");
  assert.equal(index.mock.callCount(),1);
  assert.equal(downloads,1);
});
