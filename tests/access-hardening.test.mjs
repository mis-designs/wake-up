import test from "node:test";
import assert from "node:assert/strict";

// Each test file runs in its own Node process. Never use live credentials.
Object.assign(process.env, {
  GAS_ACCESS_URL: "https://login.test/",
  GAS_SECRET: "fixture",
  SESSION_SECRET: "fixture",
  ADMIN_PHONE_NUMBERS: "390000000002",
  ADMIN_LOGIN_PASSWORD: "fixture-password"
});
const {default: auth} = await import("../api/auth.js");

async function login(fields = {}) {
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; return this; }
  };
  await auth({method:"POST", headers:{}, body:{
    action:"login", phone:"390000000001", deviceId:"fixture-device-123", ...fields
  }}, res);
  assert.equal(res.headers["Cache-Control"], "no-store");
  return res;
}

test("login issues the expected role once and keeps the separate admin check", async t => {
  const backend = t.mock.method(globalThis, "fetch", async () =>
    Response.json({success:true,expiry:"2099-12-31",role:"admin",internal:"private"}));
  const member = await login();
  assert.equal(member.code,200);
  assert.equal(member.data.role,"user");
  assert.equal(member.data.expiry,"2099-12-31");
  assert.ok(member.data.accessToken);
  assert.ok(!("internal" in member.data));
  const admin = {phone:"390000000002"};
  assert.equal((await login(admin)).data.error,"admin_password_required");
  assert.equal(backend.mock.callCount(),1);
  assert.equal((await login({...admin,adminPassword:"fixture-password"})).data.role,"admin");
  assert.equal(backend.mock.callCount(),2);
});

test("access decisions retain known messages without returning private provider details", async t => {
  let reason;
  const backend = t.mock.method(globalThis, "fetch", async () =>
    Response.json({success:false,error:reason,details:"private"}));
  for (const [source, expected] of [
    ["expired","expired"], ["not_found","not_found"], ["device_limit","device_limit"],
    ["otp_required","device_reset_required"], ["internal: private","unauthorized"]
  ]) {
    reason = source;
    const result = await login({phone:"390000000003"});
    assert.equal(result.code,source === "otp_required" ? 403 : 200);
    assert.deepEqual(result.data,{success:false,error:expected});
  }
  assert.equal(backend.mock.callCount(),5);
});

test("non-success HTTP and malformed responses cannot issue sessions or trigger replays", async t => {
  let reply;
  const backend = t.mock.method(globalThis,"fetch",async () => reply);
  for (const bad of [Response.json({success:true},{status:429}),Response.json([]),
    new Response("private"),new Response("unavailable",{status:502})]) {
    reply = bad;
    const result = await login();
    assert.equal(result.code,503);
    assert.deepEqual(result.data,{error:"service_unavailable"});
    assert.equal(result.headers["Retry-After"],"5");
  }
  assert.equal(backend.mock.callCount(),4);
});

test("login stops once at the deadline even after headers arrive", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  let signal;
  const backend = t.mock.method(globalThis,"fetch",async (_url,opts) => {
    signal = opts.signal;
    return {ok:true,status:200,json:() => new Promise((_resolve,reject) => {
      signal.addEventListener("abort",() => reject(signal.reason),{once:true});
    })};
  });
  const pending = login();
  await new Promise(setImmediate);
  t.mock.timers.tick(9999);
  assert.equal(signal.aborted,false);
  t.mock.timers.tick(1);
  const result = await pending;
  assert.equal(signal.aborted,true);
  assert.equal(result.code,503);
  assert.deepEqual(result.data,{error:"service_unavailable"});
  assert.equal(backend.mock.callCount(),1);
});
