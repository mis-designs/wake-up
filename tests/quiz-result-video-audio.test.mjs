import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const script = readFileSync(new URL("../quiz.js", import.meta.url), "utf8");
const page = readFileSync(new URL("../quiz.html", import.meta.url), "utf8");
const worker = readFileSync(new URL("../service-worker.js", import.meta.url), "utf8");

test("the passed-result video plays once with audio and settles on a static image", () => {
  assert.match(script, /function setModalVideo\(videoSrc, fallbackIconSrc, fallbackText, options = \{\}\)/u);
  assert.match(script, /const shouldMute = options\.muted === true;/u);
  assert.match(script, /const shouldLoop = options\.loop !== false;/u);
  assert.match(script, /modalResultVideo\.muted = shouldMute;\s*modalResultVideo\.volume = shouldMute \? 0 : 1;/u);
  assert.match(script, /modalResultVideo\.onended = !shouldLoop && endIconSrc[\s\S]*?setModalIcon\(endIconSrc, fallbackText\);/u);
  assert.match(
    script,
    /setModalVideo\([\s\S]*?isPassed \? RESULT_VIDEO_SOURCES\.pass : RESULT_VIDEO_SOURCES\.fail,[\s\S]*?muted:\s*!isPassed \|\| !window\.QuizWorkspace\.edgeGlow\.enabled\(\),[\s\S]*?loop:\s*!isPassed,[\s\S]*?endIconSrc:\s*isPassed \? "icons\/superato\.png" : ""/u
  );
  assert.match(script, /function setModalIcon[\s\S]*?modalIconShell\.onclick = null;[\s\S]*?removeAttribute\("role"\)/u);
});

test("the one-shot passed-result video ships with its static image", () => {
  const entry = page.match(/<script src="(quiz\.js\?[^"]+)"/u)[1];
  assert.ok(worker.includes('"/' + entry.replaceAll("&amp;", "&") + '"'));
  assert.doesNotMatch(page, /<video\b/iu);
  assert.match(script, /if \(externalAndroidQuiz \|\| !videoSrc\) \{\s*setModalIcon\(fallbackIconSrc, fallbackText\);\s*return;/u);
  assert.match(worker, /\/icons\/superato\.png/u);
});
