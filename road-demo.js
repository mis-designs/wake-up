// Both signed-in roles can open the lab. Only students get the periodic introduction.
const INTERVAL = 6 * 60 * 60 * 1000;
const DURATION = 30_000;
const home = document.getElementById('home');
let active, entry, pending, attempted, closingURL;
const waiting = new MutationObserver(() => { if (!blocked()) schedule(); });

function account() {
  const session = window.readStoredSession?.();
  if (!session?.phone || !['admin', 'user'].includes(session.role) ||
      localStorage.getItem('loggedIn') === 'false' || !window.isAccessTokenUsable?.()) return;
  const deviceId = window.getCurrentSessionDeviceId();
  if (!deviceId) return;
  let hash = 2166136261;
  for (const c of session.phone) hash = Math.imul(hash ^ c.codePointAt(0), 16777619);
  return { key: 'magicbook.road3d.v1.' + (hash >>> 0).toString(36),
    phone: session.phone, deviceId, admin: session.role === 'admin' };
}

function eligible(key) {
  try {
    const seen = Number(localStorage.getItem(key));
    return !seen || Date.now() - seen >= INTERVAL;
  } catch { return false; }
}

const onHome = () => home && !home.classList.contains('hidden') && location.pathname.replace(/\/$/, '') === '/home';
const blocked = () => window.hasVisibleBlockingPopup?.() ||
  document.querySelector('#magicWordGate:not(.hidden),dialog[open]:not(.road-view),[data-app-transition]') ||
  [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].some(node => node.getClientRects().length);

function mountEntry() {
  const host = (document.documentElement.classList.contains('android-webview') && home.querySelector('.native-home'))
    || document.getElementById('appHeader');
  if (!entry) {
    entry = document.createElement('button');
    entry.type = 'button';
    entry.id = 'road-studio';
    entry.setAttribute('aria-label', 'Apri La strada in 3D');
    entry.setAttribute('aria-haspopup', 'dialog');
    entry.innerHTML = `<svg viewBox="0 0 32 32" width="27" height="27" aria-hidden="true">
      <path fill="#40c69e" d="M16 2 29 9 16 16 3 9Z"/>
      <path fill="#12846c" d="M2 11 15 18V31L2 24Z"/>
      <path fill="#075345" d="M17 18 30 11V24L17 31Z"/>
      <path fill="none" stroke="white" stroke-width="2.3" d="m9 12 6-1c4-.7 1-4 8-5"/>
    </svg>3D`;
    entry.onclick = () => {
      const owner = account();
      if (!onHome() || !owner || blocked()) return;
      clearTimeout(pending);
      waiting.disconnect();
      if (active) enterStudio(active);
      else open(owner, true);
    };
  }
  if (host && entry.parentElement !== host) host.append(entry);
}

function schedule() {
  clearTimeout(pending);
  waiting.disconnect();
  const user = onHome() && account();
  if (active && (!user || user.key !== active.key || active.admin !== user.admin)) dismiss();
  if (!user) { entry?.remove(); attempted = null; return; }
  mountEntry();
  if (user.admin) return;
  if (active || attempted === user.key || document.hidden || !navigator.onLine || !eligible(user.key)
      || !window.WebGL2RenderingContext || !window.DecompressionStream) return;
  pending = setTimeout(() => {
    const current = account();
    if (!onHome() || document.hidden || active || !eligible(user.key) || current?.key !== user.key || current.admin) return;
    if (blocked()) {
      // Only watch for the existing welcome/word gates to finish while waiting.
      waiting.observe(document.documentElement, {subtree:true, childList:true, attributes:true,
        attributeFilter:['class', 'open', 'data-app-transition']});
      return;
    }
    attempted = user.key;
    open(current, false);
  }, 1100);
}

function dismiss() {
  const state = active;
  if (!state) return;
  active = null;
  state.controller.abort();
  clearTimeout(state.timeout);
  clearTimeout(state.tick);
  state.frame.remove();
  state.dialog.close();
  state.dialog.remove();
}

function show(state) {
  state.url = location.href;
  if (window.MagicBookPopup && !history.state?.road3d) {
    history.pushState({...history.state, road3d:true}, '', state.url);
  }
  state.dialog.showModal();
}

function close() {
  const back = active?.url === location.href && history.state?.road3d;
  dismiss();
  if (back) {
    closingURL = location.href;
    history.back();
  }
}

window.MagicBookPopup?.registerHistoryLayer(() => {
  if (closingURL) {
    const same = location.href === closingURL;
    closingURL = null;
    return same;
  }
  if (!active?.url) {
    if (history.state?.road3d) {
      const {road3d, ...rest} = history.state;
      history.replaceState(rest, '', location.href);
    }
    return false;
  }
  const same = active.url === location.href;
  dismiss();
  return same;
});

