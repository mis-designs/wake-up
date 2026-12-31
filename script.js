/***********************
 * CONFIG
 ***********************/
// numero whatsapp per rinnovo
const RENEW_WHATSAPP_NUMBER = "393663584525";
const RENEW_MESSAGE = "Ciao, vorrei rinnovare il mio accesso.";
const WHATSAPP_GROUP_CODE = "IMMZ6UaFfbWEseRttKpvQk";
const AUTH_API = "/api/auth";
const ADMIN_API = "/api/admin";
const PROMO_STATUS_API = "/api/promo-status";
// Temporary public switch: set this single value to true to restore Promo Code access.
const PROMO_LOGIN_ENABLED = false;
const APP_TITLE = "MagicBook";
const PROMO_CAMPAIGN_DURATION_MS = 3 * 24 * 60 * 60 * 1000;
const FREE_TRIAL_CHAPTERS = Object.freeze([1, 3]);
const FREE_TRIAL_CHAPTER_SET = new Set(FREE_TRIAL_CHAPTERS);
const FREE_TRIAL_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const FREE_TRIAL_POLICY_VERSION = "chapters-1-3-audio-preview-v2";
let applyingRouteFromHistory = false;

function isFreeTrialChapter(chapter) {
  return FREE_TRIAL_CHAPTER_SET.has(Number(chapter));
}

function openExternalUrl(url) {
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (opened) opened.opener = null;
  return opened;
}

function normalizeRoutePath(path = (window.MagicRoutes?.current() || window.location).pathname) {
  return String(path || "/").replace(/\/+$/, "") || "/";
}

function getChapterPath(chapter) {
  return `/magic-book/capitolo-${String(chapter).padStart(2, "0")}`;
}

function getQuizPath(params = {}) {
  if (params.mode === "exam80") return "/quiz/esame-80";
  if (params.mode === "exam30") return "/quiz/esame-30";
  if (params.chapters) {
    const chapters = String(params.chapters);
    if (/^\d+$/.test(chapters)) return `/quiz/capitolo-${chapters.padStart(2, "0")}`;
    return `/quiz/multi?chapters=${encodeURIComponent(chapters)}`;
  }
  return "/quiz";
}

function getAppRoute(state = {}) {
  if (state.screen === "welcome") return "/";
  if (state.screen === "login") return "/login";
  if (state.screen === "join") return "/join";
  if (state.screen === "about") return "/about";
  if (state.screen === "trialHub") return "/prova-gratis";
  if (state.screen === "home") return "/home";
  if (state.screen === "success") return "/success-book";
  if (state.screen === "viewer" && state.book === "successbook") return "/success-book/capitolo-" + String(state.chapter).padStart(2, "0");
  if (state.screen === "chapters") return "/magic-book";
  if (state.screen === "quizMode") return "/scegli-quiz";
  if (state.screen === "examMode") return "/scegli-exam";
  if (state.screen === "dictionary") return "/dizionario";
  if (state.screen === "statistics") return "/statistiche";
  if (state.screen === "errors") return "/errori";
  if (state.screen === "admin") return "/admin";
  if (state.screen === "exam") return "/magic-book/esame-pdf";
  if (state.screen === "viewer" && state.chapter) return getChapterPath(state.chapter);
  return "/home";
}

function getRouteTitle(state = {}) {
  if (state.screen === "welcome") return "Magic Patente";
  if (state.screen === "login") return `${APP_TITLE} | Accesso`;
  if (state.screen === "join") return `${APP_TITLE} | Pacchetti`;
  if (state.screen === "about") return `${APP_TITLE} | About`;
  if (state.screen === "home") return `${APP_TITLE} | Home`;
  if (state.screen === "success") return "Success Book | Capitoli";
  if (state.screen === "viewer" && state.book === "successbook") return "Success Book | Capitolo " + state.chapter;
  if (state.screen === "chapters") return `${APP_TITLE} | Capitoli`;
  if (state.screen === "quizMode") return `${APP_TITLE} | Scegli il quiz`;
  if (state.screen === "examMode") return `${APP_TITLE} | Scegli Exam`;
  if (state.screen === "dictionary") return `${APP_TITLE} | Dizionario`;
  if (state.screen === "statistics") return `${APP_TITLE} | Statistiche`;
  if (state.screen === "errors") return `${APP_TITLE} | Errori`;
  if (state.screen === "admin") return `${APP_TITLE} | Admin`;
  if (state.screen === "exam") return `${APP_TITLE} | Esame PDF`;
  if (state.screen === "viewer" && state.chapter) return `${APP_TITLE} | Capitolo ${state.chapter}`;
  return APP_TITLE;
}

function setAppRoute(state = {}, options = {}) {
  document.title = getRouteTitle(state);
  if (applyingRouteFromHistory) return;

  const path = getAppRoute(state);
  const current = normalizeRoutePath();
  if (current === path) return;

  const method = options.replace ? "replaceState" : "pushState";
  window.history[method](state, "", path);
}

// One app-level transition may own navigation at a time. This prevents two
// near-simultaneous taps from opening competing screens or delayed routes.
const appActionGate = (() => {
  let activeToken = null;
  let releaseTimer = 0;

  function paintState() {
    const root = document.documentElement;
    if (activeToken) root.dataset.appTransition = activeToken.name;
    else delete root.dataset.appTransition;

    if (document.body) {
      if (activeToken) document.body.setAttribute("aria-busy", "true");
      else document.body.removeAttribute("aria-busy");
    }
  }

  function begin(name) {
    if (activeToken) return null;
    activeToken = { id: Symbol(name), name: String(name || "navigation") };
    paintState();
    return activeToken;
  }

  function release(token) {
    if (!token || token !== activeToken) return false;
    if (releaseTimer) window.clearTimeout(releaseTimer);
    releaseTimer = 0;
    activeToken = null;
    paintState();
    return true;
  }

  function releaseAfter(token, delay = 280) {
    if (!token || token !== activeToken) return;
    if (releaseTimer) window.clearTimeout(releaseTimer);
    releaseTimer = window.setTimeout(() => release(token), Math.max(0, Number(delay) || 0));
  }

  function run(name, work, { holdMs = 280, bypass = false } = {}) {
    if (bypass) {
      work(null);
      return true;
    }
    const token = begin(name);
    if (!token) return false;
    try {
      work(token);
    } catch (error) {
      release(token);
      throw error;
    }
    releaseAfter(token, holdMs);
    return true;
  }

  function cancel() {
    if (releaseTimer) window.clearTimeout(releaseTimer);
    releaseTimer = 0;
    activeToken = null;
    paintState();
  }

  return {
    begin,
    cancel,
    isBusy: () => Boolean(activeToken),
    isCurrent: token => Boolean(token && token === activeToken),
    release,
    releaseAfter,
    run
  };
})();

function runExclusiveAppAction(name, work, options = {}) {
  return appActionGate.run(name, work, {
    holdMs: options.holdMs,
    bypass: options.bypass === true || applyingRouteFromHistory
  });
}

function scheduleExclusiveAppNavigation(name, beforeNavigate, navigate, delay = 460) {
  const token = appActionGate.begin(name);
  if (!token) return false;
  try {
    beforeNavigate?.();
  } catch (error) {
    appActionGate.release(token);
    throw error;
  }

  window.setTimeout(async () => {
    if (!appActionGate.isCurrent(token)) return;
    try {
      await navigate();
    } catch (error) {
      console.error(`Navigation action failed: ${name}`, error);
    } finally {
      appActionGate.release(token);
    }
  }, delay);
  return true;
}

function getRouteStateFromLocation() {
  const path = normalizeRoutePath();
  if (window.MagicBookModeScreens || window.document?.documentElement?.classList.contains("android-webview")) {
    if (path === "/scegli-quiz") return { screen: "quizMode" };
    if (path === "/scegli-exam") return { screen: "examMode" };
  }
  if (path === "/prova-gratis" || /^\/prova-gratis\/libro-(1|3)$/.test(path)) {
    return { screen: "welcome" };
  }
  if (path === "/success-book") return { screen: "success" };
  const success = path.match(/^\/success-book\/capitolo-(\d{1,2})$/);
  if (success) {
    const chapter = Number(success[1]);
    return chapter > 0 && chapter <= 18 ? {screen: "viewer", book: "successbook", chapter} : {screen: "success"};
  }
  const chapterMatch = path.match(/^\/magic-book\/capitolo-(\d{1,2})$/);
  if (chapterMatch) {
    return { screen: "viewer", chapter: clampChapter(Number(chapterMatch[1])) };
  }
  if (path === "/magic-book/esame-pdf") return { screen: "exam" };
  if (path === "/magic-book" || path === "/capitoli") return { screen: "chapters" };
  if (path === "/dizionario") return { screen: "dictionary" };
  if (path === "/statistiche") return { screen: "statistics" };
  if (path === "/errori") return { screen: "errors" };
  if (path === "/admin") return { screen: "admin" };
  if (path === "/login") return { screen: "login" };
  if (path === "/join") return { screen: "join" };
  if (path === "/about") return { screen: "about" };
  if (path === "/home") return { screen: "home" };
  return { screen: "welcome" };
}

function openRouteState(state = getRouteStateFromLocation()) {
  // Browser Back/Forward always wins over a pending delayed tap.
  appActionGate.cancel();
  window.MagicBookModeScreens?.reset();
  const publicScreens = ["welcome", "login", "about"];
  const requestedState = publicScreens.includes(state.screen)
    ? { screen: "home" }
    : state;
  const nextState = requestedState.screen === "admin" && !isCurrentSessionAdmin()
    ? { screen: "home" }
    : requestedState;

  applyingRouteFromHistory = true;
  try {
    if (nextState.screen === "trialHub") {
      startGuestTrial({ replace: true });
    } else if (nextState.screen === "trialBook") {
      startGuestTrial({ replace: true, openChapter: nextState.chapter });
    } else if (nextState.screen === "join") {
      showJoinScreen({ replace: true });
    } else if (nextState.screen === "admin") {
      showAdminPanel();
    } else if (nextState.screen === "success") {
      showSuccessBook();
    } else if (nextState.screen === "chapters") {
      showChapters();
    } else if (nextState.screen === "quizMode") {
      openQuizModeScreen();
    } else if (nextState.screen === "examMode") {
      openExam();
    } else if (nextState.screen === "dictionary") {
      showMagicDictionary({ replace: true });
    } else if (nextState.screen === "statistics") {
      showLearningStatistics({ replace: true });
    } else if (nextState.screen === "errors") {
      showLearningErrors({ replace: true });
    } else if (nextState.screen === "viewer") {
      openMagicBookPages({ type: "chapter", chapter: nextState.chapter, book: nextState.book });
    } else if (nextState.screen === "exam") {
      openMagicBookPages({ type: "exam" });
    } else {
      showHome();
    }
  } finally {
    applyingRouteFromHistory = false;
  }
  setAppRoute(nextState, { replace: true });
  if (nextState.screen === 'home' && window.MagicRoutes) {
    const path = location.pathname;
    if (path === '/profilo') {
      window.MagicFeatures.optional("profile", () => {
        if (location.pathname === "/profilo" && currentScreen === "home") window.MagicMemberProfile?.open(true);
      });
    }
    window.dispatchEvent(new Event('magicbook:home-route'));
  }
}

/***********************
 * STORAGE ROBUSTO
 ***********************/
const Storage = (() => {
  let mem = {};

  function canUse(s) {
    try {
      const k = "__t";
      s.setItem(k, "1");
      s.removeItem(k);
      return true;
    } catch {
      return false;
    }
  }

  let ls = null;
  try { if (canUse(window.localStorage)) ls = window.localStorage; } catch { /* blocked storage */ }

  return {
    get(key) {
      if (ls) return ls.getItem(key);
      return Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : null;
    },
    set(key, val) {
      const v = String(val);
      if (ls) { ls.setItem(key, v); return "local"; }
      mem[key] = v;
      return "memory";
    },
    remove(key) {
      if (ls) ls.removeItem(key);
      delete mem[key];
    },
    mode() {
      if (ls) return "local";
      return "memory";
    }
  };
})();

const KEYS = {
  deviceId: "deviceId",
  loggedIn: "loggedIn",
  phone: "phone",
  expiry: "expiry",
  accessToken: "accessToken",
  accessTokenExpiresAt: "accessTokenExpiresAt",
  quizSessionToken: "quizSessionToken",
  quizSessionTokenExpiresAt: "quizSessionTokenExpiresAt",
  session: "user_session",
  legacySession: "session",
  renewPopupLastShown: "renewPopupLastShown",
  renewPopupDailyState: "renewPopupDailyState"
};

const CLIENT_AUTH_RESET_VERSION = "2026-04-device-reset-1";
const CLIENT_AUTH_RESET_KEY = "client_auth_reset_version";
const ACCESS_TOKEN_REFRESH_SKEW_MS = 60 * 1000;
const ACCESS_VALIDATION_INTERVAL_MS = 5 * 60 * 1000;
const OTP_COOLDOWN_SECONDS = 120;
let accessValidationTimer = null;
let accessValidationPromise = null;
let pendingOtpLogin = null;
let otpResendTimer = null;
let otpRetryAtMs = 0;
let otpResendLoading = false;
let adminPasswordRequired = false;
let pendingPromoLoginCode = "";

function getClientAuthResetVersion() {
  try {
    return localStorage.getItem(CLIENT_AUTH_RESET_KEY);
  } catch {
    return Storage.get(CLIENT_AUTH_RESET_KEY);
  }
}

function setClientAuthResetVersion(version) {
  try {
    localStorage.setItem(CLIENT_AUTH_RESET_KEY, version);
  } catch {
    // Storage fallback keeps the app usable in restricted/private contexts.
  }
  Storage.set(CLIENT_AUTH_RESET_KEY, version);
}

async function forceGlobalAuthResetIfNeeded() {
  const current = getClientAuthResetVersion();

  if (current === CLIENT_AUTH_RESET_VERSION) return false;

  await clearSessionDataForGlobalReset();

  setClientAuthResetVersion(CLIENT_AUTH_RESET_VERSION);

  return true;
}

function readStoredSession() {
  const rawSessionValues = [Storage.get(KEYS.session), Storage.get(KEYS.legacySession)].filter(Boolean);

  for (const raw of rawSessionValues) {
    try {
      const session = JSON.parse(raw);
      if (session?.phone) return session;
    } catch (err) {
      console.warn("Sessione salvata non leggibile, continuo senza logout automatico");
    }
  }

  return null;
}

function persistSession(phone, data = {}) {
  if (!phone) return;

  const stored = readStoredSession();
  const existing = stored?.phone === phone ? stored : {};
  const session = {
    ...existing,
    phone,
    deviceId: data.deviceId || existing.deviceId || Storage.get(KEYS.deviceId) || getDeviceId(),
    loggedIn: true,
    accessToken: data.accessToken || existing.accessToken || Storage.get(KEYS.accessToken) || "",
    accessTokenExpiresAt: data.accessTokenExpiresAt || existing.accessTokenExpiresAt || Number(Storage.get(KEYS.accessTokenExpiresAt) || 0),
    role: data.role || existing.role || "user",
    lastLogin: data.lastLogin || existing.lastLogin || Date.now(),
    lastValid: data.lastValid || existing.lastValid || Date.now()
  };

  // null explicitly means unlimited. An omitted value is not a new subscription.
  if (data.expiry !== undefined) session.expiry = data.expiry;

  Storage.set(KEYS.session, JSON.stringify(session));
  Storage.set(KEYS.loggedIn, "true");
  Storage.set(KEYS.phone, phone);
  Storage.set(KEYS.deviceId, session.deviceId);
  if (session.accessToken) Storage.set(KEYS.accessToken, session.accessToken);
  if (session.accessTokenExpiresAt) Storage.set(KEYS.accessTokenExpiresAt, session.accessTokenExpiresAt);
  if (session.expiry) Storage.set(KEYS.expiry, session.expiry);
  else Storage.remove(KEYS.expiry);
  window.MagicMemberProfile?.sync();
  window.AccountRole?.render(document.getElementById("profileRoleBadge"), session.accessToken);
  window.MagicFeatures?.admin();
}

function restoreSession(session) {
  if (!session?.phone) return false;
  persistSession(session.phone, {
    deviceId: session.deviceId,
    expiry: session.expiry,
    role: session.role,
    accessToken: session.accessToken,
    accessTokenExpiresAt: session.accessTokenExpiresAt,
    lastValid: session.lastValid || Date.now()
  });
  return true;
}

/***********************
 * NORMALIZZA TELEFONO
 ***********************/
function normalizePhone(input) {
  let s = String(input || "").trim();
  s = s.replace(/\s+/g, "");
  s = s.replace(/^\+/, "");
  s = s.replace(/\D+/g, "");
  if (!s) return "";
  if (s.startsWith("00")) s = s.slice(2);
  if (!s.startsWith("39")) s = "39" + s;
  return s;
}

/***********************
 * DEVICE ID
 ***********************/
const DEVICE_DB_NAME = "magicph_device";
const DEVICE_STORE_NAME = "kv";
let cachedDeviceId = null;
let deviceIdResolutionPromise = null;
const DEVICE_STORAGE_TIMEOUT_MS = 1500;

function isValidStoredDeviceId(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function createDeviceId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "dev_" + Date.now() + "_" + Math.random().toString(36).slice(2, 12);
}

function getDeviceCookie() {
  let cookies;
  try { cookies = document.cookie; } catch { return null; }
  if (!cookies) return null;
  const name = encodeURIComponent(KEYS.deviceId) + "=";
  const match = cookies
    .split(";")
    .map(part => part.trim())
    .find(part => part.startsWith(name));

  if (!match) return null;

  try {
    return decodeURIComponent(match.slice(name.length));
  } catch {
    return null;
  }
}

function setDeviceCookie(id) {
  if (typeof document === "undefined" || !isValidStoredDeviceId(id)) return;
  try {
    document.cookie = `${encodeURIComponent(KEYS.deviceId)}=${encodeURIComponent(id)}; Max-Age=31536000; Path=/; SameSite=Lax`;
  } catch { /* Some embedded browsers block cookie access. */ }
}

function openDeviceDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("indexeddb_unavailable"));
      return;
    }

    let settled = false;
    let request;
    const fail = error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error || new Error("indexeddb_error"));
    };
    const timer = setTimeout(() => fail(new Error("indexeddb_timeout")), DEVICE_STORAGE_TIMEOUT_MS);
    try { request = indexedDB.open(DEVICE_DB_NAME, 1); }
    catch (error) { fail(error); return; }

    request.onupgradeneeded = () => {
      if (settled) { request.transaction?.abort(); return; }
      const db = request.result;
      if (!db.objectStoreNames.contains(DEVICE_STORE_NAME)) {
        db.createObjectStore(DEVICE_STORE_NAME);
      }
    };

    request.onsuccess = () => {
      if (settled) { request.result?.close(); return; }
      settled = true;
      clearTimeout(timer);
      resolve(request.result);
    };
    request.onerror = () => fail(request.error);
    request.onblocked = () => fail(new Error("indexeddb_blocked"));
  });
}

function runDeviceTransaction(db, mode, operation) {
  return new Promise((resolve, reject) => {
    let transaction, settled = false, value;
    const finish = error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(value);
    };
    const timer = setTimeout(() => {
      finish(new Error("indexeddb_timeout"));
      try { transaction?.abort(); } catch { /* Already completed. */ }
    }, DEVICE_STORAGE_TIMEOUT_MS);
    try {
      transaction = db.transaction(DEVICE_STORE_NAME, mode);
      const request = operation(transaction.objectStore(DEVICE_STORE_NAME));
      request.onsuccess = () => { value = request.result; };
      request.onerror = () => finish(request.error || new Error("indexeddb_error"));
      transaction.oncomplete = () => finish();
      transaction.onerror = transaction.onabort = () => finish(transaction.error || new Error("indexeddb_error"));
    } catch (error) { finish(error); }
  });
}

async function getIndexedDbDeviceId() {
  let db = null;
  try {
    db = await openDeviceDb();
    return await runDeviceTransaction(db, "readonly", store => store.get(KEYS.deviceId)) || null;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

async function setIndexedDbDeviceId(id) {
  let db = null;
  try {
    db = await openDeviceDb();
    await runDeviceTransaction(db, "readwrite", store => store.put(id, KEYS.deviceId));
  } catch {
    // IndexedDB is a best-effort persistence layer.
  } finally {
    db?.close();
  }
}

async function clearIndexedDbDeviceId() {
  let db = null;
  try {
    db = await openDeviceDb();
    await runDeviceTransaction(db, "readwrite", store => store.delete(KEYS.deviceId));
  } catch {
    // IndexedDB is a best-effort persistence layer.
  } finally {
    db?.close();
  }
}

function clearDeviceCookie() {
  if (typeof document === "undefined") return;
  try {
    document.cookie = `${encodeURIComponent(KEYS.deviceId)}=; Max-Age=0; Path=/; SameSite=Lax`;
    document.cookie = `${encodeURIComponent(KEYS.deviceId)}=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/; SameSite=Lax`;
  } catch { /* Cookies can be unavailable in private mode. */ }
}

async function clearSessionDataForGlobalReset() {
  // This forced admin reset is the only client-side cleanup allowed to delete deviceId.
  if (accessValidationTimer) {
    clearTimeout(accessValidationTimer);
    accessValidationTimer = null;
  }

  [
    KEYS.deviceId,
    KEYS.loggedIn,
    KEYS.phone,
    KEYS.expiry,
    KEYS.session,
    KEYS.legacySession,
    KEYS.accessToken,
    KEYS.accessTokenExpiresAt,
    KEYS.quizSessionToken,
    KEYS.quizSessionTokenExpiresAt,
    KEYS.renewPopupLastShown,
    KEYS.renewPopupDailyState,
  ].forEach(key => Storage.remove(key));

  try {
    [
      "deviceId",
      "loggedIn",
      "phone",
      "expiry",
      "user_session",
      "session",
      "accessToken",
      "accessTokenExpiresAt",
      "quizSessionToken",
      "quizSessionTokenExpiresAt",
      "renewPopupLastShown",
      "renewPopupDailyState",
    ].forEach(key => localStorage.removeItem(key));
  } catch (err) {
    console.warn("Pulizia reset globale localStorage non disponibile");
  }

  cachedDeviceId = null;
  clearDeviceCookie();
  await clearIndexedDbDeviceId();
}

function syncDeviceId(id) {
  if (!isValidStoredDeviceId(id)) return;
  cachedDeviceId = id;
  Storage.set(KEYS.deviceId, id);
  setDeviceCookie(id);
  setIndexedDbDeviceId(id);
}

async function getRobustDeviceId() {
  const candidates = [
    cachedDeviceId,
    Storage.get(KEYS.deviceId),
    getDeviceCookie(),
    readStoredSession()?.deviceId
  ];

  const existing = candidates.find(isValidStoredDeviceId);
  if (existing) {
    syncDeviceId(existing);
    return existing;
  }
  if (!deviceIdResolutionPromise) {
    deviceIdResolutionPromise = (async () => {
      const stored = await getIndexedDbDeviceId();
      const id = [cachedDeviceId, Storage.get(KEYS.deviceId), getDeviceCookie(),
        readStoredSession()?.deviceId, stored].find(isValidStoredDeviceId) || createDeviceId();
      syncDeviceId(id);
      return id;
    })();
  }
  const pending = deviceIdResolutionPromise;
  try { return await pending; }
  finally { if (deviceIdResolutionPromise === pending) deviceIdResolutionPromise = null; }
}

function getDeviceId() {
  const id = [
    cachedDeviceId,
    Storage.get(KEYS.deviceId),
    getDeviceCookie(),
    readStoredSession()?.deviceId
  ].find(isValidStoredDeviceId) || createDeviceId();

  syncDeviceId(id);
  return id;
}

/***********************
 * AUTO LOGIN
 ***********************/
// Mount the paired Home actions independently of the optional video editor.
function createReelsEntry() {
  const home = document.getElementById('home');
  const pial = document.getElementById('webClassButton');
  const badge = document.getElementById('profileRoleBadge');
  const native = document.documentElement.classList.contains('android-webview');
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'magicReelsButton';
  button.setAttribute('aria-haspopup','dialog');
  button.innerHTML = '<span class="mr-home-copy"><strong>Magic Reels</strong><small lang="bn">অধ্যায়ভিত্তিক ভিডিও</small></span>' +
    '<span class="mr-stack" aria-hidden="true"><i></i><i></i><i></i><b><svg viewBox="0 0 24 24"><path d="M6 4Q6 2 8 3L21 11Q22.5 12 21 13L8 21Q6 22 6 20Z"/></svg></b></span>';
  const caption = '<span class="pial-bg" aria-hidden="true"></span><span class="mr-home-copy"><strong>Pial Sir Class</strong><small lang="bn">বাংলায় ক্লাস</small></span>';
  let owner, viewer, pending, sheet;
  function principal() {
    if (document.body.classList.contains('guest-trial-mode')) return '';
    return window.AccountRole?.status(readStoredSession()?.accessToken)?.studyPrincipal || '';
  }
  function sync() {
    const next = principal();
    if (owner !== next) { viewer?.reset(); owner = next; }
    if (!next) {
      home.querySelector('.mr-native')?.remove();
      button.remove();
      pial.classList.remove('mr-half');
      pial.querySelectorAll('.mr-home-copy,.pial-bg').forEach(n=>n.remove());
      return;
    }
    if (native) {
      const area = home.querySelector('.native-home');
      if (!area || area.contains(button)) return;
      const pair = document.createElement('nav');
      pair.className = 'mr-native';
      if (!area.querySelector('.vivid-video')) {
        const link = document.createElement('a');
        link.className = 'mr-half'; link.href = '/video'; link.innerHTML = caption;
        pair.append(link);
      }
      pair.append(button);
      area.append(pair);
    } else if (home.contains(pial)) {
      if (!pial.classList.contains('mr-half')) {
        pial.classList.add('mr-half');
        pial.insertAdjacentHTML('beforeend',caption);
      }
      if (pial.nextElementSibling !== button) pial.after(button);
    } else button.remove();
  }
  function styles() {
    if (!sheet) sheet = new Promise((resolve,reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet'; link.href = '/magic-reels.css?v=1';
      link.onload = resolve;
      link.onerror = () => { link.remove(); sheet = null; reject(Error('styles')); };
      document.head.append(link);
    });
    return sheet;
  }
  button.addEventListener('click',async () => {
    if (pending || !owner || owner !== principal()) return;
    const id = owner;
    pending = true;
    button.setAttribute('aria-busy','true');
    const label = button.querySelector('strong');
    label.textContent = 'Apertura…';
    try {
      [viewer] = await Promise.all([import('/magic-reels.mjs?v=2-admin&lite=1'), styles()]);
      if (owner !== id || principal() !== id || !button.getClientRects().length || document.hidden) return;
      viewer.open(button,id,principal);
      label.textContent = 'Magic Reels';
    } catch { label.textContent = 'Riprova'; }
    finally {
      pending = false;
      button.removeAttribute('aria-busy');
      if (label.textContent === 'Apertura…') label.textContent = 'Magic Reels';
    }
  });
  const watch = new MutationObserver(sync);
  watch.observe(badge,{attributes:true,attributeFilter:['hidden','data-master'],childList:true});
  watch.observe(document.body,{attributes:true,attributeFilter:['class']});
  watch.observe(home,{childList:true,subtree:true});
  window.addEventListener('magicbook:logout',()=>{ owner = ''; viewer?.reset(); button.remove(); });
  window.addEventListener('pageshow',sync);
  window.addEventListener('storage',sync);
  return sync;
}

// Scripts in the section templates are inert. Only load a section once it is used.
// Keep independent resources independent: a delayed admin module cannot block login.
window.MagicFeatures = (() => {
  const assets = new Map();
  const native = document.documentElement.classList.contains("android-webview");
  let prepared = false;
  let generation = 0;

  function resource(source, slot) {
    const script = source.tagName === "SCRIPT";
    const url = new URL(source.getAttribute(script ? "src" : "href"), document.baseURI);
    if (url.origin !== location.origin) return Promise.reject(new Error("invalid_section"));
    const key = url.href;
    if (assets.has(key)) return assets.get(key);
    const task = new Promise((resolve, reject) => {
      const node = document.createElement(script ? "script" : "link");
      if (script) {
        if (source.type === "module") node.type = "module";
        node.src = key;
      } else {
        node.rel = "stylesheet";
        node.href = key;
      }
      node.onload = resolve;
      node.onerror = () => {
        assets.delete(key);
        node.remove();
        reject(new Error("section_unavailable"));
      };
      if (slot) slot.before(node);
      else document.head.appendChild(node);
    });
    assets.set(key, task);
    return task;
  }

  function styles(name) {
    return Array.from(document.querySelectorAll('template[data-part-style="' + name + '"]'),
      slot => resource(slot.content.firstElementChild, slot));
  }

  function load(name) {
    const template = document.getElementById("part-" + name);
    if (!template) return Promise.reject(new Error("missing_section"));
    const fragment = template.content;
    // Activate styles in document order, regardless of which section opens first.
    const sheets = styles(name);
    const prerequisite = template.dataset.after ? load(template.dataset.after) : Promise.resolve();
    // Keep dependencies in order within this group only.
    const scripts = Array.from(fragment.querySelectorAll("script"))
      .reduce((previous, node) => previous.then(() => resource(node)), prerequisite);
    return Promise.all([...sheets, scripts]);
  }

  function optional(name, done) {
    void load(name).then(done).catch(() => {
      if (name === "android" || name === "web") prepared = false;
      // The requested screen is still usable without its enhancements.
    });
  }

  function cancel() { generation++; }

  const wideShelf = window.matchMedia?.("(min-width: 821px)");
  // Only request the flat cover if this is the shelf that stayed on screen.
  function loadPhoneCover() {
    const cover = document.querySelector("#home .phone-books .phone-quiz-cover[data-src]:not([src])");
    if (cover) cover.src = cover.dataset.src;
  }
  window.addEventListener("magicbook:library-preview", () => {
    if (!native && currentScreen === "home") loadPhoneCover();
  });
  wideShelf?.addEventListener?.("change", () => {
    if (!native && currentScreen === "home" && wideShelf?.matches && !document.documentElement.hasAttribute("data-library-preview")) present("home");
  });

  function present(screen) {
    // Request just the layout dependencies of the current view. Resource promises
    // are shared with optional(), including while a stylesheet is still in flight.
    const groups = {
      welcome: ["welcome"], join: ["welcome"], about: ["welcome"], login: ["welcome"],
      home: ["home","members",native ? "android" : "web","english"],
      success: ["success"],
      chapters: ["members",native ? "android" : "web"],
      quizMode: [native ? "android" : "web"], examMode: native ? ["android"] : [],
      admin: ["admin","tools"], dictionary: ["dictionary"], statistics: ["progress"], errors: ["progress"]
    };
    const dependencies = [...(groups[screen] || [])];
    if (native) dependencies.push("skin");
    if (screen === "home" && location.pathname === "/admin/video" &&
        window.AccountRole?.status(getCurrentAccessToken())?.master) dependencies.push("gallery");
    window.MagicPaint?.show(screen, () => {
      const tasks = dependencies.flatMap(name => styles(name));
      if (screen === "home" && window.AccountRole?.status(getCurrentAccessToken())?.studyPrincipal) {
        tasks.push(syncReels());
      }
      if (screen === "home" && !native) {
        tasks.push(load("web"));
        if (wideShelf?.matches) tasks.push(load("library").then(loadPhoneCover));
        else loadPhoneCover();
      }
      if (screen === "quizMode" || (native && screen === "examMode")) {
        tasks.push(load(native ? "android" : "web"));
      }
      return Promise.all(tasks);
    });
  }

  function open(name, display) {
    cancel();
    const id = generation;
    window.MagicPaint.show(name, async () => {
      await load(name);
      if (generation === id) display();
    });
  }

  let reels;
  async function syncReels() {
    // Validation may grant the study tools after Home has already painted.
    // Only attach the observer and both custom captions once their CSS is ready.
    const sheets = styles("reels");
    if (!sheets.length) throw new Error("missing_reels_style");
    await Promise.all(sheets);
    if (currentScreen !== "home" || !window.AccountRole?.status(getCurrentAccessToken())?.studyPrincipal) return;
    reels ??= createReelsEntry();
    reels();
  }
  function admin() {
    const role = getCurrentSessionPhone() && window.AccountRole?.status(getCurrentAccessToken());
    if (role?.studyPrincipal && currentScreen === "home") {
      // On a late failure keep the original lesson link. The next Home visit retries.
      void syncReels().catch(() => {});
    } else reels?.();
    if (!role?.master) return;
    if (!native) optional("master");
    optional("tools");
    optional("gallery", () => {
      if (location.pathname === "/admin/video") window.dispatchEvent(new Event("magicbook:home-route"));
    });
  }

  function member() {
    if (prepared) return;
    prepared = true;
    optional("members");
    if (native) {
      optional("progress", () => {
        if (["home", "chapters"].includes(currentScreen)) window.MagicBookAndroidStudy?.show(currentScreen);
      });
      optional("android", () => {
        if (currentScreen === "quizMode") window.MagicBookModeScreens?.open("quiz");
        if (currentScreen === "examMode") window.MagicBookModeScreens?.open("exam");
      });
    } else {
      optional("web", () => {
        window.MagicBookWebStudyActions?.refreshSelected(CHAPTER_TITLES[selectedChapter - 1], selectedChapter, TOTAL_CHAPTERS);
        if (currentScreen === "quizMode") window.MagicBookWebStudyActions?.open();
      });
    }
    optional("english", () => { if (currentScreen === "home") window.MagicQuizEnglish?.home(); });
  }

  function authenticated() {
    optional("profile");
    admin();
    // The existing vocabulary review is due on login. It must not delay the first paint.
    const phone = getCurrentSessionPhone();
    requestAnimationFrame(() => setTimeout(() => {
      if (!phone || phone !== getCurrentSessionPhone()) return;
      optional("dictionary", () => {
        if (phone === getCurrentSessionPhone() && currentScreen !== "dictionary") {
          return window.MagicDictionaryFeature?.onAuthenticated();
        }
      });
    }, 0));
  }
  return { optional, member, admin, authenticated, open, cancel, present, load };
})();

// A sign-in initiated from QuizBank may only return to its catalog or a real
// sheet. Never accept a URL, a token or an arbitrary path from the login link.
function quizBankAfterLogin() {
  if (normalizeRoutePath() !== "/login") return "";
  const match = /^#quizbank(?:\/(\d{1,2})(\/quiz)?)?$/.exec(window.location.hash);
  if (!match) return "";
  if (!match[1]) return "/quizbank";
  const sheet = Number(match[1]);
  if (sheet < 1 || sheet > 50) return "";
  return `/quizbank/${String(sheet).padStart(2, "0")}${match[2] || ""}`;
}

async function startMagicBook() {
  if (document.documentElement.classList.contains("android-webview")) window.MagicFeatures.optional("skin");
  // Start the existing one-time device reset immediately. It never waits for optional media.
  const reset = forceGlobalAuthResetIfNeeded();
  syncPromoLoginAvailability();
  setupLoginUI();
  setupProfileUI();
  syncAppUtilityLayout();
  if (PROMO_LOGIN_ENABLED) {
    setupPromoLandingUI();
    void setupPromoCampaign();
  }

  const wasReset = await reset;
  // A stale local session may have just been refused by the server.
  if (quizBankAfterLogin()) return showLoginScreen("", { replace: true });
  const session = wasReset ? null : readStoredSession();
  const logged = !wasReset && Storage.get(KEYS.loggedIn) === "true";
  const phone = session?.phone || (logged && Storage.get(KEYS.phone));
  if (!phone) {
    // No device database read is needed to show the form. Login resolves it on submit.
    const route = getRouteStateFromLocation();
    if (route.screen === "trialHub") return startGuestTrial({ replace: true });
    if (route.screen === "trialBook") return startGuestTrial({ replace: true, openChapter: route.chapter });
    if (route.screen === "join") return showJoinScreen({ replace: true });
    if (route.screen === "about") return showAboutScreen({ replace: true });
    if (route.screen === "welcome") {
      return showLandingScreen({ replace: true });
    }
    return showLoginScreen("", { replace: true });
  }

  const deviceId = await getRobustDeviceId();
  if (session) restoreSession({ ...session, deviceId });
  else persistSession(phone, { deviceId, lastLogin: Date.now(), lastValid: Date.now() });
  openRouteState(getRouteStateFromLocation());
  startAccessValidationTimer(session?.deviceId === deviceId ? session.lastValid : 0);
  window.MagicFeatures.authenticated();
  maybeShowWhatsNewPopup();
}

document.addEventListener("DOMContentLoaded", () => {
  // The paint controller also remembers stylesheet errors that happened before startup.
  startMagicBook().then(() => {
    window.MagicPaint?.done();
    window.MagicFeatures.optional("offline");
  }).catch(() => window.MagicPaint?.problem());
}, { once: true });

function isRevokedSessionError(error) {
  return ["expired", "not_found", "device_replaced", "device_mismatch"].includes(error);
}

function getCurrentAccessToken() {
  const session = readStoredSession();
  return Storage.get(KEYS.accessToken) || session?.accessToken || "";
}

function getAccessTokenExpiresAt() {
  const session = readStoredSession();
  return Number(Storage.get(KEYS.accessTokenExpiresAt) || session?.accessTokenExpiresAt || 0);
}

function isAccessTokenUsable(skewMs = 0) {
  return Boolean(getCurrentAccessToken()) && getAccessTokenExpiresAt() > Date.now() + skewMs;
}

function shouldRefreshAccessToken() {
  return !isAccessTokenUsable(ACCESS_TOKEN_REFRESH_SKEW_MS);
}

// Reloading the home screen must not restart the five-minute access window.
// Hidden tabs sleep until visible. All protected APIs still verify the token.
let nextAccessCheckAt = 0;
function startAccessValidationTimer(lastValid = Date.now()) {
  const age = Date.now() - Number(lastValid);
  const recent = age >= 0 && age < ACCESS_VALIDATION_INTERVAL_MS && isAccessTokenUsable(ACCESS_TOKEN_REFRESH_SKEW_MS);
  nextAccessCheckAt = recent ? Number(lastValid) + ACCESS_VALIDATION_INTERVAL_MS : 0;
  scheduleVisibleAccessCheck();
}

function scheduleVisibleAccessCheck() {
  if (accessValidationTimer) clearTimeout(accessValidationTimer);
  accessValidationTimer = null;
  if (document.hidden || Storage.get(KEYS.loggedIn) !== "true") return;
  const phone = getCurrentSessionPhone(), deviceId = getCurrentSessionDeviceId();
  if (!phone || !deviceId) return;
  const now = Date.now();
  if (nextAccessCheckAt <= now) {
    nextAccessCheckAt = now + ACCESS_VALIDATION_INTERVAL_MS;
    void validateRestoredSession(phone, deviceId);
  }
  accessValidationTimer = setTimeout(scheduleVisibleAccessCheck, nextAccessCheckAt - now);
}
document.addEventListener("visibilitychange", scheduleVisibleAccessCheck);
window.addEventListener("pageshow", event => { if (event.persisted) scheduleVisibleAccessCheck(); });

async function ensureAccessToken(options = {}) {
  if (!options.force && isAccessTokenUsable(ACCESS_TOKEN_REFRESH_SKEW_MS)) {
    return true;
  }

  const phone = getCurrentSessionPhone();
  const deviceId = getCurrentSessionDeviceId();
  if (!phone || !deviceId) return false;

  try {
    const data = await validateLoginAccess(phone, deviceId, { signal: options.signal });
    if (options.signal?.aborted || phone !== getCurrentSessionPhone() || deviceId !== getCurrentSessionDeviceId()) return false;
    const error = data?.error || data?.status;

    if (isRevokedSessionError(error)) {
      logout(true, error);
      return false;
    }

    if (data?.success) {
      persistSession(phone, {
        deviceId,
        expiry: data.expiry,
        role: data.role,
        accessToken: data.accessToken,
        accessTokenExpiresAt: data.accessTokenExpiresAt,
        lastValid: Date.now()
      });
      updateAdminEntryVisibility();
      return true;
    }

    return isAccessTokenUsable();
  } catch (err) {
    console.warn("Access token refresh unavailable, keeping current session");
    return isAccessTokenUsable();
  }
}

async function validateRestoredSession(phone, deviceId) {
  if (accessValidationPromise) return accessValidationPromise;

  accessValidationPromise = (async () => {
    try {
      const data = await validateLoginAccess(phone, deviceId);
      if (phone !== getCurrentSessionPhone() || deviceId !== getCurrentSessionDeviceId()) return false;
      const error = data?.error || data?.status;

      if (isRevokedSessionError(error)) {
        logout(true, error);
        return false;
      }

      if (data?.success) {
        persistSession(phone, {
          deviceId,
          expiry: data.expiry,
          role: data.role,
          accessToken: data.accessToken,
          accessTokenExpiresAt: data.accessTokenExpiresAt,
          lastValid: Date.now()
        });
        updateAdminEntryVisibility();
        return true;
      }

      console.warn("Auto-login validation inconclusive, keeping stored session");
      return false;
    } catch (error) {
      console.warn("Auto-login validation unavailable, keeping stored session");
      return false;
    }
  })();

  try {
    return await accessValidationPromise;
  } finally {
    accessValidationPromise = null;
  }
}

async function validateLoginAccess(phone, deviceId, options = {}) {
  const accessToken = getCurrentAccessToken();
  const response = await fetch("/api/getPages", {
    method: "POST",
    signal: options.signal,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
    },
    body: JSON.stringify({
      action: "validate",
      phone,
      deviceId,
      registerDevice: options.registerDevice === true
    })
  });

  let data = null;
  try {
    data = await response.json();
  } catch (err) {
    console.warn("Risposta validazione non leggibile");
  }

  if (response.status !== 200) {
    // A temporary outage must neither refresh nor revoke a valid session.
    const reason = response.status < 500 && response.status !== 429 && (data?.error || data?.status);
    return { success: false, error: typeof reason === "string" ? reason : "temporary_error", statusCode: response.status };
  }

  return data;
}

async function requestAuthAction(payload) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35000);
  try {
    const response = await fetch(AUTH_API, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    let data = null;
    try {
      data = await response.json();
    } catch (err) {
      console.warn("Risposta autenticazione non leggibile");
    }

    if (response.status !== 200) {
      const reason = data?.error || data?.status;
      return { success: false, error: typeof reason === "string" ? reason : "server_error", statusCode: response.status };
    }

    return data || { success: false, error: "server_error" };
  } finally {
    clearTimeout(timeout);
  }
}

