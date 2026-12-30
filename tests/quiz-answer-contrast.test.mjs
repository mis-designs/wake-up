import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const styles = readFileSync(new URL("../mystyle.css", import.meta.url), "utf8");
const page = readFileSync(new URL("../quiz.html", import.meta.url), "utf8");
const worker = readFileSync(new URL("../service-worker.js", import.meta.url), "utf8");
const live = readFileSync(new URL("../quiz-live.css", import.meta.url), "utf8");
const study = readFileSync(new URL("../study-quiz.js", import.meta.url), "utf8");

test("selected answer labels use dark text on the bright accent background", () => {
  assert.match(
    styles,
    /#vero\.selected \.answer-label,\s*#falso\.selected \.answer-label\s*\{\s*color:\s*var\(--color-dark\);/u
  );
});

test("the live buttons use the same V and F as the study list with accessible text fallback", () => {
  for (const [id, label, value, icon] of [
    ["vero", "Vero", 1, "/icons/topic-vero.webp"],
    ["falso", "Falso", 0, "/icons/topic-falso.webp?v=2"]
  ]) {
    const button = page.split(`<button id="${id}"`)[1].split("</button>")[0];
    assert.ok(button.includes(`aria-label="${label}"`));
    assert.ok(button.includes(`onclick="answer(${value})"`));
    assert.ok(button.includes(`src="${icon}"`));
    assert.match(button, /hidden onload="this\.hidden=false"/);
    assert.ok(button.includes(`>${label}</span>`));
    assert.ok(study.includes(icon));
    assert.ok(worker.includes(`"${icon}"`));
  }
  assert.match(live, /html:not\(\.quiz-english-mode\) \.quiz-verdict:not\(\[hidden\]\) \+ \.answer-label\s*\{\s*display: none;/);
});

test("live V and F sit together after translation, before Next, and share a neutral filter in both themes", () => {
  const dock = page.split('<footer class="controls"')[1].split('</footer>')[0];
  const buttons = [...dock.matchAll(/<button id="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(buttons.slice(0, 3), ['prev-btn', 'quiz-italian-audio', 'bangla-audio-btn']);
  assert.deepEqual(buttons.slice(-4), ['quiz-help-toggle', 'vero', 'falso', 'next-btn']);
  assert.match(live, /:is\(#vero,#falso\) \.quiz-verdict\s*\{[^}]*filter: var\(--answer-filter\)/u);
  assert.equal((live.match(/--answer-filter: brightness\(0\) invert\(\d+%\)/g) || []).length, 2);
  assert.match(live, /\.answer-wrapper\[data-answer-value="1"\] \{ grid-column: 4;/);
  assert.match(live, /\.answer-wrapper\[data-answer-value="0"\] \{ grid-column: 5;/);
});

test("the worker caches the active answer styles with the same URLs as the quiz", () => {
  for (const name of ["mystyle.css", "quiz-live.css"]) {
    const url = page.match(/href="[^"]+\.css\?v=[^"]+"/g).find(link => link.startsWith(`href="${name}?`)).split('"')[1];
    assert.ok(worker.includes(`"/${url}"`));
  }
});
