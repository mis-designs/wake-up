(function(root){
 'use strict';
 const cache=new Map(),pending=new Map(),inlineBindings=new Set();let active=null,returning=false;
 function credentials(allBooks){
  try{
   if(allBooks)return{phone:localStorage.getItem('allBooks.phone')||'',deviceId:localStorage.getItem('allBooks.deviceId')||'',accessToken:localStorage.getItem('allBooks.accessToken')||''};
   const stored=JSON.parse(localStorage.getItem('user_session')||localStorage.getItem('session')||'{}');
   return{phone:stored.phone||localStorage.getItem('phone')||'',deviceId:stored.deviceId||localStorage.getItem('deviceId')||'',accessToken:localStorage.getItem('accessToken')||stored.accessToken||''};
  }catch{return{};}
 }
 async function lookupOnce(figure,options,signal,force=false,cutId,partId,block){
  const auth=credentials(options.allBooks);
  const endpoint=(options.allBooks?'/api/quiz':location.pathname.includes('quizbank')?'/api/quizbank':'/api/quiz')+languageQuery(options);
  if(!auth.phone||!auth.deviceId||!auth.accessToken)return{available:false};
  const key=endpoint+':'+auth.accessToken+':'+figure,hit=cache.get(key);if(!force&&hit&&hit.expires>Date.now())return hit.value;
  const action=cutId ? {action:'playFigureCut',video:{cutId,block}} : {action:'getFigureVideo',...(partId?{video:{partId}}:{})};
  const response=await fetch(endpoint,{method:'POST',cache:'no-store',signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+auth.accessToken},body:JSON.stringify({...action,phone:auth.phone,deviceId:auth.deviceId,figure})});
  if(cutId) {
    if(credentials(options.allBooks).accessToken!==auth.accessToken)throw Error('session_changed');
    return response;
  }
  const value=await response.json();if(!response.ok||value.error)throw Error(value.error||'unavailable');
  if(credentials(options.allBooks).accessToken!==auth.accessToken)throw Error('session_changed');
  if(value.accessToken){try{const prefix=options.allBooks?'allBooks.':'';localStorage.setItem(prefix+'accessToken',value.accessToken);localStorage.setItem(prefix+'accessTokenExpiresAt',String(value.accessTokenExpiresAt||''));}catch{}}
  if(!partId)cache.set(key,{value,expires:Date.now()+60000});
  while(cache.size>64)cache.delete(cache.keys().next().value);return value;
 }
 function languageQuery(options) {
  return !options.allBooks && root.MagicQuizEnglish?.enabled() ? '?quizLanguage=en' : '';
 }
 function lookup(figure,options,signal,force=false){
  const key=(options.allBooks?'all':location.pathname.includes('quizbank')?'bank':'magic')+languageQuery(options)+':'+credentials(options.allBooks).accessToken+':'+figure;
  let task=pending.get(key);
  if(!task){const controller=new AbortController();task={controller,users:0};task.promise=lookupOnce(figure,options,controller.signal,force).finally(()=>{if(pending.get(key)===task)pending.delete(key);});pending.set(key,task);}
  task.users++;
  return new Promise((resolve,reject)=>{let done=false;const finish=(error,value)=>{if(done)return;done=true;signal?.removeEventListener('abort',abort);if(--task.users===0&&pending.get(key)===task){pending.delete(key);task.controller.abort();}error?reject(error):resolve(value);};const abort=()=>finish(new DOMException('Aborted','AbortError'));signal?.addEventListener('abort',abort,{once:true});task.promise.then(value=>finish(null,value),finish);if(signal?.aborted)abort();});
 }
 function observeFigure(image,trigger,figure,title){
  const frame=trigger.closest('.study-figure-frame');if(!frame)return()=>{};
  frame.classList.add('figure-video-inline-frame');const anchor=document.createElement('span');anchor.className='figure-video-inline-anchor';frame.append(anchor);let dispose;
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();dispose=attach({image,figure,title,before:anchor,quiet:true,buttonClass:'fvp-action figure-video-inline'});}});observer.observe(frame);
  const binding={trigger,dispose:()=>{observer.disconnect();dispose?.();anchor.remove();frame.classList.remove('figure-video-inline-frame');inlineBindings.delete(binding);}};inlineBindings.add(binding);return binding.dispose;
 }
 const removed=new MutationObserver(()=>{for(const binding of inlineBindings)if(!binding.trigger.isConnected)binding.dispose();});removed.observe(document.body,{childList:true,subtree:true});
 function close(fromHistory=false){
  if(!active)return;const s=active;active=null;s.controller.abort();s.playback?.abort();s.stopPractice?.();s.media?.abort();s.video.pause();s.video.removeAttribute('src');s.video.load();
  if(s.audioToken)void root.MagicAudioFocus?.completeTransient(s.audioToken,{resume:false});s.unmount();
  if(!fromHistory&&history.state?.figureVideoPlayer===s.key){returning=true;history.back();}
 }
 function installEndCard(video, options, practice, status) {
  const panel = document.createElement('section');
  panel.className = 'fvp-finale';
  panel.hidden = true;
  panel.innerHTML = `<div class="fvp-flashcard" aria-hidden="true"><canvas width="380" height="250"></canvas></div>
    <div class="fvp-finale-copy"><h3 lang="bn" tabindex="-1">চলুন, একটি কুইজ হয়ে যাক!</h3>
    <p class="fvp-invite">Una domanda sulla figura appena vista.</p>
    <button class="fvp-start" type="button"><span lang="bn">কুইজ শুরু করুন</span><span>Inizia il quiz</span></button>
    <div class="fvp-exercise" hidden><p class="fvp-question" tabindex="-1"></p>
    <div class="fvp-choices"><button type="button" value="true">Vero</button><button type="button" value="false">Falso</button></div>
    <p class="fvp-result" aria-live="polite"></p></div>
    <button class="fvp-replay" type="button">Rivedi il video</button></div>`;
  (video.closest('.mb-film-slot,.mb-cinema') || video).after(panel);
  const title = panel.querySelector('h3'), intro = panel.querySelector('.fvp-invite');
  const start = panel.querySelector('.fvp-start'), exercise = panel.querySelector('.fvp-exercise');
  const question = panel.querySelector('.fvp-question'), result = panel.querySelector('.fvp-result');
  const choices = [...panel.querySelectorAll('.fvp-choices button')];
  const replay = panel.querySelector('.fvp-replay');
  const art = panel.querySelector('canvas'), image = options.image;
  if (image?.complete && image.naturalWidth) {
    const scale = Math.min(art.width / image.naturalWidth, art.height / image.naturalHeight);
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
    art.getContext('2d').drawImage(image, (art.width-w)/2, (art.height-h)/2, w, h);
  } else {
    art.parentElement.hidden = true;
  }
  const hasQuiz = Boolean(practice?.question && typeof practice.correct === 'boolean');
  const english = practice?.question_en && root.MagicQuizEnglish?.enabled() && root.MagicQuizEnglish;
  if (english) {
    english.bind([practice]);
    question.lang = 'en';
    choices.forEach(button => { button.textContent = button.value === 'true' ? 'True' : 'False'; });
    const listen = document.createElement('button');
    listen.type = 'button';
    listen.className = 'fvp-replay';
    listen.textContent = 'Listen in English';
    const stop = () => { english.stop(listen); listen.classList.remove('is-playing'); };
    listen.onclick = () => {
      if (listen.classList.contains('is-playing')) stop();
      else english.speak(practice,listen,stop);
    };
    exercise.append(listen);
    active.stopPractice = stop;
  }
  video.addEventListener('ended', () => {
    if (!video.isConnected) return;
    video.hidden = true;
    panel.hidden = false;
    status.textContent = '';
    title.textContent = hasQuiz ? 'চলুন, একটি কুইজ হয়ে যাক!' : 'ভিডিওটি শেষ হয়েছে।';
    title.hidden = false;
    intro.hidden = start.hidden = !hasQuiz;
    exercise.hidden = true;
    result.textContent = '';
    for (const button of choices) { button.disabled = false; delete button.dataset.result; }
    title.focus({preventScroll:true});
  });
  start.onclick = () => {
    start.hidden = intro.hidden = title.hidden = true;
    question.textContent = english ? practice.question_en : practice.question;
    exercise.hidden = false;
    question.focus({preventScroll:true});
  };
  for (const button of choices) button.onclick = () => {
    const right = button.value === String(practice.correct);
    for (const choice of choices) {
      choice.disabled = true;
      if (choice.value === String(practice.correct)) choice.dataset.result = 'correct';
      else if (choice === button) choice.dataset.result = 'wrong';
    }
    result.textContent = right ? 'Corretto! উত্তরটি সঠিক।' :
      (practice.correct ? 'La risposta corretta è Vero.' : 'La risposta corretta è Falso.');
    if (english) result.textContent = right ? 'Correct!' : (practice.correct ? 'The correct answer is True.' : 'The correct answer is False.');
    replay.focus({preventScroll:true});
  };
  replay.onclick = () => {
    active?.stopPractice?.();
    panel.hidden = true;
    video.hidden = false;
    video.currentTime = 0;
    video.focus();
    void video.play().catch(() => { status.textContent = 'Premi play per rivedere il video.'; });
  };
 }
 function open(options,value,trigger){
  if(active||returning)return;
  const overlay=document.createElement('div');overlay.className='fvp-overlay';
  overlay.innerHTML='<section class="fvp-card" role="dialog" aria-modal="true" aria-labelledby="fvp-title"><header><h2 id="fvp-title"></h2><button type="button" class="fvp-action" aria-label="Chiudi video della figura"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></button></header><div class="mb-film-slot"><video controls controlslist="nodownload noremoteplayback" disablepictureinpicture disableremoteplayback playsinline preload="metadata"></video></div><p role="status"></p><button type="button" class="fvp-retry" hidden>Riprova video</button></section>';
  overlay.querySelector('h2').textContent=options.title;const video=overlay.querySelector('video'),exit=overlay.querySelector('.fvp-action'),status=overlay.querySelector('[role=status]'),retry=overlay.querySelector('.fvp-retry');
  video.addEventListener('contextmenu',event=>event.preventDefault());
  const s={video,trigger,controller:new AbortController(),key:crypto.randomUUID()};active=s;
  video.addEventListener('ended', () => {
    if (s.audioToken) void root.MagicAudioFocus?.completeTransient(s.audioToken,{resume:false});
    s.audioToken = null;
    if (document.fullscreenElement === video) void document.exitFullscreen().catch(() => {});
    if (video.webkitDisplayingFullscreen) video.webkitExitFullscreen?.();
  });
  const enhanced = !options.allBooks;
  if (!enhanced) {
    video.setAttribute('controlslist','nodownload');
    video.removeAttribute('disablepictureinpicture');
    video.removeAttribute('disableremoteplayback');
    video.parentElement.replaceWith(video);
  }
  installEndCard(video,options,value.practice,status);
  const dialog = overlay.querySelector('.fvp-card');
  if (enhanced) {
    dialog.classList.add('mb-film-opening');
    s.media = new AbortController();
    import('/study-media.mjs?v=3').then(player => player.mount(video,s.media.signal)).catch(() => dialog.classList.remove('mb-film-opening'));
  }
  exit.onclick=()=>close();
  async function start(result,partId=result?.partId) {
    s.playback?.abort();
    const controller=s.playback=new AbortController();
    const signal=controller.signal;
    retry.hidden=true;
    s.partId=partId;
    if(partId){
      s.parts?.select(partId);
      s.stopPractice?.();
      dialog.querySelector('.fvp-finale').hidden=true;
      video.hidden=false;
      video.pause();
      video.removeAttribute('src');
      video.load();
      if(!result){
        status.textContent='Apertura della parte…';
        const timer=setTimeout(()=>controller.abort(),20000);
        try {
          result=await lookupOnce(options.figure,options,signal,true,null,partId);
        } catch { result=null; }
        finally { clearTimeout(timer); }
      }
      if(active!==s || s.playback!==controller)return;
      if(!result?.available || result.partId!==partId || signal.aborted){
        status.textContent='Parte non disponibile. Riprova o scegli un’altra parte.';
        retry.hidden=false;return;
      }
      s.parts?.track(partId,signal);
    }
    function attach(src) {
      signal.throwIfAborted();
      video.src=src;
      void video.play().catch(()=>{if(active===s&&!signal.aborted&&!video.error)status.textContent='Premi play per avviare il video.';});
    }
    if(!result.cutId) {
      status.textContent='';
      if(result.series){
        const host=document.createElement('div');
        status.before(host);
        signal.addEventListener('abort',()=>host.remove(),{once:true});
        const phone=credentials(options.allBooks).phone;
        import('/video-episodes.mjs?v=1').then(module=>module.mountPlayer({
          video,container:host,series:result.series,duration:result.duration,phone,signal,
          onSelect(){
            const finale=dialog.querySelector('.fvp-finale');
            if(finale)finale.hidden=true;
            video.hidden=false;
            s.stopPractice?.();
          }
        })).catch(()=>{if(!signal.aborted)status.textContent='Indice non disponibile. Puoi guardare il video intero.'});
      }
      attach(result.url);return;
    }
    status.textContent='Apertura dello spezzone…';
    try {
      const read=(block,currentSignal)=>lookupOnce(options.figure,options,currentSignal, true,result.cutId,null,block);
      function show(media){
        signal.throwIfAborted();
        const url=URL.createObjectURL(media);
        signal.addEventListener('abort',()=>URL.revokeObjectURL(url),{once:true});
        status.textContent='';
        attach(url);
      }
      if(result.duration>600){
        const {playLongCut}=await import('/figure-cut-player.mjs?v=1');
        return await playLongCut({video,duration:result.duration,read,signal,attach:show});
      }
      const [{playClip},response]=await Promise.all([import('/video-cut-playback.mjs?v=1'),read(undefined,signal)]);
      await playClip(response,result.duration,signal,show);
    } catch {
      if(signal.aborted||active!==s)return;
      controller.abort();
      video.pause();
      status.textContent='Spezzone non disponibile. Riprova.';
      retry.hidden=false;
    }
  }
  video.addEventListener('play',()=>{if(s.audioToken&&root.MagicAudioFocus?.isCurrent(s.audioToken))return;document.querySelectorAll('audio,video').forEach(media=>{if(media!==video)media.pause();});root.speechSynthesis?.cancel();s.audioToken=root.MagicAudioFocus?.beginTransient({key:'figure-video',stop:()=>video.pause()});});
  video.onerror=()=>{status.textContent='Il video non si apre. Controlla la connessione e riprova.';retry.hidden=false;};
  retry.onclick=async()=>{if(s.partId)return start(null,s.partId);retry.disabled=true;status.textContent='Caricamento…';const timer=setTimeout(()=>s.controller.abort(),20000);try{const result=await lookup(options.figure,options,s.controller.signal,true);if(active!==s)return;if(!result.available){status.textContent='Il video non è più disponibile.';return;}void start(result);}catch{if(active===s)status.textContent='Video non disponibile. Riprova.';}finally{clearTimeout(timer);retry.disabled=false;if(active===s&&s.controller.signal.aborted)s.controller=new AbortController();}};
  document.body.append(overlay);s.unmount=root.MagicBookPopup.mount(overlay,{returnFocus:trigger,initialFocus:exit,bodyClass:'fvp-open',onDismiss:()=>close(),focusable:()=>overlay.querySelectorAll('button:not([hidden]),video,input[type=range],input[type=search]')});
  history.pushState({...history.state,figureVideoPlayer:s.key},'',location.href);
  function showParts(){
    retry.hidden=true;
    status.textContent='Apertura delle parti…';
    const phone=credentials(options.allBooks).phone;
    import('/figure-parts.mjs?v=1').then(module=>module.mountParts({
      video,dialog,playlist:value.playlist,phone,signal:s.controller.signal,onChoose:id=>void start(null,id)
    })).then(parts=>{
      if(active!==s)return;
      s.parts=parts;
      retry.textContent='Riprova video';
      retry.onclick=()=>void start(null,s.partId);
      const id=parts.resumeId||value.partId;
      void start(id===value.partId?value:null,id);
    }).catch(()=>{
      if(active!==s)return;
      status.textContent='Elenco non disponibile.';
      retry.hidden=false;
      retry.onclick=showParts;
      retry.textContent='Riprova ad aprire le parti';
    });
  }
  if(value.playlist?.length)showParts();else void start(value);
 }
 function attach(options){
  let controller=new AbortController();const button=document.createElement('button'),note=document.createElement('span');let value,disposed=false;
  button.type='button';button.className=options.buttonClass||'fvp-action';button.classList.add('figure-video-play');button.hidden=true;button.setAttribute('aria-label','Guarda il video: '+options.title);button.title='Guarda il video';
  button.innerHTML=button.classList.contains('figure-video-inline')?'<img class="figure-video-person" src="/icons/figure-video-thinking.png" alt="" draggable="false"><img class="figure-video-meaning" src="/icons/figure-video-meaning.svg" alt="" draggable="false">':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5.5v13l10-6.5Z" fill="currentColor"/></svg>';
  note.className='figure-video-status';note.setAttribute('role','status');options.before.before(button,note);
  button.onclick=()=>{if(value?.available||value?.playlist?.length)open(options,value,button);else void load(true);};
  async function load(force=false){if(controller.signal.aborted)controller=new AbortController();const timer=setTimeout(()=>controller.abort(),20000);button.disabled=true;try{value=await lookup(options.figure,options,controller.signal,force);if(disposed)return;button.hidden=!value.available&&!value.playlist?.length;button.dataset.available=String(!button.hidden);button.title=value.playlist?.length>1?'Guarda il video · '+value.playlist.length+' parti':value.series?value.series.title+(value.series.parts.length>1?' · '+value.series.parts.length+' parti':''):'Guarda il video';button.setAttribute('aria-label',button.title+': '+options.title);note.textContent='';button.innerHTML=button.classList.contains('figure-video-inline')?'<img class="figure-video-person" src="/icons/figure-video-thinking.png" alt="" draggable="false"><img class="figure-video-meaning" src="/icons/figure-video-meaning.svg" alt="" draggable="false">':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5.5v13l10-6.5Z" fill="currentColor"/></svg>';}catch{if(disposed)return;value=null;button.dataset.available='false';note.textContent=options.quiet?'':'Video non verificato.';button.hidden=options.quiet===true;button.textContent='↻';button.title='Riprova verifica video';button.setAttribute('aria-label','Riprova verifica video');}finally{clearTimeout(timer);button.disabled=false;}}
  if(options.indexed){
    button.hidden=false;
    button.dataset.available='true';
    button.onclick=async()=>{
      if(button.disabled || document.hidden)return;
      button.disabled=true; note.textContent='Apertura…';
      const timer=setTimeout(()=>controller.abort(),20000);
      try{
        value=await lookup(options.figure,options,controller.signal);
        if(disposed||document.hidden)return;
        if(!value.available&&!value.playlist?.length)throw Error('unavailable');
        note.textContent='';
        open(options,value,button);
      }catch{ if(!disposed)note.textContent='Video non disponibile. Riprova.'; }
      finally{clearTimeout(timer);button.disabled=false;if(controller.signal.aborted&&!disposed)controller=new AbortController();}
    };
  }else void load();
  return()=>{disposed=true;controller.abort();if(active?.trigger===button)close();button.remove();note.remove();};
 }
 root.MagicBookPopup?.registerHistoryLayer(()=>{if(returning){returning=false;return true;}if(active){close(true);return true;}return false;});
 for(const event of ['pagehide','magicbook:logout','magicbook:quiz-question-change'])root.addEventListener(event,()=>{cache.clear();close(event==='pagehide');});
 root.document?.addEventListener?.('visibilitychange',()=>{if(document.hidden && active?.media)close();});
 root.addEventListener('storage',event=>{
   if(event.key?.startsWith('magicbook-video-progress-v1:episodes.'))return;
   cache.clear();close();
 });
 root.MagicFigureVideo=Object.freeze({attach,observeFigure,close,invalidate:()=>cache.clear(),ownsHistory:()=>Boolean(active||returning)});
})(window);