const PROMO_LOGIN_RETRYABLE_ERRORS = new Set([
  "auth_backend_error",
  "busy",
  "server_error",
  "service_unavailable",
  "temporary_error"
]);

function waitForPromoRetry(delayMs) {
  return new Promise(resolve => setTimeout(resolve, delayMs));
}

async function requestPromoLoginWithRetry(payload, onRetry) {
  const delays = [450, 850, 1500, 2400, 3600];
  let lastData = null;

  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    try {
      lastData = await requestAuthAction(payload);
    } catch {
      lastData = { success: false, error: "service_unavailable" };
    }

    const errorCode = String(lastData?.error || lastData?.status || "").trim();
    const shouldRetry = !lastData?.success
      && attempt < delays.length
      && (lastData?.retryable === true || PROMO_LOGIN_RETRYABLE_ERRORS.has(errorCode));
    if (!shouldRetry) break;

    if (typeof onRetry === "function") onRetry(attempt + 1);
    const serverDelay = Math.max(250, Math.min(5000, Number(lastData?.retryAfterMs) || delays[attempt]));
    const jitter = Math.floor(Math.random() * 450);
    await waitForPromoRetry(serverDelay + jitter);
  }

  return lastData || { success: false, error: "service_unavailable" };
}

function completeLogin(phone, deviceId, data) {
  persistSession(phone, {
    deviceId,
    expiry: data.expiry,
    role: data.role,
    accessToken: data.accessToken,
    accessTokenExpiresAt: data.accessTokenExpiresAt,
    lastLogin: Date.now(),
    lastValid: Date.now()
  });
  updateAdminEntryVisibility();

  const err = document.getElementById("err");
  if (err) err.textContent = "";
  const promoLandingCodeInput = document.getElementById("promoLandingCode");
  if (promoLandingCodeInput) promoLandingCodeInput.value = "";
  const promoLandingError = document.getElementById("promoLandingError");
  if (promoLandingError) promoLandingError.textContent = "";
  hidePromoAccessNextStep();
  pendingOtpLogin = null;
  hideAdminPasswordUI();
  hideOtpUI();
  const quizBankTarget = quizBankAfterLogin();
  if (quizBankTarget) {
    if (Storage.mode() !== "local") {
      if (err) err.textContent = "Consenti al browser di salvare i dati del sito per continuare su QuizBank.";
      return;
    }
    window.location.replace(quizBankTarget);
    return;
  }
  openRouteState(getRouteStateFromLocation());
  maybeShowWhatsNewPopup();
  globalThis.MagicFeatures?.authenticated();
  startAccessValidationTimer();
  maybeShowWhatsAppGroupPopup();

  window.AccountRole?.announce(data.accessToken, showPromoLoginToast);
  if (data?.promoGranted) {
    setTimeout(() => showPromoLoginToast("Promo attivata: 5 giorni di accesso completo. La promozione può essere utilizzata una sola volta."), 120);
  } else if (data?.promoNotice === "access_already_active") {
    setTimeout(() => showPromoLoginToast("Il tuo accesso era già attivo: la scadenza non è stata modificata."), 120);
  }
}

function showPromoLoginToast(message) {
  document.querySelector(".promo-login-toast")?.remove();
  const toast = document.createElement("div");
  toast.className = "promo-login-toast";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  toast.textContent = String(message || "");
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 5200);
}

/***********************
 * LOGIN
 ***********************/
function setLoginFieldInvalid(input, isInvalid) {
  if (!input) return;
  input.setAttribute("aria-invalid", isInvalid ? "true" : "false");
  input.classList.toggle("d-input-error", Boolean(isInvalid));
}

function setLoginButtonBusy(button, isBusy) {
  if (!button) return;
  const spinner = button.querySelector(".login-submit-spinner");
  button.classList.toggle("is-loading", Boolean(isBusy));
  button.setAttribute("aria-busy", isBusy ? "true" : "false");
  button.setAttribute("aria-disabled", button.disabled ? "true" : "false");
  spinner?.classList.toggle("hidden", !isBusy);
}

async function login(options = {}) {
  if (options.source === "promo-card" && !PROMO_LOGIN_ENABLED) {
    showLoginScreen("", { replace: true });
    return;
  }

  const fromPromoCard = options.source === "promo-card";
  const phoneInput = document.getElementById(fromPromoCard ? "promoLandingPhone" : "user");
  const promoCodeInput = fromPromoCard ? document.getElementById("promoLandingCode") : null;
  const adminPasswordInput = document.getElementById("adminPassword");
  const err = document.getElementById(fromPromoCard ? "promoLandingError" : "err");
  const loginButton = document.querySelector(fromPromoCard ? ".promo-access-submit" : "#login .login-submit");
  const loginButtonLabel = loginButton?.querySelector("span") || loginButton;
  if (loginButton?.getAttribute("aria-busy") === "true") return;

  const phone = normalizePhone(phoneInput?.value);
  const promoCode = fromPromoCard ? String(promoCodeInput?.value || "").trim() : "";

  if (!isValidPhoneNumber(phoneInput?.value)) {
    if (err) err.textContent = "Inserisci un numero di telefono valido";
    setLoginFieldInvalid(phoneInput, true);
    phoneInput?.focus();
    if (fromPromoCard) updatePromoLandingButtonState();
    else updateLoginButtonState();
    return;
  }

  if (fromPromoCard && promoCode.length < 6) {
    if (err) err.textContent = "Inserisci il Promo Code.";
    setLoginFieldInvalid(promoCodeInput, true);
    promoCodeInput?.focus();
    updatePromoLandingButtonState();
    return;
  }

  const originalText = loginButton?.dataset.defaultText || loginButtonLabel?.textContent || "Continua";

  if (loginButton) {
    loginButton.disabled = true;
    setLoginButtonBusy(loginButton, true);
    if (loginButtonLabel) loginButtonLabel.textContent = "Verifica...";
  }

  if (err) err.textContent = "";
  if (!fromPromoCard) {
    setLoginFieldInvalid(phoneInput, false);
    setLoginFieldInvalid(adminPasswordInput, false);
  } else {
    setLoginFieldInvalid(phoneInput, false);
    setLoginFieldInvalid(promoCodeInput, false);
  }

  try {
    const deviceId = await getRobustDeviceId();
    const masterInput = document.getElementById('masterAdminCode');
    const masterCode = adminPasswordRequired ? String(masterInput?.value || '') : '';
    if (masterInput) { masterInput.value = ''; setLoginFieldInvalid(masterInput, false); }
    const authPayload = {
      action: "login",
      phone,
      deviceId,
      ...(fromPromoCard || (adminPasswordRequired && pendingPromoLoginCode)
        ? { promoCode: (fromPromoCard ? promoCode : pendingPromoLoginCode) || undefined }
        : {}),
      masterCode: masterCode || undefined,
      adminPassword: adminPasswordRequired ? String(adminPasswordInput?.value || "") : undefined
    };
    const data = fromPromoCard
      ? await requestPromoLoginWithRetry(authPayload, () => {
          if (loginButtonLabel) loginButtonLabel.textContent = "Attivazione...";
        })
      : await requestAuthAction(authPayload);

    if (!data?.success) {
      if ((data?.error || data?.status) === "admin_password_required") {
        if (fromPromoCard) {
          const mainPhoneInput = document.getElementById("user");
          if (mainPhoneInput) mainPhoneInput.value = phoneInput?.value || "";
          pendingPromoLoginCode = promoCode;
          showLoginScreen("Inserisci la password amministratore.", { preservePromoCode: true });
        }
        showAdminPasswordUI();
        if (err) err.textContent = "Inserisci la password amministratore.";
        updateLoginButtonState();
        return;
      }

      if ((data?.error || data?.status) === "admin_password_invalid") {
        showAdminPasswordUI();
        if (adminPasswordInput) {
          adminPasswordInput.value = "";
          setLoginFieldInvalid(adminPasswordInput, true);
          adminPasswordInput.focus();
        }
        if (err) err.textContent = "Password amministratore non corretta.";
        updateLoginButtonState();
        return;
      }

      const loginError = data?.error || data?.status;
      if (String(loginError).startsWith("master_admin_")) {
        setLoginFieldInvalid(masterInput, true); masterInput?.focus();
      }
      if (loginError === "expired") {
        setTimeout(showExpiredRenewPopup, 80);
      }
      const promoConversionErrors = ["promo_already_used", "promo_code_reused", "promo_limit_reached", "promo_campaign_full"];
      if (promoConversionErrors.includes(loginError)) {
        if (fromPromoCard) {
          if (err) err.textContent = "";
          showPromoAccessNextStep(loginError);
        } else {
          const landingPhone = document.getElementById("promoLandingPhone");
          const landingCode = document.getElementById("promoLandingCode");
          showLandingScreen();
          if (landingPhone) landingPhone.value = phoneInput?.value || "";
          if (landingCode) landingCode.value = promoCode;
          updatePromoLandingButtonState();
          showPromoAccessNextStep(loginError);
        }
        return;
      }
      if (!fromPromoCard && loginError === "not_found") {
        // Presentation only: not_found does not prove that a payment was made.
        // A late reply must not open a notice after leaving/editing the form.
        if (currentScreen === "login" && normalizePhone(phoneInput?.value) === phone) {
          showLoginPendingPopup(loginButton);
        }
        return;
      }
      if (err) err.textContent = getLoginErrorMessage(loginError, Boolean(authPayload.promoCode));
      if (!fromPromoCard && (loginError === "not_found" || loginError === "bad_phone")) {
        setLoginFieldInvalid(phoneInput, true);
        phoneInput?.focus();
      }
      if (fromPromoCard && ["promo_invalid", "promo_expired", "promo_unavailable"].includes(loginError)) {
        setLoginFieldInvalid(promoCodeInput, true);
        promoCodeInput?.focus();
      }
      return;
    }

    completeLogin(phone, deviceId, data);
  } catch (error) {
    console.error("Login validation error");
    if (err) err.textContent = "Verifica non riuscita. Riprova tra poco.";
  } finally {
    if (loginButton) {
      setLoginButtonBusy(loginButton, false);
      if (loginButtonLabel) loginButtonLabel.textContent = originalText;
    }
    updateLoginButtonState();
    updatePromoLandingButtonState();
  }
}

function ensureAdminPasswordUI() {
  const input = document.getElementById("adminPassword");
  const toggle = document.getElementById("adminPasswordToggle");
  if (!input || input.dataset.loginUiReady === "true") return;

  input.dataset.loginUiReady = "true";

  input.addEventListener("input", () => {
    const err = document.getElementById("err");
    if (err) err.textContent = "";
    setLoginFieldInvalid(input, false);
    updateLoginButtonState();
  });

  toggle?.addEventListener("click", () => {
    const shouldReveal = input.type === "password";
    input.type = shouldReveal ? "text" : "password";
    toggle.textContent = shouldReveal ? "Nascondi" : "Mostra";
    toggle.setAttribute("aria-pressed", shouldReveal ? "true" : "false");
    toggle.setAttribute(
      "aria-label",
      shouldReveal ? "Nascondi password amministratore" : "Mostra password amministratore"
    );
    toggle.title = shouldReveal ? "Nascondi password" : "Mostra password";
    input.focus({ preventScroll: true });
  });
}

function showAdminPasswordUI() {
  ensureAdminPasswordUI();
  adminPasswordRequired = true;
  const group = document.getElementById("adminPasswordGroup");
  const input = document.getElementById("adminPassword");
  group?.classList.remove("hidden");
  group?.setAttribute("aria-hidden", "false");
  input?.setAttribute("aria-required", "true");
  input?.focus();
}

function hideAdminPasswordUI() {
  const master = document.getElementById('masterAdminCode'); if (master) master.value = '';
  adminPasswordRequired = false;
  const group = document.getElementById("adminPasswordGroup");
  const input = document.getElementById("adminPassword");
  const toggle = document.getElementById("adminPasswordToggle");
  group?.classList.add("hidden");
  group?.setAttribute("aria-hidden", "true");
  if (!input) return;

  input.value = "";
  input.type = "password";
  input.setAttribute("aria-required", "false");
  setLoginFieldInvalid(input, false);
  if (toggle) {
    toggle.textContent = "Mostra";
    toggle.setAttribute("aria-pressed", "false");
    toggle.setAttribute("aria-label", "Mostra password amministratore");
    toggle.title = "Mostra password";
  }
}

function ensureOtpUI() {
  return;
  if (document.getElementById("otpForm")) return;

  const loginCard = document.getElementById("login");
  const loginForm = loginCard?.querySelector(".login-form");
  if (!loginCard || !loginForm) return;

  const otpForm = document.createElement("form");
  otpForm.id = "otpForm";
  otpForm.className = "otp-form hidden";
  otpForm.setAttribute("aria-describedby", "err");
  otpForm.addEventListener("submit", event => {
    event.preventDefault();
    verifyOtp();
  });

  const otpInput = document.createElement("input");
  otpInput.id = "otpCode";
  otpInput.type = "text";
  otpInput.inputMode = "numeric";
  otpInput.autocomplete = "one-time-code";
  otpInput.placeholder = "Codice OTP";
  otpInput.maxLength = 10;
  otpInput.setAttribute("aria-label", "Codice OTP");

  const actions = document.createElement("div");
  actions.className = "otp-actions";

  const verifyButton = document.createElement("button");
  verifyButton.id = "otpVerifyButton";
  verifyButton.className = "login-submit otp-submit magic-loading-control";
  verifyButton.type = "submit";
  verifyButton.textContent = "Verifica";
  verifyButton.dataset.defaultText = "Verifica";

  const resendButton = document.createElement("button");
  resendButton.id = "otpResendButton";
  resendButton.className = "otp-resend";
  resendButton.type = "button";
  resendButton.textContent = "Reinvia codice";
  resendButton.addEventListener("click", resendOtp);

  const cancelButton = document.createElement("button");
  cancelButton.id = "otpCancelButton";
  cancelButton.className = "otp-cancel";
  cancelButton.type = "button";
  cancelButton.textContent = "Indietro";
  cancelButton.addEventListener("click", cancelOtpLogin);

  otpInput.addEventListener("input", () => {
    const err = document.getElementById("err");
    if (err) err.textContent = "";
  });

  actions.appendChild(verifyButton);
  actions.appendChild(resendButton);
  actions.appendChild(cancelButton);
  otpForm.appendChild(otpInput);
  otpForm.appendChild(actions);
  loginForm.insertAdjacentElement("afterend", otpForm);
}

function showOtpUI(data = {}) {
  return;
  ensureOtpUI();
  const loginForm = document.querySelector("#login .login-form");
  const otpForm = document.getElementById("otpForm");
  const otpInput = document.getElementById("otpCode");
  const retryAfterSeconds = getOtpRetryAfterSeconds(data);

  loginForm?.classList.add("hidden");
  otpForm?.classList.remove("hidden");
  setOtpLoading(false);
  startOtpResendCooldown(retryAfterSeconds);
  if (otpInput) {
    otpInput.value = "";
    otpInput.focus();
  }
}

function hideOtpUI() {
  const loginForm = document.querySelector("#login .login-form");
  const otpForm = document.getElementById("otpForm");
  const otpInput = document.getElementById("otpCode");

  loginForm?.classList.remove("hidden");
  otpForm?.classList.add("hidden");
  if (otpInput) otpInput.value = "";
  stopOtpResendCooldown();
  setOtpLoading(false);
}

function setOtpLoading(isLoading) {
  const otpInput = document.getElementById("otpCode");
  const verifyButton = document.getElementById("otpVerifyButton");
  const cancelButton = document.getElementById("otpCancelButton");
  const resendButton = document.getElementById("otpResendButton");

  if (otpInput) otpInput.disabled = isLoading;
  if (cancelButton) cancelButton.disabled = isLoading;
  if (verifyButton) {
    verifyButton.disabled = isLoading;
    verifyButton.classList.toggle("is-loading", isLoading);
    verifyButton.setAttribute("aria-busy", isLoading ? "true" : "false");
    verifyButton.textContent = isLoading ? "Verifica..." : (verifyButton.dataset.defaultText || "Verifica");
  }
  if (resendButton && isLoading) {
    resendButton.disabled = true;
  } else {
    updateOtpResendButton();
  }
}

function getOtpRetryAfterSeconds(data = {}) {
  const seconds = Number(data.retryAfterSeconds);
  if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds);
  return OTP_COOLDOWN_SECONDS;
}

function getOtpRequiredMessage(data = {}) {
  if (data.otpAlreadySent) {
    return "Codice OTP già inviato. Attendi prima di richiederne un altro.";
  }

  if (data.otpSent) {
    return "Codice OTP inviato. Inserisci il codice ricevuto.";
  }

  return "Codice OTP inviato. Inserisci il codice ricevuto.";
}

function stopOtpResendCooldown() {
  if (otpResendTimer) {
    clearInterval(otpResendTimer);
    otpResendTimer = null;
  }
  otpRetryAtMs = 0;
  otpResendLoading = false;
  updateOtpResendButton();
}

function startOtpResendCooldown(seconds = OTP_COOLDOWN_SECONDS) {
  if (otpResendTimer) clearInterval(otpResendTimer);

  const safeSeconds = Math.max(0, Math.ceil(Number(seconds) || OTP_COOLDOWN_SECONDS));
  otpRetryAtMs = Date.now() + safeSeconds * 1000;
  updateOtpResendButton();

  otpResendTimer = setInterval(() => {
    updateOtpResendButton();
    if (otpRetryAtMs <= Date.now()) {
      clearInterval(otpResendTimer);
      otpResendTimer = null;
    }
  }, 1000);
}

function updateOtpResendButton() {
  const resendButton = document.getElementById("otpResendButton");
  if (!resendButton) return;

  if (otpResendLoading) {
    resendButton.disabled = true;
    resendButton.textContent = "Invio...";
    return;
  }

  const remainingSeconds = Math.max(0, Math.ceil((otpRetryAtMs - Date.now()) / 1000));
  resendButton.disabled = remainingSeconds > 0;
  resendButton.textContent = remainingSeconds > 0
    ? `Reinvia codice tra ${remainingSeconds}s`
    : "Reinvia codice";
}

function setOtpResendLoading(isLoading) {
  otpResendLoading = isLoading;
  const verifyButton = document.getElementById("otpVerifyButton");
  const cancelButton = document.getElementById("otpCancelButton");

  if (verifyButton) verifyButton.disabled = isLoading;
  if (cancelButton) cancelButton.disabled = isLoading;
  updateOtpResendButton();
}

function cancelOtpLogin() {
  pendingOtpLogin = null;
  hideOtpUI();

  const err = document.getElementById("err");
  if (err) err.textContent = "";

  const phoneInput = document.getElementById("user");
  phoneInput?.focus();
  updateLoginButtonState();
}

async function resendOtp() {
  return;
  const err = document.getElementById("err");

  if (!pendingOtpLogin) {
    hideOtpUI();
    if (err) err.textContent = "Verifica non riuscita. Riprova tra poco.";
    return;
  }

  if (otpRetryAtMs > Date.now()) {
    updateOtpResendButton();
    return;
  }

  setOtpResendLoading(true);
  if (err) err.textContent = "Invio codice OTP in corso...";

  try {
    const data = await requestAuthAction({
      action: "resendOtp",
      phone: pendingOtpLogin.phone,
      deviceId: pendingOtpLogin.deviceId,
      otpToken: pendingOtpLogin.otpToken
    });

    if (data?.success) {
      completeLogin(pendingOtpLogin.phone, pendingOtpLogin.deviceId, data);
      return;
    }

    const error = data?.error || data?.status;
    if (error === "otp_required") {
      if (data?.otpToken) pendingOtpLogin.otpToken = data.otpToken;
      startOtpResendCooldown(getOtpRetryAfterSeconds(data));
      if (err) err.textContent = getOtpRequiredMessage(data);
      return;
    }

    if (err) err.textContent = getOtpErrorMessage(error);
  } catch (error) {
    console.error("OTP resend error");
    if (err) err.textContent = "Non siamo riusciti a inviare il codice OTP. Riprova più tardi.";
  } finally {
    setOtpResendLoading(false);
  }
}

