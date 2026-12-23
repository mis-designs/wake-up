import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { localDay, nextImpression, reserveImpression } from '../offer-frequency.mjs';
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const today = new Date(2026, 8, 27, 14);
test('three impressions per local calendar day; rollover and clock rollback', () => {
  assert.equal(localDay(today), '2026-09-27');
  let raw = null;
  for (let count = 1; count <= 3; count++) {
    const next = nextImpression(raw, today);
    assert.deepEqual(next, { day: '2026-09-27', count });
    raw = JSON.stringify(next);
  }
  assert.equal(nextImpression(raw, today), null);
  assert.deepEqual(nextImpression(raw, new Date(2026, 8, 28)), { day: '2026-09-28', count: 1 });
  assert.equal(nextImpression(raw, new Date(2026, 8, 26)), null);
});
test('invalid, unavailable and non-persistent storage suppress automatic ads', () => {
  for (const raw of ['', 'bad', 'null', '{}', '[]', '{"day":"2026-09-27","count":-1}', '{"day":"2026-09-27","count":0.5}', '{"day":"2026-09-27","count":4}']) assert.equal(nextImpression(raw, today), null);
  assert.equal(reserveImpression({ getItem() { throw Error('denied'); } }, today), false);
  assert.equal(reserveImpression({ getItem: () => null, setItem() {} }, today), false);
  let value = null;
  const storage = { getItem: () => value, setItem: (key, next) => { value = next; } };
  assert.equal(reserveImpression(storage, today), true);
  assert.equal(reserveImpression(storage, today), true);
  assert.equal(reserveImpression(storage, today), true);
  assert.equal(reserveImpression(storage, today), false);
});
test('Home announces All Quiz with chapter covers and a direct link; Join owns the product poster', () => {
  const page = read('index.html');
  const home = page.split('<div class="card hidden" id="home">')[1].split('<template id="offerPopupTemplate">')[0];
  assert.doesNotMatch(home, /iframe|home-promo|startbtn|premium-new-badge/);
  for (const route of ['showChapters()', 'showMagicDictionary()', 'showLearningStatistics()', 'showLearningErrors()']) assert.ok(home.includes(route));
  assert.match(home, /member-sponsor[^]*facebook.com\/share\/14aaeMyWJGw/);
  assert.match(home, /assets\/success-book\/magic-cover\.webp/);
  assert.match(page, /id="joinOfferHost"/);
  const notice = page.split('<template id="offerPopupTemplate">')[1].split('</template>')[0];
  assert.match(notice, /৭০০০\+.*কুইজ/);
  assert.match(notice, /href="\/quiz-book\/quiz"/);
  assert.match(notice, /class="cross offer-close"/);
  assert.equal((read('home-offers.js').match(/nextChapter % 25/g) || []).length, 1);
  assert.doesNotMatch(notice, /iframe|offer-embed|\/join/);
  assert.match(page, /role="dialog" aria-modal="true" aria-labelledby="offerPopupTitle"/);
  assert.doesNotMatch(read('join-offer.js'), /iframe|canva\.com/i);
  assert.doesNotMatch(read('home-offers.js'), /setInterval|fetch\(/);
  assert.match(read('home-offers.js'), /MagicBookPopup.mount/);
  assert.match(read('home-offers.js'), /registerHistoryLayer/);
  assert.match(read('script.js'), /MagicBookOffers\?\.close\(\)/);
});
test('responsive presentation keeps installed Home separate and reuses shared tokens/assets', () => {
  const css = read('home-offers.css');
  assert.match(css, /html:not\(\.android-webview\) body.app-mode #home/);
  assert.match(css, /@media \(max-width: 740px\)/);
  assert.match(css, /grid-template-columns: minmax\(0, 1.3fr\) minmax\(0, 1fr\)/);
  assert.match(css, /var\(--welcome-accent\)/);
  assert.match(css, /z-index: var\(--layer-dialog-backdrop\)/);
  assert.match(css, /focus-visible/);
  assert.match(css, /forced-colors: active/);
  assert.match(read('android-study-shell.css'), /#home > :not\(\.native-home\)/);
});
test('Home actions use clean labels without arrows or redundant result descriptions', () => {
  const page = read('index.html');
  const home = page.split('<div class="card hidden" id="home">')[1].split('<template id="offerPopupTemplate">')[0];
  assert.doesNotMatch(home, /member-arrow|I tuoi risultati, capitolo per capitolo|Riparti dalle domande da rivedere/);
  assert.match(home, /aria-label="Magic Book · ম্যাজিক বুক: apri il libro"/);
  assert.match(home, /aria-label="Apri Success Book"/);
  assert.doesNotMatch(home, /memberBookTitle|Un capitolo alla volta/);
  assert.ok(home.indexOf('member-cover') < home.indexOf('member-entry'));
  assert.doesNotMatch(home, /member-animation|member-open/);
  assert.equal((home.match(/class="book-tap"/g) || []).length, 3);
  assert.ok(home.indexOf('member-cover') < home.indexOf('openQuizBookStudy()'));
  assert.ok(home.indexOf('openQuizBookStudy()') < home.indexOf('member-entry'));
  assert.doesNotMatch(page, /Le offerte TMM|Apri l’offerta su Canva|class="offer-source"/);
  assert.equal((page.match(/আরও বই ও ক্লাস/g) || []).length, 1);
  assert.match(home, /<span><strong>Statistiche<\/strong><\/span>/);
  assert.match(home, /<span><strong>Errori<\/strong><\/span>/);
  assert.match(home, /<strong>Dizionario<\/strong><small>Italiano · <span lang="bn">বাংলা<\/span><\/small>/);
  assert.match(read('home-offers.css'), /grid-template-columns: 48px minmax\(0, 1fr\);/);
});
test('the middle cover opens All Quiz through the existing navigation and access checks', () => {
  const body = read('script.js').split('function openQuizBookStudy() {')[1].split('function showSuccessBook')[0];
  const enter = Function('trialGuestMode', 'getCurrentSessionPhone', 'openTrialPaywall', 'scheduleExclusiveAppNavigation', 'window', body.slice(0, body.lastIndexOf('}')));
  const location = {}, calls = [];
  const go = (trial, phone) => enter(trial, () => phone, name => calls.push(name), (name, before, run) => {
    calls.push(name);
    run();
  }, {location});
  go(true, '');
  go(false, '');
  assert.deepEqual(calls, ['All Quiz']);
  assert.equal(location.href, undefined);
  go(false, 'member');
  assert.deepEqual(calls, ['All Quiz', 'quiz-book-study']);
  assert.equal(location.href, '/quiz-book/studia');
});

test('Join serves the supplied full X32 poster on demand, with matching cache versions', () => {
  const source = read('join-offer.js'), worker = read('service-worker.js');
  const bytes = readFileSync(new URL('../assets/group-x32.jpg', import.meta.url));
  const revision = createHash('sha256').update(bytes).digest('hex').slice(0,12);
  assert.equal(revision, '2a4cc8ab0159');
  const path = '/assets/group-x32.jpg?v=' + revision;
  assert.ok(source.includes(path) && worker.includes(path));
  assert.ok(read('welcome-page.js').includes('./join-offer.js?v=2-x32') && worker.includes('/join-offer.js?v=2-x32'));
  assert.doesNotMatch(read('index.html'), /group-x32\.jpg|canva\.com/i);
  assert.match(read('welcome-page.css'), /aspect-ratio:\s*1055\s*\/\s*1429/);
  assert.match(source, /loadedPoster = poster/);
  assert.match(source, /poster\.removeAttribute\('src'\)/);
});
test('new owners are versioned and cached without caching account data', () => {
  const page = read('index.html'), worker = read('service-worker.js');
  for (const asset of ['home-offers.css?v=12-allquiz-deck', 'home-offers.js?v=12-allquiz-deck']) {
    assert.ok(page.includes(asset)); assert.ok(worker.includes(asset));
  }
  assert.ok(worker.includes('/offer-frequency.mjs?v=3-allquiz'));
  assert.match(worker, /const CACHE_NAME = "magicbook-pwa-v\d+-[^"]+"/);
});

test('owner-replaced Home icons use source-hash URLs, intact slots and shared web artwork', () => {
  const page = read('index.html'), worker = read('service-worker.js');
  for (const file of ['dizionario.png', 'statistiche-patente.png', 'errori-patente.png']) {
    const bytes = readFileSync(new URL(`../icons/${file}`, import.meta.url));
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
    const revision = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    const asset = `icons/${file}?v=${revision}`;
    assert.ok(page.includes(`<img src="/${asset}" alt="" width="48" height="48" loading="lazy">`));
    assert.ok(worker.includes(`"/${asset}"`));
    if (file !== 'dizionario.png') assert.ok(read('src/learning-insights.js').includes(asset));
  }
  assert.match(read('home-offers.css'), /\.member-link img \{ width: 48px; height: 48px; object-fit: contain;/);
});
