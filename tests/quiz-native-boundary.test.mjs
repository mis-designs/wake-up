import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

test('every focused Quiz layout selector requires the installed Android marker', () => {
  for (const name of ['mystyle.css', 'audio-player-ui.css']) {
    const rules = read(name).matchAll(/([^{}]+)\{/g);
    let checked = 0;
    for (const [_, selectorText] of rules) {
      if (!selectorText.includes('.quiz-page.quiz-focus')) continue;
      const selectors = selectorText.replace(/\/\*[\s\S]*?\*\//g, '').trim();
      assert.match(selectors, /^html\.android-webview /, name + ': ' + selectors);
      assert.doesNotMatch(selectors, /,\s*(?:body)?\.quiz-page\.quiz-focus/, name);
      checked++;
    }
    assert.ok(checked >= 10, name + ' must retain the gated native rules');
  }
  assert.match(read('mystyle.css'), /html:not\(\.android-webview\) \.selected,\s*body:not\(\.quiz-focus\) \.selected/);
});

test("both reader headers provide the same accessible close action",()=>{
  const html=read("quiz.html"), js=read("quiz-help.js");
  const buttons=html.match(/<button class="translation-card-close"[^>]+>/g);
  assert.equal(buttons.length,2);
  for (const button of buttons){
    assert.match(button,/data-help-close/);
    assert.match(button,/aria-label="[^"]+"/);
  }
  assert.match(js,/querySelectorAll\("\[data-help-close\]"\)[^]*?stopAllAudio\(\);[^]*?close\(\);/);
  assert.match(js,/addEventListener\("magicbook:quiz-help-close", close\)/);
});
