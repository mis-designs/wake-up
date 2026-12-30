import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../service-worker.js", import.meta.url), "utf8");
function harness({ cacheBroken = false, network } = {}) {
  const origin = "https://magic.test";
  const stores = new Map();
  const handlers = new Map();
  const requests = [];
  const keyOf = input => new URL(typeof input === "string" ? input : input.url, origin).href;
  const reads = [], writes = [];
  const fresh = text => {
    const path = text.split("?")[0];
    const type = /\.m?js$/.test(path) ? "text/javascript" : /\.css$/.test(path) ? "text/css" :
      /\.(ttf|woff2?)$/.test(path) ? "font/woff2" : "image/png";
    return new Response(text, { headers: { "Cache-Control": "public, max-age=0", "Content-Type": type } });
  };
  const fetch = async input => {
    requests.push(keyOf(input));
    return network ? network(input) : fresh(`network:${keyOf(input)}`);
  };
  const caches = {
    async keys() { return [...stores.keys()]; },
    async delete(key) { return stores.delete(key); },
    async match(input) {
      for (const store of stores.values()) if (store.has(keyOf(input))) return store.get(keyOf(input)).clone();
    },
    async open(name) {
      if (cacheBroken) throw new Error("quota");
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async keys() { return [...store.keys()].map(url=>new Request(url)); },
        async delete(input) { return store.delete(keyOf(input)); },
        async match(input) { reads.push(input); return store.get(keyOf(input))?.clone(); },
        async put(input, response) { writes.push(input); store.set(keyOf(input), response.clone()); },
        async add(input) { store.set(keyOf(input), await fetch(input)); }
      };
    }
  };
  const self = { location: { origin }, addEventListener: (type, handler) => handlers.set(type, handler),
    skipWaiting() {}, clients: { claim() {} } };
  const context = vm.createContext({ URL, Set, Promise, Response, self, caches, fetch });
  vm.runInContext(source, context);
  async function dispatch(path, overrides = {}) {
    let result;
    const waits = [];
    const request = { url: keyOf(path), method: "GET", mode: "cors", cache: "default", headers: new Headers(), ...overrides };
    handlers.get("fetch")({ request, respondWith(value) { result = value; }, waitUntil(value) { waits.push(value); } });
    const response = await result;
    await Promise.all(waits);
    return response;
  }
  async function lifecycle(type) {
    const waits = [];
    handlers.get(type)({ waitUntil: p => waits.push(p) });
    await Promise.all(waits);
  }
  return { stores, requests, reads, writes, caches, fresh, dispatch, lifecycle,
    name: vm.runInContext("CACHE_NAME", context),
    versioned: [...vm.runInContext("VERSIONED_STATIC_ASSETS", context)],
    entry: [...vm.runInContext("ENTRY_PATHS", context)],
    assets: [...vm.runInContext("STATIC_ASSETS", context)] };
}

test("the public website and repeated navigation never transfer an installer or cache APK parts", async () => {
  const h = harness();
  const page = readFileSync(new URL("../index.html",import.meta.url), "utf8");
  assert.doesNotMatch(page,/\.apk|masterInstaller|installAndroid|installApple/);
  assert.ok(![...h.assets,...h.versioned].some(url=>url.includes(".apk") || url.includes("/api/app-install")));
  for (let n=0;n<3;n++) {
    assert.equal(await h.dispatch("/api/app-install", {method:"POST"}),undefined);
    assert.equal(await h.dispatch("/api/app-install"),undefined);
  }
  assert.equal(h.requests.length,0);
  assert.equal(h.writes.length,0);
});

test("warm versioned files avoid network calls without changing bytes", async () => {
  const h = harness();
  const asset = h.versioned.find(url => url.startsWith("/learning-sync.js?"));
  assert.ok(asset);
  const first = await (await h.dispatch(asset)).text();
  for (let i = 0; i < 10; i++) assert.equal(await (await h.dispatch(asset)).text(), first);
  assert.equal(h.requests.length, 1);
});

