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
  // Original reading controls. All path data is static and local.
  function readingIcon(name) {
    const shapes = {
      search: ['M16.5 10.1a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15.4 21.3 22M6.2 9a3.7 3.7 0 0 1 3.5-2.6', 'M18 16.8 22 21'],
      clear: ['M6 6 18 18M6 18 18 6'],
      fold: ['m4 8 6.7 6.5a1.9 1.9 0 0 0 2.6 0L20 8'],
      book: ['M12 6C9.6 4.1 5.2 3.8 2 4.7v13c3.4-1 7.5-.5 10 1.7 2.5-2.2 6.6-2.7 10-1.7v-13C18.8 3.8 14.4 4.1 12 6Zm0 0v13', 'M5.2 8.5c1.3-.1 2.5.1 3.6.6M5.2 12c1.3-.1 2.5.1 3.6.6M15 10l1.6 1.6L20 8'],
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
      title.prepend(readingIcon('book'));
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
      section.id==='schede' ? 'Tocca una scheda per ingrandirla.' : range + data.total+(data.total===1 ? ' voce' : ' voci')) : 'Nessuna parola trovata. Provi con una forma più breve.';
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
