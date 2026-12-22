// One owner for network, player and local speech. A late callback must never
// start a different row or cancel another player's voice.
function createLessonPronunciation(service, denied) {
  const cache = new Map();
  const focus = window.MagicAudioFocus;
  let active;
  function release(job, resume=false) {
    if (active !== job) return;
    active = null;
    clearTimeout(job.timer);
    job.controller.abort();
    job.audio?.pause();
    if (job.url) URL.revokeObjectURL(job.url);
    if (job.utterance) window.speechSynthesis?.cancel();
    job.update('idle');
    if (job.token && focus.isCurrent(job.token)) void focus.completeTransient(job.token,{resume});
  }
  function stop(clear=false) {
    if (active) release(active);
    if (clear) cache.clear();
  }
  function deadline(job, delay, work) {
    clearTimeout(job.timer);
    job.timer = setTimeout(()=>{ if (active === job) work(); },delay);
  }
  function fail(job, ready=false) {
    if (job !== active) return;
    release(job,true);
    job.update(ready ? 'ready' : 'error');
  }
  function playing(job) {
    if (job !== active) return;
    job.update('playing');
    deadline(job,30000,()=>release(job,true));
  }
  function fallback(job) {
    if (job !== active || job.local) return;
    job.local = true;
    job.controller.abort();
    job.audio?.pause();
    if (job.url) { URL.revokeObjectURL(job.url); job.url = null; }
    cache.delete(job.text);
    const synth = window.speechSynthesis;
    if (!synth?.getVoices || !window.SpeechSynthesisUtterance) return fail(job);
    job.controller = new AbortController();
    const speak = () => {
      if (active !== job || job.utterance) return;
      try {
        const voices = synth.getVoices().filter(v=>/^it(?:[-_]|$)/i.test(v.lang));
        const score = v => (/^it[-_]IT$/i.test(v.lang) ? 2 : 0) + Number(!!v.localService);
        const voice = voices.sort((a,b)=>score(b)-score(a))[0];
        if (!voice) return; // Several engines populate the list asynchronously.
        const u = job.utterance = new window.SpeechSynthesisUtterance(job.text);
        u.voice = voice; u.lang = voice.lang.replace('_','-'); u.rate = .93;
        u.onstart = ()=>playing(job);
        u.onend = ()=>{ job.utterance=null; release(job,true); };
        u.onerror = ()=>{ job.utterance=null; fail(job); };
        deadline(job,4000,()=>fail(job));
        if (synth.paused) synth.resume();
        synth.speak(u);
      } catch { fail(job); }
    };
    synth.addEventListener?.('voiceschanged',speak,{signal:job.controller.signal});
    deadline(job,1400,()=>fail(job));
    speak();
  }
  function play(job, clip) {
    if (job !== active || job.local) return;
    const rejected = err => {
      if (job !== active || job.local) return;
      if (err?.name === 'NotAllowedError') fail(job,true);
      else fallback(job);
    };
    try {
      job.url = service.audioUrl(clip.audio,clip.mimeType);
      const audio = job.audio = new Audio(job.url);
      const options = {signal:job.controller.signal};
      audio.addEventListener('playing',()=>playing(job),options);
      audio.addEventListener('ended',()=>release(job,true),options);
      audio.addEventListener('error',rejected,options);
      deadline(job,4000,()=>fallback(job));
      audio.play()?.catch(rejected);
    } catch (error) { rejected(error); }
  }
  async function listen(item, update) {
    if (document.hidden) return;
    const text = item.spokenIt || item.it;
    if (active?.listener === update) {
      if (active.started) stop();
      return;
    }
    const job = {text, listener:update, controller:new AbortController(), update:state=>{
      job.started = state === 'playing';
      update(state);
    }};
    if (focus) job.token = focus.beginTransient({key:'study-word-it',stop:()=>release(job)});
    else stop();
    active = job;
    job.update('loading');
    const saved = cache.get(text);
    if (saved?.until > Date.now()) return play(job,saved);
    if (!service || !item.speechToken) return fallback(job);
    deadline(job,6500,()=>fallback(job));
    try {
      const result = await service.request(item.speechToken,job.controller.signal);
      if (active !== job || job.local) return;
      if (result.status === 401 || result.status === 403) {
        stop(true); denied(result.status); return;
      }
      if (!result.ok) return fallback(job);
      const clip = await result.json();
      if (active !== job || job.local) return;
      if (!clip?.audio || typeof clip.audio !== 'string' || clip.audio.length > 1024*1024) return fallback(job);
      cache.delete(text);
      if (cache.size >= 24) cache.delete(cache.keys().next().value);
      cache.set(text,{audio:clip.audio,mimeType:clip.mimeType,until:Date.now()+600000});
      play(job,clip);
    } catch { fallback(job); }
  }
  return {listen,stop};
}

