// Run from the app root with Playwright/Chrome. No production pages or accounts.
import {createRequire} from 'node:module';
import {resolve,sep} from 'node:path';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const require = createRequire(resolve('package.json'));
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const sharp = require('sharp');
const root = process.cwd();
const bookImage = await sharp({create:{width:980,height:1480,channels:3,background:'#fcfcfc'}}).jpeg().toBuffer();
const origin = 'https://reader.test';
const phone = '390000000000',deviceId='reader-test-device';
const token = Buffer.from(JSON.stringify({phone,deviceId,purpose:'access',role:'user',exp:Date.now()+3600000,credentialRevision:1})).toString('base64url')+'.fixture';
const session = {phone,deviceId,role:'user',accessToken:token,accessTokenExpiresAt:Date.now()+3600000,lastValid:Date.now(),expiry:'2035-01-01'};
const browser = await chromium.launch({channel:process.env.QA_BROWSER || 'chrome',headless:true});
try {
  await Promise.all([
    checkReader(375,812,'magic-book',false),
    checkReader(320,568,'success-book',false),
    checkReader(390,844,'magic-book',true)
  ]);
} finally {
  await browser.close();
}

async function checkReader(width,height,book,android) {
  const path = '/'+book+'/capitolo-01';
  const p = await browser.newPage({
    viewport:{width,height}, isMobile:true, hasTouch:true,
    userAgent:android?'Mozilla/5.0 (Linux; Android 14) Mobile MagicBookViewer/1.3':undefined,
    serviceWorkers:'block', reducedMotion:width===375?'reduce':'no-preference'
  });
  p.setDefaultTimeout(7500);
  const reads = [],errors=[];
  let lost = false;
  p.on('pageerror',err => errors.push(err.message));
  await p.route('**/*',route => {
    const req = route.request(), url=new URL(req.url());
    if (url.origin!==origin) return route.abort();
    if (url.pathname==='/api/getPages') {
      const body = req.postDataJSON();
      reads.push(body.page);
      if (body.page===4&&!lost) {lost=true;return route.fulfill({status:503,json:{error:'offline'}})}
      if (body.page>5)return route.fulfill({status:404,json:{error:'not_found'}});
      return route.fulfill({contentType:'image/jpeg',body:bookImage,headers:{'X-Book-Last-Page':body.page===5?'1':'0'}});
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({json:{...session,success:true,items:[],pages:[],totalPages:0}});
    const file = resolve(root,url.pathname===path?'index.html':'.'+decodeURIComponent(url.pathname));
    if (!file.startsWith(root+sep)||!existsSync(file))return route.abort();
    return route.fulfill({path:file});
  });
  await p.addInitScript(user => {
    const saved = { ...user, loggedIn:true, user_session:JSON.stringify(user),
      client_auth_reset_version:'2026-04-device-reset-1', whatsapp_group_joined_or_clicked:true };
    for (const [k,v] of Object.entries(saved)) localStorage.setItem(k,String(v));
    let h = 2166136261;
    for (const c of user.phone)h=Math.imul(h^c.codePointAt(0),16777619);
    localStorage.setItem('whats_new_popup_show_count:mobile-ui-2026-08:'+user.phone,'3');
    localStorage.setItem('magicbook.road3d.v1.'+(h>>>0).toString(36),String(Date.now()));
    localStorage.setItem('magicbook.wordLearning.v1.'+(h>>>0).toString(36),JSON.stringify({disabled:true}));
  },session);
  await p.goto(origin+path);
  await p.locator('#viewer .page canvas').nth(1).waitFor();
  await p.waitForTimeout(350);
  assert.equal(await p.locator('html.android-webview').count(),Number(android));

  const client = await p.context().newCDPSession(p);
  const touch = (type,...points) => client.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id) => ({x,y,id}))});
  const viewer = p.locator('#viewer');
  const bounds = () => viewer.evaluate(v => {
    const sheet = v.querySelector('.page').getBoundingClientRect();
    return {x:v.scrollLeft,y:v.scrollTop,maxX:v.scrollWidth-v.clientWidth,maxY:v.scrollHeight-v.clientHeight,
      width:sheet.width,height:sheet.height,left:sheet.left,top:sheet.top,scale:visualViewport.scale};
  });
  const cx = Math.round(width/2),cy=Math.round(height*.42);
  async function gesture(points) {
    await touch('touchStart',...points(0));
    for (let step=1;step<=8;step++)await touch('touchMove',...points(step/8));
    await p.waitForTimeout(90);
    await touch('touchEnd');
    await p.waitForTimeout(150);
    return bounds();
  }
  const pinch = (from,to) => gesture(t => {
    const r = from+(to-from)*t;
    return [[cx-r,cy],[cx+r,cy]];
  });
  const swipe = (dx,dy) => gesture(t => [[cx+(t-.5)*dx,cy+(t-.5)*dy]]);

  const base = await bounds(), zoom=await pinch(44,110);
  assert.equal(zoom.scale,1);
  assert.ok(Math.abs(zoom.width/base.width-2.5)<.01,JSON.stringify(zoom));
  for (const [mid,edge,size] of [[cx,'left','width'],[cy,'top','height']]) {
    const pixel = zoom[edge]+zoom[size]*(mid-base[edge])/base[size];
    assert.ok(Math.abs(pixel-mid)<2,'same point under fingers');
  }
  const left = await swipe(-124,0),right=await swipe(124,0),up=await swipe(0,-124),down=await swipe(0,124);
  assert.ok(left.x>zoom.x+60&&right.x<left.x-60&&up.y>right.y+60&&down.y<up.y-60,'all four directions');

  // Dispatch the intermediate touchend that CDP cannot express with a finger still down.
  const carried = await viewer.evaluate(v => {
    const sheet = v.querySelector('.page');
    const finger = (identifier,clientX,clientY) => new Touch({identifier,clientX,clientY,target:sheet});
    const fire = (type,...touches) => sheet.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches}));
    const x = v.scrollLeft,y=v.scrollTop;
    const a = finger(1,100,230),b=finger(2,200,230);
    fire('touchstart',a,b);
    fire('touchend',b);
    fire('touchmove',finger(2,166,193));
    fire('touchcancel');
    fire('touchmove',finger(2,142,147));
    return [v.scrollLeft-x,v.scrollTop-y];
  });
  assert.deepEqual(carried,[34,37]);
  const diag = await swipe(-88,-88);
  assert.ok(diag.x>down.x+60&&diag.y>down.y+60,'diagonal drag');
  const fit = await pinch(130,40);
  assert.ok(fit.x===0&&fit.maxX===0&&fit.width===base.width,'pinch back to fit');
  const normal = await swipe(0,-120);
  assert.ok(normal.y>fit.y+50);
  await pinch(44,110);

  // Zoom must not request extra copies. A failed next page has to be recoverable on either side.
  const edge = side => viewer.evaluate((v,side) => v.scrollTo(side*v.scrollWidth,v.scrollHeight),side);
  for (let i=0;i<2&&!lost;i++) {
    const count = reads.length;
    await edge(1);
    await p.waitForFunction(n => document.querySelector('.viewer-retry-button')||document.querySelectorAll('#viewer .page').length>n,count);
  }
  const retry = p.locator('#viewer .viewer-retry-button');
  await retry.waitFor();
  for (const side of [1,0]) {
    await edge(side);
    const box = await retry.boundingBox();
    assert.ok(box.x>=0&&box.x+box.width<=width&&box.y>=0&&box.y+box.height<=height,'retry reachable');
  }
  assert.deepEqual(reads,[1,2,3,4]);
  await retry.tap();
  await p.locator('#viewer .page').nth(3).waitFor();
  assert.deepEqual(reads,[1,2,3,4,4]);
  const continuation = await p.locator('#viewer .page').nth(3).boundingBox();
  assert.equal(continuation.width,zoom.width);

  // On another page the full pinch range still follows the selected point.
  await viewer.evaluate(v => {
    const sheet = v.querySelectorAll('.page')[2];
    v.scrollTo((v.scrollWidth-v.clientWidth)/2,sheet.offsetTop+sheet.offsetHeight/3);
  });
  const third = p.locator('#viewer .page').nth(2);
  const before = await third.boundingBox();
  const maximum = await pinch(40,120);
  const after = await third.boundingBox();
  assert.equal(maximum.width,5*base.width);
  assert.ok(Math.abs((cy-before.y)*after.height/before.height+after.y-cy)<2);
  await viewer.evaluate(v => v.scrollTo(v.scrollWidth,v.scrollTop));
  await p.evaluate(book => window.openMagicBookPages({book:book==='magic-book'?'magic':'successbook',chapter:2,type:'chapter'}),book);
  await p.locator('#viewer .page canvas').first().waitFor();
  const reset = await bounds();
  assert.ok(reset.x===0&&reset.y===0&&reset.width===base.width,'chapter reset');
  assert.deepEqual(errors,[]);
  console.log(book,width,android?'WebView':'web','OK');
  await p.close();
}
