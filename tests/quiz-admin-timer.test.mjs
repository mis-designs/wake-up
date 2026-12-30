import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../quiz.html", import.meta.url), "utf8");
const source = readFileSync(new URL("../quiz.js", import.meta.url), "utf8");
const api = readFileSync(new URL("../api/quiz.js", import.meta.url), "utf8");
const worker = readFileSync(new URL("../service-worker.js", import.meta.url), "utf8");

function functionSource(name, nextName) {
  const start = source.indexOf(`function ${name}`);
  const end = nextName ? source.indexOf(`function ${nextName}`, start + 1):source.length;
  assert.notEqual(start, -1, `${name} must exist`);
  assert.notEqual(end, -1, `${nextName} must follow ${name}`);
  return source.slice(start, end);
}

test("Admin timer changes from the normal countdown to explicit elapsed overtime", () => {
  const formatSource = functionSource("formatTimer", "getQuizTimerPresentation");
  const presentationSource = functionSource("getQuizTimerPresentation", "parseStoredQuizSession");
  const getPresentation = Function(
    `${formatSource}\n${presentationSource}\nreturn getQuizTimerPresentation;`
  )();

  assert.deepEqual(getPresentation(1, true), {
    text: "0:01",
    ariaLabel: "Tempo rimanente",
    isOvertime: false
  });
  assert.deepEqual(getPresentation(0, true), {
    text: "+0:00",
    ariaLabel: "Tempo supplementare Admin: 0:00",
    isOvertime: true
  });
  assert.deepEqual(getPresentation(-61, true), {
    text: "+1:01",
    ariaLabel: "Tempo supplementare Admin: 1:01",
    isOvertime: true
  });
  assert.deepEqual(getPresentation(0, false), {
    text: "0:00",
    ariaLabel: "Tempo rimanente",
    isOvertime: false
  });
});

test("the header reuses digit cells across ticks and keeps the overtime sign separate", () => {
  const timer = {
    children: [], get childElementCount() { return this.children.length; },
    replaceChildren(...cells) { this.children = cells; },
    classList: {
      contains(name) { return this[name] === true; },
      toggle(name, on) { this[name] = on; }
    },
    setAttribute(name, value) { this[name] = value; }
  };
  const paint = Function("document", "time", "isAdmin",
    functionSource("formatTimer", "parseStoredQuizSession") +
    functionSource("paintQuizTimer", "getTimerExpiryCopy") + "\npaintQuizTimer();");
  const document = { getElementById: () => timer, createElement: () => ({}) };
  const tick = (time, admin = false) => {
    paint(document, time, admin);
    return timer.children.map(cell => cell.textContent).join("");
  };
  assert.equal(tick(1048), "17:28");
  const slots = timer.children;
  assert.equal(tick(671), "11:11");
  assert.equal(tick(59), "00:59");
  assert.equal(tick(0), "00:00");
  assert.equal(timer.children, slots);
  assert.equal(slots[2].className, "timer-separator");
  assert.equal(tick(0, true), "+00:00");
  assert.equal(timer.children[0].className, "timer-plus");
  assert.equal(tick(-6000, true), "+100:00");
  assert.equal(tick(1200), "20:00");
  assert.equal(timer.children[2].className, "timer-separator");
});

test("only a server-authorized Admin enters uninterrupted overtime", () => {
  const elapsed = functionSource("getElapsedQuizSeconds", "paintQuizTimer");
  const timer = functionSource("startTimer", "allAnswered");

  assert.match(api, /const admin = access\.role === "admin";/u);
  assert.match(api, /isAdmin: admin/u);
  assert.match(source, /isAdmin = QUIZBANK_MODE \? data\.canUploadAudio === true : data\.isAdmin === true;/u);
  assert.match(timer, /time <= 0 && !isAdmin/u);
  assert.match(timer, /void handleUserTimerExpiry\(\)/u);
  assert.doesNotMatch(timer, /finishQuiz/u);
  assert.match(timer, /time = cycleSeconds - elapsedCycleSeconds/u);
  assert.match(elapsed, /return elapsedSeconds;/u);
});

test("the Admin overtime timer ships in fresh quiz and PWA assets", () => {
  const script = page.match(/src="(quiz\.js\?v=[^"]+)"/u)?.[1].replaceAll("&amp;","&");
  assert.match(script, /^quiz\.js\?v=20261219-admin-dot&.*&moments=5&lite=1&voice=2$/u);
  assert.ok(worker.includes('"/'+script+'"'),"the worker must cache the exact quiz engine requested by the page");
  assert.ok(Number(worker.match(/magicbook-pwa-v(\d+)/u)?.[1]) >= 466);
});
