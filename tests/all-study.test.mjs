import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { getFigureDetail } from "../figure-catalog.mjs";
import { createHash, createHmac } from "node:crypto";
import master from "../lib/master-admin.cjs";
import topicVideoService from "../lib/quiz-video.cjs";
import videoArchive from "../lib/video-archive.cjs";
import { S3Client } from "@aws-sdk/client-s3";
import videoFixture from "./fixtures/video-r2.cjs";
import { studyWordCounts } from "../lib/study-word-counts.mjs";
import { allAudioIdentity, studyChapters, studyPage } from "../lib/all-study.mjs";

const phone = "390000111222", deviceId = "fixture-device";
Object.assign(process.env, {SESSION_SECRET: "study-test-signing", master_admin: "fixture-private-study-master", ADMIN_PHONE_NUMBERS: phone, GAS_ACCESS_URL: "https://fixture.invalid/", GAS_SECRET: "fixture"});
Object.assign(process.env,{QUIZ_GAS_URL:'https://voice.invalid/',QUIZ_PROXY_SECRET:'fixture'});
const {default: api} = await import("../api/quiz.js");
function token(role, verified = false) {
  const payload = {phone, deviceId, purpose: "access", role, exp: Date.now()+600000};
  if (verified) Object.assign(payload, master.loginClaims({code: process.env.master_admin, isAdmin: true}));
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return encoded+"."+createHmac("sha256",process.env.SESSION_SECRET).update(encoded).digest("base64url");
}
async function request(attrs, accessToken, method = "GET", quizSessionToken = "") {
  const res = {setHeader(){}, status(code){this.code=code;return this;}, json(data){this.data=data;return this;}, end(data){this.data=data;return this;}};
  await api({method, headers:{authorization:"Bearer "+accessToken,"x-quiz-session":quizSessionToken},
    [method==="GET"?"query":"body"]:{phone,deviceId,...attrs}},res);
  return res;
}
test("one complete video index covers repeated learner draws and study, never anonymous or admin requests", async t => {
  for (const suffix of ["ACCOUNT_ID", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY"]) {
    const key = "QUIZ_VIDEO_R2_" + suffix, old = process.env[key];
    process.env[key] = "fixture";
    t.after(() => old === undefined ? delete process.env[key] : process.env[key] = old);
  }
  videoArchive.invalidate("quiz");
  t.after(() => videoArchive.invalidate("quiz"));
  const reads = [];
  t.mock.method(S3Client.prototype, "send", async command => {
    reads.push(command.input.Prefix);
    return { IsTruncated: false, CommonPrefixes: [] };
  });
  t.mock.method(globalThis, "fetch", async () => Response.json({success: true, Quiz_bank: 1}));
  const base = { action: "getStudyQuiz", chapters: "1", mediaIndex: "1" };
  const user = token("user");
  assert.equal((await request({ ...base, action: "getAllStudyPage" }, "")).code, 401);
  assert.equal((await request(base, token("admin", true))).data.missingVideos, undefined);
  assert.equal((await request({ ...base, mediaIndex: undefined }, user)).data.missingVideos, undefined);
  assert.deepEqual(reads, []);
  for (const options of [{}, { action: "getAllStudyPage" }, ...["", "exam80", "allquiz", "allstudy"].map(mode => ({ action: "getQuiz", mode }))]) {
    const res = await request({ ...base, ...options }, user);
    assert.equal(res.code, 200, JSON.stringify(options));
    assert.ok(res.data.quiz.length > 0);
    assert.deepEqual(res.data.missingVideos?.ids, res.data.quiz.map(q => q.id), JSON.stringify(options));
    assert.ok(res.data.missingVideos.ttlMs > 0 && res.data.missingVideos.ttlMs <= 60000);
    assert.deepEqual(Object.keys(res.data.missingVideos).sort(), ["ids", "ttlMs"]);
    if (options.action === "getQuiz") assert.ok(res.data.quiz.every(q => q.correct === undefined));
  }
  assert.deepEqual(reads, ["xyz3d/quiz-v1/"]);
  videoArchive.invalidate("quiz");
  t.mock.method(videoArchive, "missingQuizVideos", async () => { throw Error("index unavailable"); });
  const fallback = await request(base, user);
  assert.equal(fallback.code, 200);
  assert.equal(fallback.data.missingVideos, undefined);
});

test("a slow media list cannot hold the learner's quiz open", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let release;
  const started = Promise.withResolvers();
  t.mock.method(videoArchive, "missingQuizVideos", () => new Promise(resolve => {
    release = resolve;
    started.resolve();
  }));
  const pending = request({ action: "getStudyQuiz", chapters: "1", mediaIndex: "1" }, token("user"));
  await started.promise;
  t.mock.timers.tick(350);
  const result = await pending;
  assert.equal(result.code, 200);
  assert.equal(result.data.missingVideos, undefined);
  release({ ids: [result.data.quiz[0].id], ttlMs: 60000 });
  await new Promise(setImmediate);
  assert.equal(result.data.missingVideos, undefined);
});

test("visible questions skip only confirmed absences, including repeated mounts, until expiry", async () => {
  let now = 0;
  const calls = [];
  const window = { addEventListener() {} };
  const document = { createElement: () => ({ isConnected: true, setAttribute() {}, addEventListener() {}, removeEventListener() {} }) };
  class IntersectionObserver {
    constructor(callback) { this.callback = callback; }
    observe() { this.callback([{ isIntersecting: true }]); }
    disconnect() {}
  }
  runInNewContext(readFileSync(new URL("../quiz-video.js", import.meta.url), "utf8"), {
    window, document, IntersectionObserver, AbortController, setTimeout, clearTimeout, queueMicrotask,
    Date: { now: () => now }
  });
  const video = window.MagicQuizVideo;
  const rows = Array.from({length: 30}, (_, id) => ({ id, question: "Test " + id }));
  video.applySheetIndex(rows, { ids: rows.slice(1).map(q => q.id), ttlMs: 2000 });
  const mount = question => video.createButton({ question, isCurrent: () => true,
    request: async () => { calls.push(question.id); return { available: true }; } });
  rows.forEach(mount);
  await new Promise(setImmediate);
  rows.forEach(mount);
  await new Promise(setImmediate);
  assert.deepEqual(calls, [0]);
  now += 2001;
  mount(rows[1]);
  mount({ ...rows[2] });
  await new Promise(setImmediate);
  assert.deepEqual(calls, [0, 1, 2]);
});