async function verifyOtp() {
  return;
  const otpInput = document.getElementById("otpCode");
  const err = document.getElementById("err");
  const code = String(otpInput?.value || "").trim();

  if (!pendingOtpLogin) {
    hideOtpUI();
    if (err) err.textContent = "Verifica non riuscita. Riprova tra poco.";
    return;
  }

  if (!code) {
    if (err) err.textContent = "Inserisci il codice OTP.";
    otpInput?.focus();
    return;
  }

  setOtpLoading(true);
  if (err) err.textContent = "Verifica codice in corso...";

  try {
    const data = await requestAuthAction({
      action: "verifyOtp",
      phone: pendingOtpLogin.phone,
      deviceId: pendingOtpLogin.deviceId,
      otpToken: pendingOtpLogin.otpToken,
      code
    });

    if (!data?.success) {
      if (err) err.textContent = getOtpErrorMessage(data?.error || data?.status);
      return;
    }

    completeLogin(pendingOtpLogin.phone, pendingOtpLogin.deviceId, data);
  } catch (error) {
    console.error("OTP verification error");
    if (err) err.textContent = "Verifica non riuscita. Riprova tra poco.";
  } finally {
    setOtpLoading(false);
  }
}

function isValidPhoneNumber(input) {
  const phone = normalizePhone(input);
  return phone.length >= 10 && phone.length <= 15;
}

function getLoginErrorMessage(error, promo = false) {
  if (error === "otp_required") return "Inserisci il codice OTP inviato al tuo telefono.";
  if (error === "device_reset_required") return "Questo numero è già associato a un altro dispositivo. Contatta l’amministratore per autorizzare questo dispositivo.";
  if (error === 'master_admin_invalid') return 'Codice master non corretto. Riprova oppure lascia il campo vuoto per accedere come admin.';
  if (error === 'master_admin_configuration_invalid') return 'Il codice master configurato deve contenere da 20 a 256 caratteri, senza spazi. Correggi il valore nelle impostazioni del servizio.';
  if (error === 'master_admin_not_configured') return 'Accesso master non configurato. Puoi accedere come admin lasciando vuoto il codice master.';
  if (error === 'master_admin_forbidden') return 'Il codice master richiede un account amministratore.';
  if (error === "admin_password_required") return "Inserisci la password amministratore.";
  if (error === "admin_password_invalid") return "Password amministratore non corretta.";
  if (error === "missing_admin_password_config") return "Password amministratore non configurata.";
  if (error === "too_many_attempts") return "Troppi tentativi. Attendi qualche minuto prima di riprovare.";
  if (error === "promo_invalid") return "Promo code non valido.";
  if (error === "promo_expired") return "Questo promo code è scaduto. Richiedi il nuovo codice.";
  if (error === "promo_unavailable") return "La promozione non è disponibile in questo momento.";
  if (["promo_already_used", "promo_code_reused", "promo_limit_reached"].includes(error)) return "Hai già utilizzato la tua promozione gratuita.";
  if (error === "promo_campaign_full") return "Gli 800 posti gratuiti di questa promozione sono terminati.";
  if (error === "promo_backend_not_ready") return "La promozione è in configurazione. Riprova più tardi.";
  if (error === "promo_host_forbidden") return "Promozione disponibile soltanto sul sito ufficiale.";
  if (error === "request_expired" || error === "request_replayed") return "Richiesta promozionale scaduta. Riprova.";
  if (error === "promo_users_sheet_missing" || error === "promo_user_columns_missing") return "Promozione temporaneamente non disponibile.";
  if (["service_unavailable", "auth_backend_error", "bad_action", "unauthorized", "invalid_request"].includes(error)) {
    return promo ? "Servizio promozionale momentaneamente non disponibile. Riprova tra poco."
      : "Verifica dell’accesso non disponibile. Riprova tra poco.";
  }
  if (error === "expired") return "Accesso scaduto. Contatta il supporto per rinnovare.";
  if (error === "not_found") return "Numero non autorizzato.";
  if (error === "device_replaced") return "Questo dispositivo non è più autorizzato perché l’accesso è stato spostato su un altro dispositivo.";
  if (error === "device_mismatch") return "Questo dispositivo non è più autorizzato.";
  if (error === "otp_send_failed") return "Non siamo riusciti a inviare il codice OTP. Riprova più tardi.";
  if (error === "missing_twilio_config") return "Servizio OTP non configurato correttamente.";
  if (error === "temporary_error" || error === "server_error" || error === "busy") return "Servizio momentaneamente non disponibile.";
  return "Numero non valido o accesso non autorizzato.";
}

function getOtpErrorMessage(error) {
  if (error === "invalid_otp") return "Codice OTP non valido. Riprova.";
  if (error === "expired") return "Accesso scaduto. Contatta il supporto per rinnovare.";
  if (error === "not_found") return "Numero non autorizzato.";
  if (error === "otp_send_failed") return "Non siamo riusciti a inviare il codice OTP. Riprova più tardi.";
  if (error === "missing_twilio_config") return "Servizio OTP non configurato correttamente.";
  return "Verifica non riuscita. Riprova tra poco.";
}

function updateLoginButtonState() {
  const phoneInput = document.getElementById("user");
  const adminPasswordInput = document.getElementById("adminPassword");
  const loginButton = document.querySelector("#login .login-submit");
  if (!loginButton) return;

  const isLoading = loginButton.classList.contains("is-loading");
  const missingAdminPassword = adminPasswordRequired && !String(adminPasswordInput?.value || "").trim();
  loginButton.disabled = isLoading || !isValidPhoneNumber(phoneInput?.value) || missingAdminPassword;
  loginButton.setAttribute("aria-disabled", loginButton.disabled ? "true" : "false");
}

function setupLoginUI() {
  ensureAdminPasswordUI();

  const phoneInput = document.getElementById("user");
  const loginButton = document.querySelector("#login .login-submit");
  const err = document.getElementById("err");

  if (loginButton && !loginButton.dataset.defaultText) {
    loginButton.dataset.defaultText = loginButton.querySelector(".login-submit-label")?.textContent || "Continua";
  }

  phoneInput?.addEventListener("input", () => {
    hideAdminPasswordUI();
    pendingPromoLoginCode = "";
    if (err) err.textContent = "";
    setLoginFieldInvalid(phoneInput, false);
    updateLoginButtonState();
  });

  updateLoginButtonState();
}

/***********************
 * LOGOUT
 ***********************/
function logout(showLogin = true, reason = "revoked") {
  window.MagicQuizEnglish?.reset();
  if (accessValidationTimer) {
    clearTimeout(accessValidationTimer);
    accessValidationTimer = null;
  }
  resetWhatsNewPopupForNextLogin();
  clearSessionData();
  setChapterMode(false);
  currentScreen = "login";
  globalThis.MagicFeatures?.present?.(currentScreen);

  if (showLogin) {
    let msg = "";
    if (reason === "expired") msg = "Accesso scaduto. Contatta il supporto per rinnovare.";
    else if (reason === "not_found") msg = "Numero non autorizzato";
    else if (reason === "device_replaced") msg = "Questo dispositivo non è più autorizzato perché l’accesso è stato spostato su un altro dispositivo.";
    else if (reason === "device_mismatch") msg = "Questo dispositivo non è più autorizzato.";
    else if (reason === "revoked") msg = "Accesso revocato dall'amministratore";
    showLoginScreen(msg);
    if (reason === "expired") {
      setTimeout(showExpiredRenewPopup, 120);
    }
  }
}

function clearSessionData() {
  window.MagicMemberProfile?.reset();
  window.dispatchEvent(new Event("magicbook:logout"));
  Storage.remove(KEYS.quizSessionToken);
  Storage.remove(KEYS.quizSessionTokenExpiresAt);
  window.AccountRole?.render(document.getElementById("profileRoleBadge"), "");
  [
    KEYS.loggedIn,
    KEYS.phone,
    KEYS.expiry,
    KEYS.accessToken,
    KEYS.accessTokenExpiresAt,
    KEYS.session,
    KEYS.legacySession,
    KEYS.renewPopupLastShown,
    KEYS.renewPopupDailyState,
  ].forEach(key => Storage.remove(key));

  try {
    localStorage.removeItem("user_session");
    localStorage.removeItem("session");
    localStorage.removeItem("loggedIn");
    localStorage.removeItem("phone");
    localStorage.removeItem("expiry");
    localStorage.removeItem("accessToken");
    localStorage.removeItem("accessTokenExpiresAt");
    localStorage.removeItem("renewPopupLastShown");
    localStorage.removeItem("renewPopupDailyState");
  } catch (err) {
    console.warn("Pulizia localStorage non disponibile");
  }

  Storage.remove(KEYS.session);
  Storage.remove(KEYS.legacySession);
}

function showLandingScreen(options = {}) {
  hideAll();
  document.getElementById("landing")?.classList.remove("hidden");
  globalThis.MagicFeatures?.optional("welcome");
  const promoLandingError = document.getElementById("promoLandingError");
  if (promoLandingError) promoLandingError.textContent = "";
  hidePromoAccessNextStep();
  setLoginFieldInvalid(document.getElementById("promoLandingPhone"), false);
  setLoginFieldInvalid(document.getElementById("promoLandingCode"), false);
  setChapterMode(false);
  document.body.classList.add("public-mode");
  updateProfileUI(false);
  setProfileIconVisible(false);
  setLoggedOutChrome();
  currentScreen = "welcome";
  globalThis.MagicFeatures?.present?.(currentScreen);
  setAppRoute({ screen: "welcome" }, { replace: options.replace === true });
}

let promoCampaignTimer = null;
let promoCampaignDeadline = 0;
let promoCampaignActive = null;

function syncPromoLoginAvailability() {
  const card = document.getElementById("promoAccessCard");
  if (!card) return;

  card.hidden = !PROMO_LOGIN_ENABLED;
  card.classList.toggle("hidden", !PROMO_LOGIN_ENABLED);
  if (PROMO_LOGIN_ENABLED) card.removeAttribute("aria-hidden");
  else card.setAttribute("aria-hidden", "true");
}

function updatePromoLandingButtonState() {
  const phoneInput = document.getElementById("promoLandingPhone");
  const codeInput = document.getElementById("promoLandingCode");
  const button = document.querySelector(".promo-access-submit");
  if (!button) return;

  const isLoading = button.classList.contains("is-loading");
  const validPhone = isValidPhoneNumber(phoneInput?.value);
  const validCode = String(codeInput?.value || "").trim().length >= 6;
  button.disabled = isLoading || promoCampaignActive === false || !validPhone || !validCode;
  button.setAttribute("aria-disabled", button.disabled ? "true" : "false");
}

function hidePromoAccessNextStep() {
  const panel = document.getElementById("promoAccessNextStep");
  if (!panel) return;
  panel.classList.add("hidden");
  panel.setAttribute("aria-hidden", "true");
}

function showPromoAccessNextStep(errorCode) {
  const panel = document.getElementById("promoAccessNextStep");
  const kicker = document.getElementById("promoAccessNextKicker");
  const title = document.getElementById("promoAccessNextTitle");
  const message = document.getElementById("promoAccessNextMessage");
  const button = panel?.querySelector(".promo-access-packages-button");
  if (!panel || !kicker || !title || !message) return;

  const campaignFull = errorCode === "promo_campaign_full";
  kicker.textContent = campaignFull ? "POSTI PROMO TERMINATI" : "PROMO GIÀ UTILIZZATA";
  title.textContent = campaignFull
    ? "Gli 800 posti gratuiti di questa promozione sono terminati."
    : "Spero che ti sia piaciuta la nostra ultima promo.";
  message.textContent = campaignFull
    ? "Puoi continuare subito scegliendo il pacchetto MagicBook più adatto a te."
    : "La promozione può essere utilizzata una sola volta. Scegli un pacchetto per continuare con MagicBook.";
  panel.classList.remove("hidden");
  panel.setAttribute("aria-hidden", "false");
  requestAnimationFrame(() => button?.focus());
}

function openPromoPackages() {
  hidePromoAccessNextStep();
  showJoinScreen();
  requestAnimationFrame(() => {
    const heading = document.getElementById("joinPackagesTitle");
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  });
}

function setupPromoLandingUI() {
  if (!PROMO_LOGIN_ENABLED) return;

  const phoneInput = document.getElementById("promoLandingPhone");
  const codeInput = document.getElementById("promoLandingCode");
  const button = document.querySelector(".promo-access-submit");
  const error = document.getElementById("promoLandingError");

  if (button && !button.dataset.defaultText) {
    button.dataset.defaultText = button.querySelector("span")?.textContent || "Entra con Promo Code";
  }

  phoneInput?.addEventListener("input", () => {
    if (error) error.textContent = "";
    hidePromoAccessNextStep();
    setLoginFieldInvalid(phoneInput, false);
    updatePromoLandingButtonState();
  });

  codeInput?.addEventListener("input", () => {
    codeInput.value = codeInput.value.toUpperCase().replace(/\s+/g, "");
    if (error) error.textContent = "";
    hidePromoAccessNextStep();
    setLoginFieldInvalid(codeInput, false);
    updatePromoLandingButtonState();
  });

  updatePromoLandingButtonState();
}

function loginFromPromoCard() {
  if (!PROMO_LOGIN_ENABLED) {
    showLoginScreen("", { replace: true });
    return Promise.resolve();
  }
  return login({ source: "promo-card" });
}

function setPromoCampaignState(active, label) {
  promoCampaignActive = active;
  document.body.classList.toggle("promo-campaign-active", active === true);
  document.body.classList.toggle("promo-campaign-ended", active === false);
  document.querySelectorAll("[data-promo-state]").forEach(element => {
    element.textContent = label;
  });
  updatePromoLandingButtonState();
}

function renderPromoCampaignCountdown() {
  if (!promoCampaignDeadline) return;
  const remaining = Math.max(0, promoCampaignDeadline - Date.now());
  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  const values = { days, hours, minutes, seconds };

  Object.entries(values).forEach(([unit, value]) => {
    document.querySelectorAll(`[data-promo-${unit}]`).forEach(element => {
      element.textContent = String(value).padStart(2, "0");
    });
  });

  const label = `${days} giorni, ${hours} ore, ${minutes} minuti e ${seconds} secondi`;
  document.querySelectorAll("[data-promo-countdown]").forEach(element => {
    element.setAttribute("aria-label", `Il Promo Code cambia tra ${label}`);
  });
  const progress = Math.max(0, Math.min(100, remaining / PROMO_CAMPAIGN_DURATION_MS * 100));
  document.querySelectorAll("[data-promo-progress]").forEach(element => {
    element.style.setProperty("--promo-progress", `${progress.toFixed(4)}%`);
  });

  if (remaining <= 0) {
    if (promoCampaignTimer) clearInterval(promoCampaignTimer);
    promoCampaignTimer = null;
    setPromoCampaignState(false, "Codice scaduto");
  }
}

async function setupPromoCampaign() {
  if (!PROMO_LOGIN_ENABLED) return;

  if (promoCampaignTimer) clearInterval(promoCampaignTimer);
  promoCampaignTimer = null;
  promoCampaignDeadline = 0;
  setPromoCampaignState(null, "Sincronizzazione…");

  try {
    const response = await fetch(PROMO_STATUS_API, {
      method: "GET",
      headers: { "Accept": "application/json" },
      cache: "no-store"
    });
    const data = await response.json().catch(() => null);
    const expiresAt = Date.parse(String(data?.expiresAt || ""));
    if (!response.ok || !data?.active || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      setPromoCampaignState(false, response.status === 403 ? "Dominio non autorizzato" : "Nuovo codice in arrivo");
      return;
    }

    promoCampaignDeadline = expiresAt;
    setPromoCampaignState(true, "Codice disponibile");
    renderPromoCampaignCountdown();
    promoCampaignTimer = setInterval(renderPromoCampaignCountdown, 1000);
  } catch {
    // The authentication endpoint remains authoritative if the public status
    // check is temporarily unreachable.
    setPromoCampaignState(null, "Verifica online");
  }
}

const TRIAL_COUNTDOWN_KEY = "trial_offer_ends_at_v4";
let trialCountdownTimer = null;
let trialPromoCopyTimer = null;
let trialPromoCopySwapTimer = null;

const TRIAL_PROMO_COPY = Object.freeze([
  Object.freeze({
    lang: "bn",
    label: "৭ দিন বিনামূল্যে ম্যাজিক বই",
    kicker: "৭ দিন বিনামূল্যে",
    title: "ম্যাজিক বই"
  }),
  Object.freeze({
    lang: "it",
    label: "Prova MagicBook gratis",
    kicker: "7 GIORNI GRATIS",
    title: "MagicBook"
  })
]);

function setupTrialPromoCopy() {
  const copyRoot = document.getElementById("trialPromoCopy");
  const trialCard = copyRoot?.closest(".trial-card");
  if (!copyRoot || !trialCard) return;

  if (trialPromoCopyTimer) clearInterval(trialPromoCopyTimer);
  if (trialPromoCopySwapTimer) clearTimeout(trialPromoCopySwapTimer);
  copyRoot.classList.remove("is-copy-leaving", "is-copy-entering");
  trialPromoCopyTimer = null;
  trialPromoCopySwapTimer = null;
  let activeCopy = 0;

  const applyCopy = copy => {
    copyRoot.querySelector('[data-trial-copy="kicker"]')?.replaceChildren(copy.kicker);
    copyRoot.querySelector('[data-trial-copy="title"]')?.replaceChildren(copy.title);
    copyRoot.lang = copy.lang;
    copyRoot.classList.toggle("is-bangla", copy.lang === "bn");
    trialCard.setAttribute("aria-label", copy.label);
  };

  applyCopy(TRIAL_PROMO_COPY[activeCopy]);
  trialPromoCopyTimer = setInterval(() => {
    activeCopy = (activeCopy + 1) % TRIAL_PROMO_COPY.length;
    const nextCopy = TRIAL_PROMO_COPY[activeCopy];
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
      applyCopy(nextCopy);
      return;
    }
    copyRoot.classList.add("is-copy-leaving");
    trialPromoCopySwapTimer = setTimeout(() => {
      applyCopy(nextCopy);
      copyRoot.classList.remove("is-copy-leaving");
      copyRoot.classList.add("is-copy-entering");
      requestAnimationFrame(() => {
        requestAnimationFrame(() => copyRoot.classList.remove("is-copy-entering"));
      });
      trialPromoCopySwapTimer = null;
    }, 520);
  }, 10000);
}

function setupTrialMarketing(serverExpiresAt = 0) {
  setupTrialPromoCopy();
  const signedDeadline = Number(serverExpiresAt || getTrialGuestCredentials().expiresAt || 0);
  let endsAt = signedDeadline > 0 ? signedDeadline : Number(Storage.get(TRIAL_COUNTDOWN_KEY) || 0);
  if (!endsAt) {
    endsAt = Date.now() + FREE_TRIAL_DURATION_MS;
  }
  Storage.set(TRIAL_COUNTDOWN_KEY, String(endsAt));
  const render = () => {
    const remaining = Math.max(0, endsAt - Date.now());
    const active = remaining > 0;
    document.body.classList.toggle("trial-campaign-active", active);
    document.body.classList.toggle("trial-campaign-ended", !active);
    const animatedFrame = document.getElementById("aura-spline");
    if (animatedFrame) {
      if (active) {
        if (!animatedFrame.dataset.standbySrc) animatedFrame.dataset.standbySrc = animatedFrame.getAttribute("src") || "";
        animatedFrame.removeAttribute("src");
      } else if (!animatedFrame.getAttribute("src") && animatedFrame.dataset.standbySrc) {
        animatedFrame.setAttribute("src", animatedFrame.dataset.standbySrc);
      }
    }
    const hours = Math.floor(remaining / 3600000);
    const minutes = Math.floor(remaining % 3600000 / 60000);
    const seconds = Math.floor(remaining % 60000 / 1000);
    const clock = [hours, minutes, seconds].map(value => String(value).padStart(2, "0")).join(":");
    const progress = Math.max(0, Math.min(100, remaining / FREE_TRIAL_DURATION_MS * 100));
    document.querySelectorAll("[data-trial-progress]").forEach(el => {
      el.style.setProperty("--trial-progress", `${progress.toFixed(4)}%`);
    });
    document.querySelectorAll("[data-trial-hours]").forEach(el => { el.textContent = String(hours).padStart(2, "0"); });
    document.querySelectorAll("[data-trial-minutes]").forEach(el => { el.textContent = String(minutes).padStart(2, "0"); });
    document.querySelectorAll("[data-trial-seconds]").forEach(el => { el.textContent = String(seconds).padStart(2, "0"); });
    document.querySelectorAll("[data-trial-digital]").forEach(el => {
      el.setAttribute("aria-label", `${hours} ore, ${minutes} minuti e ${seconds} secondi`);
    });
    document.querySelectorAll("[data-trial-countdown]").forEach(el => {
      el.textContent = clock;
      el.setAttribute("aria-label", `${hours} ore, ${minutes} minuti e ${seconds} secondi`);
    });
    if (!active && trialCountdownTimer) {
      clearInterval(trialCountdownTimer);
      trialCountdownTimer = null;
    }
  };
  render();
  if (trialCountdownTimer) clearInterval(trialCountdownTimer);
  trialCountdownTimer = setInterval(render, 1000);
  const params = new URLSearchParams((window.MagicRoutes?.current() || location).search);
  if (params.get("trialOffer") === "1") {
    const requestedFeature = String(params.get("feature") || "").trim().slice(0, 80);
    history.replaceState({}, "", "/");
    setTimeout(() => openTrialPaywall(requestedFeature || "Questa funzione"), 450);
  }
}

let trialGuestMode = false;
const TRIAL_ONBOARDING_KEY = "magicbook_trial_onboarding_seen_v2";
const TRIAL_ONBOARDING_SKIP_KEY = "magicbook_trial_onboarding_skipped_v2";
let trialOnboardingStep = 0;

function trialOnboardingStorageHas(key) {
  try { return localStorage.getItem(key) === "1" || sessionStorage.getItem(key) === "1"; } catch { return false; }
}
function trialOnboardingStorageSet(key, persistent = false) {
  try { (persistent ? localStorage : sessionStorage).setItem(key, "1"); } catch { /* private browsing */ }
}
function getTrialMixAttempts() {
  try { return Number(sessionStorage.getItem("magicbook_trial_mix_attempts") || 0); } catch { return 0; }
}
function setTrialMixAttempts(value) {
  try { sessionStorage.setItem("magicbook_trial_mix_attempts", String(value)); } catch { /* private browsing */ }
}
function scheduleTrialOnboarding() {
  if (!trialGuestMode || trialOnboardingStorageHas(TRIAL_ONBOARDING_KEY) || trialOnboardingStorageHas(TRIAL_ONBOARDING_SKIP_KEY)) return;
  window.setTimeout(() => startTrialOnboarding(), 650);
}
function trialOnboardingTarget(selector) {
  document.querySelectorAll(".trial-onboarding-target").forEach(el => el.classList.remove("trial-onboarding-target"));
  const target = document.querySelector(selector);
  const spotlight = document.getElementById("trialOnboardingSpotlight");
  if (target) {
    target.classList.add("trial-onboarding-target");
    const rect = target.getBoundingClientRect();
    if (spotlight) {
      const pad = target.matches(".qms-pill") ? 5 : 9;
      spotlight.style.left = `${Math.max(8, rect.left - pad)}px`;
      spotlight.style.top = `${Math.max(8, rect.top - pad)}px`;
      spotlight.style.width = `${Math.min(window.innerWidth - 16, rect.width + pad * 2)}px`;
      spotlight.style.height = `${Math.min(window.innerHeight - 16, rect.height + pad * 2)}px`;
      spotlight.classList.add("is-visible");
    }
    requestAnimationFrame(positionTrialOnboardingCard);
  } else if (spotlight) {
    spotlight.classList.remove("is-visible");
  }
  return target;
}
function positionTrialOnboardingCard() {
  const guide = document.getElementById("trialOnboarding");
  const card = guide?.querySelector(".trial-onboarding-card");
  const target = guide?.querySelector(".trial-onboarding-target");
  if (!guide || !card || !target) return;
  const targetRect = target.getBoundingClientRect();
  const cardRect = card.getBoundingClientRect();
  const gap = 18;
  const canPlaceBelow = targetRect.bottom + gap + cardRect.height <= window.innerHeight - 14;
  const top = canPlaceBelow
    ? targetRect.bottom + gap
    : Math.max(14, targetRect.top - cardRect.height - gap);
  const left = Math.max(14, Math.min(window.innerWidth - cardRect.width - 14, targetRect.left + targetRect.width / 2 - cardRect.width / 2));
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
  card.style.bottom = "auto";
  card.classList.toggle("is-above-target", !canPlaceBelow);
}
function renderTrialOnboardingStep() {
  const step = document.getElementById("trialOnboardingStep");
  const title = document.getElementById("trialOnboardingTitle");
  const text = document.getElementById("trialOnboardingText");
  const guide = document.getElementById("trialOnboarding");
  const content = [
    ["Inizia dai capitoli gratuiti", "Il capitolo 1 è aperto: libro e quiz sono disponibili, insieme a una selezione di audio demo.", ".chapter-card[data-chapter='1']"],
    ["Anche il capitolo 3 è gratuito", "Puoi studiare e fare il quiz anche dal capitolo 3, con alcuni audio aperti e altri Premium.", ".chapter-card[data-chapter='3']"],
    ["Scegli la modalità Quiz", "Apri Quiz per vedere subito quali capitoli puoi usare: 01 e 03 sono verdi, gli altri sono grigi e bloccati.", "#quizButton"],
    ["Hai 2 prove Mix Quiz 786", `Il Mix Quiz 786 include ${Math.max(0, 2 - getTrialMixAttempts())} prove dimostrative. Il limite è indicato prima di iniziare.`, "#qmsCardMix"]
  ][trialOnboardingStep];
  if (!content || !guide) return;
  if (step) step.textContent = String(trialOnboardingStep + 1);
  if (title) title.textContent = content[0];
  if (text) text.textContent = content[1];
  trialOnboardingTarget(content[2]);
}
function startTrialOnboarding() {
  const guide = document.getElementById("trialOnboarding");
  if (!guide || !trialGuestMode) return;
  trialOnboardingStep = 0;
  guide.classList.remove("hidden");
  renderTrialOnboardingStep();
}
function nextTrialOnboarding() {
  if (trialOnboardingStep === 2) openQuizModeScreen();
  if (trialOnboardingStep < 3) {
    trialOnboardingStep += 1;
    window.setTimeout(renderTrialOnboardingStep, trialOnboardingStep === 3 ? 180 : 0);
    return;
  }
  closeTrialOnboarding();
}
function closeTrialOnboarding() {
  neverShowTrialOnboarding();
  document.getElementById("trialOnboarding")?.classList.add("hidden");
  document.getElementById("trialOnboardingSpotlight")?.classList.remove("is-visible");
  document.querySelectorAll(".trial-onboarding-target").forEach(el => el.classList.remove("trial-onboarding-target"));
}
function skipTrialOnboarding() {
  trialOnboardingStorageSet(TRIAL_ONBOARDING_SKIP_KEY);
  closeTrialOnboarding();
}
function neverShowTrialOnboarding() {
  const never = document.getElementById("trialOnboardingNever");
  if (never?.checked) trialOnboardingStorageSet(TRIAL_ONBOARDING_KEY, true);
}

function getTrialGuestCredentials() {
  try {
    const read = key => localStorage.getItem(key) || sessionStorage.getItem(key) || "";
    const policyVersion = read("magicbook_trial_guest_policy");
    const policyMatches = policyVersion === FREE_TRIAL_POLICY_VERSION;
    const credentials = {
      trialId: read("magicbook_trial_id"),
      guestKey: policyMatches ? read("magicbook_trial_guest_key") : "",
      expiresAt: policyMatches ? Number(read("magicbook_trial_guest_expires") || 0) : 0,
      policyVersion
    };
    if (credentials.guestKey) {
      sessionStorage.setItem("magicbook_trial_id", credentials.trialId);
      sessionStorage.setItem("magicbook_trial_guest_key", credentials.guestKey);
      sessionStorage.setItem("magicbook_trial_guest_expires", String(credentials.expiresAt));
      sessionStorage.setItem("magicbook_trial_guest_policy", credentials.policyVersion);
    }
    return credentials;
  } catch { return { trialId: "", guestKey: "", expiresAt: 0, policyVersion: "" }; }
}

function saveTrialGuestCredentials(credentials) {
  const values = {
    magicbook_trial_id: credentials.trialId,
    magicbook_trial_guest_key: credentials.guestKey,
    magicbook_trial_guest_expires: String(credentials.expiresAt),
    magicbook_trial_guest_policy: FREE_TRIAL_POLICY_VERSION
  };
  Object.entries(values).forEach(([key, value]) => {
    localStorage.setItem(key, value);
    sessionStorage.setItem(key, value);
  });
}

