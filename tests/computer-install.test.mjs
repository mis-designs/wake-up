import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {computerGuide,desktopAction} from '../app-install.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const script = read('script.js');
const start = script.indexOf('(function initPwaInstallPrompt()');
const installer = script.slice(start, script.indexOf('})();', start) + 5);

function harness() {
  const window = new EventTarget();
  window.setTimeout = () => {};
  window.navigator = {userAgent:'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0'};
  const localStorage = {setItem(){}, removeItem(){}, getItem() {return '1';}};
  runInNewContext(installer,{window, navigator: window.navigator, localStorage,
    document: { getElementById: () => null }});
  const offer = prompt => {
    const event = Object.assign(new Event('beforeinstallprompt', {cancelable:true}),{prompt});
    window.dispatchEvent(event);
    assert.equal(event.defaultPrevented,true);
  };
  return {window,offer,pwa:window.MagicWebInstall};
}

test('one browser confirmation for repeated clicks, cancellation and a fresh offer after dismissal',async()=>{
  const {pwa,offer} = harness();
  let confirmations = 0;
  assert.equal(pwa.installed(),false);
  assert.equal(await pwa.request(),'unavailable');
  offer(async () => { confirmations++; return {outcome:'dismissed'}; });
  assert.equal(pwa.available(),true);
  assert.deepEqual(await Promise.all([pwa.request(),pwa.request()]),['dismissed','unavailable']);
  assert.equal(confirmations,1);
  assert.equal(pwa.installed(),false);
  offer(async () => {throw Error('expired');});
  assert.equal(await pwa.request(),'unavailable');
  offer(async () => ({outcome:'accepted'}));
  assert.equal(await pwa.request(),'accepted');
  assert.equal(pwa.installed(),true);
  assert.equal(pwa.available(),false);
});

test('installing from the address bar invalidates any pending prompt',async()=>{
  const {window,offer,pwa} = harness();
  offer(()=>assert.fail('stale prompt'));
  window.dispatchEvent(new Event('appinstalled'));
  assert.equal(pwa.installed(),true);
  assert.equal(await pwa.request(),'unavailable');
});

test('Chrome, Edge, Mac and other browsers have appropriate manual guidance',()=>{
  assert.equal(computerGuide('Chrome/130.0 Safari/537.36 Edg/130.0')[0],'Edge');
  assert.equal(computerGuide('Macintosh Chrome/130.0 Safari/537.36')[0],'Chrome');
  assert.match(computerGuide('Macintosh Version/18.0 Safari/605.1')[0],/^Safari/);
  assert.equal(computerGuide('Firefox/125.0')[0],'Usa Chrome o Edge');
});

test('the first desktop click invokes the browser synchronously, including without a saved event',async()=>{
  let count=0, finish;
  const nav = {install(...args) {
    count++;
    assert.equal(this,nav);
    assert.equal(args.length,0);
    return new Promise(resolve=>{finish=resolve;});
  }};
  const click=desktopAction(nav);
  const pending=click();
  assert.equal(count,1);
  assert.equal(await click(),'pending');
  assert.equal(count,1);
  finish();
  assert.equal(await pending,'accepted');
});

test('closing Chrome does not open a second prompt or a guide, and a new click works',async()=>{
  const {pwa,offer}=harness();
  let prompts=0, calls=0;
  offer(async()=>{ prompts++;return {outcome:'accepted'}; });
  const click=desktopAction({async install(){
    if (++calls===1) throw new DOMException('Cancelled','AbortError');
  }},pwa);
  assert.equal(await click(),'dismissed');
  assert.equal(await click(),'accepted');
  assert.equal(calls,2);
  assert.equal(prompts,0);
});

test('older browsers use a captured install event immediately, with help only when unavailable',async()=>{
  const {pwa,offer}=harness();
  let count=0;
  const nav = {onLine:false};
  const click=desktopAction(nav,pwa);
  offer(async()=>{count++;return {outcome:'dismissed'};});
  assert.equal(await click(),'unavailable');
  assert.equal(count,0);
  nav.onLine=true;
  const result=click();
  assert.equal(count,1);
  assert.equal(await result,'dismissed');
  assert.equal(await click(),'unavailable');
});

