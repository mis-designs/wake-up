window.createStudyWordReader = function createStudyWordReader(request, onDenied, voiceService) {
  'use strict';
  const el = id => document.getElementById(id);
  const dialog = el('wordLessons'), viewer = el('wlViewer');
  const results = el('wlResults'), input = el('wlSearch'), modes = el('wlModes');
  const pronunciation = typeof createLessonPronunciation === 'function'
    ? createLessonPronunciation(voiceService,status=>{closeReader();onDenied(status);})
    : {stop(){},listen(item,update){update('error');}};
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
    closeSheets();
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
    if (!section) el('wlTitle').prepend(readerImage());
    el('wlSubtitle').textContent = section?.bn || 'শব্দার্থ';
    el('wlBack').hidden = !section;
    const placeholder = section ? 'Cerca  ·  শব্দ খুঁজুন' : 'Cerca  ·  অধ্যায় খুঁজুন';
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
      if (!['falso','confronto'].includes(section.id) && section.illustrated < section.count) {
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
      if (s.id === 'falso' || s.id === 'confronto') {
        const badge = node('span', '', 'wl-badge');
        badge.setAttribute('aria-hidden', 'true');
        if (s.id === 'confronto') badge.append(node('b', '', 'wl-true'));
        badge.append(node('b', '', 'wl-false'));
        b.append(badge);
      }
      if (s.cover) {
        const cover = node('img', '', 'wl-cover'); cover.alt = ''; cover.width = 70; cover.height = 54;
        cover.src = 'data:image/webp;base64,'+s.cover; b.append(cover);
      }
      results.append(b);
    }
    el('wlStatus').textContent = list.length ? list.length + (extras ? ' raccolte' : ' capitoli') : 'Nessun titolo trovato.';
  }
  // This artwork also supplies the still image for the printable sheet.
  let sheetSession;
  function closeSheets() {
    sheetSession?.abort();
    sheetSession = null;
  }

  async function browseSheets(item, fallback) {
    closeSheets();
    pronunciation.stop();
    const session = new AbortController();
    sheetSession = session;
    const status = el('wlStatus');
    const before = status.textContent;
    const loaded = response;
    const fetchSheet = async (sheet, cancel = session.signal) => {
      if (session.signal.aborted || cancel.aborted) throw Error('closed');
      const original = loaded?.media?.['guida-'+sheet];
      if (original) return {original};
      const read = new AbortController();
      const abort = () => read.abort();
      cancel.addEventListener('abort',abort,{once:true});
      const deadline = setTimeout(abort,22000);
      try {
        const res = await request({section:'schede',sheet},read.signal);
        if (cancel.aborted || session.signal.aborted || !dialog.open) throw Error('closed');
        if (res.status===401 || res.status===403) {
          closeReader(); onDenied(res.status);
          throw Error('denied');
        }
        if (!res.ok) throw Error('unavailable');
        return await res.json();
      } finally {
        clearTimeout(deadline);
        cancel.removeEventListener('abort',abort);
      }
    };
    status.textContent = 'Apro la scheda…';
    session.signal.addEventListener('abort',()=>{ status.textContent = before; },{once:true});
    try {
      const [{openSheets},data] = await Promise.all([
        import('/illustrated-sheets.mjs?v=1'),fetchSheet('book')
      ]);
      if (session.signal.aborted || !dialog.open) return;
      status.textContent = before;
      openSheets({data,first:item.page,showWordDawn,fetchSheet,close:closeSheets,signal:session.signal});
    } catch {
      if (session.signal.aborted || !dialog.open) return;
      closeSheets();
      status.textContent = 'Aperta la pagina originale. Tocca di nuovo per riprovare.';
      fallback();
    }
  }

  function showWordDawn(paper, owner) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const scenery = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 450 258" preserveAspectRatio="none">