async function startGuestTrial(options = {}) {
  const campaignEndsAt = Number(Storage.get(TRIAL_COUNTDOWN_KEY) || 0);
  if (campaignEndsAt > 0 && campaignEndsAt <= Date.now()) {
    openTrialPaywall("La prova gratuita di 7 giorni");
    return false;
  }
  let credentials = getTrialGuestCredentials();
  let trialId = credentials.trialId;
  if (!/^[a-zA-Z0-9_-]{16,80}$/.test(trialId)) trialId = `trial_${createDeviceId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  if (!credentials.guestKey || credentials.expiresAt <= Date.now() + 60000 || credentials.trialId !== trialId) {
    const response = await fetch("/api/trialAccess", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trialId }) });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.guestKey) {
      await showMessage("Prova gratuita", "Impossibile avviare la prova. Riprova tra poco.");
      return;
    }
    credentials = { trialId, guestKey: data.guestKey, expiresAt: Number(data.expiresAt), policyVersion: FREE_TRIAL_POLICY_VERSION };
    saveTrialGuestCredentials(credentials);
  }
  setupTrialMarketing(Math.min(credentials.expiresAt, campaignEndsAt || credentials.expiresAt));
  trialGuestMode = true;
  selectedChapter = isFreeTrialChapter(selectedChapter) ? selectedChapter : FREE_TRIAL_CHAPTERS[0];
  showChapters();
  decorateGuestTrialUI();
  if (!isFreeTrialChapter(options.openChapter)) scheduleTrialOnboarding();
  setAppRoute({ screen: "trialHub" }, { replace: options.replace === true });
  if (isFreeTrialChapter(options.openChapter)) openTrialBook(Number(options.openChapter));
  return true;
}
function openTrialChapterPicker() { startGuestTrial(); }
function closeTrialChapterPicker() { document.getElementById("trialChapterModal")?.classList.add("hidden"); }
function startFreeTrial(chapter) {
  if (!isFreeTrialChapter(chapter)) return;
  window.location.href = `/quiz/prova-gratis/capitolo-${Number(chapter)}`;
}
function startTrialBook(chapter) {
  if (!isFreeTrialChapter(chapter)) return;
  closeTrialChapterPicker();
  openTrialBook(Number(chapter));
}
async function openLockedTrialFeature(feature) {
  closeTrialChapterPicker();
  openTrialPaywall(feature);
}
function buildTrialHubChapters() {
  const container = document.getElementById("trialHubChapters");
  if (!container || container.childElementCount) return;
  for (let chapter = 1; chapter <= 25; chapter++) {
    const unlocked = isFreeTrialChapter(chapter);
    const card = document.createElement("article");
    card.className = `trial-hub-chapter${unlocked ? " is-open" : " is-locked"}`;
    card.innerHTML = `<span>${unlocked ? "APERTO" : "🔒"}</span><small>CAPITOLO</small><strong>${chapter}</strong><p>${unlocked ? "Libro e quiz disponibili" : "Contenuto Premium"}</p>`;
    card.addEventListener("click", () => unlocked ? startTrialBook(chapter) : openTrialPaywall(`Capitolo ${chapter}`));
    if (unlocked) {
      const quizButton = document.createElement("button");
      quizButton.type = "button";
      quizButton.textContent = "Quiz";
      quizButton.classList.add("tmm-nav");
      quizButton.addEventListener("click", event => { event.stopPropagation(); startFreeTrial(chapter); });
      card.appendChild(quizButton);
    }
    container.appendChild(card);
  }
}
function showTrialHub(options = {}) {
  hideAll();
  isTrialBookViewer = false;
  document.getElementById("trialHub")?.classList.remove("hidden");
  document.body.classList.add("public-mode", "trial-hub-mode");
  buildTrialHubChapters();
  currentScreen = "trialHub";
  globalThis.MagicFeatures?.present?.(currentScreen);
  setProfileIconVisible(false);
  setAppRoute({ screen: "trialHub" }, { replace: options.replace === true });
}
function openTrialPaywall(feature = "Questa funzione") {
  const title = document.getElementById("trialOfferTitle");
  const message = document.getElementById("trialOfferMessage");
  if (title) title.textContent = `${feature} è bloccato`;
  if (message) message.textContent = "Hai già visto il metodo in azione. Sblocca capitoli, audio, quiz e simulazioni per costruire una preparazione completa e arrivare all’esame più sicuro.";
  document.getElementById("trialOfferModal")?.classList.remove("hidden");
}
let trialPreviewTimer = null;
function startTrialPreview(feature) {
  clearInterval(trialPreviewTimer);
  const overlay = document.getElementById("trialPreview");
  const title = document.getElementById("trialPreviewTitle");
  const countdown = document.getElementById("trialPreviewCountdown");
  if (!overlay || !title || !countdown) return;
  title.textContent = feature;
  overlay.classList.remove("hidden");
  let seconds = 5;
  countdown.textContent = String(seconds);
  trialPreviewTimer = setInterval(() => {
    seconds -= 1;
    countdown.textContent = String(Math.max(0, seconds));
    if (seconds <= 0) {
      clearInterval(trialPreviewTimer);
      overlay.classList.add("hidden");
      openTrialPaywall(feature);
    }
  }, 1000);
}
function closeTrialOffer() {
  document.getElementById("trialOfferModal")?.classList.add("hidden");
  const title = document.getElementById("trialOfferTitle");
  const message = document.getElementById("trialOfferMessage");
  if (title) title.textContent = "Sblocca tutto MagicBook";
  if (message) message.textContent = "Continua con tutti i capitoli, gli audio, i quiz e le simulazioni per prepararti con un percorso completo.";
}
function openTrialJoinOffer(trial) {
  const choice = joinPlans.find(p => p.trial === trial);
  const wasOffered = choice?.button.hasAttribute("data-offer");
  closeTrialOffer();
  trialGuestMode = false;
  document.body.classList.remove("guest-trial-mode");
  showJoinScreen();
  if (choice && wasOffered === choice.button.hasAttribute("data-offer")) selectPackage(choice.button);
  window.scrollTo({ top: 0, behavior: "smooth" });
  document.getElementById("join")?.scrollTo?.({ top: 0, behavior: "smooth" });
}

function selectPackage(choice) {
  const choices = [...document.querySelectorAll('#join .plan-choice')];
  for (const option of choices) option.setAttribute('aria-pressed', String(option === choice));
  const note = choices.indexOf(choice) + 1;
  document.querySelectorAll('#join .plan-notes p').forEach((p,i) => { p.hidden = i !== note; });
}

// Capture the standard catalogue once, before any campaign changes the visible values.
const joinPlans = [...document.querySelectorAll('#join .plan-choice')].map(button => ({
  button, days:Number(button.dataset.days), price:button.querySelector('b').textContent,
  name:button.querySelector('small').textContent,
  trial:document.querySelector(`.trial-offer-plans [data-plan="${button.dataset.days}"]`)
}));
function syncStarterOffer() {
  const promo = window.MagicStarter?.offer();
  const renewal = document.querySelector("#renewPopupOverlay .renew-bn-message");
  if (renewal) renewal.textContent = getExpiredBanglaMessage();
  if (promo) {
    for (const ticket of document.querySelectorAll("[data-starter-link]")) {
      ticket.querySelector("span").textContent = promo.headline;
      ticket.querySelector("small").textContent = promo.until + " পর্যন্ত";
    }
    const pitch = document.querySelector("#join .starter-pitch");
    pitch.querySelector("small span[lang=bn]").textContent = promo.until + " পর্যন্ত";
    pitch.querySelector("strong").textContent = promo.headline;
    pitch.querySelector(":scope > span").textContent = promo.details;
  }
  for (const regular of joinPlans) {
    const {button, trial} = regular;
    const deal = promo?.plans.find(p => p.baseDays === regular.days);
    const plan = deal || regular;
    if (button.hasAttribute("data-offer") !== !!deal && button.getAttribute("aria-pressed") === "true") {
      selectPackage(null);
    }
    button.toggleAttribute("data-offer", !!deal);
    button.toggleAttribute("data-featured", !!deal && deal === promo.featured);
    button.dataset.days = String(plan.days);
    button.querySelector("strong").textContent = toBanglaDigits(plan.days) + " দিন";
    button.querySelector("small").textContent = plan.name + (deal ? " · অফার" : "");
    button.querySelector("b").textContent = plan.price;
    if (trial) {
      trial.querySelector("small").textContent = plan.days + " GIORNI";
      trial.querySelector("strong").textContent = plan.price;
    }
  }
}
window.addEventListener("magicbook:starter-change", syncStarterOffer);
document.addEventListener("DOMContentLoaded", syncStarterOffer, {once:true});
document.addEventListener("click", event => {
  const link = event.target.closest?.("a[data-starter-link]");
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  event.preventDefault();
  showJoinScreen({offer:true});
  window.scrollTo({top:0,behavior:"instant"});
});

function leavePackages() {
  if (history.state?.fromOffer) return history.back();
  if (getCurrentSessionPhone() && !trialGuestMode) return showHome();
  showLandingScreen();
}

function showJoinScreen(options = {}) {
  window.MagicStarter?.refresh();
  syncStarterOffer();
  const join = document.getElementById("join");
  const fromOffer = options.offer === true || (options.replace && history.state?.fromOffer === true);
  const member = !!getCurrentSessionPhone() && !trialGuestMode;
  const accountLink = join.querySelector(".pricing-header a");
  accountLink.hidden = member;
  selectPackage(fromOffer ? join.querySelector(".plan-choice[data-featured]") : null);
  hideAll();
  document.getElementById("join")?.classList.remove("hidden");
  globalThis.MagicFeatures?.optional("welcome");
  setChapterMode(false);
  document.body.classList.add("public-mode");
  updateProfileUI(false);
  setProfileIconVisible(false);
  setLoggedOutChrome();
  document.getElementById("join")?.scrollTo?.(0,0);
  currentScreen = "join";
  globalThis.MagicFeatures?.present?.(currentScreen);
  setAppRoute({ screen: "join", fromOffer }, { replace: options.replace === true });
}

function showAboutScreen(options = {}) {
  hideAll();
  document.getElementById("about")?.classList.remove("hidden");
  globalThis.MagicFeatures?.optional("welcome");
  setChapterMode(false);
  document.body.classList.add("public-mode");
  updateProfileUI(false);
  setProfileIconVisible(false);
  setLoggedOutChrome();
  currentScreen = "about";
  globalThis.MagicFeatures?.present?.(currentScreen);
  setAppRoute({ screen: "about" }, { replace: options.replace === true });
  requestAnimationFrame(animateFollowerCounters);
}

function formatCompactCount(value) {
  if (value >= 1000000) return `${Math.floor(value / 1000000)}M`;
  if (value >= 1000) return `${Math.floor(value / 1000)}K`;
  return String(Math.floor(value));
}

function animateFollowerCounters() {
  document.querySelectorAll(".follower-count").forEach(counter => {
    const target = Number(counter.dataset.count || "0");
    if (!target) return;
    const duration = 1500;
    const startTime = performance.now();

    function tick(now) {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      counter.textContent = formatCompactCount(target * eased);
      if (progress < 1) requestAnimationFrame(tick);
      else counter.textContent = formatCompactCount(target);
    }

    requestAnimationFrame(tick);
  });
}

function openJoinWhatsApp(price, duration) {
  const promo = window.MagicStarter?.offer();
  const deal = promo?.plans.find(p => p.days === Number(duration) && p.price === price);
  const days = {"30":"৩০", "90":"৯০", "365":"৩৬৫"}[duration];
  const renew = getCurrentSessionPhone() && !trialGuestMode;
  const msgText = deal
    ? "আসসালামু আলাইকুম পিয়াল স্যার, আমি " + promo.until + " পর্যন্ত চলা অফারে " + deal.price + "-এ Magic Book-এর " + deal.label + "ের " + deal.name + " প্যাকেজ " + (renew ? "রিনিউ করতে চাই।" : "নিতে চাই।")
    : days && price
    ? "আসসালামু আলাইকুম পিয়াল স্যার, আমি Magic Book-এর " + days + " দিনের প্যাকেজ (" + price + ") " + (renew ? "রিনিউ করতে চাই।" : "নিতে চাই।")
    : "আসসালামু আলাইকুম পিয়াল স্যার, আমি Magic Book-এর প্যাকেজ সম্পর্কে জানতে চাই।";
  const url = `https://wa.me/${RENEW_WHATSAPP_NUMBER}?text=${encodeURIComponent(msgText)}`;
  openExternalUrl(url);
}

function updateLoginTimeGreeting(now = new Date()) {
  const greeting = document.querySelector("[data-login-time-greeting]");
  if (!greeting) return;
  const hour = now.getHours();
  greeting.textContent = hour >= 5 && hour < 12
    ? "Good morning"
    : hour >= 12 && hour < 17
      ? "Good afternoon"
      : hour >= 17 && hour < 22
        ? "Good evening"
        : "Good night";
}

function showLoginScreen(message = "", options = {}) {
  hideAll();
  pendingOtpLogin = null;
  if (options.preservePromoCode !== true) pendingPromoLoginCode = "";
  hideOtpUI();
  document.getElementById("login")?.classList.remove("hidden");
  globalThis.MagicFeatures?.optional("welcome");
  globalThis.MagicFeatures?.optional("login");
  updateLoginTimeGreeting();
  setChapterMode(false);
  const err = document.getElementById("err");
  if (err) err.textContent = message;
  setLoginFieldInvalid(document.getElementById("user"), false);
  setLoginFieldInvalid(document.getElementById("adminPassword"), false);
  setLoginButtonBusy(document.querySelector("#login .login-submit"), false);
  updateProfileUI(false);
  setProfileIconVisible(false);
  setLoggedOutChrome();
  currentScreen = "login";
  globalThis.MagicFeatures?.present?.(currentScreen);
  document.title = "MagicBook | Accesso";
  setAppRoute({ screen: "login" }, { replace: options.replace === true });
  updateLoginButtonState();
}

function getCurrentSessionPhone() {
  const session = readStoredSession();
  return session?.phone || Storage.get(KEYS.phone) || "";
}

function getCurrentSessionDeviceId() {
  const session = readStoredSession();
  return Storage.get(KEYS.deviceId) || session?.deviceId || getDeviceId();
}

function syncAppUtilityLayout() {
  const root = document.documentElement;
  const adminEntry = document.getElementById("adminEntryBtn");
  const profile = document.getElementById("profileBtn");
  const header = document.getElementById("appHeader");
  const menu = header?.querySelector(".menu-btn");
  const isVisible = element => Boolean(element && !element.classList.contains("hidden"));
  const headerVisible = Boolean(header?.classList.contains("is-visible"));
  const adminVisible = isVisible(adminEntry) && !adminEntry.closest('.member-utilities');
  const profileVisible = isVisible(profile) && !profile.closest('.member-utilities');
  const menuVisible = Boolean(headerVisible && menu && !menu.classList.contains("menu-btn-hidden"));
  const utilityCount = Number(adminVisible) + Number(profileVisible) + Number(menuVisible);

  root.dataset.appUtilityCount = String(utilityCount);
  root.dataset.appAdminVisible = String(adminVisible);
  root.dataset.appProfileVisible = String(profileVisible);
  root.dataset.appMenuVisible = String(menuVisible);
}

function updateProfileUI(isLoggedIn = true) {
  const profileBtn = document.getElementById("profileBtn");
  const profilePanel = document.getElementById("profilePanel");
  const userPhone = document.getElementById("userPhone");
  if (!profileBtn || !profilePanel) return;

  const phone = isLoggedIn ? getCurrentSessionPhone() : "";
  profileBtn.classList.toggle("hidden", !phone);
  profilePanel.classList.add("hidden");
  profileBtn.setAttribute("aria-expanded", "false");
  if (userPhone) userPhone.textContent = phone || "";
  window.AccountRole?.render(document.getElementById("profileRoleBadge"), phone ? getCurrentAccessToken() : "");
  syncAppUtilityLayout();
}

function setProfileIconVisible(visible) {
  const profileBtn = document.getElementById("profileBtn");
  const profilePanel = document.getElementById("profilePanel");
  if (!profileBtn) return;

  const hasPhone = Boolean(getCurrentSessionPhone());
  profileBtn.classList.toggle("hidden", !visible || !hasPhone);
  // L'accesso admin è indipendente dal pannello profilo: alcune schermate
  // nascondono il profilo, ma non devono far sparire l'ingresso admin.
  updateAdminEntryVisibility();
  if (!visible) {
    profilePanel?.classList.add("hidden");
    profileBtn.setAttribute("aria-expanded", "false");
  }
  syncAppUtilityLayout();
}

function setWhatsAppVisible(visible) {
  document.getElementById("whatsappBtn")?.classList.toggle("hidden", !visible);
}

function setLoggedOutChrome() {
  setWhatsAppVisible(false);
  updateAdminEntryVisibility();
}

function setLoggedInChrome() {
  setWhatsAppVisible(true);
}

function setupProfileUI() {
  const profileBtn = document.getElementById("profileBtn");
  const profilePanel = document.getElementById("profilePanel");
  const logoutBtn = document.getElementById("logoutBtn");
  if (!profileBtn || !profilePanel || !logoutBtn) return;

  profileBtn.setAttribute("aria-haspopup", "dialog");
  profileBtn.addEventListener("click", async event => {
    event.stopPropagation();
    if (appActionGate.isBusy() || profileBtn.getAttribute("aria-busy") === "true") return;
    if (!window.MagicMemberProfile) {
      profileBtn.setAttribute("aria-busy","true");
      try { await window.MagicFeatures.load("profile"); }
      catch { /* The original account panel still provides logout if offline. */ }
      finally { profileBtn.removeAttribute("aria-busy"); }
    }
    if (currentScreen !== "home" || !getCurrentSessionPhone()) return;
    if (window.MagicMemberProfile) return window.MagicMemberProfile.open();
    const phone = getCurrentSessionPhone();
    const userPhone = document.getElementById("userPhone");
    if (userPhone) userPhone.textContent = phone || "";
    window.AccountRole?.render(document.getElementById("profileRoleBadge"), phone ? getCurrentAccessToken() : "");
    profilePanel.classList.toggle("hidden");
    profileBtn.setAttribute("aria-expanded", profilePanel.classList.contains("hidden") ? "false" : "true");
  });

  profilePanel.addEventListener("click", event => event.stopPropagation());

  document.addEventListener("click", () => {
    profilePanel.classList.add("hidden");
    profileBtn.setAttribute("aria-expanded", "false");
  });

  logoutBtn.addEventListener("click", () => {
    logout(true, "manual");
    window.location.href = "/";
  });
}

/***********************
 * POPUP RINNOVO
 ***********************/
function toBanglaDigits(value) {
  const digits = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
  return String(value).replace(/\d/g, digit => digits[Number(digit)] || digit);
}

function getExpiringBanglaMessage(daysLeft) {
  return [
    "আসসালামু আলাইকুম,",
    `আপনার MagicBook অ্যাক্সেস আর মাত্র ${toBanglaDigits(daysLeft)} দিন বাকি আছে। পড়াশোনার ছন্দ একবার ভেঙে গেলে তা আবার শুরু করা কঠিন হয়ে যায়। আপনার প্রস্তুতির গতি ধরে রাখতে এখনই রিনিউ করে নিন।`,
    "",
    "✅ রিনিউ প্ল্যান:",
    globalThis.MagicStarter?.offer()?.summary || "🔹 ১০ ইউরো = ৩০ দিন\n🔹 ২০ ইউরো = ৯০ দিন (সবচেয়ে জনপ্রিয়)\n🔹 ৪০ ইউরো = ৩৬৫ দিন (পুরো বছরের জন্য নিশ্চিন্ত)",
    "",
    "📲 রিনিউ করতে আমাদের এই নাম্বারে হোয়াটসঅ্যাপ করুন: +39 366 358 4525।",
    "পড়াশোনার ছন্দে থাকুন, সফলতার পথে এগিয়ে থাকুন!",
    "Tmm Bangla Patente"
  ].join("\n");
}

function getExpiredBanglaMessage() {
  return [
    "আসসালামু আলাইকুম,",
    "আপনার ম্যাজিকবুক-এর মেয়াদ শেষ হয়ে গেছে। লক্ষ্য পূরণের পথে থেমে থাকা চলবে না! পড়াশোনার ছন্দ ফিরে পেতে এবং ম্যাজিকবুক-এর সব সুবিধা পেতে আজই রিনিউ করুন।",
    "",
    "📅 আপনার জন্য প্ল্যান:",
    globalThis.MagicStarter?.offer()?.summary || "📍 ৩০ দিন = ১০€ | ৯০ দিন = ২০€ | ৩৬৫ দিন = ৪০€",
    "",
    "সরাসরি যোগাযোগ করুন এই নাম্বারে: +39 366 358 4525।",
    "পড়াশোনা হোক আরও সহজ ও আনন্দময়!",
    "Tmm Bangla Patente"
  ].join("\n");
}

function getPromoBanglaMessage() {
  return [
    "আসসালামু আলাইকুম,",
    "",
    "আশা করি TMM Bangla Patente-এর ৫ দিনের Promo Access আপনার ভালো লেগেছে। এই সময়ে আপনি আমাদের এমন একটি সম্পূর্ণ স্টাডি সিস্টেম দেখেছেন, যা ইতালির ড্রাইভিং পরীক্ষার প্রস্তুতিকে আরও সহজ, গোছানো এবং আত্মবিশ্বাসী করে।",
    "",
    "MagicBook-এ আপনি পাচ্ছেন:",
    "✅ অধ্যায়ভিত্তিক বই ও ৭৮৬টি Magic Quiz",
    "✅ ৩০ প্রশ্নের Mix Quiz ও পরীক্ষার অনুশীলন",
    "✅ ইতালিয়ান–বাংলা Dictionary, অডিও ও অনুবাদ",
    "✅ ভুল উত্তরের ব্যাখ্যা, ছবি ও সহজ রিভিশন",
    "✅ নিয়মিত নতুন অডিও, অনুবাদ, ব্যাখ্যা ও ফিচার আপডেট",
    "",
    "আমাদের লক্ষ্য শুধু প্রশ্ন মুখস্থ করানো নয়—কঠিন বিষয় সহজভাবে বুঝিয়ে প্রতিদিনের পড়াশোনাকে কার্যকর করা। নিয়মিত এই সিস্টেম অনুসরণ করলে আপনার প্রস্তুতি আরও শক্ত হবে এবং পরীক্ষার দিন আত্মবিশ্বাস বাড়বে।",
    "",
    "সব প্ল্যানেই সম্পূর্ণ সিস্টেম ও ভবিষ্যৎ আপডেট অন্তর্ভুক্ত:",
    globalThis.MagicStarter?.offer()?.summary || "• ৩০ দিন — ১০€\n• ৯০ দিন — ২০€ (সবচেয়ে জনপ্রিয়)\n• ৩৬৫ দিন — ৪০€",
    "",
    "প্ল্যানের বিস্তারিত দেখুন এবং আপনার জন্য সঠিকটি বেছে নিন:",
    "https://tmmmagic.eu/join",
    "",
    "অ্যাক্টিভ করতে বা কোনো প্রশ্ন থাকলে WhatsApp-এ লিখুন: +39 366 358 4525",
    "",
    "TMM Bangla Patente"
  ].join("\n");
}

function showBanglaRenewPopup(message, daysLeft = null) {
  window.MagicBookOffers?.dismissForNotice();
  const old = document.getElementById("renewPopupOverlay");
  if (old) old.remove();

  if (!document.getElementById("renewPopupBanglaStyles")) {
    const style = document.createElement("style");
    style.id = "renewPopupBanglaStyles";
    style.textContent = `
      @keyframes renewSlideUp {
        from { opacity: 0; transform: translateY(24px) scale(0.96); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      #renewPopupBox {
        animation: renewSlideUp 0.34s cubic-bezier(0.22,1,0.36,1) both;
      }
      .renew-bn-message {
        white-space: pre-line;
        color: #1f2937;
        font-size: 15px;
        line-height: 1.62;
        text-align: left;
      }
      .renew-bn-badge {
        display: inline-flex;
        margin-bottom: 14px;
        padding: 6px 12px;
        border-radius: 999px;
        background: #fff7ed;
        color: #c2410c;
        font-size: 12px;
        font-weight: 900;
      }
      .renew-bn-actions {
        display: grid;
        grid-template-columns: 1fr;
        gap: 10px;
        margin-top: 18px;
      }
      .renew-bn-primary,
      .renew-bn-secondary {
        min-height: 46px;
        border-radius: 14px;
        font-weight: 900;
      }
      .renew-bn-primary {
        background: linear-gradient(135deg, #16a34a, #22c55e);
        color: #ffffff;
      }
      .renew-bn-secondary {
        background: #f8fafc;
        color: #64748b;
        border: 1px solid #e2e8f0;
        box-shadow: none;
      }
    `;
    document.head.appendChild(style);
  }

  const overlay = document.createElement("div");
  overlay.id = "renewPopupOverlay";
  overlay.style.cssText = [
    "position:fixed;inset:0;",
    "background:rgba(10,10,30,0.62);",
    "backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);",
    "z-index:999999;",
    "display:flex;align-items:center;justify-content:center;",
    "padding:18px;"
  ].join("");

  const box = document.createElement("div");
  box.id = "renewPopupBox";
  box.style.cssText = [
    "background:#ffffff;",
    "width:100%;max-width:480px;",
    "max-height:calc(100dvh - 36px);overflow:auto;",
    "border-radius:24px;",
    "padding:22px 18px 18px;",
    "box-shadow:0 32px 80px rgba(0,0,0,0.24);",
    "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;"
  ].join("");

  const badge = document.createElement("div");
  badge.className = "renew-bn-badge";
  badge.textContent = daysLeft === null ? "Accesso scaduto" : `${toBanglaDigits(daysLeft)} দিন বাকি`;

  const text = document.createElement("div");
  text.className = "renew-bn-message";
  text.textContent = message;

  const actions = document.createElement("div");
  actions.className = "renew-bn-actions";

  const primary = document.createElement("button");
  primary.type = "button";
  primary.className = "renew-bn-primary";
  primary.textContent = "WhatsApp";
  primary.onclick = () => {
    const shown = text.textContent;
    window.MagicStarter?.refresh();
    if (text.textContent !== shown) return;
    const url = `https://wa.me/${RENEW_WHATSAPP_NUMBER}?text=${encodeURIComponent(shown)}`;
    openExternalUrl(url);
    overlay.remove();
  };

  const secondary = document.createElement("button");
  secondary.type = "button";
  secondary.className = "renew-bn-secondary";
  secondary.textContent = "পরে";
  secondary.onclick = () => overlay.remove();

  actions.appendChild(primary);
  actions.appendChild(secondary);
  box.appendChild(badge);
  box.appendChild(text);
  box.appendChild(actions);
  overlay.appendChild(box);
  overlay.addEventListener("click", event => {
    if (event.target === overlay) overlay.remove();
  });
  document.body.appendChild(overlay);
}

function showExpiredRenewPopup() {
  showBanglaRenewPopup(getExpiredBanglaMessage(), null);
}

/***********************
 * WHAT'S NEW POPUP
 ***********************/
const WHATS_NEW_ARTWORK = "icons/ui%20mobile.svg";
const WHATS_NEW_CAMPAIGN_ID = "mobile-ui-2026-08";
const WHATS_NEW_MAX_SHOWS_PER_USER = 3;
const WHATS_NEW_SHOW_COUNT_PREFIX = "whats_new_popup_show_count:";
let whatsNewPopupShownThisVisit = false;
let whatsNewPopupRetryTimer = null;

function getWhatsNewPopupCountKey() {
  const phone = normalizePhone(getCurrentSessionPhone());
  return phone ? `${WHATS_NEW_SHOW_COUNT_PREFIX}${WHATS_NEW_CAMPAIGN_ID}:${phone}` : "";
}

