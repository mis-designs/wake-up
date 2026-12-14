import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {quizAudioCatalog} from "../api/quiz-audio-catalog.mjs";

const source = readFileSync(new URL("../study-quiz.js", import.meta.url), "utf8");
const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const row = quizAudioCatalog.rows.find(q => q.id === "cap11_q1");
const recording = () => new Response("recording", {headers: {"Content-Type": "audio/mpeg"}});
const signed = () => Response.json({ audioUrl: "https://audio.invalid/recording", durationMs: 2000 });

function player(responses, failures = []) {
  const calls = [], notices = [], players = [], urls = new Map(), timers = new Map();
  let serial = 0;
  const element = () => {
    const classes = new Set();
    return {dataset: {}, setAttribute() {}, removeAttribute() {}, style: {setProperty() {}},
      classList: {add: name => classes.add(name), remove: name => classes.delete(name),
        toggle: (name, on) => on ? classes.add(name) : classes.delete(name), contains: name => classes.has(name)}};
  };
  const controls = {key: "explanation:" + row.id, speedValue: 1, play: element(), progress: element(),
    artwork: element(), root: element(), surface: element()};
  class Audio extends EventTarget {
    constructor(url) { super(); this.url = url; this.paused = true; players.push(this); }
    removeAttribute() {}
    load() {}
    pause() { this.paused = true; }
    async play() {
      const error = failures.shift();
      if (error === "stall") return new Promise(() => {});
      if (error === "media") this.dispatchEvent(new Event("error"));
      if (error) throw new DOMException("Playback failed", error === "media" ? "NotSupportedError" : error);
      this.paused = false;
      this.dispatchEvent(new Event("play"));
    }
  }
  const ctx = vm.createContext({
    Audio, AbortController, DOMException, API: "/api/quiz", allStudy: false, TRIAL_MODE: false, QUIZBANK_MODE: false,
    session: {}, authHeaders: () => ({}), clearSessionAndExit() {}, saveAccessToken() {}, studyVideoIdentity: () => "fixture",
    requestAnimationFrame: () => 1, cancelAnimationFrame() {}, document: {hidden: false}, navigator: {onLine: true},
    showToast: msg => {notices.push(msg); return () => notices.pop();},
    URL: {createObjectURL(blob) { const url = "blob:" + (++serial); urls.set(url,blob); return url; }, revokeObjectURL: url => urls.delete(url)},
    window: {setTimeout(fn) { timers.set(++serial,fn); return serial; }, clearTimeout: id => timers.delete(id)},
    async fetch(url, opts) {
      const body = opts.body && JSON.parse(opts.body);
      if (body) assert.equal(body.questionId, row.id);
      calls.push(body?.action || "object");
      return responses.shift()(opts.signal);
    },
    activePlayback: null, activeTtsPlayback: null, audioFocus: null, pendingExplanation: null, explanationRequestId: 0,
    STUDY_AUDIO_REQUEST_TIMEOUT_MS: 12000, STUDY_AUDIO_STATUS_MAX_ENTRIES: 128, STUDY_AUDIO_STATUS_TTL_MS: 300000,
    audioStatusCache: new Map()
  });
  vm.runInContext([
    section("  async function readApiResponse(", "  function quizApiAction("),
    section("  function explanationDuration(", "  function beginStudyTts("),
    section("  function createTimedAudioRequest(", "  function cancelPendingAudioStatus("),
    section("  async function playExplanation(", "  function filterQuestions(")
  ].join("\n"), ctx);
  return {ctx, controls, calls, players, notices, urls, timers, click: () => ctx.playExplanation(row, controls)};
}

const fallbackCalls = ["getQuizAudioBlob", "getQuizAudioPlayback", "object"];
test("chapter 11: recover an unreadable first response once, including a media error before play rejects", async () => {
  for (const failure of ["media", "NotSupportedError"]) {
    const p = player([recording, signed, recording], [failure]);
    await p.click();
    assert.deepEqual(p.calls, fallbackCalls);
    assert.equal(p.players.at(-1).paused, false);
    assert.equal(p.urls.size, 1);
    assert.deepEqual(p.notices, []);
    assert.equal(p.timers.size, 0);
    p.ctx.disposeExplanationPlayback();
    assert.equal(p.urls.size, 0);
  }
});

