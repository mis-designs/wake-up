// Local assets and mocked API responses only; never contacts production.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {getVideoClassCatalog} from '../api/video-class-catalog.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const repo=fileURLToPath(new URL('../',import.meta.url));
const out=path.resolve(process.argv[2]);fs.mkdirSync(out,{recursive:true});
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.gif':'image/gif','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf'};
const phone='393310000000', account=process.env.QA_LIBRARY_ACCOUNT || 'master';
const role=account==='user'?'user':'admin';
const token='test.'+Buffer.from(JSON.stringify({phone,deviceId:'fixture-device-001',role,exp:2208988800,...(account==='master'||account==='denied'?{masterAdmin:true,masterAdminRevision:'a'.repeat(64)}:{})})).toString('base64url')+'.fixture';
const markup=fs.readFileSync(path.join(repo,'api/getPages.js'),'utf8').match(/const DESKTOP_LIBRARY_MARKUP = `([^]*?)`;/)[1];
const browser=await chromium.launch({headless:true,channel:'msedge'}),report=[];
try {
 for(const [width,height,native] of [[320,740,false],[375,812,false],[430,844,false],[821,600,false],[1024,768,false],[1280,640,false],[1440,900,false],[1512,720,false],[1898,900,false]]){
  if(process.env.QA_WIDTH && +process.env.QA_WIDTH!==width)continue;
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:width<800,serviceWorkers:'block',reducedMotion:'reduce',...(native?{userAgent:'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36 MagicBookViewer/1.3'}:{})});
  let previewRequests=0;
  const errors=[],api=[],missing=[];let failArtwork=false;
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.hostname!=='actions.local')return r.fulfill({status:503,body:''});
   if(u.pathname.startsWith('/api/')){
    api.push(u.pathname);
    if(u.searchParams.get('action')==='getVideoClasses')return r.fulfill({json:{ok:true,catalog:getVideoClassCatalog()}});
    if(u.searchParams.get('action')==='getAllStudyCatalog')return r.fulfill({json:{success:true,chapters:[{id:'2',title:'Segnali di pericolo',titleBn:'বিপদ সংকেত',count:26,topics:[]}]}});

    if(u.pathname==='/api/getPages' && r.request().postDataJSON()?.action==='desktopLibraryPreview'){
      previewRequests++;
      return account==='master'?r.fulfill({json:{markup}}):r.fulfill({status:403,json:{error:'master_admin_required'}});
    }
    if(u.pathname==='/api/getPages')return r.fulfill({json:{success:true,role,accessToken:token,accessTokenExpiresAt:Date.now()+86400000,expiry:'2035-01-01',pages:[],totalPages:0}});
    return r.fulfill({json:{success:true,items:[],results:[],figures:[]}});
   }
   if(u.pathname.startsWith('/quiz/') || u.pathname === '/quiz')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Destination fixture</title><h1>Destination</h1>'});
   let name=decodeURIComponent(u.pathname).replace(/^\//,'');if(!path.extname(name))name=u.pathname==='/studia-quiz'?'study-quiz.html':'index.html';
   if(failArtwork&&/easy_video|easy-video|new-class/.test(name))return r.fulfill({status:404,body:''});
   const file=path.join(repo,name);
   if(name.includes('..')||!fs.existsSync(file)||!mime[path.extname(file)]){missing.push(name);return r.fulfill({status:404,body:''});}
   return r.fulfill({body:fs.readFileSync(file),contentType:mime[path.extname(file)]});
  });
  await ctx.addInitScript(({phone,token,role})=>{
   const s={phone,deviceId:'fixture-device-001',role,accessToken:token,accessTokenExpiresAt:Date.now()+86400000,expiry:'2035-01-01',lastValid:Date.now()};
   for(const[k,v]of Object.entries({user_session:JSON.stringify(s),session:JSON.stringify(s),loggedIn:'true',phone,deviceId:s.deviceId,accessToken:token,accessTokenExpiresAt:s.accessTokenExpiresAt,client_auth_reset_version:'2026-04-device-reset-1',whatsapp_group_joined_or_clicked:'true',['whats_new_popup_show_count:mobile-ui-2026-08:'+phone]:'3'}))localStorage.setItem(k,String(v));
   const today=new Date();
   const day=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
   localStorage.setItem('magicbook.allQuizNotice.v1',JSON.stringify({day,count:3}));
   window.__MAGICBOOK_DISABLE_SCREEN_PROTECTION__=true;
   let hash=2166136261;for(const c of phone){hash^=c.codePointAt(0);hash=Math.imul(hash,16777619);}
   localStorage.setItem('magicbook.wordLearning.v1.'+(hash>>>0).toString(36),JSON.stringify({lastCompletedAt:Date.now()}));
  },{phone,token,role});
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  const ready=async()=>{
   await page.goto('https://actions.local/home',{waitUntil:'networkidle'});
   await page.locator('#home:not(.hidden)').waitFor();
   if(await page.getByRole('button',{name:'Capito',exact:true}).isVisible())await page.getByRole('button',{name:'Capito',exact:true}).click();
   await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-app-transition'));
  };
  await ready();
  const masthead=page.locator('#headerChapterName');
  await masthead.filter({hasText:'Magic Book'}).waitFor();
  assert.equal(await masthead.innerText(),'Magic Book');
  if(width>=821 && account!=='master'){
    await page.goto('https://actions.local/home?libro=all',{waitUntil:'networkidle'});
    await page.locator('#home:not(.hidden) .member-entry .member-open').waitFor();
    assert.equal(await page.locator('.book-detail,.book-back,.member-quiz-open,html[data-library-preview]').count(),0);
    assert.equal(await page.locator('.member-links #webClassButton').count(),0);
    assert.equal(await masthead.innerText(),'Magic Book');
    assert.equal(previewRequests,account==='denied'?2:0);
    await ctx.close(); console.log('Public home for '+account); continue;
  }
  const quizCover=page.locator('.member-quiz-book');
  const magicCover=page.locator(width>=821?'.book-cover-magic .member-book':'.member-cover .member-book');
  async function checkDesktopFrame(view) {
    const frame = await page.evaluate(() => {
      const bounds = selector => {
        const {left, top, right, bottom} = document.querySelector(selector).getBoundingClientRect();
        return {left, top, right, bottom};
      };
      return {
        w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, scroll: scrollY,
        brand: bounds('#headerChapterName'), nav: bounds('.member-utilities'), logo: bounds('.member-sponsor'),
        classroom: bounds('#classroomEntry'), gallery: bounds('#videoGalleryEntry')
      };
    });
    const message = view + ' ' + width + '×' + height + ' ' + JSON.stringify(frame);
    assert.ok(frame.w <= width + 1 && frame.h <= height + 1 && frame.scroll === 0, message);
    assert.ok(frame.brand.top >= 14 && height - frame.logo.bottom >= 4 && height - frame.logo.bottom <= 20, message);
    for (const tool of [frame.classroom, frame.gallery]) {
      assert.ok(tool.bottom > tool.top && Math.abs((tool.top + tool.bottom - frame.nav.top - frame.nav.bottom) / 2) <= 2, message);
    }
    assert.ok(frame.classroom.right <= frame.nav.left && frame.nav.right <= frame.gallery.left, message);
  }
  if(width>=821){
  await page.locator('html[data-library-preview]').waitFor();
  await Promise.all([quizCover,magicCover].map(cover=>cover.evaluate(img=>img.decode())));
  const [left,right]=await Promise.all([quizCover,magicCover].map(cover=>cover.boundingBox()));
  assert.ok(left.x+left.width<=right.x+1 && Math.abs(left.height-right.height)<2,'matching covers, Quiz Book first');
  const quizButton=page.locator('.member-quiz-open');
  assert.equal(await quizButton.getAttribute('aria-pressed'),width<821?'false':null);
  await page.evaluate(()=>document.fonts.ready);
  await checkDesktopFrame('Libreria');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>document.querySelector('#memberHeaderCap img')?.src.includes('/icons/') && document.querySelector('#memberHeaderCap img').naturalWidth>0);
  const title=await page.locator('#headerChapterName').boundingBox();
  const cap=await page.locator('#memberHeaderCap').boundingBox();
  assert.ok(Math.abs(title.x+title.width/2-width/2)<3,'shelf wordmark centered');
  const shelfMiddle=(left.x+left.width+right.x)/2;
  assert.ok(Math.abs(cap.x+cap.width/2-shelfMiddle)<2 && Math.abs(cap.y+cap.height/2-right.y-right.height/2)<3,'cap between the covers at artwork mid-height');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const hands=page.locator('.member-library .member-tap-cue img');
  assert.equal(await hands.count(),2);
  await hands.evaluateAll(els=>Promise.all(els.map(img=>img.decode())));
  const setCueTime=async time=>hands.evaluateAll((els,ms)=>els.map(img=>{
    const motion=img.getAnimations()[0];
    motion.pause();
    motion.currentTime=ms;
    return Number(getComputedStyle(img).opacity);
  }),time);
  const firstTap=await setCueTime(1600);
  assert.ok(firstTap[0]>.8 && firstTap[1]===0);
  await page.screenshot({path:path.join(out,`books-${width}.png`)});
  const secondTap=await setCueTime(4100);
  assert.ok(secondTap[0]<.01 && secondTap[1]>.8);
  if(process.env.QA_BOOK_FRAMES && width===375){
    const folder=path.join(out,'frames');
    fs.mkdirSync(folder,{recursive:true});
    const shelf=await page.locator('.member-library').boundingBox();
    for(let i=0;i<60;i++){
      await setCueTime(i*5000/60);
      await page.screenshot({path:path.join(folder,String(i).padStart(3,'0')+'.png'),clip:shelf});
    }
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>document.querySelector('#memberHeaderCap img')?.src.includes('/assets/home-animations/'));
  assert.ok(await hands.first().isHidden() && await hands.last().isHidden());
  const [name, badge, caption] = await Promise.all(['title','tag','caption'].map(part=>page.locator('#home .member-home .qb-entry-'+part).boundingBox()));
  if(width>=900) assert.ok(Math.abs((badge.x+badge.width/2) - (name.x+name.width+caption.x)/2) < 2,'NEW centered between the two labels');
    const detail=page.locator('.book-detail');
    const libraryBack=page.locator('#appHeader').getByRole('button',{name:'Libreria'});
    assert.ok(await libraryBack.isHidden());
    assert.equal(await page.locator('.member-links #webClassButton').isVisible(),true);
    const [bar, grid, dock, videoArrow] = await Promise.all(['.member-home .qb-entry','.member-layout','.member-utilities','.member-links .lesson-class-link img'].map(sel=>page.locator(sel).boundingBox()));
    assert.ok(Math.abs((grid.y-bar.y-bar.height)-(dock.y-grid.y-grid.height))<=2,'equal space on both sides of the book row');
    assert.equal(videoArrow,null);
    const stats=await page.locator('.member-link').nth(1).boundingBox(), mistakes=await page.locator('.member-link').nth(2).boundingBox();
    assert.equal(stats.y,mistakes.y);
    assert.ok((await page.locator('#webClassButton').boundingBox()).y>=stats.y+stats.height);
    for(const [bank,cover] of [['all',quizCover],['magic',magicCover]]){
      await cover.click();
      await detail.waitFor();
      const pane=detail.locator('[data-collection="'+bank+'"]');
      assert.equal(await masthead.innerText(),bank==='all'?'Quiz Book':'Magic Book');
      assert.ok(await page.locator('#appHeader #memberHeaderCap').isVisible());
      if(bank==='all'){
        const plate=await detail.locator('.book-plate').boundingBox(), info=await pane.boundingBox();
        assert.ok(plate.x+plate.width<=info.x && await pane.isVisible());
      }
      await detail.locator('.book-portrait').evaluate(img=>img.decode());
      await page.evaluate(()=>document.fonts.ready);
      await checkDesktopFrame(bank);
      const backBox = await libraryBack.boundingBox();
      assert.ok(backBox && backBox.x < width * .06 && Math.abs(backBox.y + backBox.height/2 - title.y - title.height/2) < 3, 'back on the left of the masthead');
      const practiceBox = await pane.getByRole('button',{name:/Fai il quiz/}).boundingBox();
      if(bank==='magic'){
        for(const [selector,original] of [['.lesson-tool-quiz','#quizButton'],['.lesson-tool-study','#webStudyButton']]){
          const paint=el=>[getComputedStyle(el).backgroundImage,getComputedStyle(el).color,getComputedStyle(el).boxShadow];
          const actual=await pane.locator(selector).evaluate(paint);
          assert.ok(actual[0].includes('gradient') && actual[2]!=='none');
          assert.deepEqual(actual,await page.locator(original).evaluate(paint),'same finish as the chapter action');
        }
        const coverBox=await detail.locator('.book-portrait').boundingBox();
        const summaryBox=await pane.locator('.book-description').boundingBox();
        const studyBox=await pane.locator('a').boundingBox(), readBox=await pane.locator('.book-reading').boundingBox();
        assert.ok(Math.abs(studyBox.height-practiceBox.height)<1,'practice and study have equal height');
        if(width>=1280) {
          for(const label of await pane.locator('.book-quiz-actions strong').all()){
            const [italian,bangla]=await label.locator('span').evaluateAll(words=>words.map(word=>word.getBoundingClientRect().top));
            assert.ok(Math.abs(italian-bangla)<12,'both languages share one line');
          }
        }
        const art=await detail.locator('.book-portrait').evaluate(img=>{
          const canvas=document.createElement('canvas');
          canvas.width=img.naturalWidth*2;
          canvas.height=img.naturalHeight*2;
          const ctx=canvas.getContext('2d');
          ctx.drawImage(img,0,0,canvas.width,canvas.height);
          const pixels=ctx.getImageData(0,Math.floor(canvas.height/2),canvas.width,1).data;
          const printed=x=>pixels[x*4+3]>230 && Math.min(...pixels.slice(x*4,x*4+3))<220;
          let left=0,right=canvas.width-1;
          while(left<canvas.width && !printed(left))left++;
          while(right>left && !printed(right))right--;
          const box=img.getBoundingClientRect();
          const drawn=Math.min(box.width,box.height*canvas.width/canvas.height);
          const start=box.left+(box.width-drawn)/2;
          return {left:start+left*drawn/canvas.width,right:start+(right+1)*drawn/canvas.width};
        });
        const textRight=await pane.locator('.book-description span').evaluateAll(lines=>Math.max(...lines.flatMap(line=>{
          const range=document.createRange();
          range.selectNodeContents(line);
          return [...range.getClientRects()].map(rect=>rect.right);
        })));
        const leftGap=art.left-textRight, rightGap=practiceBox.x-art.right;
        console.log('Cover spacing', {width,leftGap,rightGap,center:(art.left+art.right)/2});
        assert.ok(Math.abs((art.left+art.right)/2-width/2)<1,'printed cover centered in viewport');
        assert.ok(leftGap>0 && Math.abs(leftGap-rightGap)<2,'same clearance from text and actions');
        assert.ok(summaryBox.x+summaryBox.width<coverBox.x && readBox.x+readBox.width<coverBox.x && await detail.locator('#bookDetailTitle').isHidden());
        assert.ok(summaryBox.y+summaryBox.height<readBox.y && Math.abs(summaryBox.x-readBox.x)<1);
        assert.ok(coverBox.x+coverBox.width<practiceBox.x && Math.abs(practiceBox.x-studyBox.x)<1 && practiceBox.y+practiceBox.height<studyBox.y,'practice stacked above study on the right');
        assert.equal(await pane.locator('.book-reading img').count(),0);
        const phrases=await pane.locator('.book-description span').allTextContents();
        assert.deepEqual(phrases.map(text=>text.trim().split(/\s+/u).length),[4,6,6]);
        const type=await pane.locator('.book-description span').first().evaluate(el=>({family:getComputedStyle(el).fontFamily,weight:getComputedStyle(el).fontWeight}));
        assert.ok(type.family.includes('Anek Bangla') && type.weight==='500');
        const emphasis=pane.locator('.book-description strong');
        assert.deepEqual(await emphasis.allTextContents(),['সবচেয়ে গুরুত্বপূর্ণ','বেশি ভুল হয়','৭৮৬টি কুইজ']);
        assert.ok(await emphasis.evaluateAll(words=>words.every(el=>getComputedStyle(el).fontWeight==='700' && getComputedStyle(el).fontFamily.includes('Anek Bangla'))));
        const cdp=await ctx.newCDPSession(page);
        await cdp.send('DOM.enable');
        await cdp.send('CSS.enable');
        const {root}=await cdp.send('DOM.getDocument');
        const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'.book-introduction .book-description span'});
        const {fonts}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId});
        assert.ok(fonts.some(f=>f.isCustomFont && /AnekBangla/i.test(f.postScriptName) && f.glyphCount>0),JSON.stringify(fonts));
        await cdp.detach();
      }
      assert.ok(practiceBox.width <= (bank==='magic'?336:300) && practiceBox.height >= 44,'compact practice target');
      if(bank === 'magic') {
        await pane.locator('.book-reading').focus();
        await page.keyboard.press('Tab');
        assert.ok(await pane.getByRole('button',{name:/Fai il quiz/}).evaluate(el=>el===document.activeElement));
        await page.keyboard.press('Tab');
        assert.ok(await pane.locator('a').evaluate(el=>el===document.activeElement));
        await pane.locator('a').evaluate(el=>el.blur());
      }
      assert.ok(await pane.locator('.book-description').evaluate(el=>getComputedStyle(el).fontFamily.includes('Anek Bangla') && document.fonts.check(getComputedStyle(el).fontWeight+' 22px "Anek Bangla"',el.textContent)));
      assert.ok(await detail.locator('.book-plate').evaluate(el=>getComputedStyle(el).backgroundImage==='none'));
      await page.emulateMedia({reducedMotion:'no-preference'});
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.book-portrait')).animationName==='book-cover-float');
      if(bank==='magic'){
        const pages=pane.locator('.book-reading-pages');
        const pageStyles=await pages.evaluate(el=>['::before','::after'].map(pseudo=>{
          const style=getComputedStyle(el,pseudo);
          return [style.animationName,style.animationDelay];
        }));
        assert.deepEqual(pageStyles,[['book-page-left','0s'],['book-page-right','0.14s']]);
        const icons=pane.locator('.book-quiz-actions img');
        assert.deepEqual(await icons.evaluateAll(images=>images.map(img=>getComputedStyle(img).animationName)),['book-practice-tap','book-study-turn']);
        if(width===1512 && process.env.QA_MAGIC_FRAMES){
          const folder=path.join(out,'frames');
          fs.mkdirSync(folder,{recursive:true});
          const spread=detail.locator('.book-spread');
          const clip=await spread.boundingBox();
          for(let i=0;i<48;i++){
            await spread.evaluate((el,time)=>{
              for(const animation of el.getAnimations({subtree:true})){
                animation.pause();
                animation.currentTime=time;
              }
            },i*100);
            await page.screenshot({path:path.join(folder,String(i).padStart(3,'0')+'.png'),clip});
          }
        }
      }
      if(bank==='all'){
        const card=pane.locator('.book-study-all');
        const scene=card.locator('.book-road-scene[data-road-moving]');
        await scene.waitFor();
        const art=await scene.boundingBox(), bounds=await card.boundingBox();
        assert.ok(Math.abs(art.width-1.5*art.height)<1 && art.x>=bounds.x && art.x+art.width<=bounds.x+bounds.width+1, 'complete 3:2 scene inside the card');
        assert.equal(await scene.locator('.study-near').evaluate(el=>getComputedStyle(el).animationName),'study-car-signal');
        assert.equal(await scene.locator('.study-tail i').first().evaluate(el=>getComputedStyle(el).animationName),'study-exhaust-puff');
        const trees=scene.locator('canvas');
        const samples=await trees.evaluateAll(els=>els.map(el=>el.toDataURL()));
        await page.waitForFunction(previous=>Array.from(document.querySelectorAll('.book-road-scene canvas')).every((el,i)=>el.toDataURL()!==previous[i]),samples);
        const heading=card.getByRole('heading',{name:'Quiz Book',exact:true});
        const summary=card.locator('.book-description');
        const studyAction=pane.getByRole('link',{name:/^Studia i quiz/});
        const [titleBox,summaryBox,studyBox]=await Promise.all([heading.boundingBox(),summary.boundingBox(),studyAction.boundingBox()]);
        const tagBox=await card.getByText('NEW',{exact:true}).boundingBox();
        assert.ok(tagBox.x>titleBox.x+titleBox.width && Math.abs((tagBox.y+tagBox.height/2)-(titleBox.y+titleBox.height/2))<1,'NEW sits beside the title');
        assert.ok(titleBox.y>=bounds.y && summaryBox.y>=titleBox.y+titleBox.height-1 && summaryBox.y+summaryBox.height<=bounds.y+bounds.height);
        assert.ok(practiceBox.y>=bounds.y+bounds.height && Math.abs(practiceBox.y-studyBox.y)<1 && practiceBox.x+practiceBox.width<studyBox.x,'practice and study in one row below the artwork '+JSON.stringify({bounds,practiceBox,studyBox}));
        assert.equal(await card.getAttribute('href'),await studyAction.getAttribute('href'));
        const videoAction=pane.getByRole('link',{name:/Pial Sir/});
        assert.equal(await videoAction.getAttribute('href'),await page.locator('#webClassButton').getAttribute('href'));
        await videoAction.locator('img').evaluate(img=>img.decode());
        const videoBox=await videoAction.boundingBox();
        assert.ok(videoBox.x>=studyBox.x+studyBox.width && Math.abs(videoBox.y-studyBox.y)<1 && videoBox.width>=44 && videoBox.height>=44);
        assert.ok(videoBox.x+videoBox.width<=bounds.x+bounds.width+1,'three actions fit under the illustration');
        assert.equal(await card.locator('.book-record,.book-study-answers').count(),0);
        assert.equal(await card.locator('button,a,[tabindex]').count(),0);
        if(width===1512 && process.env.QA_ROAD_FRAMES){
          const folder=path.join(out,'frames');
          fs.mkdirSync(folder,{recursive:true});
          const timestamps=[];
          for(let i=0;i<36;i++){
            timestamps.push(Date.now());
            await card.screenshot({path:path.join(folder,String(i).padStart(3,'0')+'.png')});
            await page.waitForTimeout(70);
          }
          fs.writeFileSync(path.join(folder,'timing.json'),JSON.stringify(timestamps));
        }
      }
      await page.emulateMedia({reducedMotion:'reduce'});
      if(bank==='magic'){
        assert.equal(await pane.locator('.book-reading-pages').evaluate(el=>getComputedStyle(el,'::before').animationName),'none');
        assert.ok(await pane.locator('.book-quiz-actions img').evaluateAll(images=>images.every(img=>getComputedStyle(img).animationName==='none')));
      }
      if(bank==='all'){
        assert.ok(await pane.locator('.study-near').isHidden());
      }
      await page.screenshot({path:path.join(out,`detail-${bank}-${width}.png`)});
      await pane.getByRole('button',{name:/Fai il quiz/}).click();
      const overlay=page.locator('#quizModeOverlay.qms-visible');
      await overlay.waitFor();
      if(bank==='magic'){
        assert.equal(await overlay.locator('#qmsCardMix').isVisible(),true);
        assert.equal(await overlay.locator('.web-exam-options').isVisible(),false);
        assert.equal(await overlay.locator('.web-quiz-hub').isVisible(),false);
      }else{
        assert.equal(await overlay.locator('legend:visible').allTextContents().then(x=>x.join(',')),'All Quiz');
      }
      await page.keyboard.press('Escape');
      await overlay.waitFor({state:'hidden'});
      if(bank==='all' && width===1512) await pane.locator('.book-study-all').click({position:{x:12,y:12}});
      else await pane.getByRole('link',{name:/^Studia i quiz/}).click();
      await page.waitForURL(u=>u.pathname==='/studia-quiz' && u.searchParams.get('bank')===bank);
      await page.locator(bank==='all'?'#study-directory a[data-study-accent]':'#study-chapters .study-chapter').first().waitFor({timeout:8000}).catch(async error=>{console.error({url:page.url(),errors,missing:missing.slice(-8),text:(await page.locator('body').innerText()).slice(0,400),api:api.slice(-8)});throw error;});
      if(width===1024){
        await page.locator('#study-back').click();
        await page.waitForURL(u=>u.pathname==='/home' && u.searchParams.get('libro')===bank);
      }else await page.goBack();
      await detail.waitFor();
      if(bank==='all'){
        await pane.getByRole('link',{name:/Pial Sir/}).click();
        await page.waitForURL('**/studia-quiz?view=videos');
        await page.locator('#study-videos #vc-chapters-heading').waitFor();
        await page.goBack();
        await detail.waitFor();
        assert.equal(await masthead.innerText(),'Quiz Book');
      }
      if(bank==='magic'){
        const readBook = pane.getByRole('button',{name:'বই পড়ুন',exact:true});
        assert.ok(await pane.locator('button, a').first().evaluate(el => el.classList.contains('book-reading')));
        const readBounds = await readBook.boundingBox();
        assert.ok(readBounds.width < 300 && readBounds.height >= 44);
        await readBook.click();
        await page.locator('#chapters:not(.hidden)').waitFor();
        const chapterActions=page.locator('#chapters .lesson-actions');
        assert.deepEqual(await chapterActions.locator(':is(button,a):visible').evaluateAll(els=>els.map(el=>el.id)),['quizButton']);
        const onlyQuiz=chapterActions.locator('#quizButton');
        const quizBounds=await onlyQuiz.boundingBox(), row=await chapterActions.boundingBox();
        assert.ok(Math.abs((quizBounds.x+quizBounds.width/2)-(row.x+row.width/2))<2,'single chapter action centered');
        await onlyQuiz.scrollIntoViewIfNeeded();
        await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-app-transition'));
        await page.evaluate(()=>document.fonts.ready);
        await page.screenshot({path:path.join(out,`magic-chapters-${width}.png`)});
        await onlyQuiz.click();
        await overlay.waitFor();
        assert.ok(await overlay.locator('#qmsCardMix').isVisible());
        await page.keyboard.press('Escape');
        await overlay.waitFor({state:'hidden'});
        await page.goBack();
        await detail.waitFor();
      }
      await libraryBack.click();
      await detail.waitFor({state:'hidden'});
      assert.equal(await masthead.innerText(),'Magic Book');
      await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-app-transition'));
    }
    await page.locator('#webClassButton').click();
    await page.waitForURL('**/studia-quiz?view=videos');
    if(width === 1512) {
      await page.goto('https://actions.local/study-quiz.html?view=chapters',{waitUntil:'networkidle'});
      await page.emulateMedia({reducedMotion:'no-preference'});
      await page.locator('#study-directory .study-scene[data-road-moving] .study-near').waitFor();
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.goto('https://actions.local/home?libro=all',{waitUntil:'networkidle'});
      await libraryBack.waitFor();
      assert.equal(await masthead.innerText(),'Quiz Book');
      await libraryBack.click();
      assert.equal(new URL(page.url()).searchParams.get('libro'), null);
      assert.ok(await libraryBack.isHidden() && await quizButton.evaluate(el=>el===document.activeElement));
      await quizCover.click();
      await page.goBack();
      await libraryBack.waitFor({state:'hidden'});
      assert.equal(await masthead.innerText(),'Magic Book');
      await page.goForward();
      await libraryBack.waitFor();
      assert.equal(await masthead.innerText(),'Quiz Book');
      await page.setViewportSize({width:430,height:844});
      await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-library-preview'));
      assert.equal(await page.locator('.book-back').count(),0);
      assert.equal(await masthead.innerText(),'Magic Book');
      await page.setViewportSize({width,height});
      await libraryBack.waitFor();
      assert.equal(await page.locator('.book-back').count(),1);
      assert.equal(await masthead.innerText(),'Quiz Book');
    }
    await ready();
  }else{
  assert.ok(await quizCover.isHidden());
  assert.ok(await magicCover.isVisible());
  assert.ok(await page.locator('.member-entry .member-animation').isVisible());
  await page.screenshot({path:path.join(out,`books-${width}.png`)});
  await page.locator('.member-entry .member-open').focus();
  await page.keyboard.press('Enter');
  await page.locator('#chapters:not(.hidden)').waitFor();
  assert.equal(await page.locator('#memberHeaderCap').isVisible(),false);
  await ready();

  }

  if(width<821){
   assert.equal(await page.locator('#home .member-learning-actions>.lesson-tool').count(),3);
   const ys=await page.locator('#home .member-link').evaluateAll(es=>es.map(e=>Math.round(e.getBoundingClientRect().top)));
   assert.equal(new Set(ys).size,1);assert.ok(await page.evaluate(()=>document.querySelector('#webClassButton').getBoundingClientRect().bottom<=document.querySelector('.member-links').getBoundingClientRect().top));
   await page.locator('#webClassButton').scrollIntoViewIfNeeded();
   await page.screenshot({path:path.join(out,`home-${width}.png`),fullPage:true});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   await page.locator('#quizButton').click();await page.locator('#quizModeOverlay.qms-visible').waitFor();
   await page.keyboard.press('Escape');await page.locator('#quizModeOverlay').waitFor({state:'hidden'});
   assert.ok(page.url().endsWith('/home'));
   assert.equal(await page.evaluate(()=>document.activeElement.id),'quizButton');
   for(const [id,view]of [['webStudyButton','chapters'],['webClassButton','videos']]){
    await page.locator('#'+id).click();await page.waitForURL('**/studia-quiz?view='+view);
    if(view==='chapters'){
      const chooser=page.locator('#study-directory.study-bank-picker');
      await chooser.waitFor();
      const editions=chooser.locator('.study-editions');
      const covers=editions.locator('.study-edition-cover');
      assert.equal(await editions.locator('.study-bridge').isHidden(),account==='master');
      assert.equal(await editions.locator('.study-magic-goal').isHidden(),account==='master');
      assert.equal(await editions.locator('.study-edition-cover:visible').count(),account==='master'?2:0);
      if(account==='master'){
        await editions.scrollIntoViewIfNeeded();
        await covers.evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
        await page.evaluate(()=>document.fonts.ready);
        const art=await covers.last().boundingBox(), copy=await editions.locator('.study-edition-magic .study-edition-heading').boundingBox();
        assert.ok(art.x>=copy.x+copy.width && art.height>0,'cover to the right of the copy');
        await editions.screenshot({path:path.join(out,`schede-mobile-${width}.png`)});
        assert.deepEqual(await covers.evaluateAll(imgs=>imgs.map(img=>getComputedStyle(img).animationName)), ['none','none']);
        await page.emulateMedia({reducedMotion:'no-preference'});
        for (const cover of await covers.all()) {
          const motion = await cover.evaluate(img => {
            const float = img.getAnimations().find(animation => animation.animationName === 'study-cover-float');
            if (!float) return null;
            const card = img.closest('a').getBoundingClientRect();
            const bounds = [0,.5].map(phase => {
              float.pause();
              float.currentTime = float.effect.getTiming().delay + phase * float.effect.getTiming().duration;
              return img.getBoundingClientRect();
            });
            float.play();
            return {lift:bounds[0].top - bounds[1].top, fits:bounds.every(b => b.top >= card.top && b.right <= card.right && b.bottom <= card.bottom && b.left >= card.left)};
          });
          assert.ok(motion?.lift > 4 && motion.fits, 'book floats within its card');
        }
        await page.emulateMedia({reducedMotion:'reduce'});
        for(const [bank,destination] of [['all','#study-directory .study-catalog-row'],['magic','#study-chapters .study-chapter']]){
          await editions.locator('.study-edition-'+bank).click({position:{x:12,y:12}});
          await page.waitForURL(u=>u.searchParams.get('bank')===bank);
          await page.locator(destination).first().waitFor();
          await page.goBack();
          await chooser.waitFor();
        }
        await page.setViewportSize({width:1024,height:768});
        assert.equal(await editions.locator('.study-card-disc:visible').count(),2);
        assert.ok(await covers.first().isHidden() && await covers.last().isHidden());
        await page.setViewportSize({width,height});
      }
    }
    await ready();
   }
   await page.locator('.member-open').click();await page.locator('#chapters:not(.hidden)').waitFor();
   assert.equal(await page.locator('#chapters .lesson-actions').isVisible(),false);
   assert.equal(await page.locator('#engineBtn').isVisible(),true);
   assert.equal(await page.locator('#chapters>.web-chapter-heading').count(),1);
   assert.ok(await page.evaluate(()=>document.querySelector('#backBtn').getBoundingClientRect().bottom < document.querySelector('#chapters>.web-chapter-heading').getBoundingClientRect().top));
   await page.screenshot({path:path.join(out,`chapters-${width}.png`),fullPage:true});
  }else{assert.equal(await page.locator('#chapters #quizButton').count(),1);assert.equal(await page.locator('.member-learning-actions').isVisible(),false);}
  if(width===375 && account==='master'){
    const cdp=await ctx.newCDPSession(page);
    await cdp.send('Emulation.setUserAgentOverride',{userAgent:'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36 MagicBookViewer/1.3'});
    await page.goto('https://actions.local/studia-quiz?view=chapters');
    const editions=page.locator('html.android-webview .study-editions');
    await editions.waitFor();
    assert.ok(await editions.locator('.study-bridge').isHidden());
    assert.equal(await editions.locator('.study-edition-cover:visible').count(),2);
    await editions.locator('.study-edition-magic').click();
    await page.locator('#study-chapters .study-chapter').first().waitFor();
    await cdp.detach();
  }
  assert.deepEqual(errors,[]);
  report.push({width,height,native,errors,requests:api.length});console.log(JSON.stringify(report.at(-1)));await ctx.close();
 }
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
}finally{await browser.close();}
