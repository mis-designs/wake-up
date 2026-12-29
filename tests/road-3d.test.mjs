import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { S3Client } from '@aws-sdk/client-s3';

const admin = '390000111222', student = '390000111223', deviceId = 'fixture-device';
Object.assign(process.env, {
  SESSION_SECRET:'test-road-session', ADMIN_PHONE_NUMBERS:admin,
  GAS_ACCESS_URL:'https://fixture.invalid/', GAS_SECRET:'fixture',
  BOOK_R2_ACCOUNT_ID:'test', BOOK_R2_ACCESS_KEY_ID:'fixture',
  BOOK_R2_SECRET_ACCESS_KEY:'fixture', BOOK_R2_BUCKET:'magicbook-assets'
});
const {default: api} = await import('../api/quiz.js');

async function request(phone, role, mode, method='POST', proof={}) {
  const payload = {phone, deviceId, purpose:'access', role, exp:Date.now()+60000, ...proof};
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', process.env.SESSION_SECRET).update(data).digest('base64url');
  const res = {
    headers:{}, setHeader(k,v){this.headers[k]=v;}, status(n){this.code=n;return this;},
    json(value){this.value=value;}, end(value){this.value=value;}
  };
  await api({method, headers:{authorization:'Bearer '+data+'.'+signature},
    [method==='GET'?'query':'body']:{phone, deviceId, mode, action:'getRoad3D'}}, res);
  assert.equal(res.headers['Cache-Control'],'private, no-store');
  assert.equal(res.headers['Vercel-CDN-Cache-Control'],'no-store');
  return res;
}

test('road access is checked before any asset read', async t => {
  const read = t.mock.method(S3Client.prototype,'send',async()=>{throw new Error('unexpected');});
  assert.equal((await request(student,'user','invalid')).code,400);
  assert.equal((await request(student,'user','studio','POST',{exp:1})).code,401);
  assert.equal((await request(student,'guest','studio')).code,403);
  assert.equal((await request(student,'admin','studio')).code,403);
  assert.equal((await request(student,'user','preview','POST',{exp:1})).code,401);
  assert.equal((await request(student,'user','preview','POST',{deviceId:'different-device'})).code,401);
  assert.equal((await request(student,'user','preview','GET')).code,405);
  assert.equal((await request(student,'guest','preview')).code,403);
  assert.equal(read.mock.callCount(),0);
});

test('one bounded read for concurrent viewers, rejects unreviewed content and evicts failed work', async t => {
  const read = t.mock.method(S3Client.prototype,'send',async()=>({
    ContentLength:3618972,Body:{transformToByteArray:async()=>Buffer.alloc(3618972)}
  }));
  const run = () => request(student,'user','preview');
  const results = await Promise.all([run(), run(), request(admin,'admin','studio')]);
  assert.deepEqual(results.map(r=>r.code),[503,503,503]);
  assert.equal(read.mock.callCount(),1);
  assert.equal(read.mock.calls[0].arguments[0].input.Key,'xyz3d/treD/PIAL_SIR_La_Strada_3D.html');
  assert.equal((await run()).code,503);
  assert.equal(read.mock.callCount(),2);
});

test('reviewed private export supplies distinct working documents from one read', {skip:!process.env.ROAD_HTML}, async t => {
  const bytes = readFileSync(process.env.ROAD_HTML);
  const read = t.mock.method(S3Client.prototype,'send',async()=>({
    ContentLength:bytes.length,Body:{transformToByteArray:async()=>bytes}
  }));
  const first = await request(student,'user','preview');
  const full = await request(admin,'admin','studio');
  const next = await request(student,'user','preview');
  assert.equal(read.mock.callCount(),1);
  for (const response of [first,full,next]) {
    assert.equal(response.code,200);
    assert.equal(response.headers['Content-Type'],'text/plain; charset=utf-8');
    assert.equal(response.headers['X-Content-Type-Options'],'nosniff');
    assert.ok(response.value.includes('roadEvent("ready")'));
    assert.ok(response.value.includes('Rn.onpointermove'));
    assert.ok(response.value.includes('id="model"'));
    const guide = response.value.match(/<dialog id="guide">([\s\S]*?)<\/dialog>/)?.[1] ?? '';
    assert.ok(guide.includes('Il plastico 3D'));
    assert.ok(guide.includes('<p lang="bn">'));
    assert.ok(guide.includes('nasconde i punti sul plastico.'));
    assert.equal(guide.match(/<p\b/g)?.length, 4);
    assert.doesNotMatch(guide, /<details|<summary|Riferimenti e limiti didattici|Modelli, suono e licenze|<pre>/);
    const credits = response.value.match(/<dialog id="credits"[^>]*>([\s\S]*?)<\/dialog>/)?.[1] ?? '';
    assert.ok(credits.includes('CC BY 4.0'));
    assert.ok(credits.includes('SIL OPEN FONT LICENSE'));
    assert.ok(response.value.includes('Ke("info").onclick=()=>Ke("credits").showModal()'));
    assert.ok(response.value.includes('Ke("help").onclick=()=>s.showModal()'));
    assert.ok(response.value.includes("connect-src 'none'"));
  }
  assert.ok(first.value.includes('<html lang="it" data-road-preview>'));
  assert.ok(first.value.includes('id="pins"'));
  assert.ok(first.value.includes("event.data!=='pial-road:studio'"));
  assert.ok(first.value.includes('let orbit = !Rr'));
  assert.ok(full.value.includes('id="catalog"'));
  assert.ok(!full.value.includes('let orbit = !Rr'));
  assert.ok(first.value===next.value);
  const studentLab = await request(student,'user','studio');
  assert.equal(studentLab.code,200);
  assert.ok(studentLab.value === full.value);
  assert.equal(read.mock.callCount(),1);
});

