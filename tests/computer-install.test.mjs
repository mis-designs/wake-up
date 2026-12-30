import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {computerGuide} from '../app-install.mjs';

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
  assert.equal(computerGuide('Chrome/130.0 Safari/537.36 Edg/130.0')[0],'Microsoft Edge');
  assert.equal(computerGuide('Macintosh Chrome/130.0 Safari/537.36')[0],'Google Chrome');
  assert.match(computerGuide('Macintosh Version/18.0 Safari/605.1')[0],/^Safari/);
  assert.equal(computerGuide('Firefox/125.0')[0],'Usa Chrome o Edge');
});

test('repeated navigation makes one preview request per master session, independent of screen width',async()=>{
  for (const [userAgent,maxTouchPoints,expected] of [
    ['Windows NT 10.0 Chrome/130',10,'desktop'], ['Macintosh Version/18 Safari/605',0,'desktop'],
    ['Macintosh Version/18 Safari/605',5,true],['iPhone',1,true],['Linux; Android 14',5,true]
  ]) {
    const calls = [];
    const window = new EventTarget();
    const el = {classList:{contains:()=>false}};
    const document = Object.assign(new EventTarget(),{body:el,getElementById:()=>el});
    Object.assign(window,{getCurrentAccessToken:()=>'current',getCurrentSessionDeviceId:()=>'test',
      getCurrentSessionPhone:()=>'test',AccountRole:{status:()=>({master:true,expires:Date.now()+60000})}});
    runInNewContext(read('master-library.js'),{window,document,navigator:{userAgent,maxTouchPoints},
      setTimeout:()=>0,clearTimeout,AbortController,MutationObserver:class {observe(){}},
      fetch:async (url,opts)=>{calls.push([url,JSON.parse(opts.body).installPreview]);return {ok:false};}});
    for(let i=0;i<3;i++)window.dispatchEvent(new Event('pageshow'));
    assert.deepEqual(calls,[['/api/getPages',expected]]);
    window.dispatchEvent(new Event('pagehide'));
  }
});
