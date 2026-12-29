import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const page = read('index.html'), app = read('script.js'), css = read('welcome-page.css'), shell = read('welcome-page.js'), worker = read('service-worker.js');

test('Magic Patente offers three book descriptions and keeps Login/Join as the entry routes', () => {
  const welcome = page.split('<!-- PUBLIC LANDING -->')[1].split('<main id="trialHub"')[0];
  assert.ok(welcome.includes('Magic <span>Patente</span>'));
  assert.ok(app.includes('if (state.screen === "welcome") return "Magic Patente"'));
  const books = [...welcome.matchAll(/<button [^>]*class="welcome-cover"[^>]*>[^]*?<\/button>/g)].map(m => m[0]);
  assert.equal(books.length, 3);
  const titles = ['Magic Book', 'Quiz Book 2027', 'Success Book'];
  const phone = page.split('<section class="member-library phone-books"')[1].split('</section>')[0];
  const originals = [...phone.matchAll(/<button[^>]*>\s*<img [^>]*(?:data-)?src="([^"]+)" width="(\d+)" height="(\d+)"/g)];
  assert.equal(originals.length, 3);
  for (const [i, button] of books.entries()) {
    assert.ok(button.includes('aria-label="Scopri ' + titles[i] + '"'));
    assert.ok(button.includes('aria-haspopup="dialog" aria-controls="welcomeBookInfo"'));
    const url = button.match(/<img [^>]*src="([^"]+)"/)[1];
    const [, original, width, height] = originals[i];
    assert.equal(url, original);
    assert.ok(button.includes('width="' + width + '" height="' + height + '"'));
    assert.ok(worker.includes(url));
    assert.ok(button.includes('class="welcome-book-fallback" hidden'));
    assert.doesNotMatch(button, /onclick|href/);
  }
  assert.ok(welcome.includes('<dialog id="welcomeBookInfo" aria-labelledby="welcomeBookName"'));
  assert.ok(welcome.includes('id="welcomeBookBangla" lang="bn"'));
  assert.doesNotMatch(welcome, /mg_book\.svg|new_quiz_book_cover_2027/);
  assert.match(welcome, /href="\/login" data-public-route="login"/);
  assert.match(welcome, /href="\/join" data-public-route="join"/);
  assert.equal((welcome.match(/class="welcome-action welcome-action--/g) || []).length, 2);
  assert.doesNotMatch(welcome, /welcomeMotionToggle|Pausa animazione|Riprendi animazione/);
  assert.doesNotMatch(shell, /welcomeMotionToggle|userPaused|book\.setAttribute\('aria-pressed'/);
  assert.doesNotMatch(css, /welcomeMotionToggle|welcome-pause-icon|welcome-play-icon/);
  assert.doesNotMatch(welcome, /iframe|spline-container|onclick="showAboutScreen/);
  assert.match(page, /class="public-return" href="\/" data-public-route="welcome"/);
  assert.match(app, /const PROMO_LOGIN_ENABLED = false/);
});

test('disabled promo does not redirect the welcome; canonical router handles replace/history', () => {
  const body = app.match(/function showLandingScreen\(options = \{\}\) \{([\s\S]*?)\n\}/)[0];
  for (const replace of [false, true]) {
    const calls = [];
    const context = {
      PROMO_LOGIN_ENABLED: false, currentScreen: 'login',
      document: { getElementById: id => ({ classList: { remove: c => calls.push(['show', id, c]) } }), body: { classList: { add: c => calls.push(['body', c]) } } },
      hideAll: () => calls.push(['hideAll']), hidePromoAccessNextStep() {}, setLoginFieldInvalid() {},
      setChapterMode() {}, updateProfileUI() {}, setProfileIconVisible() {}, setLoggedOutChrome() {},
      showLoginScreen: () => assert.fail('welcome must not force login'),
      setAppRoute: (route, options) => calls.push(['route', route.screen, options.replace])
    };
    vm.runInNewContext(`${body}; showLandingScreen({replace:${replace}});`, context);
    assert.equal(context.currentScreen, 'welcome');
    assert.deepEqual(calls[0], ['hideAll']);
    assert.deepEqual(calls.at(-1), ['route', 'welcome', replace]);
  }
});

test('Success Book describes all chapters without giving a total in either language', () => {
  const copy = shell.match(/\bsuccess:\s*\[([^\]]+)\]/u)?.[1] ?? '';
  assert.match(copy, /tutti i capitoli/u);
  assert.match(copy, /সব অধ্যায়/u);
  assert.doesNotMatch(copy, /\p{Nd}/u);
});

test('welcome presentation cannot introduce authentication, persistence, polling or new requests', () => {
  assert.doesNotMatch(shell, /fetch\(|localStorage|sessionStorage|setInterval|setTimeout|requestAnimationFrame|completeLogin|requestAuthAction/);
  assert.match(shell, /window\.showLandingScreen/);
  assert.match(shell, /window\.showLoginScreen/);
  assert.match(shell, /window\.showJoinScreen/);
  assert.match(shell, /event\.metaKey \|\| event\.ctrlKey \|\| event\.shiftKey \|\| event\.altKey/);
  assert.match(shell, /heading\.focus\(\{ preventScroll: true \}\)/);
  assert.match(shell, /book\.complete && !book\.naturalWidth/);
});

test('welcome has deterministic motion, accessible targets and shared offline assets', () => {
  for (const state of ['visibilitychange', 'pagehide', 'pageshow', 'data-native-motion-paused', 'prefers-reduced-motion', 'forced-colors']) assert.ok(shell.includes(state));
  assert.match(css, /animation-play-state: paused/);
  assert.match(css, /#landing #promoAccessCard\[hidden\] \{ display: none; \}/);
  assert.match(css, /min-height: 58px/);
  assert.match(css, /object-fit: contain/);
  assert.match(css, /#landing :is\(a, button\):focus-visible \{ outline: 3px solid var\(--welcome-accent\)/);
  assert.match(css, /min-height: 100svh; height: auto/);
  for (const asset of ['welcome-page.css?v=7-phone-books', 'welcome-page.js?v=5-all-chapters', 'homebg.css?v=5-home-offers', 'android-app-theme.css?v=14-welcome-split']) { assert.ok(page.includes(asset)); assert.ok(worker.includes(asset)); }
});

test('web welcome owns green-on-white roles while installed Android keeps its own palette', () => {
  const palette = read('homebg.css'), native = read('android-app-theme.css');
  assert.match(palette, /--welcome-paper: #ffffff/);
  assert.match(palette, /--welcome-accent: #096228/);
  assert.doesNotMatch(native, /html\.android-webview, #login, #landing/);
  assert.match(native, /html\.android-webview #landing \{[\s\S]*?--welcome-accent: var\(--app-palette-primary\)/);
  assert.doesNotMatch(css.split('/* Quiet, explicit way back')[0].replace(/#login \.public-return:focus-visible[^\n]*/, ''), /var\(--app-palette-/);
  assert.match(css, /grid-template-areas: "heading book" "actions book"/);
  assert.match(css, /grid-template-areas: "heading" "book" "actions"/);
  assert.match(css, /grid-template-rows: auto 1fr auto/);
});

test('welcome sponsor preserves the existing Facebook destination, without a Privacy link or motion button', () => {
  const welcome = page.split('<!-- PUBLIC LANDING -->')[1].split('<main id="trialHub"')[0];
  const footer = welcome.match(/<footer class="welcome-footer">([\s\S]*?)<\/footer>/)[1];
  const loginSponsor = page.match(/class="watermark-link"[^>]*href="([^"]+)"[^>]*>[\s\S]*?class="login-watermark-logo"/);
  assert.ok(loginSponsor);
  assert.ok(footer.includes(`href="${loginSponsor[1]}"`));
  assert.match(footer, /target="_blank" rel="noopener noreferrer"/);
  assert.match(footer, /<a class="welcome-sponsor"[^>]*>\s*<img src="\/icons\/mdesignstextlogo.png"/);
  assert.doesNotMatch(footer, /Privacy|privacypolicy|<button/);
});

test('public welcome text, hints and action labels retain AA contrast', () => {
  const palette = read('homebg.css');
  const value = role => palette.match(new RegExp(`--welcome-${role}: (#[0-9a-f]{6})`))[1];
  const luminance = hex => {
    const channels = [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16) / 255)
      .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return channels.reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
  };
  for (const [foreground, background] of [['ink', 'paper'], ['muted', 'paper'], ['accent', 'paper'], ['on-accent', 'accent']]) {
    const levels = [luminance(value(foreground)), luminance(value(background))].sort((a, b) => b - a);
    assert.ok((levels[0] + .05) / (levels[1] + .05) >= 4.5, `${foreground}/${background}`);
  }
});

test("welcome keeps two labelled destinations and a separate, optional package selection",()=>{
  assert.doesNotMatch(page,/welcome(?:Login|Join)Hint/);
  assert.match(page,/ফোন নম্বর দিয়ে প্রবেশ করুন/);
  assert.match(page,/Pial Sir WhatsApp/);
  assert.match(page,/সরাসরি হোয়াটসঅ্যাপে লিখুন/);
  assert.deepEqual(Array.from(page.matchAll(/class="plan-choice" aria-pressed="false" data-days="(\d+)"/g), m=>m[1]),['30','90','365']);
  assert.equal(page.split('class="pial-message"').length-1,1);
  assert.ok(shell.includes("if (!plans.open || document.hidden"));
  assert.match(shell,/visit !== offerVisit/);
  assert.match(read('join-offer.js'),/viewer\.showModal\(\)/);
  assert.doesNotMatch(read('join-offer.js'),/iframe|download|window\.open\(/i);
});

test("in-app walkthrough uses only demo labels, no student data or downloadable video",()=>{
  const section = shell.slice(shell.indexOf('const guide = '));
  assert.ok(section.includes("startGuide.addEventListener('click'"));
  assert.ok(section.includes("if (document.hidden) pauseGuide"));
  assert.match(section,/reduced.matches/);
  assert.ok(section.includes("timeline.replaceChildren()"));
  assert.doesNotMatch(section,/fetch\(|\.src\s*=|localStorage|sessionStorage|download|#user|\.value/);
  assert.match(css,/native-action-scallop/);
  assert.match(css,/study-pial.webp/);
});

test("The public root also offers the two entry actions in the installed Android view", () => {
  const boot = app.slice(app.indexOf("async function startMagicBook()"));
  const loggedOut = boot.slice(boot.indexOf("if (!phone) {"),boot.indexOf("const deviceId = await getRobustDeviceId()"));
  for (const screen of ["welcome","login","join"]) {
    const target = vm.runInNewContext("(function(){"+loggedOut+"})()", {
      phone:"", getRouteStateFromLocation:()=>({screen}),
      document:{documentElement:{classList:{contains:()=>true}}},
      showLandingScreen:()=>"welcome",showLoginScreen:()=>"login",showJoinScreen:()=>"join"
    });
    assert.equal(target,screen);
  }
});
