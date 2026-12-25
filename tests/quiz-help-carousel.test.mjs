import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../quiz.html", import.meta.url), "utf8");
const helpScript = readFileSync(new URL("../quiz-help.js", import.meta.url), "utf8");
const helpStyles = readFileSync(new URL("../quiz-help.css", import.meta.url), "utf8");
const quizScript = readFileSync(new URL("../quiz.js", import.meta.url), "utf8");
const quizStyles = readFileSync(new URL("../quiz-live.css", import.meta.url), "utf8");
const quizApi = readFileSync(new URL("../api/quiz.js", import.meta.url), "utf8");
const worker = readFileSync(new URL("../service-worker.js", import.meta.url), "utf8");

function functionSource(source, name, nextName) {
  const start = source.indexOf(`function ${name}`);
  const end = nextName ? source.indexOf(`function ${nextName}`, start + 1) : source.length;
  assert.notEqual(start, -1, `${name} must exist`);
  assert.notEqual(end, -1, `${nextName} must follow ${name}`);
  return source.slice(start, end);
}

test("translation and keywords share a single inline reader after the question",()=>{
  const question = page.indexOf('id="question"');
  const help = page.indexOf('id="quiz-help-workspace"');
  const terms = page.indexOf('id="quiz-help-words"');
  const footer = page.indexOf('<footer class="controls"');
  assert.ok(question > 0 && question < help && help < terms && terms < footer);
  assert.match(page,/id="quiz-help-translation-text"[^>]+lang="bn"/);
  assert.match(helpScript,/button.className = "keyword-word-button"/);
  assert.match(helpScript,/keyword-italian/);
  assert.match(helpScript,/keyword-bangla/);
});

test("the reader is a disclosure and leaves the answer buttons active",()=>{
  assert.match(helpScript,/workspace.setAttribute\("aria-hidden", String\(!active\)\)/);
  assert.match(helpScript,/button.setAttribute\("aria-expanded", String\(active\)\)/);
  assert.doesNotMatch(helpScript,/\.inert\s*=|setHelpFullscreen|requestFullscreen/);
  assert.match(helpScript,/event.key !== "Escape"/);
});

test("the correct-answer marker is private to signed Admin quiz sessions", () => {
  const marker = functionSource(quizScript, "updateAdminCorrectDots", "showQuestion");

  assert.match(quizApi, /const admin = access\.role === "admin";/u);
  assert.match(quizApi, /const quizWithAdminAnswers = admin \? await addAdminCorrectAnswers\(quiz\) : quiz;/u);
  assert.match(quizScript, /canSeeAnswerHints = !TRIAL_MODE && \(isAdmin \|\| data\.canSeeAnswerHints === true\) && quizBankIdentityMatches\(\)/u);
  assert.match(marker, /canSeeAnswerHints && !quizAccessErrorHandled\s*\? normalizeAnswerValue\(question\?\.admin_correct_answer\)\s*: null/u);
  assert.match(marker, /if \(correctAnswer === null \|\| optionValue !== correctAnswer\) return;/u);
  assert.match(marker, /slot\.classList\.add\("is-visible"\)/u);
  assert.match(marker, /Risposta corretta per Admin/u);
  assert.match(quizStyles, /\.admin-correct-dot-slot\s*\{\s*display:\s*none;/u);
  assert.match(quizStyles, /\.is-admin-quiz \.controls \.admin-correct-dot-slot\.is-visible\s*\{[^}]*top: calc\(100% \+ 4px\);[^}]*display: block;/u);
  assert.match(quizStyles, /\.controls \.admin-correct-dot\s*\{[^}]*min-width:\s*0;[^}]*min-height:\s*0;[^}]*width:\s*4px;[^}]*height:\s*4px;/u);
  assert.match(quizStyles, /\.admin-correct-dot--true\s*\{[\s\S]*?background:\s*#22c55e;/u);
  assert.match(quizStyles, /\.admin-correct-dot--false\s*\{[\s\S]*?background:\s*#ef4444;/u);
});

test("the bilingual card and Admin marker ship through fresh PWA assets", () => {
  for (const name of ["mystyle.css", "quiz.js", "quiz-workspace.css", "quiz-help.js", "quiz-workspace.js", "quiz-live.css", "quiz-illustrations.js"]) {
    const asset = page.match(new RegExp('(?:src|href)="(' + name.replace('.', '\\.') + '\\?v=[^"]+)"'))?.[1];
    // The browser decodes HTML ampersands before requesting the script.
    assert.ok(asset && worker.includes('"/' + asset.replaceAll("&amp;", "&") + '"'), name);
  }
});
