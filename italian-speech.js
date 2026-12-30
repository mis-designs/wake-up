// The same Italian reader is used for the word collections in both apps.
function chooseItalianVoice(synth, localOnly = false) {
  const available = synth?.getVoices?.() || [];
  const score = voice => {
    const locale = String(voice.lang || '').replaceAll('_','-').toLowerCase();
    const name = voice.name || '';
    // An English default, a novelty effect or the unstable legacy voice must not read study material.
    if (!/^it(?:-|$)/.test(locale) || /\b(?:elsa|espeak|novelty)\b/i.test(name)) return -1;
    if (localOnly && (voice.localService !== true || /\b(?:compact|compatta|legacy)\b/i.test(name))) return -1;
    if (window.navigator?.onLine === false && voice.localService === false) return -1;
    let rank = locale === 'it-it' ? 100 : locale === 'it' ? 60 : 20;
    if (/premium|natural|neural|enhanced|migliorata|naturale|wavenet/i.test(name)) rank += 30;
    if (/isabella|diego|alice|federica|giuseppe|paola|google italiano/i.test(name)) rank += 8;
    if (/compact|compatta|legacy/i.test(name)) rank -= 10;
    return rank + (voice.localService ? 1 : 0);
  };
  let best = null, rank = -1;
  for (const voice of available) {
    const next = score(voice);
    if (next > rank) { best = voice; rank = next; }
  }
  return best;
}

// One owner for network, player and local speech. A late callback must never
// start a different row or cancel another player's voice.
function createLessonPronunciation(service, denied) {
  const cache = new Map();
  const focus = window.MagicAudioFocus;
  let active;
  let deviceVoiceFailed = false;
  function release(job, resume=false) {
    if (active !== job) return;
    active = null;
    clearTimeout(job.timer);
    job.controller.abort();
    job.audio?.pause();
    if (job.url?.startsWith('blob:')) URL.revokeObjectURL(job.url);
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
    if (job.attemptedDevice) return fail(job);
    job.local = true;
    job.controller.abort();
    job.audio?.pause();
    if (job.url?.startsWith('blob:')) URL.revokeObjectURL(job.url);
    job.url = null;
    cache.delete(job.text);
    const synth = window.speechSynthesis;
    if (!synth?.getVoices || !window.SpeechSynthesisUtterance) return fail(job);
    job.controller = new AbortController();
    const speak = () => {
      if (active !== job || job.utterance) return;
      try {
        const voice = chooseItalianVoice(synth);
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
  // Only pronounce text already displayed by the protected lesson. Keep
  // bundled audio first, and never send the word to an online browser voice.
  function speakOnDevice(job, item) {
    let voice;
    const synth = window.speechSynthesis;
    if (deviceVoiceFailed || !item.speechToken || !window.SpeechSynthesisUtterance) return false;
    try {
      if (!service?.canSpeakLocally?.()) return false;
      voice = chooseItalianVoice(synth, true);
    } catch { return false; }
    if (!voice) return false;
    job.attemptedDevice = true;
    const retry = () => {
      if (active !== job || !job.utterance) return;
      const u = job.utterance;
      job.utterance = null;
      u.onstart = u.onerror = u.onend = null;
      clearTimeout(job.timer);
      synth.cancel();
      deviceVoiceFailed = true;
      if (job.started || document.hidden || !service.canSpeakLocally()) return fail(job);
      void requestVoice(job,item);
    };
    try {
      const u = job.utterance = new window.SpeechSynthesisUtterance(job.text);
      u.voice = voice; u.lang = voice.lang.replace('_','-'); u.rate = .93;
      u.onstart = () => { if (job.utterance === u) playing(job); };
      u.onend = () => { if (job.utterance === u) { job.utterance = null; release(job,true); } };
      u.onerror = retry;
      deadline(job,1800,retry);
      if (synth.paused) synth.resume();
      synth.speak(u);
      return true;
    } catch {
      if (job.utterance) { retry(); return true; }
      return false;
    }
  }
  function play(job, clip) {
    if (job !== active || job.local) return;
    const rejected = err => {
      if (job !== active || job.local) return;
      if (err?.name === 'NotAllowedError') fail(job,true);
      else fallback(job);
    };
    try {
      if (clip.bundled) {
        const bytes = Uint8Array.from(atob(clip.audio), c=>c.charCodeAt(0));
        job.url = URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));
      } else {
        job.url = service.audioUrl(clip.audio,clip.mimeType);
      }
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
    if (item.italianAudio) return play(job,{audio:item.italianAudio,bundled:true});
    const saved = cache.get(text);
    if (saved?.until > Date.now()) return play(job,saved);
    if (!service || !item.speechToken) return fallback(job);
    if (speakOnDevice(job,item)) return;
    return requestVoice(job,item);
  }
  async function requestVoice(job, item) {
    const {text} = job;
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