test('a blocked API offers an alternative only with another user gesture',async()=>{
  const {pwa,offer}=harness();
  offer(async()=>({outcome:'accepted'}));
  const click=desktopAction({install(){throw new DOMException('Blocked','SecurityError');}},pwa);
  assert.equal(await click(),'unavailable');
  assert.equal(pwa.available(),true);
  assert.equal(await click(),'accepted');
});

test('one master check for mobile browsers and Home shortcuts, none for native apps or installed desktop',async()=>{
  for (const [userAgent,maxTouchPoints,expected,standalone=false,platform] of [
    ['Windows NT 10.0 Chrome/130',10,'desktop'], ['Macintosh Version/18 Safari/605',0,'desktop'],
    ['Macintosh Version/18 Safari/605',5,'ios'],['iPhone',1,'ios'],['iPad',5,'ios'],
    ['iPhone CriOS/130',5,'ios'],['Linux; Android 14',5,true],
    ['Linux; Android 14',5,true,true],['Linux x86_64 Chrome/130',5,true,true,'Android'],
    ['iPhone',5,'ios',true],['Macintosh Version/18 Safari/605',5,'ios',true],
    ['iPhone MagicBookIOS/1',5,null,true],['Android 14 MagicBookVideo/1',5,null,true],
    ['Android 14 MagicBookViewer/1.3',5,null],['Windows NT 10.0 Chrome/130',0,null,true]
  ]) {
    const calls = [];
    const window = new EventTarget();
    window.matchMedia = query => ({matches: standalone && query === '(display-mode: standalone)'});
    const el = {classList:{contains:()=>false}};
    const document = Object.assign(new EventTarget(),{body:el,getElementById:()=>el});
    Object.assign(window,{getCurrentAccessToken:()=>'current',getCurrentSessionDeviceId:()=>'test',
      getCurrentSessionPhone:()=>'test',AccountRole:{status:()=>({master:true,expires:Date.now()+60000})}});
    runInNewContext(read('master-library.js'),{window,document,navigator:{userAgent,maxTouchPoints,
      standalone:standalone && /iPhone|Macintosh/.test(userAgent),userAgentData:{platform}},
      setTimeout:()=>0,clearTimeout,AbortController,MutationObserver:class {observe(){}},
      fetch:async (url,opts)=>{calls.push([url,JSON.parse(opts.body).installPreview]);return {ok:false};}});
    for(let i=0;i<3;i++) {
      window.dispatchEvent(new Event('pageshow'));
      window.dispatchEvent(new Event('online'));
    }
    assert.deepEqual(calls,expected === null ? [] : [['/api/getPages',expected]]);
    window.dispatchEvent(new Event('pagehide'));
  }
});

test('Android Home waits for connection, retries after a disconnect and stops on denial or logout',async()=>{
  const window = new EventTarget();
  const el = {classList:{contains:()=>false}};
  const document = Object.assign(new EventTarget(),{body:el,getElementById:()=>el});
  const navigator = {userAgent:'Android 14',onLine:false};
  let master=true, requests=0;
  Object.assign(window,{getCurrentAccessToken:()=>'current',getCurrentSessionDeviceId:()=>'test',
    getCurrentSessionPhone:()=>'test',matchMedia:()=>({matches:true}),
    AccountRole:{status:()=>({master,expires:Date.now()+60000})}});
  runInNewContext(read('master-library.js'),{window,document,navigator,
    setTimeout:()=>0,clearTimeout,AbortController,MutationObserver:class {observe(){}},
    fetch:async ()=>{
      if(++requests===1) { navigator.onLine=false; throw new Error('offline'); }
      return {ok:false,status:403};
    }});
  assert.equal(requests,0);
  const reconnect=async()=>{
    navigator.onLine=true;
    window.dispatchEvent(new Event('online'));
    await new Promise(resolve=>setImmediate(resolve));
  };
  await reconnect();
  assert.equal(requests,1);
  await reconnect();
  await reconnect();
  assert.equal(requests,2);
  master=false;
  window.dispatchEvent(new Event('storage'));
  await reconnect();
  assert.equal(requests,2);
});
