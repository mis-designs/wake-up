// Serve local app files and a deterministic iframe double. Never contact an actual provider.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const youtube = `
  window.seeks = [];
  window.YT = {Player: class {
    constructor(frame, {events}) {
      this.frame = frame;
      window.playerEvents = this.events = events;
      if (window.autoReady) setTimeout(() => events.onReady(), 25);
    }
    getCurrentTime() {return window.position || 0}
    seekTo(t) {window.position=t; seeks.push(t)}
    playVideo() {this.events.onStateChange({data:1})}
    pauseVideo() {window.paused = true; this.events.onStateChange({data:2})}
    destroy() {this.frame.remove()}
  }};
  window.onYouTubeIframeAPIReady();
`;
async function check(browser, w, h, route, role = 'user', native = false) {
  const page = await browser.newPage({viewport:{width:w,height:h}, isMobile:w<768, hasTouch:w<768,
    serviceWorkers:'block', ...(native ? {userAgent:'Mozilla/5.0 (Linux; Android 15) Chrome/125.0 MagicBookViewer/1.5'} : {})});
  page.setDefaultTimeout(5000);
  const errors = [], frames = [];
  let loads = 0;
  const name = [route.slice(1)||'welcome',w,role,native?'app':'web'].join('-');
  page.on('pageerror', e => errors.push(e.message));
  const phone = '391110001234', deviceId = 'fixture-device-001', exp = Date.now()+3600000;
  const claims = {phone, deviceId, role:role==='user'?'user':'admin', exp, masterAdmin:role==='master', masterAdminRevision:'a'.repeat(64)};
  const session = {...claims, accessToken:Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture',
    loggedIn:true, accessTokenExpiresAt:exp, lastValid:Date.now(), expiry:'2035-01-01'};
  await page.addInitScript(({s,native}) => {
    if (window.top!==window) return;
    if (native) window.MagicBookAndroid = {isAndroidApp:()=>true};
    if (!s) return;
    let hash = 2166136261;
    for (const c of s.phone) hash = Math.imul(hash^c.charCodeAt(0),16777619);
    const id = (hash>>>0).toString(36);
    const entries = {user_session:JSON.stringify(s), loggedIn:'true', phone:s.phone, deviceId:s.deviceId,
      accessToken:s.accessToken, accessTokenExpiresAt:s.accessTokenExpiresAt, client_auth_reset_version:'2026-04-device-reset-1',
      whatsapp_group_joined_or_clicked:'true', ['whats_new_popup_show_count:mobile-ui-2026-08:'+s.phone]:'3',
      ['magicbook.wordLearning.v1.'+id]:JSON.stringify({lastCompletedAt:Date.now()}),
      ['magicbook.studyFocusHint.v1.'+id]:'2', 'magicbook.allQuizNotice.v1':JSON.stringify({day:'2035-01-01',count:3})};
    for (const [k,v] of Object.entries(entries)) localStorage.setItem(k,v);
  }, {s:route==='/home'?session:null,native});
  await page.route('**/*', request => {
    const u = new URL(request.request().url());
    if (u.href==='https://www.youtube.com/iframe_api') {
      loads++;
      if (route==='/login' && w===320 && loads===1) return request.abort();
      return request.fulfill({contentType:'text/javascript',body:youtube});
    }
    if (u.hostname==='www.youtube-nocookie.com') {
      frames.push(u);
      return request.fulfill({contentType:'text/html',body:'<body style="background:#132e27"></body>'});
    }
    if (u.hostname!=='test.local') return request.abort();
    if (u.pathname.startsWith('/api/')) return request.fulfill({json:{...session,ok:true,success:true,available:false,items:[],chapters:[],topics:[],questions:[],quiz:[]}});
    const file = path.join(root, u.pathname.includes('.')?decodeURIComponent(u.pathname):'index.html');
    if (!file.startsWith(root)||!fs.existsSync(file)||!fs.statSync(file).isFile()) return request.fulfill({status:404,body:''});
    return request.fulfill({path:file});
  });
  const button = page.locator('[data-tutorial]:visible');
  const dialog = page.locator('#videoTutorial');
  const tags = dialog.locator('nav button');
  const loader = dialog.locator('.magic-loading-indicator');
  const close = dialog.locator('.tutorial-close');
  try {
    await page.goto('https://test.local'+route);
    await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-mb-loading'));
    await button.first().waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(300);
    assert.equal(await button.count(),1);
    const sizes = await button.evaluate(n=>{
      const row=n.parentElement;
      return [document.documentElement.scrollWidth,document.documentElement.scrollHeight,
        ...[...row.querySelectorAll('button,a')].filter(a=>a.offsetWidth).map(a=>[a.id||a.className,a.offsetWidth,a.clientWidth-a.scrollWidth])];
    });
    console.log(name,JSON.stringify(sizes));
    assert.ok(sizes[0] <= w);
    if (route==='/' || (route==='/login' && h>=640)) assert.ok(sizes[1] <= h+1);
    assert.ok(sizes.slice(2).every(([,width,space])=>width>=44 && space>=0));
    if (process.env.TUTORIAL_QA_DIR && w===320) await button.locator('..').screenshot({path:path.join(process.env.TUTORIAL_QA_DIR,name+'.png')});
    assert.equal(loads,0);
    assert.equal(frames.length,0);
    await button.click();
    if (route==='/login' && w===320) {
      await dialog.locator('.tutorial-error button').click();
      assert.equal(frames.length,0);
    }
    await loader.waitFor();
    const media = loader.locator('.magic-loading-indicator__media');
    const box = await media.boundingBox();
    assert.ok(box.width>=64 && box.height===box.width && box.width<=88);
    assert.equal(await media.evaluate(n=>getComputedStyle(n).borderRadius),'50%');
    await page.waitForFunction(()=>window.playerEvents);
    await tags.nth(1).click();
    await tags.nth(2).click();
    await page.evaluate(()=>{window.autoReady=true;window.playerEvents.onReady()});
    await loader.waitFor({state:'hidden'});
    assert.deepEqual(await page.evaluate(()=>window.seeks),[46]);
    assert.equal(frames.length,1);
    assert.equal(frames[0].pathname,'/embed/DBl6x2K2Swc');
    assert.equal(frames[0].searchParams.get('hl'),'bn');
    assert.equal(frames[0].searchParams.get('origin'),'https://test.local');
    assert.equal(await tags.count(),25);
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForFunction(()=>[...document.querySelectorAll('#videoTutorial nav button')]
      .every(n=>n.scrollWidth===n.clientWidth && n.getBoundingClientRect().height>=44));
    const player = await dialog.locator('iframe').boundingBox();
    assert.ok(player.width>=200 && player.height>=200,JSON.stringify(player));
    assert.ok(await dialog.evaluate(el=>el.clientWidth===el.scrollWidth && el.querySelector('nav').clientHeight>=44));
    await tags.filter({hasText:'সাকসেস বুক'}).click();
    if (process.env.TUTORIAL_QA_DIR && w===390 && role==='admin') await dialog.screenshot({path:path.join(process.env.TUTORIAL_QA_DIR,'tutorial-test.png')});
    await tags.last().click();
    assert.deepEqual(await page.evaluate(()=>window.seeks),[46,216,564]);
    assert.equal(await tags.last().getAttribute('aria-current'),'time');
    assert.equal(frames.length,1);
    assert.deepEqual(await dialog.locator('iframe').boundingBox(),player);
    const initialLoads=loads;
    await close.click();
    await page.waitForFunction(()=>!history.state?.videoTutorial);
    assert.equal(await dialog.locator('iframe').count(),0);
    await button.click();
    await loader.waitFor({state:'hidden'});
    assert.equal(frames.length,2);
    assert.equal(loads,initialLoads);
    await page.goBack();
    await dialog.waitFor({state:'hidden'});
    assert.equal(new URL(page.url()).pathname,route);
    assert.equal(await dialog.locator('iframe').count(),0);
    if (route==='/login' && w===375) {
      await page.locator('#openBookGuide').click();
      await page.locator('#bookGuide [data-guide=close]').click();
      assert.equal(frames.length,2);
      await button.click();
      await loader.waitFor({state:'hidden'});
      assert.equal(frames.length,3);
      await page.context().setOffline(true);
      await page.locator('.magic-offline-notice').waitFor();
      await dialog.waitFor({state:'hidden'});
      assert.equal(await dialog.locator('iframe').count(),0);
      await page.context().setOffline(false);
      await page.locator('.magic-offline-notice').waitFor({state:'hidden'});
      assert.equal(frames.length,3);
      await button.click();
      await loader.waitFor({state:'hidden'});
      assert.equal(frames.length,4);
      await page.evaluate(()=>{window.position=395});
      await tags.nth(16).and(dialog.locator('[aria-current=time]')).waitFor();
      await page.evaluate(()=>{
        Object.defineProperty(document,'hidden',{value:true,configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      assert.ok(await page.evaluate(()=>window.paused));
      await page.evaluate(()=>window.playerEvents.onError());
      await dialog.locator('.tutorial-error button').waitFor();
      assert.equal(await dialog.locator('iframe').count(),0);
      assert.equal(frames.length,4);
      assert.equal(await dialog.locator('.tutorial-error a').getAttribute('href'),'https://www.youtube.com/watch?v=DBl6x2K2Swc&t=395s');
      await dialog.locator('.tutorial-error button').click();
      await loader.waitFor({state:'hidden'});
      assert.equal(frames.length,5);
      assert.equal(frames[4].searchParams.get('start'),'395');
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      assert.equal(loads,1);
    }
    assert.deepEqual(errors,[]);
  } catch(e) {
    console.error(name,e.message.slice(0,320),e.stack?.split('\n').find(l=>l.includes('mjs:')),errors);
    process.exitCode=1;
  } finally { await page.close(); }
}

const cases = [[320,568,'/'],[390,844,'/'],[1366,768,'/'],[320,640,'/login'],[375,812,'/login'],[740,360,'/login'],
  [320,640,'/home','master'],[375,812,'/home'],[390,844,'/home','admin'],[1366,768,'/home','master'],[375,812,'/home','admin',true],
  [360,740,'/login','user',true],[740,360,'/'],[900,650,'/home','admin'],[320,640,'/home','user',true]];
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  while (cases.length) await Promise.all(cases.splice(0,2).map(args=>check(browser,...args)));
} finally { await browser.close(); }
