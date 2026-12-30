import test from "node:test";
import assert from "node:assert/strict";
import { S3Client } from "@aws-sdk/client-s3";
import media from "../lib/media-access.cjs";
import {createHmac} from "node:crypto";
function verified() {
  process.env.SESSION_SECRET = "test-media-only";
  const data = Buffer.from(JSON.stringify({phone:"test",deviceId:"local",purpose:"access",role:"user",exp:Date.now()+600000})).toString("base64url");
  let cookie;
  media.issue({setHeader(_,fields){ cookie = fields.map(x=>x.split(";")[0]).join("; "); }},
    data+"."+createHmac("sha256",process.env.SESSION_SECRET).update(data).digest("base64url"));
  return {cookie};
}
import handler from "../api/asset.js";

test("private missing assets and errors remain uncached", async t => {
  for (const key of ["BOOK_R2_BUCKET", "BOOK_R2_ACCOUNT_ID", "BOOK_R2_ACCESS_KEY_ID", "BOOK_R2_SECRET_ACCESS_KEY"]) {
    const previous = process.env[key];
    process.env[key] = "local-test-only";
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  t.mock.method(globalThis, "fetch", () => assert.fail("unexpected external request"));
  let code = 404, calls = 0;
  t.mock.method(S3Client.prototype, "send", async () => {
    calls++;
    if (code === 200) return {};
    throw Object.assign(new Error("fixture"), { $metadata: { httpStatusCode: code } });
  });
  async function request(method = "HEAD", query = { kind: "explanation", figure: "fig1", value: "0", ext: "png" }) {
    const res = { headers: {}, statusCode: 200,
      setHeader(key, value) { this.headers[key] = value; },
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }, end() { return this; } };
    await handler({ headers:verified(), method, query }, res);
    return res;
  }
  for (const method of ["HEAD", "GET"]) {
    const response = await request(method);
    assert.equal(response.statusCode, 404);
    assert.equal(response.headers["Cache-Control"], "private, no-store");
  }
  assert.equal(calls, 6, "all three valid legacy names checked per uncached request");
  code = 503;
  const failure = await request();
  assert.equal(failure.statusCode, 500);
  assert.doesNotMatch(failure.headers["Cache-Control"] || "", /public|s-maxage/);
  assert.equal(calls, 7, "storage failure does not fan out to other names");
  const invalid = await request("HEAD", { kind: "explanation", figure: "../private", value: "0", ext: "png" });
  assert.equal(invalid.statusCode, 404);
  assert.equal(calls, 7);
  assert.equal(invalid.headers["Cache-Control"], "private, no-store");
  code = 200;
  const success = await request();
  assert.equal(success.statusCode, 204);
  assert.equal(success.headers["Cache-Control"], "private, max-age=120, must-revalidate");
});

test("one prefix request replaces four probes, exact files only, no cached outages", async t => {
  for (const key of ["BOOK_R2_BUCKET", "BOOK_R2_ACCOUNT_ID", "BOOK_R2_ACCESS_KEY_ID", "BOOK_R2_SECRET_ACCESS_KEY"]) {
    const previous = process.env[key]; process.env[key] = "local-test-only";
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  const calls = [];
  t.mock.method(S3Client.prototype, "send", async command => {
    calls.push(command.input.Prefix);
    if (calls.length === 2) throw Object.assign(new Error("offline"), {$metadata:{httpStatusCode:503}});
    return {Contents: ["fig164_1.jpeg", "fig1640.png", "fig164.html", "fig164_0.webp"].map(name => ({ Key:"explanations/"+name }))};
  });
  async function lookup(figure) {
    const res = {headers:{},setHeader(k,v){this.headers[k]=v},status(code){this.code=code;return this},json(body){this.body=body}};
    await handler({headers:verified(),method:"GET",query:{kind:"explanationLookup",figure}},res);
    return res;
  }
  const [a,b] = await Promise.all([lookup("fig164"),lookup("fig164")]);
  assert.equal(a.body.file.file, "fig164_0.webp");
  assert.deepEqual(a.body,b.body); await lookup("fig164");
  assert.deepEqual(calls,["explanations/fig164"]);
  const failure = await lookup("fig16");
  assert.equal(failure.code,503); assert.equal(failure.headers["Cache-Control"],"no-store");
  assert.equal((await lookup("fig16")).body.file,null);
  assert.equal((await lookup("fig16")).body.file,null);
  assert.equal((await lookup("../private")).code,400);
  assert.equal(calls.length,3);
});

test("an indexed explanation reads exactly one private object; invalid filenames never reach storage", async t => {
  for (const key of ["BOOK_R2_BUCKET", "BOOK_R2_ACCOUNT_ID", "BOOK_R2_ACCESS_KEY_ID", "BOOK_R2_SECRET_ACCESS_KEY"]) {
    const previous = process.env[key];
    process.env[key] = "local-test-only";
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  t.mock.method(globalThis, "fetch", () => assert.fail("unexpected external request"));
  const keys = [];
  t.mock.method(S3Client.prototype, "send", async command => { keys.push(command.input.Key); return {}; });
  async function request(file) {
    const res = { headers: {}, statusCode: 200,
      setHeader(key, value) { this.headers[key] = value; },
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }, end() { return this; } };
    await handler({ headers:verified(), method: "HEAD", query: { kind: "explanation", figure: "fig40", value: "0", ext: "webp", file } }, res);
    return res;
  }
  assert.equal((await request("fig40.webp")).statusCode, 204);
  assert.deepEqual(keys, ["explanations/fig40.webp"]);
  for (const file of ["../private.webp", "fig41.webp", "fig40.svg", "fig40_2.webp", "explanations/fig40.webp"]) {
    assert.equal((await request(file)).statusCode, 404);
  }
  assert.equal(keys.length, 1);
});