test("Italian word audio is on demand and limited to issued entries on the same member device", async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    const u=new URL(url);
    calls.push(u.hostname);
    if (u.hostname==='www.tmmbooks.eu') return Response.json({items:[{it:'Velocita'},{it:'10 km/h'},{it:'Trova'}]});
    assert.equal(u.searchParams.get('action'),'getItalianAudio');
    assert.equal(u.searchParams.get('text'),'Velocità');
    return Response.json({audio:'SUQzBAAAAAAA'});
  });
  const member=token('user');
  const page=await request({action:'getStudyWords',vocabulary:{section:'ch02'}},member,'POST');
  assert.deepEqual(page.data.items.map(i=>i.spokenIt),['Velocità','10 chilometri orari','Trova']);
  const {speechToken}=page.data.items[0];
  const query={action:'getStudyWordAudio',vocabulary:{speechToken},text:'unrelated'};
  for(const auth of ['',member+'bad',token('guest')])assert.ok([401,403].includes((await request(query,auth,'POST')).code));
  for(const proof of [null,speechToken+'invalid',member])assert.equal((await request({...query,vocabulary:{speechToken:proof}},member,'POST')).code,400);
  assert.equal((await request({...query,deviceId:'different'},member,'POST')).code,401);
  assert.deepEqual(calls,['www.tmmbooks.eu']);
  const result=await request(query,member,'POST');
  assert.equal(result.code,200);assert.equal(result.data.audio,'SUQzBAAAAAAA');
  assert.equal((await request(query,member,'POST')).data.audio,result.data.audio);
  assert.equal((await request({...query,deviceId:'different'},member,'POST')).code,401);
  assert.equal((await request({...query,vocabulary:{speechToken:member}},member,'POST')).code,400);
  assert.deepEqual(calls,['www.tmmbooks.eu','voice.invalid']);
});

test("Trucchi Falso and word comparisons offer separate Italian audio for each word", async t => {
  const member=token('user');
  const heard=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const u=new URL(url);
    if(u.hostname==='www.tmmbooks.eu') {
      const {section}=JSON.parse(options.body);
      const words=section==='confronto'?['elevate','elevata']:['elevata'];
      return Response.json({items:[{it:words.join(', '),clues:words.map(word=>({word}))}]});
    }
    heard.push(u.searchParams.get('text'));
    return Response.json({audio:'SUQzBAAAAAAA'});
  });
  for(const section of ['falso','confronto']) {
    const page=await request({action:'getStudyWords',vocabulary:{section}},member,'POST');
    assert.equal(page.code,200);
    for(const {word,spokenIt,speechToken} of page.data.items[0].clues) {
      assert.equal(spokenIt,word);
      const audio=await request({action:'getStudyWordAudio',vocabulary:{speechToken}},member,'POST');
      assert.equal(audio.code,200);
    }
  }
  assert.deepEqual(heard,['elevata','elevate'],'identical authorized words share the same audio across lessons');
});

test("a refusal from the vocabulary service is retriable and cannot return private content", async t => {
  const query = {action:"getStudyWords", vocabulary:{section:"ch02"}};
  const replies = [401,403];
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({error:"upstream_denied", items:["private"]}, {status:replies.shift()}));
  for (const attempt of [1,2]) {
    const result = await request(query, token("admin", true), "POST");
    assert.equal(result.code, 503);
    assert.deepEqual(result.data, {error:"service_unavailable"});
    assert.equal(fetch.mock.callCount(), attempt);
  }
});

test("illustrated sheets require a signed-in member and valid sheet selection", async t => {
  const open = (sheet, section = "schede", auth = token("user")) =>
    request({action:"getStudyWords", vocabulary:{section,sheet}}, auth, "POST");
  const reads = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://www.tmmbooks.eu/api/admin");
    const body = JSON.parse(options.body);
    assert.equal(body.section, "schede");
    const verified = await request({action:"verifyVocabularyRequest", entryId:createHash("sha256").update(options.body).digest("hex"),
      questionId:new Headers(options.headers).get("X-TMM-Vocabulary-Proof")}, "", "POST");
    assert.equal(verified.data.verified, true);
    reads.push(body.sheet);
    return Response.json({sheets:[]});
  });
  assert.equal((await open("book","schede","")).code,401);
  assert.equal((await open("book","schede",token("guest"))).code,403);
  assert.equal((await open("book","ch01")).code,400);
  for (const sheet of [0,39,0.5,"1",null]) assert.equal((await open(sheet)).code,400);
  for (const sheet of ["book",38]) assert.equal((await open(sheet)).code,200);
  assert.deepEqual(reads,["book",38]);
});

