// Local-only end-to-end check of the signed-out and signed-in QuizBank paths.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const root = fileURLToPath(new URL("../", import.meta.url));
const base = "https://quizbank.local";
const browser = await chromium.launch({ headless:true, channel:process.env.QA_BROWSER || "chrome" });
const account = { phone:"393331112222", deviceId:"test_mobile_device", loggedIn:true,
  accessToken:"local-fixture", accessTokenExpiresAt:Date.now()+3600000, role:"user", Quiz_bank:0 };
const rows = Array.from({length:30},(_,i)=>({id:"qb_s07_q"+String(i+1).padStart(2,"0"),
  question:"Domanda di prova "+(i+1), figure:"", answer:true, correct:true}));
const catalog = {sheets:Array.from({length:50},(_,i)=>({number:i+1,count:30})),questionCount:1500};
async function check(width, target, mode) {
  const page = await browser.newPage({viewport:{width,height:800},serviceWorkers:"block",isMobile:width<600,hasTouch:width<600});
  page.setDefaultTimeout(7500);
  const errors = [], calls = [];
  let expired = mode==="expired";
  page.on("pageerror", e=>errors.push(e.message));
  await page.route("**/*", async r=>{
    const req=r.request(), u=new URL(req.url());
    if (u.origin!==base) return r.abort();
    if (u.pathname.startsWith("/api/")) {
      const body = req.method()==="POST"?req.postDataJSON():Object.fromEntries(u.searchParams);
      if (u.pathname==="/api/auth" && body.action==="login") {
        calls.push("login");
        expired=false;
        return r.fulfill({json:{...account,success:true,deviceId:body.deviceId,phone:body.phone}});
      }
      if(u.pathname==="/api/quizbank"){
        calls.push(body.action);
        if(req.headers().authorization!=="Bearer "+account.accessToken) errors.push("missing authentication");
        if(expired)return r.fulfill({status:401,json:{error:"expired"}});
        if(body.action==="catalog")return r.fulfill({json:{...catalog,canUploadAudio:false}});
        if(body.action==="getStudyQuiz")return r.fulfill({json:{quiz:rows,missingVideos:{ids:rows.map(row=>row.id),ttlMs:60000},canUploadAudio:false,quizSessionToken:"fixture",quizSessionTokenExpiresAt:Date.now()+1800000}});
      }
      return r.fulfill({json:{success:true, available:false}});
    }
    const route=u.pathname;
    const name=route==="/login"?"index.html":/^\/quizbank(?:\/\d+)?$/.test(route)?"quizbank.html":route.slice(1);
    const file=path.resolve(root,name);
    if (!file.startsWith(root)||!fs.existsSync(file)||!fs.statSync(file).isFile()) return r.fulfill({status:404,body:""});
    return r.fulfill({path:file});
  });
  await page.addInitScript(({account,mode})=>{
    if (sessionStorage.seed) return;
    sessionStorage.seed="yes";
    if(mode==="guest")return;
    localStorage.setItem("client_auth_reset_version","2026-04-device-reset-1");
    localStorage.setItem("user_session",JSON.stringify(account));
  },{account,mode});
  try {
    await page.goto(base+target,{waitUntil:"domcontentloaded"});
    if (mode==="guest" || mode==="expired") {
      const login=page.locator(mode==="guest"?"#quizbank-login a":"#quizbank-error-login");
      await login.waitFor({state:"visible"});
      if (mode==="guest") {
        assert.match(await page.locator("#quizbank-login").innerText(),/incluso in Magic Book/);
        assert.equal(calls.length,0);
      } else assert.match(await page.locator("#study-error-message").innerText(),/scaduto/);
      await login.click();
      await page.locator("#user").fill("3331112222");
      await page.locator("#login .login-submit").click();
      await page.waitForURL(base+target);
    }
    const sheet=target.endsWith("07");
    await page.locator(sheet?"#study-reader":"#study-chapters").waitFor({state:"visible"});
    assert.equal(await page.locator("#quizbank-login").isVisible(),false);
    assert.deepEqual(calls, [...(mode==="expired"?["catalog"]:[]),...(mode!=="member"?["login"]:[]),sheet?"getStudyQuiz":"catalog"]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
    assert.deepEqual(errors,[]);
    console.log("OK",width,target,mode,calls.join(","));
  } catch(e) {
    console.error(width,target,mode,page.url(),calls,errors,(await page.locator("body").innerText()).slice(0,200));
    throw e;
  } finally {await page.close();}
}
try {
  for (const [width,target,mode] of [[360,"/quizbank","guest"],[375,"/quizbank/07","guest"],
    [1366,"/quizbank","member"],[320,"/quizbank/07","member"],[390,"/quizbank","expired"]]) await check(width,target,mode);
} finally { await browser.close(); }