// Exercise the real Home scheduler with a deterministic clock and a stand-in
// frame. WebGL and the private R2 object aren't needed for cadence tests.
test('a successful first frame starts the cooldown, not the fetch or a failed visit', async () => {
  const { runInNewContext } = await import('node:vm');
  const view = readFileSync(new URL('../road-demo.js', import.meta.url),'utf8');
  const events = {}, data = new Map(), timeouts = new Map();
  let time = Date.UTC(2026,0,1), id = 0, requests = 0, shown = 0, hidden = false;
  let frame, signal, session = {phone:student, role:'user'};
  const controls = {}, messages = [];
  const root = {
    readStoredSession:()=>session, getCurrentSessionDeviceId:()=>deviceId,
    isAccessTokenUsable:()=>true, getCurrentAccessToken:()=>'signed',
    addEventListener:(key,handler)=>{events[key]=handler;}, WebGL2RenderingContext:true,DecompressionStream:true
  };
  const doc = {
    body:{append(){}}, documentElement:{classList:{contains:()=>false}},
    querySelector:()=>null, querySelectorAll:()=>[], addEventListener(){},
    getElementById:key=>key==='home'?{classList:{contains:()=>hidden}}:null,
    createElement() {
      frame = {contentWindow:{postMessage(type){messages.push(type);}}, focus(){}, remove(){}};
      return {
        classList:{add(){},toggle(){}},setAttribute(){},remove(){}, close(){},
        querySelector:s=>s==='iframe'?frame:(controls[s]??={remove(){}}),showModal(){shown++;}
      };
    }
  };
  runInNewContext(view, {
    document:doc,window:root,location:{pathname:'/home',href:'https://fixture.invalid/home'}, history:{},
    Date:{now:()=>time}, navigator:{onLine:true}, AbortController,
    MutationObserver:class{observe(){} disconnect(){}},
    localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},
    setTimeout(fn,delay){timeouts.set(++id,{fn,at:time+delay});return id;},
    clearTimeout(key){timeouts.delete(key);},
    fetch:(_url,options)=>{requests++;signal=options.signal;return new Promise(()=>{});}
  });
  const visit = () => {
    events.pageshow();
    events.pageshow();
    time += 1500;
    for(const [key,task] of [...timeouts]) if (task.at<=time) {timeouts.delete(key);task.fn();}
  };
  const message = (type,source=frame.contentWindow) => events.message({source,origin:'null',data:'pial-road:'+type});
  visit();
  assert.equal(requests,1);
  message('ready', {});
  assert.equal(shown,0);
  hidden=true;visit();
  assert.ok(signal.aborted);
  assert.equal(data.size,0);
  hidden=false;visit();
  message('failed');
  visit();
  assert.equal(requests,2);
  assert.equal(data.size,0);
  hidden=true;visit();hidden=false;visit();
  message('ready');
  assert.equal(shown,1);
  assert.equal(data.size,1);
  const enter = controls['.road-continue'].onclick;
  assert.equal(typeof enter, 'function');
  time+=30000;visit();
  assert.ok(!signal.aborted);
  assert.equal(controls['.road-clock'].hidden,true);
  assert.equal(controls['.road-continue'].onclick,enter);
  controls['.road-continue'].onclick();
  assert.equal(messages.at(-1),'pial-road:studio');
  assert.equal(requests,3);
  message('exit');
  assert.ok(signal.aborted);
  time+=5*3600000;visit();
  assert.equal(requests,3);
  time+=3600000;visit();
  assert.equal(requests,4);
  message('ready');
  controls['.road-continue'].onclick();
  assert.equal(messages.at(-1),'pial-road:studio');
  message('exit');
  visit();
  assert.equal(requests,4);
  session={role:'user',phone:'390000111224'};visit();
  assert.equal(requests,5);
  events['magicbook:logout']();
  assert.ok(signal.aborted);
});
