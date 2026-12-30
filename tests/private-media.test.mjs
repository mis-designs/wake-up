import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { Readable, Writable } from "node:stream";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { S3Client } from "@aws-sdk/client-s3";
import media from "../lib/media-access.cjs";
import handler from "../api/asset.js";

const secret = "local-testing-only".repeat(2);
process.env.SESSION_SECRET = secret;
for (const name of ["BUCKET","ACCOUNT_ID","ACCESS_KEY_ID","SECRET_ACCESS_KEY"]) process.env["BOOK_R2_" + name] = "test";
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
function access(extra = {}) {
  const part = encode({phone:"test",deviceId:"device123",purpose:"access",role:"user",exp:Date.now()+900000,...extra});
  return part + "." + createHmac("sha256", secret).update(part).digest("base64url");
}
function response() {
  const chunks = [];
  return Object.assign(new Writable({write(data, encoding, done) { chunks.push(data); done(); }}), {
    chunks, headers: {}, statusCode: 200, getHeader(k) { return this.headers[k]; },
    setHeader(k,v) {this.headers[k] = v;}, status(n) { this.statusCode = n; return this; },
    json(data) { this.end(JSON.stringify(data)); }, send(data) {this.end(data);}
  });
}
function grant(extra = {}) {
  const res = response();
  res.setHeader("Set-Cookie", "other=present");
  assert.ok(media.issue(res, access(extra)));
  const list = res.headers["Set-Cookie"];
  assert.equal(list[0], "other=present");
  assert.match(list[2], /HttpOnly; Secure; SameSite=Strict/);
  return list.slice(1).map(s => s.split(";")[0]).join("; ");
}
const query = {kind: "explanation", figure:"fig42", value:"0", ext:"webp"};
const request = async (headers, options = {}) => {
  const res = response();
  await handler({method:"GET", query, headers, ...options}, res);
  return res;
};
test("direct links, embedded requests, logout and expired grants fail before storage", async t => {
  t.mock.method(S3Client.prototype, "send", () => assert.fail("unexpected R2 read"));
  const cookie = grant();
  for (const headers of [{},{cookie,"sec-fetch-site":"cross-site"},{cookie,"sec-fetch-mode":"navigate"},
    {cookie,host:"school.test",referer:"https://another.test/"},{cookie:cookie.split("; ")[1]},{cookie:cookie + "x"}]) {
    const res = await request(headers);
    assert.ok([401,403].includes(res.statusCode));
    assert.equal(res.chunks.length,0);
    assert.match(res.headers["Cache-Control"], /no-store/);
  }
  for(const token of ["x",access({exp:1}),access()+"x"]) assert.equal(media.issue(response(),token),false);
  const future = Date.now()+3600000;
  t.mock.method(Date,"now",()=>future);
  assert.equal(media.allowed({headers:{cookie}}), null);
});
test("student and admin session grant, no bearer token in URL or shared cache", async t => {
  let reads = 0;
  t.mock.method(S3Client.prototype,"send", async command => {
    reads++;
    assert.equal(command.input.Key,"explanations/fig42.webp");
    return {Body:Readable.from([Buffer.from("photo")])};
  });
  for (const role of ["user","admin"]) {
    const res = await request({cookie:grant({role})});
    assert.equal(res.statusCode,200);
    assert.equal(Buffer.concat(res.chunks).toString(),"photo");
    assert.doesNotMatch(res.headers["Cache-Control"], /public|s-maxage/);
  }
  assert.equal(reads,2);
});
test("one media renewal for twenty simultaneous requests, zero for return visit, cancellation on exit",async () => {
  const listeners = {};
  const window = {addEventListener(key,fn) { listeners[key] = fn; }};
  const document = {cookie:""};
  let posts = 0;
  const context = {window,document,URL,AbortController,setTimeout,clearTimeout,localStorage:{getItem:()=>accessToken},
    fetch:async (url,options)=>{
      posts++;
      assert.equal(options.headers.Authorization,"Bearer "+accessToken);
      assert.equal(url,"/api/asset?kind=session");
      if(posts===2) return new Promise((ok,bad)=>options.signal.addEventListener("abort",()=>bad(new Error("aborted"))));
      document.cookie=grant();
      return {ok:true};
    }};
  const accessToken = access();
  vm.runInNewContext(readFileSync(new URL("../private-media.js",import.meta.url),"utf8"),context);
  assert.ok((await Promise.all(Array.from({length:20},()=>window.PrivateMedia.ensure()))).every(Boolean));
  await window.PrivateMedia.ensure();
  assert.equal(posts,1);
  document.cookie="";
  const result=window.PrivateMedia.ensure();
  listeners.pagehide();
  assert.equal(await result,false);
  assert.equal(posts,2);
});

