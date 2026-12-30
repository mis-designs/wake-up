import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../quiz-help.js", import.meta.url), "utf8");
const routes = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));

test("quiz help loads on demand only and the full local catalog is protected", () => {
  assert.doesNotMatch(source, /LOCAL_HELP_SOURCE|requestIdleCallback|prewarmLibrary/);
  assert.match(source, /QuizHelpRuntimeV3\.load\(question/);
  assert.ok(routes.redirects.some(r => r.source === "/data/patente/quiz-help-runtime-v2.json"));
});

test("the local runtime keeps contextual Bengali separate from the question translation", () => {
  assert.match(source, /wordIds = \[\], contextBn = ""/);
  assert.match(source, /contextBn:\s*String\(contextBn/);
  assert.doesNotMatch(source, /questionBnEasy:\s*contextBn/);
});

test("a missing synchronized translation uses the protected automatic backup", () => {
  assert.match(source, /help\?\.questionBnStandard[\s\S]*?question\.question_bd/);
  assert.match(source, /if \(!verifiedTranslation && typeof fetchBengaliAudio === "function"\)/);
  assert.match(source, /fetchBengaliAudio\(question, cacheKey, \{ requireAudio: false \}\)/);
  assert.match(source, /Traduzione automatica di backup\./);
});

test("clean Studia quiz routes rewrite to the clean static page", () => {
  assert.ok(routes.rewrites.some(route => route.source === "/studia-quiz" && route.destination === "/study-quiz"));
  assert.ok(routes.rewrites.some(route => route.source === "/studia-quiz/capitolo-:chapter" && route.destination === "/study-quiz"));
});
