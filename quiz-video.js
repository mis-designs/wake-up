(function(root) {
  'use strict';
  const bindings = new Set(), cache = new Map();
  const absentUntil = new WeakMap();
  function applySheetIndex(questions, missing) {
    if (!Array.isArray(missing?.ids) || !(missing.ttlMs > 0)) return;
    const ids = new Set(missing.ids), until = Date.now() + Math.min(60000, missing.ttlMs);
    for (const question of questions) if (ids.has(question.id)) absentUntil.set(question, until);
  }
  let active = null, epoch = 0, pendingBack = false;
  const icon = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="4" stroke="currentColor" stroke-width="1.8"/><path d="m10 8 6 4-6 4Z" fill="currentColor"/></svg>';
  const uploadIcon = '<span class="quiz-video-upload-icon" aria-hidden="true"></span>';
  const bytes = value => `${(value / 1048576).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MB`;
  const messages = {
    thumbnail_invalid: 'La copertina non è valida. Scegli un’immagine JPG, PNG o WebP più piccola.',
    thumbnail_video_required: 'Salva prima il video, poi aggiungi la copertina.',
    video_changed: 'Il video è stato modificato da un’altra sessione. Chiudi e riapri per vedere la versione aggiornata.',
    video_cleanup_required: 'Completa prima la rimozione del vecchio file.',
    compression_timeout: 'Ottimizzazione interrotta per tempo eccessivo: conservato il file originale.',
    video_upload_failed: 'Invio del video non riuscito. Controlla la connessione e la regola CORS del bucket R2. Prima di riprovare, verifica il salvataggio.',
    video_upload_timeout: 'Il caricamento ha superato il tempo massimo. Verifica il salvataggio prima di riprovare.',
    video_upload_denied: 'R2 ha rifiutato il caricamento. Verifica i permessi di scrittura e riprova con un nuovo caricamento.',
    video_upload_not_received: 'Il video non è arrivato nell’archivio. Dopo aver corretto il problema, premi Riprova caricamento.',
    video_file_invalid: 'Il file ricevuto non è un MP4 valido. Scegli un altro video.',
    video_size_invalid: 'Scegli un video MP4 fino a 128 MB.', video_mp4_required: 'Scegli un video in formato MP4.',
    video_series_size: 'Scegli un video MP4 fino a 512 MB.',
    video_series_invalid: 'Controlla il titolo e gli orari delle parti prima di salvare.',
    video_unreadable: 'Il video non si apre oppure supera 10 minuti. Prova un MP4 compatibile.',
    video_already_exists: 'Un video è già stato salvato per questa domanda. Riapri per visualizzarlo.',
    theory_storage_not_configured: 'Configura l’archivio privato dei video teoria nel progetto per abilitare i caricamenti.',
    video_storage_not_configured: 'Archivio video non configurato. Collega le credenziali R2 al bucket magicbook-assets.',
    video_storage_denied: 'Accesso all’archivio video negato. Verifica i permessi di lettura e scrittura del bucket magicbook-assets.',
    video_storage_credentials_invalid: 'Le credenziali del collegamento video non sono valide. Il video non è stato salvato.',
    video_upload_incomplete: 'Caricamento interrotto. Premi Riprendi caricamento per completarlo.',
    video_chunk_invalid: 'Una parte del video non è valida. Riapri il caricamento e seleziona il file.',
    video_upload_invalid: 'Il caricamento non è più valido. Riapri e seleziona il video.',
    invalid_request: 'La richiesta non è valida. Riapri il caricamento e seleziona il video.',
    video_storage_bucket_missing: 'Il bucket dell’archivio video non è disponibile. Verifica la configurazione R2.',
    video_storage_unavailable: 'Non riesco a verificare l’archivio video. Riprova prima di caricare.',
    admin_forbidden: 'Il caricamento è riservato al master admin.',
    master_admin_required: 'Accedi di nuovo con il codice master per caricare video.',
    video_question_unavailable: 'Questa domanda deve essere verificata prima di collegare un video.',
    video_answer_unavailable: 'La risposta corretta deve essere verificata prima di collegare un video.',
    video_upload_expired: 'La sessione di caricamento è scaduta. Premi Riprova caricamento: il file è ancora selezionato.',
    video_file_mismatch: 'Il file ricevuto non è completo. Premi Riprova caricamento.'
  };
  function current(binding) {
    try { return binding.epoch === epoch && binding.button.isConnected && binding.options.isCurrent(); } catch { return false; }
  }
  function scope(binding) { return typeof binding.options.cacheScope === 'function' ? binding.options.cacheScope() : binding.options.cacheScope; }
  function admin(binding) { return binding.canUpload === true; }
  function cacheKey(binding) {
    if(binding.options.topicVideo) return JSON.stringify([scope(binding),'studyTopic',binding.options.question.id,binding.options.manageTopic]);
    if(binding.options.theoryVideo) return JSON.stringify([scope(binding),'theory',binding.options.question.id]);
    return `${scope(binding) || ''}:${binding.options.question.question}:${binding.options.question.figure || ''}`; }
  function getCached(binding) {
    const key = cacheKey(binding), entry = cache.get(key);
    if (!entry || entry.expires <= Date.now()) { cache.delete(key); return null; }
    return entry.value;
  }
  function remember(binding, value) {
    if (binding.options.topicVideo && (value.error || value.availability === 'unknown')) { cache.delete(cacheKey(binding)); return; }
    if (typeof value.canUpload === 'boolean') binding.canUpload = value.canUpload;
    if (binding.options.theoryVideo) {
      if (typeof value.available !== 'boolean' || value.error || value.availability === 'unknown') {
        cache.delete(cacheKey(binding));
        return;
      }
      // Only the card summary is reusable. Playback always obtains fresh private credentials.
      value = {available:value.available, duration:value.duration};
    }
    cache.set(cacheKey(binding), { value, expires: Date.now() + 60000 });
    while (cache.size > 80) cache.delete(cache.keys().next().value);
  }
  async function lookup(binding) {
    const cached = !binding.options.theoryVideo && getCached(binding); if (cached) return cached;
    if (!binding.lookup) binding.lookup = request(binding, 'getQuizVideo').then(result => {
      if (current(binding)) remember(binding, result); return result;
    }).finally(() => { binding.lookup = null; });
    return binding.lookup;
  }
  async function request(binding, action, extra = {}, outerSignal) {
    if (!current(binding)) throw new DOMException('Aborted', 'AbortError');
    const controller = new AbortController(); binding.controllers.add(controller);
    const cancel = () => controller.abort(); outerSignal?.addEventListener('abort', cancel, { once: true });
    if (outerSignal?.aborted) cancel();
    const timer = setTimeout(cancel, 25000);
    try {
      const result = await binding.options.request(action, extra, controller.signal);
      controller.signal.throwIfAborted();
      if (!current(binding)) throw new DOMException('Aborted', 'AbortError');
      return result;
    } finally { clearTimeout(timer); outerSignal?.removeEventListener('abort', cancel); binding.controllers.delete(controller); }
  }
  function close({ restoreFocus = true, fromHistory = false } = {}) {
    const state = active; if (!state) return;
    active = null; state.preparation?.abort(); state.episodeView?.abort(); state.thumbnailPicker?.destroy(); state.controller.abort(); state.video.pause(); state.video.removeAttribute('src'); state.video.load();
    for (const url of state.urls) URL.revokeObjectURL(url);
    if (state.audioToken) void root.MagicAudioFocus?.completeTransient(state.audioToken, { resume: false });
    state.unmount?.({ restoreFocus });
    state.binding.options.onClose?.();
    if (!fromHistory && history.state?.quizVideo === state.historyId) { pendingBack = true; history.back(); }
  }
  function reset() {
    epoch++; close({ restoreFocus: false }); cache.clear();
    for (const binding of [...bindings]) destroyButton(binding.button);
  }
  function destroyButton(button) {
    const binding = [...bindings].find(item => item.button === button); if (!binding) return;
    if (active?.binding === binding) close({ restoreFocus: false });
    binding.observer?.disconnect(); for (const controller of binding.controllers) controller.abort();
    button.removeEventListener('click', binding.click); bindings.delete(binding);
  }
  function stopForPlayback(state) {
    if (state.audioToken && root.MagicAudioFocus?.isCurrent(state.audioToken)) return;
    state.binding.options.onOpen?.();
    state.audioToken = root.MagicAudioFocus?.beginTransient({ key: 'quiz-explanation-video', stop: () => state.video.pause() });
  }
  function node(tag, text, cls) { const element = document.createElement(tag); if (text) element.textContent = text; if (cls) element.className = cls; return element; }
  function report(state, text) { if (active === state) state.status.textContent = text; }
  function failMessage(error) { return messages[error.message] || 'Operazione non confermata. Controlla la connessione e riprova.'; }
  function directUpload(url, blob, signal, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const abort = () => xhr.abort();
      const finish = error => { signal.removeEventListener('abort', abort); error ? reject(error) : resolve(); };
      xhr.open('PUT', url); xhr.timeout = (blob.size > 128*1024*1024 ? 40 : 10) * 60 * 1000; xhr.setRequestHeader('Content-Type', 'video/mp4');
      xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress(Math.round(100 * event.loaded / event.total)); };
      xhr.onload = () => finish(xhr.status >= 200 && xhr.status < 300 ? null : new Error(xhr.status === 403 ? 'video_upload_denied' : 'video_upload_failed'));
      xhr.onerror = () => finish(new Error('video_upload_failed'));
      xhr.ontimeout = () => finish(new Error('video_upload_timeout'));
      xhr.onabort = () => finish(new DOMException('Aborted', 'AbortError'));
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) return finish(new DOMException('Aborted', 'AbortError'));
      xhr.send(blob);
    });
  }
  function encodeChunk(blob, signal) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader(), abort = () => reader.abort();
      const finish = (error, value) => { signal.removeEventListener('abort', abort); error ? reject(error) : resolve(value); };
      reader.onload = () => finish(null, String(reader.result).split(',')[1]);
      reader.onerror = () => finish(new Error('video_unreadable'));
      reader.onabort = () => finish(new DOMException('Aborted', 'AbortError'));
      if (signal.aborted) return finish(new DOMException('Aborted', 'AbortError'));
      signal.addEventListener('abort', abort, { once: true }); reader.readAsDataURL(blob);
    });
  }
  async function open(binding) {
    close({ restoreFocus: false });
    if (!current(binding)) return;
    binding.options.onOpen?.();
    const overlay = node('div', '', 'quiz-video-overlay'), dialog = node('section', '', 'quiz-video-dialog');
    const header = node('header'), title = node('h2', binding.options.topicVideo ? 'Video dell’argomento' : binding.options.theoryVideo ? 'Video teoria' : binding.options.figureVideo ? 'Video della figura' : 'Spiegazione video'), exit = node('button', '×', 'quiz-video-close');
    if (binding.options.topicVideo) dialog.classList.add('topic-film-dialog');
    if (binding.options.figureVideo) dialog.classList.add('figure-film-dialog');
    // Shared controls are presentation only. The existing lookup authorizes each video.
    const enhancedPlayer = !binding.options.theoryVideo;
    if (enhancedPlayer && (!admin(binding) || binding.options.isPresenting?.())) {
      dialog.classList.add('mb-film-opening');
    }
    exit.type = 'button'; exit.setAttribute('aria-label', 'Chiudi video'); exit.onclick = () => close();
    const titleId = 'quiz-video-title'; title.id = titleId; dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-labelledby', titleId);
    header.append(title, exit);
    const question = node('p', binding.options.question.question, 'quiz-video-question');
    const video = node('video'); video.controls = true; video.setAttribute('controlslist', enhancedPlayer ? 'nodownload noremoteplayback' : 'nodownload');
    if (enhancedPlayer) video.disablePictureInPicture = video.disableRemotePlayback = true;
    video.addEventListener('contextmenu', event => event.preventDefault()); video.playsInline = true; video.preload = 'metadata'; video.hidden = true;
    const status = node('p', 'Caricamento…', 'quiz-video-status'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    const slot = enhancedPlayer ? node('div', '', 'mb-film-slot') : video;
    if (enhancedPlayer) slot.append(video);
    dialog.append(header, question, slot, status); overlay.append(dialog); document.body.append(overlay);
    const state = { binding, overlay, dialog, video, status, enhancedPlayer, urls: [], controller: new AbortController(), historyId: crypto.randomUUID() };
    active = state;
    history.pushState({ ...(history.state || {}), quizVideo: state.historyId }, '');
    state.unmount = root.MagicBookPopup.mount(overlay, { returnFocus: binding.button, bodyClass: 'quiz-video-open', onDismiss: () => close(), initialFocus: exit,
      focusable: () => dialog.querySelectorAll('button, input, select:not([inert]), textarea, summary, video') });
    video.addEventListener('play', () => stopForPlayback(state));
    video.addEventListener('error', () => { cache.delete(cacheKey(binding)); report(state, 'Video non disponibile. Chiudi e riapri per riprovare.'); });
    try {
      const result = await lookup(binding);
      if (active !== state) return; remember(binding, result);
      if (result.error) throw new Error(result.error);
      renderVideoState(state, result);
    } catch (error) {
      if (active !== state) return;
      if (binding.options.theoryVideo) {
        cache.delete(cacheKey(binding));
        binding.options.onTheoryStatus?.(null);
      }
      dialog.classList.remove('mb-film-opening');
      report(state, failMessage(error));
      const retry = node('button', 'Riprova'); retry.onclick = async () => {
        retry.disabled = true;
        try {
          const result = await request(binding, 'getQuizVideo', {}, state.controller.signal);
          if (active !== state) return; remember(binding, result);
          if (result.error) throw new Error(result.error);
          retry.remove();
          renderVideoState(state, result);
        } catch (error) { report(state, failMessage(error)); retry.disabled = false; }
      }; dialog.append(retry);
    }
  }
  function refreshButtons(binding, result) {
    for (const other of bindings) {
      if (!current(other) || cacheKey(other) !== cacheKey(binding)) continue;
      remember(other, result);
      if (other.options.topicVideo) {
        setTopicButton(other, result.available, result.canUpload === true);
        continue;
      }
      if (other.options.theoryVideo) {
        if (other.options.onTheoryStatus) {
          other.options.onTheoryStatus(result);
          continue;
        }
        other.button.textContent=result.available ? 'Apri video teoria' : 'Carica video teoria';
        other.button.setAttribute('aria-label',other.button.textContent);
        continue;
      }
      const available = result.available === true;
      other.button.hidden = !available && !admin(other);
      other.button.innerHTML = (available ? icon : uploadIcon) + `<span>${available ? 'কুইজ ব্যাখ্যা' : 'Carica video'}</span>`;
      other.button.setAttribute('aria-label', available ? 'Spiegazione video' : 'Carica spiegazione video');
    }
  }
  async function playTopicCut(state,result) {
    state.playback?.abort();
    const controller = state.playback = new AbortController();
    const signal = AbortSignal.any([state.controller.signal,controller.signal]);
    const {video,binding} = state;
    state.status.innerHTML = '<span class="magic-loading-indicator magic-loading-indicator--panel"><span class="magic-loading-indicator__media"><img class="magic-loading-indicator__image" src="/icons/compact-v1/loading_headlight.webp" alt="Caricamento video"></span></span>';
    function attach(media) {
      signal.throwIfAborted();
      const url = URL.createObjectURL(media);
      state.urls.push(url);
      video.src = url;
      video.hidden = false;
      video.addEventListener('loadeddata',()=>report(state,''),{once:true,signal});
      video.play().catch(()=>{if(!signal.aborted && video.paused) report(state,'Premi play per guardare lo spezzone.');});
    }
    try {
      const action = binding.options.figureVideo ? 'playFigureCut' : 'playStudyTopicCut';
      if(binding.options.figureVideo && result.duration>600){
        const {playLongCut}=await import('/figure-cut-player.mjs?v=1');
        const read=(block,currentSignal)=>binding.options.request(action,{cutId:result.cutId,block},currentSignal);
        return await playLongCut({video,duration:result.duration,read,signal,attach});
      }
      const [{playClip}, response] = await Promise.all([
        import('/video-cut-playback.mjs?v=1'),
        binding.options.request(action,{cutId:result.cutId},signal)
      ]);
      signal.throwIfAborted();
      await playClip(response, result.duration, signal, attach);
    } catch {
      if (signal.aborted) return;
      controller.abort();
      cache.delete(cacheKey(binding));
      video.pause();video.hidden = true;
      report(state,'Spezzone non disponibile. Chiudi e riapri per riprovare.');
    }
  }
  // Match the server's quiz and figure policy. Protected classroom clips have their own format.
  function supportsLessons({options}){
    return !options.theoryVideo && !options.topicVideo;
  }
  function episodeTitle(state, fileName) {
    const caption=state.binding.options.question.question;
    if(caption)return caption.length>90?caption.slice(0,89).trimEnd()+'…':caption;
    const cleaned=(fileName||'').replace(/\.mp4$/i,'').replace(/[_-]+/g,' ').trim();
    return cleaned;
  }
  async function showEpisodes(state,result) {
    const controller=state.episodeView=new AbortController();
    const host=node('div');
    state.status.before(host);
    controller.signal.addEventListener('abort',()=>host.remove(),{once:true});
    try {
      const module=await import('/video-episodes.mjs?v=1');
      if (controller.signal.aborted || active!==state) return;
      await module.mountPlayer({video:state.video,container:host,series:result.series,
        duration:result.duration,preview:state.binding.options.gallery===true,signal:controller.signal});
    } catch {
      if(!controller.signal.aborted)report(state,'Indice non disponibile. Puoi guardare il video intero.');
    }
  }
  async function manageEpisodes(state,previous) {
    state.episodeView?.abort();
    const {video,controls,binding}=state;
    video.pause();
    const host=node('div'),actions=node('div','','quiz-video-actions');
    const cancel=node('button','Annulla'),save=node('button','Salva parti','quiz-video-save');
    save.disabled=true;
    actions.append(save,cancel);controls.replaceChildren(host,actions);
    cancel.onclick=()=>renderVideoState(state,previous);
    report(state,'Modifica parti e argomenti senza caricare di nuovo il video.');
    try{
      const module=await import('/video-episodes.mjs?v=1');
      if(active!==state || !host.isConnected)return;
      const editor=module.editor({host,video,duration:previous.duration,
        required:!state.binding.options.figureVideo && previous.duration>600,
        defaultTitle:previous.playlist?.find(p=>p.id===previous.partId)?.title || episodeTitle(state,previous.fileName),initial:previous.series,split:!previous.partId,
        onChange(valid,count){
          save.textContent=count?'Salva indice':'Torna al video unico';
          save.disabled=!valid || (!count&&!previous.series);
        }});
      save.onclick=async()=>{
        try{
          const series=editor.read();
          video.pause();editor.disable(true);cancel.disabled=save.disabled=true;
          report(state,'Salvataggio delle parti…');
          const result=await request(binding,'saveVideoSeries',{...partTarget(previous),expectedRevision:previous.revision,series},state.controller.signal);
          if(!result.saved)throw Error('video_storage_unavailable');
          renderVideoState(state,result,'Modifiche salvate.');
        }catch(error){
          cache.delete(cacheKey(binding));
          report(state,failMessage(error));editor.disable(false);cancel.disabled=false;save.disabled=error.message==='video_changed';
        }
      };
    }catch{report(state,'Editor non disponibile. Riapri il video per riprovare.')}
  }

  function partTarget(item) {
    if (item.addTitle) return {addTitle:item.addTitle,firstTitle:item.firstTitle};
    return item.partId ? {partId:item.partId} : {};
  }
  function partForm(state, previous, editing=false) {
    state.episodeView?.abort();
    state.preparation?.abort();
    state.playback?.abort();
    state.renderId=null;
    state.video.pause(); state.video.hidden=true;
    const count=previous.playlist?.length || (previous.available || previous.sourceChanged ? 1 : 0);
    const current=previous.playlist?.findIndex(p=>p.id===previous.partId) ?? 0;
    const number=editing ? current+1 : count+1;
    const form=node('form','','qv-part-editor');
    const titleField=(n,value='')=>{
      const label=node('label','Parte '+n+' · Titolo'), input=node('input');
      input.type='text';input.maxLength=100;input.required=true;input.value=value;
      input.placeholder='Nome dell’argomento';input.autocomplete='off';
      label.append(input);form.append(label);return input;
    };
    const first=!editing && count===1 && !previous.playlist ? titleField(1,episodeTitle(state)) : null;
    const input=titleField(number,editing?previous.playlist[current].title:'');
    const actions=node('div','','quiz-video-actions');
    const primary=node('button',editing?'Salva titolo':'Carica MP4','quiz-video-save');
    const archive=node('button','Scegli dall’archivio'), cancel=node('button','Annulla');
    cancel.type='button';cancel.onclick=()=>renderVideoState(state,previous);
    actions.append(primary);if(!editing)actions.append(archive);actions.append(cancel);
    form.append(actions);state.controls.replaceChildren(form);
    report(state,editing?'Modifica il titolo della parte.':count?'La nuova parte verrà aggiunta dopo quelle già salvate.':'Carica la prima parte, poi usa “+ Aggiungi parte” per continuare.');
    input.focus();
    form.onsubmit=async event=>{
      event.preventDefault();
      const title=input.value.trim();
      if (!title || (first && !first.value.trim())) {
        report(state,'Inserisci un titolo per ogni parte.');(!title?input:first).focus();return;
      }
      if(editing){
        primary.disabled=cancel.disabled=true;
        try {
          const result=await request(state.binding,'editFigurePart',{partId:previous.partId,title,expectedRevision:previous.revision},state.controller.signal);
          renderVideoState(state,result,'Titolo aggiornato.');
        }catch(error){report(state,failMessage(error));primary.disabled=cancel.disabled=false;}
        return;
      }
      const draft={revision:previous.revision,addTitle:title,firstTitle:first?.value.trim(),number,back:previous};
      if(event.submitter===archive) void topicEditor(state,draft);
      else uploadForm(state,draft);
    };
  }
  function partsPanel(state,result) {
    const list=result.playlist || [];
    const panel=node('section','','qv-parts');
    const add=node('button','','qv-part-add');
    const plus=node('span','+');plus.setAttribute('aria-hidden','true');
    add.append(plus,document.createTextNode(list.length || result.available || result.sourceChanged?'Aggiungi parte':'Carica più parti'));
    add.onclick=()=>partForm(state,result);
    if(list.length) {
      const heading=node('strong',list.length===1?'1 parte':list.length+' parti');
      const nav=node('div','','qv-part-list');
      const current=list.findIndex(p=>p.id===result.partId);
      const select=async(p,move=0)=>{
        state.video.pause();
        const buttons=state.controls.querySelectorAll('button:not(:disabled)');
        buttons.forEach(b=>b.disabled=true);
        try {
          const value=await request(state.binding,move?'editFigurePart':'getQuizVideo',
            {partId:p.id,...(move?{move,title:p.title,expectedRevision:result.revision}:{})},state.controller.signal);
          if(value.error)throw Error(value.error);
          renderVideoState(state,value);
        }catch(error){buttons.forEach(b=>b.disabled=false);report(state,failMessage(error));}
      };
      list.forEach((p,i)=>{
        const choice=node('button');
        choice.append(node('b','Parte '+(i+1)),node('span',p.title));
        if(i===current)choice.setAttribute('aria-current','true');
        choice.onclick=()=>{if(i!==current)void select(p);};
        nav.append(choice);
      });
      const tools=node('div','','qv-part-tools');
      const rename=node('button','Modifica titolo');
      rename.onclick=()=>partForm(state,result,true);tools.append(rename);
      for(const delta of [-1,1]){
        if(!list[current+delta])continue;
        const move=node('button',delta<0?'Sposta su':'Sposta giù');
        move.onclick=()=>void select(list[current],delta);tools.append(move);
      }
      panel.append(heading,nav,tools);
      requestAnimationFrame(()=>{if(nav.isConnected&&nav.children[current])nav.scrollTop=nav.children[current].offsetTop;});
    }
    panel.append(add);state.controls.prepend(panel);
  }
  function renderVideoState(state, result, message) {
    if (active !== state) return;
    state.episodeView?.abort();
    if (state.binding.options.figureVideo && (result.saved || result.removed)) root.MagicFigureVideo?.invalidate?.();
    state.playback?.abort();
    state.preparation?.abort(); state.preparation = null; state.thumbnailPicker?.destroy(); state.thumbnailPicker = null;
    if (!state.controls) { state.controls = node('div', '', 'quiz-video-management'); state.dialog.append(state.controls); }
    state.controls.replaceChildren(); refreshButtons(state.binding, result);
    if (state.binding.options.figureVideo) state.dialog.classList.remove('topic-film-dialog');
    state.video.pause(); state.video.removeAttribute('src'); state.video.load();
    for (const url of state.urls) URL.revokeObjectURL(url); state.urls.length = 0;
    state.video.hidden = !result.available;
    state.video.removeAttribute('poster');
    const render = state.renderId = Symbol();
    if (result.available && result.cutId) {
      state.video.hidden = true;
    } else if (result.available && result.protection) {
      root.ClassroomVideoFile.load(result,index => request(state.binding,'getTheoryVideoPart',{index,revision:result.revision},state.controller.signal),state.controller.signal)
        .then(blob => {
          if (active !== state || state.renderId !== render) return;
          const url = URL.createObjectURL(blob); state.urls.push(url); state.video.src = url;
        }).catch(() => { if (active === state && state.renderId === render) report(state,'Impossibile aprire il filmato. Chiudi e riapri per riprovare.'); });
    } else if (result.available) { state.video.src = result.url; if (result.thumbnail?.url) state.video.poster = result.thumbnail.url; }
    report(state, message || (result.available ? (result.series?'':'Premi play per ascoltare la spiegazione.') : (state.binding.options.figureVideo ? 'Nessun video disponibile per questa figura.' : (state.binding.options.theoryVideo ? 'Nessun video caricato per questo argomento.' : 'Nessun video disponibile per questa domanda.'))));
    if (!result.available) state.dialog.classList.remove('mb-film-opening');
    if (result.available && !state.enhanced && state.enhancedPlayer) {
      state.enhanced = true;
      import('/study-media.mjs?v=3').then(player => player.mount(state.video,state.controller.signal))
        .catch(() => { state.enhanced = false; state.dialog.classList.remove('mb-film-opening'); }); // The native controls remain usable if this optional style fails.
    }
    const isTopic = state.binding.options.topicVideo;
    const isFigure = state.binding.options.figureVideo && state.binding.options.clipApi;
    if (isTopic) report(state, message || (result.available ? '' : 'Nessun video per questo argomento.'));
    if ((isTopic || isFigure) && result.sourceChanged) report(state,'L’originale è cambiato. Controlla la sorgente e i secondi prima di salvare di nuovo.');
    if ((isTopic || isFigure) && result.available && result.cutId) {
      if (!admin(state.binding) || state.binding.options.isPresenting?.()) {
        void playTopicCut(state,result);
        return;
      }
      const watch = node('button','Guarda spezzone','quiz-video-save');
      if (isFigure && result.cut) {
        const time = seconds => seconds.toLocaleString('it-IT',{maximumFractionDigits:2})+' s';
        report(state,(message ? message+' ' : '') + 'Da '+time(result.cut.start)+' a '+time(result.cut.end));
      }
      watch.onclick = () => { watch.remove(); void playTopicCut(state,result); };
      state.controls.append(watch);
    }
    if (result.available && result.series) void showEpisodes(state,result);
    if (!admin(state.binding) || state.binding.options.isPresenting?.()) return;
    if (result.cleanupPending) {
      const cleanup = node('button', 'Completa rimozione', 'quiz-video-save');
      report(state, result.available ? 'Nuovo video salvato. Completa la rimozione del vecchio file.' : 'Video nascosto agli utenti. Completa la rimozione del file dall’archivio.');
      cleanup.onclick = async () => {
        cleanup.disabled = true;
        try {
          const value = await request(state.binding, 'cleanupQuizVideo', { expectedRevision: result.revision }, state.controller.signal);
          if (value.cleaned !== true) throw new Error('video_storage_unavailable');
          const pendingCover = state.pendingThumbnail; state.pendingThumbnail = null;
          renderVideoState(state, value, 'Rimozione del file completata.');
          if (pendingCover && value.available && !value.cleanupPending) thumbnailForm(state, value, pendingCover, 'Video salvato. Conferma il caricamento della copertina selezionata.');
        } catch (error) { cache.delete(cacheKey(state.binding)); report(state, failMessage(error)); cleanup.disabled = false; }
      };
      state.controls.append(cleanup);
    } else if (result.available || result.sourceChanged) {
      const actions = node('div', '', 'quiz-video-actions');
      const replace = node('button', result.cut ? 'Modifica spezzone' : 'Sostituisci video'), remove = node('button', 'Rimuovi video', 'quiz-video-danger');
      replace.onclick = () => { if (isTopic || (isFigure && result.cut)) void topicEditor(state,result); else {uploadForm(state, result); state.controls.querySelector('input')?.focus();} };
      remove.onclick = () => removeVideo(state, result);
      const cover = node('button', result.thumbnail ? 'Modifica copertina' : 'Carica copertina');
      cover.onclick = () => thumbnailForm(state, result);
      if (supportsLessons(state.binding) && !result.cut && result.available && result.duration>=10) {
        const parts=node('button',result.series?'Modifica indice':isFigure?'Indice del video':'Parti e argomenti','quiz-video-save');
        parts.onclick=()=>void manageEpisodes(state,result);
        actions.append(parts);
      }
      if(result.playlist)remove.textContent='Rimuovi questa parte';
      actions.append(replace);if(!isTopic && !state.binding.options.figureVideo && !state.binding.options.theoryVideo)actions.append(cover);actions.append(remove); state.controls.append(actions);
    } else if (isTopic) {void topicEditor(state,result);}
    else uploadForm(state, result);
    if (isFigure && !result.cut && !result.cleanupPending) {
      const choose = node('button','','figure-archive-pick');
      choose.type='button';
      choose.innerHTML='<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="15" rx="3"/><path d="M6 3h12M10 10l5 3.5L10 17z"/></svg><span><strong>Scegli dall’archivio</strong><small>Usa un video intero o scegli uno spezzone</small></span><svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m7 4 6 6-6 6"/></svg>';
      choose.onclick=()=>void topicEditor(state,result);
      state.controls.prepend(choose);
    }
    if (isFigure && !result.cleanupPending) partsPanel(state,result);
    if (result.archive && !isTopic) {
      const details = node('details', '', 'quiz-video-archive'), summary = node('summary', 'Trova questo video in R2', 'tmm-disclosure');
      const label = node('label', 'Percorso della cartella'), path = node('input'); path.readOnly = true; path.value = result.archive.prefix;
      label.append(path);
      const copy = node('button', 'Copia percorso R2');
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(path.value); report(state, 'Percorso copiato. Incollalo in “Search objects by prefix” nel bucket ' + result.archive.bucket + '.'); }
        catch { path.focus(); path.select(); report(state, 'Seleziona e copia il percorso mostrato.'); }
      };
      details.append(summary, node('p', 'Bucket: ' + result.archive.bucket), label, copy);
      details.append(node('p', state.binding.options.figureVideo ? 'current.json identifica la figura e il video attuale.' : (state.binding.options.theoryVideo ? 'Il video è collegato all’argomento selezionato nell’aula.' : 'current.json identifica la domanda, il video attuale e la copertina.')));
      if (result.fileName) details.append(node('p', 'File caricato: ' + result.fileName));
      if (result.bytes) details.append(node('p', 'Dimensione salvata: ' + bytes(result.bytes) + (result.originalBytes ? ' · Originale: ' + bytes(result.originalBytes) : '')));
      state.controls.append(details);
    }
    if (message && !result.cleanupPending) report(state, message);
  }

  function setTopicButton(binding, available, manage) {
    const label = available ? 'Guarda video' : manage ? 'Carica video' : 'Video';
    const button = binding.button;
    button.hidden = !available && !manage;
    button.innerHTML = available ? icon : uploadIcon;
    button.append(node('span', label));
    button.setAttribute('aria-label', label + ' · ' + binding.options.question.question);
  }

  async function topicEditor(state, previous) {
    state.episodeView?.abort();
    state.playback?.abort();
    state.preparation?.abort();
    const controller = new AbortController();
    state.preparation = controller;
    const signal = AbortSignal.any([state.controller.signal,controller.signal]);
    const {binding} = state, {question,clipApi} = binding.options;
    const figure = binding.options.figureVideo;
    if (figure) {
      state.dialog.classList.add('topic-film-dialog');
      state.thumbnailPicker?.destroy();
      state.thumbnailPicker = null;
    }
    state.video.pause(); state.video.hidden = true;
    state.controls.replaceChildren();
    report(state,'Apertura dello studio video…');
    try {
      await Promise.all([import('/classroom-clip-media.js?v=4-parts'), import('/classroom-video-file.js?v=3'), import('/classroom-scene-editor.js?v=8-parts')]);
      signal.throwIfAborted();
      await root.ClassroomSceneEditor.edit({api:clipApi,item:{id:question.id,title_it:question.question},
        parent:question.id,box:state.controls,signal,
        savedCut: previous.cut,
        linkTopic: cut => request(binding,figure ? 'saveFigureCut' : 'saveStudyTopicCut',{...cut,...partTarget(previous),expectedRevision:previous.revision},signal),
        saveTopic: (media,name,progress) => root.ClassroomClipMedia.transfer(
          (action,video) => request(binding,action,video,signal),media.blob,
          {bytes:media.blob.size,duration:media.duration,mime:'video/mp4',fileName:name,...partTarget(previous),expectedRevision:previous.revision},signal,progress),
        onSaved: value => {
          renderVideoState(state,value,value.cutId ? 'Intervallo salvato per gli studenti.' : figure ? 'Video salvato per questa figura.' : 'Video salvato per questo argomento.');
        },
        reopen: async () => {
          try {
            const latest = await request(binding,'getQuizVideo',previous.partId?{partId:previous.partId}:{},signal);
            if (latest.error) throw Error(latest.error);
            if (latest.canUpload && previous.revision === latest.revision) await topicEditor(state,previous.addTitle?previous:latest);
            else renderVideoState(state,latest);
          } catch(error) {if(!signal.aborted)report(state,failMessage(error));}
        }
      });
      if (!signal.aborted) {
        report(state,previous.addTitle?'Parte '+previous.number+' · '+previous.addTitle:'');
        if (figure) {
          const back = node('button','Torna alla gestione','figure-archive-back');
          back.type='button';
          back.onclick=()=>{
            if (!state.controls.querySelector('fieldset')?.disabled) renderVideoState(state,previous.back||previous);
          };
          state.controls.append(back);
          state.dialog.scrollTop=0;
        }
      }
    } catch (error) {
      if(signal.aborted)return;
      report(state,failMessage(error));
      const retry=node('button','Riprova');retry.onclick=()=>void topicEditor(state,previous);
      state.controls.replaceChildren(retry);
      if (figure) {
        const back = node('button','Torna alla gestione','figure-archive-back');
        back.onclick = () => renderVideoState(state,previous.back||previous);
        state.controls.append(back);
      }
    }
  }
  function removeVideo(state, previous) {
    state.episodeView?.abort();
    state.playback?.abort();
    state.video.pause(); state.controls.replaceChildren();
    const box = node('div', '', 'quiz-video-confirm');
    const text = node('p', state.binding.options.topicVideo ? 'Rimuovere il video da questo argomento?' : state.binding.options.figureVideo ? 'Rimuovere il video di questa figura dai tre sistemi?' : (state.binding.options.theoryVideo ? 'Rimuovere il video di questo argomento da entrambe le aule?' : 'Rimuovere questo video? Sarà tolto da questa stessa domanda, risposta e figura in Magic Book, All Books e Quiz Bank.'));
    if (previous.cut && state.binding.options.figureVideo) {
      text.textContent = 'Scollegare lo spezzone da questa figura nei tre sistemi? Il video originale resterà in archivio.';
    }
    if(previous.playlist)text.textContent='Rimuovere solo “'+previous.playlist.find(p=>p.id===previous.partId).title+'” da questa figura?';
    const actions = node('div', '', 'quiz-video-actions'), cancel = node('button', 'Annulla'), remove = node('button', 'Conferma rimozione', 'quiz-video-danger');
    const operationId = crypto.randomUUID();
    cancel.onclick = () => { renderVideoState(state, previous); state.controls.querySelector('button')?.focus(); };
    remove.onclick = async () => {
      remove.disabled = cancel.disabled = true; cache.delete(cacheKey(state.binding)); report(state, 'Rimozione del video…');
      try {
        const value = await request(state.binding, 'deleteQuizVideo', { ...partTarget(previous),expectedRevision: previous.revision, operationId }, state.controller.signal);
        if (value.removed !== true || (value.available !== false && !value.playlist)) throw new Error('video_storage_unavailable');
        if(previous.playlist){renderVideoState(state,value,'Parte rimossa.');return;}
        renderVideoState(state, value, state.binding.options.topicVideo ? 'Video rimosso dall’argomento.' : state.binding.options.theoryVideo ? 'Video rimosso dalla lezione.' : 'Video rimosso dai tre sistemi. Puoi caricarne un altro.');
        state.controls.querySelector('input')?.focus();
      } catch (error) {
        report(state, failMessage(error)); remove.textContent = 'Verifica rimozione'; remove.disabled = false;
        // Keep the same operation ID after an uncertain response. A new lookup is
        // required before canceling back to a possibly deleted playback URL.
        cancel.textContent = 'Aggiorna stato'; cancel.disabled = false;
        cancel.onclick = async () => {
          cancel.disabled = true;
          try { const value = await request(state.binding, 'getQuizVideo', {}, state.controller.signal); if (value.error) throw new Error(value.error); renderVideoState(state, value); }
          catch (error) { report(state, failMessage(error)); cancel.disabled = false; }
        };
      }
    };
    actions.append(cancel, remove); box.append(text, actions); state.controls.append(box); cancel.focus();
  }

  function thumbnailForm(state, previous, initial = null, message = '') {
    state.episodeView?.abort();
    state.thumbnailPicker?.destroy(); state.controls.replaceChildren(); state.video.pause(); state.video.hidden = true;
    if (initial) cache.delete(cacheKey(state.binding));
    let busy = false, submitted = Boolean(initial), removing = false, operationId = crypto.randomUUID();
    const actions = node('div', '', 'quiz-video-actions'), save = node('button', initial ? 'Verifica copertina' : 'Salva copertina', 'quiz-video-save'), cancel = node('button', initial ? 'Aggiorna stato' : 'Annulla');
    const picker = root.QuizVideoThumbnail.create({ signal: state.controller.signal, initial, currentUrl: previous.thumbnail?.url || '', onChange: () => { save.disabled = busy || !state.thumbnailPicker?.selection || state.thumbnailPicker?.busy || state.thumbnailPicker?.invalid; } });
    state.thumbnailPicker = picker; save.disabled = !initial; if(initial)picker.setDisabled(true);
    actions.append(save, cancel);state.controls.append(picker.element, actions);
    report(state, message || 'La copertina sarà visibile prima di avviare il video e resterà collegata a questo quiz.');
    cancel.onclick = async () => {
      if(!submitted){renderVideoState(state,previous);return;}
      cancel.disabled = true;
      try { const current = await request(state.binding, 'getQuizVideo', {}, state.controller.signal);if(current.error)throw Error(current.error);renderVideoState(state,current); }
      catch(error){report(state,failMessage(error));cancel.disabled=false;}
    };
    const submit = async () => {
      if(busy || (!removing && (!picker.selection || picker.busy || picker.invalid)))return;
      busy = submitted = true; picker.setDisabled(true); save.disabled = cancel.disabled = true; if(remove)remove.disabled=true;
      cache.delete(cacheKey(state.binding));report(state,removing?'Rimozione della copertina…':'Salvataggio della copertina…');
      try {
        const value=await request(state.binding, removing?'deleteQuizVideoThumbnail':'saveQuizVideoThumbnail', { expectedRevision: previous.revision, ...(removing ? { operationId } : picker.selection) },state.controller.signal);
        if(removing?!value.thumbnailRemoved:!value.thumbnailSaved)throw Error('thumbnail_invalid');
        renderVideoState(state,value,removing?'Copertina rimossa. Il video è ancora disponibile.':'Copertina salvata.');state.controls.querySelector('button')?.focus();
      }catch(error){if(active!==state)return;report(state,failMessage(error));save.textContent=removing?'Verifica rimozione':'Verifica copertina';cancel.textContent='Aggiorna stato';cancel.disabled=false;save.disabled=['video_changed','video_cleanup_required'].includes(error.message);}
      finally{busy=false;}
    };
    save.onclick=submit;
    const remove=previous.thumbnail ? node('button','Rimuovi copertina','quiz-video-danger') : null;
    if(remove){actions.append(remove);remove.onclick=()=>{removing=true;picker.setDisabled(true);remove.hidden=true;save.textContent='Conferma rimozione';save.disabled=false;report(state,'Rimuovere la copertina da questo quiz nei tre sistemi? Il video resterà disponibile.');cancel.focus();};}
    picker.element.querySelector('input')?.focus();
  }

  function uploadForm(state, previous) {
    state.episodeView?.abort();
    const lessons=supportsLessons(state.binding);
    const episodeHost=node('div');
    let editor,validIndex=true,series;
    state.renderId = null;
    const { dialog, binding, controller, video } = state;
    state.thumbnailPicker?.destroy();
    state.controls.replaceChildren();
    const replacing = previous.available === true;
    const label = node('label', replacing ? 'Scegli il nuovo video MP4' : 'Carica un video MP4', 'quiz-video-upload-label');
    const input = node('input'); input.type = 'file'; input.accept = 'video/mp4,.mp4'; label.append(input);
    const originalLabel = node('label', '', 'quiz-video-original'); const original = node('input'); original.type = 'checkbox'; originalLabel.append(original, node('span', 'Usa il file originale')); originalLabel.hidden = true;
    const qualityLabel = node('label', 'Ottimizzazione', 'quiz-video-quality');
    const quality = node('select'); quality.append(new Option('Riduci MB — alta qualità', 'quality'), new Option('Qualità identica — solo ottimizzazione del file', 'lossless')); qualityLabel.append(quality);
    const qualityHint = node('p', 'Riduce i MB mantenendo risoluzione, fotogrammi e audio. Il video viene ricodificato: controlla testi e cartelli nell’anteprima.', 'quiz-video-hint');
    const actions = node('div', '', 'quiz-video-actions'), save = node('button', replacing ? 'Sostituisci video' : 'Carica video', 'quiz-video-save'); save.disabled = true;
    const cancel = node('button', 'Annulla'); cancel.type = 'button'; cancel.onclick = () => renderVideoState(state, previous.back||previous);
    actions.append(save); if (replacing || previous.addTitle) actions.append(cancel);
    let prepared, file, busy = false, transfer = null, preferRelay = false;
    const coverPicker = (binding.options.figureVideo || binding.options.theoryVideo) ? {element:node('span'),selection:null,busy:false,invalid:false,setDisabled(){},destroy(){}} : root.QuizVideoThumbnail.create({ signal: controller.signal, currentUrl: previous.thumbnail?.url || '', onChange: () => { save.disabled = busy || !prepared || !validIndex || Boolean(state.thumbnailPicker?.busy || state.thumbnailPicker?.invalid); } });
    state.thumbnailPicker = coverPicker;
    if(lessons)label.append(node('small','MP4 · fino a 512 MB e 60 minuti','quiz-video-hint'));
    const number=previous.number || (previous.playlist?.findIndex(p=>p.id===previous.partId)??-1)+1;
    const partTitle=previous.addTitle||previous.playlist?.[number-1]?.title;
    if(partTitle)state.controls.append(node('strong','Parte '+number+' · '+partTitle,'qv-part-heading'));
    state.controls.append(label, coverPicker.element, qualityLabel, qualityHint, originalLabel, episodeHost, actions);
    root.TmmPicker?.attach(quality, 'Ottimizzazione');
    report(state, binding.options.theoryVideo ? (replacing ? 'Il video attuale resta disponibile fino al salvataggio del nuovo.' : 'Il video sarà disponibile in questo argomento dell’aula.') : replacing ? 'Il video attuale resterà disponibile finché il nuovo non sarà salvato. La sostituzione vale nei tre sistemi.' : (binding.options.figureVideo ? 'Il video sarà collegato a questa figura nei tre sistemi. Non serve una copertina.' : 'Il video sarà condiviso con la stessa domanda, risposta e figura nei tre sistemi.'));
    const showPreview = () => {
      if (active !== state || !prepared) return;
      video.pause(); const blob = original.checked ? new Blob([file], { type: 'video/mp4' }) : prepared.blob;
      for (const url of state.urls) URL.revokeObjectURL(url); state.urls.length = 0;
      const url = URL.createObjectURL(blob); state.urls.push(url); video.src = url; video.hidden = false;
      if(prepared.longLesson){
        report(state,'File originale · '+bytes(file.size)+' · Un solo caricamento, qualità originale.');
        return;
      }
      const percent = Math.max(0, 100 * (file.size - blob.size) / file.size);
      const saving = percent > 0 ? `−${percent.toLocaleString('it-IT', { maximumFractionDigits: 1 })}%` : '0%';
      const reason = original.checked ? 'File originale selezionato.' : prepared.reason === 'compression_timeout' ? messages.compression_timeout
        : prepared.reason === 'compression_unavailable' ? 'Questo dispositivo non ha completato l’ottimizzazione: conservato l’originale.'
        : !prepared.compressed ? (quality.value === 'lossless' ? 'Qualità identica: questo file non si riduce senza ricodifica. Scegli “Riduci MB — alta qualità” per provare a ridurlo.' : 'La ricodifica non ha prodotto un file più piccolo: conservato l’originale.')
        : prepared.reason === 'lossless' ? 'Immagini e audio originali, senza ricodifica.' : 'Ricodifica ad alta qualità. Controlla testi, dettagli e audio nell’anteprima.';
      report(state, `${bytes(file.size)} → ${bytes(blob.size)} (${saving}). ${reason}`);
    };
    original.onchange = showPreview;
    const prepare = async () => {
      if (busy || active !== state || !input.files[0]) return;
      const previousFile=file;
      let keep;
      if(previousFile===input.files[0] && editor)try{keep=editor.read()}catch{ /* reset invalid selections */ }
      editor=null;series=null;validIndex=true;episodeHost.replaceChildren();
      qualityLabel.hidden=qualityHint.hidden=false;
      file = input.files[0]; prepared = null; transfer = null; busy = true; input.disabled = quality.disabled = true; save.disabled = true; originalLabel.hidden = true;
      const preparation = new AbortController(); state.preparation?.abort(); state.preparation = preparation;
      const abortPreparation = () => preparation.abort(); controller.signal.addEventListener('abort', abortPreparation, { once: true });
      try {
        prepared = await root.QuizVideoOptimizer.optimize(file, { signal: preparation.signal, series:lessons, mode: quality.value, progress: text => report(state, text) });
        if (active !== state || preparation.signal.aborted) return;
        original.checked = false; originalLabel.hidden = !prepared.compressed; showPreview();
        qualityLabel.hidden=qualityHint.hidden=Boolean(prepared.longLesson);
        save.textContent=replacing?'Sostituisci video':'Carica video';
        if(lessons && prepared.duration>=10){
          const module=await import('/video-episodes.mjs?v=1').catch(()=>null);
          if (active !== state || preparation.signal.aborted) return;
          if (!module) {
            const required=!binding.options.figureVideo && prepared.duration>600;
            report(state,required?'Indice non disponibile. Riapri il caricamento per riprovare.':'Indice non disponibile. Puoi caricare il video intero o riprovare.');
            if (required) prepared=null;
            save.disabled=!prepared || coverPicker.busy || coverPicker.invalid;
            return;
          }
          if(keep===undefined){
            keep=await module.embeddedIndex(file,prepared.duration,episodeTitle(state,file.name),preparation.signal);
            if(active!==state||preparation.signal.aborted)return;
            if(keep)report(state,keep.topics.length+' capitoli rilevati nel video. Puoi cambiare i titoli e i punti prima del caricamento.');
          }
          editor=module.editor({host:episodeHost,video,duration:prepared.duration,
            defaultTitle:partTitle||episodeTitle(state,file.name),initial:keep,required:!binding.options.figureVideo && prepared.duration>600,split:!partTitle && keep===undefined && prepared.duration>240,
            source:keep===undefined?file:null,signal:preparation.signal,
            onChange(valid,count){
              validIndex=valid;
              save.disabled=busy||!valid||coverPicker.busy||coverPicker.invalid;
              save.textContent=(replacing?'Sostituisci':'Carica')+(count>1?' · '+count+' parti':count?' con argomenti':' video');
            }});
        }
        save.disabled = !validIndex || coverPicker.busy || coverPicker.invalid;
      } catch (error) {
        prepared=null;save.disabled=true;
        if (active === state && !preparation.signal.aborted) report(state, lessons && error.message==='video_unreadable'
          ? 'Scegli un MP4 leggibile di massimo 60 minuti.' : lessons && error.message==='video_size_invalid' ? messages.video_series_size : failMessage(error));
      }
      finally { controller.signal.removeEventListener('abort', abortPreparation); busy = false; if (active === state) input.disabled = quality.disabled = false; }
    };
    input.onchange = prepare;
    quality.onchange = () => {
      qualityHint.textContent = quality.value === 'lossless' ? 'Senza perdita mantiene identici immagini e audio. Un MP4 già compresso può restare della stessa dimensione.' : 'Riduce il peso ricodificando il video. Risoluzione e audio restano invariati; non è una compressione senza perdita. Controlla l’anteprima prima di salvare.';
      void prepare();
    };
    save.onclick = async () => {
      if (busy || !prepared || coverPicker.busy || coverPicker.invalid || active !== state || !admin(binding)) return;
      if (!validIndex)return;
      if(!transfer)try{series=editor?.read()}catch(error){report(state,error.message);return}
      editor?.disable(true);
      const archiveButton = state.controls.querySelector('.figure-archive-pick');
      if (archiveButton) archiveButton.disabled = true;
      const addPart=state.controls.querySelector('.qv-part-add');
      if(addPart)addPart.disabled=true;
      busy = true; coverPicker.setDisabled(true); save.disabled = input.disabled = original.disabled = quality.disabled = cancel.disabled = true; video.pause();
      try {
        const begin = async relay => {
          cache.delete(cacheKey(binding));
          const blob = original.checked ? new Blob([file], { type: 'video/mp4' }) : prepared.blob;
          report(state, 'Preparazione del caricamento…');
          const sealed = binding.options.theoryVideo ? await root.ClassroomVideoFile.seal(blob,controller.signal) : null;
          const created = await request(binding, 'createQuizVideoUpload', { ...partTarget(previous), ...(series ? {series} : {}), ...(sealed ? {protection:sealed.protection} : {}), bytes: blob.size, mime: 'video/mp4', duration: prepared.duration, expectedRevision: previous.revision ?? null, fileName: file.name, originalBytes: file.size, compression: original.checked ? 'original_selected' : prepared.reason || (prepared.compressed ? 'compressed' : 'original_better'), ...(relay ? { transport: 'relay' } : {}) }, controller.signal);
          if (!created.uploadToken || (relay && (created.transport !== 'relay' || created.chunkBytes !== 2621440))) throw new Error('video_upload_invalid');
          transfer = { ...created, blob:sealed?.blob || blob, nextChunk: 0 };
        };
        const relayUpload = async () => {
          const count = Math.ceil(transfer.blob.size / transfer.chunkBytes);
          while (transfer.nextChunk < count) {
            controller.signal.throwIfAborted();
            const index = transfer.nextChunk;
            report(state, `Caricamento ${Math.round(100 * index / count)}%`);
            const chunkBase64 = await encodeChunk(transfer.blob.slice(index * transfer.chunkBytes, (index + 1) * transfer.chunkBytes), controller.signal);
            const result = await request(binding, 'uploadQuizVideoChunk', { uploadToken: transfer.uploadToken, chunkIndex: index, chunkBase64 }, controller.signal);
            if (result.received !== true || result.nextChunk !== index + 1) throw new Error('video_upload_invalid');
            transfer.nextChunk = result.nextChunk;
          }
        };
        const confirm = () => {
          report(state, 'Verifica del salvataggio…');
          return request(binding, 'confirmQuizVideoUpload', { uploadToken: transfer.uploadToken, ...(series ? {series} : {}) }, controller.signal);
        };
        if (!transfer) {
          await begin(preferRelay);
          if (transfer.transport !== 'relay') {
            try { await directUpload(transfer.uploadUrl, transfer.blob, controller.signal, value => report(state, `Caricamento ${value}%`)); }
            catch (error) { if (controller.signal.aborted) throw error; /* Reconcile before choosing another transport. */ }
          }
        }
        if (transfer.transport === 'relay') await relayUpload();
        let saved;
        try { saved = await confirm(); }
        catch (error) {
          // Only an authoritative missing-object response permits a fresh upload.
          // Lost PUT/confirm responses never cause a blind duplicate upload.
          if (error.message !== 'video_upload_not_received' || !transfer.relaySupported) throw error;
          preferRelay = true; transfer = null;
          report(state, 'Ripresa del caricamento…');
          await begin(true); await relayUpload(); saved = await confirm();
        }
        if (saved.saved !== true || typeof saved.url !== 'string' || !/^https?:\/\//.test(saved.url)) throw new Error('video_upload_invalid');
        if (active !== state) return;
        const selectedCover = coverPicker.selection;
        if (selectedCover && !saved.cleanupPending) {
          report(state, 'Video salvato. Caricamento della copertina…');
          try {
            saved = await request(binding, 'saveQuizVideoThumbnail', { ...selectedCover, expectedRevision: saved.revision }, controller.signal);
            if (!saved.thumbnailSaved || !saved.thumbnail?.url) throw new Error('thumbnail_invalid');
          } catch(error) {
            if(active !== state)return;
            renderVideoState(state, saved);
            thumbnailForm(state, saved, selectedCover, 'Video salvato. Copertina non confermata: ' + failMessage(error));
            return;
          }
        } else if(selectedCover && saved.cleanupPending) {
          state.pendingThumbnail = selectedCover;
          renderVideoState(state, saved, 'Video salvato. Completa la rimozione del vecchio file, poi aggiungi la copertina.');
          return;
        }
        renderVideoState(state, saved, saved.cleanupPending ? 'Nuovo video salvato. Completa la rimozione del vecchio file.' : (selectedCover ? 'Video e copertina salvati.' : (binding.options.theoryVideo ? 'Video salvato per questa lezione.' : 'Video salvato. Disponibile per la stessa domanda, risposta e figura.')));
        if(partTitle && !saved.cleanupPending)report(state,'Parte '+number+' salvata. Puoi aggiungere la prossima parte.');
        (state.controls.querySelector('.qv-part-add') || state.controls.querySelector('button'))?.focus();
      } catch (error) {
        if (active !== state) return;
        if (['video_upload_not_received', 'video_upload_expired', 'video_file_mismatch', 'video_file_invalid'].includes(error.message)) transfer = null;
        if (error.message === 'video_upload_incomplete' && transfer?.transport === 'relay') transfer.nextChunk = 0;
        const incomplete = transfer?.transport === 'relay' && transfer.nextChunk < Math.ceil(transfer.blob.size / transfer.chunkBytes);
        if(lessons&&error.message==='video_size_invalid')report(state,messages.video_series_size);
        else report(state, incomplete && !messages[error.message] ? messages.video_upload_incomplete : failMessage(error));
        save.textContent = incomplete ? 'Riprendi caricamento' : transfer ? 'Verifica salvataggio' : 'Riprova caricamento';
        if (archiveButton) archiveButton.disabled = false;
        editor?.disable(Boolean(transfer)); coverPicker.setDisabled(Boolean(transfer)); save.disabled = false; input.disabled = original.disabled = quality.disabled = Boolean(transfer); cancel.disabled = false;
        if (['video_changed', 'video_cleanup_required'].includes(error.message)) { cache.delete(cacheKey(binding)); save.disabled = true; }
      } finally { busy = false; if(addPart)addPart.disabled=false; }
    };
  }
  function createButton(options) {
    const button = node('button', '', 'quiz-video-button'); button.type = 'button'; button.hidden = true; button.innerHTML = icon + '<span>কুইজ ব্যাখ্যা</span>';
    button.setAttribute('aria-label', 'Spiegazione video');
    const binding = { button, options, epoch, controllers: new Set() }; bindings.add(binding);
    if (options.initialVideo) remember(binding, options.initialVideo);
    binding.click = () => { if (!button.hidden && active?.binding !== binding && current(binding)) void open(binding); }; button.addEventListener('click', binding.click);
    if (options.topicVideo) {
      button.setAttribute('aria-haspopup','dialog');
      if (options.indexed) {
        setTopicButton(binding, true, false);
        return button;
      }
      setTopicButton(binding, false, options.manageTopic);
      if (!options.manageTopic) queueMicrotask(async () => {
        if (!current(binding)) return;
        try {
          const result = await lookup(binding);
          if (current(binding)) setTopicButton(binding, result.available, false);
        } catch {
          if (!current(binding)) return;
          button.hidden = false; button.textContent = 'Riprova video';
          button.setAttribute('aria-label','Riprova video · ' + options.question.question);
        }
      });
      return button;
    }
    if (options.theoryVideo) {
      button.hidden=false; button.textContent='Video teoria';button.setAttribute('aria-label','Video teoria');
      if (options.onTheoryStatus) queueMicrotask(async () => {
        if (!current(binding)) return;
        try {
          const status = getCached(binding) || await lookup(binding);
          if (current(binding)) options.onTheoryStatus(status);
        } catch {
          if (current(binding)) options.onTheoryStatus(null);
        }
      });
      return button;
    }
    if (options.gallery === true) {
      button.hidden = false; button.textContent = '⋯ Gestisci'; button.setAttribute('aria-label', 'Apri video e opzioni di modifica');
      return button;
    }
    const update = async () => {
      if (!current(binding)) return;
      if (absentUntil.get(options.question) > Date.now()) return;
      try {
        const result = await lookup(binding);
        if (!current(binding)) return; remember(binding, result);
        const available = result.available === true && typeof result.url === 'string' && /^https?:\/\//.test(result.url);
        button.hidden = !available && !admin(binding);button.classList.toggle('quiz-video-available',available);
        button.innerHTML = (available ? icon : uploadIcon) + `<span>${available ? 'কুইজ ব্যাখ্যা' : 'Carica video'}</span>`;
        button.setAttribute('aria-label', available ? 'Spiegazione video' : 'Carica spiegazione video');
      } catch (_) { if (current(binding)) button.hidden = true; }
    };
    binding.observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { binding.observer.disconnect(); void update(); }
    });
    // The action is hidden until verified. Observe its visible host instead.
    queueMicrotask(() => { if (bindings.has(binding) && button.isConnected) binding.observer.observe(button.parentElement); });
    return button;
  }
  root.MagicBookPopup?.registerHistoryLayer(() => {
    if (pendingBack) { pendingBack = false; return true; }
    if (!active) return false;
    if (history.state?.quizVideo === active.historyId) return true;
    close({ fromHistory: true }); return true;
  });
  root.document?.addEventListener?.('visibilitychange', () => {
    if (!document.hidden || !active?.enhancedPlayer) return;
    // Leave the editor intact during file selection or an upload.
    const {binding,video}=active;
    video.pause();
    if (!binding.options.isPresenting?.() && (admin(binding) || binding.options.manageTopic || binding.options.gallery)) return;
    for (const controller of binding.controllers) controller.abort();
    close({restoreFocus:false});
  });
  root.addEventListener('pagehide', reset);
  root.addEventListener('magicbook:logout', reset);
  root.addEventListener('storage', () => { if ([...bindings].some(binding => !current(binding))) reset(); });
  root.addEventListener('magicbook:quiz-question-change', () => { close({ restoreFocus: false }); for (const binding of [...bindings]) { if (!current(binding)) destroyButton(binding.button); } });
  root.MagicQuizVideo = Object.freeze({ createButton, destroyButton, close, reset, directUpload, encodeChunk, applySheetIndex });
})(window);
