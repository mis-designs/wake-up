import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const read = file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const code = read('starter-offer.js');
const app = read('script.js');
const boundary = Date.parse('2027-01-10T23:00:00Z');

function fixture(initial=boundary-1000) {
  let now=initial, enabled=false, changes=0, next=0;
  const timers=new Map();
  const window=new EventTarget();
  const document=new EventTarget();
  document.documentElement={toggleAttribute(name,value){
    assert.equal(name,'data-starter-offer');
    enabled=value;
  }};
  window.addEventListener('magicbook:starter-change',()=>changes++);
  const context=vm.createContext({
    window,document,Event,
    Date:class extends Date {static now(){return now;}},
    setTimeout(cb,ms){timers.set(++next,{cb,ms});return next;},
    clearTimeout(id){timers.delete(id);}
  });
  vm.runInContext(code,context);
  return {context,window,document,timers,at:stamp=>{now=stamp;},state:()=>({enabled,changes})};
}

test('January prices last through January 10 in Rome, including on an open page',()=>{
  const f=fixture();
  const {active}=f.window.MagicStarter;
  assert.equal(active(Date.parse('2026-12-22T22:59:59Z')),false);
  assert.equal(active(Date.parse('2026-12-22T23:00:00Z')),true);
  assert.equal(active(Date.parse('2027-01-01T00:00:00+01:00')),true);
  assert.equal(f.window.MagicStarter.offer().headline, '30€-এ ৩৬৫ দিন');
  assert.equal(f.window.MagicStarter.offer().details, '10€-এ ৯০ দিন · 20€-এ ১৮০ দিন');
  assert.equal(active(boundary-1),true);
  assert.equal(active(boundary),false);
  vm.runInContext(code,f.context);
  f.window.dispatchEvent(new Event('pageshow'));
  assert.deepEqual(f.state(),{enabled:true,changes:1});
  assert.equal(f.timers.size,1);
  const [{cb,ms}]=f.timers.values();
  assert.ok(ms>=1000 && ms<1100);
  f.at(boundary+ms-1000);
  cb();
  assert.deepEqual(f.state(),{enabled:false,changes:2});
  assert.equal(f.window.MagicStarter.offer(),null);
  assert.equal(f.timers.size,0);
});

test('A hidden page stops its timeout and rechecks the offer on return',()=>{
  const f=fixture();
  f.window.dispatchEvent(new Event('pagehide'));
  assert.equal(f.timers.size,0);
  f.window.dispatchEvent(new Event('pageshow'));
  assert.equal(f.timers.size,1);
  f.document.hidden=true;
  f.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.timers.size,0);
  f.at(boundary);
  f.document.hidden=false;
  f.document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(f.state(),{enabled:false,changes:2});
  assert.equal(f.timers.size,0);
});

test('New and renewing users request the displayed price and duration for each package',()=>{
  const f=fixture();
  let target,phone='';
  Object.assign(f.context,{getCurrentSessionPhone:()=>phone,trialGuestMode:false,
    RENEW_WHATSAPP_NUMBER:'393663584525',openExternalUrl:url=>{target=new URL(url);}});
  vm.runInContext(app.slice(app.indexOf('function openJoinWhatsApp'),app.indexOf('function updateLoginTimeGreeting')),f.context);
  const message=(price,key)=>{
    target=null;
    f.context.openJoinWhatsApp(price,key);
    assert.equal(target.origin+target.pathname,'https://wa.me/393663584525');
    return target.searchParams.get('text');
  };
  for (const [price,days,description] of [
    ['10€','90','৯০ দিনের স্টার্টার'],['20€','180','১৮০ দিনের প্লাস'],['30€','365','৩৬৫ দিনের কমপ্লিট']
  ]) {
    phone='';
    const join=message(price,days);
    assert.ok(join.includes('১০ জানুয়ারি') && join.includes(price) && join.includes(description));
    assert.match(join,/নিতে চাই/);
    phone='fixture';
    const renew=message(price,days);
    assert.ok(renew.includes(price) && renew.includes(description));
    assert.match(renew,/রিনিউ/);
  }
  f.at(boundary);
  assert.match(message('10€','30'),/৩০ দিনের.*10€/);
  assert.match(message('20€','90'),/৯০ দিনের.*20€/);
  assert.match(message('40€','365'),/৩৬৫ দিনের.*40€/);
  assert.doesNotMatch(message(),/৯০|৩০|10€/);
});

test('Expiry reminders and promo drafts follow the same campaign boundary',()=>{
  const f=fixture();
  f.context.MagicStarter=f.window.MagicStarter;
  vm.runInContext(app.slice(app.indexOf('function toBanglaDigits'),app.indexOf('function showBanglaRenewPopup')),f.context);
  const messages=()=>[f.context.getExpiringBanglaMessage(3),f.context.getExpiredBanglaMessage(),f.context.getPromoBanglaMessage()];
  for(const text of messages()){
    assert.ok(text.includes('১০ জানুয়ারি পর্যন্ত'));
    assert.ok(text.includes('১৮০ দিন — ২০€'));
    assert.ok(text.includes('৩৬৫ দিন — ৩০€'));
    assert.doesNotMatch(text,/৪০€|ডিসেম্বর/);
  }
  f.at(boundary);
  for(const text of messages()) assert.doesNotMatch(text,/জানুয়ারি|১৮০ দিন/);
});

test('Welcome and member Home use one shared, versioned promotion and keep both admin tools private',()=>{
  const html=read('index.html');
  const path='/starter-offer.js?v=2-january';
  assert.equal(html.split(path).length,2);
  assert.equal(html.split('data-starter-link').length,3);
  assert.ok(read('service-worker.js').includes('"'+path+'"'));
  assert.ok(read('member-profile.js').includes("import('"+path+"')"));
  const tools=html.split('<nav class="home-admin-pair"')[1].split('</nav>')[0];
  assert.match(tools,/href="\/admin\/aula" id="classroomEntry" hidden/);
  assert.match(tools,/id="videoGalleryEntry" type="button" hidden/);
  assert.ok(read('android-study-shell.js').includes('bank.after(shortcuts)'));
});
