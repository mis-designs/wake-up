import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read = file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const source = read('member-profile.js');
const model = source.slice(source.indexOf('const bn ='),source.indexOf('function account()'));
const {subscription,draft,packages,notes}=vm.runInNewContext(model+'\n;({subscription,draft,packages,notes})');
const at = Date.parse('2026-12-20T13:00:00Z');

test('Calendar days in Rome, including daylight saving and expiry today',()=>{
  for (const [expiry,expected] of [['2026-12-20',0],['2026-12-21',1],['2027-01-04',15],['2027-01-05',16],['2026-12-19',-1],['2026-12-20T12:59:59Z',-1],['2026-12-20T22:45:00Z',0],['2026-12-20T23:15:00Z',1]]) {
    assert.equal(subscription(expiry,at).days,expected);
  }
  assert.equal(subscription('2026-03-30',Date.parse('2026-03-28T23:15:00Z')).days,1);
  assert.equal(subscription('2026-10-26',Date.parse('2026-10-24T22:05:00Z')).days,1);
  assert.equal(subscription(null,at).unlimited,true);
  for (const missing of [undefined,'','not a date']) assert.equal(subscription(missing,at).unknown,true);
});

test('Renewal and public offers agree on every price, duration, name and contact',()=>{
  const html=read('index.html');
  assert.equal(packages.length,3);
  assert.equal((html.match(/class="plan-choice"/g)||[]).length,packages.length);
  for (const {days,label,bn,price} of packages) {
    const row=html.split('data-days="'+days+'">')[1].split('</button>')[0];
    assert.ok(row.includes('<strong>'+label+'</strong><small>'+bn+'</small>'));
    assert.ok(row.includes('<b>'+price+'</b>'));
  }
  for(const note of notes) assert.ok(html.includes(note));
  const contact=read('script.js').match(/const RENEW_WHATSAPP_NUMBER = "(\d+)"/)[1];
  assert.ok(source.includes('https://wa.me/'+contact+'?text='));
});

test('All renewal drafts apply the January rates without changing the existing expiry',()=>{
  const info=Object.freeze({days:11});
  const window=new EventTarget();
  const document=Object.assign(new EventTarget(),{hidden:true,documentElement:{toggleAttribute(){}}});
  vm.runInNewContext(read('starter-offer.js'),{window,document,Event,clearTimeout,
    Date:class extends Date {static now(){return Date.parse('2027-01-10T21:59:00Z');}}});
  const offer=window.MagicStarter.offer();
  for (const [i,description] of ['৯০ দিনের স্টার্টার প্যাকেজ (১০ ইউরো)','১৮০ দিনের প্লাস প্যাকেজ (২০ ইউরো)','৩৬৫ দিনের কমপ্লিট প্যাকেজ (৩০ ইউরো)'].entries()) {
    const message=draft(info,packages[i],offer);
    assert.match(message,/১১ দিন বাকি/);
    assert.ok(message.includes('১০ জানুয়ারি') && message.includes(description));
  }
  assert.match(draft(info,packages[0]),/৩০ দিনের স্টার্টার/);
});

test('Contact is opt-in and uses the selected Bangla package and current remaining time',()=>{
  for (const [i,price] of ['১০','২০','৪০'].entries()){
    const plan=packages[i];
    const text=draft({days:7},plan);
    assert.ok(text.includes('৭ দিন বাকি')&&text.includes(plan.label+'ের '+plan.bn)&&text.includes(price+' ইউরো'));
    assert.match(draft({days:0},plan),/আজ/);
    assert.match(draft({expired:true,days:-1},plan),/শেষ হয়ে গেছে/);
  }
  assert.doesNotMatch(source,/\bfetch\(/);
  assert.deepEqual(source.match(/localStorage\.setItem\(.+?\);/g),['localStorage.setItem(preferenceKey, JSON.stringify(preferences));']);
  assert.equal(source.match(/window\.open\(/g)?.length,1);
  assert.match(source,/button\.matches\('\.p-cta'\) && plan/);
});
test('switches are independent, per device and member, and default on',()=>{
  const stored=new Map(),events=[],attributes=new Map();
  const localStorage={getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)};
  const window={dispatchEvent:e=>events.push(e.type)};
  const code=source.slice(source.indexOf('let preferenceKey'),source.indexOf('const style=document'));
  const {syncPreferences:sync,togglePreference:toggle,enabled}=vm.runInNewContext(
    code+';({syncPreferences,togglePreference,enabled})',
    {localStorage,window,Event,surface:{querySelectorAll:()=>[]},root:{toggleAttribute:(attr,v)=>attributes.set(attr,v)}});
  const a='member-a/device-1';
  sync(a);
  assert.ok(enabled('edgeGlow'));
  toggle('edgeGlow');
  assert.equal(enabled('edgeGlow'),false);
  assert.ok(enabled('animations') && enabled('images'));
  toggle('images');
  assert.ok(enabled('animations') && !enabled('images'));
  assert.equal(attributes.get('data-quiz-plain-words'),true);
  toggle('animations');
  assert.equal(stored.size,1);
  assert.ok(!JSON.stringify([...stored]).includes(a));
  for (const other of ['member-b/device-1','member-a/device-2','']) {
    sync(other);assert.ok(enabled('animations') && enabled('images') && enabled('edgeGlow'));
  }
  sync(a);assert.ok(!enabled('animations') && !enabled('images') && !enabled('edgeGlow'));
  toggle('edgeGlow');
  assert.ok(!enabled('animations') && !enabled('images') && enabled('edgeGlow'));
  const [key]=stored.keys();
  stored.set(key,JSON.stringify({images:false,animations:true}));
  sync(a,true);assert.ok(enabled('edgeGlow') && enabled('animations') && !enabled('images'));
  assert.ok(events.every(e=>e==='magic-quiz-preferences'));
  stored.clear();sync(a,true);assert.ok(enabled('animations') && enabled('images'));
  localStorage.setItem=()=>{throw Error('blocked');};
  toggle('animations');assert.equal(enabled('animations'),false);
});
test('Member-only activation and versioned files on all four entry points',()=>{
  const src='/member-profile.js?v=6-install&plans=2';
  for(const file of ['quiz.html','quizbank.html','study-quiz.html','index.html','service-worker.js']){
    assert.equal(read(file).split(src).length,2);
  }
  assert.ok(read('index.html').includes('<template id="part-profile"><script src="'+src+'"'));
  assert.doesNotMatch(read('script.js'),/\bcheckRenewReminder\(/);
  assert.ok(source.includes('days>=0 && days<=15'));
  assert.ok(source.includes("icon('logout')+'Log out"));
  assert.ok(source.includes('window.MagicBookPopup.registerHistoryLayer'));
});
