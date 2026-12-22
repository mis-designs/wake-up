import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const html = read('index.html');

function loadMenu({ motion = true, navigate = () => {} } = {}) {
  const window = {
    MagicBookChapterArt: { coverImage: () => ({}) },
    MagicQuizPreferences: { enabled: name => name !== 'animations' || motion }
  };
  const document = {
    createElement(tag) {
      return {
        tag, children: [],
        append(...nodes) { this.children.push(...nodes); },
        get childElementCount() { return this.children.length; },
        setAttribute(name, value) { this[name] = value; },
        removeAttribute(name) { delete this[name]; },
        addEventListener(type, handler) { this[type] = handler; },
        set src(url) {
          assert.deepEqual([this.width, this.height], [26, 26]);
          this.url = url;
        }
      };
    }
  };
  vm.runInNewContext(read('all-quiz-menu.js'), { window, document, URLSearchParams, location: {assign: navigate} });
  return window.MagicBookAllQuizMenu;
}

test('both Magic Book menu actions reserve icon space before loading the SVG', () => {
  const practice = () => {}, study = () => {};
  const group = loadMenu().createMagic(practice, study);
  const buttons = group.children.filter(node => node.tag === 'button');
  assert.deepEqual(buttons.map(b => b.click), [practice, study]);
  assert.deepEqual(buttons.map(b => b.children[0].url), ['/icons/do_quiz.svg', '/icons/study_quiz.svg']);
});

test('the two quiz groups keep their names and have distinct Bangla explanations', () => {
  const menu = loadMenu();
  for (const [group, name, translation] of [
    [menu.createMagic(), 'Magic Book', 'সবচেয়ে বেশি ভুল হওয়া কুইজ'],
    [menu.create([]), 'All Quiz', 'সমস্ত কুইজ']
  ]) {
    const [legend] = group.children;
    assert.equal(legend.tag, 'legend');
    const [label, meaning] = legend.children[0].children;
    assert.equal(label.textContent, name);
    assert.equal(meaning.lang, 'bn');
    assert.equal(meaning.textContent, translation);
  }
});

test('the floating start button signals readiness once, respects preferences and preserves access and chapter order', () => {
  for (const motion of [true, false]) {
    const urls = [];
    let allowed = false;
    const menu = loadMenu({ motion, navigate: url => urls.push(url) });
    const chapters = menu.create(['One', 'Two'], () => allowed).children.at(-1);
    const [, options, dock] = chapters.children;
    const [count, start] = dock.children[0].children;
    assert.equal(count.role, 'status');
    assert.equal(start.disabled, true);
    assert.equal(count.textContent, '0 capitoli');
    chapters.open = true;
    chapters.toggle();
    const select = (index, checked) => {
      const box = options.children[index].children[0];
      box.checked = checked;
      box.onchange();
    };
    select(1, true);
    assert.equal(start.disabled, false);
    assert.equal(count.textContent, '1 capitolo');
    assert.equal('data-ready-motion' in start, motion);
    start.animationend();
    select(0, true);
    assert.equal(count.textContent, '2 capitoli');
    assert.ok(!('data-ready-motion' in start));
    start.onclick();
    assert.deepEqual(urls, []);
    allowed = true;
    start.onclick();
    assert.deepEqual(urls, ['/quiz?source=all&chapters=1%2C2']);
    select(1, false);
    select(0, false);
    assert.equal(start.disabled, true);
    select(0, true);
    assert.equal('data-ready-motion' in start, motion);
  }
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
