import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const html = read('index.html');

test('both Magic Book menu actions reserve icon space before loading the SVG', () => {
  const window = {};
  const document = {
    createElement(tag) {
      return {
        tag, children: [],
        append(...nodes) { this.children.push(...nodes); },
        addEventListener(type, handler) { this[type] = handler; },
        set src(url) {
          assert.deepEqual([this.width, this.height], [26, 26]);
          this.url = url;
        }
      };
    }
  };
  vm.runInNewContext(read('all-quiz-menu.js'), { window, document });
  const practice = () => {}, study = () => {};
  const group = window.MagicBookAllQuizMenu.createMagic(practice, study);
  const buttons = group.children.filter(node => node.tag === 'button');
  assert.deepEqual(buttons.map(b => b.click), [practice, study]);
  assert.deepEqual(buttons.map(b => b.children[0].url), ['/icons/do_quiz.svg', '/icons/study_quiz.svg']);
});

test('the browser quiz dialog is fully laid out without the Android home stylesheet', () => {
  const css = read('style.css');
  assert.match(html, /<link [^>]*href="\/?style\.css\?[^>]*data-mb-css="base"/);
  assert.match(html, /<template data-part-style="android">[^]*?android-home-compact\.css/);
  assert.doesNotMatch(read('android-home-compact.css'), /#quizModeOverlay .*quiz-hub-group/);
  assert.match(css, /#quizModeOverlay\) \.quiz-hub-group \.android-home-quiz-choice\s*\{[^}]*display:\s*flex/);
  assert.match(css, /#quizModeOverlay\) \.android-home-quiz-choice\s*>\s*img\s*\{[^}]*width:\s*26px;[^}]*height:\s*26px/);
  assert.match(css, /#quizModeOverlay\) \.quiz-hub-mode\s*\{[^}]*display:\s*grid/);
  assert.match(css, /#quizModeOverlay\) \.quiz-hub-options label\s*\{[^}]*display:\s*grid/);
  assert.match(read('web-study-actions.css'), /#quizModeOverlay \.web-quiz-close\s*\{[^}]*width:\s*48px;[^}]*height:\s*48px/);
});

test('quiz menu assets use matching cache keys in the document and worker', () => {
  const worker = read('service-worker.js');
  const paths = Array.from(html.matchAll(/(?:href|src)="\/?((?:style\.css|web-study-actions\.css|android-home-compact\.css|all-quiz-menu\.js)\?[^"]+)"/g), match => match[1]);
  assert.equal(paths.length, 4);
  for (const path of paths) assert.ok(worker.includes('"/' + path + '"'), path);
});
