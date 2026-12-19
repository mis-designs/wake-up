import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const flush = () => new Promise(resolve => setImmediate(resolve));

test("each document embeds the current first frame before the application, without a network dependency", () => {
  execFileSync(process.execPath, [fileURLToPath(new URL("../scripts/build-first-paint.mjs", import.meta.url)), "--check"]);
  for (const file of ["index", "quiz", "study-quiz", "quizbank", "aula", "aggiungi-spiegazioni", "privacypolicy", "libreria-font"]) {
    const html = read(file + ".html").replace(/<template\b[^>]*>[\s\S]*?<\/template>/gu, "");
    assert.ok(html.indexOf("window.MagicPaint =") < html.indexOf('rel="stylesheet"'), file);
    assert.match(html, /<body\b[^>]*>\s*<!-- first-frame:start -->\s*<div id="mb-frame" hidden/u);
    assert.match(html, /<link\b[^>]*data-mb-css="base"/u);
    for (const [link] of html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/gu)) {
      assert.match(link, /media="print"/u, link);
      if (link.includes("font")) {
        if (/fonts\.|\/fonts\/|banglawebfonts/u.test(link)) assert.doesNotMatch(link, /data-mb-css/u);
      }
    }
    const skeleton = html.split("<!-- first-frame:start -->")[1].split("<!-- first-frame:end -->")[0];
    assert.doesNotMatch(skeleton, /\b(?:href|src)=|localStorage|accessToken|user_session/u);
  }
  assert.doesNotMatch(read("src/first-paint.js"), /document\.fonts|\.decode\(|\bfetch\(|setInterval/u);
});

function fixture(...requirements) {
  const events = {}, classes = new Set(), children = {}, storage = new Map(), timers = new Set();
  const links = [];
  let reloads = 0;
  function sheet(group) {
    return { tagName: "LINK", media: "print", sheet: null, hasAttribute: () => true,
      dataset: { mbCss: group }, cloneNode: () => sheet(group),
      replaceWith(next) { links[links.indexOf(this)] = next; } };
  }
  for (const group of requirements) links.push(sheet(group));
  const frame = {
    hidden: true, dataset: {},
    querySelector(key) { return children[key] ??= {}; }
  };
  const window = { addEventListener(name, fn) { events[name] = fn; } };
  const document = {
    currentScript: { dataset: { mbEntry: "app" } },
    getElementById: () => frame, querySelectorAll: () => links,
    addEventListener: window.addEventListener,
    documentElement: { setAttribute: name => classes.add(name), removeAttribute: name => classes.delete(name) }
  };
  vm.runInNewContext(read("src/first-paint.js"), {
    document, window, localStorage: { getItem: key => storage.get(key) },
    location: { pathname: "/login", reload() { reloads++; } },
    setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout(fn) { timers.delete(fn); },
    MutationObserver: class { observe() {} }, queueMicrotask
  });
  const api = window.MagicPaint;
  api.mounted();
  return { api, frame, events, storage, timers, links, children, classes, reloads: () => reloads,
    async finish(index, success = true) {
      const type = success ? "load" : "error";
      const target = links[index];
      if (success) target.sheet = {};
      events[type]({ type, target });
      await flush();
    } };
}

test("all required CSS must be applied, while unrelated CSS never holds up this route", async () => {
  const f = fixture("base", "login", "videos hub");
  f.api.done();
  await f.finish(1);
  assert.equal(f.frame.hidden, false);
  await f.finish(0);
  assert.equal(f.frame.hidden, true);
  assert.equal(f.timers.size, 0);
  f.api.show("hub");
  assert.equal(f.frame.hidden, false);
  f.api.show("login");
  await f.finish(2, false);
  assert.equal(f.frame.hidden, true);
  assert.equal(f.classes.size, 0);
});

test("Riprova replaces only the broken stylesheet, and a double tap cannot enqueue a second request", async () => {
  const f = fixture("base", "login");
  const [base, login] = f.links;
  await f.finish(0);
  await f.finish(1, false);
  f.api.done();
  assert.equal(f.children[".mb-recover"].hidden, false);
  f.children.button.onclick();
  const retry = f.links[1];
  f.children.button.onclick();
  assert.equal(f.links[0], base);
  assert.notEqual(retry, login);
  assert.equal(f.links[1], retry);
  await f.finish(1);
  assert.equal(f.frame.hidden, true);
  assert.equal(f.reloads(), 0);
});

test("a stale module cannot uncover a pending route or report an error over the current view", async () => {
  const f = fixture();
  f.api.done();
  let resolveFirst, rejectSecond;
  f.api.show("home", () => new Promise(resolve => { resolveFirst = resolve; }));
  await flush();
  f.api.show("chapters", () => new Promise((_, reject) => { rejectSecond = reject; }));
  resolveFirst();
  await flush();
  assert.equal(f.frame.hidden, false);
  f.api.show("viewer");
  rejectSecond();
  await flush();
  assert.equal(f.frame.hidden, true);
  assert.equal(f.timers.size, 0);
});

test("restoring a ready page keeps it intact, but a change of account hides the previous document", () => {
  const f = fixture();
  f.api.done();
  f.events.pagehide({ persisted: true });
  f.events.pageshow({ persisted: true });
  assert.equal(f.frame.hidden, true);
  assert.equal(f.timers.size, 0);
  f.events.pagehide({ persisted: true });
  f.storage.set("phone", "another");
  f.events.pageshow({ persisted: true });
  assert.equal(f.frame.hidden, false);
  assert.equal(f.reloads(), 1);
});

test("a slow sheet can finish after the deadline, even across a cached return", async () => {
  const f = fixture("base");
  f.api.done();
  f.events.pagehide({ persisted: true });
  assert.equal(f.timers.size, 0);
  f.events.pageshow({ persisted: true });
  assert.equal(f.timers.size, 1);
  [...f.timers][0]();
  assert.equal(f.children[".mb-recover"].hidden, false);
  await f.finish(0);
  assert.equal(f.frame.hidden, true);
  assert.equal(f.timers.size, 0);
});

test("motion can be disabled for the first frame and for local feedback", () => {
  for (const file of ["src/first-paint.css", "loading-ui.css"]) {
    assert.match(read(file), /prefers-reduced-motion:\s*reduce[\s\S]+animation:\s*none/u);
  }
});
