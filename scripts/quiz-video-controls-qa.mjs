// Local assets and mocked API responses only; never contacts production.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const repo=fileURLToPath(new URL('../',import.meta.url));
const out=path.resolve(process.argv[2]);fs.mkdirSync(out,{recursive:true});
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.gif':'image/gif','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf'};
const phone='3310000000',token='test.'+Buffer.from(JSON.stringify({phone,role:'user',exp:2208988800})).toString('base64url')+'.fixture';
import {studyPage} from "../lib/all-study.mjs";
const lesson = studyPage("1", "tp0001_carreggiata-doppio-senso", 1, "reader");
const topicPath = "/quiz-book/carreggiata-doppio-senso";
const browser=await chromium.launch({headless:true,channel:'msedge',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
try {
 for(const [width,height,native] of [[390,844,false],[320,568,false],[360,740,false],[430,885,false],[657,598,false],[1280,920,false],[375,812,true],[320,640,true]]){
  if(process.env.QA_WIDTH && +process.env.QA_WIDTH!==width)continue;
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:width<800,serviceWorkers:'block',reducedMotion:'reduce',...(native?{userAgent:'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36 MagicBookViewer/1.3'}:{})});
  const errors=[],api=[],missing=[],lookups=[];
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.hostname!=='actions.local')return r.fulfill({status:503,body:''});
   if(u.pathname.startsWith('/api/')){
    api.push(u.pathname);
    const action = u.searchParams.get("action");
    if (action === "getAllStudyPage") return r.fulfill({json:{
      success:true, ...lesson, quizSessionToken:"local-fixture", quizSessionTokenExpiresAt:Date.now()+3600000,
      audioIndex:Object.fromEntries(lesson.quiz.map(q=>[q.id,{available:true}])),
      missingVideos:{ids:[lesson.quiz[3].id],ttlMs:60000}
    }});
    if (action === "getQuizVideo") {
      const {questionId:id} = r.request().postDataJSON();
      lookups.push(id);
      if (id===lesson.quiz[5].id) return r.fulfill({status:503, json:{success:false}});
      const available=lesson.quiz.slice(0,3).some(q=>q.id===id);
      return r.fulfill({json:{success:true,available,canUpload:id===lesson.quiz[6].id,
        url:available ? "https://actions.local/example.mp4" : null}});
    }
    if(u.pathname==='/api/getPages')return r.fulfill({json:{success:true,role:'user',accessToken:token,accessTokenExpiresAt:Date.now()+86400000,expiry:'2035-01-01',pages:[],totalPages:0}});
    return r.fulfill({json:{success:true,items:[],results:[],figures:[]}});
   }
   if (u.pathname===topicPath) return r.fulfill({contentType:"text/html",body:fs.readFileSync(path.join(repo,"study-quiz.html"))});
   if (u.pathname==="/example.mp4" && process.env.QA_VIDEO) return r.fulfill({contentType:"video/mp4",path:process.env.QA_VIDEO});
   let name=decodeURIComponent(u.pathname).replace(/^\//,'');if(!path.extname(name))name='index.html';
   const file=path.join(repo,name);
   if(name.includes('..')||!fs.existsSync(file)||!mime[path.extname(file)]){missing.push(name);return r.fulfill({status:404,body:''});}
   return r.fulfill({body:fs.readFileSync(file),contentType:mime[path.extname(file)]});
  });
  await ctx.addInitScript(({phone,token})=>{
   const s={phone,deviceId:'fixture-device-001',role:'user',accessToken:token,accessTokenExpiresAt:Date.now()+86400000,expiry:'2035-01-01',lastValid:Date.now()};
   for(const[k,v]of Object.entries({user_session:JSON.stringify(s),session:JSON.stringify(s),loggedIn:'true',phone,deviceId:s.deviceId,accessToken:token,accessTokenExpiresAt:s.accessTokenExpiresAt,client_auth_reset_version:'2026-04-device-reset-1',whatsapp_group_joined_or_clicked:'true',['whats_new_popup_show_count:mobile-ui-2026-08:'+phone]:'3'}))localStorage.setItem(k,String(v));
   let hash=2166136261;
   for(const c of phone){hash^=c.codePointAt(0);hash=Math.imul(hash,16777619);}
   localStorage.setItem("magicbook.wordLearning.v1."+(hash>>>0).toString(36),JSON.stringify({lastCompletedAt:Date.now()}));
  },{phone,token});
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  const tag=(native?"android":"web")+"-"+width;
  const trace=(...args)=>{if(process.env.QA_TRACE)console.log(tag,...args);};
  const deadline=setTimeout(()=>ctx.close(),30000);
  page.setDefaultTimeout(6000);
  try {
    await page.goto("https://actions.local"+topicPath,{waitUntil:"load"});
    trace("loaded");
    const q=n=>page.getByRole("button",{name:new RegExp("^Domanda "+n+"[.]")});
    const choose=async n=>{
      await q(n).click();
      await page.mouse.move(0,0);
      const row=page.locator("#topic-controls-"+(n-1)+" .study-reader-controls");
      await row.waitFor();
      await row.scrollIntoViewIfNeeded();
    };
    await q(2).waitFor();
    assert.deepEqual(lookups,[]);
    await choose(2);
    trace("selected");
    const card=page.locator("#topic-controls-1");
    const languages=card.locator(".study-reader-languages");
    const button=card.getByRole("button",{name:"Spiegazione video"});
    const help=card.getByRole("button",{name:"Traduzione"});
    await button.waitFor();
    assert.deepEqual(lookups,[lesson.quiz[1].id]);
    assert.equal(await help.getAttribute("aria-expanded"),"false");
    assert.equal(await languages.locator("> button").count(),3);
    assert.equal(await languages.locator("> button").nth(2).getAttribute("aria-label"),"Spiegazione video");
    assert.equal(await button.innerText(),"");
    assert.equal(await button.locator("svg").isVisible(),true);
    assert.equal(await button.evaluate(e=>getComputedStyle(e).color),"rgb(214, 19, 50)");
    trace("video");
    await page.evaluate(async()=>{ await document.fonts.ready; });
    trace("fonts ready");
    const cdp=await ctx.newCDPSession(page);
    await cdp.send("DOM.enable"); await cdp.send("CSS.enable");
    const {root}=await cdp.send("DOM.getDocument");
    const {nodeId}=await cdp.send("DOM.querySelector",{nodeId:root.nodeId,selector:"#topic-controls-1 .study-action-bangla > span:last-child"});
    const {fonts}=await cdp.send("CSS.getPlatformFontsForNode",{nodeId});
    await cdp.detach();
    trace(fonts);
    const bounds=await card.locator(".study-reader-controls button").evaluateAll(els=>els.map(e=>{
      const {left,right,top,width,height}=e.getBoundingClientRect();
      return {left,right,top,width,height,overflow:e.scrollWidth-e.clientWidth};
    }));
    await card.locator(".study-reader-controls").screenshot({path:path.join(out,tag+".png")});
    console.log(tag,fonts.map(f=>f.familyName),bounds.map(b=>[Math.round(b.width),b.overflow]));
    assert.ok(fonts.some(f=>f.isCustomFont && f.glyphCount>0 && /AnekBangla|Anek Bangla/i.test(f.familyName+f.postScriptName)),JSON.stringify(fonts));
    assert.ok(bounds.every((b,i)=>b.width>=44 && b.height>=44 && b.overflow<=1 && b.right<=width && (i===0||bounds[i-1].right<=b.left+1) && Math.abs(b.top-bounds[0].top)<=2),JSON.stringify(bounds));
    await (width<800 ? button.tap() : button.press("Enter"));
    const dialog=page.locator(".quiz-video-dialog[role=dialog]");
    await dialog.waitFor();
    assert.ok((await dialog.innerText()).includes(lesson.quiz[1].question));
    if(process.env.QA_VIDEO){
      await page.waitForFunction(()=>document.querySelector(".quiz-video-dialog video")?.readyState>=1);
      const duration=await dialog.locator("video").evaluate(v=>v.duration);
      assert.ok(Math.abs(duration-42.6)<0.2,duration);
      if(width===390){
        await dialog.locator("video").evaluate(v=>v.play());
        await page.waitForFunction(()=>document.querySelector(".quiz-video-dialog video")?.currentTime>0.3);
      }
    }
    await dialog.getByRole("button",{name:/^Chiudi/}).click();
    await dialog.waitFor({state:"detached"});
    await help.click(); await card.locator(".study-explanation-media").waitFor();
    assert.equal(await help.getAttribute("aria-expanded"),"true");
    assert.equal(await card.locator(".quiz-video-button:visible").count(),1);
    await card.screenshot({path:path.join(out,tag+"-open.png")});
    await help.click();
    assert.equal(await button.isVisible(),true);
    await choose(4);
    const empty=page.locator("#topic-controls-3 .study-reader-languages");
    assert.equal(await empty.locator("button:visible").count(),2);
    const full=await empty.evaluate(e=>e.getBoundingClientRect().right-e.children[1].getBoundingClientRect().right);
    assert.ok(full<=2);
    for (const n of [5,6]) {
      const done=page.waitForResponse(r=>r.url().includes("action=getQuizVideo"));
      await choose(n);
      await (await done).finished();
      assert.equal(await page.locator("#topic-controls-"+(n-1)+" .quiz-video-button").isVisible(),false);
    }
    await choose(7);
    await page.getByRole("button",{name:"Carica spiegazione video"}).waitFor();
    assert.equal(await page.locator("#topic-controls-6 .quiz-video-upload-icon").isVisible(),true);
    await choose(2);
    await button.waitFor();
    assert.deepEqual(lookups,[1,4,5,6].map(i=>lesson.quiz[i].id));
    assert.deepEqual(errors,[]);
  } catch(e) {
    await page.screenshot({path:path.join(out,tag+"-failure.png")});
    console.error(tag,errors,lookups,api.slice(0,12),missing.slice(0,8), (await page.locator("body").innerText()).slice(0,340));
    throw e;
  } finally {clearTimeout(deadline);await ctx.close();}
 }
} finally {await browser.close();}
