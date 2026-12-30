import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const phone = '39123456789', removedPhone = '39987654321', deviceId = 'fixture_device';
Object.assign(process.env, {
  SESSION_SECRET: 'security-fixture', ADMIN_PHONE_NUMBERS: phone,
  GAS_ACCESS_URL: 'https://access.invalid', GAS_SECRET: 'fixture', GAS_ADMIN_KEY: 'fixture',
  QUIZ_GAS_URL: 'https://quiz.invalid', QUIZ_PROXY_SECRET: 'fixture',
  BOOK_R2_BUCKET: 'fixture', BOOK_R2_ACCOUNT_ID: 'fixture',
  BOOK_R2_ACCESS_KEY_ID: 'fixture', BOOK_R2_SECRET_ACCESS_KEY: 'fixture'
});
const { default: admin, verifyAdminToken } = await import('../api/admin.js');
const { default: auth } = await import('../api/auth.js');
const { default: pages } = await import('../api/getPages.js');
const { default: installer } = await import('../api/app-install.js');
const { default: masterLibraryAuth } = await import('../lib/master-admin.cjs');
const { default: quiz } = await import('../api/quiz.js');
const sign = payload => {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return encoded + '.' + crypto.createHmac('sha256', process.env.SESSION_SECRET).update(encoded).digest('base64url');
};
const session = (who = phone, role = 'admin') => ({ phone: who, sessionPhone: who, deviceId,
  accessToken: sign({ purpose: 'access', phone: who, deviceId, role, exp: Date.now() + 60000 }) });