test("isolated video and cover need an active app grant even with the exact reference", async t => {
  const {default: play} = await import("../lib/lesson-playback.cjs");
  const {default: video} = await import("../lib/quiz-video.cjs");
  const old = {...process.env};
  t.after(() => {
    for (const k of ["SESSION_SECRET","VERCEL_TARGET_ENV","BOOK_R2_BUCKET"]) {
      if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k];
    }
  });
  assert.equal(play.delivery(response(), ""),undefined);
  Object.assign(process.env,{VERCEL_TARGET_ENV:"media-check",SESSION_SECRET:secret,BOOK_R2_BUCKET:"magicbook-assets"});
  const row = {mediaType:"figure",figure:"fig1"};
  const id = video.identity(row);
  const objectKey = id.prefix + "/" + "a".repeat(36) + ".mp4";
  const thumbnail = {objectKey:id.prefix + "/cover-" + "b".repeat(36) + ".jpg",bytes:100,height:10,width:20,mime:"image/jpeg"};
  const record = JSON.stringify({key:id.key,objectKey,mediaType:"figure",bytes:100,duration:70,thumbnail});
  const metadata = {send:async()=>({ETag:"current",Body:{transformToString:async()=>record}})};
  const serve = video.makeService({storage:metadata,secret,bucket:"test",sign:()=>assert.fail("direct playback URL")});
  const input = {row,action:"getQuizVideo",allowFigureRead:true};
  await assert.rejects(serve(input), /video_unavailable/);
  const r = response();
  const result = await serve({...input,playbackUrl:play.delivery(r,access())});
  assert.equal(r.headers["Set-Cookie"].length,2);
  const cookie = r.headers["Set-Cookie"].map(x=>x.split(";")[0]).join("; ");
  assert.ok(result.url.startsWith("/api/asset?kind=lesson&ref="));
  assert.ok(!result.url.includes("xyz3d"));
  const videoQuery = Object.fromEntries(new URL(result.url,"https://school.test").searchParams);
  const coverQuery = Object.fromEntries(new URL(result.thumbnail.url,"https://school.test").searchParams);
  const calls = [];
  t.mock.method(S3Client.prototype,"send",async(cmd,{abortSignal})=>{
    calls.push(cmd.input);
    assert.ok(abortSignal);
    if(calls.length===4) throw new Error("offline");
    if(calls.length===5) return new Promise((_,reject)=>abortSignal.addEventListener("abort",()=>reject(abortSignal.reason)));
    return {ContentLength:3,...(cmd.input.Range?{ContentRange:"bytes 4-6/100"}:{}),Body:Readable.from(["abc"])};
  });
  for (const headers of [{},{cookie,"sec-fetch-site":"cross-site"},{cookie,"sec-fetch-mode":"navigate"},{cookie:cookie.split("; ")[1]}]) {
    const blocked = await request(headers,{query:videoQuery});
    assert.equal(blocked.statusCode,403);
    assert.equal(blocked.chunks.length,0);
  }
  assert.equal((await request({cookie},{query:{...videoQuery,ref:"bad"+videoQuery.ref}})).statusCode,403);
  assert.equal((await request({cookie,range:"bytes=0-5,10-12"},{query:videoQuery})).statusCode,416);
  assert.equal(calls.length,0);
  const part = await request({cookie,range:"bytes=4-6"},{query:videoQuery});
  assert.equal(part.statusCode,206);
  assert.match(part.headers["Cache-Control"],/no-store/);
  assert.equal(part.headers["Content-Range"],"bytes 4-6/100");
  assert.equal(part.headers["Content-Type"],"video/mp4");
  assert.equal(Buffer.concat(part.chunks).toString(),"abc");
  assert.equal(calls[0].Key,objectKey);
  assert.equal(calls[0].Range,"bytes=4-6");
  const poster = await request({cookie},{query:coverQuery});
  assert.equal(poster.headers["Content-Type"],"image/jpeg");
  assert.equal(calls[1].Key,thumbnail.objectKey);
  const head = await request({cookie},{method:"HEAD",query:videoQuery});
  assert.equal(head.chunks.length,0);
  const failed = await request({cookie},{query:videoQuery});
  assert.equal(failed.statusCode,503);
  assert.equal(failed.headers.Location,undefined);
  assert.equal(calls.length,4);
  const closed = response();
  const transfer = handler({method:"GET",query:videoQuery,headers:{cookie}},closed);
  closed.emit("close");
  await transfer;
  assert.equal(calls.length,5);
  assert.equal(closed.chunks.length,0);
});