<defs>
 <linearGradient id="tmm17-air" x2="0" y2="1">
  <stop stop-color="#418d88"/><stop offset=".46" stop-color="#f8c884"/><stop offset="1" stop-color="#f8dcae"/>
 </linearGradient>
 <radialGradient id="tmm17-light"><stop stop-color="#fff5aa"/><stop offset=".38" stop-color="#ffd781" stop-opacity=".85"/><stop offset="1" stop-color="#ffce76" stop-opacity="0"/></radialGradient>
 <linearGradient id="tmm17-sun" x2="0" y2="1"><stop stop-color="#fffbd3"/><stop offset=".58" stop-color="#ffd070"/><stop offset="1" stop-color="#fc9350"/></linearGradient>
 <linearGradient id="tmm17-haze"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".12" stop-color="#fff" stop-opacity=".035"/><stop offset=".24" stop-color="#fff" stop-opacity=".25"/><stop offset=".41" stop-color="#fff" stop-opacity=".83"/><stop offset=".61" stop-color="#fff"/></linearGradient>
 <mask id="tmm17-valley"><rect width="450" height="258" fill="url(#tmm17-haze)"/></mask>
 <linearGradient id="tmm17-paper" x2="0" y2="1">
  <stop stop-color="#b6e6d9" stop-opacity="0"/>
  <stop offset=".1" stop-color="#bcebdd" stop-opacity=".022"/>
  <stop offset=".2" stop-color="#c5eee2" stop-opacity=".088"/>
  <stop offset=".3" stop-color="#d2f3e8" stop-opacity=".205"/>
  <stop offset=".4" stop-color="#ddf6ee" stop-opacity=".36"/>
  <stop offset=".5" stop-color="#eaf9f4" stop-opacity=".53"/>
  <stop offset=".6" stop-color="#f3fbf9" stop-opacity=".69"/>
  <stop offset=".7" stop-color="#f9fdfc" stop-opacity=".825"/>
  <stop offset=".8" stop-color="#fdfffe" stop-opacity=".925"/>
  <stop offset=".9" stop-color="#fff" stop-opacity=".983"/>
  <stop offset="1" stop-color="#fff"/>
 </linearGradient>
 <g id="tmm17-tree"><path fill="#0c3835" d="M-2 7V0Q-16-3-10-44Q-7-84 0-98C6-76 21-1 2 0V7Z"/><path fill="#366955" d="M-8-10Q-16-30 0-94L-4-55L-2-58L-6-35L-4-39Z"/></g>
 <g id="tmm17-post"><path fill="#fdf1cf" d="M0 0V-28L9-30V0Z"/><path fill="#1e3e3a" d="M0-24H9V-12H0Z"/><path fill="#ff8758" d="M2-22H7V-15H2Z"/></g>
