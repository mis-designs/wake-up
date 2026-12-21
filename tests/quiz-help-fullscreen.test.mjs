import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const help=read('quiz-help.js'), css=read('quiz-workspace.css'), quiz=read('quiz.js'), html=read('quiz.html');

test("phone and desktop help stay in the same reading area",()=>{
  assert.equal((html.match(/id="quiz-help-workspace"/g)||[]).length,1);
  assert.match(html,/class="quiz-reading-space"[^]*id="quiz-help-workspace"[^]*<\/main>/);
  assert.doesNotMatch(help,/setHelpFullscreen|requestFullscreen|isNativeQuiz|document\.body\.append/);
  assert.match(help,/questionText.addEventListener\("keydown"[^]*"Enter", " "/);
});
test("help never reparents the question or its protected figure",()=>{
  assert.doesNotMatch(help,/figureWrap\.(?:remove|append|before)|workspace\.append\(figure/);
  assert.match(html,/figure-detail\.js/);
  assert.match(quiz,/const requestedSource = buildFigureImageUrl\(q.figure\)/);
});
test("the numbered strip and the two reading panes keep their own space on landscape tablets",()=>{
  const live=read("quiz-live.css");
  assert.match(html,/<\/header>\s*<nav id="progress"[^]*<main class="quiz-reading-space"/);
  assert.match(live,/grid-template-rows: auto auto minmax\(0, 1fr\) auto/);
  assert.match(live,/min-height: max\(min\(25dvh, 204px\), 29%\)/);
  assert.match(css,/\.translation-card-body \{[^}]*overflow-y: auto/);
  assert.doesNotMatch(live,/\.quiz-question-tool[, ]+[^}]*display: none/);
});
test("phone questions reserve the open pane before translation, with room to grow",()=>{
  const live=read("quiz-live.css");
  assert.match(live,/@media \(max-width: 767px\) and \(min-height: 481px\) \{[^{}]*\.quiz-reading-space \.question-area \{\s*min-height: 44%;\s*\}/);
  assert.match(css,/:has\(#quiz-help-workspace\[aria-hidden="false"\]\) \.question-area \{ max-height: 44%;/);
  assert.match(live,/#figure-wrap:not\(\.figure-pair\) \.figure-detail-trigger--live \{ padding: 0;/);
  assert.match(css,/#figure \{[^}]*object-fit: contain;/);
});
test("numbers scroll without a visible thumb below the title and above the only divider",()=>{
  const live=read("quiz-live.css");
  assert.match(live,/\.top-bar \{ border-bottom: 0;/);
  assert.match(css,/#progress \{[^}]*overflow-x: auto;/);
  assert.match(live,/#progress \{[^}]*border-bottom: 1px solid var\(--quiz-border\);[^}]*scrollbar-width: none;/);
  assert.match(live,/#progress::-webkit-scrollbar \{ display: none; height: 0;/);
  assert.match(quiz,/dot\.setAttribute\("aria-current", "step"\)/);
});
test("only very short windows use a shared scroll for question and help",()=>{
  assert.match(read("quiz-live.css"),/max-height: 480px\) \{\s*body\.quiz-workspace \.quiz-reading-space \{ overflow-y: auto/);
  assert.match(help,/area\.scrollHeight <= area\.clientHeight/);
  assert.doesNotMatch(help,/window\.scrollTo|scrollIntoView/);
});

test('the shared modal owner dismisses help before capturing focus for a blocking message',()=>{
  const modal=quiz.slice(quiz.indexOf('function openModal('),quiz.indexOf('function closeModal('));
  assert.ok(modal.indexOf('magicbook:quiz-help-close') < modal.indexOf('modalFocusOrigin ='));
  assert.match(help,/window.addEventListener\("pagehide", \(\) => \{ close\(\); wordAudioCache.clear\(\)/);
  assert.match(css,/@media \(prefers-reduced-motion: reduce\)[^]*?\.keyword-word-button \{ animation: none;/);
});

test('shared dialog keyboard trap includes disclosure summaries and wraps in both directions',()=>{
  const first={focus(){doc.activeElement=this;}},last={focus(){doc.activeElement=this;}};
  for(const node of [first,last]) { node.closest=()=>null;node.getClientRects=()=>[{}]; }
  const doc={activeElement:first};
  const root={querySelectorAll:()=>[first,last],contains:n=>n===first||n===last||n===root,focus(){doc.activeElement=this;}};
  const env=vm.createContext({document:doc,modalCard:root});
  const source=quiz.slice(quiz.indexOf('const MODAL_FOCUSABLE_SELECTOR'),quiz.indexOf('function resetModalState'));
  vm.runInContext(source,env);
  let prevented=0;
  const event={key:'Tab',shiftKey:true,preventDefault(){prevented++;}};
  env.trapQuizDialogFocus(event,root);assert.equal(doc.activeElement,last);
  event.shiftKey=false;env.trapQuizDialogFocus(event,root);assert.equal(doc.activeElement,first);
  assert.equal(prevented,2);
  root.querySelectorAll=()=>[];
  env.trapQuizDialogFocus(event,root);assert.equal(doc.activeElement,root);
  assert.match(source,/"summary"/);
});
