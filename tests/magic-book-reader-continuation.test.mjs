import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const client = readFileSync(new URL("../script.js", import.meta.url), "utf8");

function functionSource(source, name, nextName) {
  const start = source.indexOf(`function ${name}`);
  const end = source.indexOf(`function ${nextName}`, start + 1);
  assert.notEqual(start, -1, `${name} must exist`);
  assert.notEqual(end, -1, `${nextName} must follow ${name}`);
  return source.slice(start, end);
}

const checkContinuationSource = functionSource(
  client,
  "checkMagicBookScrollLoad",
  "observeMagicBookContinuationLoader"
);

function runContinuationCheck(overrides = {}) {
  let loadCount = 0;
  const viewer = {};
  const context = {
    currentBookViewer: {
      type: "chapter",
      chapter: 21,
      page: 1,
      isLoading: false,
      hasNext: true,
      loaderInView: true,
      ...overrides
    },
    document: {
      getElementById(id) {
        return id === "viewer" ? viewer : null;
      }
    },
    loadNextMagicBookPage() {
      loadCount += 1;
    },
    shouldLoadNextMagicBookPage() {
      return false;
    }
  };

  vm.runInNewContext(`${checkContinuationSource}\ncheckMagicBookScrollLoad();`, context);
  return loadCount;
}

test("late Magic Book chapters continue when the first-page loader is visible", () => {
  for (const chapter of [21, 22, 23, 24, 25]) {
    assert.equal(runContinuationCheck({ chapter }), 1, `chapter ${chapter} should request page 2`);
  }
});

test("Magic Book continuation remains bounded by visibility and request state", () => {
  assert.equal(runContinuationCheck({ loaderInView: false }), 0);
  assert.equal(runContinuationCheck({ isLoading: true }), 0);
  assert.equal(runContinuationCheck({ hasNext: false }), 0);
  assert.equal(runContinuationCheck({ type: null }), 0);
});

function reader(respond, trial = false) {
  const calls = [], rendered = [], retries = [], logouts = [];
  const state = { type: "chapter", chapter: 1, page: 0, hasNext: true, isLoading: false };
  const pages = { querySelector: () => null, querySelectorAll: () => [], insertBefore: box => rendered.push(box),
    appendChild: panel => retries.push(panel.button) };
  const context = {
    AbortController, setTimeout, clearTimeout, currentBookViewer: state, magicBookViewerRequestId: 1,
    magicBookLoadObserver: null, isTrialBookViewer: trial, MAGIC_BOOK_API: "/api/getPages",
    isFreeTrialChapter: () => true, getTrialGuestCredentials: () => ({}),
    document: { getElementById: () => pages, createElement: () => ({
      setAttribute() {}, append(_, button) { this.button = button; }, remove() {},
      addEventListener(_, cb) { this.click = cb; }
    }) },
    window: { setTimeout: () => 1, clearTimeout() {} }, setMagicBookLoading() {}, stopViewerLoadingAnimation() {},
    checkMagicBookScrollLoad() {}, observeMagicBookContinuationLoader() {},
    createMagicBookPage: blob => blob.text(), isRevokedSessionError: code => code === "device_replaced",
    logout: (_, code) => logouts.push(code), getCurrentSessionPhone: () => "fixture", getCurrentSessionDeviceId: () => "fixture",
    getCurrentAccessToken: () => "valid", isAccessTokenUsable: () => true, ACCESS_TOKEN_REFRESH_SKEW_MS: 60000,
    validateLoginAccess: async () => { calls.push("validate"); return { success: true }; },
    persistSession() {}, updateAdminEntryVisibility() {},
    async fetch(url, options) {
      const { page } = JSON.parse(options.body);
      calls.push(Number(page));
      return respond(Number(page), options, url);
    }
  };
  const part = (from, to) => client.slice(client.indexOf(from), client.indexOf(to, client.indexOf(from)));
  vm.runInNewContext([
    part("async function ensureAccessToken(", "async function validateRestoredSession("),
    part("async function fetchMagicBookPage(", "function getMagicBookAccessErrorMessage("),
    part("async function loadNextMagicBookPage(", "async function openMagicBookPages(")
  ].join("\n"), context);
  return { calls, rendered, retries, logouts, state, load: context.loadNextMagicBookPage, leave: context.cleanupMagicBookViewer };
}
const jpeg = page => new Response(String(page), { headers: { "Content-Type": "image/jpeg" } });

test("first page and mid-chapter failures pause until retry, preserving rendered pages", async () => {
  for (const trial of [false, true]) {
    let failure = true;
    const h = reader(page => failure ? new Response("", { status: 503 }) : jpeg(page), trial);
    for (let page = 1; page <= 2; page++) {
      failure = true;
      await h.load();
      await h.load();
      assert.equal(h.retries.length, page);
      assert.equal(h.rendered.length, page - 1);
      failure = false;
      h.retries.at(-1).click();
      await new Promise(setImmediate);
    }
    assert.deepEqual(h.calls, [1, 1, 2, 2]);
    assert.deepEqual(h.rendered, ["1", "2"]);
  }
});

test("ten pages reuse a valid access token, then a confirmed end stops loading", async () => {
  const h = reader(page => page <= 10 ? jpeg(page) : Response.json({ error: "not_found" }, { status: 404 }));
  for (let n = 0; n < 13; n++) await h.load();
  assert.deepEqual(h.calls, Array.from({length: 11}, (_, i) => i + 1));
  assert.equal(h.rendered.length, 10);
  assert.equal(h.retries.length, 0);
});

test("expiry renews only once, while revoked devices never retry", async () => {
  const h = reader(() => Response.json({ error: "token_expired" }, { status: 401 }));
  await h.load();
  assert.deepEqual(h.calls, [1, "validate", 1]);
  assert.equal(h.retries.length, 1);
  const rejected = reader(() => Response.json({ error: "device_replaced" }, { status: 403 }));
  await rejected.load();
  assert.deepEqual(rejected.logouts, ["device_replaced"]);
  assert.equal(rejected.retries.length, 0);
});

test("leaving aborts the pending page and cannot paint a retry in another chapter", async () => {
  const h = reader((page, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("cancelled")), {once: true});
  }));
  const pending = h.load();
  await new Promise(setImmediate);
  h.leave();
  await pending;
  assert.deepEqual(h.calls, [1]);
  assert.equal(h.retries.length, 0);
});

test("Success Book stops at the last page and retries missing content before the end", async () => {
  const h = reader((page,options) => {
    assert.equal(JSON.parse(options.body).book, "successbook");
    if (page === 2 && h.calls.length === 2) return Response.json({error:"not_found"}, {status:404});
    return new Response(String(page), {headers:{"Content-Type":"image/jpeg","X-Book-Last-Page":page === 2 ? "1" : "0"}});
  });
  h.state.book = "successbook";
  await h.load();
  await h.load();
  assert.equal(h.retries.length, 1);
  h.state.hasNext = true;
  await h.load();
  await h.load();
  assert.deepEqual(h.calls, [1,2,2]);
  assert.deepEqual(h.rendered, ["1","2"]);
  assert.equal(h.state.hasNext, false);
});
