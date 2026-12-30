import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startQuiz, startReader, startHome } from '../master-drive.mjs';
import { startAnimals } from '../quiz-effects.mjs';

const file = name => readFileSync(new URL('../' + name, import.meta.url));
test('animal access is limited to crossings and ends on logout, expiry or changing reader', t => {
  const win = globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  const request = new AbortController();
  t.after(() => {
    request.abort();
    delete globalThis.window;
    delete globalThis.document;
  });
  let token = 'session', owner = 'learner:phone';
  const options = { token, currentToken:()=>token, identity:()=>owner, expires:Date.now()+60000, signal:request.signal };
  assert.equal(startAnimals({...options,expires:Date.now()-1}),undefined);
  assert.equal(startAnimals({...options,currentToken:()=>''}),undefined);
  const access = startAnimals(options);
  assert.ok(access.active());
  assert.equal(access.sceneFor('Attraversamento di animali domestici'),'pasture');
  assert.equal(access.sceneFor('ANIMALI SELVATICI'),'deer');
  for (const word of ['tram','sorpasso','vento','pioggia','neve','trasporto di animali domestici','il segnale raffigurato']) {
    assert.equal(access.sceneFor(word),'');
  }
  owner = 'learner:tablet';
  win.dispatchEvent(new Event('storage'));
  assert.ok(access.signal.aborted);
  const loggedOut = startAnimals(options);
  token = '';
  win.dispatchEvent(new Event('storage'));
  assert.ok(loggedOut.signal.aborted);
  token = options.token;
  const changed = startAnimals(options);
  request.abort();
  assert.ok(changed.signal.aborted);
});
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

test('Home reserves the left action for 3D while keeping the installer and study history separate', () => {
  const home = file('master-library.js').toString();
  assert.doesNotMatch(home, /master-drive\.mjs|\.startHome\(|\.mt-entry/);
  assert.match(home, /ui\.mountInstaller\(/);
  for (const path of ['quiz.js','study-quiz.js']) assert.match(file(path).toString(), /master-drive\.mjs/);
  assert.doesNotMatch(file('master-drive.mjs').toString() + file('master-drive.css').toString(), /driver-view|driver-interior|driver-landscape|driver-resume/);
});

test('The 3D halo ignores taps and respects reduced motion, including after offline updates', () => {
  const css = file('road-demo.css').toString();
  assert.match(css, /#road-studio::before\s*\{[^}]*pointer-events:\s*none/);
  assert.match(css, /prefers-reduced-motion:\s*no-preference\)\s*\{\s*#road-studio::before\s*\{\s*animation:\s*road-beacon [\d.]+s ease-in-out 2\s*\}/);
  for (const url of ['/master-library.js?v=21-install-only','/road-demo.css?v=4-halo']) {
    for (const path of ['index.html','service-worker.js']) assert.ok(file(path).toString().includes(url), path+' '+url);
  }
});

test('Ordinary page loads and offline setup never preload the preview', () => {
  for (const path of ['index.html', 'quiz.html', 'quizbank.html', 'study-quiz.html', 'service-worker.js']) {
    assert.doesNotMatch(file(path).toString(), /master-drive\.|driver-(?:interior|landscape)-v2\.webp/);
  }
});
