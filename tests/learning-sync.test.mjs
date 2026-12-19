import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../learning-sync.js", import.meta.url), "utf8");
const quizSource = readFileSync(new URL("../quiz.js", import.meta.url), "utf8");
const quizPage = readFileSync(new URL("../quiz.html", import.meta.url), "utf8");
const homePage = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const studyPage = readFileSync(new URL("../study-quiz.html", import.meta.url), "utf8");
const serviceWorker = readFileSync(new URL("../service-worker.js", import.meta.url), "utf8");

function loadLearningSyncRuntime() {
  const scheduled = [];
  const listeners = new Map();
  let uuid = 0;
  const localValues = new Map();
  const document = {
    readyState: "loading",
    visibilityState: "visible",
    addEventListener(name, callback) { listeners.set(`document:${name}`, callback); },
    removeEventListener(name, callback) { if (listeners.get(`document:${name}`) === callback) listeners.delete(`document:${name}`); }
  };
  const window = {
    crypto: {
      randomUUID() {
        uuid += 1;
        return `00000000-0000-4000-8000-${String(uuid).padStart(12, "0")}`;
      }
    },
    document,
    get indexedDB() { assert.fail("touched previous outbox"); },
    location: { hostname: "example.test" },
    localStorage: {
      getItem(key) { return localValues.get(key) ?? null; },
      setItem(key, value) { localValues.set(key, String(value)); }
    },
    navigator: { onLine: true },
    setTimeout(callback, delay) {
      scheduled.push({ callback, delay });
      return scheduled.length;
    },
    clearTimeout(id) { if (scheduled[id - 1]) scheduled[id - 1].cancelled = true; },
    addEventListener(name, callback) { listeners.set(`window:${name}`, callback); },
    removeEventListener(name, callback) { if (listeners.get(`window:${name}`) === callback) listeners.delete(`window:${name}`); },
    dispatchEvent() {},
    fetch: () => assert.fail("unexpected background upload")
  };
  const context = vm.createContext({
    AbortController,
    Array,
    CustomEvent: class CustomEvent { constructor(name, options) { this.type = name; this.detail = options?.detail; } },
    Date,
    Error,
    JSON,
    Map,
    Math,
    Number,
    Object,
    Promise,
    Set,
    String,
    Uint8Array,
    console,
    globalThis: window,
    window
  });
  vm.runInContext(source, context, { filename: "learning-sync.js" });
  return { window, scheduled, listeners, api: window.MagicBookLearningSync };
}

test("home, quiz, study and worker all use the same device-only review", () => {
  for (const page of [homePage, quizPage, studyPage, serviceWorker]) {
    assert.match(page, /learning-sync\.js\?v=8-device-only/u);
  }
  assert.doesNotMatch(quizSource, /queueLearningAnswer|enqueueAnswer|learningQuestionVisibleAt|response_time_ms/);
  assert.match(quizSource, /saveLocalReview/);
  assert.doesNotMatch(source, /fetch\(|sendBeacon|\/api\/learning-|indexedDB/);
});

test("no page listeners or retries, including calls from a cached quiz", async () => {
  const h = loadLearningSyncRuntime();
  assert.equal(h.api.deviceOnly, true);
  assert.equal(await h.api.enqueueAnswer({ quiz_id: "cap1_q1" }), false);
  assert.equal(await h.api.enqueueStudyActivity({}), false);
  assert.equal(await h.api.flush(), false);
  assert.equal(h.api.getLocalReview().entries.length, 0);
  assert.equal(h.scheduled.length, 0);
  assert.equal(h.listeners.size, 0);
});

test("upgrading disposes a previous scheduler once and does not create a replacement", () => {
  const h = loadLearningSyncRuntime();
  let disposed = 0;
  h.window.MagicBookLearningSync = { dispose() { disposed++; } };
  vm.runInNewContext(source, { window: h.window });
  const api = h.window.MagicBookLearningSync;
  vm.runInNewContext(source, { window: h.window });
  assert.equal(h.window.MagicBookLearningSync, api);
  assert.equal(disposed, 1);
  assert.equal(h.scheduled.length, 0);
  assert.equal(h.listeners.size, 0);
  assert.notEqual(api.generateEventId("ses"), api.generateEventId("ses"));
});