test("study vocabulary is available to signed-in students and administrators on their own device", async t => {
  const html = readFileSync(new URL("../study-quiz.html", import.meta.url), "utf8");
  assert.match(html, /<button[^>]+data-open-study-words="capitoli"/);
  assert.match(html, /<dialog id="wordLessons"/);
  assert.doesNotMatch(html, /href="https?:[^"]+\?parole=/);
  const query = {action:"getStudyWords", vocabulary:{section:"ch02",page:2}};
  const reads = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://www.tmmbooks.eu/api/admin");
    const body = JSON.parse(options.body), headers = new Headers(options.headers);
    assert.equal(headers.has("authorization"), false);
    assert.deepEqual(body, {action:"wordLessons",section:"ch02",page:2,query:"",illustrated:false});
    const verified = await request({action:"verifyVocabularyRequest", entryId:createHash("sha256").update(options.body).digest("hex"),
      questionId:headers.get("X-TMM-Vocabulary-Proof")}, "", "POST");
    assert.equal(verified.data.verified, true);
    reads.push(body.section);
    return Response.json({section:{id:body.section}, page:body.page});
  });
  assert.equal((await request(query, "", "POST")).code, 401);
  assert.equal((await request(query, token("guest"), "POST")).code, 403);
  assert.equal((await request({...query, deviceId:"different"},token("user"),"POST")).code,401);
  assert.equal((await request({...query, phone:"390001112223"},token("user"),"POST")).code,401);
  assert.equal((await request(query, token("user")+"bad", "POST")).code, 401);
  assert.equal((await request(query, token("admin")+"bad", "POST")).code, 401);
  assert.equal(reads.length, 0);
  for (const auth of [token("user"),token("admin"),token("admin",true)]) {
    const result = await request(query, auth, "POST");
    assert.equal(result.code, 200);
    assert.equal(result.data.page, 2);
  }
  assert.deepEqual(reads, ["ch02","ch02","ch02"]);
});
test("topic photos use one signed catalogue, load only on demand and stay within the selected topic", async t => {
  const member = token("user");
  const attrs = {action:"getStudyTopicImages", chapters:"1", entryId:"tp0010_passaggio-livello"};
  const read = overrides => request({...attrs, ...overrides}, member, "POST");
  let catalogues = 0, downloads = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const target = new URL(url);
    assert.equal(target.origin, "https://www.tmmbooks.eu");
    if (target.pathname === "/api/word-photo") {
      catalogues++;
      const body = JSON.parse(options.body);
      assert.deepEqual(body, {resource:"dictionary-photo", action:"catalogue", wordKey:"", italian:"", concept:false});
      const verified = await request({action:"verifyClassroomRequest",
        entryId:createHash("sha256").update(options.body).digest("hex"),
        questionId:options.headers["X-TMM-Classroom-Proof"]}, "", "POST");
      assert.equal(verified.data.verified, true);
      return Response.json({images:[
        {wordKey:"w_banchina",italian:"Banchina"},
        {wordKey:"w_banchina-cedevole",italian:"Banchina cedevole"},
        {wordKey:"w_divieto-sorpasso",italian:"Segnale di divieto di sorpasso"},
        {wordKey:"w_barriere",italian:"Passaggio a livello con barriere"},
        {wordKey:"custom:segnale di passaggio a livello",italian:"Segnale di passaggio a livello"},
        {wordKey:"w_passaggio-a-livello",italian:"Passaggio a livello",bangla:"রেলক্রসিং",updatedAt:"2026-11-02"},
        {wordKey:"w_pista-ciclabile",italian:"Piste ciclabili"}
      ]});
    }
    downloads++;
    assert.equal(target.pathname, "/api/dictionary-images");
    assert.equal(target.searchParams.get("wordKey"), "w_passaggio-a-livello");
    assert.equal(target.searchParams.get("v"), "2026-11-02");
    assert.equal(options.redirect, "error");
    return new Response("photo", {headers:{"Content-Type":"image/webp"}});
  });
  assert.equal((await request(attrs, "", "POST")).code, 401);
  assert.equal((await request(attrs, member)).code, 405);
  assert.equal((await read({entryId:""})).code, 400);
  assert.equal((await read({chapters:"2"})).code, 400);
  assert.equal(catalogues, 0);
  const [crossing, shoulder] = await Promise.all([read(), read({entryId:"tp0019_banchina"})]);
  assert.deepEqual(crossing.data.images.map(item=>item.italian), [
    "Passaggio a livello","Segnale di passaggio a livello","Passaggio a livello con barriere"
  ]);
  assert.deepEqual((await read({chapters:"2",entryId:"tp0059_ferrovia-senza-barriere"})).data.images, []);
  const signs = studyChapters().find(ch=>ch.id==="3").topics;
  const signPhotos = async title => (await read({chapters:"3",entryId:signs.find(t=>t.title===title).id})).data.images;
  assert.equal((await signPhotos("divieto sorpasso"))[0].italian, "Segnale di divieto di sorpasso");
  assert.deepEqual(await signPhotos("fine divieto sorpasso"), []);
  assert.deepEqual(shoulder.data.images.map(item=>item.italian), ["Banchina"]);
  assert.equal(crossing.data.images[0].bangla, "রেলক্রসিং");
  assert.equal(crossing.data.images[0].wordKey, undefined);
  assert.deepEqual((await read({entryId:"tp0020_marciapiede"})).data.images, []);
  const bike = studyChapters().find(ch=>ch.id==="4").topics.find(topic=>topic.title==="percorso biciclette");
  assert.equal((await read({chapters:"4",entryId:bike.id})).data.images[0].italian, "Piste ciclabili");
  const get = {action:"getStudyTopicPhoto",questionId:crossing.data.images[0].id};
  assert.equal((await request({...attrs,...get}, "", "POST")).code, 401);
  assert.equal((await read({...get,entryId:"tp0019_banchina"})).code,404);
  assert.equal(downloads, 0);
  const photo = await read(get);
  assert.equal(photo.code,200);
  assert.equal(photo.data.toString(),"photo");
  assert.equal(downloads,1);
  assert.equal(catalogues,1);
});

