import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { LOCAL_MAGIC_BOOK_ROWS } from "../api/local-quiz-bank.mjs";
import { progressValue } from "../android-rotary-model.mjs";

const source = readFileSync(new URL("../src/learning-insights.js", import.meta.url), "utf8");
function harness(entries = []) {
  const storage = new Map([["user_session", JSON.stringify({ phone: "3310000000", deviceId: "fixture", accessToken: "fixture" })]]);
  const calls = [];
  const root = {
    localStorage: { getItem: key => storage.get(key) },
    navigator: { onLine: true },
    MagicBookLearningSync: {
      getLocalReview: () => ({ entries, storage: "localStorage" }),
      getInsightsCache: () => calls.push("cloud cache"),
      getLocalEvents: () => calls.push("queue"),
      setInsightsCache: () => calls.push("write")
    },
    fetch: () => calls.push("fetch")
  };
  vm.runInNewContext(source, { window: root, DOMException });
  return { root, storage, calls, read: root.MagicBookLearningInsights.readProgress };
}

test("Android reads unique chapter quiz coverage on device with no network or remote cache", async () => {
  const h = harness([
    { quizId: "cap1_q1", correct: false, at: 1 },
    { quizId: "cap1_q1", correct: true, at: 2 },
    { quizId: "cap2_q1", correct: false, at: 3 },
    { quizId: "exam_q1", correct: true, at: 4 }
  ]);
  for (const online of [true, false, true]) {
    h.root.navigator.onLine = online;
    const { model, cached } = await h.read({ onCached: () => assert.fail("unexpected cache") });
    assert.equal(cached, false);
    assert.equal(model.dataQuality.catalogQuizCount, LOCAL_MAGIC_BOOK_ROWS.length);
    assert.equal(progressValue(model), 200 / LOCAL_MAGIC_BOOK_ROWS.length);
    assert.equal(model.summary.activeErrors, 1);
  }
  assert.deepEqual(h.calls, []);
});

test("missing and exam-only reviews do not invent a chapter percentage", async () => {
  for (const entries of [[], [{ quizId: "exam_q1", correct: true, at: 5 }]]) {
    const h = harness(entries);
    assert.equal(progressValue((await h.read()).model), null);
    assert.deepEqual(h.calls, []);
  }
});

test("the complete chapter catalog reaches exactly 100 percent, excluding out-of-range IDs", async () => {
  const entries = [...LOCAL_MAGIC_BOOK_ROWS, { id: "cap1_q999" }]
    .map(({ id }, at) => ({ quizId: id, correct: true, at }));
  const { model } = await harness(entries).read();
  assert.equal(model.summary.quizCoveragePct, 100);
});

test("the dock refuses a missing or changing session and honours cancellation", async () => {
  const h = harness();
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(h.read({ signal: controller.signal }), { name: "AbortError" });
  h.root.MagicBookLearningSync.getLocalReview = () => { h.storage.clear(); return { entries: [] }; };
  await assert.rejects(h.read(), { name: "AbortError" });
  await assert.rejects(h.read(), /progress_auth_required/);
  assert.deepEqual(h.calls, []);
});