function getWhatsNewPopupShowCount() {
  const key = getWhatsNewPopupCountKey();
  if (!key) return WHATS_NEW_MAX_SHOWS_PER_USER;
  const count = Number.parseInt(Storage.get(key) || "0", 10);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

function hasReachedWhatsNewPopupLimit() {
  return getWhatsNewPopupShowCount() >= WHATS_NEW_MAX_SHOWS_PER_USER;
}

function recordWhatsNewPopupShown() {
  const key = getWhatsNewPopupCountKey();
  if (!key) return;
  const nextCount = Math.min(WHATS_NEW_MAX_SHOWS_PER_USER, getWhatsNewPopupShowCount() + 1);
  Storage.set(key, String(nextCount));
}

function resetWhatsNewPopupForNextLogin() {
  if (whatsNewPopupRetryTimer) {
    window.clearTimeout(whatsNewPopupRetryTimer);
    whatsNewPopupRetryTimer = null;
  }
  document.getElementById("whatsNewPopupOverlay")?.remove();
  whatsNewPopupShownThisVisit = false;
}

function isWhatsNewPopupAllowed() {
  if (whatsNewPopupShownThisVisit) return false;
  if (trialGuestMode || !getCurrentSessionPhone()) return false;
  if (hasReachedWhatsNewPopupLimit()) return false;
  if (hasVisibleBlockingPopup()) return false;
  return true;
}

function maybeShowWhatsNewPopup() {
  if (whatsNewPopupShownThisVisit || whatsNewPopupRetryTimer) return;
  if (trialGuestMode || !getCurrentSessionPhone()) return;
  if (hasReachedWhatsNewPopupLimit()) return;

  const tryToShow = () => {
    whatsNewPopupRetryTimer = null;
    if (whatsNewPopupShownThisVisit || trialGuestMode || !getCurrentSessionPhone()) return;
    if (hasReachedWhatsNewPopupLimit()) return;

    if (!isWhatsNewPopupAllowed()) {
      whatsNewPopupRetryTimer = window.setTimeout(tryToShow, 900);
      return;
    }

    showWhatsNewPopup();
  };

  whatsNewPopupRetryTimer = window.setTimeout(tryToShow, 140);
}

function showWhatsNewPopup() {
  if (!isWhatsNewPopupAllowed()) return;

  recordWhatsNewPopupShown();
  whatsNewPopupShownThisVisit = true;
  const previouslyFocused = document.activeElement;
  const overlay = document.createElement("div");
  overlay.id = "whatsNewPopupOverlay";
  overlay.className = "whats-new-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "whatsNewPopupTitle");

  const card = document.createElement("div");
  card.className = "whats-new-card";

  const title = document.createElement("h2");
  title.id = "whatsNewPopupTitle";
  title.className = "sr-only";
  title.textContent = "Cosa c'e di nuovo";

  const artwork = document.createElement("img");
  artwork.className = "whats-new-artwork";
  artwork.src = WHATS_NEW_ARTWORK;
  artwork.alt = "Anteprima della nuova interfaccia mobile di MagicBook";

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "whats-new-close";
  closeButton.setAttribute("aria-label", "Chiudi le novita");
  closeButton.innerHTML = "<span aria-hidden=\"true\">&times;</span>";

  const understoodButton = document.createElement("button");
  understoodButton.type = "button";
  understoodButton.className = "whats-new-understood";
  understoodButton.textContent = "Capito";

  const closePopup = () => {
    if (!overlay.isConnected || overlay.classList.contains("is-closing")) return;
    overlay.classList.add("is-closing");
    window.setTimeout(() => {
      overlay.remove();
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
      maybeShowWhatsAppGroupPopup();
    }, 180);
  };

  closeButton.addEventListener("click", closePopup);
  understoodButton.addEventListener("click", closePopup);
  overlay.addEventListener("click", event => {
    if (event.target === overlay) closePopup();
  });
  overlay.addEventListener("keydown", event => {
    if (event.key === "Escape") closePopup();
    if (event.key === "Tab") {
      event.preventDefault();
      const nextButton = event.shiftKey
        ? (document.activeElement === closeButton ? understoodButton : closeButton)
        : (document.activeElement === understoodButton ? closeButton : understoodButton);
      nextButton.focus({ preventScroll: true });
    }
  });

  card.appendChild(title);
  card.appendChild(artwork);
  card.appendChild(closeButton);
  card.appendChild(understoodButton);
  overlay.appendChild(card);
  document.body.appendChild(overlay);
  window.requestAnimationFrame(() => closeButton.focus({ preventScroll: true }));
}

/***********************
 * WHATSAPP GROUP POPUP
 ***********************/
const WHATSAPP_GROUP_CLICKED_KEY = "whatsapp_group_joined_or_clicked";
const WHATSAPP_GROUP_DISMISSED_AT_KEY = "whatsapp_group_popup_dismissed_at";
const WHATSAPP_GROUP_DISMISS_MS = 7 * 24 * 60 * 60 * 1000;

const WHATSAPP_GROUP_POPUP_TEXT = {
  bn: {
    title: "MagicBook WhatsApp গ্রুপে যোগ দিন",
    message: "অ্যাপের খবর, সাহায্য ও নতুন আপডেট পেতে আমাদের অফিসিয়াল WhatsApp গ্রুপে যোগ দিন।",
    primary: "গ্রুপে যোগ দিন",
    secondary: "এখন নয়",
    note: "পরে চাইলে আবার যোগ দিতে পারবেন।"
  },
  it: {
    title: "Unisciti al gruppo WhatsApp MagicBook",
    message: "Ricevi aggiornamenti e aiuto per usare l’app nel gruppo WhatsApp ufficiale.",
    primary: "Unisciti al gruppo",
    secondary: "Non ora",
    note: "Potrai unirti più tardi."
  }
};

function hasVisibleBlockingPopup() {
  const quizModeOverlay = document.getElementById("quizModeOverlay");
  const menuOverlay = document.getElementById("menuOverlay");

  return Boolean(
    document.getElementById("sectionLoading") ||
    document.getElementById("quizBankIntroOverlay") ||
    document.getElementById("offerPopupOverlay") ||
    window.MagicMemberProfile?.isOpen() ||
    document.getElementById("renewPopupOverlay") ||
    document.getElementById("whatsNewPopupOverlay") ||
    document.getElementById("whatsappGroupPopupOverlay") ||
    quizModeOverlay?.classList.contains("qms-visible") ||
    menuOverlay?.classList.contains("overlay-visible")
  );
}

function getWhatsAppGroupDismissedAt() {
  const value = Number(Storage.get(WHATSAPP_GROUP_DISMISSED_AT_KEY) || 0);
  return Number.isFinite(value) ? value : 0;
}

function isWhatsAppGroupPopupAllowed() {
  if (currentScreen !== "home") return false;
  if (!getCurrentSessionPhone()) return false;
  if (Storage.get(WHATSAPP_GROUP_CLICKED_KEY) === "true") return false;
  if (Date.now() - getWhatsAppGroupDismissedAt() < WHATSAPP_GROUP_DISMISS_MS) return false;
  if (hasVisibleBlockingPopup()) return false;
  return true;
}

function maybeShowWhatsAppGroupPopup() {
  setTimeout(() => {
    if (isWhatsAppGroupPopupAllowed()) showWhatsAppGroupPopup();
  }, 360);
}

function openWhatsAppGroupLink() {
  const groupCode = WHATSAPP_GROUP_CODE;
  const normalLink = "https://chat.whatsapp.com/" + groupCode;
  const isAndroid = /Android/i.test(navigator.userAgent);

  if (isAndroid) {
    const intentUrl =
      "intent://chat.whatsapp.com/" +
      groupCode +
      "#Intent;scheme=https;package=com.whatsapp;end";

    window.location.href = intentUrl;

    setTimeout(() => {
      openExternalUrl(normalLink);
    }, 1200);

    return;
  }

  openExternalUrl(normalLink);
}

// Shared authored-modal behavior. The login variant inherits #login's palette;
// the WhatsApp invitation keeps its established body-level surface and actions.
function mountAppPopup(overlay, { focusable, returnFocus, bodyClass, onDismiss }) {
  return window.MagicBookPopup.mount(overlay, { focusable, returnFocus, bodyClass, onDismiss });
}

let dismissLoginPendingPopup = null;
function showLoginPendingPopup(returnFocus) {
  dismissLoginPendingPopup?.({ restoreFocus: false });
  const screen = document.getElementById("login");
  const template = document.getElementById("loginPendingTemplate");
  if (!template || screen?.classList.contains("hidden") || navigator.onLine === false) return;
  const overlay = template.content.firstElementChild.cloneNode(true);
  screen.appendChild(overlay);
  const focusable = Array.from(overlay.querySelectorAll("button"));
  const close = options => {
    if (dismissLoginPendingPopup !== close) return;
    dismissLoginPendingPopup = null;
    window.removeEventListener("pagehide", onLeave);
    window.removeEventListener("magicbook:before-offline-notice", onLeave);
    unmount(options);
  };
  const onLeave = () => close({ restoreFocus: false });
  const unmount = mountAppPopup(overlay, {
    focusable, returnFocus, bodyClass: "login-pending-popup-open", onDismiss: close
  });
  dismissLoginPendingPopup = close;
  focusable.forEach(button => button.addEventListener("click", () => close()));
  window.addEventListener("pagehide", onLeave);
  // The offline owner sends this before it records background inert states.
  window.addEventListener("magicbook:before-offline-notice", onLeave);
}

function showWhatsAppGroupPopup() {
  if (!isWhatsAppGroupPopupAllowed()) return;

  let lang = "bn";
  let isClosed = false;
  const previouslyFocused = document.activeElement;

  const overlay = document.createElement("div");
  overlay.id = "whatsappGroupPopupOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "whatsappGroupPopupTitle");
  overlay.setAttribute("aria-describedby", "whatsappGroupPopupMessage");

  const card = document.createElement("div");
  card.id = "whatsappGroupPopupCard";

  const accent = document.createElement("div");
  accent.className = "wgp-accent";
  accent.setAttribute("aria-hidden", "true");

  const content = document.createElement("div");
  content.className = "wgp-content";

  const topbar = document.createElement("div");
  topbar.className = "wgp-topbar";

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "wgp-close";

  const langToggle = document.createElement("div");
  langToggle.className = "wgp-lang";
  langToggle.setAttribute("role", "group");

  const bnBtn = document.createElement("button");
  bnBtn.type = "button";
  bnBtn.textContent = "বাংলা";

  const itBtn = document.createElement("button");
  itBtn.type = "button";
  itBtn.textContent = "IT";

  const icon = document.createElement("div");
  icon.className = "wgp-icon";
  icon.setAttribute("aria-hidden", "true");
  const iconImg = document.createElement("img");
  iconImg.src = "assets/images/whatsapp.png";
  iconImg.alt = "";
  icon.appendChild(iconImg);

  const title = document.createElement("h2");
  title.id = "whatsappGroupPopupTitle";
  title.className = "wgp-title";

  const message = document.createElement("p");
  message.id = "whatsappGroupPopupMessage";
  message.className = "wgp-message";

  const actions = document.createElement("div");
  actions.className = "wgp-actions";

  const primary = document.createElement("button");
  primary.type = "button";
  primary.className = "wgp-action-pill wgp-primary";
  const primaryIcon = document.createElement("span");
  primaryIcon.className = "wgp-action-icon";
  primaryIcon.setAttribute("aria-hidden", "true");
  const primaryIconImg = document.createElement("img");
  primaryIconImg.src = "assets/images/whatsapp.png";
  primaryIconImg.alt = "";
  const primaryLabel = document.createElement("span");
  primaryLabel.className = "wgp-action-label";
  primaryIcon.appendChild(primaryIconImg);
  primary.appendChild(primaryIcon);
  primary.appendChild(primaryLabel);

  const secondary = document.createElement("button");
  secondary.type = "button";
  secondary.className = "wgp-action-pill wgp-secondary";
  const secondaryIcon = document.createElement("span");
  secondaryIcon.className = "wgp-action-icon wgp-action-icon--later";
  secondaryIcon.setAttribute("aria-hidden", "true");
  const secondaryLabel = document.createElement("span");
  secondaryLabel.className = "wgp-action-label";
  secondary.appendChild(secondaryIcon);
  secondary.appendChild(secondaryLabel);

  const note = document.createElement("p");
  note.className = "wgp-note";

  function renderLanguage() {
    const text = WHATSAPP_GROUP_POPUP_TEXT[lang];
    card.setAttribute("lang", lang);
    title.textContent = text.title;
    message.textContent = text.message;
    primaryLabel.textContent = text.primary;
    secondaryLabel.textContent = text.secondary;
    note.textContent = text.note;
    closeBtn.setAttribute("aria-label", lang === "bn" ? "পপ-আপ বন্ধ করুন" : "Chiudi");
    langToggle.setAttribute("aria-label", lang === "bn" ? "ভাষা বেছে নিন" : "Scegli lingua");
    bnBtn.setAttribute("aria-label", lang === "bn" ? "বাংলা, নির্বাচিত" : "Bangla");
    itBtn.setAttribute("aria-label", lang === "it" ? "Italiano, selezionato" : "Italiano");
    bnBtn.classList.toggle("is-active", lang === "bn");
    itBtn.classList.toggle("is-active", lang === "it");
    bnBtn.setAttribute("aria-pressed", lang === "bn" ? "true" : "false");
    itBtn.setAttribute("aria-pressed", lang === "it" ? "true" : "false");
  }

  function closePopup({ joined = false } = {}) {
    if (isClosed) return;
    isClosed = true;
    if (joined) Storage.set(WHATSAPP_GROUP_CLICKED_KEY, "true");
    else Storage.set(WHATSAPP_GROUP_DISMISSED_AT_KEY, String(Date.now()));
    unmount();
  }

  bnBtn.addEventListener("click", () => {
    lang = "bn";
    renderLanguage();
  });

  itBtn.addEventListener("click", () => {
    lang = "it";
    renderLanguage();
  });

  primary.addEventListener("click", () => {
    closePopup({ joined: true });
    openWhatsAppGroupLink();
  });

  secondary.addEventListener("click", () => closePopup());
  closeBtn.addEventListener("click", () => closePopup());

  langToggle.appendChild(bnBtn);
  langToggle.appendChild(itBtn);
  topbar.appendChild(closeBtn);
  topbar.appendChild(langToggle);
  actions.appendChild(primary);
  actions.appendChild(secondary);
  content.appendChild(topbar);
  content.appendChild(icon);
  content.appendChild(title);
  content.appendChild(message);
  content.appendChild(actions);
  content.appendChild(note);
  card.appendChild(accent);
  card.appendChild(content);
  overlay.appendChild(card);

  renderLanguage();
  document.body.appendChild(overlay);
  const unmount = mountAppPopup(overlay, {
    focusable: [closeBtn, bnBtn, itBtn, primary, secondary],
    returnFocus: previouslyFocused, bodyClass: "whatsapp-group-popup-open", onDismiss: closePopup
  });
}

/***********************
 * EVENTI EXTRA MOBILE
 ***********************/
// Re-validate only when the user genuinely returns to the app.
// touchstart / click / scroll are intentionally excluded — they fire on every
// user gesture and cause unnecessary API hammering without any safety benefit,
// since the interval-based check and the visibility/focus handlers below are
// already sufficient.
/***********************
 * UI NAVIGATION
 ***********************/
function hideAll() {
  dismissLoginPendingPopup?.({ restoreFocus: false });
  globalThis.MagicFeatures?.cancel();
  if (document.getElementById("adminUserModal")?.classList.contains("hidden") === false) adminCloseUserModal(true);
  window.MagicBookWebStudyActions?.reset();
  window.MagicBookModeScreens?.reset();
  window.MagicBookAndroidStudy?.hide();
  cleanupMagicBookViewer();
  window.MagicBookLearningInsights?.hide();
  ["landing", "about", "join", "login", "home", "chapters", "successBook", "viewer", "adminPanel", "trialHub", "magicDictionaryScreen", "learningInsightsScreen"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
  });
  document.body.classList.remove("admin-mode", "app-mode", "public-mode", "trial-hub-mode", "learning-insights-mode");
  updateAdminEntryVisibility();
}

function showHome() {
  if (trialGuestMode) { showChapters(); return; }
  return runExclusiveAppAction("show-home", () => {
    hideAll();
    document.getElementById("home")?.classList.remove("hidden");
    setChapterMode(false);
    document.body.classList.add("app-mode");
    showAppHeader("home");
    currentScreen = "home";
    globalThis.MagicFeatures?.present?.(currentScreen);
    globalThis.MagicFeatures?.member();
    globalThis.MagicFeatures?.optional("home");
    updateProfileUI(true);
    setProfileIconVisible(true);
    setLoggedInChrome();
    setAppRoute({ screen: "home" });
    updateAdminEntryVisibility();
    maybeShowWhatsAppGroupPopup();
    window.MagicBookAndroidStudy?.show("home");
    window.MagicQuizEnglish?.home();
  });
}

function openQuizBookStudy() {
  if (trialGuestMode) return openTrialPaywall("All Quiz");
  if (!getCurrentSessionPhone()) return;
  return scheduleExclusiveAppNavigation("quiz-book-study", null, () => {
    window.location.href = "/quiz-book/studia";
  }, 0);
}

function showSuccessBook(selected = 0) {
  if (trialGuestMode || !getCurrentSessionPhone()) return;
  return runExclusiveAppAction("success-index", () => {
    hideAll();
    const index = document.getElementById("successBook");
    index.classList.remove("hidden");
    document.body.classList.add("app-mode");
    currentScreen = "success";
    globalThis.MagicFeatures?.present?.(currentScreen);
    showAppHeader("success");
    setProfileIconVisible(false);
    setAppRoute({screen:"success"});
    for (const image of index.querySelectorAll("img[data-src]")) {
      image.onerror = () => { image.hidden = true; };
      image.src = image.dataset.src;
      delete image.dataset.src;
    }
    const button = selected && index.querySelector('[data-success-chapter="' + selected + '"]');
    if (button) button.focus();
    else index.scrollTop = 0;
  });
}

document.getElementById("successBook")?.addEventListener("click", event => {
  const button = event.target.closest("[data-success-chapter]");
  if (!button || trialGuestMode || !getCurrentSessionPhone()) return;
  const chapter = Number(button.dataset.successChapter);
  runExclusiveAppAction("success-reader", () => {
    void openMagicBookPages({book:"successbook", type:"chapter", chapter});
  }, {holdMs:420});
});

function showChapters() {
  return runExclusiveAppAction("show-chapters", () => {
    hideAll();
    document.getElementById("chapters")?.classList.remove("hidden");
    setChapterMode(false);
    document.body.classList.add("app-mode");
    showAppHeader("chapters");
    currentScreen = "chapters";
    globalThis.MagicFeatures?.present?.(currentScreen);
    globalThis.MagicFeatures?.member();
    updateProfileUI(!trialGuestMode);
    setProfileIconVisible(false);
    setAppRoute({ screen: "chapters" });
    requestAnimationFrame(() => updateCardTrack());
    if (trialGuestMode) decorateGuestTrialUI();
    window.MagicBookAndroidStudy?.show("chapters");
  });
}

function showMagicDictionary(options = {}) {
  if (trialGuestMode) {
    openTrialPaywall("Dizionario");
    return;
  }
  const returnScreen = ["home", "statistics", "errors"].includes(currentScreen) ? currentScreen : "chapters";
  return runExclusiveAppAction("show-dictionary", () => {
    hideAll();
    setChapterMode(false);
    document.body.classList.add("app-mode");
    currentScreen = "dictionary";
    globalThis.MagicFeatures?.present?.(currentScreen);
    updateProfileUI(true);
    setProfileIconVisible(false);
    setLoggedInChrome();
    setAppRoute({ screen: "dictionary" }, { replace: options.replace === true });
    const display = () => window.MagicDictionaryFeature.showDictionary({ returnScreen, query: options.query || "" });
    if (window.MagicDictionaryFeature) display();
    else globalThis.MagicFeatures?.open("dictionary", display);
  });
}

function showLearningInsightsScreen(mode, options = {}) {
  if (trialGuestMode) {
    openTrialPaywall(mode === "errors" ? "Errori" : "Statistiche");
    return;
  }
  return runExclusiveAppAction(`show-learning-${mode}`, () => {
    hideAll();
    setChapterMode(false);
    document.getElementById("learningInsightsScreen")?.classList.remove("hidden");
    document.body.classList.add("app-mode", "learning-insights-mode");
    currentScreen = mode === "errors" ? "errors" : "statistics";
    globalThis.MagicFeatures?.present?.(currentScreen);
    updateProfileUI(true);
    setProfileIconVisible(false);
    setLoggedInChrome();
    setAppRoute({ screen: currentScreen }, { replace: options.replace === true });
    if (mode === "errors" && options.reviewChapter > 0) {
      const url = window.MagicRoutes?.current() || new URL(location.href);
      url.searchParams.set("capitolo", String(options.reviewChapter));
      (window.MagicRoutes?.replace || history.replaceState.bind(history))(history.state, "", url);
    }
    const display = () => window.MagicBookLearningInsights.show(mode, { focus: options.focus !== false });
    if (window.MagicBookLearningInsights) display();
    else globalThis.MagicFeatures?.open("progress", display);
    globalThis.MagicFeatures?.optional("figures");
  });
}

function showLearningStatistics(options = {}) {
  showLearningInsightsScreen("statistics", options);
}

function showLearningErrors(options = {}) {
  showLearningInsightsScreen("errors", options);
}

function isGuestTrialChapter(chapter) { return trialGuestMode && isFreeTrialChapter(chapter); }
function decorateGuestTrialUI() {
  document.body.classList.toggle("guest-trial-mode", trialGuestMode);
  document.querySelectorAll(".chapter-card").forEach(card => {
    const allowed = isFreeTrialChapter(card.dataset.chapter);
    card.classList.toggle("guest-locked", trialGuestMode && !allowed);
    card.classList.toggle("guest-open", trialGuestMode && allowed);
    let badge = card.querySelector(".guest-lock-badge");
    if (trialGuestMode && !allowed && !badge) {
      badge = document.createElement("span"); badge.className = "guest-lock-badge"; badge.textContent = "🔒"; card.appendChild(badge);
    }
    if (!trialGuestMode) badge?.remove();
  });
  document.getElementById("examButton")?.classList.toggle("guest-locked-tool", trialGuestMode);
  const kicker = document.querySelector("#chapters .lesson-kicker");
  if (kicker) kicker.textContent = trialGuestMode ? "Guest Trial · Capitoli 1 e 3" : "License Journey";
}

function back() { goBack(); }

/***********************
 * CAPITOLI (CARD STACK)
 ***********************/
const TOTAL_CHAPTERS = 25;
const CHAPTER_TITLES = Object.freeze([
  "Doveri nell'uso della strada",
  "Segnali di pericolo",
  "Segnali di divieto",
  "Segnali d'obbligo",
  "Segnali di precedenza",
  "Segnaletica orizzontale",
  "Semafori e agenti di traffico",
  "Segnali di indicazione",
  "Segnali complementari e di cantiere",
  "Pannelli integrativi",
  "Limiti di velocità",
  "Distanza di sicurezza",
  "Norme e circolazione veicoli",
  "Precedenza e incroci",
  "Norme sul sorpasso",
  "Fermata, sosta e arresto",
  "Circolazione su autostrade",
  "Luci e dispositivi acustici",
  "Casco e cintura di sicurezza",
  "Patente e documenti",
  "Incidenti stradali",
  "Alcol e droga",
  "Responsabilità civile e penale",
  "Consumi di carburante",
  "Manutenzione ed elementi del veicolo"
]);
let selectedChapter = 1;

const CARD_WIDTH = 140;
const CARD_GAP = 16;
const CARD_SPACING = CARD_WIDTH + CARD_GAP;
const AURA_DRAG_PROJECTION_MS = 110;
const AURA_DRAG_MAX_STEPS = 6;

function usesAuraFluidDrag() {
  return document.documentElement.dataset.appPalette === "aura-fluid";
}

function clampChapter(value) {
  return Math.max(1, Math.min(TOTAL_CHAPTERS, value));
}

function formatChapter(value) {
  return String(value).padStart(2, "0");
}

function getTrackBaseOffset(chapter) {
  const viewport = document.getElementById("cardSelectorViewport");
  if (!viewport) return 0;
  const w = viewport.getBoundingClientRect().width;
  return (w - CARD_WIDTH) / 2 - (chapter - 1) * CARD_SPACING;
}

function updateCardStyles(previewChapter = selectedChapter) {
  const track = document.getElementById("chapterCardTrack");
  if (!track) return;

  const safePreview = Math.max(1, Math.min(TOTAL_CHAPTERS, previewChapter));
  const previewIndex = Math.round(safePreview) - 1;

  track.querySelectorAll(".chapter-card").forEach((card, i) => {
    const dist = Math.min(Math.abs(i + 1 - safePreview), 2);
    const scale = Math.max(0.72, 1 - dist * 0.15);
    const opacity = Math.max(0.38, 1 - dist * 0.34);
    const lift = usesAuraFluidDrag() ? Math.min(dist, 2) * 3 : 0;
    const isSelected = i === selectedChapter - 1;

    card.style.transform = `translateY(${lift}px) scale(${scale})`;
    card.style.opacity = opacity;
    card.classList.toggle("is-active", isSelected);
    card.classList.toggle("is-drag-preview", cardDragging && i === previewIndex);
    card.tabIndex = isSelected ? 0 : -1;
    if (isSelected) card.setAttribute("aria-current", "true");
    else card.removeAttribute("aria-current");
  });

  document.querySelectorAll(".chapter-card-dot").forEach((dot, i) => {
    dot.classList.toggle("is-active", i + 1 === selectedChapter);
  });
  window.MagicBookWebStudyActions?.refreshSelected(CHAPTER_TITLES[selectedChapter - 1], selectedChapter, TOTAL_CHAPTERS);
}

function updateCardTrack(dragOffset, measuredBaseOffset) {
  const track = document.getElementById("chapterCardTrack");
  if (!track) return;
  const base = Number.isFinite(measuredBaseOffset)
    ? measuredBaseOffset
    : getTrackBaseOffset(selectedChapter);
  track.style.transform = `translateX(${base + (dragOffset || 0)}px)`;
}

function selectChapter(num) {
  selectedChapter = clampChapter(num);
  updateCardStyles();
  updateCardTrack();
  window.MagicBookAndroidStudy?.refreshSelected(selectedChapter);
}

function focusSelectedChapter() {
  const selected = document.querySelector(`.chapter-card[data-chapter="${selectedChapter}"]`);
  if (selected instanceof HTMLElement) selected.focus({ preventScroll: true });
}

function getResistedDragOffset(rawDelta) {
  if (!usesAuraFluidDrag()) return rawDelta;

  const maxRight = (selectedChapter - 1) * CARD_SPACING;
  const maxLeft = -(TOTAL_CHAPTERS - selectedChapter) * CARD_SPACING;
  if (rawDelta > maxRight) return maxRight + (rawDelta - maxRight) * 0.22;
  if (rawDelta < maxLeft) return maxLeft + (rawDelta - maxLeft) * 0.22;
  return rawDelta;
}

let cardDragging = false;
let cardDragStartX = 0;
let cardDragDelta = 0;
let cardPointerMoved = false;
let cardTrackBaseOffset = 0;
let cardDragFrame = 0;
let cardDragLastX = 0;
let cardDragLastTime = 0;
let cardDragVelocity = 0;

function initCardTrack() {
  const track = document.getElementById("chapterCardTrack");
  const dotsEl = document.getElementById("chapterCardDots");
  if (!track) return;

  track.setAttribute("role", "group");
  track.setAttribute("aria-label", "Selezione capitolo");

  for (let i = 1; i <= TOTAL_CHAPTERS; i++) {
    const card = document.createElement("button");
    const chapterTitle = CHAPTER_TITLES[i - 1] || `Capitolo ${i}`;
    card.type = "button";
    card.className = "chapter-card";
    card.dataset.chapter = i;
    card.setAttribute("aria-label", `Capitolo ${i}: ${chapterTitle}`);
    card.innerHTML = `
      <span class="chapter-card-label">Capitolo</span>
      <strong class="chapter-card-number">${formatChapter(i)}</strong>
      <span class="chapter-card-title">${chapterTitle}</span>
    `;
    card.addEventListener("keydown", e => {
      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        selectChapter(selectedChapter + 1);
        focusSelectedChapter();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        selectChapter(selectedChapter - 1);
        focusSelectedChapter();
      } else if (e.key === "Home") {
        e.preventDefault();
        selectChapter(1);
        focusSelectedChapter();
      } else if (e.key === "End") {
        e.preventDefault();
        selectChapter(TOTAL_CHAPTERS);
        focusSelectedChapter();
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        startEngineSequence();
      }
    });
    track.appendChild(card);
  }

  if (dotsEl) {
    for (let i = 1; i <= TOTAL_CHAPTERS; i++) {
      const dot = document.createElement("span");
      dot.className = "chapter-card-dot";
      dot.dataset.chapter = i;
      dot.setAttribute("aria-hidden", "true");
      dotsEl.appendChild(dot);
    }
    dotsEl.setAttribute("aria-hidden", "true");
  }

  track.addEventListener("pointerdown", e => {
    if (e.isPrimary === false || (e.pointerType === "mouse" && e.button !== 0)) return;
    cardDragging = true;
    cardPointerMoved = false;
    cardDragStartX = e.clientX;
    cardDragDelta = 0;
    cardDragLastX = e.clientX;
    cardDragLastTime = e.timeStamp;
    cardDragVelocity = 0;
    cardTrackBaseOffset = getTrackBaseOffset(selectedChapter);
    track.classList.add("is-dragging");
    track.setPointerCapture(e.pointerId);
  });

  track.addEventListener("pointermove", e => {
    if (!cardDragging) return;
    const rawDelta = e.clientX - cardDragStartX;
    const elapsed = e.timeStamp - cardDragLastTime;
    if (elapsed > 0 && elapsed < 80) {
      const nextVelocity = (e.clientX - cardDragLastX) / elapsed;
      cardDragVelocity = cardDragVelocity * 0.68 + nextVelocity * 0.32;
    }
    cardDragLastX = e.clientX;
    cardDragLastTime = e.timeStamp;
    cardDragDelta = getResistedDragOffset(rawDelta);
    if (Math.abs(rawDelta) > 5) cardPointerMoved = true;
    if (!cardDragFrame) {
      cardDragFrame = requestAnimationFrame(() => {
        cardDragFrame = 0;
        updateCardTrack(cardDragDelta, cardTrackBaseOffset);
        if (usesAuraFluidDrag()) {
          updateCardStyles(selectedChapter - cardDragDelta / CARD_SPACING);
        }
      });
    }
  });

  const endDrag = (e, cancelled = false) => {
    if (!cardDragging) return;
    cardDragging = false;
    if (cardDragFrame) {
      cancelAnimationFrame(cardDragFrame);
      cardDragFrame = 0;
    }
    track.classList.remove("is-dragging");
    if (track.hasPointerCapture(e.pointerId)) track.releasePointerCapture(e.pointerId);

    if (cancelled) {
      updateCardStyles();
      updateCardTrack();
    } else if (cardPointerMoved) {
      const projectedDelta = usesAuraFluidDrag()
        ? cardDragDelta + cardDragVelocity * AURA_DRAG_PROJECTION_MS
        : cardDragDelta;
      const rawSteps = Math.round(-projectedDelta / CARD_SPACING);
      const steps = usesAuraFluidDrag()
        ? Math.max(-AURA_DRAG_MAX_STEPS, Math.min(AURA_DRAG_MAX_STEPS, rawSteps))
        : rawSteps;
      selectChapter(selectedChapter + steps);
    } else {
      // Pointer capture makes `e.target` resolve to the track on several mobile
      // browsers. Resolve the element under the actual release coordinates so
      // a tap on a locked card always reaches the Premium paywall.
      const releaseTarget = document.elementFromPoint(e.clientX, e.clientY);
      const tapped = releaseTarget?.closest(".chapter-card") || e.target.closest(".chapter-card");
      if (tapped) {
        const ch = parseInt(tapped.dataset.chapter);
        if (trialGuestMode && !isFreeTrialChapter(ch)) {
          selectChapter(ch);
          openTrialPaywall(`Capitolo ${ch}`);
        } else if (ch === selectedChapter) startEngineSequence();
        else selectChapter(ch);
      } else {
        updateCardTrack();
      }
    }
    cardDragDelta = 0;
    cardDragVelocity = 0;
  };

  track.addEventListener("pointerup", endDrag);
  track.addEventListener("pointercancel", e => endDrag(e, true));

  updateCardStyles();
}

initCardTrack();

/***********************
 * ENGINE START SEQUENCE
 ***********************/
let engineStarting = false;

function startEngineSequence() {
  if (trialGuestMode && !isFreeTrialChapter(selectedChapter)) {
    openTrialPaywall(`Capitolo ${selectedChapter}`);
    return;
  }
  if (engineStarting) return;
  const transitionToken = appActionGate.begin(`start-chapter-${selectedChapter}`);
  if (!transitionToken) return;
  engineStarting = true;

  const engineBtn = document.getElementById("engineBtn");
  const engineImg = document.getElementById("engineImg");
  const chaptersEl = document.getElementById("chapters");
  const compactMotion = document.documentElement.classList.contains("android-webview")
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const navigationDelay = compactMotion ? 650 : 1650;

  // Fallback: no dashboard present, navigate directly
  if (!engineBtn) {
    engineStarting = false;
    appActionGate.release(transitionToken);
    openChapter(selectedChapter);
    return;
  }

  const resetEngineState = () => {
    engineStarting = false;
    engineBtn.classList.remove("is-starting");
    chaptersEl?.classList.remove("engine-shaking");
    if (engineImg) {
      engineImg.style.opacity = "0";
      setTimeout(() => {
        engineImg.src = "icons/car_off.png";
        engineImg.style.opacity = "1";
      }, 280);
    }
  };

  // --- Sound ---
  try {
    const audio = new Audio("icons/car_on.mp3");
    audio.volume = 0.9;
    audio.play().catch(() => {});
  } catch (_) {}

  // --- Button boot animation ---
  engineBtn.classList.add("is-starting");

  // --- Screen shake ---
  if (chaptersEl) {
    chaptersEl.classList.add("engine-shaking");
    chaptersEl.addEventListener("animationend", () => {
      chaptersEl.classList.remove("engine-shaking");
    }, { once: true });
  }

  // --- Crossfade car_off → car_on ---
  if (engineImg) {
    setTimeout(() => {
      engineImg.style.opacity = "0";
      setTimeout(() => {
        engineImg.src = "icons/car_on.png";
        engineImg.style.opacity = "1";
      }, 220);
    }, 80);
  }

  // --- Accent flash ---
  setTimeout(() => {
    const flash = document.createElement("div");
    flash.className = "engine-flash";
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 600);
  }, 300);

  // --- Navigate to chapter ---
  setTimeout(() => {
    if (!appActionGate.isCurrent(transitionToken)) {
      resetEngineState();
      return;
    }
    appActionGate.release(transitionToken);
    openChapter(selectedChapter);

    // Reset engine button after viewer is open (invisible to user)
    setTimeout(resetEngineState, 700);
  }, navigationDelay);
}

function initDashboard() {
  const engineBtn = document.getElementById("engineBtn");
  const fuelGauge = document.getElementById("fuelGauge");
  const rpmGauge  = document.getElementById("rpmGauge");

  if (engineBtn) {
    engineBtn.addEventListener("click", () => startEngineSequence());
  }

  function gaugeClick(el) {
    if (!el) return;
    el.classList.remove("gauge-pulse");
    void el.offsetWidth;
    el.classList.add("gauge-pulse");
    el.addEventListener("animationend", () => el.classList.remove("gauge-pulse"), { once: true });
  }

  if (fuelGauge) fuelGauge.addEventListener("click", () => gaugeClick(fuelGauge));
  if (rpmGauge)  rpmGauge.addEventListener("click",  () => gaugeClick(rpmGauge));
}

initDashboard();

/***********************
 * EXAM
 ***********************/
function openExam() {
  if (trialGuestMode) { openTrialPaywall("Exam"); return; }
  openExamModeScreen();
}

function openExamModeScreen() {
  const overlay = document.getElementById("examModeOverlay");
  if (!overlay) return;
  return runExclusiveAppAction("open-exam-options", () => {
    overlay.classList.remove("hidden");
    requestAnimationFrame(() => overlay.classList.add("qms-visible"));
    document.body.classList.add("qms-open");
    currentScreen = "examMode";
    globalThis.MagicFeatures?.present?.(currentScreen);
    globalThis.MagicFeatures?.member();
    window.MagicBookModeScreens?.open("exam");
  }, { holdMs: 320 });
}

function closeExamModeScreen(options = {}) {
  if (window.MagicBookWebStudyActions?.close(options)) return;
  if (window.MagicBookModeScreens?.close("exam", options)) return;
  const overlay = document.getElementById("examModeOverlay");
  if (!overlay) return;
  overlay.classList.remove("qms-visible");
  setTimeout(() => {
    overlay.classList.add("hidden");
    document.body.classList.remove("qms-open");
  }, 450);
  currentScreen = "chapters";
  globalThis.MagicFeatures?.present?.(currentScreen);
}