test("catalog artwork covers every chapter and never assigns a reference diagram to a quiz question", () => {
  const assetScope = { window: {} };
  runInNewContext(readFileSync(new URL("../study-chapter-art.js", import.meta.url), "utf8"), assetScope);
  const homeSource = readFileSync(new URL("../script.js", import.meta.url), "utf8");
  const practiceTitles = JSON.parse(homeSource.match(/const CHAPTER_TITLES = Object\.freeze\((\[[\s\S]*?\])\);/)[1]);
  for (const chapter of studyChapters()) {
    assert.equal(practiceTitles[Number(chapter.id) - 1], chapter.title);
    const coverPath = assetScope.window.MagicBookChapterArt.coverUrl(chapter.id);
    assert.equal(coverPath, "/assets/video-class/study-chapters/chapter-" + chapter.id.padStart(2, "0") + ".webp");
    const cover = new URL(".." + coverPath, import.meta.url);
    assert.ok(existsSync(cover), chapter.title);
    for (const topic of chapter.topics.filter(t => t.referenceFigure)) {
      assert.ok(getFigureDetail(topic.referenceFigure), topic.title);
      assert.equal(topic.figure, "");
    }
  }
  const road = studyChapters().find(c => c.id === "1").topics.find(t => t.title === "strada definizione");
  assert.equal(road.referenceFigure, "/img_sign/558.png");
  assert.ok(studyPage("1", road.id).quiz.every(q => !q.figure));
});

test("every All Books row has a topic, unique id, graded answer and Bengali translation", () => {
  const ids = new Set();
  const obligation = studyChapters().find(chapter => chapter.id === "4");
  assert.equal(obligation.topics.find(topic => topic.title === "direzione destra").figure, "/img_sign/95.png");
  for (const chapter of studyChapters()) {
    assert.match(chapter.titleBn, /[\u0980-\u09ff]/);
    assert.equal(chapter.count,chapter.topics.reduce((n,t)=>n+t.count,0));
    for (const topic of chapter.topics) {
      assert.match(topic.titleBn, /[\u0980-\u09ff]/);
      if (topic.title === "strada sei corsie") assert.equal(topic.titleBn, "ছয় লেনের রাস্তা");
      for (let i=1;i<=Math.ceil(topic.count/25);i++) {
        const {quiz}=studyPage(chapter.id,topic.id,i);
        assert.ok(quiz.length>0 && quiz.length<=25);
        for (const q of quiz) {
          assert.match(q.question_bd,/[\u0980-\u09ff]/);
          assert.equal(typeof q.correct,"boolean");
          assert.ok(!ids.has(q.id)); ids.add(q.id);
        }
      }
    }
  }
  assert.equal(ids.size,7139);
});
test("quiz answer dots use verified admin access and the matching catalog only", async t => {
  t.mock.method(globalThis, "fetch", async () => Response.json({success:true,Quiz_bank:1}));
  const index = file => new Map(file.map(row => [row.id, Number(row.correct)]));
  const all = index(JSON.parse(readFileSync(new URL("../api/_video-gallery-allbooks.json", import.meta.url))));
  const magic = index(JSON.parse(readFileSync(new URL("../api/_quiz-bank.json", import.meta.url))).quiz);
  for (const mode of ["allquiz", "allstudy", "exam80", "default"]) {
    const source = mode.startsWith("all") ? all : magic;
    for (const [role, master] of [["admin", false], ["admin", true], ["user", false]]) {
      const {code, data} = await request({action:"getQuiz", mode, chapters:"1", quizLanguage:"en",
        role:"admin", isAdmin:true, canSeeAnswerHints:true}, token(role, master));
      assert.equal(code, 200, mode);
      assert.ok(data.quiz.length);
      const authorized = role === "admin";
      assert.equal(data.canSeeAnswerHints === true || data.isAdmin === true, authorized);
      for (const row of data.quiz) {
        assert.equal(Object.hasOwn(row,"admin_correct_answer"), authorized);
        assert.equal(Object.hasOwn(row,"correct"), false);
        if (authorized) assert.equal(row.admin_correct_answer, source.get(row.id), row.id);
      }
    }
  }
});