window.createStudyWordReader = function createStudyWordReader(request, onDenied, voiceService) {
  'use strict';
  const el = id => document.getElementById(id);
  const dialog = el('wordLessons'), viewer = el('wlViewer');
  const results = el('wlResults'), input = el('wlSearch'), modes = el('wlModes');
  const pronunciation = createLessonPronunciation(voiceService,status=>{closeReader();onDenied(status);});
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) pronunciation.stop(); });
  let debounce, controller, backingOut = false;
  let sections = [], section, response, page = 1, extras = false, recall = false, illustrated = false;
  const validChapter = id => /^ch(?:0[1-9]|1\d|2[0-5])$/.test(id);
  function node(tag, value, cls) {
    const n = document.createElement(tag);
    if (value) n.textContent = value;
    if (cls) n.className = cls;
    return n;
  }
  function bangla(value) { const n = node('span', value); n.lang = 'bn'; return n; }
  function button(text, fn, cls) {
    const b = node('button', text, cls); b.type = 'button'; b.addEventListener('click', fn); return b;
  }
  function stop() {
    clearTimeout(debounce); controller?.abort(); controller = null;
    pronunciation.stop();
  }
  function reset() {
    pronunciation.stop(true);
    stop(); if (viewer.open) viewer.close();
    el('wlPhoto').removeAttribute('src'); el('wlCaption').replaceChildren();
    results.replaceChildren(); results.setAttribute('aria-busy','false'); modes.replaceChildren(); input.value = '';
    el('wlPages').hidden = true; el('wlStatus').textContent = '';
    sections = []; section = response = null; page = 1; extras = recall = illustrated = false;
    el('wlTitle').textContent = 'Impara parole'; el('wlSubtitle').textContent = '';
  }
  function mode(label, translation, on, activate) {
    const b = button('', activate);
    const copy = node('span', label);
    copy.append(bangla(translation));
    b.append(copy);
    b.setAttribute('aria-pressed', String(on)); return b;
  }
  function controls() {
    el('wlTitle').textContent = section?.it || 'Impara parole';
    el('wlSubtitle').textContent = section?.bn || 'শব্দার্থ';
    el('wlBack').hidden = !section;
    const placeholder = section ? 'Cerca una parola · শব্দ খুঁজুন' : 'Cerca un titolo · অধ্যায় খুঁজুন';
    input.placeholder = placeholder; input.setAttribute('aria-label', placeholder);
    const focusIndex = [...modes.children].indexOf(document.activeElement);
    modes.replaceChildren();
    if (!section) {
      const tab = value => { extras = value; input.value = ''; controls(); catalog(); };
      modes.append(mode('Capitoli', 'অধ্যায়', !extras, () => tab(false)), mode('Trucchi e Raccolte', 'কৌশল ও সংকলন', extras, () => tab(true)));
    } else {
      const hide = mode('Ripasso', 'অর্থ ঢাকুন', recall, () => { recall = !recall; controls(); if (response) rows(); });
      hide.prepend(window.MagicStudyTopic.toolButton('', 'highlight', '').firstElementChild);
      modes.append(hide);
      if (section.illustrated < section.count) {
        const photos = mode('Solo con foto', 'শুধু ছবিসহ', illustrated, () => { illustrated = !illustrated; page = 1; controls(); load(); });
        photos.prepend(window.MagicStudyTopic.toolButton('', 'photos', '').firstElementChild);
        modes.append(photos);
      }
    }
    modes.children[focusIndex]?.focus({preventScroll:true});
  }
  function enter(next) {
    stop(); section = next; response = null; page = 1; recall = illustrated = false;
    input.value = ''; dialog.scrollTop = 0; controls();
    if (next || !sections.length) load(); else catalog();
    el('wlTitle').focus({preventScroll:true});
  }
  function catalog() {
    const query = input.value.toLocaleLowerCase().trim().replace(/[০-৯]/g, digit => digit.charCodeAt(0)-0x9e6);
    results.className = 'wl-grid'; results.replaceChildren(); el('wlPages').hidden = true;
    const list = sections.filter(s => s.id.startsWith('ch') !== extras && (s.it+' '+s.bn+' '+s.id.slice(2)).toLocaleLowerCase().includes(query));
    for (const s of list) {
      const b = button('', () => enter(s), 'wl-chapter'), copy = node('span');
      if (validChapter(s.id)) {
        const folio = node('span','Capitolo '+s.id.slice(2),'wl-num');
        folio.append(bangla('অধ্যায় '+Number(s.id.slice(2)).toLocaleString('bn-BD')));
        copy.append(folio);
      }
      copy.append(node('strong', s.it), bangla(s.bn));
      b.append(copy);
      if (s.cover) {
        const cover = node('img', '', 'wl-cover'); cover.alt = ''; cover.width = 70; cover.height = 54;
        cover.src = 'data:image/webp;base64,'+s.cover; b.append(cover);
      }
      results.append(b);
    }
    el('wlStatus').textContent = list.length ? list.length + (extras ? ' raccolte' : ' capitoli') : 'Nessun titolo trovato.';
  }
  function photo(sources, item) {
    const im = node('img'); let index = 0;
    const btn = button('', () => {
      el('wlPhoto').src = im.currentSrc || im.src;
      el('wlPhoto').alt = item.it;
      el('wlCaption').textContent = item.it;
      if (item.bn && !btn.closest('.wl-row')?.querySelector('.wl-meaning[hidden]')) el('wlCaption').append(' · ',bangla(item.bn));
      viewer.classList.remove('wl-zoom'); el('wlZoom').setAttribute('aria-pressed','false');
      viewer.showModal();
    }, 'wl-thumb');
    btn.setAttribute('aria-label','Ingrandisci '+item.it);
    im.onerror = () => { if (++index < sources.length) im.src = sources[index]; else btn.remove(); };
    im.src = sources[0]; im.alt = ''; btn.append(im);
    return btn;
  }
  function sound(item,copy) {
    const note = node('span','','wl-voice-note');
    note.setAttribute('role','status');
    copy.append(note);
    const b = button('',()=>pronunciation.listen(item,update),'wl-sound');
    function update(state) {
      note.replaceChildren();
      b.classList.toggle('is-playing',state==='playing');
      b.setAttribute('aria-busy',String(state==='loading'));
      b.setAttribute('aria-label',(state==='playing' ? 'Ferma ' : 'Ascolta ')+item.it+' in italiano');
      if (state==='ready') note.append('Audio pronto. Tocca di nuovo.',bangla('আবার চাপুন।'));
      if (state==='error') note.append('Audio non disponibile. Tocca per riprovare.',bangla('আবার চেষ্টা করুন।'));
    }
    update('idle');
    const icon = node('img'); icon.src = '/icons/word-lessons-italian-audio.svg'; icon.alt = ''; b.append(icon); return b;
  }
  function rows() {
    pronunciation.stop();
    const data = response; results.replaceChildren(); results.className = 'wl-rows';
    const start = (data.page - 1) * 12 + 1;
    const range = data.total > data.items.length ? start + '–' + (start + data.items.length - 1) + ' di ' : '';
    el('wlStatus').textContent = data.total ? (section.id==='indizi' ? 'Conteggi sulla banca quiz per parola intera. Legga sempre la frase completa.' :
      section.id==='schede' ? 'Note originali del 2024. Tocchi una scheda per leggerla.' : range + data.total+(data.total===1 ? ' voce' : ' voci')) : 'Nessuna parola trovata. Provi con una forma più breve.';
    if (data.photoListUnavailable) el('wlStatus').textContent += ' Foto del dizionario temporaneamente non disponibili.';
    for (const item of data.items) {
      const card = node('article', '', 'wl-row'), meaning = node('div', '', 'wl-meaning');
      const copy = node('div', '', 'wl-copy');
      copy.append(node('h3', section.id==='schede' ? item.page+' · '+item.it : item.it));
      if (item.gloss) meaning.append(node('p', item.gloss));
      if (item.bn) meaning.append(bangla(item.bn));
      else for (const key of item.glyphs || []) {
        const im = node('img', '', 'wl-original'); im.alt = 'Significato in bangla di '+item.it+', pagina '+item.page;
        im.src = 'data:image/webp;base64,'+data.media[key]; meaning.append(im);
      }
      if (item.examples) {
        const details = node('details', '', 'wl-details');
        details.append(node('summary','Vero '+item.yes+' · Falso '+item.no));
        const list = node('ul'); for (const e of item.examples) list.append(node('li',(e.answer?'Vero · ':'Falso · ')+e.it));
        details.append(list); meaning.append(details);
      }
      const wrap = node('div', '', 'wl-meaning');
      const reveal = window.MagicStudyTopic.toolButton('', 'highlight', 'wl-eye');
      function visibility(hidden) {
        meaning.hidden = hidden;
        reveal.setAttribute('aria-expanded', String(!hidden));
        reveal.title = hidden ? 'Mostra il significato' : 'Nascondi il significato';
        reveal.setAttribute('aria-label', reveal.title + ' · ' + item.it);
      }
      reveal.onclick = () => visibility(!meaning.hidden);
      visibility(recall);
      wrap.append(meaning); copy.append(wrap); card.append(copy);
      const side = node('div', '', 'wl-side');
      const originals = (item.photos || []).map(key=>'data:image/webp;base64,'+data.media[key]);
      if (item.upload) {
        const proxy = item.upload.proxyUrl?.startsWith('/api/dictionary-images?')
          ? 'https://www.tmmbooks.eu' + item.upload.proxyUrl : '';
        side.append(photo([item.upload.url, proxy, ...originals].filter(Boolean), item));
      }
      else for (const source of originals) side.append(photo([source],item));
      if (side.childElementCount) card.prepend(side);
      const actions = node('div', '', 'wl-actions');
      actions.append(sound(item,copy));
      actions.append(reveal);
      card.append(actions); results.append(card);
    }
    page = data.page; el('wlPages').hidden = data.pages < 2;
    el('wlPage').textContent = page+' / '+data.pages; el('wlPrev').disabled = page<=1; el('wlNext').disabled = page>=data.pages;
  }
  async function load() {
    stop(); response = null; results.replaceChildren(); el('wlPages').hidden = true;
    const active = new AbortController(); controller = active; results.setAttribute('aria-busy','true'); el('wlStatus').textContent = 'Caricamento…';
    const deadline = setTimeout(() => active.abort(), 22000);
    try {
      const res = await request({section:section?.id, page, query:input.value, illustrated}, active.signal);
      if (controller !== active || !dialog.open) return;
      if (res.status === 401 || res.status === 403) { closeReader(); onDenied(res.status); return; }
      if (!res.ok) throw Error();
      const data = await res.json();
      if (controller !== active || !dialog.open) return;
      if (section) {
        if (section.id !== data.section?.id || !Array.isArray(data.items)) throw Error('invalid_lesson');
        if (!section.it) { section = data.section; controls(); }
        response = data; rows();
      } else { sections = data.sections; catalog(); }
    } catch (e) {
      if (controller !== active || !dialog.open) return;
      response = null;
      el('wlStatus').textContent = 'Impossibile caricare le parole. Riprova tra poco.';
      results.replaceChildren(button('Riprova',load,'wl-action'));
    } finally {
      clearTimeout(deadline);
      if (controller === active) { controller = null; results.setAttribute('aria-busy','false'); }
    }
  }
  function open(target, push = true) {
    if (target !== 'capitoli' && !validChapter(target)) return;
    if (dialog.open) return;
    reset();
    dialog.showModal();
    if (push) {
      try { history.pushState({...history.state, studyWords:target}, ''); }
      catch { /* The dialog and its close button also work without a history entry. */ }
    }
    enter(validChapter(target) ? {id:target} : null);
  }
  function closeReader() {
    if (!dialog.open) return;
    dialog.close();
    reset();
    if (history.state?.studyWords) { backingOut = true; history.back(); }
  }
  input.addEventListener('input', () => {
    if (!section) { catalog(); return; }
    stop(); page = 1; response = null; results.replaceChildren(); el('wlPages').hidden = true;
    el('wlStatus').textContent = 'Cerco…'; debounce = setTimeout(load,220);
  });
  for (const [id,delta] of [['wlPrev',-1],['wlNext',1]]) el(id).onclick = () => { page += delta; dialog.scrollTop = 0; load(); el('wlTitle').focus({preventScroll:true}); };
  el('wlBack').onclick = () => enter(null); el('wlClose').onclick = closeReader;
  el('wlPhotoClose').onclick = () => viewer.close();
  el('wlZoom').onclick = () => {
    el('wlZoom').setAttribute('aria-pressed',String(viewer.classList.toggle('wl-zoom')));
  };
  viewer.addEventListener('click', e => { if (e.target===viewer) viewer.close(); });
  viewer.addEventListener('close', () => { el('wlPhoto').removeAttribute('src'); el('wlCaption').textContent=''; });
  dialog.addEventListener('cancel', event => { event.preventDefault(); closeReader(); });
  window.addEventListener('pagehide', () => { if (dialog.open) dialog.close(); reset(); });
  return {open, close:closeReader, get visible() { return dialog.open; }, closeOnBack() {
    if (backingOut) { backingOut = false; return true; }
    if (!dialog.open) return false;
    dialog.close();
    reset();
    return true;
  }};
};