function startExamQuiz(mode) {
  const validModes = new Set(["exam80", "exam30"]);
  if (!validModes.has(mode)) return;
  scheduleExclusiveAppNavigation(
    `start-${mode}`,
    () => closeExamModeScreen({ forNavigation: true }),
    () => { window.location.href = getQuizPath({ mode }); }
  );
}

function startExamPdf() {
  scheduleExclusiveAppNavigation(
    "start-exam-pdf",
    () => closeExamModeScreen({ forNavigation: true }),
    () => openMagicBookPages({ type: "exam" })
  );
}

function openChapter(cap) {
  if (trialGuestMode && !isGuestTrialChapter(cap)) { openTrialPaywall(`Capitolo ${cap}`); return; }
  if (trialGuestMode) {
    return runExclusiveAppAction(`open-trial-chapter-${cap}`, () => openTrialBook(cap), { holdMs: 420 });
  }
  return runExclusiveAppAction(`open-chapter-${cap}`, () => {
    void openMagicBookPages({ type: "chapter", chapter: cap });
  }, { holdMs: 420 });
}

/***********************
 * APP HEADER & MENU
 ***********************/
let currentViewingChapter = null;
let currentScreen = "welcome"; // welcome | about | join | login | home | chapters | viewer | admin | exam | quizMode | examMode

function setChapterMode(enabled, chapterNum = null) {
  const viewerBackBtn = document.getElementById("viewerBackBtn");

  if (enabled) {
    document.body.classList.add("app-mode");
    if (viewerBackBtn) viewerBackBtn.classList.add("hidden");
    showAppHeader("chapter", chapterNum);
    return;
  }

  document.body.classList.remove("app-mode");
  hideAppHeader();
  if (viewerBackBtn) viewerBackBtn.classList.add("hidden");
}

function syncHomeHeaderTitle() {
  const heading = document.querySelector("#home[data-open-book] #bookDetailTitle");
  const title = document.getElementById("headerChapterName");
  const label = heading?.textContent || "Magic Patente";
  if (title && title.textContent !== label) title.textContent = label;
}

function showAppHeader(context = "chapter", param = null) {
  const header  = document.getElementById("appHeader");
  if (!header) return;

  header.classList.remove("hidden");
  requestAnimationFrame(() => {
    header.classList.add("is-visible");
    syncAppUtilityLayout();
  });

  const nameEl  = document.getElementById("headerChapterName");
  const iconEl  = document.getElementById("statusIcon");
  const backBtn = document.getElementById("backBtn");
  const menuBtn = document.querySelector(".menu-btn");

  // Menu only visible inside a chapter viewer or exam
  const menuVisible = context === "chapter" || context === "exam";
  if (menuBtn) menuBtn.classList.toggle("menu-btn-hidden", !menuVisible);
  if (!menuVisible) closeChapterMenu();
  syncAppUtilityLayout();

  if (context === "home") {
    syncHomeHeaderTitle();
    if (iconEl) iconEl.src = "icons/home.png";
    backBtn?.classList.add("back-hidden");
    return;
  }

  if (context === "success") {
    if (nameEl) nameEl.textContent = param ? "Success Book · " + String(param).padStart(2,"0") : "Success Book";
    if (iconEl) iconEl.src = "icons/chapter.png";
    backBtn?.classList.remove("back-hidden");
    return;
  }
  if (context === "chapters") {
    if (nameEl) nameEl.textContent = "Scegli Capitolo";
    if (iconEl) iconEl.src = "icons/chapter.png";
    backBtn?.classList.remove("back-hidden");
    return;
  }

  if (context === "exam") {
    if (nameEl) nameEl.textContent = "Esame Finale";
    if (iconEl) iconEl.src = document.documentElement.classList.contains("android-webview")
      ? "icons/exam.svg" : "icons/true.png";
    backBtn?.classList.remove("back-hidden");
    return;
  }

  // Default: context === "chapter" (viewer)
  if (iconEl) iconEl.src = "icons/chapter.png";
  backBtn?.classList.remove("back-hidden");
  const num = param || currentViewingChapter;
  if (nameEl) nameEl.textContent = `Capitolo ${num}`;
  if (num) currentViewingChapter = num;
}

function hideAppHeader() {
  const header = document.getElementById("appHeader");
  header?.classList.remove("is-visible");
  closeChapterMenu();
  currentViewingChapter = null;
  syncAppUtilityLayout();
}

function buildChapterMenu() {
  const list = document.getElementById("menuChaptersList");
  if (!list) return;

  list.innerHTML = "";

  for (let i = 1; i <= TOTAL_CHAPTERS; i++) {
    const item = document.createElement("div");
    item.className = "menu-chapter-item";
    if (currentViewingChapter === i) item.classList.add("active");

    item.innerHTML = `
      <span class="menu-chapter-num">${String(i).padStart(2, "0")}</span>
      <span>Capitolo ${i}</span>
    `;
    item.onclick = () => openChapterFromMenu(i);
    list.appendChild(item);
  }
}

function toggleChapterMenu() {
  const menu    = document.getElementById("chapterMenu");
  const overlay = document.getElementById("menuOverlay");
  if (!menu) return;
  return runExclusiveAppAction("toggle-chapter-menu", () => {
    if (menu.classList.contains("menu-open")) {
      closeChapterMenu();
    } else {
      buildChapterMenu();
      menu.classList.add("menu-open");
      overlay?.classList.add("overlay-visible");
      document.body.classList.add("body-menu-open");
    }
  }, { holdMs: 180 });
}

function closeChapterMenu() {
  document.getElementById("chapterMenu")?.classList.remove("menu-open");
  document.getElementById("menuOverlay")?.classList.remove("overlay-visible");
  document.body.classList.remove("body-menu-open");
}

function openChapterFromMenu(chapterNum) {
  closeChapterMenu();
  openChapter(chapterNum);
}

// Context-aware back navigation
function goBack() {
  if (window.MagicBookOffers?.close()) return;
  if (appActionGate.isBusy()) return;
  closeChapterMenu();
  if (trialGuestMode && currentScreen === "chapters") {
    trialGuestMode = false;
    document.body.classList.remove("guest-trial-mode");
    showLandingScreen();
    return;
  }
  if (currentScreen === "trialBook") {
    isTrialBookViewer = false;
    document.querySelector(".menu-btn")?.classList.remove("hidden");
    showChapters();
    return;
  }
  if (currentScreen === "examMode") {
    closeExamModeScreen();
    return;
  }
  if (currentScreen === "quizMode") {
    closeQuizModeScreen();
    return;
  }
  if (currentScreen === "viewer" && currentBookViewer.book === "successbook") {
    showSuccessBook(currentBookViewer.chapter);
  } else if (currentScreen === "success") {
    showHome();
  } else if (currentScreen === "viewer" || currentScreen === "exam") {
    showChapters();
  } else if (currentScreen === "chapters") {
    showHome();
  } else if (currentScreen === "statistics" || currentScreen === "errors") {
    showHome();
  } else if (currentScreen === "dictionary") {
    showChapters();
  } else if (currentScreen === "join" || currentScreen === "login" || currentScreen === "about") {
    showLandingScreen();
  }
  // On home screen the back button is hidden, so nothing needed
}

// Legacy alias
function goBackFromChapter() { goBack(); }

function goHome() {
  closeChapterMenu();
  showHome();
}

window.addEventListener("popstate", () => {
  // A validated in-document guest trial keeps its native Quiz/history surface.
  // URL alone never grants trial access, and ordinary browsers keep their owner.
  if (window.MagicBookModeScreens && trialGuestMode) {
    const nativeState = getRouteStateFromLocation();
    if (normalizeRoutePath() === "/prova-gratis") {
      openRouteState({ screen: "trialHub" });
      return;
    }
    if (nativeState.screen === "quizMode") {
      openRouteState(nativeState);
      return;
    }
  }
  if (readStoredSession() || Storage.get(KEYS.loggedIn) === "true") {
    openRouteState(getRouteStateFromLocation());
  } else {
    const state = getRouteStateFromLocation();
    if (state.screen === "trialHub") startGuestTrial({ replace: true });
    else if (state.screen === "trialBook") startGuestTrial({ replace: true, openChapter: state.chapter });
    else if (state.screen === "login") showLoginScreen("", { replace: true });
    else if (state.screen === "join") showJoinScreen({ replace: true });
    else if (state.screen === "about") showAboutScreen({ replace: true });
    else showLandingScreen({ replace: true });
  }
});

function openExamFromMenu() {
  closeChapterMenu();
  openExam();
}

function openQuizFromMenu() {
  closeChapterMenu();
  openQuiz();
}

function openDictionaryFromMenu() {
  closeChapterMenu();
  showMagicDictionary();
}

/***********************
 * VIEWER
 ***********************/
const MAGIC_BOOK_API = "/api/getPages";
let isTrialBookViewer = false;
let currentBookViewer = {
  book: "magic",
  type: null,
  chapter: null,
  page: 0,
  isLoading: false,
  hasNext: false,
  loaderInView: false
};
let magicBookViewerRequestId = 0;
let magicBookScrollHandlerInstalled = false;
let magicBookLoadObserver = null;

function stopViewerLoadingAnimation() {}

function startViewerLoadingAnimation(loader) {
  const img = loader?.querySelector(".viewer-loading-figure-img");
  if (!loader || !img) return;
  img.src = "icons/compact-v1/loading_headlight.webp";
}