</defs>
<rect x="-510" width="960" height="258" fill="#103f38"/>
<g mask="url(#tmm17-valley)">
 <rect width="450" height="210" fill="url(#tmm17-air)"/>
 <g class="wl-sun"><circle cx="224" cy="72" r="152" fill="url(#tmm17-light)"/><circle cx="224" cy="72" r="45" fill="url(#tmm17-sun)"/></g>
 <path class="wl-mist" fill="#fff5d5" opacity=".58" d="M65 62Q97 55 113 56Q131 41 155 54L207 59ZM237 43L272 39Q288 28 301 36Q325 33 347 42ZM184 77L225 74H306L258 77Z"/>
 <path fill="#78a591" d="M23 127L99 72L138 91L163 79L191 98L224 83L247 89L309 49L336 62L396 28L450 44V182H23Z"/>
 <path fill="#fce4a6" opacity=".7" d="M247 89L309 49L293 69L291 62ZM336 62L396 28L362 55L367 48Z"/>
 <path fill="#448474" d="M24 134L120 97L181 115L212 101L243 107L287 81L324 93L385 69L450 83V171H24Z"/>
 <path fill="#206356" d="M0 120Q114 100 219 125Q346 103 450 69V210H0Z"/>
 <path fill="#8db872" d="M41 147Q127 111 247 125Q306 132 450 108V210H41Z"/>
 <path fill="#efd291" d="M167 146Q218 109 339 144Q228 120 167 146Z"/>
 <path fill="#589767" d="M238 156Q305 124 450 111V189H239Z"/>
 <path fill="#143f38" d="M0 141Q87 102 201 147Q300 175 450 126V258H0Z"/>
 <g><use href="#tmm17-tree" transform="translate(95 145) scale(.8)"/><use href="#tmm17-tree" transform="translate(127 140) scale(1.13)"/><use href="#tmm17-tree" transform="translate(151 143) scale(.74)"/><use href="#tmm17-tree" transform="translate(273 118) scale(.42)"/><use href="#tmm17-tree" transform="translate(285 117) scale(.54)"/></g>
 <g transform="translate(-40 1)"><path fill="#f8cf88" d="M339 114V96L349 88L359 96V114Z"/><path fill="#bc7051" d="M359 96H385V114H359Z"/><path fill="#874437" d="M333 98L348 85H373L389 97H359L348 89L338 98Z"/><path fill="#173f39" d="M345 114V104Q348 100 351 104V114M365 101H369V107H365ZM375 101H379V107H375Z"/></g>
 <path fill="#fbe6ae" d="M0 258C-2 137 407 146 199 122C438 135 238 146 354 258Z"/>
 <path fill="#22464a" d="M27 258C18 137 420 146 199 122C426 136 217 146 330 258Z"/>
 <path fill="#ffe5a7" d="M105 245L124 211H141L132 245ZM133 201L159 181H171L150 201ZM174 172L204 161H213L188 172ZM226 155L247 150H258L235 155ZM263 145L275 141H282L269 145Z"/>
 <use href="#tmm17-tree" transform="translate(432 147) scale(1.19)"/><use href="#tmm17-tree" transform="translate(402 151) scale(.91)"/><use href="#tmm17-tree" transform="translate(377 153) scale(.58)"/>
 <use href="#tmm17-post" transform="translate(315 177)"/><use href="#tmm17-post" transform="translate(326 151) scale(.55)"/>
