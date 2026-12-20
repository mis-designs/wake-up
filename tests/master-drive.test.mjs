import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { startQuiz, startReader, startHome } from '../master-drive.mjs';

const file = name => readFileSync(new URL('../' + name, import.meta.url));
test('effects alone never mount master features and expire on account or device change', async t => {
  const win = globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  const request = new AbortController();
  t.after(() => {
    request.abort();
    delete globalThis.window;
    delete globalThis.document;
  });
  const admin = { studyPrincipal: JSON.stringify(['account','device','admin','revision']), expires: Date.now()+60000 };
  win.AccountRole = {status:token=>token==='admin' ? admin : {}};
  let token = 'admin';
  const options = { quizMoments:true, token, currentToken:()=>token, identity:()=>'account:device', signal:request.signal };
  assert.equal(await startHome(options), undefined);
  assert.equal(await startQuiz({...options,quizMoments:false}), undefined);
  assert.equal(await startQuiz({...options,approval:true}), undefined);
  assert.equal(await startReader({...options,identity:()=>'account:another'}), undefined);
  assert.equal(await startQuiz({...options,token:'student'}), undefined);
  const quiz = await startQuiz(options, ()=>assert.fail('master results installed'));
  const reader = await startReader(options, {});
  assert.ok(quiz.active() && reader.active());
  assert.equal(quiz.sceneFor('Animali selvatici'), 'deer');
  assert.equal(reader.sceneFor('Animali domestici'), 'pasture');
  token = 'student';
  win.dispatchEvent(new Event('storage'));
  assert.ok(quiz.signal.aborted && reader.signal.aborted);
});

test('Master preview uses the approved left-hand-drive cabin and green-car panorama', () => {
  const css = file('master-drive.css').toString();
  for (const [image, digest] of [
    ['driver-interior-v2.webp', '6fd16e6c2f54198807bad7f5f7fb3c97b2b2d9856d65c92a85fb1925282e9f24'],
    ['driver-landscape-v2.webp', '2d275f3f31f4a298ac8fc3d11816eee2bcfbd89056f2cf8d4404bc0f0d0607ec']
  ]) {
    assert.ok(css.includes('/assets/' + image));
    assert.equal(createHash('sha256').update(file('assets/' + image)).digest('hex'), digest);
  }
  assert.match(css, /#home .driver-photo\s*\{[^}]*var\(--drive-sky\)/);
  assert.match(css, /background-image:var\(--light\),var\(--landscape\)/);
});

test('Ordinary page loads and offline setup never preload the preview', () => {
  for (const path of ['index.html', 'quiz.html', 'quizbank.html', 'study-quiz.html', 'service-worker.js']) {
    assert.doesNotMatch(file(path).toString(), /master-drive\.|driver-(?:interior|landscape)-v2\.webp/);
  }
});