test("English is opt-in and requires a signed, allow-listed admin or master across quiz and study", async t => {
  t.mock.method(globalThis, "fetch", async () => Response.json({success:true,Quiz_bank:1}));
  for (const attrs of [
    {action:"getStudyQuiz", chapters:"1"},
    {action:"getAllStudyPage", chapters:"1"},
    {action:"getQuiz", mode:"allstudy", chapters:"1"},
    {action:"getQuiz", mode:"allquiz", chapters:"1"},
    {action:"getQuiz", mode:"exam80"},
    {action:"getQuiz", chapters:"1"}
  ]) {
    const english = {...attrs,quizLanguage:"en",role:"admin",master:true};
    const forged = await request(english, "forged");
    // When the independent device validation succeeds it may renew as a user.
    assert.ok(forged.code===401 || (forged.code===200 && forged.data.quiz.every(q=>!("question_en" in q))));
    for (const [query, access, allowed] of [
      [attrs, token("admin"),false], [english,token("user"),false],
      [english,token("admin"),true], [english,token("admin",true),true]
    ]) {
      const {code,data} = await request(query,access);
      assert.equal(code,200,JSON.stringify([attrs,data.error]));
      assert.ok(data.quiz.length);
      for (const row of data.quiz) {
        assert.ok(row.question);
        assert.equal(Object.hasOwn(row,"question_en"),allowed);
        if (allowed) assert.ok(row.question_en?.trim(),row.id);
      }
    }
  }
});
test("catalog, study and practice accept signed member sessions; audio writes require Master admin", async () => {
  for (const [attrs,method] of [[{action:"getAllStudyCatalog"}],[{action:"getAllStudyPage",chapters:"1"}],
    [{action:"getQuiz",mode:"allstudy",chapters:"1"}],[{action:"saveQuizAudio",questionId:"all_0_0"},"POST"],
    [{action:"getQuizAudioStatus",mode:"allstudy",questionId:"all_0_0"},"POST"]]) {
    assert.equal((await request(attrs,"",method)).code,401);
  }
  for (const role of ["user","admin"]) {
    const member = token(role);
    assert.equal((await request({action:"getAllStudyCatalog"}, member)).code,200);
    const page = await request({action:"getAllStudyPage",chapters:"1"}, member);
    assert.equal(page.code,200);
    assert.equal(page.data.canUploadAudio,false);
    const audio = {action:"getQuizAudioStatus",mode:"allstudy",questionId:page.data.quiz[0].id,question:"Different question"};
    assert.equal((await request(audio,member,"POST")).code,409);
    const magic = await request({action:"getStudyQuiz",chapters:"1",chapter:"1"},member);
    assert.equal(magic.data.canPracticeStudyChapter,true);
    assert.equal((await request({action:"saveQuizAudio",questionId:page.data.quiz[0].id},member,"POST")).code,403);
    const practice = await request({action:"getQuiz",mode:"allstudy",chapters:"1"},member);
    assert.equal(practice.code,200);
    assert.ok(practice.data.quiz.every(q=>!("correct" in q)));
  }
  const auth = token("admin",true);
  const catalog=await request({action:"getAllStudyCatalog"},auth);
  assert.equal(catalog.code,200);
  const topic=catalog.data.chapters[0].topics[0].id;
  const selection={chapters:"1",topic};
  const page=await request({action:"getAllStudyPage",...selection},auth);
  assert.equal(page.code,200);
  assert.equal(page.data.canUploadAudio,true);
  const data=await request({action:"getQuiz",mode:"allstudy",...selection},auth);
  assert.equal(data.code,200);
  assert.deepEqual(new Set(data.data.quiz.map(q=>q.id)),new Set(page.data.quiz.map(q=>q.id)));
  assert.ok(data.data.quiz.every(q=>!("correct" in q)));
  const answers=page.data.quiz.map(q=>({id:q.id,answer:Number(q.correct)}));
  const grade=await request({action:"checkQuiz",answers},auth,"POST",data.data.quizSessionToken);
  assert.equal(grade.data.correct,answers.length);
  assert.equal((await request({action:"getAllStudyPage",chapters:"2",topic},auth)).code,400);
  const row=page.data.quiz[0];
  assert.ok(allAudioIdentity(row.id,row.question,row.figure).quizKey);
  assert.throws(()=>allAudioIdentity(row.id,"Un'altra domanda",row.figure));
  assert.equal((await request({action:"saveQuizAudio",questionId:row.id,question:row.question,figure:row.figure,audioBase64:"abcd"},auth,"POST")).code,415);
});

test("a member can practice selected topics together and grade the same draw", async () => {
  const member = token("user");
  const chapter = studyChapters().find(c => c.id === "3");
  const [a, b] = chapter.topics;
  const get = topics => request({action: "getQuiz", mode: "allstudy", chapters: chapter.id, topics}, member);
  const rows = [a, b].map(t => studyPage(chapter.id, t.id).quiz);
  const allowed = new Map(rows.flat().map(q => [q.id, q.correct]));
  const result = await get([a.id, b.id, a.id].join(","));
  assert.equal(result.code, 200);
  const ids = result.data.quiz.map(q => q.id);
  assert.equal(new Set(ids).size, 30);
  assert.ok(ids.every(id => allowed.has(id)));
  assert.ok(rows.every(group => group.some(q => ids.includes(q.id))));
  const grade = await request({action: "checkQuiz", answers: ids.map(id => ({id, answer: Number(allowed.get(id))}))}, member, "POST", result.data.quizSessionToken);
  assert.equal(grade.data.correct, ids.length);
  assert.equal((await get(a.id)).data.quiz.length, a.count);
  for (const topics of ["", a.id + ",", studyChapters()[0].topics[0].id]) {
    assert.equal((await get(topics)).code, 400);
  }
});

