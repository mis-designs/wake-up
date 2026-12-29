import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { S3Client } from '@aws-sdk/client-s3';
import sharp from 'sharp';

const phone = '39123456789', deviceId = 'fixture_device';
Object.assign(process.env, {
  SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
  GAS_ACCESS_URL: 'https://access.invalid', GAS_SECRET: 'fixture',
  BOOK_R2_BUCKET: 'fixture', BOOK_R2_ACCOUNT_ID: 'fixture',
  BOOK_R2_ACCESS_KEY_ID: 'fixture', BOOK_R2_SECRET_ACCESS_KEY: 'fixture'
});
const { default: pages } = await import('../api/getPages.js');
const jpeg = await sharp({create:{width:320,height:480,channels:3,background:'white'}}).jpeg().toBuffer();

async function call(body = {}, proof = {}) {
  const payload = {purpose:'access',role:'user',phone,deviceId,exp:Date.now()+60000,...proof};
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256',process.env.SESSION_SECRET).update(data).digest('base64url');
  const headers = proof === null ? {} : {authorization:'Bearer '+data+'.'+signature};
  const res = {
    code:200, headers:{},
    setHeader(k,v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.code = code; return this; },
    json(value) { this.body = value; }, send(value) { this.body = value; }
  };
  await pages({method:'POST',headers,body:{phone,deviceId,book:'successbook',type:'chapter',chapter:1,page:1,...body}},res);
  assert.match(res.headers['cache-control'], /private, no-store/);
  return res;
}

test('Success Book is available on three shelves, with all chapter thumbnails and clean routes', () => {
  const home = readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.equal(home.match(/aria-label="Apri Success Book"/g).length,3);
  const desktop = home.split('<template id="desktopBooks">')[1].split('</section>')[0];
  assert.deepEqual([...desktop.matchAll(/<button class="([^"]+)"/g)].map(m=>m[1]),
    ['book-cover-success','member-quiz-open','book-cover-magic']);
  const buttons = desktop.match(/<button[^]*?<\/button>/g);
  assert.match(buttons[1],/new_quiz_book_cover_2027\.webp/);
  const mockup = '/assets/success-book/quiz-cover.webp';
  const digest = crypto.createHash('sha256').update(readFileSync(new URL('..'+mockup,import.meta.url))).digest('hex').slice(0,12);
  const mobileCover = mockup + '?v=' + digest;
  assert.ok(readFileSync(new URL('../service-worker.js',import.meta.url),'utf8').includes(mobileCover));
  assert.doesNotMatch(buttons[0], /<small|\p{Nd}+\s*(?:টি\s*)?(?:অধ্যা|capitoli|chapters)/iu);
  for (const button of buttons) {
    assert.equal((button.match(/class="book-tap" aria-hidden="true"/g) || []).length,1);
    assert.match(button,/src="\/icons\/clich_here\.svg"/);
  }
  for (const start of ['<div class="native-books">','<section class="member-library phone-books" aria-label="Libri">']) {
    const shelf = home.split(start)[1].split(start.includes('native') ? '</div>' : '</section>')[0];
    assert.equal(shelf.replace(/<[^>]+>/g,'').trim(),'');
    assert.equal((shelf.match(/class="book-tap"/g) || []).length,3);
    assert.equal((shelf.match(/width="319" height="237"/g) || []).length,2);
    assert.equal((shelf.match(/<button[^>]+aria-label=/g) || []).length,3);
    const covers = shelf.match(/<button[^]*?<\/button>/g);
    assert.match(covers[0],/magic-cover\.webp/);
    assert.match(covers[1],/onclick="openQuizBookStudy\(\)"/);
    const source = start.includes('native') ? 'src' : 'data-src';
    assert.ok(covers[1].includes(' '+source+'="'+mobileCover+'"'));
    assert.match(covers[1],/width="575" height="439"[^>]+loading="lazy"/);
    assert.match(covers[2],/showSuccessBook\(\)/);
  }
  const chapters = [...home.matchAll(/data-success-chapter="(\d+)"/g)].map(m=>Number(m[1]));
  assert.deepEqual(chapters,Array.from({length:18},(_,i)=>i+1));
  for (const n of ['cover', 'magic-cover', ...chapters.map(n=>String(n).padStart(2,'0'))]) {
    const path = '/assets/success-book/'+n+'.webp';
    assert.ok(home.includes(path) && existsSync(new URL('..'+path,import.meta.url)));
  }
  assert.ok(readFileSync(new URL('../vercel.json',import.meta.url),'utf8').includes('/success-book/:path*'));
});

