// Real page, isolated local assets and mocked services only. Never probes production.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const repo = fileURLToPath(new URL('../', import.meta.url));
const out = path.resolve(process.argv[2]);
fs.mkdirSync(out, { recursive: true });
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const browser = await chromium.launch({ headless: true, channel: process.env.QA_BROWSER || 'msedge' });
const report = [];
const phone = '3310000000';
const token = 'test.' + Buffer.from(JSON.stringify({ phone, role: 'user', exp: 2208988800 })).toString('base64url') + '.fixture';
try {
  for (const [width, height, native] of [[320,568,false], [375,568,false], [375,812,false], [430,844,false], [568,320,false], [740,360,false], [768,1024,false], [1024,768,false], [1280,720,false], [1366,768,false], [1512,730,false], [1440,900,false], [1920,1080,false], [375,812,true], [740,360,true]]) {
    if (process.env.QA_WIDTH && Number(process.env.QA_WIDTH) !== width) continue;
    const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', hasTouch: width < 800,
      ...(native ? { userAgent: 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36 MagicBookViewer/1.3' } : {}) });
    const requests = [], errors = [], covers = [];
    let failBook = false;
    await ctx.route('**/*', async route => {
      const u = new URL(route.request().url());
      // Exercise the real sponsor destination without contacting Facebook.
      if (u.href === 'https://www.facebook.com/share/14aaeMyWJGw/') return route.fulfill({ contentType: 'text/html', body: '<title>Sponsor fixture</title>' });
      if (u.hostname !== 'welcome.local') return route.fulfill({ status: 503, body: '' });
      if (['/assets/success-book/magic-cover.webp', '/assets/success-book/quiz-cover.webp', '/assets/success-book/cover.webp'].includes(u.pathname)) {
        covers.push(u.pathname);
        if (failBook) return route.fulfill({ status: 404, body: '' });
      }
      if (u.pathname.startsWith('/api/')) {
        requests.push(u.pathname + u.search);
        if (u.pathname === '/api/getPages') return route.fulfill({ json: { success: true, role: 'user', accessToken: token, accessTokenExpiresAt: Date.now() + 86400000, expiry: '2035-01-01', pages: [], totalPages: 0 } });
        if (u.pathname === '/api/auth') return route.fulfill({ status: 503, json: { success: false, error: 'temporarily_unavailable' } });
        return route.fulfill({ json: { success: true, items: [], words: [], figures: [] } });
      }
      let name = decodeURIComponent(u.pathname).replace(/^\//, '');
      if (!path.extname(name)) name = 'index.html';
      const file = path.join(repo, name);
      if (name.includes('..') || !fs.existsSync(file) || !mime[path.extname(file)]) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ body: fs.readFileSync(file), contentType: mime[path.extname(file)] });
    });
    await ctx.addInitScript(() => {
      localStorage.setItem('client_auth_reset_version', '2026-04-device-reset-1');
      window.__MAGICBOOK_DISABLE_SCREEN_PROTECTION__ = true;
    });
    const page = await ctx.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://welcome.local/', { waitUntil: 'networkidle' });
    await page.locator('#landing:not(.hidden)').waitFor();
    assert.equal(await page.locator('#login').isVisible(), false);
    assert.equal(await page.locator('#promoAccessCard').isVisible(), false);
    assert.equal(await page.locator('#landing iframe').count(), 0);
    assert.equal(await page.locator('.welcome-action').count(), 2);
    assert.equal(await page.locator('#landing').getAttribute('data-motion'), 'running');
    assert.equal(await page.title(), 'Magic Patente');
    assert.equal(await page.locator('#welcomeTitle').textContent(), 'Magic Patente');
    const shelf = page.locator('.welcome-cover');
    assert.equal(await shelf.count(), 3);
    await page.waitForFunction(() => [...document.querySelectorAll('.welcome-cover img')].every(img => img.naturalWidth > 0));
    const bounds = await page.evaluate(() => ({
      doc: document.documentElement.scrollWidth, width: innerWidth,
      docHeight: document.documentElement.scrollHeight,
      contentWidth: document.querySelector('.welcome-content').getBoundingClientRect().width,
      footer: document.querySelector('.welcome-sponsor').getBoundingClientRect().toJSON(),
      heading: document.querySelector('.welcome-heading').getBoundingClientRect().toJSON(),
      book: document.querySelector('.welcome-book-stage').getBoundingClientRect().toJSON(),
      background: getComputedStyle(document.querySelector('#landing')).backgroundColor,
      accent: getComputedStyle(document.querySelector('.welcome-action--login')).backgroundColor,
      actions: Array.from(document.querySelectorAll('.welcome-action'), a => { const b = a.getBoundingClientRect(); return { height: b.height, bottom: b.bottom, width: b.width }; }),
      shelf: document.querySelector('.welcome-books').getBoundingClientRect().toJSON(),
      covers: [...document.querySelectorAll('.welcome-cover')].map(button => {
        const rect = button.getBoundingClientRect();
        const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        const img = button.querySelector('img');
        const style = getComputedStyle(img);
        const hand = getComputedStyle(button, '::after');
        return {...rect.toJSON(), reachable: target?.closest('button') === button, src: img.currentSrc,
          fit: style.objectFit, transforms: [button, img].map(el => {
            const s = getComputedStyle(el);
            return [s.transform, s.rotate, s.scale];
          }), hand: [hand.animationPlayState, hand.animationDelay]};
      })
    }));
    assert.ok(bounds.doc <= width + 1, JSON.stringify(bounds));
    assert.ok(bounds.docHeight <= height + 1, `whole welcome must fit, including sponsor: ${JSON.stringify(bounds)}`);
    assert.ok(bounds.footer.height >= 44 && bounds.footer.top > 0 && bounds.footer.bottom <= height, JSON.stringify(bounds));
    assert.equal(bounds.background, 'rgb(255, 255, 255)');
    assert.equal(bounds.accent, native ? 'rgb(7, 106, 224)' : 'rgb(9, 98, 40)');
    if (width >= 900 || (width >= 520 && height <= 560)) {
      if (width >= 900) assert.ok(bounds.contentWidth >= Math.min(width * .85, 1320) - 1, 'desktop uses available width, not a shrunken center track');
      assert.ok(bounds.book.left > bounds.heading.right, `wide view must put book to the right: ${JSON.stringify(bounds)}`);
      if (height >= 568) assert.ok(bounds.shelf.width >= bounds.contentWidth * .44, 'shelf fills the right column');
    } else {
      assert.ok(bounds.book.top >= bounds.heading.bottom - 1, 'phones retain heading, book, actions order');
    }
    assert.ok(bounds.actions.every(a => a.height >= 44 && a.width >= 44));
    for (const [i, cover] of bounds.covers.entries()) {
      assert.ok(cover.width >= 44 && cover.height >= 44 && cover.reachable);
      assert.equal(cover.fit, 'contain');
      assert.ok(cover.transforms.flat().every(value => value === 'none'), 'keep the perspective of the mobile artwork');
      assert.deepEqual(cover.hand, ['running', ['0s', '-4.8s', '-2.4s'][i]]);
      if (i) {
        const previous = bounds.covers[i-1];
        assert.ok(cover.left >= previous.right && Math.abs(cover.width - previous.width) < 1, 'three equal, separate tap areas');
      }
    }
    if (height >= 568) assert.ok(bounds.actions.every(a => a.bottom <= height), JSON.stringify(bounds));
    assert.deepEqual(requests.filter(x => !x.startsWith('/api/asset')), [], 'welcome performs no business API reads');
    const shot = label => !process.env.QA_NO_SHOTS && page.screenshot({ path: path.join(out, `${native ? 'native' : 'web'}-${width}x${height}-${label}.png`), fullPage: true });
    await shot('welcome');
    const info = page.locator('#welcomeBookInfo');
    const reads = requests.length, imageReads = covers.length;
    for (const [i, name] of ['Magic Book', 'Quiz Book 2027', 'Success Book'].entries()) {
      const cover = shelf.nth(i);
      if (width < 800) await cover.tap();
      else if (i === 1) { await cover.focus(); await page.keyboard.press('Enter'); }
      else await cover.click();
      await page.getByRole('dialog', { name, exact: true }).waitFor();
      assert.ok((await info.locator('[lang=bn]').innerText()).length > 20);
      assert.ok((await info.locator('#welcomeBookItalian').innerText()).length > 20);
      if (name === 'Success Book') {
        assert.match(await info.locator('#welcomeBookItalian').innerText(), /tutti i capitoli/u);
        assert.match(await info.locator('#welcomeBookBangla').innerText(), /সব অধ্যায়/u);
        assert.doesNotMatch(await info.innerText(), /\p{Nd}/u);
      }
      assert.equal(await info.locator('img').getAttribute('alt'), name);
      assert.equal(await info.locator('img').evaluate(img => img.src), bounds.covers[i].src);
      assert.equal(await info.locator('img').evaluate(img => getComputedStyle(img).transform), 'none');
      assert.ok(await info.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      if (width === 375 || width === 1366) await shot('book-' + i);
      if (i === 1) await page.keyboard.press('Escape');
      else await info.getByRole('button', {name:'Chiudi'}).click();
      await info.waitFor({state:'hidden'});
      if (width >= 800) assert.ok(await cover.evaluate(el => document.activeElement === el));
    }
    assert.equal(requests.length, reads, 'the descriptions add no API reads');
    assert.equal(covers.length, imageReads, 'reopening a cover uses the loaded image');
    assert.equal(new URL(page.url()).pathname, '/');
    assert.equal(await page.locator('#welcomeMotionToggle').count(), 0);
    assert.equal(await page.locator('.welcome-footer button').count(), 0);
    assert.equal(await page.locator('#landing a[href="/privacypolicy"]').count(), 0);
    const sponsor = page.locator('.welcome-sponsor');
    assert.equal(await sponsor.getAttribute('href'), 'https://www.facebook.com/share/14aaeMyWJGw/');
    assert.equal(await sponsor.getAttribute('target'), '_blank');
    await sponsor.focus();
    const sponsorTab = page.waitForEvent('popup');
    await page.keyboard.press('Enter');
    const popup = await sponsorTab;
    await popup.waitForLoadState('domcontentloaded');
    assert.equal(popup.url(), 'https://www.facebook.com/share/14aaeMyWJGw/');
    await popup.close();
    await page.locator('.welcome-action--login').focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/login');
    assert.equal(await page.locator('#login').isVisible(), true);
    assert.equal(await page.locator('#landing').getAttribute('data-motion'), 'paused');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'loginTitle');
    await page.locator('#user').fill('3310000000');
    await page.locator('#login .public-return').click();
    await page.waitForURL('http://welcome.local/');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'welcomeTitle');
    const readsBeforeJoin = requests.filter(x => !x.startsWith('/api/asset')).length;
    await page.locator('.welcome-action--join').click();
    await page.waitForURL('**/join');
    assert.equal(await page.locator('#join .plan-choice').count(), 3);
    const january = await page.evaluate(() => window.MagicStarter.active());
    assert.deepEqual(await page.locator('#join .plan-choice b').allTextContents(), ['10€', '20€', january ? '30€' : '40€']);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'joinPackagesTitle');
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await page.locator('#join').isVisible(), true);
    assert.equal(requests.filter(x => !x.startsWith('/api/asset')).length, readsBeforeJoin, 'Join and reload add no business reads');
    await page.locator('.pricing-back-btn').click();
    await page.waitForURL('http://welcome.local/');
    await page.goBack();
    assert.equal(await page.locator('#join').isVisible(), true);
    await page.goForward();
    assert.equal(await page.locator('#landing').isVisible(), true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => document.getElementById('landing').dataset.motion === 'paused');
    assert.equal(await page.locator('#welcomeMotionToggle').count(), 0);
    assert.ok(await shelf.locator('img').evaluateAll(imgs => imgs.every(el => getComputedStyle(el).animationName === 'none')));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => document.documentElement.dataset.nativeMotionPaused = 'true');
    await page.waitForFunction(() => document.getElementById('landing').dataset.motion === 'paused');
    await page.evaluate(() => delete document.documentElement.dataset.nativeMotionPaused);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    assert.equal(await page.locator('#landing').getAttribute('data-motion'), 'paused');
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')));
    assert.equal(await page.locator('#landing').getAttribute('data-motion'), 'running');
    if (width === 375 && !native) {
      await page.emulateMedia({ forcedColors: 'active' });
      await page.waitForFunction(() => document.getElementById('landing').dataset.motion === 'paused');
      assert.equal(await page.locator('.welcome-action').first().isVisible(), true);
      await shot('forced-colors');
      await page.emulateMedia({ forcedColors: 'none' });
      await page.evaluate(() => document.documentElement.style.zoom = '2');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      await page.locator('.welcome-action--join').scrollIntoViewIfNeeded();
      assert.ok(await page.locator('.welcome-action--join').isVisible());
      assert.equal(await page.locator('.welcome-actions > :visible').evaluateAll(links => links.every(link => {
        const frame = link.getBoundingClientRect();
        return [...link.children].every(child => {
          if (!child.getClientRects().length) return true;
          const rect = child.getBoundingClientRect();
          return rect.left >= frame.left - 1 && rect.right <= frame.right + 1;
        });
      })), true, 'zoom must keep labels inside the public actions');
      await shot('zoom-200');
      await page.evaluate(() => document.documentElement.style.zoom = '');
    }
    await page.goto('http://welcome.local/login', { waitUntil: 'networkidle' });
    assert.equal(await page.locator('#login').isVisible(), true);
    const homeLink = page.getByRole('link', { name: 'Home', exact: true });
    const homeBox = await homeLink.boundingBox();
    assert.ok(homeBox.width >= 44 && homeBox.width <= 120, `Home must fit its icon and label: ${JSON.stringify(homeBox)}`);
    assert.ok(homeBox.height >= 44 && homeBox.x >= 0 && homeBox.x + homeBox.width <= width);
    assert.equal(await page.locator('#loginMotionToggle, #login .login-device-note').count(), 0);
    assert.equal(await page.locator('#login .watermark-link').getAttribute('href'), 'https://www.facebook.com/share/14aaeMyWJGw/');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    await homeLink.focus();
    assert.equal(await homeLink.evaluate(el => getComputedStyle(el).outlineStyle), 'solid');
    await page.keyboard.press('Enter');
    await page.waitForURL('http://welcome.local/');
    await page.goBack();
    assert.equal(await page.locator('#login').isVisible(), true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => document.getElementById('login').hasAttribute('data-login-paused'));
    assert.equal(await page.locator('.login-hero-img').evaluate(el => getComputedStyle(el).animationName), 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => document.documentElement.dataset.nativeMotionPaused = 'true');
    await page.waitForFunction(() => document.getElementById('login').hasAttribute('data-login-paused'));
    await page.evaluate(() => delete document.documentElement.dataset.nativeMotionPaused);
    await shot('login');
    await page.locator('#user').fill('3310000000');
    await page.locator('.login-submit').click();
    await page.waitForFunction(() => document.querySelector('.login-submit').getAttribute('aria-busy') !== 'true');
    assert.ok(requests.some(x => x === '/api/auth'));
    assert.equal(await page.locator('#login').isVisible(), true, 'auth failure stays on recoverable login');
    await page.locator('#login .public-return').click();
    failBook = true;
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelectorAll('.welcome-book-fallback:not([hidden])').length === 3);
    assert.equal(await page.locator('#welcomeBook').isVisible(), false);
    await shelf.first().click();
    await page.getByRole('dialog', { name: 'Magic Book' }).waitFor();
    await info.getByRole('button', {name:'Chiudi'}).click();
    assert.equal(await page.locator('.welcome-action--login').isVisible(), true);
    await shot('book-fallback');
    if (width === 375 && !native) {
      failBook = false;
      await page.evaluate(({ phone, token }) => {
        const session = { phone, deviceId: 'fixture-device-001', role: 'user', accessToken: token, accessTokenExpiresAt: Date.now() + 86400000, expiry: '2035-01-01', lastValid: Date.now() };
        for (const [k, v] of Object.entries({ user_session: JSON.stringify(session), session: JSON.stringify(session), loggedIn: 'true', phone, deviceId: session.deviceId, accessToken: token, accessTokenExpiresAt: session.accessTokenExpiresAt, whatsapp_group_joined_or_clicked: 'true', ['whats_new_popup_show_count:mobile-ui-2026-08:' + phone]: '3' })) localStorage.setItem(k, String(v));
        let hash = 2166136261;
        for (const c of phone) { hash ^= c.codePointAt(0); hash = Math.imul(hash, 16777619); }
        localStorage.setItem('magicbook.wordLearning.v1.' + (hash >>> 0).toString(36), JSON.stringify({ lastCompletedAt: Date.now() }));
      }, { phone, token });
      await page.goto('http://welcome.local/', { waitUntil: 'networkidle' });
      await page.locator('#home:not(.hidden)').waitFor();
      assert.equal(await page.locator('#landing').isVisible(), false, 'existing authenticated Home is preserved');
      assert.equal(new URL(page.url()).pathname, '/home');
      const originals = await page.locator('#home .phone-books > button > img').evaluateAll(imgs =>
        imgs.map(img => ({src: img.src, width: img.getBoundingClientRect().width})));
      assert.deepEqual(originals.map(art => art.src), bounds.covers.map(c => c.src));
      originals.forEach((art, i) => assert.ok(Math.abs(art.width - bounds.covers[i].width) < 1,
        `mobile shelf width for book ${i} must match Home (${art.width} vs ${bounds.covers[i].width})`));
    }
    assert.deepEqual(errors, []);
    report.push({ width, height, native, bounds, requests, errors, passed: true });
    console.log(`PASS ${native ? 'native' : 'web'} ${width}x${height}: welcome, routes, packages, motion, login failure, artwork failure`);
    await ctx.close();
  }
} finally {
  fs.writeFileSync(path.join(out, 'browser-report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