test("topic videos belong to the selected card; only the verified master edits or browses sources", async t => {
  const masterToken = token("admin", true), id = "topic_1_tp0019_banchina";
  const storage = videoFixture.storageFixture();
  const service = topicVideoService.makeService({storage:storage.storage, bucket:"fixture", secret:"fixture", sign:storage.sign});
  t.mock.method(topicVideoService, "configuredService", () => service);
  const post = (action, auth, video = {}, questionId = id) => request({action, questionId, video}, auth, "POST");
  assert.equal((await post("getQuizVideo", "")).code, 401);
  for (const role of ["user", "admin"]) {
    const auth = token(role);
    const catalog = (await request({action:"getAllStudyCatalog"},auth)).data;
    assert.equal(catalog.canViewChapterVideos, role === "admin");
    assert.equal(catalog.canManageTopicVideos, false);
    for (const action of [...topicVideoService.ACTIONS, "getStudyTopicVideoSources", "saveStudyTopicCut"].filter(a=>a !== "getQuizVideo")) {
      assert.equal((await post(action,auth)).code,403,action);
    }
  }
  assert.equal((await request({action:"getAllStudyCatalog"},masterToken)).data.canManageTopicVideos,true);
  assert.equal((await post("getQuizVideo", masterToken, {}, "topic_2_tp0019_banchina")).code,404);
  assert.equal(storage.calls.length,0);
  const ticket = await post("createQuizVideoUpload", masterToken, {bytes:64, duration:3, mime:"video/mp4", expectedRevision:null});
  assert.equal(ticket.code,200);
  const bytes = Buffer.alloc(64); bytes.write("ftyp",4);
  storage.put(new URL(ticket.data.uploadUrl).pathname.slice("/r2/".length), bytes);
  const saved = await post("confirmQuizVideoUpload", masterToken, {uploadToken:ticket.data.uploadToken});
  assert.equal(saved.data.saved,true);
  const beforeRead = storage.calls.length;
  const view = await post("getQuizVideo",token("user"));
  assert.equal(view.data.available,true);
  assert.equal(view.data.canUpload,false);
  assert.equal(view.data.archive,undefined);
  assert.equal(storage.calls.length-beforeRead,1);
  assert.equal((await post("getQuizVideo",token("admin"),{},"topic_1_tp0020_marciapiede")).data.available,false);
  const other = "topic_1_tp0020_marciapiede";
  const {uploadId} = JSON.parse(storage.objects.get("xyz3d/study-topic-v1/"+id+"/current.json").body);
  const cut = {source:id,sourceVersion:uploadId,start:0.4,end:1.6,audio:false,expectedRevision:null};
  const link = await post("saveStudyTopicCut",masterToken,cut,other);
  assert.equal(link.code,200);
  assert.ok(link.data.cutId);
  const student = await post("getQuizVideo",token("user"),{},other);
  assert.equal(student.data.cutId,link.data.cutId);
  assert.equal(student.data.url,undefined);
  assert.equal(student.data.cut,undefined);
  assert.equal((await post("playStudyTopicCut","",{cutId:link.data.cutId},other)).code,401);
  assert.equal((await post("playStudyTopicCut",token("user"),{cutId:"unknown"},other)).code,409);
  const figure = {questionId:"fv_1",figure:"fig1",question:""};
  const catalog=JSON.parse(readFileSync(new URL("../lib/figure-video-catalog.json", import.meta.url)));
  figure.question=catalog.find(row=>row.id==="fv_1").question;
  const figureAction=(action,auth,video={})=>request({...figure,action,video},auth,"POST");
  for (const role of ["user","admin"]) {
    for (const action of ["saveFigureCut","getStudyTopicVideoSources"]) {
      assert.equal((await figureAction(action,token(role),cut)).code,403);
    }
  }
  const linked=await figureAction("saveFigureCut",masterToken,cut);
  assert.equal(linked.code,200,JSON.stringify(linked.data));
  assert.ok(linked.data.cutId);
  const playback=await figureAction("getFigureVideo",token("user"));
  assert.equal(playback.data.cutId,linked.data.cutId);
  for (const field of ["url","cut","archive","source","revision"]) assert.ok(!(field in playback.data));
  assert.equal((await figureAction("playFigureCut","",{cutId:linked.data.cutId})).code,401);
  assert.equal((await figureAction("playFigureCut",token("user"),{cutId:"stale"})).code,409);
});

test("topic layout checks every original association before joining pages", async () => {
  for (const [chapter, topic, count, figure] of [
    ["4", "tp0132_preavviso-direzione-destra", 29, "/img_sign/96.png"],
    ["23", "tp0611_psicologia-traffico", 54, ""]
  ]) {
    const expected = [];
    for (let p = 1; p <= Math.ceil(count / 25); p++) expected.push(...studyPage(chapter, topic, p).quiz);
    const res = await request({action:"getAllStudyPage", chapters:chapter, topic, page:"2", layout:"topic"}, token("user"));
    assert.equal(res.code, 200);
    assert.deepEqual(res.data.quiz, expected);
    assert.deepEqual([res.data.offset, res.data.pages, res.data.total], [0, 1, count]);
    assert.equal(res.data.sharedTopic.figure, figure);
    assert.ok(res.data.sharedTopic.titleBn);
  }
  for (const topic of ["tp0091_divieto-sorpasso", ""]) {
    assert.deepEqual(studyPage("3", topic, 1, true), studyPage("3", topic));
  }
});

test("the compact reader covers every topic and preserves every original question figure", () => {
  let total = 0;
  for (const chapter of studyChapters()) {
    for (const topic of chapter.topics) {
      const read = studyPage(chapter.id, topic.id, 1, "reader");
      const original = [];
      for (let page = 1; page <= Math.ceil(topic.count / 25); page++) {
        original.push(...studyPage(chapter.id, topic.id, page).quiz);
      }
      assert.deepEqual(read.quiz, original, topic.id);
      assert.deepEqual([read.pages, read.total, read.offset], [1, topic.count, 0]);
      assert.equal(read.sharedTopic.figure, topic.figure || topic.referenceFigure);
      assert.ok(read.sharedTopic.title && read.sharedTopic.titleBn);
      total += read.total;
    }
  }
  assert.equal(total, 7139);
});

test("mixed danger signs get the topic reader; whole chapters keep their original page boundaries", async () => {
  const member = token("user");
  const get = attrs => request({action:"getAllStudyPage", chapters:"2", layout:"reader", ...attrs}, member);
  const {data: mixed} = await get({topic:"tp0051_strada-dissestata"});
  assert.equal(mixed.sharedTopic.figure, "/img_sign/1.png");
  assert.equal(mixed.quiz.length, 29);
  assert.deepEqual(mixed.quiz.filter(q => q.figure !== mixed.sharedTopic.figure).map(q => q.figure).sort(),
    ["/img_sign/901.png", "/img_sign/902.png"]);
  const {data: full} = await get({page:"2"});
  const first = await get({page:"1"});
  assert.equal(first.data.sharedTopic.figure, mixed.sharedTopic.figure);
  assert.ok(full.sharedTopic.title);
  const original = studyPage("2", "", 2);
  assert.deepEqual([full.offset, full.pages, full.quiz], [25, original.pages, original.quiz]);
});

test("word clues count questions once, preserve exact forms and distinguish accents and elision", () => {
  const {total, words} = studyWordCounts([
    {question:"L’incrocio: pericolo, PERICOLO! Può sempre…", correct:true},
    {question:"Nell'incrocio, PERICOLO; puo\u0300.", correct:false},
    {question:"Incroci, pericoloso. Sempre!", correct:true}
  ]);
  assert.equal(total, 3);
  assert.deepEqual(words, [
    {word:"incrocio",vero:1,falso:1}, {word:"pericolo",vero:1,falso:1},
    {word:"può",vero:1,falso:1}, {word:"sempre",vero:2,falso:0}
  ]);
  assert.deepEqual(studyWordCounts([{question:"Pericolo, pericolo",correct:true}]).words, []);
});

