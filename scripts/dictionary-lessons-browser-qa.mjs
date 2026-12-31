// Local navigation and request-count regression for the real Dizionario and Studia pages.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'https://dictionary.test';
const phone = '390000000000', deviceId = 'dictionary-test-device';
const token = Buffer.from(JSON.stringify({
  phone, deviceId, purpose:'access', role:'user', exp:Date.now()+3600000, credentialRevision:1
})).toString('base64url') + '.fixture';
const session = { phone, deviceId, role:'user', accessToken:token, accessTokenExpiresAt:Date.now()+3600000,
  lastValid:Date.now(), expiry:'2035-01-01' };
const sections = [{ id:'ch02', it:'Segnali di pericolo', bn:'বিপদ সংকেত' }];

const browser = await chromium.launch({ channel:process.env.QA_BROWSER || 'chrome' });
try {
  const page = await browser.newPage({ viewport:{width:375,height:812}, hasTouch:true,
    isMobile:true, reducedMotion:'reduce', serviceWorkers:'block' });
  page.setDefaultTimeout(8000);
  const errors = [], reads = [];
  let failOnce = false;
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) {
      const body = req.method() === 'POST' ? req.postDataJSON() : {};
      const action = body.action || url.searchParams.get('action');
      if (action === 'getStudyWords') {
        reads.push(body.vocabulary.section || 'catalog');
        if (failOnce) {
          failOnce = false;
          return route.fulfill({ status:503, json:{} });
        }
        return route.fulfill({ json:body.vocabulary.section ?
          {section:sections[0],items:[],pages:1,page:1} : {sections} });
      }
      if (action === 'getAllStudyCatalog') errors.push('Unnecessary quiz catalogue request');
      return route.fulfill({ json:{...session, success:true, items:[], pages:[], totalPages:0} });
    }
    const file = resolve(root, ({'/dizionario':'index.html','/studia':'study-quiz.html'})[url.pathname]
      || '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(resolve(root)+sep) || !existsSync(file)) return route.abort();
    return route.fulfill({path:file});
  });
  await page.addInitScript(user => {
    if (localStorage.getItem('user_session')) return;
    for (const [k,v] of Object.entries({ ...user, loggedIn:true, user_session:JSON.stringify(user),
      client_auth_reset_version:'2026-04-device-reset-1', whatsapp_group_joined_or_clicked:true })) {
      localStorage.setItem(k, String(v));
    }
    let h = 2166136261;
    for (const c of user.phone) h = Math.imul(h ^ c.codePointAt(0),16777619);
    localStorage.setItem('whats_new_popup_show_count:mobile-ui-2026-08:'+user.phone,'3');
    localStorage.setItem('magicbook.road3d.v1.'+(h>>>0).toString(36),String(Date.now()));
    localStorage.setItem('magicbook.wordLearning.v1.'+(h>>>0).toString(36),JSON.stringify({disabled:true}));
  }, session);
  const entry = page.getByRole('button',{name:/Impara parole.*শব্দার্থ শিখুন/});
  const chapter = page.locator('#wlResults .wl-chapter');
  await page.goto(origin+'/dizionario');
  await entry.waitFor();
  await page.locator('.magic-dictionary-word').first().waitFor();
  assert.equal(await page.getByText('Aa',{exact:true}).count(),0);
  assert.deepEqual(reads,[]);
  await page.context().setOffline(true);
  await page.locator('#magicOfflineNotice').waitFor();
  assert.equal(new URL(page.url()).pathname,'/dizionario');
  assert.deepEqual(reads,[]);
  await page.context().setOffline(false);
  await page.locator('#magicOfflineNotice').waitFor({state:'hidden'});
  await entry.tap();
  await chapter.waitFor();
  assert.deepEqual(reads,['catalog']);
  await chapter.tap();
  await page.locator('#wlResults[aria-busy="false"]').waitFor();
  await page.locator('#wlBack').tap();
  await chapter.waitFor();
  assert.deepEqual(reads,['catalog','ch02']);
  await page.locator('#wlClose').tap();
  await entry.waitFor();
  failOnce = true;
  await entry.press('Enter');
  const retry = page.locator('#wlResults button').filter({hasText:'Riprova'});
  await retry.waitFor();
  assert.deepEqual(reads,['catalog','ch02','catalog']);
  await retry.click();
  await chapter.waitFor();
  await page.goBack();
  await entry.waitFor();
  assert.deepEqual(reads,['catalog','ch02','catalog','catalog']);
  assert.deepEqual(errors,[]);
  console.log('Dictionary lessons passed: offline, touch, chapter, close, reopen, retry and Back.');
} finally {
  await browser.close();
}