</g>
<rect x="-510" y="114" width="960" height="144" fill="url(#tmm17-paper)"/>
</svg>`;
    let sky, flock, frame, nextFlight;
    const modal = owner.tagName === 'DIALOG';
    const visible = () => !document.hidden && !paper.hidden && (!modal || (owner.open && !owner.classList.contains('wl-zoom')));
    const permitted = () => visible() && !reduced.matches &&
      window.MagicQuizPreferences?.enabled('animations') !== false;

    function clear() {
      cancelAnimationFrame(frame);
      clearTimeout(nextFlight);
      flock?.remove();
      sky?.remove();
      flock = sky = null;
    }
    function flight() {
      if (!sky || !permitted()) return;
      const rect = sky.getBoundingClientRect();
      // The paper fade extends beyond the landscape. Keep the flock on the original horizon.
      const landscapeHeight = rect.height * 210 / 258;
      if (rect.height < 20 || rect.bottom < 0 || rect.top >= innerHeight) return;
      // The dialog is in the browser's top layer. Keep the flock outside its scrolling photo.
      const svg = name => document.createElementNS('http://www.w3.org/2000/svg',name);
      flock = svg('svg');
      flock.setAttribute('aria-hidden','true');
      flock.setAttribute('class','wl-swallows');
      flock.style.cssText = 'position:fixed;inset:0;width:100vw;height:100dvh;overflow:hidden;pointer-events:none;z-index:3';
      owner.append(flock);
      const birds = [0,1,2].map(() => {
        const group = svg('g'), wings = svg('path'), body = svg('path');
        group.setAttribute('fill','#0b302f');
        group.setAttribute('stroke','#ffedbd');
        group.setAttribute('stroke-width','.65');
        group.setAttribute('stroke-linejoin','round');
        group.setAttribute('paint-order','stroke');
        body.setAttribute('d','M-16 -2L-6 0Q0-3 5-2Q8-5 11-2L15-1L11 0Q6 4-6 1L-16 5L-11 1Z');
        group.append(wings,body);
        flock.append(group);
        return {group,wings};
      });
      const start = performance.now(), compact = innerWidth < 650;
      // The near wing folds on the upstroke. Stagger the wingbeats and glide between them.
      function fly(now) {
        const elapsed = now-start;
        birds.forEach(({group,wings},i) => {
          const t = Math.min(1,Math.max(0,(elapsed-i*365)/(compact ? 3400 : 4900)));
          const from = rect.left + rect.width * (.48 - i*.085);
          const x = from + (innerWidth+68-from)*(.42*t+.58*t*t);
          const lift = Math.min(compact ? 78 : 92,Math.max(14,rect.top+landscapeHeight*.44-29));
          const y = rect.top+landscapeHeight*(.44+i*.085) - Math.sin(Math.PI*t)*lift -
            t*(compact ? 26 : 12) + Math.sin(t*9+i)*t*17 + i*t*18;
          const scale = (.19+t*(compact ? .89 : 1.33)) * [1,.75,.88][i];
          const beat = elapsed * (.0128+i*.0007) + i*2;
          const flap = Math.sin(beat)*(.72+.28*Math.sin(beat*.41));
          const tip = flap*18-6, joint = Math.sin(beat+.6)*7-5;
          wings.setAttribute('d','M-5 1Q-7 '+joint+' -17 '+tip+'Q-6 '+(joint-8)+' 1 -2Q3 '+(joint-8)+' 11 '+(tip*.86)+'Q4 '+joint+' 5 0Z');
          group.setAttribute('transform','translate('+x+' '+y+') rotate('+(-22+32*t)+') scale('+scale+')');
          group.style.opacity = String(Math.min(1,t*9));
        });
        if (elapsed < (compact ? 4200 : 5700)) frame = requestAnimationFrame(fly);
        else {
          flock.remove();
          flock = null;
          nextFlight = setTimeout(flight,18000);
        }
      }
      frame = requestAnimationFrame(fly);
    }
    function paint() {
      clear();
      if (!permitted() || !Element.prototype.animate) return;
      // Only local, authored vectors. No lesson text or external image URLs are parsed.
      sky = new DOMParser().parseFromString(scenery,'image/svg+xml').documentElement;
      sky.style.cssText = 'position:absolute;top:0;right:0;width:46.875%;height:17.086093%;border-top-right-radius:12px;overflow:hidden;pointer-events:none;mask-image:linear-gradient(to right,transparent 11%,#000 26%)';
      paper.append(sky);
      sky.querySelector('.wl-sun').animate([{transform:'translateY(90px)'},{transform:'translateY(0px)'}],
        {duration:5600,easing:'cubic-bezier(.27,.58,.35,1)',fill:'both'});
      sky.querySelector('.wl-mist').animate([{transform:'translateX(-22px)'},{transform:'translateX(18px)'}],
        {duration:14000,direction:'alternate',iterations:Infinity,easing:'ease-in-out'});
      nextFlight = setTimeout(flight,1650);
    }
    function dispose() {
      clear();
      document.removeEventListener('visibilitychange',paint);
      window.removeEventListener('magic-quiz-preferences',paint);
      window.removeEventListener('resize',paint);
      window.removeEventListener('pagehide',dispose);
      reduced.removeEventListener('change',paint);
      owner.removeEventListener('close',dispose);
      zoom?.removeEventListener('click',paint);
    }
    document.addEventListener('visibilitychange',paint);
    window.addEventListener('magic-quiz-preferences',paint);
    window.addEventListener('resize',paint);
    window.addEventListener('pagehide',dispose);
    reduced.addEventListener('change',paint);
    const zoom = owner.querySelector('#wlZoom');
    zoom?.addEventListener('click',paint);
    if (modal) owner.addEventListener('close',dispose);
    paint();
    return dispose;
  }

  function photo(sources, item) {
    const im = node('img'); let index = 0;
    const openPhoto = () => {
      el('wlPhoto').src = im.currentSrc || im.src;
      el('wlPhoto').alt = item.it;
      el('wlCaption').textContent = item.it;
      if (item.bn && !btn.closest('.wl-row')?.querySelector('.wl-meaning[hidden]')) el('wlCaption').append(' · ',bangla(item.bn));
      viewer.classList.remove('wl-zoom'); el('wlZoom').setAttribute('aria-pressed','false');
      const illustrated = section?.id === 'schede' && item.photos?.[0] === 'guida-17' && !item.upload;
      viewer.classList.toggle('wl-dawn',illustrated);
      viewer.showModal();
      if (illustrated) showWordDawn(el('wlPhoto').parentElement, viewer);
    };
    const sheet = section?.id==='schede' && Number.isInteger(item.page) && !item.upload;
    const btn = button('', sheet ? () => browseSheets(item,openPhoto) : openPhoto, 'wl-thumb');
    btn.setAttribute('aria-label',sheet ? 'Sfoglia dalla scheda '+item.page+' · '+item.it : 'Ingrandisci '+item.it);
    im.onerror = () => { if (++index < sources.length) im.src = sources[index]; else btn.remove(); };
    im.src = sources[0]; im.alt = ''; btn.append(im);
    return btn;
  }
  // Original reading controls. All path data is static and local.
  function readingIcon(name) {
    const shapes = {
      search: ['M16.5 10.1a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15.4 21.3 22M6.2 9a3.7 3.7 0 0 1 3.5-2.6', 'M18 16.8 22 21'],
      clear: ['M6 6 18 18M6 18 18 6'],
      fold: ['m4 8 6.7 6.5a1.9 1.9 0 0 0 2.6 0L20 8'],
      ear: ['M6 9a6.1 6.1 0 0 1 12.2 0c0 3.7-3.1 5.2-3.8 8.3-.5 2.3-1.7 3.7-4 3.7-2 0-3.4-1.4-3.4-3.4M9.3 9.2a2.8 2.8 0 0 1 5.6-.3M9 12c1.8-1 3.4.3 2.9 2.1', 'M3.3 4.6Q1.5 8 3 12.2', 'M20.2 4.4q2.2 4 .3 8.2'],
      sound: ['M3.5 8.5H6l5.2-4.1q1.4-.8 1.4.9v13.4q0 1.7-1.4.9L6 15.5H3.5Q2 15.5 2 14V10q0-1.5 1.5-1.5ZM6 9v6', 'M16.1 8.7q2 3.3 0 6.6', 'M19.7 5.9q4.1 6.1 0 12.2'],
      pause: ['M8 5v14M16 5v14'],
      focus: ['M2 12C7 3.6 17 3.6 22 12 17 20.4 7 20.4 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z'],
      read: ['M3 4h15M3 9h12M3 14h9M3 19h8','M13.5 20.7l.8-3.8 6-6q1-1 2.6 1.6l-6 6.1Z']
    };
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('class','wl-drawing wl-'+name+'-art');
    svg.setAttribute('aria-hidden','true');
    for (const d of shapes[name]) {
      const path = document.createElementNS(ns,'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  }
  function readerImage() {
    const icon = node('img', '', 'wl-reader-art');
    icon.alt = '';
    icon.src = '/icons/impara-parole.png';
    return icon;
  }
  function readingHint(status) {
    const copy = node('span','Leggi sempre la frase completa.');
    copy.append(bangla('শুধু শব্দ দেখে নয়, পুরো প্রশ্ন পড়ে উত্তর দিন।'));
    status.replaceChildren(readingIcon('read'),copy);
  }
  function prepareSearch(input) {
    const box = input.parentElement;
    const clear = button('',()=>{
      input.value = '';
      input.focus();
      input.dispatchEvent(new Event('input',{bubbles:true}));
    },'wl-clear');
    clear.setAttribute('aria-label','Cancella ricerca');
    clear.append(readingIcon('clear'));
    box.prepend(readingIcon('search'));
    box.append(clear);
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
    b.append(readingIcon('sound'),readingIcon('pause'));
    return b;
  }
  function clueCard(item) {
    const pair = item.clues.length === 2;
    const card = node('article', '', 'wl-clue-card');
    const words = node('div', '', pair ? 'wl-terms wl-pair' : 'wl-terms');
    const examples = node('details', '', 'wl-examples');
    const title = node('summary', pair ? 'Confronta le frasi' : 'Leggi la frase');
    if (pair) {
      const icon = node('img', '', 'wl-compare');
      icon.alt = '';
      icon.src = '/icons/confronta.png';
      title.prepend(icon);
    } else {
      title.prepend(readerImage());
    }
    title.append(bangla(pair ? 'বাক্য দুটো দেখুন' : 'বাক্যটি দেখুন'), readingIcon('fold'));
    const phrases = node('div', '', 'wl-phrases');
    examples.append(title, phrases);
    for (const clue of item.clues) {
      const positive = clue.example.answer;
      const label = positive ? 'Vero' : 'Falso';
      const polarity = positive ? 'wl-true' : 'wl-false';
      const term = node('div', '', 'wl-term '+polarity);
      const head = node('div', '', 'wl-term-head');
      const count = positive ? clue.yes : clue.no;
      const score = node('strong', label);
      score.append(node('span',count+' su '+(clue.yes+clue.no)));
      head.append(score);
      const heading = node('h3',clue.word);
      heading.lang = 'it';
      if (clue.word.length > 12 && clue.word.endsWith('mente')) {
        heading.replaceChildren(clue.word.slice(0,-5),node('wbr'),'mente');
      }
      term.append(head,heading);
      const meaning = bangla(clue.meaning);
      term.append(meaning);
      if (recall) {
        const reveal = button('', () => setCovered(!meaning.hidden), 'wl-reveal');
        function setCovered(covered) {
          meaning.hidden = covered;
          reveal.textContent = meaning.hidden ? 'Mostra' : 'Copri';
          reveal.setAttribute('aria-expanded', String(!meaning.hidden));
          reveal.setAttribute('aria-label', reveal.textContent+' il significato di '+clue.word);
        }
        term.append(reveal);
        setCovered(true);
      }
      head.append(sound({...clue, it:clue.word}, term));
      words.append(term);
      const block = node('div', '', 'wl-example '+polarity);
      const phrase = node('p');
      for (const part of clue.example.it.split(/(\p{L}+)/u)) {
        phrase.append(part.toLocaleLowerCase('it') === clue.word ? node('mark', part) : part);
      }
      block.append(node('strong', label), phrase, bangla(clue.example.bn));
      phrases.append(block);
    }
    card.append(words, examples);
    return card;
  }
  function rows() {
    pronunciation.stop();
    const data = response; results.replaceChildren(); results.className = 'wl-rows';
    const start = (data.page - 1) * 12 + 1;
    const range = data.total > data.items.length ? start + '–' + (start + data.items.length - 1) + ' di ' : '';
    el('wlStatus').textContent = data.total ? (section.id==='indizi' ? 'Parole nell’intera raccolta dei quiz. Leggi sempre la frase completa.' :
      section.id==='schede' ? 'Tocca una scheda per sfogliare la raccolta.' : range + data.total+(data.total===1 ? ' voce' : ' voci')) : 'Nessuna parola trovata. Provi con una forma più breve.';
    if (data.total && ['falso','confronto'].includes(section.id)) {
      results.className = 'wl-clues';
      readingHint(el('wlStatus'));
    }
    if (data.photoListUnavailable) el('wlStatus').textContent += ' Foto del dizionario temporaneamente non disponibili.';
    for (const item of data.items) {
      if (item.clues?.length) { results.append(clueCard(item)); continue; }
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
  prepareSearch(input);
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