test("the three shared animations load on demand and a warm navigation does not download them again", async () => {
  const h = harness();
  await h.lifecycle("install");
  assert.ok(!h.requests.some(path => path.includes("/icons/compact-v1/")));
  const start = h.requests.length;
  for (const name of ["loading_headlight","loading_backup","no-internet"]) {
    const url = "/icons/compact-v1/" + name + ".webp";
    assert.ok(h.versioned.includes(url));
    for (let i=0; i<10; i++) assert.equal((await h.dispatch(url)).status,200);
  }
  assert.equal(h.requests.length - start, 3);
  assert.equal(await h.dispatch("/icons/compact-v1/unknown.webp"), undefined);
  assert.equal(await h.dispatch("/icons/compact-v1/loading_headlight.webp",
    {headers:new Headers({Authorization:"Bearer test"})}), undefined);
});

test("new versions, explicit reloads and unversioned assets still use the network", async () => {
  const h = harness();
  const asset = h.versioned.find(url => url.startsWith("/learning-sync.js?"));
  assert.ok(asset);
  await h.dispatch(asset);
  // An unhandled event goes straight to the browser. The worker must not
  // duplicate, cache, or substitute one of those responses.
  assert.equal(await h.dispatch("/learning-sync.js?v=4-new-release"),undefined);
  assert.equal(await h.dispatch(asset, { cache: "reload" }),undefined);
  assert.equal(await h.dispatch(asset, { cache: "no-store" }),undefined);
  const icon = "/icons/figure-video-thinking.png";
  await h.dispatch(icon);
  await h.dispatch(icon);
  assert.equal(h.requests.length, 3);
});

test("API traffic bypasses the worker and HTML remains network-first", async () => {
  const h = harness();
  assert.equal(await h.dispatch("/api/getPages", { method: "POST" }), undefined);
  assert.equal(await h.dispatch("/api/quiz?action=getQuiz"), undefined);
  assert.equal(h.requests.length, 0);
  await h.dispatch("/", { mode: "navigate" });
  await h.dispatch("/", { mode: "navigate" });
  await h.dispatch("/aggiungi-spiegazioni", { mode: "navigate" });
  assert.equal(h.requests.length, 3);
});

test("Cache Storage failures never break an online versioned resource", async () => {
  const h = harness({ cacheBroken: true });
  const response = await h.dispatch(h.versioned.find(url=>url.startsWith("/learning-sync.js?")));
  assert.equal(response.status, 200);
  assert.equal(h.requests.length, 1);
});

test("new SW releases reuse unchanged versioned public files, not HTML or private responses", async () => {
  const h = harness();
  const previous = await h.caches.open("magicbook-pwa-previous");
  for (const asset of h.assets) await previous.put(asset, h.fresh(`saved:${asset}`));
  const denied = h.versioned[0];
  await previous.put(denied, new Response("private", { headers: { "Cache-Control": "private, no-store" } }));
  await h.lifecycle("install");
  assert.equal(h.requests.length, 1);
  assert.ok(h.requests.some(url => url.endsWith(denied)));
  assert.ok(!h.requests.some(url => url.endsWith("/index.html")));
  assert.equal(await (await h.caches.open(h.name)).match("/index.html"),undefined);
  assert.equal(await (await (await h.caches.open(h.name)).match(h.versioned[1])).text(), `saved:${h.versioned[1]}`);
  await h.caches.open("unrelated-feature-cache");
  await h.lifecycle("activate");
  assert.deepEqual((await h.caches.keys()).sort(), [h.name, "unrelated-feature-cache"].sort());
});

test("a fresh install only loads the entry shell and fetches each optional version when opened", async () => {
  const h = harness();
  await h.lifecycle("install");
  assert.deepEqual(h.requests.map(url => new URL(url).pathname).sort(), h.entry.sort());
  assert.ok(h.requests.length <= 14);
  for (const file of ["/magic-dictionary.js", "/master-library.js", "/src/learning-insights.js", "/quiz-video.js"]) {
    const asset = h.versioned.find(url => url.split("?")[0] === file);
    assert.ok(asset);
    await h.dispatch(asset);
    await h.dispatch(asset);
    assert.equal(h.requests.filter(url => url.endsWith(asset)).length, 1);
  }
});