async function fetchMagicBookPage({ book = "magic", type, chapter, page, signal }) {
  let response;
  if (isTrialBookViewer) {
    if (!isFreeTrialChapter(chapter) || type !== "chapter") throw new Error("trial_book_forbidden");
    const guest = getTrialGuestCredentials();
    response = await fetch("/api/trialBook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      signal,
      body: JSON.stringify({
        chapter: String(Number(chapter)),
        page: String(Number(page)),
        trialId: guest.trialId,
        guestKey: guest.guestKey
      })
    });
  } else {
    const body = {
      book, type, page,
      phone: getCurrentSessionPhone(),
      deviceId: getCurrentSessionDeviceId()
    };
    if (type === "chapter") body.chapter = chapter;
    response = await fetch(MAGIC_BOOK_API, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${getCurrentAccessToken()}`
      },
      cache: "no-store",
      body: JSON.stringify(body)
    });
  }

  if (response.status === 401 || response.status === 403) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || "unauthorized");
  }
  // An absent object after a rendered page is the reader's end marker.
  // Never treat a network failure or a malformed response as a completed book.
  if (book !== "successbook" && response.status === 404 && page > 1) {
    const data = await response.json().catch(() => null);
    if (data?.error === "not_found") return null;
  }
  if (response.status !== 200 || !/^image\/jpeg(?:;|$)/i.test(response.headers.get("Content-Type") || "")) {
    throw new Error("page_unavailable");
  }
  const blob = await response.blob();
  if (!blob?.size) throw new Error("empty_page");
  return {blob, last: book === "successbook" && response.headers.get("X-Book-Last-Page") === "1"};
}

function cleanupMagicBookViewer({ resetState = true } = {}) {
  magicBookViewerRequestId++;
  currentBookViewer.controller?.abort();
  currentBookViewer.stopZoom?.();
  magicBookLoadObserver?.disconnect();
  magicBookLoadObserver = null;

  const pages = document.getElementById("pages");
  if (pages) {
    stopViewerLoadingAnimation(pages.querySelector(".viewer-loading"));
    pages.querySelectorAll(".page canvas").forEach(canvas => {
      canvas.width = 0;
      canvas.height = 0;
    });
    pages.innerHTML = "";
  }

  if (resetState) {
    currentBookViewer = {
      book: "magic",
      type: null,
      chapter: null,
      page: 0,
      isLoading: false,
      hasNext: false,
      loaderInView: false
    };
  }
}

function showMagicBookRetry(pages, page, requestId) {
  currentBookViewer.hasNext = false;
  setMagicBookLoading(pages, false);
  const panel = document.createElement("div");
  panel.className = "viewer-retry";
  const message = document.createElement("span");
  message.setAttribute("role", "status");
  message.textContent = `Pagina ${page} non caricata`;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "viewer-retry-button";
  button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 5v6h-6M20 11a8 8 0 1 0-2 6"/></svg>Riprova <span lang="bn">আবার চেষ্টা করুন</span>';
  button.addEventListener("click", () => {
    if (requestId !== magicBookViewerRequestId || currentBookViewer.isLoading) return;
    button.disabled = true;
    panel.remove();
    currentBookViewer.hasNext = true;
    void loadNextMagicBookPage();
  }, { once: true });
  panel.append(message, button);
  pages.appendChild(panel);
}

async function bookRequest(viewer, timeoutMs, run) {
  const controller = new AbortController();
  viewer.controller = controller;
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await run(controller.signal);
  } finally {
    window.clearTimeout(timer);
    if (viewer.controller === controller) viewer.controller = null;
  }
}

function getMagicBookAccessErrorMessage(error) {
  if (error === "expired") return "Accesso scaduto. Contatta il supporto per rinnovare.";
  if (error === "not_found") return "Numero non autorizzato.";
  if (error === "device_replaced") return "Questo dispositivo non è più autorizzato perché l’accesso è stato spostato su un altro dispositivo.";
  if (error === "device_mismatch") return "Questo dispositivo non è più autorizzato.";
  return "Accesso non disponibile. Riprova tra poco.";
}

function setMagicBookLoading(pages, visible, { active = true } = {}) {
  if (!pages) return;

  const existing = pages.querySelector(".viewer-loading");

  if (!visible) {
    magicBookLoadObserver?.disconnect();
    magicBookLoadObserver = null;
    currentBookViewer.loaderInView = false;
    stopViewerLoadingAnimation(existing);
    existing?.remove();
    return;
  }

  if (existing) {
    existing.classList.toggle("is-active", active);
    if (active) {
      startViewerLoadingAnimation(existing);
    } else {
      stopViewerLoadingAnimation(existing);
    }
    return;
  }

  const loader = document.createElement("div");
  loader.className = "viewer-loading magic-loading-indicator magic-loading-indicator--panel";
  loader.classList.toggle("is-active", active);
  loader.setAttribute("role", "status");
  loader.setAttribute("aria-live", "polite");

  const figureShell = document.createElement("div");
  figureShell.className = "viewer-loading-figure magic-loading-indicator__media";

  const img = document.createElement("img");
  img.className = "viewer-loading-figure-img magic-loading-indicator__image";
  img.src = "icons/compact-v1/loading_headlight.webp";
  img.alt = "";
  img.setAttribute("aria-hidden", "true");
  img.draggable = false;

  figureShell.appendChild(img);

  const text = document.createElement("span");
  text.className = "viewer-loading-text magic-loading-indicator__label";
  text.textContent = "Caricamento pagina…";

  loader.appendChild(figureShell);
  loader.appendChild(text);
  pages.appendChild(loader);

  if (active) startViewerLoadingAnimation(loader);
}

async function decodeMagicBookPage(pageBlob) {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(pageBlob);
    return { source: bitmap, width: bitmap.width, height: bitmap.height };
  }

  const objectUrl = URL.createObjectURL(pageBlob);
  const image = new Image();

  try {
    image.decoding = "async";
    image.src = objectUrl;
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Impossibile decodificare la pagina MagicBook."));
    });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function createMagicBookPage(pageBlob) {
  const decoded = await decodeMagicBookPage(pageBlob);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false });

  if (!context) {
    decoded.source.close?.();
    throw new Error("Canvas 2D non disponibile.");
  }

  canvas.width = decoded.width;
  canvas.height = decoded.height;
  canvas.setAttribute("aria-label", "Pagina MagicBook");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("draggable", "false");

  try {
    context.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);
  } finally {
    decoded.source.close?.();
  }

  const box = document.createElement("div");
  box.className = "page";

  const shield = document.createElement("div");
  shield.className = "shield";
  shield.oncontextmenu = e => e.preventDefault();

  box.appendChild(canvas);
  box.appendChild(shield);
  return box;
}

function shouldLoadNextMagicBookPage(viewer) {
  if (!viewer) return false;
  const remaining = viewer.scrollHeight - viewer.scrollTop - viewer.clientHeight;
  return remaining < 520;
}

function checkMagicBookScrollLoad() {
  const viewer = document.getElementById("viewer");
  if (!viewer) return;
  if (!currentBookViewer.type || currentBookViewer.isLoading || !currentBookViewer.hasNext) return;

  if (shouldLoadNextMagicBookPage(viewer) || currentBookViewer.loaderInView) {
    loadNextMagicBookPage();
  }
}

function observeMagicBookContinuationLoader() {
  const viewer = document.getElementById("viewer");
  const loader = document.querySelector("#pages .viewer-loading");
  if (!viewer || !loader) return;

  magicBookLoadObserver?.disconnect();
  currentBookViewer.loaderInView = false;

  if (!("IntersectionObserver" in window)) {
    checkMagicBookScrollLoad();
    return;
  }

  magicBookLoadObserver = new IntersectionObserver(entries => {
    currentBookViewer.loaderInView = entries.some(entry => entry.isIntersecting);
    checkMagicBookScrollLoad();
  }, {
    root: viewer,
    rootMargin: "360px 0px",
    threshold: 0.01
  });

  magicBookLoadObserver.observe(loader);
}

// Resize the sheets, not the browser viewport. The viewer then owns both
// scroll axes, including in WebViews with browser zoom switched off.
function enableBookZoom(viewer, pages) {
  let scale = 1;
  let pinch = null;
  let drag = null;

  function measure(a, b) {
    return {
      x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    };
  }

  function start(event) {
    if (event.touches.length !== 2 || !event.cancelable || window.visualViewport?.scale > 1.01) return;
    const [a, b] = event.touches;
    if (!viewer.contains(a.target) || !viewer.contains(b.target)) return;
    const { x, y, distance } = measure(a, b);
    const sheet = document.elementFromPoint(x, y)?.closest('.page')
      || a.target.closest('.page') || b.target.closest('.page');
    if (!sheet || !pages.contains(sheet) || !distance) return;
    const rect = sheet.getBoundingClientRect();
    event.preventDefault();
    pinch = { sheet, distance, scale, u: (x - rect.left) / rect.width, v: (y - rect.top) / rect.height };
    drag = null;
    viewer.addEventListener('touchmove', move, { passive: false });
  }

  function move(event) {
    if (!event.cancelable) return;
    event.preventDefault();
    const [a, b] = event.touches;
    if (pinch && event.touches.length === 2) {
      const { x, y, distance } = measure(a, b);
      scale = Math.min(5, Math.max(1, pinch.scale * distance / pinch.distance));
      pages.style.setProperty('--reader-zoom', scale);
      // Anchor to the actual page so gaps and earlier pages never shift the text.
      const rect = pinch.sheet.getBoundingClientRect();
      viewer.scrollBy(rect.left + rect.width * pinch.u - x, rect.top + rect.height * pinch.v - y);
    } else if (drag && a && !b) {
      viewer.scrollBy(drag.x - a.clientX, drag.y - a.clientY);
      drag.x = a.clientX;
      drag.y = a.clientY;
    }
  }

  function end(event) {
    // A cancelled native pinch cannot hand a remaining finger back to the
    // browser. Carry its drag until lift, then use native scrolling again.
    if (pinch && event?.type === 'touchend' && event.touches.length === 1) {
      const finger = event.touches[0];
      drag = { x: finger.clientX, y: finger.clientY };
    } else {
      drag = null;
      viewer.removeEventListener('touchmove', move);
    }
    pinch = null;
  }

  viewer.addEventListener('touchstart', start, { passive: false });
  viewer.addEventListener('touchend', end, { passive: true });
  viewer.addEventListener('touchcancel', end, { passive: true });
  return () => {
    end();
    viewer.removeEventListener('touchstart', start);
    viewer.removeEventListener('touchend', end);
    viewer.removeEventListener('touchcancel', end);
    pages.style.removeProperty('--reader-zoom');
  };
}

function ensureMagicBookScrollLoading() {
  const viewer = document.getElementById("viewer");
  if (!viewer || magicBookScrollHandlerInstalled) return;

  viewer.addEventListener("scroll", () => {
    checkMagicBookScrollLoad();
  }, { passive: true });

  magicBookScrollHandlerInstalled = true;
}

async function loadNextMagicBookPage() {
  const pages = document.getElementById("pages");
  if (!pages) return;
  if (!currentBookViewer.type || currentBookViewer.isLoading || !currentBookViewer.hasNext) return;

  const requestId = magicBookViewerRequestId;
  const type = currentBookViewer.type;
  const chapter = currentBookViewer.chapter;
  const nextPage = currentBookViewer.page + 1;

  currentBookViewer.isLoading = true;
  setMagicBookLoading(pages, true, { active: true });

  try {
    const viewer = currentBookViewer;
    const readPage = () => bookRequest(viewer, 25000, signal =>
      fetchMagicBookPage({ book: viewer.book, type, chapter, page: nextPage, signal }));
    const checkAccess = force => bookRequest(viewer, 14000, signal => ensureAccessToken({ force, signal }));
    if (!isTrialBookViewer && nextPage === 1) {
      // Reuse a valid session. The normal periodic validation remains active.
      if (!await checkAccess(false)) throw new Error("access_unavailable");
      if (requestId !== magicBookViewerRequestId) return;
    }
    let result;
    try {
      result = await readPage();
    } catch (error) {
      if (requestId !== magicBookViewerRequestId) return;
      if (isTrialBookViewer || error.message !== "token_expired" || !await checkAccess(true)) throw error;
      if (requestId !== magicBookViewerRequestId) return;
      result = await readPage();
    }
    if (requestId !== magicBookViewerRequestId) return;

    if (!result) {
      currentBookViewer.hasNext = false;
      setMagicBookLoading(pages, false);
      return;
    }

    const pageBox = await createMagicBookPage(result.blob);
    if (requestId !== magicBookViewerRequestId) {
      pageBox.querySelectorAll("canvas").forEach(canvas => {
        canvas.width = 0;
        canvas.height = 0;
      });
      return;
    }

    const loader = pages.querySelector(".viewer-loading");
    pages.insertBefore(pageBox, loader || null);
    currentBookViewer.page = nextPage;
    if (result.last) {
      currentBookViewer.hasNext = false;
      setMagicBookLoading(pages, false);
      return;
    }
    setMagicBookLoading(pages, true, { active: false });
    observeMagicBookContinuationLoader();
  } catch (err) {
    if (requestId !== magicBookViewerRequestId) return;

    if (isRevokedSessionError(err.code || err.message)) {
      logout(true, err.code || err.message);
      return;
    }

    showMagicBookRetry(pages, nextPage, requestId);
  } finally {
    if (requestId === magicBookViewerRequestId) {
      currentBookViewer.isLoading = false;
      if (currentBookViewer.hasNext) window.setTimeout(checkMagicBookScrollLoad, 0);
    }
  }
}

async function openMagicBookPages({ type, chapter = null, book = "magic" }) {
  if (book === "successbook" && (trialGuestMode || isTrialBookViewer || !getCurrentSessionPhone())) return;
  hideAll();
  document.getElementById("viewer")?.classList.remove("hidden");
  document.getElementById("viewerBackBtn")?.classList.add("hidden");
  setProfileIconVisible(false);

  if (type === "chapter") {
    currentScreen = "viewer";
    globalThis.MagicFeatures?.present?.(currentScreen);
    if (book === "successbook") {
      document.body.classList.add("app-mode");
      showAppHeader("success", chapter);
      setAppRoute({ screen:"viewer", book, chapter });
    } else {
      setChapterMode(true, chapter);
      setAppRoute({ screen: "viewer", chapter });
    }
  } else if (type === "exam") {
    currentScreen = "exam";
    globalThis.MagicFeatures?.present?.(currentScreen);
    setChapterMode(false);
    document.body.classList.add("app-mode");
    showAppHeader("exam");
    setAppRoute({ screen: "exam" });
  }

  const pages = document.getElementById("pages");
  if (!pages) return;

  const viewer = document.getElementById("viewer");
  if (!viewer) return;
  viewer.scrollTo(0, 0);
  ensureMagicBookScrollLoading();
  magicBookViewerRequestId++;
  currentBookViewer = {
    book,
    type,
    chapter,
    stopZoom: enableBookZoom(viewer, pages),
    page: 0,
    isLoading: false,
    hasNext: true,
    loaderInView: false
  };

  pages.innerHTML = "";
  setMagicBookLoading(pages, true);

  loadNextMagicBookPage();
}

function openTrialBook(chapter) {
  const normalizedChapter = Number(chapter);
  if (!isFreeTrialChapter(normalizedChapter)) {
    showLandingScreen({ replace: true });
    return;
  }
  isTrialBookViewer = true;
  openMagicBookPages({ type: "chapter", chapter: normalizedChapter }).then(() => {
    currentScreen = "trialBook";
    globalThis.MagicFeatures?.present?.(currentScreen);
    document.querySelector(".menu-btn")?.classList.add("hidden");
    history.replaceState({ screen: "trialBook", chapter: normalizedChapter }, "", `/prova-gratis/libro-${normalizedChapter}`);
  });
}

function openQuiz() {
  openQuizModeScreen();
}

/***********************
 * QUIZ MODE SELECTION
 ***********************/

// ── State ──────────────────────────────────────────────────────────────────
let qmsActiveMode    = null;   // "chapter" | "multi" | null
let qmsCapSelected   = null;   // single chapter number or null
let qmsMultiSelected = new Set();
let qmsPillsBuilt    = false;

// ── Open / Close ───────────────────────────────────────────────────────────

function openQuizModeScreen() {
  const overlay = document.getElementById("quizModeOverlay");
  if (!overlay) return;
  return runExclusiveAppAction("open-quiz-options", () => {
    _qmsResetAll();

    if (!qmsPillsBuilt) {
      _buildQMSCapPills();
      _buildQMSMultiPills();
      qmsPillsBuilt = true;
    }

    overlay.classList.remove("hidden");
    requestAnimationFrame(() => overlay.classList.add("qms-visible"));
    document.body.classList.add("qms-open");
    currentScreen = "quizMode";
    globalThis.MagicFeatures?.present?.(currentScreen);
    globalThis.MagicFeatures?.member();
    decorateGuestQuizUI();
    window.MagicBookWebStudyActions?.open();
    window.MagicBookModeScreens?.open("quiz");
  }, { holdMs: 320 });
}

function decorateGuestQuizUI() {
  if (!trialGuestMode) return;
  const studyCard = document.getElementById("qmsCardStudy");
  studyCard?.classList.add("guest-qms-free-card");
  const studySubtitle = studyCard?.querySelector(".qms-card-sub");
  const studyLabel = studyCard?.querySelector(".qms-start-label");
  if (studySubtitle) studySubtitle.textContent = "Capitoli 1 e 3: domande, audio, traduzioni e parole chiave";
  if (studyLabel) studyLabel.textContent = "Studia 01 e 03 gratis";
  document.querySelectorAll("#qmsCapPills .qms-pill").forEach(pill => {
    const free = isFreeTrialChapter(pill.dataset.ch);
    pill.classList.toggle("guest-qms-free", free);
    pill.classList.toggle("guest-qms-locked", !free);
  });
  document.getElementById("qmsCardMulti")?.classList.add("guest-qms-locked-card");
  const mixButton = document.getElementById("qmsMixStartBtn");
  if (mixButton) {
    const remaining = Math.max(0, 2 - getTrialMixAttempts());
    mixButton.querySelector(".qms-start-label")?.replaceChildren(document.createTextNode(remaining ? `Inizia · ${remaining} gratis` : "Sblocca Mix Quiz"));
  }
}

function closeQuizModeScreen(options = {}) {
  if (window.MagicBookWebStudyActions?.close(options)) return;
  if (window.MagicBookModeScreens?.close("quiz", options)) return;
  const overlay = document.getElementById("quizModeOverlay");
  if (!overlay) return;
  overlay.classList.remove("qms-visible");
  setTimeout(() => {
    overlay.classList.add("hidden");
    document.body.classList.remove("qms-open");
  }, 450);
  currentScreen = "chapters";
  globalThis.MagicFeatures?.present?.(currentScreen);
}

// ── Internal reset helpers ─────────────────────────────────────────────────

function _qmsResetAll() {
  qmsActiveMode    = null;
  qmsCapSelected   = null;
  qmsMultiSelected = new Set();

  document.querySelectorAll(".qms-pill").forEach(p => p.classList.remove("is-selected"));

  const capBtn   = document.getElementById("qmsCapStartBtn");
  const multiBtn = document.getElementById("qmsMultiStartBtn");
  const hint     = document.getElementById("qmsMultiHint");
  if (capBtn)   capBtn.disabled   = true;
  if (multiBtn) multiBtn.disabled = true;
  if (hint) {
    hint.textContent = "Seleziona almeno 2 capitoli";
    hint.classList.remove("is-ok");
  }

  _qmsUpdateCardStates();
}

function _qmsResetCapMode() {
  qmsCapSelected = null;
  document.querySelectorAll("#qmsCapPills .qms-pill").forEach(p => p.classList.remove("is-selected"));
  const btn = document.getElementById("qmsCapStartBtn");
  if (btn) btn.disabled = true;
}

function _qmsResetMultiMode() {
  qmsMultiSelected = new Set();
  document.querySelectorAll("#qmsMultiPills .qms-pill").forEach(p => p.classList.remove("is-selected"));
  const btn  = document.getElementById("qmsMultiStartBtn");
  const hint = document.getElementById("qmsMultiHint");
  if (btn) btn.disabled = true;
  if (hint) {
    hint.textContent = "Seleziona almeno 2 capitoli";
    hint.classList.remove("is-ok");
  }
}

// ── Visual state ───────────────────────────────────────────────────────────

function _qmsUpdateCardStates() {
  const cardStudy = document.getElementById("qmsCardStudy");
  const cardMix   = document.getElementById("qmsCardMix");
  const cardCap   = document.getElementById("qmsCardCap");
  const cardMulti = document.getElementById("qmsCardMulti");

  [cardStudy, cardMix, cardCap, cardMulti].forEach(c => {
    if (c) c.classList.remove("qms-card--active", "qms-card--inactive");
  });

  if (qmsActiveMode === "chapter") {
    cardCap?.classList.add("qms-card--active");
    cardStudy?.classList.add("qms-card--inactive");
    cardMix?.classList.add("qms-card--inactive");
    cardMulti?.classList.add("qms-card--inactive");
  } else if (qmsActiveMode === "multi") {
    cardMulti?.classList.add("qms-card--active");
    cardStudy?.classList.add("qms-card--inactive");
    cardMix?.classList.add("qms-card--inactive");
    cardCap?.classList.add("qms-card--inactive");
  }
  window.MagicBookModeScreens?.syncSelection();
}

// ── Pill builders (run once) ───────────────────────────────────────────────

function _buildQMSCapPills() {
  const container = document.getElementById("qmsCapPills");
  if (!container) return;

  for (let i = 1; i <= TOTAL_CHAPTERS; i++) {
    const pill = document.createElement("button");
    pill.className   = "qms-pill";
    pill.textContent = String(i).padStart(2, "0");
    pill.dataset.ch  = i;

    pill.addEventListener("click", () => {
      if (trialGuestMode && !isFreeTrialChapter(i)) { openTrialPaywall(`Quiz Capitolo ${i}`); return; }
      // Entering chapter mode clears any multi selection
      if (qmsActiveMode === "multi") _qmsResetMultiMode();

      if (qmsCapSelected === i) {
        // Toggle off: same chapter clicked again
        qmsCapSelected = null;
        pill.classList.remove("is-selected");
        qmsActiveMode = null;
      } else {
        // Replace previous chapter selection with this one
        document.querySelectorAll("#qmsCapPills .qms-pill")
          .forEach(p => p.classList.remove("is-selected"));
        pill.classList.add("is-selected");
        qmsCapSelected = i;
        qmsActiveMode  = "chapter";
      }

      const btn = document.getElementById("qmsCapStartBtn");
      if (btn) btn.disabled = (qmsCapSelected === null);
      _qmsUpdateCardStates();
    });

    container.appendChild(pill);
  }
}

function _buildQMSMultiPills() {
  const container = document.getElementById("qmsMultiPills");
  if (!container) return;

  for (let i = 1; i <= TOTAL_CHAPTERS; i++) {
    const pill = document.createElement("button");
    pill.className   = "qms-pill";
    pill.textContent = String(i).padStart(2, "0");
    pill.dataset.ch  = i;

    pill.addEventListener("click", () => {
      if (trialGuestMode) { openTrialPaywall("Quiz Multi"); return; }
      // Entering multi mode clears any chapter selection
      if (qmsActiveMode === "chapter") _qmsResetCapMode();

      // Toggle this chapter
      if (qmsMultiSelected.has(i)) {
        qmsMultiSelected.delete(i);
        pill.classList.remove("is-selected");
      } else {
        qmsMultiSelected.add(i);
        pill.classList.add("is-selected");
      }

      const count = qmsMultiSelected.size;
      qmsActiveMode = count > 0 ? "multi" : null;

      const btn  = document.getElementById("qmsMultiStartBtn");
      const hint = document.getElementById("qmsMultiHint");
      if (btn) btn.disabled = count < 2;
      if (hint) {
        if (count === 0) {
          hint.textContent = "Seleziona almeno 2 capitoli";
          hint.classList.remove("is-ok");
        } else if (count === 1) {
          hint.textContent = "Seleziona ancora 1 capitolo";
          hint.classList.remove("is-ok");
        } else {
          hint.textContent = `${count} capitoli selezionati ✓`;
          hint.classList.add("is-ok");
        }
      }

      _qmsUpdateCardStates();
    });

    container.appendChild(pill);
  }
}

// ── Start actions ──────────────────────────────────────────────────────────

function startStudyQuiz() {
  const destination = trialGuestMode ? "/studia-quiz/prova-gratis" : "/studia-quiz";
  scheduleExclusiveAppNavigation(
    "start-study-quiz",
    () => closeQuizModeScreen({ forNavigation: true }),
    () => { window.location.href = window.MagicRoutes?.visit(destination) || destination; }
  );
}

function startMixQuiz() {
  if (trialGuestMode) {
    const attempts = getTrialMixAttempts();
    if (attempts >= 2) { openTrialPaywall("Quiz Mix 786"); return; }
    scheduleExclusiveAppNavigation(
      "start-trial-mix-quiz",
      () => {
        setTrialMixAttempts(attempts + 1);
        closeQuizModeScreen({ forNavigation: true });
      },
      () => { window.location.href = "/quiz/prova-gratis/capitolo-1/misto"; }
    );
    return;
  }
  scheduleExclusiveAppNavigation(
    "start-mix-quiz",
    () => closeQuizModeScreen({ forNavigation: true }),
    () => { window.location.href = getQuizPath(); }
  );
}

function startCapQuiz() {
  if (trialGuestMode && !isFreeTrialChapter(qmsCapSelected)) { openTrialPaywall("Questo quiz"); return; }
  if (qmsCapSelected === null) return;
  const ch = qmsCapSelected;
  const destination = trialGuestMode
    ? `/quiz/prova-gratis/capitolo-${ch}`
    : getQuizPath({ chapters: String(ch) });
  scheduleExclusiveAppNavigation(
    `start-chapter-quiz-${ch}`,
    () => closeQuizModeScreen({ forNavigation: true }),
    () => { window.location.href = window.MagicRoutes?.visit(destination) || destination; }
  );
}

function startMultiQuiz() {
  if (trialGuestMode) { openTrialPaywall("Quiz Multi"); return; }
  if (qmsMultiSelected.size < 2) return;
  const chapters = Array.from(qmsMultiSelected).sort((a, b) => a - b).join(",");
  scheduleExclusiveAppNavigation(
    `start-multi-quiz-${chapters}`,
    () => closeQuizModeScreen({ forNavigation: true }),
    () => { window.location.href = window.MagicRoutes?.visit(getQuizPath({ chapters })) || getQuizPath({ chapters }); }
  );
}

/***********************
 * ADMIN PANEL
 ***********************/
const ADMIN_EXPIRING_DAYS = 16;
const ADMIN_RECENT_LIMIT = 10;
const ADMIN_SEARCH_DEBOUNCE_MS = 300;
const ADMIN_SEARCH_MIN_DIGITS = 6;
const adminState = {
  users: [],
  tab: "users",
  query: "",
  mode: "recent",
  totalAvailable: null,
  loadError: false,
  loading: false,
  loadVersion: 0,
  searchTimer: null,
  searchComposing: false,
  promoLoading: false,
  promoLoaded: false,
  promoError: "",
  confirm: null
};

function getCurrentSessionRole() {
  const session = readStoredSession();
  return String(session?.role || "user").trim().toLowerCase();
}

function isCurrentSessionAdmin() {
  return getCurrentSessionRole() === "admin";
}

function updateAdminEntryVisibility() {
  const btn = document.getElementById("adminEntryBtn");
  if (!btn) return;
  const adminPanel = document.getElementById("adminPanel");
  const adminPanelIsOpen = Boolean(adminPanel && !adminPanel.classList.contains("hidden"));
  const publicScreenIsOpen = ["landing", "login", "join", "about"].some(id => {
    const screen = document.getElementById(id);
    return screen && !screen.classList.contains("hidden");
  });
  const shouldShow = Boolean(getCurrentSessionPhone())
    && isCurrentSessionAdmin()
    && !adminPanelIsOpen
    && !publicScreenIsOpen;
  btn.classList.toggle("hidden", !shouldShow);
  syncAppUtilityLayout();
}

function refreshAdminEntryOnResume() {
  if (document.visibilityState === "hidden") return;
  updateAdminEntryVisibility();
}

window.addEventListener("pageshow", refreshAdminEntryOnResume);
window.addEventListener("focus", refreshAdminEntryOnResume);
document.addEventListener("visibilitychange", refreshAdminEntryOnResume);

function getAdminStatus(user) {
  const expiry = user?.expiry ? new Date(user.expiry) : null;
  if (!expiry || isNaN(expiry.getTime())) {
    return user?.status === "expired"
      ? { key: "expired", label: "Scaduto", days: -1 }
      : { key: "no-expiry", label: "No expiry", days: null };
  }
  if (trialGuestMode) {
    document.querySelectorAll("#qmsCapPills .qms-pill").forEach(pill => pill.classList.toggle("guest-qms-locked", !isFreeTrialChapter(pill.dataset.ch)));
    document.getElementById("qmsCardMix")?.classList.add("guest-qms-locked-card");
    document.getElementById("qmsCardMulti")?.classList.add("guest-qms-locked-card");
  }

  const days = Math.ceil((expiry.getTime() - Date.now()) / 86400000);
  if (expiry.getTime() < Date.now()) return { key: "expired", label: "Scaduto", days: Math.min(-1, days) };
  if (days <= ADMIN_EXPIRING_DAYS) return { key: "expiring", label: "In scadenza", days };
  return { key: "active", label: "Attivo", days };
}

function isAdminPromoUser(user) {
  const source = String(user?.accessSource ?? user?.access_source ?? user?.source ?? "")
    .trim()
    .toLowerCase();
  if (["paid", "normal", "regular", "customer", "manual", "admin"].includes(source)) return false;

  const promoFlag = user?.isPromo ?? user?.is_promo ?? user?.promoUser ?? user?.promo_user ?? user?.promo;
  if (promoFlag !== undefined && promoFlag !== null && String(promoFlag).trim() !== "") {
    return promoFlag === true
      || promoFlag === 1
      || ["1", "true", "yes", "si", "sì", "promo"].includes(String(promoFlag).trim().toLowerCase());
  }

  if (source === "promo" || source === "promotion" || source === "promotional") return true;

  return Number(user?.promoDaysUsed ?? user?.promo_days_used) > 0
    || Number(user?.promoRedemptions ?? user?.promo_redemptions) > 0
    || Boolean(String(user?.lastPromoCodeId ?? user?.last_promo_code_id ?? "").trim());
}

function getAdminPhoneKey(phone) {
  return normalizePhone(phone);
}

function getAdminDuplicatePhones(users = adminState.users) {
  const counts = users.reduce((acc, user) => {
    const phone = getAdminPhoneKey(user.phone);
    if (phone) acc.set(phone, (acc.get(phone) || 0) + 1);
    return acc;
  }, new Map());
  return new Set(Array.from(counts.entries()).filter(([, count]) => count > 1).map(([phone]) => phone));
}

function getAdminRegistrationTime(user) {
  const value = user?.registration_date
    ?? user?.registrationDate
    ?? user?.created_at
    ?? user?.createdAt;
  const date = value ? new Date(value) : null;
  return date && !isNaN(date.getTime()) ? date.getTime() : 0;
}

function mergeAdminPromoUsers(users, promoUsers) {
  const promoByPhone = new Map((Array.isArray(promoUsers) ? promoUsers : []).map(user => [
    getAdminPhoneKey(user?.phone),
    {
      accessSource: String(user?.accessSource || "").trim().toLowerCase(),
      isPromo: user?.isPromo === true,
      promoDaysUsed: Math.max(0, Number(user?.promoDaysUsed) || 0),
      promoRedemptions: Math.max(0, Number(user?.promoRedemptions) || 0)
    }
  ]));

  return (Array.isArray(users) ? users : []).map(user => ({
    ...user,
    ...(promoByPhone.get(getAdminPhoneKey(user?.phone)) || {})
  }));
}

function normalizeAdminSearch(input) {
  return String(input || "").replace(/\D+/g, "").replace(/^0039/, "39");
}

function isRenewActionVisible(user) {
  const status = getAdminStatus(user);
  return status.key === "expiring" || status.key === "expired";
}

function formatAdminDate(value) {
  if (!value) return "Nessuna";
  const date = new Date(value);
  if (isNaN(date.getTime())) return "Nessuna";
  return date.toLocaleDateString("it-IT", { year: "numeric", month: "2-digit", day: "2-digit" });
}

function formatDateInput(value) {
  if (!value) return "";
  const date = new Date(value);
  if (isNaN(date.getTime())) return "";
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function setAdminMessage(message = "", type = "") {
  const modalMessage = document.getElementById("adminUserFormMessage");
  if (modalMessage && !document.getElementById("adminUserModal")?.classList.contains("hidden")) {
    modalMessage.textContent = message;
    modalMessage.classList.toggle("hidden", !message);
    modalMessage.classList.toggle("is-error", type === "error");
    modalMessage.classList.toggle("is-success", type === "success");
    if (message && type === "error") {
      const body = modalMessage.closest(".admin-editor-body");
      if (body) body.scrollTop = 0;
    }
  }
  const el = document.getElementById("adminMessage");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("hidden", !message);
  el.classList.toggle("is-success", type === "success");
  el.classList.toggle("is-error", type === "error");
}

function getAdminErrorMessage(error) {
  if (error === "bad_quizbank") return "Valore QuizBank non valido. Seleziona o deseleziona il flag.";
  if (error === "all_quiz_not_confirmed") return "Attivazione All Quiz non confermata. Verifica la versione del servizio accessi.";
  if (error === "all_quiz_column_invalid") return "Controlla l’intestazione All_quiz nel foglio utenti.";
  if (error === "quizbank_column_missing") return "Nel foglio utenti manca la colonna Quiz_bank, oppure è duplicata. Correggi l'intestazione prima di salvare.";
  if (error === "quizbank_not_confirmed") return "Il server non ha confermato il flag QuizBank. Aggiorna lo script Google e verifica il numero nell'elenco: potrebbe essere già stato salvato.";
  if (error === "save_unconfirmed") return "Salvataggio non confermato. I dati restano qui: controlla il numero nell'elenco prima di riprovare.";
  if (error === "admin_required") return "Accesso admin richiesto.";
  if (error === "token_expired" || error === "unauthorized") return "Sessione scaduta. Effettua nuovamente il login.";
  if (error === "duplicate") return "Questo numero esiste gia.";
  if (error === "not_found") return "Utente non trovato.";
  if (error === "bad_phone" || error === "bad_new_phone") return "Numero di telefono non valido.";
  if (error === "bad_expiry") return "Data di scadenza non valida.";
  if (error === "missing_server_config") return "Configurazione admin mancante sul server.";
  if (["admin_backend_error", "busy", "rate_limited", "server_error", "service_unavailable", "temporary_error"].includes(error)) {
    return "Il servizio utenti è momentaneamente occupato. Riprova tra pochi secondi.";
  }
  if (error === "bad_action" || error === "unknown_admin_action") return "Il pannello Admin deve essere aggiornato.";
  return "Operazione non riuscita. Riprova.";
}

const ADMIN_READ_RETRYABLE_ERRORS = new Set([
  "admin_backend_error",
  "busy",
  "rate_limited",
  "server_error",
  "service_unavailable",
  "temporary_error"
]);

function waitForAdminRetry(delayMs) {
  return new Promise(resolve => setTimeout(resolve, delayMs));
}

async function adminRequest(action, fields = {}, retryToken = true, transientAttempt = 0) {
  if (!isCurrentSessionAdmin()) throw new Error("admin_required");

  const hasToken = await ensureAccessToken({ force: !isAccessTokenUsable() });
  if (!hasToken && !getCurrentAccessToken()) throw new Error("unauthorized");

  const readOnlyAction = action === "recent" || action === "list" || action === "search" || action === "promo_users";
  const maxTransientAttempts = action === "promo_users" ? 1 : 2;
  const controller = readOnlyAction ? null : new AbortController();
  const deadline = controller ? setTimeout(() => controller.abort(), 30_000) : null;
  let response;
  let data;
  try {
    response = await fetch(ADMIN_API, {
      method: "POST",
      ...(controller ? { signal: controller.signal } : {}),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        sessionPhone: getCurrentSessionPhone(),
        deviceId: getCurrentSessionDeviceId(),
        accessToken: getCurrentAccessToken(),
        ...fields
      })
    });
    data = await response.json().catch(() => null);
  } catch {
    if (readOnlyAction && transientAttempt < maxTransientAttempts) {
      await waitForAdminRetry(transientAttempt === 0 ? 700 : 1400);
      return adminRequest(action, fields, retryToken, transientAttempt + 1);
    }
    throw new Error(readOnlyAction ? "service_unavailable" : "save_unconfirmed");
  } finally {
    if (deadline) clearTimeout(deadline);
  }

  if ((response.status === 401 || response.status === 403) && retryToken && data?.error === "token_expired") {
    await ensureAccessToken({ force: true });
    return adminRequest(action, fields, false, transientAttempt);
  }

  if (!response.ok || !data?.success) {
    const errorCode = !readOnlyAction && response.status >= 500
      && (!data?.error || ["service_unavailable", "server_error"].includes(data.error))
      ? "save_unconfirmed"
      : String(data?.error || (readOnlyAction ? "admin_backend_error" : "save_unconfirmed")).trim();
    if (readOnlyAction && transientAttempt < maxTransientAttempts && ADMIN_READ_RETRYABLE_ERRORS.has(errorCode)) {
      await waitForAdminRetry(transientAttempt === 0 ? 700 : 1400);
      return adminRequest(action, fields, retryToken, transientAttempt + 1);
    }
    throw new Error(errorCode);
  }

  return data;
}

const adminPaths = {users:'studenti',promo:'promo',expiring:'in-scadenza',expired:'scaduti',duplicates:'duplicati'};
function setupAdminUI() {
  const adminTabs = Array.from(document.querySelectorAll(".admin-tab"));
  adminTabs.forEach((tab, index) => {
    tab.addEventListener("click", () => {
      const wasExpired = adminState.tab === "expired";
      setAdminTab(tab.dataset.adminTab || "users");
      if (window.MagicRoutes && currentScreen === 'admin' && adminPaths[adminState.tab]) {
        history.replaceState({screen:'admin'},'', '/admin/'+adminPaths[adminState.tab]);
      }
      if (wasExpired !== (adminState.tab === "expired")) {
        adminLoadAllUsers();
        return;
      }
      if (adminState.loading) { renderAdminLoading(); return; }
      renderAdminUsers();
      if (adminState.tab === "promo"
          && adminState.mode === "all"
          && !adminState.promoLoaded
          && !adminState.promoLoading) {
        void adminLoadPromoUsers(adminState.loadVersion);
      }
    });

    tab.addEventListener("keydown", event => {
      const key = event.key;
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
      event.preventDefault();
      const nextIndex = key === "Home"
        ? 0
        : key === "End"
          ? adminTabs.length - 1
          : key === "ArrowRight"
            ? (index + 1) % adminTabs.length
            : (index - 1 + adminTabs.length) % adminTabs.length;
      adminTabs[nextIndex]?.focus();
      adminTabs[nextIndex]?.click();
    });
  });

  const search = document.getElementById("adminSearchInput");
  const clearSearch = document.getElementById("adminSearchClear");
  search?.addEventListener("compositionstart", () => {
    adminState.searchComposing = true;
  });
  search?.addEventListener("compositionend", () => {
    adminState.searchComposing = false;
    scheduleAdminPhoneSearch(search.value || "");
  });
  search?.addEventListener("input", () => {
    if (!adminState.searchComposing) scheduleAdminPhoneSearch(search.value || "");
  });
  search?.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing || adminState.searchComposing) return;
    event.preventDefault();
    scheduleAdminPhoneSearch(search.value || "", { immediate: true });
  });

  clearSearch?.addEventListener("click", () => {
    clearAdminPhoneSearch({ focus: true });
  });

  document.getElementById("adminLoadAllUsers")?.addEventListener("click", adminLoadAllUsers);

  document.getElementById("adminUserList")?.addEventListener("click", event => {
    const button = event.target.closest("[data-admin-action]");
    if (!button) return;
    const phone = button.dataset.phone || "";
    const user = adminState.users.find(item => item.phone === phone);
    if (!user) return;

    const action = button.dataset.adminAction;
    if (action === "edit") adminOpenUserModal("edit", user);
    if (action === "renew") adminOpenUserModal("renew", user);
    if (action === "reset") adminOpenConfirm("reset_devices", user);
    if (action === "delete") adminOpenConfirm("delete", user);
    if (action === "send") adminOpenUserWhatsApp(user);
  });

  document.getElementById("adminUserForm")?.addEventListener("submit", event => {
    event.preventDefault();
    adminSubmitUserModal();
  });

  document.getElementById("adminClipboardBtn")?.addEventListener("click", adminFillBulkFromClipboard);
  document.getElementById("adminUserForm")?.addEventListener("input", adminUpdateUserFormSummary);
  document.getElementById("adminUserForm")?.addEventListener("change", adminUpdateUserFormSummary);
}

let adminPanelBound = false;
async function showAdminPanel() {
  if (!isCurrentSessionAdmin()) {
    updateAdminEntryVisibility();
    showHome();
    return;
  }

  let loadPromise = Promise.resolve();
  const started = runExclusiveAppAction("show-admin", () => {
    hideAll();
    document.getElementById("adminPanel")?.classList.remove("hidden");
    document.body.classList.add("admin-mode");
    setChapterMode(false);
    setProfileIconVisible(false);
    setLoggedInChrome();
    currentScreen = "admin";
    globalThis.MagicFeatures?.present?.(currentScreen);
    globalThis.MagicFeatures?.optional("admin");
    globalThis.MagicFeatures?.optional("tools");
    if (!adminPanelBound) { setupAdminUI(); adminPanelBound = true; }
    updateAdminEntryVisibility();
    setAppRoute({ screen: "admin" });
    const tab = Object.keys(adminPaths).find(key=>location.pathname === '/admin/'+adminPaths[key]);
    setAdminTab(tab || "users");
    loadPromise = adminLoadUsers(true, tab && tab !== 'users' ? 'all' : 'recent');
  }, { holdMs: 360 });
  if (!started) return;
  await loadPromise;
}

function getAdminResponseUsers(data) {
  if (Array.isArray(data?.list)) return data.list;
  if (data?.user && typeof data.user === "object") return [data.user];
  if (data?.result && typeof data.result === "object") return [data.result];
  return [];
}

function scheduleAdminPhoneSearch(value, { immediate = false } = {}) {
  if (adminState.searchTimer) clearTimeout(adminState.searchTimer);
  adminState.searchTimer = null;
  adminState.loadVersion += 1;
  adminState.loading = false;
  adminState.query = String(value || "");

  const digits = normalizeAdminSearch(adminState.query);
  document.getElementById("adminSearchClear")?.classList.toggle("hidden", !digits);

  if (!digits) {
    void adminLoadUsers(true, "recent");
    return;
  }

  if (adminState.tab !== "expired") setAdminTab("users");
  adminState.mode = "search-pending";
  adminState.users = [];
  adminState.totalAvailable = null;
  adminState.promoLoaded = false;
  adminState.promoLoading = false;
  adminState.promoError = "";
  setAdminMessage(digits.length < ADMIN_SEARCH_MIN_DIGITS
    ? `Inserisci almeno ${ADMIN_SEARCH_MIN_DIGITS} cifre del telefono.`
    : "Ricerca utente...");
  renderAdminUsers();

  if (digits.length < ADMIN_SEARCH_MIN_DIGITS) return;
  adminState.searchTimer = setTimeout(() => {
    adminState.searchTimer = null;
    void adminLoadUsers(true, "search");
  }, immediate ? 0 : ADMIN_SEARCH_DEBOUNCE_MS);
}

function clearAdminPhoneSearch({ focus = false } = {}) {
  const search = document.getElementById("adminSearchInput");
  if (adminState.searchTimer) clearTimeout(adminState.searchTimer);
  adminState.searchTimer = null;
  if (search) search.value = "";
  adminState.query = "";
  document.getElementById("adminSearchClear")?.classList.add("hidden");
  void adminLoadUsers(true, "recent");
  if (focus) search?.focus();
}

function adminLoadAllUsers() {
  const search = document.getElementById("adminSearchInput");
  if (adminState.searchTimer) clearTimeout(adminState.searchTimer);
  adminState.searchTimer = null;
  adminState.query = "";
  if (search) search.value = "";
  document.getElementById("adminSearchClear")?.classList.add("hidden");
  void adminLoadUsers(true, "all");
}

function adminRefreshUsers() {
  const requestedMode = adminState.mode === "all"
    ? "all"
    : adminState.mode === "search" && normalizeAdminSearch(adminState.query).length >= ADMIN_SEARCH_MIN_DIGITS
      ? "search"
      : "recent";
  return adminLoadUsers(true, requestedMode);
}

async function adminLoadUsers(force = false, requestedMode = "", allowScopeSwitch = true) {
  if (!isCurrentSessionAdmin()) return;
  if (adminState.loading && !force) return;

  const mode = ["recent", "all", "search"].includes(requestedMode)
    ? requestedMode
    : adminState.mode === "all"
      ? "all"
      : adminState.mode === "search"
        ? "search"
        : "recent";
  const phone = mode === "search" ? adminState.query : "";
  if (mode === "search" && normalizeAdminSearch(phone).length < ADMIN_SEARCH_MIN_DIGITS) return;
  if (mode !== "search") {
    adminState.query = "";
    const search = document.getElementById("adminSearchInput");
    if (search) search.value = "";
    document.getElementById("adminSearchClear")?.classList.add("hidden");
  }

  const scope = adminState.tab === "expired" ? "expired" : "active";
  const loadVersion = ++adminState.loadVersion;
  adminState.users = [];
  adminState.searchOtherScope = "";
  adminState.totalAvailable = null;
  adminState.loadError = false;
  adminState.loading = true;
  adminState.mode = mode;
  renderAdminLoading();
  setAdminMessage(mode === "all"
    ? scope === "expired" ? "Caricamento utenti scaduti..." : "Caricamento utenti validi..."
    : mode === "search"
      ? "Ricerca utente..."
      : "Caricamento ultimi utenti...");

  try {
    const action = mode === "all" ? "list" : mode === "search" ? "search" : "recent";
    const data = await adminRequest(action, { scope, ...(mode === "search" ? { phone } : {}) });
    if (loadVersion !== adminState.loadVersion) return;
    adminState.searchOtherScope = mode === "search" && ["active", "expired"].includes(data?.foundInScope)
      ? data.foundInScope : "";
    if (mode === "search" && allowScopeSwitch && adminState.searchOtherScope && adminState.searchOtherScope !== scope) {
      // Exact lookup only: enter the correct section before requesting its row.
      // One switch at most; concurrent edits/new searches must not fan out.
      setAdminTab(adminState.searchOtherScope === "expired" ? "expired" : "users");
      return await adminLoadUsers(true, "search", false);
    }

    adminState.users = getAdminResponseUsers(data)
      .filter(user => (getAdminStatus(user).key === "expired") === (scope === "expired"))
      .sort((a, b) => getAdminRegistrationTime(b) - getAdminRegistrationTime(a));
    const total = data?.total;
    adminState.totalAvailable = total !== undefined && total !== null && Number.isFinite(Number(total))
      ? Math.max(0, Number(total))
      : null;
    adminState.promoLoaded = false;
    adminState.promoLoading = false;
    adminState.promoError = "";
    setAdminMessage(mode === "all"
      ? `${adminState.users.length} utenti caricati.`
      : mode === "search"
        ? adminState.users.length
          ? `${adminState.users.length} utente trovato.`
          : getAdminSearchEmptyMessage()
        : "Ultimi 10 utenti aggiornati.", "success");
    renderAdminUsers();
    if (mode === "all" && adminState.tab === "promo") {
      void adminLoadPromoUsers(loadVersion);
    }
  } catch (err) {
    if (loadVersion !== adminState.loadVersion) return;
    if (mode === "search" && err.message === "not_found") {
      adminState.users = [];
      adminState.totalAvailable = 0;
      adminState.promoLoaded = false;
      adminState.promoLoading = false;
      adminState.promoError = "";
      setAdminMessage("Nessun utente trovato.");
      renderAdminUsers();
      return;
    }
    adminState.loadError = true;
    setAdminMessage(getAdminErrorMessage(err.message), "error");
    renderAdminUsers();
  } finally {
    if (loadVersion === adminState.loadVersion) {
      adminState.loading = false;
      updateAdminDatasetControls();
    }
  }
}

async function adminLoadPromoUsers(loadVersion) {
  if (!isCurrentSessionAdmin()) return;
  adminState.promoLoading = true;
  adminState.promoError = "";
  if (adminState.tab === "promo") renderAdminUsers();

  try {
    const data = await adminRequest("promo_users", { scope: "active" });
    if (loadVersion !== adminState.loadVersion) return;
    adminState.users = mergeAdminPromoUsers(adminState.users, data.list);
    adminState.promoLoaded = true;
  } catch (error) {
    if (loadVersion !== adminState.loadVersion) return;
    adminState.promoError = getAdminErrorMessage(error?.message || "service_unavailable");
  } finally {
    if (loadVersion === adminState.loadVersion) {
      adminState.promoLoading = false;
      renderAdminUsers();
    }
  }
}

function adminRetryPromoUsers() {
  if (adminState.promoLoading) return;
  void adminLoadPromoUsers(adminState.loadVersion);
}

function updateAdminDatasetControls() {
  const title = document.getElementById("adminDatasetTitle");
  const caption = document.getElementById("adminDatasetCaption");
  const loadAll = document.getElementById("adminLoadAllUsers");
  const totalLabel = document.getElementById("adminStatTotalLabel");
  const list = document.getElementById("adminUserList");
  const count = adminState.users.length;
  const expired = adminState.tab === "expired";
  let titleText = expired ? "Ultimi 10 utenti scaduti" : "Ultimi 10 utenti validi aggiunti";
  let captionText = adminState.totalAvailable !== null && adminState.totalAvailable > count
    ? `${count} caricati su ${adminState.totalAvailable}. Ricerca per telefono oppure carica l'elenco completo.`
    : "Gli utenti scaduti sono disponibili solo nella sezione Scaduti.";

  if (adminState.mode === "all") {
    titleText = expired ? "Utenti scaduti" : "Tutti gli utenti validi";
    captionText = adminState.loading
      ? "Caricamento dell'elenco completo in corso..."
      : `${count} utenti ${expired ? "scaduti" : "validi"} caricati.${expired ? "" : " Per gli altri apri Scaduti."}`;
  } else if (adminState.mode === "search") {
    titleText = "Risultati della ricerca";
    captionText = adminState.loading
      ? "Ricerca nel database in corso..."
      : count
        ? `Risultati per ${normalizeAdminSearch(adminState.query)}. Non è stato caricato l'elenco completo.`
        : getAdminSearchEmptyMessage();
  } else if (adminState.mode === "search-pending") {
    titleText = "Cerca per numero di telefono";
    captionText = `Inserisci almeno ${ADMIN_SEARCH_MIN_DIGITS} cifre; la ricerca avviene senza caricare tutti gli utenti.`;
  } else if (adminState.loading) {
    captionText = "Caricamento dei 10 utenti più recenti in corso...";
  }

  if (title) title.textContent = titleText;
  if (caption) caption.textContent = captionText;
  if (totalLabel) totalLabel.textContent = adminState.mode === "all" ? "Totale" : "Caricati";
  if (loadAll) {
    const allLoaded = adminState.mode === "all" && !adminState.loading && !adminState.loadError;
    loadAll.disabled = adminState.loading || allLoaded;
    loadAll.classList.toggle("is-loading", adminState.loading && adminState.mode === "all");
    loadAll.setAttribute("aria-busy", adminState.loading && adminState.mode === "all" ? "true" : "false");
    loadAll.textContent = adminState.loading && adminState.mode === "all"
      ? "Caricamento..."
      : allLoaded
        ? expired ? "Utenti scaduti caricati" : "Utenti validi caricati"
        : expired ? "Carica utenti scaduti" : "Carica tutti gli utenti";
  }
  list?.setAttribute("aria-busy", adminState.loading ? "true" : "false");
}

function renderAdminLoading() {
  updateAdminDatasetControls();
  const list = document.getElementById("adminUserList");
  if (list) list.innerHTML = `
    <div class="admin-loading magic-loading-indicator magic-loading-indicator--panel" role="status">
      <span class="magic-loading-indicator__media" aria-hidden="true"><img class="magic-loading-indicator__image" src="icons/compact-v1/loading_headlight.webp" alt=""></span>
      <strong class="magic-loading-indicator__label">Caricamento utenti…</strong>
    </div>`;
}

function getAdminSearchEmptyMessage() {
  if (adminState.searchOtherScope === "expired") return "Questo numero è presente in Scaduti. Apri Scaduti per visualizzarlo o rinnovalo da Aggiungi utenti.";
  if (adminState.searchOtherScope === "active") return "Questo numero è già valido. Apri Users per visualizzarlo.";
  return "Nessun utente trovato nella sezione selezionata. Controlla il numero completo.";
}

function getFilteredAdminUsers() {
  const query = normalizeAdminSearch(adminState.query);
  const duplicates = getAdminDuplicatePhones();
  return adminState.users.filter(user => {
    const status = getAdminStatus(user);
    const phoneDigits = normalizeAdminSearch(user.phone);
    if (query && !phoneDigits.includes(query)) return false;
    if (adminState.tab !== "expired" && status.key === "expired") return false;
    if (adminState.tab === "promo") return isAdminPromoUser(user);
    if (adminState.tab === "expiring") return status.key === "expiring";
    if (adminState.tab === "expired") return status.key === "expired";
    if (adminState.tab === "duplicates") return duplicates.has(getAdminPhoneKey(user.phone));
    return true;
  });
}

function updateAdminStats() {
  const duplicates = getAdminDuplicatePhones();
  const totals = adminState.users.reduce((acc, user) => {
    const status = getAdminStatus(user);
    acc.total += 1;
    if (status.key === "active") acc.active += 1;
    if (status.key === "expiring") acc.expiring += 1;
    if (status.key === "expired") acc.expired += 1;
    return acc;
  }, { total: 0, active: 0, expiring: 0, expired: 0 });

  const map = {
    adminStatTotal: totals.total,
    adminStatActive: totals.active,
    adminStatExpiring: totals.expiring,
    adminStatExpired: totals.expired,
    adminStatDuplicates: duplicates.size
  };

  Object.entries(map).forEach(([id, value]) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(value);
  });
}