test("word clues require membership and use the entire selected section independently of pagination", async () => {
  const attrs = {action:"getAllStudyWords", chapters:"2", topic:"tp0051_strada-dissestata"};
  assert.equal((await request(attrs, "")).code, 401);
  assert.equal((await request({...attrs, chapters:"1"}, token("user"))).code, 400);
  assert.equal((await request(attrs, token("user"), "POST")).code, 405);
  const topic = (await request({...attrs, page:"2"}, token("user"))).data;
  assert.equal(topic.total, 29);
  assert.deepEqual(topic.words.find(r=>r.word==="preannuncia"), {word:"preannuncia",vero:4,falso:8});
  assert.deepEqual(topic.words.find(r=>r.word==="velocità"), {word:"velocità",vero:4,falso:0});
  assert.deepEqual(topic.words.find(r=>r.word==="dosso"), {word:"dosso",vero:0,falso:2});
  const chapter = (await request({action:attrs.action, chapters:"1", page:"2"}, token("user"))).data;
  assert.equal(chapter.total, 531);
  assert.deepEqual(chapter.words.find(r=>r.word==="strada"), {word:"strada",vero:55,falso:41});
  assert.deepEqual(chapter.words.find(r=>r.word==="patente"), {word:"patente",vero:0,falso:6});
  assert.equal(chapter.meanings.patente,"ড্রাইভিং লাইসেন্স");
});

test("Magic Reels · administrators only, one read per source and no file metadata in the list", async t => {
  const sources = (await import('../lib/classroom-video-record.cjs')).default;
  const bridge = (await import('../lib/classroom-bridge.cjs')).default;
  const dictionary = t.mock.method(bridge,'forward',async ()=>({images:[{wordKey:'road-key',italian:'Banchina',bangla:'ধার'}]}));
  const cut = {source:'tv_1_banchina',sourceVersion:'v001',start:21,end:28,audio:true};
  const snapshots = t.mock.method(videoArchive,'snapshot',async section=>new Map(section==='figure' ? [
    ['fv_1',{objectKey:'private.mp4',duration:60,uploadId:'private-id'}],
    ['fv_2',{cut,cutId:'private-cut'}],['fv_3',{deleted:true}]
  ] : [
    ['topic_1_tp0019_banchina',{cut:{...cut,start:20},cutId:'another'}],
    ['topic_1_tp0014_carreggiata',{cut,cutId:'duplicate'}],
    ['topic_1_tp0001_strada',{detached:true}]
  ]));
  const lessons = t.mock.method(sources,'sources',async ()=>[
    {id:'tv_1_banchina',title:'La banchina',duration:90,version:'private-version'}
  ]);
  const get = auth=>request({action:'getMagicReels'},auth,'POST');
  for (const auth of ['',token('user'),token('admin')+'bad',token('admin',true)+'bad']) {
    assert.ok([401,403].includes((await get(auth)).code));
  }
  assert.equal(snapshots.mock.callCount()+lessons.mock.callCount()+dictionary.mock.callCount(),0);
  const {code,data} = await get(token('admin'));
  assert.equal(code,200);
  assert.deepEqual(data.missing,[]);
  assert.equal(data.items.length,4);
  assert.deepEqual(snapshots.mock.calls.map(c=>c.arguments[0]),['figure','studyTopic']);
  assert.equal(lessons.mock.callCount(),1);
  assert.ok(dictionary.mock.callCount()<=1, 'a warm chapter dictionary requires no further reads');
  assert.equal(data.items.find(i=>i.type==='photo').photo?.length,24);
  assert.deepEqual(data.items.find(i=>i.duration===7).chapters.sort(),['1','2']);
  assert.equal(data.items.find(i=>i.type==='photo').duration,8);
  assert.equal(data.items.find(i=>i.type==='book').title,'La banchina');
  assert.doesNotMatch(JSON.stringify(data.items),/private|cutId|objectKey|sourceVersion|road-key|https?:/);
  lessons.mock.mockImplementation(async ()=>{throw Error('offline')});
  const partial = await get(token('admin',true));
  assert.deepEqual(partial.data.missing,['Teoria']);
  assert.equal(partial.data.items.length,3);
  snapshots.mock.mockImplementation(async ()=>{throw Error('offline')});
  assert.equal((await get(token('admin',true))).code,503);
});

test("the Magic grid uses curated counts and the same chapter labels, with no learner answers in metadata", async () => {
  const script=readFileSync(new URL("../study-quiz.js",import.meta.url),"utf8");
  const metadata=JSON.parse(script.match(/const MAGIC_CHAPTER_INFO = (\[[\s\S]*?\]);/)[1]);
  const {LOCAL_MAGIC_BOOK_ROWS}=await import("../api/local-quiz-bank.mjs");
  const {selectStudyChapterRows}=await import("../api/study-quiz.mjs");
  assert.deepEqual(metadata,studyChapters().map(c=>({
    titleBn:c.titleBn, count:selectStudyChapterRows(LOCAL_MAGIC_BOOK_ROWS,c.id).length
  })));
  assert.equal(metadata.length,25);
});