test('Each Success Book chapter has its own Bangla subtitle and an edge-to-edge image', () => {
  const page = readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const css = readFileSync(new URL('../success-book.css',import.meta.url),'utf8');
  const cards = [...page.matchAll(/data-success-chapter="(\d+)"[^]*?<\/button>/g)];
  assert.equal(cards.length,18);
  for (const [markup,id] of cards) {
    assert.match(markup, /<strong[^>]*>[^<]+<\/strong><span lang="bn">[\u0980-\u09ff ]+<\/span>/u);
    assert.match(markup, /class="success-art"><img /);
    const thumbnail = id === '11' ? '12' : id === '12' ? '11' : id.padStart(2,'0');
    assert.ok(markup.includes('/success-book/'+thumbnail+'.webp'));
  }
  assert.match(css, /\[lang="bn"\][^}]*'Anek Bangla'/);
  assert.match(css, /\.success-art img\s*\{[^}]*object-fit:cover/);
});

test('Valid members get watermarked pages from the private archive without a second login', async t => {
  const keys = [];
  t.mock.method(S3Client.prototype,'send',async command=>{
    const key = command.input.Key;
    keys.push(key);
    return {Body:{transformToByteArray:async()=>jpeg}};
  });
  for (const [chapter,page,expected] of [
    [1,1,'strada/strada-page-001.jpg'],
    [10,10,'pannelli_integrativi/pnanelli_integrativi-page-010.jpg'],
    [12,1,'word_meaning_with_photos/word_meaning_with_photos-page-001.jpg'],
    [12,2,'word_meaning_with_photos/word_meaning_with_photos-page-002.jpg'],
    [12,23,'word_meaning_with_photos/word_meaning_with_photos-page-023.jpg'],
    [13,1,'quiz_sugli_errori_commessi_più_frequentemente/quiz_sugli_errori_commessi_più_frequentemente-page-001.jpg'],
    [18,4,'tipi_di_veicoli/tipi_di_veicoli-page-004.jpg']
  ]) {
    const res = await call({chapter,page,filePrefix:'ignore',path:'ignore'});
    assert.equal(res.code,200);
    assert.equal(keys.at(-1),'books/success_book/'+expected);
    assert.equal(res.headers['content-type'],'image/jpeg');
    assert.equal(res.headers['x-book-last-page'],[10,18].includes(chapter) || page === 23 ? '1' : undefined);
    assert.ok(Buffer.isBuffer(res.body));
    assert.notDeepEqual(res.body,jpeg);
  }
  assert.equal(keys.length,7);
  assert.equal((await call({book:'magic'})).code,200);
  assert.equal(keys.at(-1),'books/magic-book/cap1/magic book-1_page-0001.jpg');
});

test('Missing access, wrong device, invalid chapters and preview requests cannot read objects', async t => {
  const storage = t.mock.method(S3Client.prototype,'send',async()=>{ throw Object.assign(new Error(),{name:'NoSuchKey'}); });
  for (const proof of [null,{purpose:'trial'},{phone:'39000000000'},{deviceId:'different'},{exp:0}]) {
    assert.equal((await call({},proof)).code,401);
  }
  for (const body of [{chapter:'../'},{chapter:0},{chapter:19},{chapter:1.5},{page:0},{type:'exam'},{book:'other'}]) {
    assert.equal((await call(body)).code,400);
  }
  for (const action of ['driverPreview','desktopLibraryPreview']) assert.equal((await call({action})).code,403);
  assert.equal((await call({chapter:12,page:24})).code,404);
  assert.equal(storage.mock.callCount(),0);
  assert.equal((await call({chapter:3})).code,404);
  assert.equal(storage.mock.callCount(),1);
});