function finishIntro(state) {
  clearTimeout(state.tick);
  state.end = null;
  state.dialog.classList.add('road-finished');
  state.dialog.querySelector('.road-clock').hidden = true;
}

function count(state) {
  const left = state.end - Date.now();
  if (left <= 0) return finishIntro(state);
  const seconds = Math.ceil(left / 1000);
  state.dialog.querySelector('time').textContent = '0:' + String(seconds).padStart(2, '0');
  if (seconds < 30 && !document.hidden) state.frame.contentWindow.postMessage('pial-road:tick','*');
  state.tick = setTimeout(() => count(state), left - (seconds-1)*1000);
}

function enterStudio(state) {
  if (!state || state !== active || state.studio) return;
  const owner = account();
  if (!onHome() || owner?.key !== state.key || owner.admin !== state.admin) return dismiss();
  clearTimeout(state.tick);
  state.end = null;
  state.studio = true;
  const {dialog, frame} = state;
  dialog.inert = false;
  dialog.className = 'road-view road-lab' + (state.ready ? ' road-ready' : '');
  dialog.querySelector('header').innerHTML = studioHeading;
  dialog.querySelector('.road-intro').remove();
  // A direct tap during the initial fetch promotes the pending scene too.
  if (!state.url) show(state);
  if (state.ready) {
    frame.contentWindow.postMessage('pial-road:studio','*');
    frame.focus({preventScroll:true});
  }
}

function reveal(state) {
  if (state.ready) return;
  const current = account();
  if (!onHome() || current?.key !== state.key || current.admin !== state.admin) return dismiss();
  if (!state.studio) {
    if (blocked() || document.hidden || !eligible(state.key)) {
      close();
      attempted = null;
      schedule();
      return;
    }
    state.dialog.inert = false;
    show(state);
    state.end = Date.now() + DURATION;
    count(state);
  }
  if (!state.admin) {
    try {
      localStorage.setItem(state.key, String(Date.now()));
      attempted = null;
    } catch {}
  }
  if (state.studio && state.startedAsPreview) state.frame.contentWindow.postMessage('pial-road:studio','*');
  state.ready = true;
  clearTimeout(state.timeout);
  state.dialog.classList.add('road-ready');
  state.frame.focus({preventScroll:true});
}

function failure(state) {
  if (state !== active) return;
  if (!state.studio) return close();
  clearTimeout(state.timeout);
  state.controller.abort();
  state.frame.remove();
  state.dialog.classList.remove('road-ready');
  state.dialog.querySelector('.road-wait').innerHTML = `
    <p>La strada in 3D non si è aperta.<br>Verifica la connessione e il supporto 3D del browser.</p>
    <button type="button">Riprova</button>`;
  state.dialog.querySelector('.road-wait button').onclick = () => {
    dismiss();
    entry.click();
  };
}

const studioHeading = '<strong>La strada in 3D</strong><span lang="bn">রাস্তা চিনুন</span>';

