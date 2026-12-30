import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import gate from "../lib/media-check.cjs";

const student = "3" + "0".repeat(9);
const second = "3" + "1".repeat(9);
const key = randomBytes(32).toString("hex");
const tag = createHmac("sha256", key).update("media-check-student-v1:39" + student).digest("hex");
const config = {
  VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "media-check",
  VERCEL_GIT_COMMIT_REF: "fix/book-media-privacy", GAS_SECRET: "fixture",
  GAS_ACCESS_URL: "https://login.test/", SESSION_SECRET: key, MEDIA_CHECK_STUDENT_TAG: tag
};
for (const name of ["BUCKET","ACCOUNT_ID","ACCESS_KEY_ID","SECRET_ACCESS_KEY"]) config["BOOK_R2_"+name] = "test";
Object.assign(process.env, config);
const { default: login } = await import("../api/auth.js");
const { default: admin } = await import("../api/admin.js");
const { default: pages } = await import("../api/getPages.js");
async function run(handler, body, token) {
  const req = {method:"POST", headers:{"content-type":"application/json", authorization:token ? "Bearer " + token : ""}, body};
  const res = {
    headers:{}, setHeader(k,v){this.headers[k]=v;}, getHeader(k){return this.headers[k];},
    status(n){this.statusCode=n;return this;}, json(data){this.data=data;return this;},
    end(text){if (text) this.data=JSON.parse(text);}
  };
  await handler(req,res);
  return res;
}
const fields = {action:"login", phone:student, deviceId:"fixture-device-123", password:"fixture-only"};

test("media check is bound to the exact environment and the intended student", () => {
  try {
    assert.equal(gate.restricted(),true);
    for (const n of [student,"+39"+student,"0039"+student,"39"+student]) assert.ok(gate.permits(n));
    for (const n of [second,"x"+student,"",undefined,null]) assert.equal(gate.permits(n),false);
    for(const name of ["MEDIA_CHECK_STUDENT_TAG","SESSION_SECRET","VERCEL_GIT_COMMIT_REF","VERCEL_TARGET_ENV","VERCEL_ENV"]){
      delete process.env[name];
      assert.equal(gate.permits(student),false,name);
      Object.assign(process.env,config);
    }
    process.env.VERCEL_GIT_COMMIT_REF="unrelated";
    assert.equal(gate.permits(student),false);
    Object.assign(process.env,{VERCEL_ENV:"production",VERCEL_TARGET_ENV:"production",VERCEL_GIT_COMMIT_REF:"main"});
    assert.equal(gate.restricted(),false);
    assert.ok(gate.permits(second));
  } finally { Object.assign(process.env,config); }
});

test("no upstream request for other students, administrators, or a broken check", async t => {
  const calls=t.mock.method(globalThis,"fetch",async()=>{throw new Error("unexpected request");});
  for (const patch of [{phone:second},{action:"admin_login"},{masterCode:"fixture"}]) {
    assert.equal((await run(login,{...fields,...patch})).statusCode,403);
  }
  assert.equal((await run(admin,{action:"list"})).statusCode,403);
  delete process.env.MEDIA_CHECK_STUDENT_TAG;
  try {assert.equal((await run(login,fields)).statusCode,403);}
  finally {Object.assign(process.env,config);}
  assert.equal(calls.mock.callCount(),0);
});

test("the test account must still pass ordinary login, never acquires admin privileges", async t => {
  let role = "user";
  const calls=t.mock.method(globalThis,"fetch",async()=> Response.json({
    ok:true, success:true, phone:student, role, accesso_libri:"3", expiry:"2099-12-31"
  }));
  const r=await run(login,fields);
  assert.equal(r.statusCode,200);
  assert.ok(r.data.accessToken);
  assert.equal(r.data.role,"user");
  assert.equal(calls.mock.callCount(),1);
  role="admin";
  assert.equal((await run(login,fields)).statusCode,403);
  assert.equal(calls.mock.callCount(),2);
});

test("validation cannot register a device or check another account, only signed renewals work", async t => {
  const calls=t.mock.method(globalThis,"fetch",async()=>Response.json({success:true,expiry:"2099-12-31",role:"user"}));
  const body={action:"validate",deviceId:fields.deviceId,phone:student};
  assert.equal((await run(pages,{...body,phone:second})).statusCode,403);
  assert.equal((await run(pages,{...body,registerDevice:true})).statusCode,403);
  assert.equal((await run(pages,body)).statusCode,401);
  assert.equal(calls.mock.callCount(),0);
  const r=await run(login,fields);
  assert.equal((await run(pages,body,r.data.accessToken)).statusCode,200);
  assert.equal(calls.mock.callCount(),2);
});

test("named previews use only the opposite isolated alias and never fall back to production", () => {
  const host = "all-books-tmm-env-media-check-mis-designs-projects.vercel.app";
  const branch = "all-books-tmm-git-fix-book-media-privacy-mis-designs-projects.vercel.app";
  try {
    for (const value of [host, branch]) {
      process.env.STUDY_PREVIEW_PEER_HOST = value;
      assert.equal(gate.peer(), "https://" + host + "/api/study-help");
    }
    for (const value of ["", host + ".invalid", "tmmmagic.eu", "www.tmmbooks.eu"]) {
      process.env.STUDY_PREVIEW_PEER_HOST = value;
      assert.equal(gate.peer(), null);
    }
    process.env.STUDY_PREVIEW_PEER_HOST = host;
    process.env.VERCEL_TARGET_ENV = "preview";
    assert.equal(gate.peer(), null);
  } finally {
    delete process.env.STUDY_PREVIEW_PEER_HOST;
    Object.assign(process.env, config);
  }
});