async function call(handler, body, headers = {}) {
  const res = { code: 200, headers: {}, setHeader(k,v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  await handler({ method: 'POST', body, headers }, res);
  return res;
}
test('installer dialog, preparation and both APK parts require a current master on this device', async t => {
  const code = crypto.randomBytes(24).toString('hex');
  process.env.master_admin = code;
  t.after(() => { delete process.env.master_admin; });
  const claims = masterLibraryAuth.loginClaims({code,isAdmin:true});
  const valid = {purpose:'access',phone,deviceId,role:'admin',exp:Date.now()+60000,...claims};
  for (const [token,status] of [
    ['',401], [sign({...valid,role:'user'}),403], [session().accessToken,403],
    [sign({...valid,exp:1}),401], [sign({...valid,deviceId:'different'}),401],
    [sign({...valid,masterAdminRevision:'0'.repeat(64)}),403], [sign(valid),200]
  ]) {
    const authorization = 'Bearer ' + token;
    const dialog = await call(pages,{action:'driverPreview',phone,deviceId,installPreview:true},{authorization});
    assert.equal(dialog.code,status);
    if (status===200) assert.match(dialog.body.installDialog,/id="masterInstaller"/);
    else assert.equal(dialog.body.installDialog,undefined);
    const ios = await call(pages,{action:'driverPreview',phone,deviceId,installPreview:'ios'},{authorization});
    assert.equal(ios.code,status);
    if (status===200) {
      const guide = ios.body.installDialog;
      assert.match(guide, /id="installGuide">/);
      assert.match(guide, /Condividi[\s\S]+Aggiungi alla<br>schermata Home/);
      assert.equal(guide.match(/<li>/g)?.length,2);
      assert.equal(guide.match(/lang="bn"/g)?.length,1);
      assert.doesNotMatch(guide,/\.apk|installOptions|installBack|installDesktop|type="file"|installAndroid|installApple/i);
      assert.match(ios.headers['cache-control'],/no-store/);
    } else assert.equal(ios.body.installDialog,undefined);
    const computer = await call(pages,{action:'driverPreview',phone,deviceId,installPreview:'desktop'},{authorization});
    assert.equal(computer.code,status);
    if (status===200) {
      assert.match(computer.body.installDialog,/id="installDesktop"/);
      assert.doesNotMatch(computer.body.installDialog,/\.apk|installAndroid|installApple|type="file"/i);
      assert.doesNotMatch(dialog.body.installDialog,/installDesktop/);
      assert.match(computer.headers['cache-control'],/no-store/);
    } else assert.equal(computer.body.installDialog,undefined);
    for (const part of ['0','1']) {
      for (const operation of ['prepare','read']) {
        if (status===200 && operation==='read') continue;
        const reply = await call(installer,Buffer.from('unapproved'),{authorization,'x-app-phone':phone,
          'x-app-device':deviceId,'x-app-operation':operation,'x-app-part':part});
        assert.equal(reply.code,status===200?422:status);
        assert.match(reply.headers['cache-control'],/private, no-store/);
        assert.equal(reply.headers['vercel-cdn-cache-control'],'no-store');
      }
    }
  }
});

test('desktop library markup is delivered only to a currently verified master and is never cached', async () => {
  const code = crypto.randomBytes(24).toString('hex');
  process.env.master_admin = code;
  try {
    const claims = masterLibraryAuth.loginClaims({code,isAdmin:true});
    for (const [role, extra, status] of [['user',{},403], ['admin',{},403], ['admin',claims,200]]) {
      const token = sign({purpose:'access',phone,deviceId,role,exp:Date.now()+60000,...extra});
      const result = await call(pages,{action:'desktopLibraryPreview',phone,deviceId},{authorization:'Bearer '+token});
      assert.equal(result.code,status);
      assert.equal(result.body.masterDrive === true,status===200);
      const mobile = await call(pages,{action:'driverPreview',phone,deviceId,masterDrive:true},{authorization:'Bearer '+token});
      assert.equal(mobile.code,status);
      assert.equal(mobile.body.masterDrive === true,status===200);
      assert.equal(mobile.body.markup,undefined);
      assert.match(mobile.headers['cache-control'],/no-store/);
      assert.match(result.headers['cache-control'],/no-store/);
      if (status===200) assert.match(result.body.markup,/বই পড়ুন/);
      else assert.equal(result.body.markup,undefined);
    }
    const guest = await call(pages,{action:'desktopLibraryPreview',phone,deviceId});
    const denied = await call(pages,{action:'driverPreview',phone,deviceId,masterDrive:true});
    assert.equal(denied.code,401);
    assert.equal(denied.body.masterDrive,undefined);
    assert.equal(guest.code,401);
  } finally { delete process.env.master_admin; }
});
test('only animal scenes go to learners and private history still requires a current master',async t=>{
  const code=crypto.randomBytes(24).toString('hex');
  process.env.master_admin=code;
  t.after(()=>{delete process.env.master_admin;});
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(new URL(url).hostname,'access.invalid');
    return Response.json({success:true,All_quiz:1});
  });
  const claims=masterLibraryAuth.loginClaims({code,isAdmin:true});
  for (const [role,extra,allowed] of [['user',{},false],['admin',{},false],['admin',claims,true],
    ['admin',{...claims,masterAdminRevision:'a'.repeat(64)},false]]) {
    const token=sign({purpose:'access',role,phone,deviceId,exp:Date.now()+60000,...extra});
    for (const [action,mode,topic] of [['getQuiz',''],['getStudyQuiz',''],['getQuiz','allquiz'],['getQuiz','allstudy'],['getAllStudyPage',''],
      ['getQuiz','allstudy','tp0074_animali-domestici'],['getAllStudyPage','','tp0075_animali-selvatici']]) {
      const res={headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v},status(code){this.code=code;return this},json(body){this.body=body;return this}};
      await quiz({method:'GET',query:{action,mode,phone,deviceId,chapters:topic?'2':'1',topic,masterDrive:'true',quizMoments:'true',animalMoments:'true'},headers:{authorization:'Bearer '+token}},res);
      assert.equal(res.code,200,action+mode+' '+res.body?.error);
      assert.equal(res.body.masterDrive===true,allowed,action+mode);
      assert.equal(res.body.quizMoments===true,role==='admin',action+mode);
      if (topic || action==='getAllStudyPage') assert.equal(res.body.animalMoments===true,role==='user'&&!!topic,topic||action);
      if (role==='user') {
        assert.ok(!res.body.canSeeAnswerHints && !res.body.canUploadAudio);
        assert.ok(res.body.quiz.every(row=>!Object.hasOwn(row,'admin_correct_answer')));
      }
      assert.match(res.headers['cache-control'],/no-store/);
    }
    const cross=await call(pages,{action:'driverPreview',phone,deviceId:deviceId+'_other'},{authorization:'Bearer '+token});
    assert.notEqual(cross.body.masterDrive,true);
  }
});
test('revoked admin token cannot read or mutate accounts, or upload/delete audio', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return Response.json({ success: true }); });
  for (const action of ['list', 'create', 'update', 'delete', 'reset_devices']) {
    const res = await call(admin, { ...session(removedPhone), action });
    assert.equal(res.code, 403, action); assert.equal(res.body.error, 'admin_required');
  }
  for (const action of ['saveQuizAudio', 'createQuizAudioUpload', 'deleteQuizAudio', 'getQuizAudioAdminOverview']) {
    const res = await call(quiz, { ...session(removedPhone), action });
    assert.equal(res.code, 403, action); assert.equal(res.body.error, 'admin_forbidden');
  }
  assert.equal(calls, 0, 'rejected sessions never reach external services');
});
test('current admin still lists users once; ordinary users cannot gain admin rights', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return Response.json({ success: true, list: [] }); });
  const res = await call(admin, { ...session(), action: 'list' });
  assert.equal(res.code, 200); assert.equal(res.body.success, true); assert.equal(calls, 1);
  const denied = await call(admin, { ...session(phone, 'user'), action: 'delete' });
  assert.equal(denied.code, 403); assert.equal(calls, 1);
});
test('quiz session refresh preserves current roles and downgrades removed administrators without extra reads', async t => {
  t.mock.method(globalThis, 'fetch', async () => { assert.fail('valid token needs no remote read'); });
  for (const [who, role, expected] of [[phone,'admin','admin'],[removedPhone,'admin','user'],[phone,'user','user']]) {
    const res = await call(quiz, { ...session(who, role), action: 'refreshQuizSession' });
    assert.equal(res.code, 200);
    assert.equal(JSON.parse(Buffer.from(res.body.quizSessionToken.split('.')[0], 'base64url')).role, expected);
    assert.equal(res.headers['cdn-cache-control'], 'no-store');
    assert.equal(res.headers['vercel-cdn-cache-control'], 'no-store');
  }
});
test('lesson audio only requests a word issued to the current account and reuses concurrent reads',async t=>{
  const media = t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(new URL(url).searchParams.get('text'),'Velocità');
    return Response.json({audio:'SUQzAAAA'});
  });
  const speechToken = sign({phone,deviceId,purpose:'study-word-it',spokenIt:'Velocità',exp:Date.now()+60000});
  const play = {action:'getStudyWordAudio', ...session(), vocabulary:{speechToken}};
  for (const [options,code] of [
    [{...session(phone,'guest')},403], [{...session(removedPhone)},403],
    [{accessToken:sign({phone,deviceId,purpose:'access',role:'user',exp:Date.now()-1})},401],
    [{...session(removedPhone,'user')},400],
    [{accessToken:''},401], [{vocabulary:[]},400], [{vocabulary:{speechToken:[speechToken]}},400],
    [{vocabulary:{speechToken:play.accessToken}},400]
  ]) {
    assert.equal((await call(quiz,{...play,...options})).code,code);
  }
  assert.equal(media.mock.callCount(),0);
  const results = await Promise.all([call(quiz,play),call(quiz,JSON.stringify(play)),call(quiz,{...play,...session(phone,'user')})]);
  for(const res of results){
    assert.equal(res.code,200);
    assert.equal(res.body.audio,'SUQzAAAA');
    assert.match(res.headers['cache-control'],/no-store/);
  }
  assert.equal(media.mock.callCount(),1);
});
test('malformed and oversized JSON is rejected before contacting any service', async t => {
  t.mock.method(globalThis, 'fetch', async () => { assert.fail('invalid body contacted upstream'); });
  for (const handler of [admin, auth, pages]) {
    for (const body of ['{', 'null', '[]', '7', '"text"', [], 7]) {
      const res = await call(handler, body); assert.equal(res.code, 400, JSON.stringify(body));
    }
    for (const body of [' '.repeat(17000) + '{}', { text: 'a'.repeat(17000) }]) {
      assert.equal((await call(handler, body)).code, 413);
    }
    assert.equal((await call(handler, {}, { 'content-length': '20000' })).code, 413);
  }
});
test('signed malformed claims fail closed without throwing', () => {
  for (const claims of [null, [], { purpose:'access', phone, deviceId, role:'admin', exp:'never' }]) {
    assert.equal(verifyAdminToken(sign(claims), phone, deviceId).ok, false);
  }
});