function renderAdminUserCard(user, duplicatePhones = getAdminDuplicatePhones()) {
  const status = getAdminStatus(user);
  const isPromo = isAdminPromoUser(user);
  const isDuplicate = duplicatePhones.has(getAdminPhoneKey(user.phone));
  const showRenew = isRenewActionVisible(user);
  const showSend = showRenew || isPromo;
  const daysText = status.days === null
    ? "senza scadenza"
    : status.days < 0
      ? `${Math.abs(status.days)} giorni fa`
      : `${status.days} giorni`;
  const deviceCount = [user.device1, user.device2].filter(Boolean).length;

  return `
    <article class="admin-user-card is-${status.key}${isPromo ? " is-promo" : ""}">
      <div class="admin-user-head">
        <div class="admin-phone">${escapeHtml(user.phone)}</div>
        <div class="admin-status">
          <span class="admin-status-dot"></span>
          <span>${escapeHtml(status.label)}</span>
        </div>
      </div>
      <div class="admin-meta">
        <span>QuizBank incluso con Magic Book</span>
        ${isPromo ? '<span class="admin-promo-badge">Promo 5 giorni</span>' : ''}
        <span>Scadenza: ${escapeHtml(formatAdminDate(user.expiry))}</span>
        <span>${escapeHtml(daysText)}</span>
        <span>Dispositivi: ${deviceCount}/2</span>
      </div>
      ${isDuplicate ? '<div class="admin-duplicate-note">Possibile duplicato: stesso numero presente piu volte.</div>' : ''}
      <div class="admin-card-actions">
        <button class="admin-action-btn" type="button" data-admin-action="edit" data-phone="${escapeHtml(user.phone)}" aria-label="Modifica">
          <img src="assets/admin/edit.png" alt="">
        </button>
        ${showRenew ? `<button class="admin-action-btn" type="button" data-admin-action="renew" data-phone="${escapeHtml(user.phone)}" aria-label="Rinnova">
          <img src="assets/admin/renew.png" alt="">
        </button>` : ''}
        ${showSend ? `<button class="admin-action-btn is-send${isPromo ? " is-promo-send" : ""}" type="button" data-admin-action="send" data-phone="${escapeHtml(user.phone)}" aria-label="${isPromo ? "Invia offerta promo su WhatsApp" : "Invia WhatsApp"}">Send</button>` : ''}
        <button class="admin-action-btn" type="button" data-admin-action="reset" data-phone="${escapeHtml(user.phone)}" aria-label="Reset dispositivi">
          <img src="assets/admin/reset.png" alt="">
        </button>
        <button class="admin-action-btn is-danger" type="button" data-admin-action="delete" data-phone="${escapeHtml(user.phone)}" aria-label="Elimina">
          <img src="assets/admin/trash.png" alt="">
        </button>
      </div>
    </article>
  `;
}

function renderAdminUsers() {
  updateAdminDatasetControls();
  updateAdminStats();
  const list = document.getElementById("adminUserList");
  if (!list) return;

  if ((adminState.tab === "promo" || adminState.tab === "duplicates") && adminState.mode !== "all") {
    const sectionName = adminState.tab === "promo" ? "tutti gli utenti promo" : "tutti i duplicati";
    list.innerHTML = `
      <div class="admin-requires-all" role="status">
        <strong>Carica l'elenco completo</strong>
        <small>Per vedere ${sectionName} servono tutti i record.</small>
        <button class="admin-secondary-btn" type="button" onclick="adminLoadAllUsers()">Carica tutti gli utenti</button>
      </div>
    `;
    return;
  }

  if (adminState.tab === "promo" && adminState.promoLoading) {
    list.innerHTML = `
      <div class="admin-promo-state is-loading" role="status">
        <span class="admin-promo-spinner magic-loading-indicator__media" aria-hidden="true"><img class="magic-loading-indicator__image" src="icons/compact-v1/loading_headlight.webp" alt=""></span>
        <strong>Caricamento utenti promo...</strong>
        <small>Sto leggendo i dati promozionali dal database.</small>
      </div>
    `;
    return;
  }

  if (adminState.tab === "promo" && adminState.promoError) {
    list.innerHTML = `
      <div class="admin-promo-state is-error" role="alert">
        <strong>Utenti promo non caricati</strong>
        <small>${escapeHtml(adminState.promoError)}</small>
        <button class="admin-promo-retry" type="button" onclick="adminRetryPromoUsers()">Riprova</button>
      </div>
    `;
    return;
  }

  const users = getFilteredAdminUsers();
  if (!users.length) {
    const emptyText = adminState.mode === "search-pending"
      ? `Inserisci almeno ${ADMIN_SEARCH_MIN_DIGITS} cifre del telefono.`
      : adminState.tab === "promo"
        ? "Nessun utente promo trovato."
        : getAdminSearchEmptyMessage();
    list.innerHTML = `<div class="admin-empty">${emptyText}</div>`;
    return;
  }

  const duplicatePhones = getAdminDuplicatePhones();
  if (adminState.tab === "duplicates") {
    const groups = users.reduce((acc, user) => {
      const phone = getAdminPhoneKey(user.phone);
      if (!acc.has(phone)) acc.set(phone, []);
      acc.get(phone).push(user);
      return acc;
    }, new Map());

    list.innerHTML = Array.from(groups.entries()).map(([phone, group]) => `
      <section class="admin-duplicate-group">
        <div class="admin-duplicate-group-title">${escapeHtml(phone)} · ${group.length} record</div>
        <div class="admin-duplicate-cards">
          ${group.map(user => renderAdminUserCard(user, duplicatePhones)).join("")}
        </div>
      </section>
    `).join("");
    return;
  }

  list.innerHTML = users.map(user => renderAdminUserCard(user, duplicatePhones)).join("");
}

let adminUserFormBusy = false;
let adminUserModalCleanup = null;
function setAdminUserFormBusy(busy) {
  adminUserFormBusy = busy;
  document.getElementById("adminUserForm")?.setAttribute("aria-busy", String(busy));
  document.querySelectorAll("#adminUserModal input, #adminUserModal button").forEach(control => {
    if (busy) {
      control.dataset.adminWasDisabled = String(control.disabled);
      control.disabled = true;
    } else if (control.dataset.adminWasDisabled !== undefined) {
      control.disabled = control.dataset.adminWasDisabled === "true";
      delete control.dataset.adminWasDisabled;
    }
  });
}

function adminUpdateUserFormSummary(event) {
  const edited = event?.target;
  if (edited?.getAttribute("aria-invalid") === "true") {
    edited.removeAttribute("aria-invalid");
    const description = (edited.getAttribute("aria-describedby") || "").split(" ").filter(id => id && id !== "adminUserFormMessage");
    if (description.length) edited.setAttribute("aria-describedby", description.join(" "));
    else edited.removeAttribute("aria-describedby");
  }
  const summary = document.getElementById("adminUserFormSummary");
  if (!summary) return;
  if (document.getElementById("adminModalMode")?.value !== "create") {
    summary.textContent = "Le modifiche si applicano al salvataggio.";
    return;
  }
  const entries = getAdminBulkEntries();
  const text = entries.length
    ? `${entries.length} ${entries.length === 1 ? "numero inserito" : "numeri inseriti"}`
    : "Nessun utente inserito";
  if (summary.textContent !== text) summary.textContent = text;
}

function adminMarkInvalidPhones(inputs) {
  inputs.forEach(input => {
    if (!input) return;
    input.setAttribute("aria-invalid", "true");
    const ids = new Set((input.getAttribute("aria-describedby") || "").split(" ").filter(Boolean));
    ids.add("adminUserFormMessage");
    input.setAttribute("aria-describedby", [...ids].join(" "));
  });
  inputs[0]?.focus();
}

function adminOpenUserModal(mode, user = null) {
  if (!isCurrentSessionAdmin()) return;
  if (adminUserFormBusy) return;

  const modal = document.getElementById("adminUserModal");
  const title = document.getElementById("adminModalTitle");
  const modeInput = document.getElementById("adminModalMode");
  const originalPhone = document.getElementById("adminOriginalPhone");
  const bulkFields = document.getElementById("adminBulkFields");
  const phoneField = document.getElementById("adminPhoneField");
  const phone = document.getElementById("adminModalPhone");
  const expiry = document.getElementById("adminModalExpiry");
  const expiryLabel = document.querySelector("#adminExpiryField > span");
  const days = document.getElementById("adminModalDays");
  const daysField = document.getElementById("adminDaysField");
  const expiryField = document.getElementById("adminExpiryField");
  const renewModeField = document.getElementById("adminRenewModeField");
  const addMode = document.getElementById("adminRenewAddMode");
  const save = document.getElementById("adminModalSave");

  if (!modal || !modeInput || !phone || !expiry || !days) return;

  modeInput.value = mode;
  modal.dataset.mode = mode;
  modal.querySelectorAll('[aria-invalid="true"]').forEach(input => adminUpdateUserFormSummary({ target: input }));
  originalPhone.value = user?.phone || "";
  phone.value = user?.phone || "";
  phone.readOnly = mode === "renew";
  expiry.value = mode === "renew" ? "" : formatDateInput(user?.expiry);
  days.value = "90";

  bulkFields?.classList.toggle("hidden", mode !== "create");
  phoneField?.classList.toggle("hidden", mode === "create");
  daysField?.classList.toggle("hidden", mode === "edit" || mode === "create");
  expiryField?.classList.toggle("hidden", mode === "create");
  renewModeField?.classList.toggle("hidden", mode !== "renew");
  if (addMode) addMode.checked = true;
  if (expiryLabel) expiryLabel.textContent = mode === "renew" ? "Scadenza manuale opzionale" : "Scadenza";
  phone.disabled = mode === "create";
  expiry.disabled = mode === "create";
  days.disabled = mode === "create" || mode === "edit";

  if (mode === "create") resetAdminBulkFields();

  if (title) title.textContent = mode === "create" ? "Aggiungi utenti" : mode === "renew" ? "Rinnova accesso" : "Modifica utente";
  if (save) save.textContent = mode === "create" ? "Aggiungi utenti" : mode === "renew" ? "Rinnova accesso" : "Salva modifiche";
  const description = document.getElementById("adminModalDescription");
  if (description) description.textContent = mode === "create"
    ? "I numeri già presenti si rinnovano da oggi per la durata scelta."
    : mode === "renew" ? "Prolunga l’accesso a Magic Book e ai servizi inclusi."
      : "Aggiorna il numero di telefono o la scadenza.";
  adminUpdateUserFormSummary();

  modal.classList.remove("hidden");
  setAdminMessage();
  const editorBody = modal.querySelector(".admin-editor-body");
  if (editorBody) editorBody.scrollTop = 0;
  const firstBulkPhone = document.querySelector(".admin-bulk-phone");
  if (!adminUserModalCleanup && window.MagicBookPopup) {
    const parent = modal.parentNode, next = modal.nextSibling;
    modal.tabIndex = -1;
    const release = window.MagicBookPopup.mount(modal, {
      focusable: () => modal.querySelectorAll("input, button"),
      returnFocus: document.activeElement,
      initialFocus: mode === "create" ? firstBulkPhone : phone,
      bodyClass: "admin-user-popup-open",
      onDismiss: () => adminCloseUserModal()
    });
    adminUserModalCleanup = () => {
      release();
      // The canonical popup owner removes dynamic overlays; retain this static form.
      parent.insertBefore(modal, next?.parentNode === parent ? next : null);
    };
  } else (mode === "create" ? firstBulkPhone : phone)?.focus();
}

function adminCloseUserModal(force = false) {
  if (adminUserFormBusy && force !== true) return;
  document.getElementById("adminUserModal")?.classList.add("hidden");
  if (adminUserModalCleanup) {
    const cleanup = adminUserModalCleanup;
    adminUserModalCleanup = null;
    cleanup();
  }
}

function resetAdminBulkFields() {
  document.querySelectorAll(".admin-bulk-row").forEach(row => {
    const phone = row.querySelector(".admin-bulk-phone");
    const days = row.querySelector(".admin-bulk-days");
    if (phone) phone.value = "";
    if (days) days.value = "90";
  });
}

function getAdminBulkEntries() {
  const rows = Array.from(document.querySelectorAll(".admin-bulk-row"));
  return rows.map(row => {
    const rawPhone = row.querySelector(".admin-bulk-phone")?.value || "";
    const phone = normalizePhone(rawPhone);
    const daysValue = Number(row.querySelector(".admin-bulk-days")?.value || 90);
    return {
      rawPhone,
      phone,
      days: Number.isFinite(daysValue) && daysValue > 0 ? Math.min(Math.floor(daysValue), 3650) : 90
    };
  }).filter(entry => String(entry.rawPhone || "").trim());
}

function getExistingAdminUser(phone) {
  const normalized = getAdminPhoneKey(phone);
  return adminState.users.find(user => getAdminPhoneKey(user.phone) === normalized) || null;
}

function setAdminTab(tabName) {
  adminState.tab = tabName;
  document.querySelectorAll(".admin-tab").forEach(btn => {
    const isActive = btn.dataset.adminTab === tabName;
    btn.classList.toggle("is-active", isActive);
    btn.setAttribute("aria-selected", isActive ? "true" : "false");
    btn.tabIndex = isActive ? 0 : -1;
    if (isActive && btn.id) {
      document.getElementById("adminUserList")?.setAttribute("aria-labelledby", btn.id);
    }
  });
}

function showAdminDuplicateUsers(phones) {
  const uniquePhones = Array.from(new Set(phones.map(getAdminPhoneKey).filter(Boolean)));
  if (!uniquePhones.length) return;

  const search = document.getElementById("adminSearchInput");
  if (search) search.value = "";
  adminState.query = "";
  document.getElementById("adminSearchClear")?.classList.add("hidden");

  setAdminTab("users");
  const phoneSet = new Set(uniquePhones);
  const originalQuery = adminState.query;
  adminState.query = "";
  renderAdminUsers();

  const list = document.getElementById("adminUserList");
  if (!list) return;
  const duplicateUsers = adminState.users.filter(user => phoneSet.has(getAdminPhoneKey(user.phone)));
  if (!duplicateUsers.length) return;
  const oldUsers = adminState.users;
  adminState.users = duplicateUsers;
  renderAdminUsers();
  adminState.users = oldUsers;
  adminState.query = originalQuery;
}

async function adminSubmitUserModal() {
  if (adminUserFormBusy) return;
  const mode = document.getElementById("adminModalMode")?.value || "create";
  const originalPhone = normalizePhone(document.getElementById("adminOriginalPhone")?.value || "");
  const phone = normalizePhone(document.getElementById("adminModalPhone")?.value || "");
  const expiry = document.getElementById("adminModalExpiry")?.value || "";
  const days = Number(document.getElementById("adminModalDays")?.value || 0);
  const addMode = document.getElementById("adminRenewAddMode")?.checked;
  const save = document.getElementById("adminModalSave");
  setAdminMessage();

  if (!phone) {
    if (mode === "create") {
      await adminSubmitBulkCreate(save);
      return;
    }
    setAdminMessage("Inserisci un numero valido.", "error");
    adminMarkInvalidPhones([document.getElementById("adminModalPhone")]);
    return;
  }

  const originalText = save?.textContent || "Salva";
  setAdminUserFormBusy(true);
  if (save) {
    save.disabled = true;
    save.classList.add("is-loading");
    save.setAttribute("aria-busy", "true");
    save.textContent = "Salvataggio...";
  }

  try {
    let successMessage;
    if (mode === "create") {
      const result = await adminRequest("create", { phone, days: days || 90, expiry });
      successMessage = result.outcome === "renewed" ? "Utente già presente: accesso rinnovato." : "Utente creato.";
    } else if (mode === "edit") {
      await adminRequest("update", { phone: originalPhone, newPhone: phone, expiry });
      successMessage = "Utente aggiornato.";
    } else {
      await adminRequest("renew", {
        phone: originalPhone || phone,
        days: days || 90,
        expiry,
        mode: addMode ? "add" : "set",
        accessSource: "paid"
      });
      successMessage = "Rinnovo completato.";
    }

    adminCloseUserModal(true);
    await adminShowSavedUsers([phone]);
    setAdminMessage(successMessage + (adminState.loadError
      ? " L'elenco non si è aggiornato: premi Aggiorna per verificarlo." : ""), "success");
  } catch (err) {
    setAdminMessage(getAdminErrorMessage(err.message), "error");
  } finally {
    setAdminUserFormBusy(false);
    if (save) {
      save.disabled = false;
      save.classList.remove("is-loading");
      save.setAttribute("aria-busy", "false");
      save.textContent = originalText;
    }
  }
}

async function adminShowSavedUsers(phones) {
  if (!phones.length) return adminLoadUsers(true);
  setAdminTab("users");
  if (adminState.searchTimer) clearTimeout(adminState.searchTimer);
  adminState.searchTimer = null;
  if (phones.length === 1) {
    adminState.query = normalizePhone(phones[0]);
    const search = document.getElementById("adminSearchInput");
    if (search) search.value = adminState.query;
    document.getElementById("adminSearchClear")?.classList.remove("hidden");
    return adminLoadUsers(true, "search");
  }
  return adminLoadUsers(true, "recent");
}

async function adminSubmitBulkCreate(save) {
  if (adminUserFormBusy) return;
  const entries = getAdminBulkEntries();
  if (!entries.length) {
    setAdminMessage("Inserisci almeno un numero.", "error");
    adminMarkInvalidPhones([document.querySelector(".admin-bulk-phone")]);
    return;
  }

  const invalidEntries = entries.filter(entry => !isValidPhoneNumber(entry.phone));
  if (invalidEntries.length) {
    setAdminMessage("Controlla i numeri evidenziati: inserisci un numero di telefono valido, con prefisso.", "error");
    adminMarkInvalidPhones(Array.from(document.querySelectorAll(".admin-bulk-phone")).filter(input => input.value.trim() && !isValidPhoneNumber(normalizePhone(input.value))));
    return;
  }

  const seen = new Set();
  const duplicatedInBatch = [];
  const uniqueEntries = [];
  entries.forEach(entry => {
    if (seen.has(entry.phone)) {
      duplicatedInBatch.push(entry.phone);
      return;
    }
    seen.add(entry.phone);
    uniqueEntries.push(entry);
  });

  const originalText = save?.textContent || "Aggiungi";
  setAdminUserFormBusy(true);
  if (save) {
    save.disabled = true;
    save.classList.add("is-loading");
    save.setAttribute("aria-busy", "true");
    save.textContent = "Aggiungo...";
  }

  const created = [];
  const renewed = [];
  const failed = [];

  try {
    for (const entry of uniqueEntries) {
      try {
        const result = await adminRequest("create", { phone: entry.phone, days: entry.days });
        (result.outcome === "renewed" ? renewed : created).push(entry.phone);
      } catch (err) {
        failed.push({ phone: entry.phone, error: err.message });
      }
    }

    await adminShowSavedUsers([...created, ...renewed]);
    if (!failed.length) adminCloseUserModal(true);
    else {
      // Keep only unresolved rows, including each chosen duration.
      const failedPhones = new Set(failed.map(entry => entry.phone));
      document.querySelectorAll(".admin-bulk-row").forEach(row => {
        const input = row.querySelector(".admin-bulk-phone");
        if (failedPhones.has(normalizePhone(input?.value || ""))) return;
        if (input) input.value = "";
        const daysInput = row.querySelector(".admin-bulk-days");
        if (daysInput) daysInput.value = "90";
      });
    }

    const parts = [];
    if (created.length) parts.push(`${created.length} ${created.length === 1 ? "utente aggiunto" : "utenti aggiunti"}`);
    if (renewed.length) parts.push(`${renewed.length} ${renewed.length === 1 ? "utente rinnovato" : "utenti rinnovati"}`);
    if (duplicatedInBatch.length) parts.push(`${duplicatedInBatch.length} numeri ripetuti nella stessa lista ignorati`);
    if (failed.length) parts.push(`${failed.length} da verificare. ${getAdminErrorMessage(failed[0].error)}`);
    if (adminState.loadError) parts.push("L'elenco non si è aggiornato: premi Aggiorna per verificarlo.");

    setAdminMessage(parts.join(", ") || "Nessun utente aggiunto.", failed.length ? "error" : "success");
    adminUpdateUserFormSummary();
  } finally {
    setAdminUserFormBusy(false);
    if (save) {
      save.disabled = false;
      save.classList.remove("is-loading");
      save.setAttribute("aria-busy", "false");
      save.textContent = originalText;
    }
  }
}

function parseClipboardAdminEntries(text) {
  const lines = String(text || "")
    .split(/\r?\n|;/)
    .map(line => line.trim())
    .filter(Boolean);

  const entries = [];
  const sourceLines = lines.length ? lines : [String(text || "")];

  for (const line of sourceLines) {
    const phoneMatch = line.match(/(?:\+|00)?\d[\d\s().-]{7,}\d/);
    if (!phoneMatch) continue;

    const phone = normalizePhone(phoneMatch[0]);
    if (!phone || entries.some(entry => entry.phone === phone)) continue;

    const rest = line.replace(phoneMatch[0], " ");
    const dayMatch = rest.match(/\b([1-9]\d{0,3})\b/);
    const days = dayMatch ? Math.min(Number(dayMatch[1]), 3650) : 90;
    entries.push({ phone, days });
    if (entries.length >= 6) break;
  }

  return entries;
}

async function adminFillBulkFromClipboard() {
  if (!navigator.clipboard?.readText) {
    setAdminMessage("Clipboard non disponibile su questo browser.", "error");
    return;
  }

  try {
    const text = await navigator.clipboard.readText();
    const entries = parseClipboardAdminEntries(text);
    if (!entries.length) {
      setAdminMessage("Nessun numero valido trovato nella clipboard.", "error");
      return;
    }

    resetAdminBulkFields();
    const rows = Array.from(document.querySelectorAll(".admin-bulk-row"));
    entries.forEach((entry, index) => {
      const row = rows[index];
      if (!row) return;
      const phone = row.querySelector(".admin-bulk-phone");
      const days = row.querySelector(".admin-bulk-days");
      if (phone) phone.value = entry.phone;
      if (days) days.value = String(entry.days || 90);
    });

    setAdminMessage(`${entries.length} numeri caricati dalla clipboard.`, "success");
    adminUpdateUserFormSummary();
  } catch {
    setAdminMessage("Permesso clipboard negato o non disponibile.", "error");
  }
}

function getAdminWhatsAppText(user) {
  if (isAdminPromoUser(user)) return getPromoBanglaMessage();
  const status = getAdminStatus(user);
  if (status.key === "expired") return getExpiredBanglaMessage();
  return getExpiringBanglaMessage(Math.max(0, Number(status.days) || 0));
}

function adminOpenUserWhatsApp(user) {
  const phone = normalizePhone(user?.phone);
  if (!phone) {
    setAdminMessage("Numero utente non valido.", "error");
    return;
  }

  const url = `https://wa.me/${phone}?text=${encodeURIComponent(getAdminWhatsAppText(user))}`;
  openExternalUrl(url);
}

function adminOpenConfirm(action, user) {
  const modal = document.getElementById("adminConfirmModal");
  const title = document.getElementById("adminConfirmTitle");
  const text = document.getElementById("adminConfirmText");
  const button = document.getElementById("adminConfirmAction");
  if (!modal || !button || !user) return;

  adminState.confirm = { action, phone: user.phone };
  if (title) title.textContent = action === "delete" ? "Elimina utente" : "Reset dispositivi";
  if (text) {
    text.textContent = action === "delete"
      ? `Vuoi eliminare l'utente ${user.phone}?`
      : `Vuoi svuotare device1 e device2 per ${user.phone}?`;
  }
  button.textContent = action === "delete" ? "Elimina" : "Reset";
  button.onclick = adminRunConfirm;
  modal.classList.remove("hidden");
}

function adminCloseConfirm() {
  adminState.confirm = null;
  document.getElementById("adminConfirmModal")?.classList.add("hidden");
}

async function adminRunConfirm() {
  const confirm = adminState.confirm;
  const button = document.getElementById("adminConfirmAction");
  if (!confirm) return;

  const originalText = button?.textContent || "Conferma";
  if (button) {
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    button.textContent = "Attendi...";
  }

  try {
    await adminRequest(confirm.action, { phone: confirm.phone });
    setAdminMessage(confirm.action === "delete" ? "Utente eliminato." : "Dispositivi resettati.", "success");
    adminCloseConfirm();
    await adminLoadUsers(true);
  } catch (err) {
    setAdminMessage(getAdminErrorMessage(err.message), "error");
  } finally {
    if (button) {
      button.disabled = false;
      button.classList.remove("is-loading");
      button.setAttribute("aria-busy", "false");
      button.textContent = originalText;
    }
  }
}

/***********************
 * WHATSAPP BUTTON
 ***********************/
const whatsappBtn = document.getElementById("whatsappBtn");
if (whatsappBtn) {
  let moved = false, startX, startY;

  whatsappBtn.addEventListener("touchstart", e => {
    moved = false;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  whatsappBtn.addEventListener("touchmove", e => {
    const dx = Math.abs(e.touches[0].clientX - startX);
    const dy = Math.abs(e.touches[0].clientY - startY);
    if (dx > 6 || dy > 6) {
      moved = true;
      // Home's footer is ordinary scrollable content, not a draggable floating control.
      if (whatsappBtn.closest('.member-utilities')) return;
      whatsappBtn.style.left = (e.touches[0].clientX - 30) + "px";
      whatsappBtn.style.top = (e.touches[0].clientY - 30) + "px";
    }
  }, { passive: true });

  whatsappBtn.addEventListener("click", event => {
    if (!moved || event.detail === 0) {
      openExternalUrl("https://api.whatsapp.com/send/?phone=393663584525&text&type=phone_number&app_absent=0");
    }
  });
}

/***********************
 * PWA INSTALL PROMPT
 ***********************/
(function initPwaInstallPrompt() {
  const INSTALLED_KEY = "magicbook_pwa_installed";
  const ACCEPTED_KEY = "magicbook_pwa_prompt_accepted";
  const SNOOZE_UNTIL_KEY = "magicbook_pwa_prompt_snooze_until";
  const DISMISS_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
  const promptEl = document.getElementById("installPrompt");
  const promptBtn = document.getElementById("installPromptBtn");
  const promptClose = document.getElementById("installPromptClose");
  const promptText = document.getElementById("installPromptText");
  let deferredInstallPrompt = null;
  let installedHere = false;

  function isStandalone() {
    return window.matchMedia?.("(display-mode: standalone)")?.matches || window.navigator.standalone === true;
  }

  function markInstalled() {
    installedHere = true;
    deferredInstallPrompt = null;
    try {
      localStorage.setItem(INSTALLED_KEY, "1");
      localStorage.setItem(ACCEPTED_KEY, "1");
      localStorage.removeItem(SNOOZE_UNTIL_KEY);
    } catch {}
    hidePrompt();
  }

  function shouldSkipPrompt() {
    try {
      const snoozeUntil = Number(localStorage.getItem(SNOOZE_UNTIL_KEY) || 0);
      return localStorage.getItem(INSTALLED_KEY) === "1"
        || localStorage.getItem(ACCEPTED_KEY) === "1"
        || snoozeUntil > Date.now();
    } catch {
      return true;
    }
  }

  function showPrompt(mode = "browser") {
    if (!promptEl || shouldSkipPrompt() || isStandalone()) return;
    if (promptText) {
      promptText.textContent = mode === "ios"
        ? "Apri Condividi e scegli Aggiungi a Home."
        : "Aggiungi alla schermata Home.";
    }
    if (promptBtn) {
      promptBtn.textContent = "Aggiungi";
      promptBtn.dataset.mode = mode;
    }
    promptEl.classList.remove("hidden");
  }

  function hidePrompt() {
    promptEl?.classList.add("hidden");
  }

  if (isStandalone()) {
    markInstalled();
    return;
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
      .register("/service-worker.js?v=43-native-study", { updateViaCache: "none" })
        .then(registration => registration.update())
        .catch(() => {});
    });
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installedHere = false;
    deferredInstallPrompt = event;
    window.setTimeout(() => {
      if (deferredInstallPrompt === event) showPrompt("browser");
    }, 900);
  });

  window.addEventListener("appinstalled", markInstalled);

  // Both entry points share the same one-use browser event. A past install
  // stored in localStorage may already have been uninstalled on this PC.
  async function requestInstall() {
    const event = deferredInstallPrompt;
    if (!event) return "unavailable";
    deferredInstallPrompt = null;
    hidePrompt();
    try {
      const result = await event.prompt();
      const choice = result?.outcome ? result : await event.userChoice;
      if (choice?.outcome === "accepted") markInstalled();
      return choice?.outcome || "unavailable";
    } catch {
      return "unavailable";
    }
  }
  window.MagicWebInstall = Object.freeze({
    available: () => Boolean(deferredInstallPrompt),
    installed: () => installedHere,
    request: requestInstall
  });

  promptBtn?.addEventListener("click", async () => {
    try {
      localStorage.setItem(ACCEPTED_KEY, "1");
      localStorage.removeItem(SNOOZE_UNTIL_KEY);
    } catch {}

    if (promptBtn.dataset.mode === "ios") {
      hidePrompt();
      if (!isStandalone()) {
        openExternalUrl(window.location.href);
      }
      return;
    }

    hidePrompt();
    await requestInstall();
  });

  promptClose?.addEventListener("click", () => {
    try {
      localStorage.setItem(SNOOZE_UNTIL_KEY, String(Date.now() + DISMISS_SNOOZE_MS));
    } catch {}
    hidePrompt();
  });

  const isIosSafari = /iphone|ipad|ipod/i.test(navigator.userAgent)
    && !/crios|fxios|edgios/i.test(navigator.userAgent);
  if (isIosSafari) {
    window.setTimeout(() => showPrompt("ios"), 1200);
  }
})();