async function open(user, studio) {
  if (active) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'road-view ' + (studio ? 'road-lab' : 'road-peek');
  dialog.setAttribute('aria-label', 'La strada in 3D');
  dialog.innerHTML = `
    <button class="road-exit" type="button" aria-label="Chiudi la strada in 3D">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6 18 18M6 18 18 6"/></svg>
    </button>
    <div class="road-wait"><div class="magic-loading-indicator magic-loading-indicator--panel" role="status">
      <span class="magic-loading-indicator__media" aria-hidden="true"><img class="magic-loading-indicator__image" loading="lazy" src="/icons/compact-v1/loading_headlight.webp" alt="" width="88" height="88"></span>
      <p class="magic-loading-indicator__label">Preparo la strada…</p>
    </div></div>
    ${studio ? `<header>${studioHeading}</header>` : `
      <header><span lang="bn">রাস্তা ঘুরে দেখুন</span><strong>La strada in 3D</strong></header>
      <div class="road-intro">
      <div class="road-hint" aria-hidden="true">
        <svg viewBox="0 0 120 64" width="120" height="64" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
          <path stroke-width="2" stroke-dasharray="2 6" d="M13 25Q60 5 107 25"/>
          <path stroke-width="2" d="m18 15-7 11 12 3m79-14 7 11-12 3"/>
          <g class="road-hand"><circle cx="54" cy="16" r="10" stroke="#90ffda" stroke-width="2"/>
            <path fill="white" stroke="#08362d" stroke-width="1.7" d="M50 38V17c0-6 8-6 8 0v12c1-5 8-4 8 1 1-4 7-3 7 2 4-2 7 0 7 5v4c0 6-4 11-6 15H54c-2-5-7-8-10-12l-6-8c-3-5 3-9 7-4z"/></g>
        </svg>
        <span><b lang="bn">স্পর্শ করে ঘোরান</b>Trascina per ruotare</span>
      </div>
      <div class="road-clock" role="timer" aria-label="Tempo rimanente">
        <i></i><time>0:30</time>
      </div>
      <button type="button" class="road-continue">
        <svg class="road-tile" width="56" height="52" viewBox="0 0 64 58" aria-hidden="true">
          <path fill="#11614e" d="M2 32 37 15 62 26v6L27 52 2 39Z"/>
          <path fill="#318668" d="M2 32 27 44v8L2 39Z"/>
          <path fill="#96cc68" d="M2 32 37 13 62 26 27 45Z"/>
          <path fill="#213d47" stroke="#fffbea" stroke-width="1.5" d="M8 35 43 16 56 23 21 42Z"/>
          <path fill="none" stroke="#fffbea" stroke-width="1.7" stroke-dasharray="6 4" d="M15 38 50 19"/>
          <path stroke="#694330" stroke-width="2" d="M14 28v-9m8 5V13m29 17V19"/>
          <path fill="#148258" d="M14 7Q3 26 14 25t0-18M22 1q-10 21 0 20t0-20M51 12q-10 17 0 15t0-15"/>
          <path fill="#07533f" d="M14 7v18q10 0 0-18M22 1v20q9 0 0-20M51 12v15q9 0 0-15"/>
        </svg>
        <span class="road-caption">Apri la strada 3D<span lang="bn">৩ডিতে রাস্তা দেখুন</span></span>
        <svg class="road-arrow" width="38" height="38" viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="20" fill="#073f36"/>
          <path d="M11 20h17m-7-7 7 7-7 7" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
      </div>`}
    <iframe title="La strada in 3D di Pial Sir" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe>`;
  const frame = dialog.querySelector('iframe');
  dialog.inert = !studio;
  frame.allow = 'fullscreen';
  const state = active = {...user, studio, startedAsPreview:!studio, dialog, frame, controller:new AbortController()};
  if (!studio) dialog.querySelector('.road-continue').onclick = () => enterStudio(state);
  const signal = state.controller.signal;
  dialog.querySelector('.road-exit').onclick = close;
  dialog.oncancel = event => { event.preventDefault(); close(); };
  document.body.append(dialog);
  if (studio) show(state);
  window.addEventListener('message', e => {
    if (e.source !== frame.contentWindow || e.origin !== 'null' || active !== state) return;
    if (e.data === 'pial-road:ready') reveal(state);
    if (e.data === 'pial-road:control') dialog.classList.add('road-touched');
    if (!state.studio && e.data?.type === 'pial-road:part') {
      const {it,bn} = e.data;
      dialog.classList.toggle('road-detail', Boolean(it));
      dialog.querySelector('header strong').textContent = it || 'La strada in 3D';
      dialog.querySelector('header span').textContent = bn || 'রাস্তা ঘুরে দেখুন';
    }
    if (e.data === 'pial-road:exit') close();
    if (e.data === 'pial-road:failed') failure(state);
  }, {signal});
  state.timeout = setTimeout(() => failure(state), 30000);
  try {
    const response = await fetch('/api/quiz', {
      method:'POST', cache:'no-store', signal, redirect:'error',
      headers:{'Content-Type':'application/json', Authorization:'Bearer ' + window.getCurrentAccessToken()},
      body:JSON.stringify({action:'getRoad3D', mode:studio?'studio':'preview', phone:user.phone, deviceId:user.deviceId})
    });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('text/plain')) throw new Error();
    const scene = await response.text();
    if (!signal.aborted) frame.srcdoc = scene;
  } catch { if (!signal.aborted) failure(state); }
}

const lifecycle = new MutationObserver(schedule);
lifecycle.observe(home, {attributes:true, attributeFilter:['class'], childList:true});
const roleBadge = document.getElementById('profileRoleBadge');
if (roleBadge) lifecycle.observe(roleBadge, {attributes:true, attributeFilter:['hidden','data-master']});
window.addEventListener('magicbook:home-route', schedule);
window.addEventListener('magicbook:logout', () => { dismiss(); entry?.remove(); clearTimeout(pending); waiting.disconnect(); });
window.addEventListener('pagehide', () => { dismiss(); clearTimeout(pending); waiting.disconnect(); });
window.addEventListener('pageshow', schedule);
window.addEventListener('online', schedule);
window.addEventListener('storage', e => {
  if (active && !active.studio && e.key === active.key && e.newValue) close();
  if (!e.key || ['user_session','session','loggedIn'].includes(e.key)) schedule();
});
document.addEventListener('visibilitychange', () => {
  if (active?.end && Date.now() >= active.end) finishIntro(active);
  schedule();
});
schedule();