test("no page, account, unknown URL, range or reload enters public storage",async()=>{
  const h=harness(), asset=h.versioned[0];
  await h.dispatch(asset);
  for(const name of ["Authorization","X-Quiz-Session","Range","Cache-Control"]) {
    assert.equal(await h.dispatch(asset,{headers:new Headers({[name]:"no-store"})}),undefined);
  }
  for(const path of ["/profilo","/api/quiz","/admin/audio","/custom.mp4",asset+"&private=1"]) {
    assert.equal(await h.dispatch(path),undefined);
  }
  for (const path of ["/profilo","/home","/admin/audio","/quiz"]) await h.dispatch(path,{mode:"navigate"});
  assert.equal(h.stores.get(h.name).size,1);
  assert.equal(h.requests.length,5);
});

test("only reusable public responses can enter storage during install or runtime",async()=>{
  for(const headers of [
    {"Cache-Control":"private"}, {"Cache-Control":"no-store"}, {"Cache-Control":"no-cache"},
    {"Vary":"Accept-Encoding, Cookie"}, {"Vary":"Authorization"}, {"Content-Type":"text/html; charset=utf-8"}
  ]){
    const h=harness({network:input=>new Response("restricted",{headers:{
      "Content-Type":String(input.url || input).includes(".css") ? "text/css" : "text/javascript", ...headers
    }})});
    await h.lifecycle("install");
    const file=h.versioned[0];
    await h.dispatch(file);await h.dispatch(file);
    assert.equal(h.requests.length,h.entry.length+2);
    assert.equal(h.stores.get(h.name).size,0);
  }
});

test("online unversioned images make no cache reads, use bare storage keys and recover offline", async () => {
  let online = true;
  const h = harness({network:() => {
    if (!online) throw Error("offline");
    return new Response("logo", {headers:{"Content-Type":"image/png"}});
  }});
  const file = "/icons/video-upload.png";
  await h.dispatch(file,{headers:new Headers({"X-Device-Id":"local-test"})});
  assert.deepEqual(h.writes,[file]);
  assert.equal(h.reads.length,0);
  online = false;
  assert.equal(await (await h.dispatch(file)).text(),"logo");
  assert.deepEqual(h.reads,[file]);
});

test("wrong file types, varying user headers and explicit revalidation cannot reuse a stored script", async () => {
  for (const headers of [{"Content-Type":"image/png"},{"Content-Type":"text/javascript","Vary":"X-Device-Id"}]) {
    const h=harness({network:()=>new Response("ignore",{headers})});
    const script=h.versioned.find(url=>url.startsWith("/learning-sync.js?"));
    await h.dispatch(script); await h.dispatch(script);
    assert.equal(h.requests.length,2);
    assert.equal(h.stores.get(h.name).size,0);
    assert.equal(await h.dispatch(script,{headers:new Headers({Pragma:"no-cache"})}),undefined);
  }
});

test("a refusal stays a refusal and a network outage never restores an old account page",async()=>{
  let online=true;
  const h=harness({network:()=>{
    if (online) return new Response("denied",{status:403});
    throw Error("offline");
  }});
  const old=await h.caches.open("magicbook-pwa-old");
  await old.put("/index.html",h.fresh("previous user"));
  const visit=()=>h.dispatch("/profilo",{mode:"navigate"});
  assert.equal((await visit()).status,403);
  online=false;
  const response=await visit();
  assert.equal(response.status,503);
  assert.equal(response.headers.get("Cache-Control"),"no-store");
  const html=await response.text();
  assert.doesNotMatch(html,/previous user/);
  assert.match(html,/Riprova/);
  const script=html.match(/<script>(.*?)<\/script>/)[1];
  assert.ok(response.headers.get("Content-Security-Policy").includes(createHash('sha256').update(script).digest('base64')));
});
