import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const html=read("quiz.html"), css=read("quiz-workspace.css");
test("wide layouts place translation and keywords side by side below the question",()=>{
  assert.match(css,/\.translation-carousel-track \{ grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/);
  assert.match(css,/\.translation-card-body \{[^}]*overflow-y: auto/);
  assert.equal((html.match(/id="quiz-help-translation-text"/g)||[]).length,1);
  assert.equal((html.match(/id="quiz-help-words"/g)||[]).length,1);
});
test("narrow layouts stack the same two panels without a separate adapter",()=>{
  assert.match(css,/@media \(max-width: 767px\) \{\s*body.quiz-workspace .translation-carousel-track \{ grid-template-columns: minmax\(0, 1fr\);/);
  assert.doesNotMatch(html,/quiz-help-desktop\.js/);
});
test("the offline worker caches every reading script and stylesheet referenced by the quiz",()=>{
  const worker=read("service-worker.js");
  const assets=[...html.matchAll(/(?:src|href)="(quiz(?:-help|-workspace|-illustrations|-surface|-live)?\.(?:js|css)\?v=[^"]+)"/g)];
  assert.equal(assets.length,7);
  for(const [,asset] of assets) assert.ok(worker.includes('"/'+asset.replaceAll("&amp;","&")+'"'),asset);
});