test("an HTML error served as HTTP 200 is never played or marked ready", async () => {
  const html = () => new Response("<html>error</html>", {headers: {"Content-Type": "text/html"}});
  const p = player([html, signed, html, recording]);
  await p.click();
  assert.deepEqual(p.calls, fallbackCalls);
  assert.equal(p.players.length, 0);
  assert.equal(p.ctx.audioStatusCache.size, 0);
  assert.equal(p.notices.length, 1);
  assert.equal(p.controls.play.disabled, false);
  await p.click();
  assert.equal(p.players.at(-1).paused, false);
  assert.equal(p.controls.root.classList.contains("is-error"), false);
  assert.equal(p.notices.length, 0);
  assert.notEqual(p.controls.root.dataset.audioState, "retry");
  assert.equal(p.calls.length, 4);
});

test("activation restrictions keep the downloaded file for a fresh tap without more requests", async () => {
  const p = player([recording], ["NotAllowedError"]);
  await p.click();
  assert.equal(p.urls.size, 1);
  assert.match(p.notices[0], /Audio pronto/);
  await p.click();
  assert.deepEqual(p.calls, ["getQuizAudioBlob"]);
  assert.equal(p.players[0].paused, false);
  assert.equal(p.players.length, 1);
});

test("if both copies fail to decode, stop after one fallback and release both URLs", async () => {
  const p = player([recording, signed, recording], ["media", "media"]);
  await p.click();
  assert.deepEqual(p.calls, fallbackCalls);
  assert.equal(p.urls.size, 0);
  assert.equal(p.timers.size, 0);
  assert.equal(p.notices.length, 1);
  assert.equal(p.controls.play.disabled, false);
  assert.equal(p.ctx.activePlayback, null);
});

test("a stalled play cannot lock the player or restart after the learner leaves", async () => {
  for (const leave of [true, false]) {
    const p = player([recording, signed, recording], ["stall"]);
    const loading = p.click();
    await new Promise(setImmediate);
    assert.equal(p.controls.play.disabled, true);
    assert.equal(p.timers.size, 1);
    if (leave) p.ctx.cancelPendingExplanation();
    else [...p.timers.values()][0]();
    await loading;
    assert.equal(p.controls.play.disabled, false);
    assert.equal(p.timers.size, 0);
    assert.equal(p.players[0].paused, true);
    assert.deepEqual(p.calls, leave ? ["getQuizAudioBlob"] : fallbackCalls);
    assert.equal(p.urls.size, leave ? 0 : 1);
    assert.deepEqual(p.notices, []);
  }
});

test("deadline covers the response body and distinguishes a timeout from leaving the chapter", async () => {
  const stalled = signal => ({
    ok: true, headers: new Headers(),
    blob: () => new Promise((_, reject) => signal.addEventListener("abort",
      () => reject(new DOMException("body cancelled", "AbortError")), {once: true}))
  });
  for (const step of ["first", "signed", "leave"]) {
    const p = player([step === "first" ? stalled : () => new Response("", {status: 503}), signed,
      step === "first" ? recording : stalled]);
    const loading = p.click();
    await new Promise(setImmediate);
    assert.equal(p.timers.size, 1, "keep deadline until the last byte");
    if (step === "leave") p.ctx.cancelPendingExplanation();
    else [...p.timers.values()][0]();
    await loading;
    assert.deepEqual(p.calls, fallbackCalls);
    assert.equal(p.players.length, Number(step === "first"));
    assert.equal(p.notices.length, Number(step === "signed"));
    assert.equal(p.controls.play.disabled, false);
    assert.equal(p.timers.size, 0);
  }
});

test("an access denial or a review hold cannot trigger a second request", async () => {
  for (const [status, error] of [[401, "unauthorized"], [403, "expired"], [409, "quiz_audio_requires_review"]]) {
    const p = player([() => Response.json({error}, {status})]);
    await p.click();
    assert.deepEqual(p.calls, ["getQuizAudioBlob"]);
    assert.equal(p.urls.size, 0);
  }
});

test("chapter 11: transient signing failure can recover within three reads, never poll or continue after cancellation", async () => {
  const unavailable = () => Response.json({error: "temporary"}, {status: 503});
  for (const step of ["success", "permanent", "leave", "offline"]) {
    const p = player([unavailable, unavailable, step === "success" ? recording : unavailable]);
    if (step === "offline") p.ctx.navigator.onLine = false;
    const loading = p.click();
    await new Promise(setImmediate);
    assert.deepEqual(p.calls, fallbackCalls.slice(0, 2));
    if (step === "leave") p.ctx.cancelPendingExplanation();
    else if (step !== "offline") {
      const [[id, fn]] = p.timers;
      p.timers.delete(id);
      fn();
    }
    await loading;
    assert.equal(p.timers.size, 0);
    assert.equal(p.calls.length, ["leave","offline"].includes(step) ? 2 : 3);
    assert.equal(p.players.length, Number(step === "success"));
    assert.equal(p.notices.length, Number(["permanent","offline"].includes(step)));
  }
});
