import { mount as mountPlayer, formatFilmTime } from './study-media.mjs?v=3';

const glyphs={
 search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',
 back:'<path d="M20 17v-2a5 5 0 0 0-5-5H3m5-5-5 5 5 5"/>',
 all:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
 sign:'<path d="M10.3 4.7 2.6 18q-1 2.1 1.8 2.1h15.2q2.8 0 1.8-2.1L13.7 4.7q-1.7-2.9-3.4 0zM12 9v4m0 3v.1"/>',
 photo:'<rect x="2.5" y="3.5" width="19" height="17" rx="3"/><circle cx="8.7" cy="9" r="2"/><path d="m3 17 4-3 3 2 6-6 5 5"/>',
 book:'<path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14"/>',
 play:'<path d="M6 4Q6 2 8 3L21 11Q22.5 12 21 13L8 21Q6 22 6 20Z"/>',
 down:'<path d="m5 9 7 7 7-7"/>',
 resume:'<path d="M4.6 7.5A9 9 0 1 1 3 14M3 3v6h6M12 7v5l3 2"/>',
 reels:'<rect x="1" y="4" width="14" height="17" rx="3" fill="#efb1a3" transform="rotate(-15 9 11)"/><rect x="5" y="3" width="14" height="18" rx="3" fill="#e15b60"/><g transform="rotate(10 14 12)"><rect x="7" y="3" width="15" height="18" rx="3.6" fill="#bd1135"/><path fill="white" d="M12 8.6q0-.8.8-.4l5 3.4q.8.4 0 .8l-5 3.4q-.8.4-.8-.4z"/></g>'
 };
 const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24">'+glyphs[k]+'</svg>';
 const btn=(id,label,i)=>'<button aria-label="'+label+'" id="'+id+'" class="icon">'+icon(i)+'</button>';
 const layout = '<header class="top"><div class="top-inner">'+btn('mr-back','Indietro','back')+'<h1>'+icon('reels')+'<div>Magic <span>Reels</span></div></h1>'+btn('mr-find','Cerca video','search')+'<div class="search" hidden>'+icon('search')+'<input placeholder="Cerca video · ভিডিও খুঁজুন" aria-label="Cerca video"><button id="mr-clean" aria-label="Chiudi ricerca">'+icon('close')+'</button></div></div></header>'+
 '<div class="mr-status" role="status"></div><div class="shell" hidden><aside><h2>Capitoli</h2><nav class="chlist"></nav></aside><main><button class="hero" hidden><div><small>'+icon('resume')+'Riprendi</small><strong></strong><span lang="bn"></span></div><span class="play">'+icon('play')+'</span><span class="resume"><time></time><b></b><time></time></span></button><div class="row"><button id="mr-chapter" aria-haspopup="dialog"></button><span class="count" aria-live="polite"></span></div><nav class="tabs"></nav><div class="grid"></div><p class="empty" hidden>Nessun video trovato</p><button hidden class="more">Mostra altri</button></main></div><dialog aria-label="Capitoli"><header><h2>Scegli il capitolo</h2>'+btn('mr-close','Chiudi','close')+'</header><nav class="chlist"></nav></dialog>';

const labels = {all:'Tutti',sign:'Cartelli',photo:'Argomenti',book:'Teoria'};
const allChapters = {id:'',title:'Tutti i capitoli',bn:'সব অধ্যায়'};
const cover = id => /^([1-9]|1\d|2[0-5])$/.test(id) ? '/assets/video-class/study-chapters/chapter-'+id.padStart(2,'0')+'.webp' : '';
const loader = '<span class="magic-loading-indicator magic-loading-indicator--panel"><span class="magic-loading-indicator__media"><img class="magic-loading-indicator__image" src="/icons/compact-v1/loading_headlight.webp" alt="Caricamento video"></span></span>';
let active, cache;
function node(tag, className, text) {
  const part = document.createElement(tag);
  if (className) part.className = className;
  if (text) part.textContent = text;
  return part;
}
function layer(host,trigger,close,bodyClass) {
  document.body.append(host);
  return window.MagicBookPopup.mount(host,{
    returnFocus:trigger, bodyClass, onDismiss:close,
    focusable:()=>host.querySelectorAll('button,input')
  });
}
function push(name) {
  history.pushState({...history.state,magicReels:name},'',location.href);
}
window.MagicBookPopup.registerHistoryLayer(()=>{
  if (!active) return false;
  active.back();
  return true;
});
export function reset() {
  cache = null;
  active?.dispose();
}
async function storageKey(owner) {
  const data = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(owner));
  return 'mr-position-'+Array.from(new Uint8Array(data,0,16),n=>n.toString(16).padStart(2,'0')).join('');
}