test("each frequent word has a Bengali label, including scoped meanings, without changing verdicts",async()=>{
  const {studySelection}=await import("../lib/all-study.mjs");
  const labels=JSON.parse(readFileSync(new URL("../api/_study-labels.json",import.meta.url),"utf8"));
  for (const c of studyChapters()) {
    for(const {word} of studyWordCounts(studySelection(c.id,"").rows).words)
      assert.match(labels.general[word],/[\u0980-\u09ff]/u);
  }
  for(const scope of Object.values(labels.specific))for(const bn of Object.values(scope))assert.match(bn,/[\u0980-\u09ff]/u);
  for(const [chapter,topic,word,bn] of [["1","","strada","রাস্তা"],["2","tp0051_strada-dissestata","velocità","গতি"]]){
    const query={action:"getAllStudyWords",chapters:chapter,topic};
    const regular=await request(query,token("user"));
    assert.equal(regular.code,200);
    const res=await request(query,token("admin"));
    assert.deepEqual(regular.data,res.data);
    assert.deepEqual(res.data,(await request(query,token("admin",true))).data);
    assert.equal(res.code,200);
    assert.equal(res.data.meanings[word],bn);
    assert.deepEqual(Object.keys(res.data.meanings).sort(),res.data.words.map(r=>r.word).sort());
  }
});

test("video list checks administrator access, shares indexes and exposes only topic/figure references",async t=>{
  const calls=[];
  const attrs={action:"getStudyChapterVideos", chapters:"2"};
  const [a,b]=studyChapters()[1].topics;
  const prefix="topic_2_";
  const clip={source:"tv_example",sourceVersion:"original",start:7,end:14,audio:true};
  t.mock.method(videoArchive,"snapshot",async section=>{
    calls.push(section);
    if(section==="figure")return new Map([["fv_1",{objectKey:"private.mp4"}],["fv_2",{detached:true,objectKey:"hidden"}]]);
    return new Map([[prefix+a.id,{cut:clip}],[prefix+b.id,{cut:clip}],["topic_1_tp0019_banchina",{objectKey:"unrelated"}]]);
  });
  assert.equal((await request(attrs,"","POST")).code,401);
  assert.equal((await request(attrs,token("user"))).code,405);
  for (const auth of [token("user"),token("admin")+"bad",token("admin",true)+"bad"]) {
    assert.ok([401,403].includes((await request(attrs,auth,"POST")).code));
  }
  const masterToken=token("admin",true);
  assert.equal((await request({...attrs,chapters:"2,1"},masterToken,"POST")).code,400);
  assert.deepEqual(calls,[]);
  const res=await request(attrs,token("admin"),"POST");
  assert.equal(res.code,200);
  assert.deepEqual(res.data.videos,[{topic:a.id},{topic:a.id,figure:"fig1"}]);
  assert.deepEqual(calls,["studyTopic","figure"]);
  calls.length=0;
  assert.deepEqual((await request({...attrs,chapters:"25"},masterToken,"POST")).data.videos,[]);
  assert.deepEqual(calls,["studyTopic"]);
});

test('word clues keep decimal units and compound words intact', () => {
  const example = {question:"3,5t air-bag mezz’ora igienico-sanitari",correct:true};
  const {words} = studyWordCounts([example,{...example,question:example.question.replace("’","'"),correct:false}]);
  assert.deepEqual(words.map(row=>row.word).sort(), ["3,5t","air-bag","igienico-sanitari","mezz'ora"]);
  const {general} = JSON.parse(readFileSync(new URL("../api/_study-labels.json",import.meta.url),"utf8"));
  assert.equal(general["3,5t"],"৩,৫ টন");
  assert.equal(general["mezz'ora"],"আধা ঘণ্টা");
});

test('Reels theory playback is read-only and does not grant classroom or archive access',async t=>{
  const auth=token('admin'), id='tv_1_strada';
  const post=(action,access=auth,questionId=id,video={})=>request({action,questionId,video},access,'POST');
  const storage=videoFixture.storageFixture();
  const record={value:{mediaType:'theory',duration:8,bytes:64,uploadId:'v1',objectKey:'media.mp4',
    protection:{version:1,plainBytes:48}},etag:'revision'};
  const reads=[];
  const service=topicVideoService.makeService({storage:storage.storage,bucket:'fixture',secret:'fixture',
    theoryRecords:{read:async key=>{reads.push(key.key);return record;}},sign:async()=>'fixture'});
  t.mock.method(topicVideoService,'configuredService',()=>service);
  for(const action of ['getReelTheoryVideo','getReelTheoryPart']) {
    for(const bad of ['',token('user'),auth+'bad'])assert.equal((await post(action,bad)).code,403);
    for(const other of ['fv_1','topic_1_tp0019_banchina','tv_1_../invalid'])assert.ok([400,404].includes((await post(action,auth,other)).code));
  }
  for(const action of ['getVideoGallery','getFigureVideoGallery','getClassroom','getTheorySources',
    'getTheoryVideoPart','getQuizVideo','createQuizVideoUpload','deleteQuizVideo','getTheorySourceInfo']) {
    assert.equal((await post(action)).code,403,action);
  }
  await assert.rejects(service({row:{id,mediaType:'theory'},action:'deleteQuizVideo',allowTheoryRead:true}),/master_admin_required/);
  assert.deepEqual(reads,[]);
  for(const caller of [auth,token('admin',true)]){
    const res=await post('getReelTheoryVideo',caller);
    assert.equal(res.code,200);
    assert.deepEqual(Object.keys(res.data).sort(),['available','bytes','canUpload','duration','protection','revision','url']);
    assert.equal(res.data.canUpload,false);
  }
  assert.equal((await post('getReelTheoryPart',auth,id,{index:0,revision:'old'})).code,409);
  storage.objects.set('media.mp4',{body:Buffer.from('fixture')});
  const part=await post('getReelTheoryPart',auth,id,{index:0,revision:'revision'});
  assert.equal(part.code,200);
  assert.deepEqual(part.data,{base64:Buffer.from('fixture').toString('base64')});
  record.value.deleted=true;
  assert.equal((await post('getReelTheoryVideo')).data.available,false);
  assert.equal(storage.calls.length,1);
});
