(() => {
  'use strict';
  const choice = 'magicbook.quizEnglish.demo.v1';
  let reading, noticeTimer, owner;

  // This is a tab-local UI preference only. The API independently authorizes
  // each selected batch with the signed access token and admin allow-list.
  function scope() {
    try {
      const session = JSON.parse(localStorage.getItem('user_session') || localStorage.getItem('session') || 'null');
      if (session?.role !== 'admin' || !session.phone || !session.deviceId || localStorage.getItem('loggedIn') === 'false') return '';
      return JSON.stringify([session.phone,session.deviceId,session.lastLogin || 0]);
    } catch { return ''; }
  }
  function enabled() {
    const account = scope();
    try { return Boolean(account) && sessionStorage.getItem(choice) === account; }
    catch { return false; }
  }
  function reset() {
    stop();
    try { sessionStorage.removeItem(choice); } catch {}
  }
  function notice(message) {
    let panel = document.getElementById('quiz-language-note');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'quiz-language-note';
      panel.setAttribute('role','status');
      document.body.append(panel);
    }
    panel.textContent = message;
    panel.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(()=>{panel.hidden=true;},4200);
  }
  function home() {
    const root = document.getElementById('home');
    if (!root) return;
    let button = document.getElementById('admin-quiz-language');
    if (!scope()) { button?.remove(); reset(); return; }
    if (!button) {
      button = document.createElement('button');
      button.id = 'admin-quiz-language';
      button.type = 'button';
      button.title = 'Anteprima dei quiz in inglese';
      button.setAttribute('aria-label','Quiz in inglese · Anteprima');
      button.innerHTML = '<span class="demo-en-code" lang="en">EN</span><span class="demo-en-title">Inglese</span><span class="demo-en-switch" aria-hidden="true"></span>';
      button.onclick = () => {
        const account = scope();
        if (!account) return home();
        if (enabled()) reset();
        else {
          try { sessionStorage.setItem(choice,account); }
          catch { notice('Impossibile salvare la scelta in questa scheda.'); return; }
        }
        home();
        notice(enabled() ? 'Anteprima in inglese attiva. Traduzioni automatiche non ufficiali.' : 'Quiz in italiano.');
      };
    }
    const native = document.documentElement.classList.contains('android-webview') && root.querySelector('.native-home');
    const host = native || document.getElementById('appHeader') || root;
    if (button.parentNode !== host) host.append(button);
    button.setAttribute('aria-pressed',String(enabled()));
  }
  function ask(query) {
    if (enabled()) query.set('quizLanguage','en');
  }
  function bind(rows) {
    if (!rows.some(row => row.question_en)) return;
    if (enabled()) { owner = scope(); return; }
    owner = '';
    for (const row of rows) delete row.question_en;
  }
  function protect() {
    if (owner && (!enabled() || scope()!==owner)) {
      stop();
      document.body.hidden = true;
      location.replace('/home');
    }
    if (document.getElementById('home')) home();
  }
  window.addEventListener('pageshow',protect);
  window.addEventListener('storage',event=>{
    if (!event.key || ['user_session','session','loggedIn'].includes(event.key)) protect();
  });
  window.addEventListener('pagehide',()=>{
    stop();
    clearTimeout(noticeTimer);
    document.getElementById('quiz-language-note')?.remove();
  });

  function original(container,row) {
    if (!container) return;
    container.querySelector('.demo-original')?.remove();
    if (!row?.question_en) return;
    const line = document.createElement('p');
    line.className = 'demo-original notranslate';
    line.lang = 'it';
    line.translate = false;
    const label = document.createElement('span');
    label.textContent = 'Italiano';
    line.append(label,document.createTextNode(row.question));
    const source = container.querySelector('#quiz-help-source');
    if (source) source.after(line);
    else container.prepend(line);
  }
  function present(row,button) {
    const en = Boolean(row.question_en);
    const text = document.getElementById('question');
    text.innerText = row.question_en || row.question;
    text.lang = en ? 'en' : 'it';
    document.documentElement.classList.toggle('quiz-english-mode',en);
    original(document.querySelector('.quiz-help-content'),row);
    if (button) button.setAttribute('aria-label',en ? 'Listen in English' : 'Ascolta in italiano');
    for (const [id,label] of [['vero',en?'True':'Vero'],['falso',en?'False':'Falso']]) {
      const control = document.getElementById(id);
      control.querySelector('.answer-label').textContent = label;
      control.setAttribute('aria-label',label);
      control.lang = en ? 'en' : 'it';
    }
    if (row.question_en === null) notice('Traduzione in verifica. Questa domanda resta in italiano.');
  }

  function stop(button) {
    if (!reading || (button && reading.button !== button)) return;
    const current = reading;
    reading = null;
    current.utterance.onstart = current.utterance.onend = current.utterance.onerror = null;
    clearTimeout(current.timer);
    window.speechSynthesis?.cancel();
  }
  function speak(row,button,done) {
    stop();
    const unavailable = () => {
      notice('Voce inglese non disponibile. Attiva una voce inglese sul dispositivo e riprova.');
      done(false);
    };
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance || !row.question_en) return unavailable();
    try {
      const voices = synth.getVoices();
      const english = voices.filter(v=>/^en([-_]|$)/i.test(v.lang));
      const voice = english.find(v=>v.localService && v.lang==='en-GB') ||
        english.find(v=>v.localService) || english.find(v=>v.lang==='en-GB') || english[0];
      if (voices.length && !voice) return unavailable();
      const utterance = new SpeechSynthesisUtterance(row.question_en);
      utterance.lang = voice?.lang || 'en-GB';
      if (voice) utterance.voice = voice;
      utterance.rate = 0.92;
      const current = reading = {button,utterance};
      const finish = ok => {
        if (reading !== current) return;
        clearTimeout(current.timer);
        reading = null;
        if (ok) done(true); else unavailable();
      };
      utterance.onend = ()=>finish(true);
      utterance.onerror = ()=>finish(false);
      current.timer = setTimeout(()=>{ if (reading === current) {stop(); unavailable();} },60000);
      button.classList.remove('is-loading');
      button.removeAttribute('aria-busy');
      button.classList.add('is-playing');
      synth.speak(utterance);
    } catch { stop(); unavailable(); }
  }
  // The quiz and study readers share this owner with English playback. Only
  // read an already displayed sentence when the authenticated speech call
  // failed at the provider. No second request or automatic language change.
  function speakOffline(error, language, text, button, done) {
    const synth = window.speechSynthesis;
    if (!error?.speechUnavailable || document.hidden || !synth?.getVoices ||
        !window.SpeechSynthesisUtterance || !button || !['it','bn'].includes(language) ||
        typeof text !== 'string' || !text.trim() || text.length > 500 ||
        (language === 'bn' && !/[\u0980-\u09ff]/u.test(text))) return false;
    let current;
    try {
      const voices = synth.getVoices().filter(v => v.localService === true &&
        v.lang?.split(/[-_]/)[0].toLowerCase() === language && !/\b(elsa|espeak|novelty)\b/i.test(v.name));
      const voice = voices.find(v => v.lang.replace('_','-').toLowerCase() ===
        (language === 'it' ? 'it-it' : 'bn-bd')) || voices[0];
      if (!voice) return false;
      stop();
      const u = new window.SpeechSynthesisUtterance(text);
      u.voice = voice; u.lang = voice.lang.replace('_','-'); u.rate = .93;
      current = reading = {button, utterance:u};
      const finish = ok => {
        if (reading !== current) return;
        clearTimeout(current.timer);
        reading = null;
        done(ok);
      };
      const timeout = () => { if (reading === current) {stop(button); done(false);} };
      u.onstart = () => {
        if (reading !== current) return;
        button.classList.remove('is-loading');
        button.removeAttribute('aria-busy');
        button.classList.add('is-playing');
        clearTimeout(current.timer);
        current.timer = setTimeout(timeout, 60000);
      };
      u.onend = () => finish(true);
      u.onerror = () => finish(false);
      current.timer = setTimeout(timeout, 3500);
      if (synth.paused) synth.resume();
      synth.speak(u);
      return true;
    } catch {
      if (current && reading === current) stop(button);
      return false;
    }
  }
  window.MagicQuizEnglish = Object.freeze({home,reset,enabled,ask,bind,original,present,speak,speakOffline,stop});
})();