export function open(button,owner,principal) {
  if (active || !owner || principal() !== owner || document.hidden) return;
  const host = node('div');
  host.id = 'magicReels';
  host.setAttribute('role','dialog');
  host.setAttribute('aria-modal','true');
  host.setAttribute('aria-label','Magic Reels');
  host.innerHTML = layout;
  const $ = sel=>host.querySelector(sel);
  const all = sel=>host.querySelectorAll(sel);
  const sheet = $('dialog'), status = $('.mr-status'), grid = $('.grid'), hero = $('.hero');
  const lifecycle = new AbortController();
  const {signal} = lifecycle;
  let chapter = '', mode = 'all', query = '', items = [], sections = [], matches = [];
  let storage, resume, playing, loading, shown, observer, photos, navigating, leftFilm;
  const urls = new Map();
  const mobile = matchMedia('(max-width:820px)');
  const current = ()=>!signal.aborted && principal() === owner;
  const unmount = layer(host,button,dismiss,'mr-open');
  active = {back,dispose};
  push('list');

  function dispose() {
    if (signal.aborted) return;
    playing?.close();
    lifecycle.abort();
    observer?.disconnect();
    photos?.abort();
    urls.forEach(url=>URL.revokeObjectURL(url));
    if (sheet.open) sheet.close();
    unmount();
    active = null;
  }
  function back() {
    navigating = false;
    if (leftFilm) { leftFilm = false; return; }
    if (playing) playing.close();
    else dispose();
  }
  function dismiss() {
    if (sheet.open) { sheet.close(); return; }
    if (navigating) return;
    if (history.state?.magicReels !== (playing ? 'film' : 'list')) { back(); return; }
    navigating = true;
    history.back();
  }
  window.addEventListener('pagehide',reset,{signal});
  document.addEventListener('visibilitychange',()=>{
    if (!current()) { reset(); return; }
    if (document.hidden) {
      loading?.abort();
      photos?.abort();
      if (playing) {
        playing.close();
        leftFilm = true;
        if (!navigating) { navigating = true; history.back(); }
      }
    } else if ($('.shell').hidden) load();
    else observePhotos();
  },{signal});

  async function post(action,attrs,abort,raw=false) {
    abort.throwIfAborted();
    if (!current() || document.hidden) throw Error('session');
    const {phone,deviceId,accessToken} = readStoredSession();
    const res = await fetch('/api/quiz',{
      method:'POST',cache:'no-store',signal:abort,
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+accessToken},
      body:JSON.stringify({action,phone,deviceId,...attrs})
    });
    if (!current() || abort.aborted) throw Error('session');
    if (!res.ok) {
      if (res.status===401 || res.status===403) reset();
      throw Error('unavailable');
    }
    if (raw) return res;
    const data = await res.json();
    if (!current() || abort.aborted) throw Error('session');
    if (data.accessToken && readStoredSession()?.accessToken === accessToken) {
      persistSession(phone,{...readStoredSession(),accessToken:data.accessToken,accessTokenExpiresAt:data.accessTokenExpiresAt});
      if (!current()) { reset(); throw Error('session'); }
    }
    return data;
  }

  function showError(target,message,retry) {
    const action = node('button','retry','Riprova');
    action.onclick = retry;
    target.replaceChildren(node('span','',message),action);
  }
  async function load() {
    if (!current() || (loading && !loading.signal.aborted)) return;
    const request = loading = new AbortController();
    const abort = AbortSignal.any([signal,request.signal,AbortSignal.timeout(26000)]);
    if (status.contains(document.activeElement)) $('#mr-back').focus({preventScroll:true});
    status.innerHTML = loader;
    try {
      let result;
      if (cache?.owner===owner && Date.now()<cache.expires) result = cache.data;
      else {
        const {items,sections,missing} = await post('getMagicReels',{},abort);
        result = {items,sections,missing};
        if (!missing.length) cache = {owner,data:result,expires:Date.now()+60000};
      }
      try {
        storage = await storageKey(owner);
        resume = JSON.parse(localStorage.getItem(storage));
      } catch { resume = null; }
      if (!current() || request.signal.aborted) return;
      items = result.items;
      sections = [allChapters,...result.sections];
      status.replaceChildren();
      if (result.missing.length) showError(status,'Non disponibili ora · '+result.missing.join(', '),load);
      $('.shell').hidden = false;
      navigation();
      render();
    } catch {
      if (current() && !request.signal.aborted) showError(status,'Elenco video non disponibile',load);
    } finally { if (loading===request) loading = null; }
  }

  function navigation() {
    if (!sections.some(c=>c.id===chapter)) chapter = '';
    all('.chlist').forEach(nav=>{
      nav.replaceChildren();
      for (const section of sections) {
        const key = section.id;
        const el = node('button','ch');
        el.dataset.ch = key;
        el.innerHTML = cover(key) ? '<img loading="lazy" alt="" src="'+cover(key)+'">' : '<span class="allCh">'+icon('all')+'</span>';
        const copy = node('span','copy');
        const bn = node('span','',section.bn);
        bn.lang = 'bn';
        copy.append(node('strong','',section.title),bn);
        el.append(copy,node('span','amt',String(items.filter(item=>!key || item.chapters.includes(key)).length)));
        el.onclick = ()=>{
          chapter = key;
          mode = 'all';
          if (sheet.open) sheet.close();
          clearSearch();
        };
        nav.append(el);
      }
    });
  }
  function updateHero() {
    const record = items.find(item=>item.key===resume?.key);
    hero.hidden = !record || !!chapter || !!query || mode!=='all' || !(resume.at>0 && resume.duration>resume.at);
    if (hero.hidden) return;
    hero.querySelector('strong').textContent = record.title;
    hero.querySelector('[lang=bn]').textContent = record.bn || '';
    const times = hero.querySelectorAll('time');
    times[0].textContent = formatFilmTime(resume.at);
    times[1].textContent = formatFilmTime(resume.duration);
    hero.style.setProperty('--position',(100*resume.at/resume.duration)+'%');
    const image = urls.get(record.key) || cover(record.chapters[0]);
    if (image) hero.style.setProperty('--photo','url("'+image+'")');
    else hero.style.removeProperty('--photo');
    hero.onclick = ()=>play(record,hero);
  }
  function render() {
    const section = sections.find(c=>c.id===chapter) || allChapters;
    matches = items.filter(r=>(!chapter || r.chapters.includes(chapter)) &&
      (mode==='all'||mode===r.type) && (!query||[r.title,r.bn,...r.chapters.map(id=>{
        const c = sections.find(c=>c.id===id);
        return c?.title+' '+c?.bn;
      })].join(' ').toLowerCase().includes(query)));
    all('.ch').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.ch===chapter)));
    all('.tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.type===mode)));
    updateHero();
    $('#mr-chapter').textContent = section.title;
    $('#mr-chapter').insertAdjacentHTML('beforeend',icon('down'));
    $('.count').textContent = matches.length+' video';
    $('.empty').hidden = matches.length!==0;
    $('.empty').textContent = items.length?'Nessun video trovato':'Ancora nessun video disponibile';
    grid.replaceChildren();
    shown = 0;
    more();
    host.scrollTop = 0;
  }
  function more() {
    for (const item of matches.slice(shown,shown+24)) {
      const wrapper = node('div','mr-item');
      const tile = node('button','tile');
      wrapper.append(tile);
      tile.dataset.kind = item.type;
      const sign = /^\/img_sign\/\d+\.png$/.test(item.figure);
      const frame = node('div','frame '+(sign?'sign':item.type));
      const image = node('img');
      image.alt = '';
      image.loading = 'lazy';
      const fallback = ()=>{
        image.remove();
        const message = node('span','no-image','Immagine non disponibile');
        const retry = node('button','retry','Riprova immagine');
        retry.setAttribute('aria-label','Riprova immagine · '+item.title);
        retry.onclick = ()=>{
          tile.focus({preventScroll:true});
          retry.remove();
          message.remove();
          frame.prepend(image);
          if (item.photo && !sign) {
            if (urls.has(item.key)) URL.revokeObjectURL(urls.get(item.key));
            urls.delete(item.key);
            fetchPhoto(image,item,photos.signal);
          } else image.src = image.src;
        };
        wrapper.append(retry);
        frame.prepend(message);
      };
      image.onerror = fallback;
      frame.append(image);
      if (sign) image.src = '/api/asset?'+new URLSearchParams({kind:'figure',figure:item.figure,presentation:'numberless-v2'});
      else if (item.photo) {
        if (urls.has(item.key)) image.src = urls.get(item.key);
        else image.dataset.photo = shown;
      } else if (cover(item.chapters[0])) image.src = cover(item.chapters[0]);
      else { image.remove(); frame.insertAdjacentHTML('afterbegin',icon('book')); }
      const duration = node('span','duration');
      duration.innerHTML = icon('play');
      if (item.duration) duration.append(formatFilmTime(item.duration));
      else duration.setAttribute('aria-label','Riproduci');
      frame.append(duration);
      const bn = node('span','',item.bn);
      bn.lang = 'bn';
      tile.append(frame,node('h3','',item.title),bn);
      tile.onclick = ()=>play(item,tile);
      grid.append(wrapper);
      shown++;
    }
    $('.more').hidden = shown>=matches.length;
    observePhotos();
  }
  function observePhotos() {
    observer?.disconnect();
    photos?.abort();
    photos = new AbortController();
    const abort = photos.signal;
    if (document.hidden) return;
    observer = new IntersectionObserver(entries=>{
      for (const {target,isIntersecting} of entries) if (isIntersecting && target.isConnected && !abort.aborted) {
        observer.unobserve(target);
        fetchPhoto(target,matches[target.dataset.photo],abort);
      }
    },{root:host});
    grid.querySelectorAll('[data-photo]').forEach(pic=>observer.observe(pic));
  }
  async function fetchPhoto(pic,item,abort) {
    try {
      const res = await post('getStudyTopicPhoto',{entryId:item.topic,chapters:item.chapters[0],questionId:item.photo},
        AbortSignal.any([abort,AbortSignal.timeout(12000)]),true);
      const data = await res.blob();
      if (!current() || abort.aborted) return;
      if (!urls.has(item.key)) urls.set(item.key,URL.createObjectURL(data));
      pic.src = urls.get(item.key);
      delete pic.dataset.photo;
    } catch {
      if (!abort.aborted && pic.isConnected) pic.onerror();
    }
  }
  function clearSearch() {
    $('.search').hidden = true;
    $('#mr-find').hidden = $('#mr-back').hidden = $('h1').hidden = false;
    query = $('input').value = '';
    render();
  }
  $('.tabs').innerHTML = Object.keys(labels).map(k=>'<button data-type="'+k+'">'+icon(k)+labels[k]+'</button>').join('');
  all('.tabs button').forEach(b=>b.onclick=()=>{ mode = b.dataset.type; render(); });
  $('.more').onclick = more;
  function sizeChapterAction() {
    $('#mr-chapter').disabled = !mobile.matches;
    if (!mobile.matches && sheet.open) sheet.close();
  }
  sizeChapterAction();
  mobile.addEventListener('change',sizeChapterAction,{signal});
  $('#mr-chapter').onclick = ()=>sheet.showModal();
  $('#mr-close').onclick = ()=>sheet.close();
  $('#mr-back').onclick = dismiss;
  $('#mr-find').onclick = ()=>{
    $('.search').hidden = false;
    $('#mr-find').hidden = $('#mr-back').hidden = $('h1').hidden = true;
    $('input').focus();
  };
  $('input').oninput = e=>{ query = e.target.value.toLowerCase().trim(); chapter = ''; mode = 'all'; render(); };
  $('#mr-clean').onclick = clearSearch;
  load();

  function play(item,trigger) {
    if (!current() || playing || navigating || document.hidden) return;
    const overlay = node('div','fvp-overlay');
    overlay.id = 'mrPlayer';
    overlay.innerHTML = '<div class="fvp-card" role="dialog" aria-modal="true" aria-labelledby="mr-title">'+
      '<header><h2 id="mr-title"></h2><button class="fvp-action" aria-label="Chiudi">'+icon('close')+'</button></header>'+
      '<div class="mr-status" role="status"></div></div>';
    const card = overlay.firstChild;
    const note = card.querySelector('[role=status]');
    card.querySelector('h2').textContent = item.title;
    card.querySelector('button').onclick = dismiss;
    overlay.oncontextmenu = e=>e.preventDefault();
    push('film');
    const remove = layer(overlay,trigger,dismiss,'mr-watching');
    let cleanup;
    playing = {close(){
      cleanup?.();
      remove();
      playing = null;
      updateHero();
      if (hero.hidden && trigger===hero) $('#mr-back').focus({preventScroll:true});
    }};

    async function start() {
      cleanup?.();
      card.querySelector('.fvp-action').focus({preventScroll:true});
      note.innerHTML = loader;
      const controller = new AbortController();
      const abort = controller.signal;
      const panel = node('div','mb-film-slot');
      const video = node('video');
      video.playsInline = true;
      video.setAttribute('controlslist','nodownload noremoteplayback');
      video.disablePictureInPicture = video.disableRemotePlayback = true;
      video.preload = 'metadata';
      panel.append(video);
      card.append(panel);
      let objectURL, savedAt = 0, loaded = false;
      function save(force) {
        if (!loaded || !current() || !Number.isFinite(video.duration) || !video.duration) return;
        if (!force && Date.now()-savedAt < 2000) return;
        savedAt = Date.now();
        if (video.ended || video.currentTime>=video.duration) {
          if (resume?.key!==item.key) return;
          resume = null;
        } else {
          if (!video.currentTime) return;
          resume = {key:item.key,at:video.currentTime,duration:video.duration};
        }
        try {
          if (storage && resume) localStorage.setItem(storage,JSON.stringify(resume));
          else if (storage) localStorage.removeItem(storage);
        } catch { /* Playback is independent of persistent storage. */ }
      }
      const timeout = setTimeout(fail,60000);
      cleanup = ()=>{
        if (abort.aborted) return;
        clearTimeout(timeout);
        save(true);
        controller.abort();
        video.pause();
        video.removeAttribute('src');
        video.load();
        if (objectURL) URL.revokeObjectURL(objectURL);
        panel.remove();
      };
      function fail() {
        if (!current() || abort.aborted) return;
        cleanup();
        showError(note,'Video non disponibile',start);
      }
      video.addEventListener('loadedmetadata',()=>{
        if (resume?.key===item.key && resume.at>0 && resume.at<video.duration) video.currentTime = resume.at;
        loaded = true;
        clearTimeout(timeout);
        note.replaceChildren();
      },{signal:abort});
      video.addEventListener('timeupdate',()=>save(false),{signal:abort});
      for (const event of ['pause','ended']) video.addEventListener(event,()=>save(true),{signal:abort});
      video.addEventListener('error',fail,{signal:abort});
      function attach(media) {
        if (!current() || document.hidden || abort.aborted) return;
        if (typeof media==='string') video.src = media;
        else video.src = objectURL = URL.createObjectURL(media);
        video.play().catch(error=>{
          if (error.name==='NotAllowedError') {
            clearTimeout(timeout);
            note.replaceChildren();
          } else if (error.name!=='AbortError') fail();
        });
      }
      try {
        const sign = item.type==='sign';
        const params = sign ? {figure:item.id.replace(/^fv_/,'fig')} : {questionId:item.id};
        const [result] = await Promise.all([
          post(sign?'getFigureVideo':item.type==='book'?'getReelTheoryVideo':'getQuizVideo',params,abort),mountPlayer(video,abort)
        ]);
        if (!result.available) throw Error('unavailable');
        if (result.cutId) {
          const {playClip} = await import('./video-cut-playback.mjs?v=1');
          const response = await post(sign?'playFigureCut':'playStudyTopicCut',
            {...params,video:{cutId:result.cutId}},abort,true);
          await playClip(response,result.duration,abort,attach);
        } else if (result.protection) {
          await import('./classroom-video-file.js?v=3');
          const blob = await window.ClassroomVideoFile.load(result,index=>post('getReelTheoryPart',
            {...params,video:{index,revision:result.revision}},abort),abort);
          attach(blob);
        } else if (result.url) attach(result.url);
        else fail();
      } catch { fail(); }
    }
    start();
  }
}
