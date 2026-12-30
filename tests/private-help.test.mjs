import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import api from "../api/study-help.js";

process.env.SESSION_SECRET = "study-test-only";
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
function access(extra = {}) {
  const part = encode({phone:"test",deviceId:"device123",purpose:"access",role:"user",exp:Date.now()+900000,...extra});
  return part + "." + createHmac("sha256",process.env.SESSION_SECRET).update(part).digest("base64url");
}
const quiz = {kind:"quiz", id:"q00001"};
async function invoke(body,token,extra = {}) {
  const req = {method:"POST",headers:{"content-type":"application/json",authorization:token ? "Bearer "+token : "",...extra},body};
  const res = {headers:{},setHeader(k,v){this.headers[k]=v;},end(text){this.text=text;}};
  await api(req,res);
  return res;
}
test("no data for guest, expired token, invalid origin or bulk query; no remote reads",async t=>{
  let calls=0;
  t.mock.method(globalThis,"fetch",async()=>{calls++; throw Error("offline");});
  for (const token of ["",access()+"x",access({exp:1})]) {
    const reply=await invoke(quiz,token);
    assert.equal(reply.statusCode,401);
    assert.ok(!reply.text);
  }
  assert.equal((await invoke(quiz,access(),{"sec-fetch-site":"cross-site"})).statusCode,403);
  assert.equal((await invoke({kind:"quiz",id:["q00001","q00002"]},access())).statusCode,400);
  assert.equal((await invoke({kind:"quiz",id:"../private"},access())).statusCode,400);
  assert.equal(calls,0);
});
test("bilingual quiz: twenty clicks, one read, no answer, protected cache and account change",async t=>{
  let calls=0, upstream=0, token=access();
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    upstream++;
    assert.equal(new URL(url).hostname,"www.tmmbooks.eu");
    assert.ok(options.headers["X-TMM-Study-Proof"]);
    assert.ok(!options.headers.Authorization);
    assert.ok(!options.body.includes("device123"));
    return Response.json({schema_version:"3.0.0",quizzes:{q00001:{id:"q00001",question:"Prova",question_bn:"\u09ac\u09be\u0982\u09b2\u09be",entry_ids:[]}},entries:{}});
  });
  const browser=vm.createContext({PrivateMedia:{access:()=>token},clearTimeout,setTimeout,AbortController,
    fetch:async (url,options)=>{
      calls++;
      assert.equal(url,"/api/study-help");
      const res=await invoke(JSON.parse(options.body),options.headers.Authorization.slice(7));
      assert.equal(res.statusCode,200);
      assert.match(res.headers["Cache-Control"],/private, no-store/);
      return Response.json(JSON.parse(res.text));
    }});
  for (const name of ["patenteGlossaryResolver","patenteContextResolverV3","quizHelpRuntimeV3Loader"]) {
    vm.runInContext(readFileSync(new URL("../"+name+".js",import.meta.url),"utf8"),browser);
  }
  const load=()=>browser.QuizHelpRuntimeV3.load({id:quiz.id});
  const all=await Promise.all(Array.from({length:20},load));
  const first=await load();
  assert.ok(all.every(x=>x===first));
  assert.equal(calls,1);
  assert.deepEqual(Object.keys(first.runtime.quizzes),[quiz.id]);
  assert.ok(!Object.hasOwn(first.runtime.quizzes[quiz.id],"answer"));
  assert.ok(first.resolver.resolve({id:quiz.id}).questionBn);
  assert.equal((await invoke(quiz,"")).statusCode,401);
  token=access({phone:"other"});
  await load();
  assert.equal(calls,2);
  assert.equal(upstream,1);
});
