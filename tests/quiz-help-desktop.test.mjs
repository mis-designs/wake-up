import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const desktop = read('quiz-help-desktop.js'), html = read('quiz.html');

test('desktop presents the original translation and keywords inside the question workspace', () => {
  assert.match(desktop, /translationBody.append\(translation, status\)/);
  assert.match(desktop, /wordBody.append\(words, detail, context\)/);
  assert.match(desktop, /content.appendChild\(columns\)/);
  assert.doesNotMatch(desktop, /document.body.appendChild|fetch\(|new Audio|localStorage|setPointerCapture/);
  assert.match(html, /id="quiz-help-inline-bn" lang="bn"/);
  assert.match(html, /id="quiz-help-inline-words">Keywords/);
});

test('native stays on its own reader and smaller viewports recover the original nodes', () => {
  assert.match(read('quiz-help.js'), /const desktopHelp = !isNativeQuiz/);
  assert.match(desktop, /originalNodes.forEach\(node => content.appendChild\(node\)\)/);
  assert.match(desktop, /media.addEventListener\("change", onChange\)/);
});

test('the offline worker caches exactly the help assets referenced by the quiz', () => {
  const worker = read('service-worker.js');
  const assets = [...html.matchAll(/(?:src|href)="(quiz-help(?:-desktop)?\.(?:js|css)\?v=[^"]+)"/g)];
  assert.equal(assets.length, 3);
  for (const [, asset] of assets) assert.ok(worker.includes('"/' + asset + '"'), asset);
});
