import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const page = read("index.html");
const app = read("script.js");
const start = page.replace(/<template\b[^>]*>[\s\S]*?<\/template>/gu, "");

test("the public entry never loads study, dictionary, admin or media scripts synchronously", () => {
  assert.doesNotMatch(start, /(?:master-library|magic-dictionary|web-study-actions|study-chapter-art|quiz-video|video-gallery|learning-insights|admin-panel)\.(?:js|css)/u);
  const css = [...start.matchAll(/<link [^>]+data-start-css[^>]*>/gu)];
  assert.equal(css.length, 1);
  assert.match(start, /href="\/android-app-theme\.css\?v=/u, "the shared login needs palette tokens on the web too");
  assert.match(css[0][0], /href="style\.css\?v=/u);
  assert.doesNotMatch(read("style.css"), /^\s*@import\b/mu);
  for (const [link] of start.matchAll(/<link [^>]+rel="stylesheet"[^>]*>/gu)) {
    assert.match(link, /media="print"/u);
  }
  for (const [script] of start.matchAll(/<script [^>]*src="[^"]+"[^>]*>/gu)) {
    assert.match(script, /\b(?:async|defer)\b/u);
  }
});

test("entry failure before body parsing gives a retry, late success dismisses it", () => {
  const retry = { hidden: true };
  const panel = { dataset: {}, querySelector: key => key === ".mb-recover" ? retry : {} };
  let timeout;
  const window = { addEventListener() {} };
  vm.runInNewContext(page.match(/window\.MagicPaint = [\s\S]*?\n<\/script>/u)[0].split("</script>")[0], {
    window, location: { pathname: "/login" }, MutationObserver: class { observe() {} },
    document: {
      currentScript: { dataset: { mbEntry: "app" } },
      documentElement: { setAttribute() {}, removeAttribute() {} },
      getElementById: () => panel, addEventListener() {}, querySelectorAll: () => []
    },
    setTimeout: fn => { timeout = fn; }, clearTimeout() {}
  });
  timeout();
  window.MagicPaint.mounted();
  assert.equal(panel.hidden, false);
  assert.equal(retry.hidden, false);
  window.MagicPaint.done();
  assert.equal(panel.hidden, true);
});

function features(native = false, overrides = {}) {
  const requests = [];
  const parts = new Map();
  for (const [,name,after,body] of page.matchAll(/<template id="part-([^"]+)"(?: data-after="([^"]+)")?>([\s\S]*?)<\/template>/gu)) {
    const scripts = [...body.matchAll(/<script [^>]*src="([^"]+)"/gu)].map(([,url]) =>
      ({tagName:"SCRIPT", getAttribute: () => url}));
    parts.set("part-" + name, {dataset:{after}, content:{querySelectorAll: () => scripts}});
  }
  const location = new URL("https://fixture.invalid/");
  const document = {
    baseURI:location.href, documentElement:{classList:{contains: () => native}},
    getElementById:name => parts.get(name), querySelectorAll:() => [],
    createElement:() => ({remove(){}}), head:{appendChild(node){requests.push(node);}}
  };
  const window = new EventTarget();
  vm.runInNewContext(app.slice(app.indexOf("window.MagicFeatures ="), app.indexOf("async function startMagicBook")), {
    window, document, URL, location, currentScreen:"home", ...overrides
  });
  return {api:window.MagicFeatures, requests, window, document};
}

test("the web shelf requests the flat cover only when present and reuses it on return", () => {
  const {window, document} = features();
  const loads = [];
  const cover = {dataset:{src:"quiz-cover.webp"}, set src(value){ loads.push(value); }};
  let visible = false;
  document.querySelector = selector => {
    assert.match(selector, /\.phone-books .*:not\(\[src\]\)/);
    return visible && !loads.length ? cover : null;
  };
  const syncShelf = () => window.dispatchEvent(new Event("magicbook:library-preview"));
  syncShelf();
  assert.deepEqual(loads, []);
  visible = true;
  syncShelf();
  syncShelf();
  assert.deepEqual(loads, [cover.dataset.src]);
});

const tick = () => new Promise(resolve => setImmediate(resolve));
test("late admin validation waits for the Reels layout, shares its request and rechecks access", async () => {
  let allowed = false, mounts = 0;
  const {window, document, api, requests} = features(false, {
    getCurrentSessionPhone: () => 'member',
    getCurrentAccessToken: () => 'fixture',
    createReelsEntry: () => { mounts++; return () => {}; }
  });
  window.AccountRole = {status: () => allowed ? {studyPrincipal:'admin'} : {}};
  const href = page.match(/data-part-style="reels"><link rel="stylesheet" href="([^"]+)"/)[1];
  assert.ok(read("service-worker.js").includes('"'+href+'"'));
  document.querySelectorAll = selector => selector === 'template[data-part-style="reels"]'
    ? [{content:{firstElementChild:{tagName:"LINK",getAttribute:()=>href}},before:node=>requests.push(node)}] : [];
  api.admin();
  assert.equal(requests.length, 0);
  allowed = true;
  api.admin();
  api.admin();
  assert.equal(requests.length, 1);
  assert.equal(mounts, 0);
  requests[0].onerror();
  await tick();
  assert.equal(mounts, 0);
  api.admin();
  assert.equal(requests.length, 2);
  allowed = false;
  requests[1].onload();
  await tick();
  assert.equal(mounts, 0);
  allowed = true;
  api.admin();
  await tick();
  assert.equal(mounts, 1);
  assert.equal(requests.length, 2);
});

for (const name of ["web", "android"]) {
  test(name + " loads the shared menu first, shares simultaneous requests and retries only a failed file", async () => {
    const {api,requests} = features(name === "android");
    api.optional(name);
    api.optional(name);
    await tick();
    assert.equal(requests.length, 1);
    assert.match(requests[0].src, /study-chapter-art\.js/u);
    requests[0].onload();
    await tick();
    assert.equal(requests.length, 2);
    assert.match(requests[1].src, /all-quiz-menu\.js/u);
    requests[1].onerror();
    await tick();
    assert.equal(requests.length, 2);
    api.optional(name);
    await tick();
    assert.equal(requests[2].src, requests[1].src);
    requests[2].onload();
    await tick();
    assert.equal(requests.length, 4);
    assert.match(requests[3].src, name === "web" ? /web-study-actions\.js/u : /android-mode-screens\.js/u);
  });
}
