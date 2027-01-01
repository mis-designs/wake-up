(() => {
  "use strict";

  const routes = window.MagicRoutes;
  const routePush = (state,title,path) => routes ? routes.push(state,title,path) : history.pushState(state,title,path);
  const routeReplace = (state,title,path) => routes ? routes.replace(state,title,path) : history.replaceState(state,title,path);
  const publicLink = (a,to) => { if (routes) routes.link(a,to); else a.href=to; };
  const studyVisit = to => routes ? routes.visit(to) : to;
  const QUIZBANK_MODE = document.body.dataset.studySource === "quizbank";
  const TRIAL_MODE = (window.MagicRoutes?.current() || window.location).pathname.replace(/\/+$/, "") === "/studia-quiz/prova-gratis";
  const studyParams = new URLSearchParams((window.MagicRoutes?.current() || window.location).search);
  let chooserMotion;
  let studyPageSummary = "";
  const allStudy = !TRIAL_MODE && !QUIZBANK_MODE && studyParams.get("bank") === "all";
  const fromLibrary = !TRIAL_MODE && !QUIZBANK_MODE && studyParams.get("from") === "libreria";
  const magicLibraryPicker = "/studia-quiz?view=chapters&bank=magic" + (fromLibrary ? "&from=libreria" : "");
  const studyTopic = studyParams.get("topic") || "";
  const studyPageNumber = studyParams.get("page") || "1";
  const setWordSection = allStudy && window.MagicStudyWords
    ? window.MagicStudyWords.create(document.getElementById("study-word-trigger"), ({chapter, topic}, signal) => {
        const query = new URLSearchParams({action:"getAllStudyWords", chapters:String(chapter), topic, phone:session.phone, deviceId:session.deviceId});
        return fetchStudyJson(API + "?" + query, {headers:authHeaders(), cache:"no-store", signal});
      }) : null;
  // Presentation rollout only, not an access/role check. Web release requires
  // an explicit change to "all"; no query string or persisted opt-in enables it.
  const FIGURE_STUDY_ROLLOUT = "android-preview";
  const FIGURE_STUDY_ENABLED = !QUIZBANK_MODE && !TRIAL_MODE && (
    FIGURE_STUDY_ROLLOUT === "all"
    || (FIGURE_STUDY_ROLLOUT === "android-preview" && document.documentElement.classList.contains("android-webview"))
  );
  const API = QUIZBANK_MODE ? "/api/quizbank" : TRIAL_MODE ? "/api/trial" : "/api/quiz";
  const HOME = TRIAL_MODE ? "/prova-gratis" : "/magic-book";
  const TRIAL_ALLOWED_CHAPTERS = new Set([1, 3]);
  const TRIAL_POLICY_VERSION = "chapters-1-3-audio-preview-v2";
  const HELP_MANIFEST_SOURCE = "https://www.tmmbooks.eu/dist/patente/quiz-help-runtime-manifest.json";
  const LOCAL_HELP_SOURCE = "/data/patente/quiz-help-runtime-v2.json";
  const STUDY_HISTORY_KEY = QUIZBANK_MODE ? "magicph-quizbank-history-v1" : "magicph-study-history-v1";
  const STUDY_RETURN_DELAY_MS = 5 * 60 * 1000;
  const STUDY_INTRO_QUESTION = "আজকে কোন অধ্যায়টি পড়তে চাচ্ছেন ?";
  const BANGLA_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
  const AUDIO_ACTION_ICON = '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5.80688 18.5304C5.82459 18.5005 5.84273 18.4709 5.8613 18.4413C7.2158 16.2881 7.99991 13.7418 7.99991 11C7.99991 8.79086 9.79077 7 11.9999 7C14.209 7 15.9999 8.79086 15.9999 11C15.9999 12.017 15.9307 13.0186 15.7966 14M13.6792 20.8436C14.2909 19.6226 14.7924 18.3369 15.1707 17M19.0097 18.132C19.6547 15.8657 20 13.4732 20 11C20 6.58172 16.4183 3 12 3C10.5429 3 9.17669 3.38958 8 4.07026M3 15.3641C3.64066 14.0454 4 12.5646 4 11C4 9.54285 4.38958 8.17669 5.07026 7M11.9999 11C11.9999 14.5172 10.9911 17.7988 9.24707 20.5712" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const CHAPTERS = QUIZBANK_MODE ? Array.from({ length: 50 }, () => "30 domande") : [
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
    "Norme e circolazione dei veicoli",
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
  ];

  // Public labels and totals only. Verified against selectStudyChapterRows in tests.
  const MAGIC_CHAPTER_INFO = [
    {"titleBn":"রাস্তা ব্যবহারের সাধারণ নিয়ম ও দায়িত্ব","count":72},
    {"titleBn":"বিপদ সংকেত","count":47},
    {"titleBn":"নিষেধ সংকেত","count":77},
    {"titleBn":"বাধ্যতামূলক সংকেত","count":36},
    {"titleBn":"অগ্রাধিকারের সংকেত","count":19},
    {"titleBn":"রাস্তায় আঁকা চিহ্ন","count":22},
    {"titleBn":"ট্রাফিক লাইট ও ট্রাফিক পুলিশ","count":20},
    {"titleBn":"তথ্য/নির্দেশনার সংকেত","count":58},
    {"titleBn":"সহায়ক ও কাজের এলাকার সংকেত","count":8},
    {"titleBn":"অতিরিক্ত তথ্য প্যানেল","count":18},
    {"titleBn":"গতিসীমা","count":32},
    {"titleBn":"নিরাপদ দূরত্ব","count":17},
    {"titleBn":"যান চলাচলের নিয়ম","count":33},
    {"titleBn":"অগ্রাধিকার ও মোড়","count":16},
    {"titleBn":"ওভারটেক করার নিয়ম","count":21},
    {"titleBn":"থামা, পার্কিং ও বাধ্যতামূলক থামা","count":26},
    {"titleBn":"মোটরওয়ে/অটস্ট্রাডায় চলাচল","count":62},
    {"titleBn":"লাইট ও হর্ন","count":21},
    {"titleBn":"হেলমেট ও সিটবেল্ট","count":8},
    {"titleBn":"লাইসেন্স ও কাগজপত্র","count":75},
    {"titleBn":"সড়ক দুর্ঘটনা","count":10},
    {"titleBn":"অ্যালকোহল ও মাদক","count":9},
    {"titleBn":"দেওয়ানি ও ফৌজদারি দায়িত্ব","count":20},
    {"titleBn":"জ্বালানি খরচ ও পরিবেশ","count":11},
    {"titleBn":"গাড়ির অংশ ও রক্ষণাবেক্ষণ","count":50}
  ];

  const elements = {
    back: document.getElementById("study-back"),
    title: document.getElementById("study-title"),
    subtitle: document.getElementById("study-subtitle"),
    introTitle: document.getElementById("study-chapters-title"),
    lastChapter: document.getElementById("study-last-chapter"),
    chapters: document.getElementById("study-chapters"),
    chapterGrid: document.getElementById("study-chapter-grid"),
    reader: document.getElementById("study-reader"),
    readerKicker: document.getElementById("study-reader-kicker"),
    readerTitle: document.getElementById("study-reader-title"),
    count: document.getElementById("study-question-count"),
    search: document.getElementById("study-search-input"),
    list: document.getElementById("study-question-list"),
    emptySearch: document.getElementById("study-empty-search"),
    loading: document.getElementById("study-loading"),
    error: document.getElementById("study-error"),
    errorMessage: document.getElementById("study-error-message"),
    retry: document.getElementById("study-retry"),
    toast: document.getElementById("study-toast")
  };

  let currentChapter = null;
  let questions = [];
  let sharedTopic = null;
  let questionOffset = 0;
  let topicReader = null;
  let driveReader, driveReady;
  function leaveSharedTopic() {
    stopChapterVideos?.();
    driveReader?.abort();
    driveReader = driveReady = null;
    document.querySelector(".study-header-tools [data-study-word-entry]")?.remove();
    setWordSection?.(null);
    topicReader?.destroy();
    topicReader = null;
    sharedTopic = null;
  }
  let quizSessionToken = "";
  let quizSessionTokenExpiresAt = 0;
  let quizSessionRefreshPromise = null;
  let helpPromise = null;
  let helpRequest = null;
  let helpIdIndex = null;
  let activePlayback = null;
  let activeTtsPlayback = null;
  let pendingExplanation = null;
  let explanationRequestId = 0;
  let toastTimer = 0;
  let loadRequestId = 0;
  let sheetRequest = null;
  let resumeStudyRequest = false;
  let resumeFigures = false;
  let quizBankReady = false;
  let quizBankContentNoticeShown = false;
  let quizBankCanUploadAudio = false;
  let quizBankRecorder = null;
  let figureStudy = null;
  let figureStudyModule = null;
  let figureView = false;
  let videoClass = null;
  let videoClassModule = null;
  let videoView = false;
  let hubView = false;
  let wordTtsRequestId = 0;
  let ttsRequest = null;
  const QUIZ_SESSION_REFRESH_SKEW_MS = 90 * 1000;
  const STUDY_AUDIO_STATUS_DELAY_MS = 400;
  const STUDY_AUDIO_REQUEST_TIMEOUT_MS = 12000;
  const STUDY_AUDIO_STATUS_TTL_MS = 5 * 60 * 1000;
  const STUDY_AUDIO_STATUS_MAX_ENTRIES = 128;
  const EXPLANATION_AUDIO_SPEED_STEPS = [1, 0.8, 1, 1.25, 1.5, 2];
  const ttsCache = createBoundedCache(48);
  const helpCache = new Map();
  const audioStatusCache = new Map();
  const audioStatusRequests = new Map();
  const pendingAudioStatusChecks = new Map();
  const audioFocus = window.MagicAudioFocus;

  function createBoundedCache(maxEntries = 48) {
    const entries = new Map();
    return {
      get(key) {
        if (!entries.has(key)) return undefined;
        const value = entries.get(key);
        entries.delete(key);
        entries.set(key, value);
        return value;
      },
      set(key, value) {
        entries.delete(key);
        entries.set(key, value);
        while (entries.size > maxEntries) entries.delete(entries.keys().next().value);
      },
      clear() { entries.clear(); }
    };
  }

  function parseSession(raw) {
    if (!raw) return null;
    try {
      const value = JSON.parse(raw);
      if (value?.loggedIn === false) return null;
      return {
        phone: String(value?.phone || ""),
        deviceId: String(value?.deviceId || ""),
        accessToken: String(value?.accessToken || "")
      };
    } catch (_) {
      return null;
    }
  }

  function getSession() {
    try {
    const stored = [
      parseSession(localStorage.getItem("user_session")),
      parseSession(localStorage.getItem("session"))
    ].find(value => value?.phone && value?.deviceId);
    if (stored) return stored;
    if (localStorage.getItem("loggedIn") !== "true") return null;
    const fallback = {
      phone: String(localStorage.getItem("phone") || ""),
      deviceId: String(localStorage.getItem("deviceId") || ""),
      accessToken: String(localStorage.getItem("accessToken") || "")
    };
    return fallback.phone && fallback.deviceId ? fallback : null;
    } catch (_) { return null; }
  }

  function getTrialSession() {
    try {
      const deviceId = String(sessionStorage.getItem("magicbook_trial_id") || "");
      const guestKey = String(sessionStorage.getItem("magicbook_trial_guest_key") || "");
      const expiresAt = Number(sessionStorage.getItem("magicbook_trial_guest_expires") || 0);
      const policyVersion = String(sessionStorage.getItem("magicbook_trial_guest_policy") || "");
      if (!/^[a-zA-Z0-9_-]{16,80}$/.test(deviceId) || !guestKey || expiresAt <= Date.now() || policyVersion !== TRIAL_POLICY_VERSION) return null;
      return { phone: "trial", deviceId, guestKey, accessToken: "" };
    } catch (_) {
      return null;
    }
  }

  function trialOfferUrl(feature) {
    return studyVisit(`/?trialOffer=1&feature=${encodeURIComponent(String(feature || "Studia quiz"))}`);
  }

  function quizBankLoginPath() {
    const sheet = chapterFromLocation();
    return sheet ? `/login#quizbank/${sheet}` : "/login#quizbank";
  }

  const session = TRIAL_MODE ? getTrialSession() : getSession();
  if (!session) {
    if (QUIZBANK_MODE) {
      elements.loading.classList.add("hidden");
      const login = document.getElementById("quizbank-login");
      login.querySelector("a").href = quizBankLoginPath();
      login.classList.remove("hidden");
      // Another tab may complete login while this screen is still open.
      const resume = () => {
        if (!document.hidden && getSession()?.accessToken) location.reload();
      };
      window.addEventListener("storage", event => {
        if (event.key === "user_session" || event.key === "session") resume();
      });
      window.addEventListener("pageshow", event => { if (event.persisted) resume(); });
      document.addEventListener("visibilitychange", resume);
      window.MagicPaint?.done();
      elements.back.addEventListener("click", () => { location.href = "/home"; });
      return;
    }
    window.location.replace(TRIAL_MODE ? trialOfferUrl("Prova gratuita scaduta") : HOME);
    return;
  }
  document.body.classList.toggle("study-trial-mode", TRIAL_MODE);
  if (TRIAL_MODE) {
    const headerKicker = document.querySelector(".study-heading small");
    const practiceLink = document.querySelector(".study-practice-link");
    if (headerKicker) headerKicker.textContent = "PROVA GRATUITA · 7 GIORNI";
    if (practiceLink) publicLink(practiceLink,"/quiz/prova-gratis?chapter=1");
  }

  const studyTheoryButtons = new Set();
  const studyTheoryRequests = new Set();
  const studyTheoryScope = `magic-study:${QUIZBANK_MODE ? "quizbank" : "book"}:${crypto.randomUUID()}`;
  function resetStudyTheory() {
    for (const controller of studyTheoryRequests) controller.abort();
    window.MagicQuizTheory?.reset();
    window.MagicQuizVideo?.reset();
  }
  function clearStudyTheory() {
    resetStudyTheory();
    for (const button of studyTheoryButtons) {
      window.MagicQuizTheory?.destroyButton(button); button.remove();
    }
    studyTheoryButtons.clear();
  }
  async function requestStudyTheory(question, action, language, signal) {
    if (TRIAL_MODE && action === "getQuizTheoryAudio") {
      window.location.href = trialOfferUrl("Spiegazioni audio complete"); throw new Error("trial_premium_audio");
    }
    if (!TRIAL_MODE && !studyVideoIdentity()) { resetStudyTheory(); throw new Error("unauthorized"); }
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    studyTheoryRequests.add(controller);
    const timeout = setTimeout(abort, 28_000);
    try {
      const data = await fetchStudyJson(`${API}?action=${encodeURIComponent(action)}`, {
        method: "POST", cache: "no-store", signal: controller.signal,
        headers: authHeaders({ json: true, withQuizSession: true }),
        body: JSON.stringify({ action, ...(TRIAL_MODE
          ? { trialId: session.deviceId, trialToken: quizSessionToken }
          : { phone: session.phone, deviceId: session.deviceId }),
          questionId: String(question.id), question: question.question, figure: String(question.figure ?? ""),
          ...(QUIZBANK_MODE ? { audioIdentityToken: question.audioIdentityToken || "" } : {}),
          ...(action === "getQuizTheoryAudio" ? { language } : action.includes("Video") ? { video: language } : {}) })
      });
      if (controller.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      if (!TRIAL_MODE && !studyVideoIdentity()) { resetStudyTheory(); throw new Error("unauthorized"); }
      saveAccessToken(data.accessToken, data.accessTokenExpiresAt);
      return data;
    } finally {
      clearTimeout(timeout); studyTheoryRequests.delete(controller);
      signal?.removeEventListener("abort", abort);
    }
  }
  function createStudyTheoryButton(question, card) {
    if (!window.MagicQuizTheory) return null;
    const button = window.MagicQuizTheory.createButton({ question, cacheScope: studyTheoryScope,
      isCurrent: () => (TRIAL_MODE || Boolean(studyVideoIdentity())) && questions.includes(question)
        && !elements.reader.classList.contains("hidden") && card.isConnected && !card.hidden,
      request: (action, language, signal) => requestStudyTheory(question, action, language, signal) });
    button.addEventListener("click", () => stopPlayback(), { capture: true });
    button.dataset.quizTheoryEntry = "study"; studyTheoryButtons.add(button);
    return button;
  }
  window.addEventListener("storage", () => { if (!TRIAL_MODE && !studyVideoIdentity()) resetStudyTheory(); });
  document.addEventListener("visibilitychange", () => {
    if (!TRIAL_MODE && !document.hidden && !studyVideoIdentity()) resetStudyTheory();
  });

  function accessToken() {
    if (TRIAL_MODE) return "";
    try {
      return String(localStorage.getItem("accessToken") || session.accessToken || "");
    } catch (_) {
      return session.accessToken || "";
    }
  }

  let wordAccessTimer;
  let stopChapterVideos;
  let wordPrincipal = '';
  let deniedWordToken = null;
  const wordReader = window.createStudyWordReader?.((vocabulary, signal) =>
    fetch(API, {
      method:'POST', headers:authHeaders({json:true}), cache:'no-store', signal,
      body:JSON.stringify({action:'getStudyWords', phone:session.phone, deviceId:session.deviceId, vocabulary})
    }), status => {
      deniedWordToken = accessToken();
      syncWordEntries();
      showToast(status === 401 ? "Sessione scaduta. Accedi di nuovo per aprire le parole."
        : "Accesso alle parole non disponibile. Verifica il tuo account.");
    }, {
      canSpeakLocally: () => Boolean(wordPrincipal && vocabularySession()?.studyPrincipal === wordPrincipal),
      request: (speechToken, signal) => fetch(API, {
        method:"POST", headers:authHeaders({json:true}), cache:"no-store", signal,
        body:JSON.stringify({action:"getStudyWordAudio", phone:session.phone, deviceId:session.deviceId,
          vocabulary:{speechToken}})
      }),
      audioUrl: base64AudioUrl
    });
  function currentStudyToken() {
    if (TRIAL_MODE || QUIZBANK_MODE) return "";
    const current = getSession();
    const sameAccount = current && current.phone === session.phone && current.deviceId === session.deviceId;
    return sameAccount ? (localStorage.getItem("accessToken") || current.accessToken || "") : "";
  }
  function studyAdmin() {
    const token = currentStudyToken();
    const role = token ? window.AccountRole?.status(token) : null;
    return role?.studyPrincipal ? role : null;
  }
  // Reader visibility only. The API verifies the signature on every page and audio request.
  // Never reuse this permission for the admin video index or chapter tools.
  function vocabularySession() {
    const token = currentStudyToken();
    if (!token || token === deniedWordToken) return null;
    try {
      const parts = token.split(".");
      if (parts.length !== 2 || !parts[1]) return null;
      const data = JSON.parse(atob(parts[0].replace(/-/g, "+").replace(/_/g, "/")));
      if (data.purpose !== "access" || data.phone !== session.phone || data.deviceId !== session.deviceId ||
          !Number.isFinite(data.exp) || data.exp <= Date.now()) return null;
      if (data.role === "admin") return studyAdmin();
      if (data.role !== "user") return null;
      return { studyPrincipal: JSON.stringify([data.phone, data.deviceId, "user", data.credentialRevision]), expires: data.exp };
    } catch { return null; }
  }
  function syncWordEntries() {
    clearTimeout(wordAccessTimer);
    const role = vocabularySession();
    const allowed = Boolean(wordReader && role);
    if (wordPrincipal && wordPrincipal !== role?.studyPrincipal) {
      stopChapterVideos?.();
      setWordSection?.(null);
      buildChapterPicker();
    }
    if (!allowed || (wordPrincipal && wordPrincipal !== role.studyPrincipal)) wordReader?.close();
    wordPrincipal = allowed ? role.studyPrincipal : '';
    for (const slot of document.querySelectorAll("[data-study-word-entry]")) {
      slot.hidden = !allowed;
      if (!allowed) {
        slot.replaceChildren();
        continue;
      }
      if (slot.firstChild) continue;
      const chapter = slot.dataset.studyWordEntry;
      if (chapter === "capitoli" && !slot.closest(".study-header-tools")) {
        const template = slot.closest(".study-chapter-grid") ? "study-word-catalog-card" : "study-word-hero";
        slot.append(document.getElementById(template).content.cloneNode(true));
      } else {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "wl-topic-entry";
        button.title = "Impara parole · শব্দার্থ শিখুন";
        button.setAttribute("aria-label", button.title);
        button.setAttribute("aria-haspopup", "dialog");
        button.setAttribute("aria-controls", "wordLessons");
        button.dataset.openStudyWords = chapter === "capitoli" ? chapter : "ch" + chapter.padStart(2, "0");
        const icon = document.createElement("img");
        icon.src = "/icons/dizionario.png?v=6d8000501111";
        icon.width = icon.height = 30;
        icon.alt = "";
        const label = document.createElement("span");
        label.className = "wl-topic-label";
        const bn = document.createElement("span");
        bn.lang = "bn";
        bn.textContent = "শব্দার্থ শিখুন";
        label.append("Impara parole", bn);
        button.append(icon, label);
        slot.append(button);
      }
    }
    if (role) wordAccessTimer = setTimeout(syncWordEntries, Math.min(2147483647, Math.max(1, role.expires - Date.now() + 10)));
    return allowed;
  }
  function wordSlot(chapter) {
    const slot = document.createElement("div");
    slot.dataset.studyWordEntry = String(chapter); slot.hidden = true;
    slot.addEventListener("click", event => {
      const control = event.target.closest("[data-open-study-words]");
      if (!control) return;
      if (!syncWordEntries() || !control.isConnected) {
        showToast("Accedi di nuovo per aprire le parole.");
        return;
      }
      wordReader.open(control.dataset.openStudyWords);
    });
    return slot;
  }
  function showChapterWords(chapter = "capitoli") {
    if (TRIAL_MODE || QUIZBANK_MODE) return;
    const tools = document.querySelector(".study-header-tools");
    tools.querySelector("[data-study-word-entry]")?.remove();
    tools.append(wordSlot(chapter));
    syncWordEntries();
  }
  window.addEventListener("storage", syncWordEntries);
  function restoreWordReader() {
    syncWordEntries();
    if (!wordPrincipal || !history.state?.studyWords) return false;
    wordReader.open(history.state.studyWords, false);
    return wordReader.visible;
  }
  // From Dizionario the navigation itself is the reader's history entry.
  // Leave the regular Studia picker and its access checks in charge underneath.
  function openDictionaryLessons() {
    if (!syncWordEntries()) {
      showToast("Accedi di nuovo per aprire le parole.");
      return;
    }
    const dialog = document.getElementById("wordLessons");
    const returnToDictionary = () => {
      if (!wordPrincipal || dialog.open) return;
      if (history.length > 1 && document.referrer.startsWith(location.origin + "/")) history.back();
      else location.replace("/dizionario");
    };
    dialog.addEventListener("close", returnToDictionary, {once:true});
    window.addEventListener("pagehide", () => dialog.removeEventListener("close", returnToDictionary), {once:true});
    wordReader.open("capitoli", false);
  }
  window.addEventListener("pageshow", restoreWordReader);
  if (wordReader) window.MagicBookPopup.registerHistoryLayer(() => wordReader.closeOnBack() || restoreWordReader());

  function saveAccessToken(token, expiresAt) {
    if (TRIAL_MODE) return;
    if (QUIZBANK_MODE && !studyVideoIdentity()) return;
    if (!token || !expiresAt) return;
    session.accessToken = token;
    try {
      localStorage.setItem("accessToken", token);
      localStorage.setItem("accessTokenExpiresAt", String(expiresAt));
      syncWordEntries();
      const stored = JSON.parse(localStorage.getItem("user_session") || "{}");
      if (stored?.phone) {
        stored.accessToken = token;
        stored.accessTokenExpiresAt = expiresAt;
        localStorage.setItem("user_session", JSON.stringify(stored));
      }
    } catch (_) {}
  }

  function authHeaders({ withQuizSession = false, json = false } = {}) {
    const headers = new Headers();
    const token = accessToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    if (withQuizSession && quizSessionToken) headers.set("X-Quiz-Session", quizSessionToken);
    if (json) headers.set("Content-Type", "application/json");
    return headers;
  }

  function clearSessionAndExit() {
    clearStudyTheory();
    if (QUIZBANK_MODE) {
      showQuizBankError(new Error("unauthorized"));
      return;
    }
    if (TRIAL_MODE) {
      try {
        ["magicbook_trial_guest_key", "magicbook_trial_guest_expires", "magicbook_trial_guest_policy"]
          .forEach(key => sessionStorage.removeItem(key));
      } catch (_) {}
      window.location.replace(trialOfferUrl("Prova gratuita scaduta"));
      return;
    }
    ["loggedIn", "phone", "expiry", "user_session", "session", "accessToken", "accessTokenExpiresAt"]
      .forEach(key => localStorage.removeItem(key));
    window.location.replace(HOME);
  }

  async function readApiResponse(response) {
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403) {
      const code = String(data.error || "unauthorized");
      if (["expired", "not_found", "device_replaced", "device_mismatch", "unauthorized", "invalid_guest_key", "trial_session_expired"].includes(code)) {
        clearSessionAndExit();
      }
      throw new Error(code);
    }
    if (!response.ok) throw Object.assign(new Error(data.error || `study_api_${response.status}`), { status: response.status });
    return data;
  }

  function quizApiAction(url) {
    try {
      return new URL(url, window.location.origin).searchParams.get("action") || "";
    } catch (_) {
      return "";
    }
  }

  function isQuizSessionProtectedAction(action) {
    return ["getItalianAudio", "getBengaliAudio", "getTTS", "getQuizTheory", "getQuizTheoryAudio", "getQuizVideo", "saveVideoSeries", "createQuizVideoUpload", "uploadQuizVideoChunk", "confirmQuizVideoUpload", "deleteQuizVideo", "cleanupQuizVideo"].includes(String(action || ""));
  }

  async function refreshQuizSession() {
    if (TRIAL_MODE) return { ok: false, error: new Error("trial_session_refresh_not_needed") };
    if (quizSessionRefreshPromise) return quizSessionRefreshPromise;

    quizSessionRefreshPromise = (async () => {
      const response = await fetch(API, {
        method: "POST",
        headers: authHeaders({ withQuizSession: true, json: true }),
        body: JSON.stringify({
          action: "refreshQuizSession",
          phone: session.phone,
          deviceId: session.deviceId,
          chapters: String(currentChapter || ""),
          mode: ""
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(String(data?.error || `study_session_refresh_${response.status}`));
        error.status = response.status;
        throw error;
      }
      if (!data?.quizSessionToken || !data?.quizSessionTokenExpiresAt) {
        throw new Error("invalid_quiz_session_refresh");
      }
      saveAccessToken(data.accessToken, data.accessTokenExpiresAt);
      quizSessionToken = String(data.quizSessionToken);
      quizSessionTokenExpiresAt = Number(data.quizSessionTokenExpiresAt) || 0;
      return { ok: true };
    })()
      .then(result => result)
      .catch(error => ({ ok: false, error }))
      .finally(() => { quizSessionRefreshPromise = null; });

    return quizSessionRefreshPromise;
  }

  async function ensureFreshQuizSession() {
    if (TRIAL_MODE || !quizSessionToken || !quizSessionTokenExpiresAt) return { ok: true };
    if (quizSessionTokenExpiresAt > Date.now() + QUIZ_SESSION_REFRESH_SKEW_MS) return { ok: true };
    return refreshQuizSession();
  }

  function reportQuizBankContentChanged(code) {
    if (QUIZBANK_MODE && code === "quizbank_content_changed_refresh_required" && !quizBankContentNoticeShown) {
      quizBankContentNoticeShown = true;
      showToast("La scheda è stata aggiornata. Ricarica la pagina prima di usare o salvare gli audio.");
    }
  }

  async function fetchStudyJson(url, options = {}) {
    if (QUIZBANK_MODE && !studyVideoIdentity()) { showQuizBankError(new Error("unauthorized")); throw new Error("unauthorized"); }
    const { allowSessionRefresh = true, ...fetchOptions } = options;
    const action = quizApiAction(url);
    if (allowSessionRefresh && !TRIAL_MODE && isQuizSessionProtectedAction(action)) {
      const freshSession = await ensureFreshQuizSession();
      if (!freshSession.ok && [401, 403].includes(Number(freshSession.error?.status))) {
        if (QUIZBANK_MODE) showQuizBankError(freshSession.error);
        else clearSessionAndExit();
        throw freshSession.error;
      }
    }

    const requestHeaders = new Headers(fetchOptions.headers || {});
    if (!TRIAL_MODE && isQuizSessionProtectedAction(action)) {
      const currentAuthHeaders = authHeaders({ withQuizSession: true });
      if (currentAuthHeaders.has("Authorization")) {
        requestHeaders.set("Authorization", currentAuthHeaders.get("Authorization"));
      } else {
        requestHeaders.delete("Authorization");
      }
      if (currentAuthHeaders.has("X-Quiz-Session")) {
        requestHeaders.set("X-Quiz-Session", currentAuthHeaders.get("X-Quiz-Session"));
      } else {
        requestHeaders.delete("X-Quiz-Session");
      }
    }

    const speech = action === "getItalianAudio" || action === "getTTS";
    const timed = QUIZBANK_MODE ? createTimedAudioRequest(fetchOptions.signal, speech ? 15000 : undefined) : null;
    let response, data;
    try {
      response = await fetch(url, { ...fetchOptions, headers: requestHeaders, ...(timed ? { signal: timed.signal } : {}) });
      data = await response.json().catch(() => ({}));
    } finally { timed?.cleanup(); }
    if (QUIZBANK_MODE || allStudy) saveAccessToken(response.headers.get("X-Access-Token"), Number(response.headers.get("X-Access-Token-Expires")));
    const error = String(data?.error || "");
    reportQuizBankContentChanged(error);
    if (
      allowSessionRefresh
      && !TRIAL_MODE
      && isQuizSessionProtectedAction(action)
      && (error === "quiz_session_expired" || error === "token_expired")
    ) {
      const refreshed = await refreshQuizSession();
      if (refreshed.ok) return fetchStudyJson(url, { ...fetchOptions, allowSessionRefresh: false });
      if ([401, 403].includes(Number(refreshed.error?.status))) {
        if (QUIZBANK_MODE) { showQuizBankError(refreshed.error); throw refreshed.error; }
        clearSessionAndExit();
      }
      throw new Error("quiz_session_refresh_unavailable");
    }
    if (!response.ok) {
      if ([401, 403].includes(response.status)) {
        if (QUIZBANK_MODE) {
          const accessError = new Error(error || "unauthorized");
          showQuizBankError(accessError);
          throw accessError;
        }
        if (["expired", "not_found", "device_replaced", "device_mismatch", "unauthorized", "invalid_guest_key", "trial_session_expired"].includes(error)) {
          clearSessionAndExit();
        }
        throw new Error(error || "unauthorized");
      }
      const failure = new Error(error || `study_api_${response.status}`);
      if (!TRIAL_MODE && response.status === 503 && data?.speechUnavailable === true && speech) {
        failure.speechUnavailable = true;
        failure.spokenText = new URLSearchParams(String(url).split("?")[1]).get("text");
      }
      throw failure;
    }
    return data;
  }

  function chapterFromLocation() {
    if (QUIZBANK_MODE) {
      const value = new URLSearchParams((window.MagicRoutes?.current() || window.location).search).get("scheda");
      const sheet = Number(value);
      return Number.isInteger(sheet) && sheet >= 1 && sheet <= 50 ? sheet : null;
    }
    const match = (window.MagicRoutes?.current() || window.location).pathname.replace(/\/+$/, "").match(/^\/studia-quiz\/capitolo-(\d{1,2})$/);
    const value = match?.[1] || new URLSearchParams((window.MagicRoutes?.current() || window.location).search).get("chapter") || "";
    const chapter = Number(value);
    return Number.isInteger(chapter) && chapter >= 1 && chapter <= CHAPTERS.length ? chapter : null;
  }

  function chapterPath(chapter) {
    if (QUIZBANK_MODE) return `/quizbank?scheda=${Number(chapter)}`;
    if (TRIAL_MODE) return `/studia-quiz/prova-gratis?chapter=${Number(chapter)}`;
    return `/studia-quiz/capitolo-${String(chapter).padStart(2, "0")}` + (fromLibrary ? "?from=libreria" : "");
  }

  function toBanglaNumber(value) {
    return String(value).replace(/\d/g, digit => BANGLA_DIGITS[Number(digit)]);
  }

  function readStudyHistory() {
    try {
      const stored = JSON.parse(localStorage.getItem(STUDY_HISTORY_KEY) || "null");
      const chapter = Number(stored?.chapter);
      const leftAt = Number(stored?.leftAt);
      if (!Number.isInteger(chapter) || chapter < 1 || chapter > CHAPTERS.length) return null;
      return { chapter, leftAt: Number.isFinite(leftAt) && leftAt > 0 ? leftAt : 0 };
    } catch (_) {
      return null;
    }
  }

  function rememberStudyChapter(chapter) {
    try {
      localStorage.setItem(STUDY_HISTORY_KEY, JSON.stringify({ chapter, leftAt: 0 }));
    } catch (_) {}
  }

  function markStudyChapterExit(chapter) {
    const history = readStudyHistory();
    if (!history || history.chapter !== chapter) return;
    try {
      localStorage.setItem(STUDY_HISTORY_KEY, JSON.stringify({ chapter, leftAt: Date.now() }));
    } catch (_) {}
  }

  function renderStudyIntro(now = Date.now()) {
    if (QUIZBANK_MODE) return;
    if (elements.introTitle) elements.introTitle.textContent = STUDY_INTRO_QUESTION;
    if (!elements.lastChapter) return;
    const history = readStudyHistory();
    const showLastChapter = Boolean(
      history?.leftAt && now - history.leftAt >= STUDY_RETURN_DELAY_MS
    );
    elements.lastChapter.textContent = showLastChapter
      ? `শেষবার আপনি পড়েছিলেন অধ্যায় ${toBanglaNumber(history.chapter)}`
      : "";
    elements.lastChapter.classList.toggle("hidden", !showLastChapter);
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    const timer = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 2800);
    toastTimer = timer;
    return () => {
      if (toastTimer !== timer) return;
      window.clearTimeout(timer);
      elements.toast.classList.remove("is-visible");
      elements.toast.textContent = "";
    };
  }

  function buildChapterPicker() {
    const preview = Boolean(studyAdmin());
    document.body.classList.toggle("master-study-tools",preview);
    const fragment = document.createDocumentFragment();
    if (!QUIZBANK_MODE && !TRIAL_MODE) {
      const series = document.createElement("a");
      series.className = "study-trucchi";
      publicLink(series,"/studia-quiz?view=videos&group=trucchi&from=chapters");
      series.setAttribute("aria-label", "Trucchi · Guarda l’introduzione e i sette episodi");
      const image = document.createElement("img");
      image.src = "/assets/video-class/trucchi.webp?v=c4caf955a2e8";
      image.alt = "Trucchi"; image.width = 1200; image.height = 675;
      image.loading = "lazy"; image.decoding = "async";
      const action = document.createElement("span");
      action.className = "study-series-badge";
      action.textContent = "Guarda gli episodi";
      series.append(image, action);
      series.addEventListener("click", event => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault(); navigateStudy(routes?.original(series) || series.getAttribute("href"));
      });
      const intro = elements.chapters.querySelector(".study-intro");
      let pair = elements.chapters.querySelector(".study-chapter-overview");
      if (!preview) {
        if (pair) pair.replaceWith(intro);
        fragment.append(series);
      } else {
        if (!pair) {
          pair = document.createElement("div");
          pair.className = "study-chapter-overview";
          intro.before(pair);
        }
        pair.replaceChildren(intro, series);
      }
    }
    CHAPTERS.forEach((name, index) => {
      const chapter = index + 1;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "study-chapter";
      button.dataset.chapter = String(chapter);
      const trialChapterOpen = !TRIAL_MODE || TRIAL_ALLOWED_CHAPTERS.has(chapter);
      button.classList.toggle("is-trial-open", TRIAL_MODE && trialChapterOpen);
      button.classList.toggle("is-trial-locked", TRIAL_MODE && !trialChapterOpen);
      button.setAttribute("aria-label", trialChapterOpen
        ? QUIZBANK_MODE ? `Studia la scheda ${chapter}: ${name}` : `Studia il capitolo ${chapter}: ${name}`
        : `Capitolo ${chapter} bloccato. Scopri i pacchetti MagicBook.`);

      if (preview) {
        const {titleBn, count} = MAGIC_CHAPTER_INFO[index];
        button.removeAttribute("aria-label"); // Include both languages and the count in its accessible name.
        appendStudyCopy(button, name, titleBn, true, count, chapter);
        illustrateChapter(button, chapter);
      } else {
        const number = document.createElement("span");
        number.className = "study-chapter-number";
        number.textContent = String(chapter).padStart(2, "0");
        const copy = document.createElement("span");
        copy.className = "study-chapter-copy";
        const label = document.createElement("small");
        label.textContent = QUIZBANK_MODE ? "SCHEDA" : "CAPITOLO";
        const title = document.createElement("strong");
        title.textContent = name;
        copy.append(label, title);
        const arrow = document.createElement("span");
        arrow.className = "study-chapter-arrow";
        const arrowIcon = document.createElement("img");
        arrowIcon.className = "study-system-arrow";
        arrowIcon.src = "icons/next.png";
        arrowIcon.alt = "";
        arrow.setAttribute("aria-hidden", "true");
        if (trialChapterOpen) arrow.appendChild(arrowIcon);
        else arrow.textContent = "🔒";
        if (QUIZBANK_MODE) button.append(copy, number);
        else button.append(number, copy, arrow);
      }
      button.addEventListener("click", () => {
        if (!trialChapterOpen) {
          window.location.href = trialOfferUrl(`Studia quiz · Capitolo ${chapter}`);
          return;
        }
        openChapter(chapter);
      });
      fragment.appendChild(button);
    });
    elements.chapterGrid.replaceChildren(fragment);
    const input = document.getElementById("atlas-chapter-query");
    if (input && document.documentElement.classList.contains("android-webview")) {
      input.parentElement.hidden = false;
      input.oninput = () => {
        const query = normalize(input.value.trim()).replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6));
        const byNumber = /^\d+$/.test(query);
        let matches = 0;
        for (const card of elements.chapterGrid.children) {
          const chapter = Number(card.dataset.chapter);
          if (!chapter) { card.hidden = Boolean(query); continue; }
          const titleBn = !preview ? "" : MAGIC_CHAPTER_INFO[chapter - 1]?.titleBn;
          const visible = byNumber ? chapter === Number(query) : normalize(CHAPTERS[chapter - 1] + " " + titleBn).includes(query);
          card.hidden = !visible;
          if (visible) matches++;
        }
        const status = document.getElementById("atlas-search-result");
        status.textContent = matches ? (matches === 1 ? "1 capitolo" : matches + " capitoli") : "Nessun capitolo trovato. Prova un altro titolo o numero.";
        status.hidden = !query;
      };
      input.oninput();
    }
  }

  function showPicker({ updateHistory = false, scroll = true } = {}) {
    if (updateHistory) window.MagicPaint?.show("cards");
    leaveSharedTopic();
    document.body.classList.remove("study-topic-directory", "study-topic-reader");
    clearStudyTheory();
    chooserMotion?.abort();
    document.getElementById("study-directory")?.classList.add("hidden");
    if (QUIZBANK_MODE && !quizBankReady) { void loadQuizBankCatalog(); return; }
    sheetRequest?.abort();
    if (QUIZBANK_MODE) { helpRequest?.abort(); elements.list.replaceChildren(); }
    hideVideoSurfaces();
    loadRequestId += 1;
    figureStudy?.suspend();
    figureView = false;
    document.body.classList.remove('study-figures-active');
    document.getElementById('study-figures').classList.add('hidden');
    document.getElementById('study-paths').classList.toggle('hidden', !FIGURE_STUDY_ENABLED);
    document.getElementById('study-path-quiz').setAttribute('aria-current', 'page');
    document.getElementById('study-path-figures').removeAttribute('aria-current');
    resetAudioObservation();
    if (currentChapter && !allStudy) markStudyChapterExit(currentChapter);
    currentChapter = null;
    questions = [];
    stopPlayback();
    elements.loading.classList.add("hidden");
    elements.error.classList.add("hidden");
    elements.reader.classList.add("hidden");
    elements.chapters.classList.remove("hidden");
    elements.title.textContent = FIGURE_STUDY_ENABLED ? "Studia" : studyAdmin() ? "Magic Book" : "Studia quiz";
    elements.subtitle.textContent = TRIAL_MODE
      ? "Capitoli 1 e 3 gratuiti per sette giorni, con una selezione di audio."
      : studyAdmin() ? "Scegli un capitolo e studia le domande selezionate." : "Scegli un capitolo e studia tutte le domande.";
    renderStudyIntro();
    document.title = FIGURE_STUDY_ENABLED ? "MagicBook | Studia" : "MagicBook | Studia quiz";
    if (updateHistory) routePush({ screen: "study" }, "", QUIZBANK_MODE ? "/quizbank" : TRIAL_MODE ? "/studia-quiz/prova-gratis" : magicLibraryPicker);
    if (updateHistory && !allStudy) showChapterWords();
    if (QUIZBANK_MODE) {
      document.body.dataset.quizbankView = "catalog";
      elements.title.textContent = "QuizBank";
      elements.subtitle.textContent = "50 schede · 1.500 domande";
      document.title = "QuizBank | Studia";
      elements.introTitle.focus({ preventScroll: true });
    }
    if (scroll) window.scrollTo({ top: 0, behavior: "auto" });
  }

  async function openChapter(chapter, { updateHistory = true } = {}) {
    leaveSharedTopic();
    clearStudyTheory();
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > CHAPTERS.length) return;
    if (TRIAL_MODE && !TRIAL_ALLOWED_CHAPTERS.has(chapter)) {
      window.location.href = trialOfferUrl(`Studia quiz · Capitolo ${chapter}`);
      return;
    }
    window.MagicPaint?.show(allStudy ? "topic" : "questions");
    hideVideoSurfaces();
    const ownRequest = ++loadRequestId;
    sheetRequest?.abort();
    sheetRequest = new AbortController();
    const controller = sheetRequest;
    const deadline = window.setTimeout(() => controller.abort(), 15_000);
    resetAudioObservation();
    if (QUIZBANK_MODE) { helpRequest?.abort(); helpCache.clear(); elements.list.replaceChildren(); }
    figureStudy?.suspend();
    figureView = false;
    document.body.classList.remove('study-figures-active');
    document.getElementById('study-figures').classList.add('hidden');
    document.getElementById('study-paths').classList.add('hidden');
    currentChapter = chapter;
    stopPlayback();
    elements.chapters.classList.add("hidden");
    elements.reader.classList.add("hidden");
    elements.error.classList.add("hidden");
    elements.loading.classList.remove("hidden");
    elements.search.value = "";
    elements.title.textContent = `Capitolo ${String(chapter).padStart(2, "0")}`;
    elements.subtitle.textContent = CHAPTERS[chapter - 1];
    document.title = `MagicBook | Studia quiz · Capitolo ${chapter}`;
    if (QUIZBANK_MODE) {
      document.body.dataset.quizbankView = "reader";
      elements.title.textContent = `Scheda ${String(chapter).padStart(2, "0")}`;
      elements.subtitle.textContent = "QuizBank · Studia le domande";
      document.title = `QuizBank | Scheda ${chapter}`;
    }
    if (updateHistory) routePush({ screen: "studyChapter", chapter }, "", chapterPath(chapter));

    try {
      const query = new URLSearchParams(TRIAL_MODE ? {
        action: "getStudyQuiz",
        trialId: session.deviceId,
        guestKey: session.guestKey,
        chapter: String(chapter)
      } : {
        action: "getStudyQuiz",
        phone: session.phone,
        deviceId: session.deviceId,
        chapters: String(chapter)
      });
      if (allStudy) {
        query.set("action","getAllStudyPage"); query.set("page",studyPageNumber);
        if (studyTopic) query.set("topic", studyTopic);
        if (window.MagicStudyTopic) query.set("layout", "reader");
      }
      if (!TRIAL_MODE) query.set("mediaIndex", "1");
      if (!TRIAL_MODE && !QUIZBANK_MODE) query.set("audioIndex", "1");
      if (!TRIAL_MODE) window.MagicQuizEnglish?.ask(query);
      const data = await fetchStudyJson(`${API}?${query}`, {
        headers: authHeaders(),
        cache: "no-store",
        signal: controller.signal
      });
      if (ownRequest !== loadRequestId) return;
      if (QUIZBANK_MODE && !studyVideoIdentity()) { showQuizBankError(new Error("unauthorized")); return; }
      saveAccessToken(data.accessToken, data.accessTokenExpiresAt);
      quizSessionToken = String((TRIAL_MODE ? data.trialToken : data.quizSessionToken) || "");
      quizSessionTokenExpiresAt = Number((TRIAL_MODE ? data.trialTokenExpiresAt : data.quizSessionTokenExpiresAt) || 0);
      questions = Array.isArray(data.quiz) ? data.quiz : [];
      if (!TRIAL_MODE) window.MagicQuizEnglish?.bind(questions);
      quizBankContentNoticeShown = false;
      if (!TRIAL_MODE) window.MagicQuizVideo?.applySheetIndex?.(questions, data.missingVideos);
      if (QUIZBANK_MODE) setQuizBankCapabilities(data);
      if (!TRIAL_MODE && data.audioIndex) {
        for (const question of questions) {
          const status = data.audioIndex?.[question.id];
          // Admins verify a registered object before offering recording/repair controls.
          if (quizBankCanUploadAudio && status?.available) {
            audioStatusCache.delete(audioStatusKey(question));
          } else if (typeof status?.available === "boolean") {
            cacheAudioAvailability(question, status.available);
          }
        }
      }
      if (allStudy) {
        if (!studyVideoIdentity()) { location.replace("/home"); return; }
        setQuizBankCapabilities(data);
      }
      sharedTopic = allStudy && data.sharedTopic || null;
      if (allStudy && Number(chapter) === 1 && sharedTopic && studyTopic && window.MagicChapterIndex) {
        Object.assign(sharedTopic, window.MagicChapterIndex.topicLabel(studyTopic, data.title, questions[0]?.topicTitleBn || sharedTopic.titleBn));
        data.title = sharedTopic.title;
      }
      questionOffset = Number(data.offset) || 0;
      renderQuestions();
      if (allStudy) showStudyPractice(data);
      else {
        const bar = document.getElementById("study-practice");
        if (bar) {
          bar.hidden = !data.canPracticeStudyChapter;
          if (!bar.hidden) bar.replaceChildren(studyLink("Fai il quiz", "এই অধ্যায় থেকে কুইজ করুন", "/quiz/capitolo-" + chapter, true));
        }
        rememberStudyChapter(chapter);
      }
      elements.loading.classList.add("hidden");
      elements.reader.classList.remove("hidden");
      showChapterWords(chapter);
      if (sharedTopic) {
        topicReader = window.MagicStudyTopic.mount({
          getPreview: () => driveReady,
          reader: elements.reader, list: elements.list, learner: session.phone, topic: sharedTopic, summary: studyPageSummary,
          imageUrl: sharedTopic.figure ? assetUrl(sharedTopic.figure, "topic-cutout-v1") : window.MagicBookChapterArt.coverUrl(chapter),
          fullSource: sharedTopic.figure ? assetUrl(sharedTopic.figure) : "", requestFigureStudy,
          requestPhoto: studyTopic ? (id, signal) => requestTopicPhoto(chapter, id, signal) : null,
          createTopicVideo: studyTopic && window.MagicQuizVideo ? host => topicVideoButton(chapter,
            {id: studyTopic, title: sharedTopic.title}, data.canUploadAudio === true, host) : null,
          stopAudio() { stopPlayback(); closeQuizBankAudioRecorder(); }
        });
      }
      if (QUIZBANK_MODE) {
        quizBankReady = true;
        elements.search.value = new URLSearchParams((window.MagicRoutes?.current() || window.location).search).get("q") || "";
        filterQuestions();
        elements.readerTitle.focus({ preventScroll: true });
      }
      const animals = data.animalMoments === true && sharedTopic && !matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!TRIAL_MODE && (data.masterDrive === true || data.quizMoments === true || animals) && studyVideoIdentity()) {
        const request = driveReader = new AbortController();
        const readerSession = {
          token:accessToken(), currentToken:accessToken, signal:request.signal, expires:quizSessionTokenExpiresAt,
          identity:()=>ownRequest === loadRequestId ? studyVideoIdentity() : ''
        };
        driveReady = animals
          ? import('/quiz-effects.mjs?v=2-preferences').then(ui=>ui.startAnimals(readerSession)).catch(()=>{})
          : import('/master-drive.mjs?v=7-clean').then(ui=>ui.startReader({
          ...readerSession, approval:data.masterDrive, quizMoments:data.quizMoments
        }, {
          bank:allStudy ? 'all' : QUIZBANK_MODE ? 'bank' : 'magic', ch:chapter,
          topic:allStudy ? studyTopic : '', page:allStudy ? Number(studyPageNumber) : 1,
          title:studyTopic ? sharedTopic?.title || data.title : CHAPTERS[chapter-1],
          offset:questionOffset, total:allStudy ? data.total : questions.length, chapterTotal:data.chapterTotal,
          list:elements.list, questions,
          clearSearch() { if (elements.search.value) { elements.search.value = ''; filterQuestions(); } }
        })).catch(()=>{ /* Keep the current reader if the preview cannot load. */ });
      }
      window.scrollTo({ top: 0, behavior: "auto" });
    } catch (error) {
      if (ownRequest !== loadRequestId) return;
      if (QUIZBANK_MODE) { showQuizBankError(error); return; }
      if (error.message === "unauthorized") return;
      elements.loading.classList.add("hidden");
      elements.error.classList.remove("hidden");
      elements.errorMessage.textContent = error.message === "study_chapter_empty"
        ? "Questo capitolo non contiene ancora domande."
        : "Controlla la connessione e riprova.";
    } finally { window.clearTimeout(deadline); }
  }

  function answerLabel(value) {
    if (value === true || value === 1 || ["1", "true", "vero", "v"].includes(String(value).trim().toLowerCase())) return "Vero";
    if (value === false || value === 0 || ["0", "false", "falso", "f"].includes(String(value).trim().toLowerCase())) return "Falso";
    return "";
  }

  function assetUrl(figure, presentation = "numberless-v2") {
    const key = window.QuizAudioIdentity?.normalizeFigure?.(figure);
    return `/api/asset?${new URLSearchParams({
      kind: "figure",
      figure: String(figure || "").trim(),
      ...(key === "fig602" ? { labels: "hs1" } : {}),
      presentation
    })}`;
  }

  function actionButton(className, label, icon) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `study-action magic-loading-control ${className}`;
    const symbol = document.createElement("span");
    symbol.className = "study-action-icon";
    symbol.setAttribute("aria-hidden", "true");
    if (icon === "audio-action") {
      symbol.innerHTML = AUDIO_ACTION_ICON;
    } else if (String(icon).startsWith("icons/")) {
      const image = document.createElement("img");
      image.src = icon;
      image.alt = "";
      symbol.appendChild(image);
    } else {
      symbol.textContent = icon;
    }
    const copy = document.createElement("span");
    copy.textContent = label;
    button.append(symbol, copy);
    return button;
  }

  function createExplanationPlayer(question, index) {
    const surface = document.createElement("div");
    surface.className = "study-explanation-media hidden";

    const artwork = document.createElement("img");
    artwork.className = "study-explanation-artwork";
    artwork.src = "icons/explain_quiz.svg";
    artwork.alt = "";
    artwork.setAttribute("aria-hidden", "true");
    artwork.width = 50;
    artwork.height = 50;
    artwork.loading = "lazy";
    artwork.decoding = "async";
    artwork.draggable = false;

    const root = document.createElement("div");
    root.className = "study-explanation-player magic-loading-host";
    root.setAttribute("role", "group");
    const audioLabel = `Spiegazione audio della domanda ${index + 1}`;
    root.setAttribute("aria-label", audioLabel);

    const play = document.createElement("button");
    play.type = "button";
    play.className = "study-explanation-play magic-loading-control";
    play.setAttribute("aria-label", "Riproduci spiegazione");
    play.innerHTML = `
      <svg class="audio-player-icon audio-player-icon--play" width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
        <path d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M9.5 8.96533C9.5 8.48805 9.5 8.24941 9.59974 8.11618C9.68666 8.00007 9.81971 7.92744 9.96438 7.9171C10.1304 7.90525 10.3311 8.03429 10.7326 8.29239L15.4532 11.3271C15.8016 11.551 15.9758 11.663 16.0359 11.8054C16.0885 11.9298 16.0885 12.0702 16.0359 12.1946C15.9758 12.337 15.8016 12.449 15.4532 12.6729L10.7326 15.7076C10.3311 15.9657 10.1304 16.0948 9.96438 16.0829C9.81971 16.0726 9.68666 15.9999 9.59974 15.8838C9.5 15.7506 9.5 15.512 9.5 15.0347V8.96533Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <svg class="audio-player-icon audio-player-icon--pause" width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
        <path d="M9.5 15V9M14.5 15V9M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `;

    const progress = document.createElement("input");
    progress.className = "study-explanation-progress";
    progress.type = "range";
    progress.min = "0";
    progress.max = "100";
    progress.step = "0.1";
    progress.value = "0";
    progress.setAttribute("aria-label", "Avanzamento spiegazione");

    const speed = document.createElement("button");
    speed.type = "button";
    speed.className = "study-explanation-speed";
    speed.textContent = "1×";
    speed.setAttribute("aria-label", "Velocità 1x");

    const controls = {
      surface,
      root,
      artwork,
      play,
      progress,
      speed,
      speedStep: 0,
      speedValue: EXPLANATION_AUDIO_SPEED_STEPS[0],
      audioLabel,
      key: `explanation:${question.id || fingerprint(question)}`
    };
    play.addEventListener("click", () => playExplanation(question, controls));
    progress.addEventListener("input", () => seekExplanation(controls));
    speed.addEventListener("click", () => changeExplanationSpeed(controls));
    root.append(play, progress, speed);
    surface.append(artwork, root);
    return controls;
  }

  function setSplitBadge(badge, label, value) {
    const caption = document.createElement("span");
    caption.textContent = label;
    const result = document.createElement("strong");
    result.textContent = value;
    badge.append(caption, " ", result);
  }

  function renderQuestion(question, index) {
    const ordinal = questionOffset + index + 1;
    const card = document.createElement("article");
    card.className = "study-question-card";
    card.dataset.questionIndex = String(index);
    card.dataset.search = String(question.question || "").toLocaleLowerCase("it-IT");
    const english = Boolean(question.question_en);
    if (english) {
      card.dataset.search += " " + question.question_en.toLowerCase();
      card.classList.add("study-english-mode");
    }

    const main = document.createElement("div");
    main.className = "study-question-main";
    const answer = answerLabel(question.correct);
    const verdict = english && answer ? (answer === "Vero" ? "True" : "False") : answer;
    if (!sharedTopic) {
      const meta = document.createElement("div");
      meta.className = "study-question-meta";
      const number = document.createElement("span");
      number.className = "study-question-number";
      if (allStudy) {
        setSplitBadge(number, "Domanda", ((Number(studyPageNumber) - 1) * 25) + index + 1);
      } else if (QUIZBANK_MODE) {
        number.textContent = String(index + 1).padStart(2, "0");
        number.setAttribute("aria-label", "Domanda " + (index + 1));
      } else {
        number.textContent = "DOMANDA " + (index + 1);
      }
      meta.appendChild(number);
      if (answer && QUIZBANK_MODE && window.MagicQuizBankSheet) {
        const mark = window.MagicQuizBankSheet.answerMark(answer === "Vero");
        if (english) {
          mark.querySelector(".quizbank-answer-letter").textContent = "T";
          mark.setAttribute("aria-label","Correct answer: " + verdict);
        }
        main.appendChild(mark);
      } else if (answer) {
        const badge = document.createElement("span");
        badge.className = `study-answer ${answer === "Vero" ? "is-true" : "is-false"}`;
        if (english) setSplitBadge(badge, "Answer", verdict);
        else if (allStudy) setSplitBadge(badge, "Risposta", answer);
        else badge.textContent = `RISPOSTA: ${answer.toUpperCase()}`;
        meta.appendChild(badge);
      }
      main.appendChild(meta);
    }

    if (question.figure && question.figure !== sharedTopic?.figure) {
      const figure = document.createElement(sharedTopic ? "button" : "div");
      figure.className = "study-figure-frame";
      const image = document.createElement("img");
      image.className = "study-figure";
      image.loading = "lazy";
      image.alt = `Figura della domanda ${ordinal}`;
      if (sharedTopic) {
        main.classList.add("topic-with-figure");
        figure.type = "button";
        const label = "Ingrandisci la figura della domanda " + ordinal;
        figure.setAttribute("aria-label", label);
        figure.setAttribute("aria-haspopup", "dialog");
        image.onload = () => { figure.classList.remove("topic-figure-error"); figure.setAttribute("aria-label", label); };
        image.onerror = () => { figure.classList.add("topic-figure-error"); figure.setAttribute("aria-label", "Riprova figura della domanda " + ordinal); };
        figure.onclick = () => {
          if (figure.classList.contains("topic-figure-error")) image.src = assetUrl(question.figure);
          else window.MagicBookFigureDetail?.open(image, figure);
        };
        image.src = assetUrl(question.figure);
      } else if (QUIZBANK_MODE) {
        if (question.figureRotation) image.classList.add("quizbank-figure-rotated");
        window.MagicQuizBankFigures.load(image, question, { isCurrent: () => figure.isConnected });
      } else {
        image.src = assetUrl(question.figure);
        image.addEventListener("error", () => figure.remove(), { once: true });
      }
      figure.appendChild(image);
      main.appendChild(figure);
    }

    const text = document.createElement(sharedTopic ? "button" : "p");
    text.className = "study-question-text notranslate";
    text.translate = false;
    text.lang = english ? "en" : "it";
    const sentence = String(question.question_en || question.question || "");
    if (sharedTopic) {
      const row = document.createElement("div");
      row.className = "topic-question-row";
      const number = document.createElement("span");
      number.className = "topic-index";
      number.textContent = String(ordinal).padStart(2, "0");
      number.setAttribute("aria-hidden", "true");
      const wording = document.createElement("span");
      wording.textContent = sentence;
      text.append(number, wording);
      text.setAttribute("aria-label", [(english ? "Question " : "Domanda ") + ordinal, sentence, verdict].filter(Boolean).join(". "));
      const listen = document.createElement("button");
      listen.type = "button";
      listen.className = "topic-listen";
      listen.setAttribute("aria-label", "Ascolta in italiano la domanda " + ordinal);
      listen.title = "Ascolta in italiano";
      const speaker = new Image(17, 17);
      speaker.alt = "";
      speaker.src = "/icons/italian_audio.svg";
      if (english) {
        listen.title = "Listen in English";
        listen.setAttribute("aria-label","Listen in English · " + ordinal);
        listen.textContent = "EN";
      } else listen.append(speaker);
      listen.addEventListener("click", () => playTts(question, "it", listen, card));
      row.append(text, listen);
      if (answer) {
        card.dataset.verdict = answer === "Vero" ? "true" : "false";
        const mark = new Image(21, 21);
        mark.alt = "";
        mark.className = "topic-verdict";
        mark.src = answer === "Vero" ? "/icons/topic-vero.webp" : "/icons/topic-falso.webp?v=2";
        if (english) {
          const letter = document.createElement("span");
          letter.className = "topic-verdict demo-verdict";
          letter.textContent = verdict[0];
          letter.setAttribute("aria-hidden","true");
          row.append(letter);
        } else row.append(mark);
      }
      main.append(row);
    } else {
      text.textContent = sentence;
      main.appendChild(text);
    }

    const actions = document.createElement("div");
    actions.className = "study-actions";
    const trialAudioAvailable = !TRIAL_MODE || question.trialAudioPreview === true;
    const italian = actionButton("study-action-italian", english ? "English" : "Italiano", "audio-action");
    italian.classList.toggle("is-trial-preview", TRIAL_MODE && trialAudioAvailable);
    italian.classList.toggle("is-trial-locked", TRIAL_MODE && !trialAudioAvailable);
    italian.setAttribute("aria-label", trialAudioAvailable
      ? `Ascolta in italiano la domanda ${ordinal}`
      : `Audio italiano Premium per la domanda ${ordinal}`);
    if (english) italian.setAttribute("aria-label","Listen in English · " + ordinal);
    italian.addEventListener("click", () => {
      if (!trialAudioAvailable) window.location.href = trialOfferUrl("Audio italiano completo");
      else playTts(question, "it", italian, card);
    });
    const bangla = actionButton("study-action-bangla", "বাংলা", "audio-action");
    bangla.lang = "bn";
    bangla.classList.toggle("is-trial-preview", TRIAL_MODE && trialAudioAvailable);
    bangla.classList.toggle("is-trial-locked", TRIAL_MODE && !trialAudioAvailable);
    bangla.setAttribute("aria-label", trialAudioAvailable
      ? `Ascolta in bengali la domanda ${ordinal}`
      : `Audio Bengali Premium per la domanda ${ordinal}`);
    bangla.addEventListener("click", () => {
      if (!trialAudioAvailable) window.location.href = trialOfferUrl("Audio Bengali completo");
      else playTts(question, "bn", bangla, card);
    });
    const explanation = createExplanationPlayer(question, ordinal - 1);
    const lockedExplanation = TRIAL_MODE
      ? actionButton("study-action-locked", "Spiegazione audio Premium", "🔒")
      : null;
    lockedExplanation?.addEventListener("click", () => {
      window.location.href = trialOfferUrl("Spiegazioni audio complete");
    });
    const help = actionButton("study-action-help", "Traduzione e parole chiave", "文");
    if (allStudy) {
      help.lastElementChild.textContent = "Traduzione";
    } else if (document.documentElement.classList.contains("android-webview")) {
      help.lastElementChild.textContent = "বাংলা";
      help.lastElementChild.lang = "bn";
      help.setAttribute("aria-label", "বাংলা · Traduzione e parole chiave");
    } else if (QUIZBANK_MODE) {
      const label = help.lastElementChild;
      label.className = "quizbank-help-label";
      const bengali = document.createElement("span");
      bengali.lang = "bn";
      bengali.textContent = "বাংলা";
      const separator = document.createElement("span");
      separator.textContent = "·";
      separator.setAttribute("aria-hidden", "true");
      const keywords = document.createElement("span");
      keywords.lang = "en";
      keywords.textContent = "Keywords";
      label.replaceChildren(bengali, separator, keywords);
    }
    help.setAttribute("aria-expanded", "false");
    help.addEventListener("click", () => toggleHelp(question, card, help));
    actions.append(italian, bangla, lockedExplanation || explanation.surface, help);
    const theoryButton = createStudyTheoryButton(question, card);
    if (theoryButton) actions.insertBefore(theoryButton, help);
    const quizVideo = !TRIAL_MODE && window.MagicQuizVideo ? window.MagicQuizVideo.createButton({
      question, cacheScope: studyTheoryScope, isAdmin: () => QUIZBANK_MODE && quizBankCanUploadAudio === true,
      isCurrent: () => Boolean(studyVideoIdentity()) && questions.includes(question) && card.isConnected && !card.hidden && !elements.reader.classList.contains('hidden'),
      onOpen: () => { window.MagicQuizTheory?.close(); stopPlayback(); },
      request: (action, extra, signal) => requestStudyTheory(question, action, extra, signal)
    }) : null;
    if (quizVideo && !allStudy) actions.insertBefore(quizVideo, help);
    if ((QUIZBANK_MODE || allStudy) && quizBankCanUploadAudio && !english) {
      const upload = document.createElement("button");
      upload.type = "button";
      upload.className = "quiz-audio-add quizbank-upload";
      const uploadIcon = document.createElement("span");
      uploadIcon.className = "quiz-audio-add-icon";
      uploadIcon.setAttribute("aria-hidden", "true");
      upload.appendChild(uploadIcon);
      upload.hidden = true;
      upload.setAttribute("aria-label", `Aggiungi spiegazione audio per la domanda ${ordinal}`);
      upload.title = "Aggiungi spiegazione audio";
      upload.setAttribute("aria-expanded", "false");
      explanation.surface._uploadButton = upload;
      upload.addEventListener("click", () => openQuizBankAudioRecorder(question, explanation, upload));
      actions.insertBefore(upload, help);
    }
    if (allStudy) {
      const row = document.createElement("div");
      row.className = "study-reader-controls";
      const languages = document.createElement("div");
      languages.className = "study-reader-languages";
      languages.setAttribute("role", "group");
      languages.setAttribute("aria-label", "Ascolto e spiegazioni");
      languages.append(italian, bangla);
      if (quizVideo) {
        quizVideo.setAttribute("aria-haspopup", "dialog");
        languages.append(quizVideo);
      }
      row.append(languages, help);
      actions.prepend(row);
    } else if (QUIZBANK_MODE) {
      const languages = document.createElement("div");
      languages.className = "quizbank-language-actions";
      languages.append(italian, bangla, help);
      actions.append(languages);
    }
    main.appendChild(actions);
    card.appendChild(main);
    if (sharedTopic) {
      text.type = "button";
      text.setAttribute("aria-expanded", "false");
      actions.id = "topic-controls-" + index;
      text.setAttribute("aria-controls", actions.id);
      actions.hidden = true;
      help.addEventListener("click", () => observeAudioAvailability(card, question, explanation.surface), {once: true});
      card.setTopicOpen = open => {
        text.setAttribute("aria-expanded", String(open));
        actions.hidden = !open;
        if (!open && help.getAttribute("aria-expanded") === "true") help.click();
      };
    } else if (!TRIAL_MODE) observeAudioAvailability(card, question, explanation.surface);
    return card;
  }

  function closeQuizBankAudioRecorder() {
    quizBankRecorder?.destroy();
    quizBankRecorder = null;
  }

  function openQuizBankAudioRecorder(question, controls, trigger) {
    if ((!QUIZBANK_MODE && !allStudy) || !quizBankCanUploadAudio || !studyVideoIdentity() || !trigger.isConnected) return;
    const generation = loadRequestId;
    const identity = studyVideoIdentity();
    const isCurrent = () => generation === loadRequestId && identity === studyVideoIdentity()
      && quizBankCanUploadAudio && trigger.isConnected;
    closeQuizBankAudioRecorder();
    stopPlayback();
    const container = trigger.closest(".study-question-main");
    if (!container || !window.MagicQuizAudioRecorder) return;
    quizBankRecorder = window.MagicQuizAudioRecorder.create({
      container, isCurrent, allowAudioFile: allStudy, maxBytes: 3 * 1024 * 1024,
      returnFocus: () => trigger.hidden ? controls.play : trigger,
      async save({ blob, mimeType, durationMs }, signal) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        signal.throwIfAborted();
        if (!isCurrent()) throw new DOMException("Cancelled", "AbortError");
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 32768) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
        }
        try {
          return await audioApi("saveQuizAudio", question, { signal, timeoutMs: 30000,
            payload: { audioBase64: btoa(binary), audioMimeType: mimeType, audioDurationMs: durationMs } });
        } catch (error) {
          if (!isCurrent() || signal.aborted) throw error;
          const code = error?.message || "";
          if (code === "quiz_audio_already_exists") {
            audioStatusRequests.get(audioStatusKey(question))?.controller.abort();
            audioStatusRequests.delete(audioStatusKey(question));
            cacheAudioAvailability(question, true);
            paintAudioAvailability(controls.surface, true);
          }
          const terminal = /quizbank_content_changed_refresh_required|quiz_audio_(already_exists|requires_review|requires_repair|upload_conflict)|invalid_audio|audio_too_large/.test(code);
          const message = code === "quizbank_content_changed_refresh_required"
            ? "La scheda è stata aggiornata. Ricarica la pagina prima di registrare o salvare un audio."
            : code === "quiz_audio_already_exists"
            ? "È già presente una spiegazione. Nessun audio è stato sostituito."
            : /requires_review|requires_repair|upload_conflict/.test(code)
              ? "Questa spiegazione richiede una verifica. Nessun audio è stato sostituito."
              : /audio_too_large/.test(code) ? "La registrazione supera 3 MB. Registra una spiegazione più breve."
                : /invalid_audio/.test(code) ? "Registrazione non valida. Chiudi e registra di nuovo."
                  : "Salvataggio non riuscito. La registrazione è ancora qui: riprova con Salva.";
          throw Object.assign(new Error(message), { retryable: !terminal });
        }
      },
      onSaved() {
        if (!isCurrent()) return;
        // Invalidate previous misses, including exact duplicates on this sheet.
        audioStatusCache.clear();
        questions.forEach((row, index) => {
          if (row.question !== question.question || row.figure !== question.figure || row.correct !== question.correct) return;
          const key = audioStatusKey(row);
          audioStatusRequests.get(key)?.controller.abort();
          audioStatusRequests.delete(key);
          cacheAudioAvailability(row, true);
          const surface = elements.list.children[index]?.querySelector(".study-explanation-media");
          if (surface) paintAudioAvailability(surface, true);
        });
        showToast("Spiegazione audio salvata");
        controls.play.focus({ preventScroll: true });
      }
    });
    quizBankRecorder.open({ trigger, question });
  }

  function renderQuestions() {
    clearStudyTheory();
    resetAudioObservation();
    const fragment = document.createDocumentFragment();
    questions.forEach((question, index) => fragment.appendChild(renderQuestion(question, index)));
    elements.list.replaceChildren(fragment);
    elements.readerKicker.textContent = `CAPITOLO ${String(currentChapter).padStart(2, "0")}`;
    elements.readerTitle.textContent = CHAPTERS[currentChapter - 1];
    if (QUIZBANK_MODE) {
      elements.readerKicker.textContent = "";
      elements.readerTitle.textContent = "Preparati alla prossima prova.";
      document.getElementById("quizbank-previous").disabled = currentChapter === 1;
      document.getElementById("quizbank-next").disabled = currentChapter === 50;
      const quizLink = document.getElementById("quizbank-start-quiz");
      if (quizLink) publicLink(quizLink,`/quiz?source=quizbank&scheda=${currentChapter}`);
      const bottomQuiz = document.getElementById("quizbank-bottom-quiz");
      if (bottomQuiz) publicLink(bottomQuiz,`/quiz?source=quizbank&scheda=${currentChapter}`);
      const stopFigures = window.MagicQuizBankSheet?.observeFigures(elements.list);
      const stopPractice = window.MagicQuizBankSheet?.observePractice(bottomQuiz);
      disposeSheetMotion = () => { stopFigures?.(); stopPractice?.(); };
    }
    elements.count.textContent = `${questions.length} domande da studiare`;
    elements.emptySearch.classList.add("hidden");
  }

  function normalize(value = "") {
    return String(value)
      .toLocaleLowerCase("it-IT")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[’]/g, "'")
      .trim()
      .replace(/[.!?]+$/g, "")
      .replace(/\s+/g, " ");
  }

  function hash(value = "") {
    let result = 0x811c9dc5;
    for (let index = 0; index < value.length; index += 1) {
      result ^= value.charCodeAt(index);
      result = Math.imul(result, 0x01000193);
    }
    return (result >>> 0).toString(36);
  }

  function fingerprint(question) {
    const figure = String(question?.figure || question?.img || "").match(/(\d+)(?=\.[a-z0-9]+$|$)/i)?.[1] || "";
    return hash(`${normalize(question?.question)}|${figure}`);
  }

  async function loadHelpLibrary() {
    if (!helpPromise) {
      const controller = QUIZBANK_MODE ? new AbortController() : null;
      helpRequest = controller;
      const deadline = controller ? setTimeout(() => controller.abort(), 12_000) : null;
      window.QUIZ_HELP_RUNTIME_V3_MANIFEST_URL = HELP_MANIFEST_SOURCE;
      const remote = Promise.resolve().then(() => {
        if (!window.QuizHelpRuntimeV3?.load) throw new Error("study_help_runtime_v3_missing");
        return window.QuizHelpRuntimeV3.load(controller ? { signal: controller.signal } : undefined);
      });
      helpPromise = remote
        .catch(() => fetch(LOCAL_HELP_SOURCE, { cache: "force-cache", ...(controller ? { signal: controller.signal } : {}) })
          .then(response => {
            if (!response.ok) throw new Error(`study_help_local_${response.status}`);
            return response.json();
          }))
        .catch(error => {
          helpPromise = null;
          throw error;
        }).finally(() => { if (deadline) clearTimeout(deadline); if (helpRequest === controller) helpRequest = null; });
    }
    return helpPromise;
  }

  const prewarmHelpLibrary = () => loadHelpLibrary().catch(() => {});
  if (!allStudy && !QUIZBANK_MODE && typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(prewarmHelpLibrary, { timeout: 1500 });
  } else if (!allStudy && !QUIZBANK_MODE) {
    window.setTimeout(prewarmHelpLibrary, 500);
  }

  function displayForm(question, canonical, aliases = []) {
    const normalizedQuestion = ` ${normalize(question)} `;
    return [...new Set([...(aliases || []), canonical])]
      .filter(Boolean)
      .sort((left, right) => right.length - left.length)
      .find(candidate => normalizedQuestion.includes(` ${normalize(candidate)} `)) || canonical;
  }

  function visibleKeywords(words = []) {
    const grammar = window.PatenteGlossaryResolver;
    if (!grammar?.isGrammarHidden) return words.filter(Boolean);
    return words.filter(word => word && !grammar.isGrammarHidden({
      canonical_italian: word.canonicalItalian || word.italian,
      lemma: word.lemma || word.canonicalItalian || word.italian,
      type: word.type || "word"
    }, {
      surface: word.italian || word.canonicalItalian
    }));
  }

  function usableBanglaTranslation(value = "") {
    const text = String(value || "").trim();
    return [...text].some(character => {
      const codePoint = character.codePointAt(0);
      return codePoint >= 0x0980 && codePoint <= 0x09ff;
    }) ? text : "";
  }

  function decodeHelp(question, data) {
    if (data?.resolver) {
      // QuizBank occurrence ids are NOT All Books ids. Only accept an exact
      // text/figure match from the runtime; never derive ids from sheet digits.
      let helpQuestion = question.helpId ? { ...question, id: question.helpId } : question;
      if (QUIZBANK_MODE) {
        const candidates = Object.entries(data.runtime?.quizzes || {}).filter(([, row]) =>
          normalize(row.question) === normalize(question.question) && fingerprint(row) === fingerprint(question));
        if (candidates.length !== 1) return null;
        helpQuestion = { ...question, id: candidates[0][0] };
      }
      const resolved = data.resolver.resolve(helpQuestion);
      if (!resolved) return null;
      const translation = usableBanglaTranslation(
        resolved.questionBnStandard || resolved.questionBnEasy || resolved.questionBn
      );
      return {
        ...resolved,
        words: visibleKeywords(resolved.words),
        translation,
        translationSource: translation ? "runtime_v3" : ""
      };
    }
    if (!helpIdIndex) {
      helpIdIndex = new Map();
      Object.values(data.quizzes || {}).forEach(value => {
        if (!Array.isArray(value) || !value[0]) return;
        const id = String(value[0]).toLocaleLowerCase("it-IT");
        helpIdIndex.set(id, value);
        const digits = id.match(/\d+/)?.[0];
        if (digits) helpIdIndex.set(String(Number(digits)), value);
      });
    }
    const sourceId = String(question?.id ?? "").trim().toLocaleLowerCase("it-IT");
    const digits = sourceId.match(/\d+/)?.[0];
    const row = data.quizzes?.[fingerprint(question)]
      || (!QUIZBANK_MODE && helpIdIndex.get(sourceId))
      || (!QUIZBANK_MODE && digits ? helpIdIndex.get(String(Number(digits))) : null);
    if (!Array.isArray(row)) return null;
    const [quizId, chapterId, topicId, wordIds = [], contextBn = ""] = row;
    const chapter = data.chapters?.[chapterId] || [];
    const topic = data.topics?.[topicId] || [];
    const words = visibleKeywords(wordIds.map(id => {
      const word = data.words?.[id];
      if (!Array.isArray(word)) return null;
      return {
        id,
        italian: displayForm(question.question, word[0], word[4]),
        bangla: word[1] || "",
        simpleIt: word[2] || "",
        simpleBn: word[3] || "",
        ttsBn: word[5] || ""
      };
    }).map(word => word && (window.PatenteContextResolverV3?.reviewWord?.(word, question.question) || word)));
    return {
      quizId,
      translation: usableBanglaTranslation(question.question_bd || question.questionBD),
      translationSource: question.questionTranslationSource || "catalog",
      contextBn: String(contextBn || "").trim(),
      chapter: { italian: chapter[0] || "", bangla: chapter[1] || "" },
      topic: { italian: topic[0] || "", bangla: topic[1] || "" },
      words
    };
  }

  async function loadAutomaticTranslation(question) {
    const key = `bn:${audioStatusKey(question)}`;
    const cached = ttsCache.get(key);
    if (cached?.translation && cached?.translationSource === "automatic") return cached;

    const query = new URLSearchParams(TRIAL_MODE ? {
      action: "getBengaliAudio",
      trialId: session.deviceId,
      trialToken: quizSessionToken,
      questionId: String(question.id || ""),
      text: String(question.question || "")
    } : {
      action: "getBengaliAudio",
      phone: session.phone,
      deviceId: session.deviceId,
      questionId: String(question.id || ""),
      ...(QUIZBANK_MODE ? { audioIdentityToken: question.audioIdentityToken || "" } : {}),
      text: String(question.question || "")
    });
    const data = await fetchStudyJson(`${API}?${query}`, {
      headers: authHeaders({ withQuizSession: true }),
      cache: "no-store"
    });
    const translation = usableBanglaTranslation(data?.translation);
    if (!translation) throw new Error("translation_not_available");
    const translated = { ...data, translation, translationSource: "automatic" };
    if (translated.audio) ttsCache.set(key, translated);
    return translated;
  }

  async function getQuestionHelp(question) {
    const key = audioStatusKey(question);
    const cached = helpCache.get(key);
    if (cached) return cached;
    let data = null;
    try { data = await loadHelpLibrary(); } catch (_) {}
    if (QUIZBANK_MODE && !questions.includes(question)) throw new DOMException("Study changed", "AbortError");
    const help = (data && decodeHelp(question, data)) || {
      translation: usableBanglaTranslation(question.question_bd || question.questionBD),
      translationSource: question.questionTranslationSource || "catalog",
      words: []
    };
    if (!usableBanglaTranslation(help.translation) && allStudy) help.translation = question.question_bd;
    if (!usableBanglaTranslation(help.translation)) {
      try {
        const automatic = await loadAutomaticTranslation(question);
        help.translation = automatic.translation;
        help.translationSource = "automatic";
      } catch (_) {}
    }
    helpCache.set(key, help);
    return help;
  }

  function helpSkeleton() {
    const section = document.createElement("section");
    section.className = "study-help";
    section.setAttribute("aria-busy", "true");
    section.innerHTML = `
      <div class="magic-loading-indicator magic-loading-indicator--panel" role="status">
        <span class="magic-loading-indicator__media" aria-hidden="true"><img class="magic-loading-indicator__image" src="icons/compact-v1/loading_headlight.webp" alt=""></span>
        <span class="magic-loading-indicator__label">Caricamento traduzione…</span>
      </div>`;
    return section;
  }

  function renderHelp(question, help) {
    const container = document.createElement("section");
    container.className = "study-help";
    const translation = document.createElement("p");
    translation.className = "study-translation";
    translation.lang = "bn";
    const verifiedTranslation = String(help?.translation || "").trim();
    translation.classList.toggle("is-missing", !verifiedTranslation);
    translation.dataset.translationState = verifiedTranslation ? "ready" : "missing";
    translation.textContent = verifiedTranslation || (question.question_en
      ? "Traduzione in bangla non disponibile al momento." : "Traduzione non disponibile al momento.");
    container.appendChild(translation);
    if (question.question_en) window.MagicQuizEnglish?.original(container,question);
    if (verifiedTranslation && help?.translationSource === "automatic") {
      const note = document.createElement("small");
      note.className = "study-translation-source";
      note.textContent = "Traduzione automatica";
      container.appendChild(note);
    }

    const footer = document.createElement("footer");
    footer.className = "study-help-footer";
    const context = document.createElement("dl");
    context.className = "study-help-location";
    const chapter = allStudy && question.chapterTitleBn
      ? {italian: question.chapterTitle, bangla: question.chapterTitleBn} : help?.chapter;
    const topic = allStudy && question.topicTitleBn
      ? {italian: question.topicTitle, bangla: question.topicTitleBn} : help?.topic;
    for (const [label, entry] of [["Capitolo", chapter], ["Argomento", topic]]) {
      if (!entry?.italian && !entry?.bangla) continue;
      const group = document.createElement("div");
      const term = document.createElement("dt");
      term.textContent = label;
      group.append(term);
      for (const [lang, text] of [["it", entry.italian], ["bn", entry.bangla]]) {
        if (!text) continue;
        const value = document.createElement("dd");
        value.lang = lang;
        value.textContent = lang === "it" ? window.MagicItalianDisplay.initialUppercase(text) : text;
        group.append(value);
      }
      context.append(group);
    }
    if (context.childElementCount) footer.append(context);

    const wordsSection = document.createElement("div");
    wordsSection.className = "study-help-words";
    const words = document.createElement("div");
    words.className = "study-words";
    words.setAttribute("role", "group");
    words.setAttribute("aria-label", "Parole chiave");
    const detail = document.createElement("div");
    detail.className = "study-word-detail hidden";
    detail.id = "study-word-" + crypto.randomUUID();
    if (!help?.words?.length) {
      const empty = document.createElement("p");
      empty.className = "study-help-empty";
      empty.textContent = "Parole chiave non disponibili per questa domanda.";
      words.appendChild(empty);
    } else {
      help.words.forEach(word => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "study-word";
        const italian = document.createElement("strong");
        italian.textContent = window.MagicItalianDisplay.initialUppercase(word.italian);
        const bangla = document.createElement("span");
        bangla.lang = "bn";
        bangla.textContent = word.bangla;
        button.append(italian, bangla);
        button.setAttribute("aria-controls", detail.id);
        button.setAttribute("aria-expanded", "false");
        button.addEventListener("click", () => {
          const previous = words.querySelector('[aria-expanded="true"]');
          if (previous) {
            previous.setAttribute("aria-expanded", "false");
            if (activeTtsPlayback?.button && detail.contains(activeTtsPlayback.button)) stopStudyTts();
          }
          if (previous === button) {
            detail.classList.add("hidden");
            detail.replaceChildren();
            return;
          }
          button.setAttribute("aria-expanded", "true");
          renderWordDetail(word, detail);
        });
        words.appendChild(button);
      });
    }
    wordsSection.appendChild(words);
    wordsSection.appendChild(detail);
    container.appendChild(wordsSection);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "study-help-close";
    close.setAttribute("aria-label", "Chiudi traduzione");
    close.addEventListener("click", () => {
      const trigger = container.closest(".study-question-card").querySelector(".study-action-help");
      trigger.click();
      trigger.focus();
    });
    footer.append(close);
    container.append(footer);
    return container;
  }

  function renderWordDetail(word, detail) {
    detail.replaceChildren();
    const heading = document.createElement("strong");
    heading.textContent = `${window.MagicItalianDisplay.initialUppercase(word.italian)} · ${word.bangla}`;
    const italian = document.createElement("p");
    italian.textContent = window.MagicItalianDisplay.initialUppercase(word.simpleIt);
    const bangla = document.createElement("p");
    bangla.lang = "bn";
    bangla.textContent = word.simpleBn;
    const listen = document.createElement("button");
    listen.type = "button";
    listen.className = "study-word-listen";
    const icon = document.createElement("span");
    icon.className = "study-action-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = AUDIO_ACTION_ICON;
    listen.append(icon, "Ascolta");
    listen.addEventListener("click", () => playBanglaWord(word, listen));
    const header = document.createElement("div");
    header.className = "study-word-heading";
    header.append(heading, listen);
    detail.append(header, italian, bangla);
    detail.classList.remove("hidden");
  }

  async function toggleHelp(question, card, button) {
    const existing = card.querySelector(":scope > .study-help");
    const willShow = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded", String(willShow));
    if (card.setTopicOpen) button.closest(".study-actions").classList.toggle("topic-with-details", willShow);
    if (existing) {
      if (!willShow) existing.querySelector('.study-word[aria-expanded="true"]')?.click();
      existing.classList.toggle("hidden", !willShow);
      return;
    }
    const skeleton = helpSkeleton();
    card.appendChild(skeleton);
    let help;
    try {
      const key = audioStatusKey(question);
      help = helpCache.get(key);
      if (!help) help = await getQuestionHelp(question);
      helpCache.set(key, help);
    } catch (_) {
      help = {
        translation: usableBanglaTranslation(question.question_bd || question.questionBD),
        translationSource: question.questionTranslationSource || "catalog",
        words: []
      };
    }
    const panel = renderHelp(question, help);
    panel.classList.toggle("hidden", skeleton.classList.contains("hidden"));
    skeleton.replaceWith(panel);
  }

  function explanationDuration(playback) {
    const nativeDuration = Number(playback?.audio?.duration);
    if (Number.isFinite(nativeDuration) && nativeDuration > 0) return nativeDuration;
    return Math.max(0, Number(playback?.durationHint) || 0);
  }

  function paintExplanationProgress(playback = activePlayback) {
    const controls = playback?.controls;
    if (!controls) return;
    const duration = explanationDuration(playback);
    const currentTime = Math.max(0, Number(playback.audio.currentTime) || 0);
    const percent = duration > 0 ? Math.min(100, currentTime / duration * 100) : 0;
    controls.progress.value = String(percent);
    controls.progress.style.setProperty("--progress", `${percent}%`);
    controls.progress.setAttribute("aria-valuenow", percent.toFixed(1));
  }

  function animateExplanationProgress() {
    if (!activePlayback?.controls || activePlayback.audio.paused || activePlayback.audio.ended) return;
    paintExplanationProgress(activePlayback);
    activePlayback.frame = requestAnimationFrame(animateExplanationProgress);
  }

  function seekExplanation(controls) {
    if (activePlayback?.key !== controls.key) return;
    const duration = explanationDuration(activePlayback);
    if (!duration) return;
    const percent = Math.max(0, Math.min(100, Number(controls.progress.value) || 0));
    try { activePlayback.audio.currentTime = duration * percent / 100; } catch (_) { return; }
    paintExplanationProgress(activePlayback);
  }

  function changeExplanationSpeed(controls) {
    controls.speedStep = (controls.speedStep + 1) % EXPLANATION_AUDIO_SPEED_STEPS.length;
    controls.speedValue = EXPLANATION_AUDIO_SPEED_STEPS[controls.speedStep];
    controls.speed.textContent = `${String(controls.speedValue).replace(".", ",")}\u00d7`;
    controls.speed.setAttribute("aria-label", `Velocit\u00e0 ${controls.speedValue}x`);
    if (activePlayback?.key === controls.key) activePlayback.audio.playbackRate = controls.speedValue;
  }

  function setExplanationPlaying(controls, isPlaying) {
    controls?.root.classList.toggle("is-playing", isPlaying);
    controls?.play.classList.toggle("is-playing", isPlaying);
    controls?.play.setAttribute("aria-label", isPlaying ? "Metti in pausa la spiegazione" : "Riproduci spiegazione");
    controls?.artwork.classList.toggle("is-spinning", isPlaying);
  }

  function setExplanationSuspended(playback, isSuspended) {
    if (!playback?.controls) return;
    const { controls } = playback;
    controls.root.classList.toggle("is-interrupted", isSuspended);
    controls.surface.classList.toggle("is-interrupted", isSuspended);
    controls.root.setAttribute(
      "aria-label",
      isSuspended ? "Spiegazione in pausa durante l'altro audio" : controls.audioLabel
    );
    if (isSuspended) {
      controls.play.setAttribute("aria-label", "Riprendi ora la spiegazione");
    } else {
      setExplanationPlaying(controls, !playback.audio.paused && !playback.audio.ended);
    }
  }

  function createExplanationFocusAdapter(playback) {
    return Object.freeze({
      isPlaying: () => activePlayback === playback && !playback.audio.paused && !playback.audio.ended,
      canResume: () => activePlayback === playback && playback.audio.hasAttribute("src") && !playback.audio.ended,
      pause: () => {
        if (activePlayback === playback) playback.audio.pause();
      },
      resume: async (_reason, isCurrent = () => true) => {
        if (activePlayback !== playback || playback.audio.ended || !isCurrent()) return;
        playback.audio.playbackRate = playback.controls.speedValue;
        await playback.audio.play();
      },
      setSuspended: value => setExplanationSuspended(playback, value)
    });
  }

  function disposeExplanationPlayback(playback = activePlayback) {
    if (!playback) return;
    if (activePlayback === playback) activePlayback = null;
    playback.cancelStart?.();
    audioFocus?.clearResumable(playback.focusAdapter);
    if (playback.frame) cancelAnimationFrame(playback.frame);
    playback.audio.pause();
    playback.audio.removeAttribute("src");
    playback.audio.load();
    playback.button?.classList.remove("is-playing");
    setExplanationPlaying(playback.controls, false);
    setExplanationSuspended(playback, false);
    if (pendingExplanation?.controls !== playback.controls) playback.controls?.root.classList.remove("is-loading");
    if (playback.controls) {
      playback.controls.progress.value = "0";
      playback.controls.progress.style.setProperty("--progress", "0%");
    }
    if (playback.url) URL.revokeObjectURL(playback.url);
  }

  function cancelPendingExplanation() {
    explanationRequestId += 1;
    const pending = pendingExplanation;
    pendingExplanation = null;
    if (!pending) return;
    pending.controller?.abort();
    if (activePlayback?.controls === pending.controls && activePlayback.cancelStart) {
      disposeExplanationPlayback(activePlayback);
    }
    pending.button.disabled = false;
    pending.button.removeAttribute("aria-busy");
    pending.root.classList.remove("is-loading");
  }

  window.cancelPendingStudyExplanationAudio = cancelPendingExplanation;

  function disposeStudyTts(playback) {
    if (!playback) return;
    window.MagicQuizEnglish?.stop(playback.button);
    if (activeTtsPlayback === playback) activeTtsPlayback = null;
    wordTtsRequestId += 1;
    cancelTtsRequest();
    playback.controller?.abort();
    playback.audio?.pause();
    playback.audio?.removeAttribute("src");
    playback.audio?.load();
    playback.button?.classList.remove("is-playing", "is-loading");
    playback.button?.removeAttribute("aria-busy");
    if (playback.button) playback.button.disabled = false;
    if (playback.url) URL.revokeObjectURL(playback.url);
  }

  function stopStudyTts({ resume = false, reason = "manual" } = {}) {
    const playback = activeTtsPlayback;
    if (!playback) return;
    if (playback.focusToken && audioFocus?.isCurrent(playback.focusToken)) {
      void audioFocus.cancelTransient(playback.focusToken, { resume, reason });
      return;
    }
    disposeStudyTts(playback);
  }

  function completeStudyTts(playback, { resume = true } = {}) {
    if (!playback || activeTtsPlayback !== playback) return false;
    disposeStudyTts(playback);
    if (playback.focusToken && audioFocus) {
      void audioFocus.completeTransient(playback.focusToken, { resume });
    }
    return true;
  }

  function stopPlayback() {
    audioFocus?.cancelAll();
    cancelPendingExplanation();
    cancelTtsRequest();
    disposeStudyTts(activeTtsPlayback);
    disposeExplanationPlayback(activePlayback);
  }

  const MAX_INLINE_TTS_BYTES = 3 * 1024 * 1024;

  function base64AudioUrl(base64, mimeType = "audio/mpeg") {
    const encoded = String(base64 || "").replace(/^data:[^,]+,/, "");
    if (!encoded || encoded.length > Math.ceil(MAX_INLINE_TTS_BYTES * 4 / 3) + 16) {
      throw new Error("audio_payload_too_large");
    }
    const binary = atob(encoded);
    if (binary.length > MAX_INLINE_TTS_BYTES) throw new Error("audio_payload_too_large");
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  }

  function cancelTtsRequest() {
    ttsRequest?.controller.abort();
    ttsRequest = null;
  }

  function requestTtsData(key, work) {
    if (ttsRequest?.key === key) return ttsRequest.promise;
    cancelTtsRequest();
    const controller = new AbortController();
    const request = { key, controller, promise: null };
    request.promise = Promise.resolve()
      .then(() => work(controller.signal))
      .finally(() => {
        if (ttsRequest === request) ttsRequest = null;
      });
    ttsRequest = request;
    return request.promise;
  }

  async function startExplanationAudio(url, button, key, controls, durationHint = 0) {
    if (activePlayback?.key === key) {
      audioFocus?.claimResumable(activePlayback.focusAdapter);
      if (activePlayback.audio.paused) {
        await activePlayback.audio.play();
      } else {
        audioFocus?.markManualPause(activePlayback.focusAdapter);
        activePlayback.audio.pause();
      }
      return;
    }
    audioFocus?.claimResumable(activePlayback?.focusAdapter);
    disposeExplanationPlayback(activePlayback);
    const audio = new Audio(url);
    audio.preload = "metadata";
    audio.playbackRate = controls.speedValue;
    const playback = { audio, button, url, key, controls, durationHint, frame: 0, focusAdapter: null };
    playback.focusAdapter = createExplanationFocusAdapter(playback);
    activePlayback = playback;
    audioFocus?.setResumable(playback.focusAdapter);
    audio.addEventListener("play", () => {
      if (activePlayback?.audio !== audio) return;
      audioFocus?.setResumable(playback.focusAdapter);
      button.classList.add("is-playing");
      setExplanationPlaying(controls, true);
      if (activePlayback.frame) cancelAnimationFrame(activePlayback.frame);
      activePlayback.frame = requestAnimationFrame(animateExplanationProgress);
    });
    audio.addEventListener("pause", () => {
      if (activePlayback?.audio !== audio) return;
      button.classList.remove("is-playing");
      setExplanationPlaying(controls, false);
      if (activePlayback.frame) cancelAnimationFrame(activePlayback.frame);
      activePlayback.frame = 0;
      paintExplanationProgress(activePlayback);
    });
    ["loadedmetadata", "durationchange", "timeupdate", "seeking", "seeked"]
      .forEach(eventName => audio.addEventListener(eventName, () => {
        if (activePlayback?.audio === audio) paintExplanationProgress(activePlayback);
      }));
    audio.addEventListener("ended", () => {
      if (activePlayback?.audio !== audio) return;
      disposeExplanationPlayback(playback);
    }, { once: true });
    // Some mobile players dispatch "error" before rejecting play(), others
    // never settle play(). Give the caller one startup outcome in either case.
    let deadline;
    const startupFailure = new Promise((_, reject) => {
      playback.cancelStart = () => reject(new DOMException("Cancelled", "AbortError"));
      deadline = window.setTimeout(() => reject(new Error("audio_start_timeout")), STUDY_AUDIO_REQUEST_TIMEOUT_MS);
      audio.addEventListener("error", () => {
        if (activePlayback !== playback) return;
        if (playback.cancelStart) {
          reject(new Error("audio_decode_failed"));
          return;
        }
        disposeExplanationPlayback(playback);
        controls.dismissNotice = showToast("Riproduzione interrotta. Tocca Play per riprovare.");
      }, { once: true });
    });
    try {
      const playing = audio.play();
      await Promise.race([playing, startupFailure]);
    } catch (error) {
      if (activePlayback !== playback) throw new DOMException("Cancelled", "AbortError");
      if (error?.name === "NotAllowedError") {
        controls.dismissNotice = showToast("Audio pronto. Tocca di nuovo Play per ascoltare.");
        return;
      }
      playback.cancelStart = null;
      disposeExplanationPlayback(playback);
      throw error;
    } finally {
      playback.cancelStart = null;
      window.clearTimeout(deadline);
    }
  }

  function beginStudyTts(key, button) {
    cancelPendingExplanation();
    const controller = new AbortController();
    const playback = { audio: null, url: "", button, key, controller, focusToken: null };
    if (audioFocus) {
      playback.focusToken = audioFocus.beginTransient({
        key: `study:${key}`,
        stop: () => disposeStudyTts(playback)
      });
    } else {
      stopStudyTts({ resume: false, reason: "superseded" });
      activePlayback?.audio.pause();
    }
    activeTtsPlayback = playback;
    const requestId = ++wordTtsRequestId;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    return { playback, requestId };
  }

  async function startTtsAudio(playback, url) {
    if (!playback || activeTtsPlayback !== playback) {
      URL.revokeObjectURL(url);
      return;
    }
    const audio = new Audio(url);
    playback.audio = audio;
    playback.url = url;
    audio.addEventListener("play", () => {
      if (activeTtsPlayback === playback) playback.button.classList.add("is-playing");
    });
    audio.addEventListener("ended", () => completeStudyTts(playback, { resume: true }), { once: true });
    audio.addEventListener("error", () => {
      if (completeStudyTts(playback, { resume: true })) showToast("Audio non disponibile al momento.");
    }, { once: true });
    playback.button.classList.remove("is-loading");
    playback.button.removeAttribute("aria-busy");
    playback.button.disabled = false;
    await audio.play();
  }

  async function playTts(question, language, button, card) {
    if (TRIAL_MODE && question.trialAudioPreview !== true) {
      window.location.href = trialOfferUrl(language === "bn" ? "Audio Bengali completo" : "Audio italiano completo");
      return;
    }
    const english = language === "it" && question.question_en && window.MagicQuizEnglish;
    const key = (english ? "en" : language) + ":" + audioStatusKey(question);
    if (activeTtsPlayback?.key === key) {
      stopStudyTts({ resume: false, reason: "manual" });
      return;
    }
    const { playback, requestId: ownRequest } = beginStudyTts(key, button);
    if (english) return english.speak(question,button,resume=>completeStudyTts(playback,{resume}));
    try {
      let data = ttsCache.get(key);
      if (!data) {
        data = await requestTtsData(key, async signal => {
          let preferredTranslation = "";
          let preferredTranslationSource = "";
          let automaticBackup = false;
          if (language === "bn") {
            const help = await getQuestionHelp(question);
            preferredTranslation = usableBanglaTranslation(help?.translation);
            preferredTranslationSource = String(help?.translationSource || "runtime_v3");
            const trialCatalogTranslation = TRIAL_MODE
              ? usableBanglaTranslation(question.question_bd || question.questionBD)
              : "";
            if (trialCatalogTranslation) {
              preferredTranslation = trialCatalogTranslation;
              preferredTranslationSource = String(question.questionTranslationSource || "catalog");
            }
            automaticBackup = preferredTranslationSource === "automatic";
            if (!preferredTranslation) throw new Error("translation_not_available");
          }
          if (signal.aborted) throw new DOMException("The TTS request was aborted", "AbortError");
          const action = language === "bn"
            ? (automaticBackup ? "getBengaliAudio" : "getTTS")
            : "getItalianAudio";
          const requestText = automaticBackup
            ? String(question.question || "")
            : (preferredTranslation || String(question.question || ""));
          const query = new URLSearchParams(TRIAL_MODE ? {
            action,
            trialId: session.deviceId,
            trialToken: quizSessionToken,
            questionId: String(question.id || ""),
            text: requestText
          } : {
            action,
            phone: session.phone,
            deviceId: session.deviceId,
            questionId: String(question.id || ""),
            ...(QUIZBANK_MODE ? { audioIdentityToken: question.audioIdentityToken || "" } : {}),
            text: requestText
          });
          const data = await fetchStudyJson(`${API}?${query}`, {
            headers: authHeaders({ withQuizSession: true }),
            signal
          });
          if (!data.audio) throw new Error("audio_not_available");
          if (preferredTranslation && !automaticBackup) {
            return {
              ...data,
              translation: preferredTranslation,
              translationSource: preferredTranslationSource
            };
          }
          return data;
        });
        ttsCache.set(key, data);
      }
      if (ownRequest !== wordTtsRequestId || activeTtsPlayback !== playback) return;
      const safeTranslation = language === "bn" ? usableBanglaTranslation(data.translation) : "";
      if (safeTranslation) {
        const translation = card.querySelector(".study-translation");
        if (translation && (translation.dataset.translationState === "missing" || !translation.textContent.trim())) {
          translation.textContent = safeTranslation;
          translation.dataset.translationState = "ready";
          translation.classList.remove("is-missing");
        }
      }
      await startTtsAudio(playback, base64AudioUrl(data.audio));
    } catch (error) {
      if (ownRequest !== wordTtsRequestId || activeTtsPlayback !== playback) return;
      if (error?.message === "quizbank_content_changed_refresh_required") {
        completeStudyTts(playback, { resume: true }); return;
      }
      if (error?.speechUnavailable && window.MagicQuizEnglish?.speakOffline?.(error,language,error.spokenText,button,ok => {
        if (completeStudyTts(playback,{resume:true}) && !ok) showToast("Audio non disponibile al momento.");
      })) return;
      const missingTranslation = error?.message === "translation_not_available";
      if (completeStudyTts(playback, { resume: true })) {
        if (error?.name === "NotAllowedError") {
          showToast("Audio pronto. Tocca di nuovo per ascoltare.");
          return;
        }
        showToast(language === "bn"
          ? (missingTranslation ? "Traduzione non disponibile al momento." : "Audio bangla non disponibile.")
          : "Audio italiano non disponibile.");
      }
    }
  }

  async function playBanglaWord(word, button) {
    if (TRIAL_MODE) {
      window.location.href = trialOfferUrl("Audio parole e ripasso completo");
      return;
    }
    const value = usableBanglaTranslation(word.ttsBn || `${word.bangla}। ${word.simpleBn}`);
    if (!value) {
      showToast("Audio parola non disponibile.");
      return;
    }

    const key = `bn-word:${hash(value)}`;
    if (activeTtsPlayback?.key === key) {
      stopStudyTts({ resume: false, reason: "manual" });
      return;
    }

    const { playback, requestId: ownRequest } = beginStudyTts(key, button);
    try {
      let data = ttsCache.get(key);
      if (!data) {
        data = await requestTtsData(key, async signal => {
          const query = new URLSearchParams({
            action: "getTTS",
            phone: session.phone,
            deviceId: session.deviceId,
            text: value
          });
          const result = await fetchStudyJson(`${API}?${query}`, {
            headers: authHeaders({ withQuizSession: true }),
            signal
          });
          if (!result.audio) throw new Error("audio_not_available");
          return result;
        });
        ttsCache.set(key, data);
      }
      if (ownRequest !== wordTtsRequestId || activeTtsPlayback !== playback) return;
      await startTtsAudio(playback, base64AudioUrl(data.audio));
    } catch (error) {
      if (error?.name === "AbortError" || ownRequest !== wordTtsRequestId || activeTtsPlayback !== playback) return;
      if (completeStudyTts(playback, { resume: true })) showToast("Audio parola non disponibile.");
    }
  }

  function createTimedAudioRequest(parentSignal, timeoutMs = STUDY_AUDIO_REQUEST_TIMEOUT_MS) {
    const controller = new AbortController();
    const abortFromParent = () => controller.abort();
    if (parentSignal?.aborted) abortFromParent();
    else parentSignal?.addEventListener("abort", abortFromParent, { once: true });
    const timeoutId = window.setTimeout(() => controller.abort(new DOMException("Audio request timed out", "TimeoutError")), timeoutMs);
    return {
      signal: controller.signal,
      cleanup() {
        window.clearTimeout(timeoutId);
        parentSignal?.removeEventListener("abort", abortFromParent);
      }
    };
  }

  async function audioApi(action, question, { blob = false, signal, payload = {}, timeoutMs } = {}) {
    if (TRIAL_MODE) throw new Error("trial_premium_audio");
    if (QUIZBANK_MODE && !studyVideoIdentity()) { showQuizBankError(new Error("unauthorized")); throw new Error("unauthorized"); }
    const request = createTimedAudioRequest(signal, timeoutMs);
    try {
      const sentHeaders = authHeaders({ json: true });
      const response = await fetch(API, {
        method: "POST",
        signal: request.signal,
        headers: sentHeaders,
        body: JSON.stringify({
          ...payload,
          ...(allStudy ? {mode: "allstudy"} : {}),
          action,
          phone: session.phone,
          deviceId: session.deviceId,
          questionId: question.id ?? "",
          question: String(question.audioQuestion || question.question || ""),
          figure: question.audioFigure ?? question.figure ?? "",
          quizAudioIdentityVersion: window.QuizAudioIdentity?.VERSION || 2,
          audioIdentityToken: question.audioIdentityToken || ""
        })
      });
      const renewed = response.headers.get("X-Access-Token");
      if (renewed && !request.signal?.aborted && studyVideoIdentity()
          && sentHeaders.get("Authorization") === `Bearer ${accessToken()}`) {
        saveAccessToken(renewed, Number(response.headers.get("X-Access-Token-Expires")));
      }
      if (QUIZBANK_MODE && (response.status === 401 || response.status === 403)) {
        const data = await response.json().catch(() => ({}));
        showQuizBankError(new Error(data.error || "unauthorized"));
        throw new Error(data.error || "unauthorized");
      }
      if (QUIZBANK_MODE && response.status === 409) {
        const data = await response.clone().json().catch(() => ({}));
        reportQuizBankContentChanged(data.error);
        if (data.error === "quizbank_content_changed_refresh_required") {
          throw Object.assign(new Error(data.error), { retryable: false });
        }
      }
      if (blob) {
        if (response.status === 401 || response.status === 403) clearSessionAndExit();
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw Object.assign(new Error(data?.error || `audio_blob_${response.status}`), {
            retryable: ![400, 401, 403, 409, 429].includes(response.status)
          });
        }
        return {
          blob: await response.blob(),
          durationMs: Number(response.headers.get("X-Audio-Duration-Ms")) || 0
        };
      }
      return await readApiResponse(response);
    } catch (error) {
      // Body readers may throw AbortError even when the deadline fired.
      // Only a real cancellation should suppress recovery.
      throw request.signal?.reason || error;
    } finally {
      request.cleanup();
    }
  }

  function audioStatusKey(question) {
    const id = String(question?.id || fingerprint(question));
    return QUIZBANK_MODE ? `${id}:${question?.audioIdentityToken || ""}` : id;
  }

  function cacheAudioAvailability(question, available) {
    const key = audioStatusKey(question);
    audioStatusCache.delete(key);
    audioStatusCache.set(key, { available, expiresAt: Date.now() + STUDY_AUDIO_STATUS_TTL_MS });
    while (audioStatusCache.size > STUDY_AUDIO_STATUS_MAX_ENTRIES) {
      audioStatusCache.delete(audioStatusCache.keys().next().value);
    }
  }

  function cachedAudioAvailability(question) {
    const key = audioStatusKey(question);
    const cached = audioStatusCache.get(key);
    if (!cached) return undefined;
    if (cached.expiresAt <= Date.now()) {
      audioStatusCache.delete(key);
      return undefined;
    }
    return cached.available;
  }

  function paintAudioAvailability(button, available) {
    // Unknown availability is recoverable through the existing play action.
    // Only a confirmed absence/review requirement should hide the recording.
    button.classList.toggle("hidden", available === false);
    button.dataset.audioState = available === true ? "ready" : available === false ? "unavailable" : "retry";
    button.title = available == null ? "Prova a caricare la spiegazione audio" : "";
    if (available === true) button.classList.remove("is-error");
    if (button._uploadButton) button._uploadButton.hidden = available !== false;
  }

  function cancelPendingAudioStatus(card) {
    const timer = pendingAudioStatusChecks.get(card);
    if (!timer) return;
    window.clearTimeout(timer);
    pendingAudioStatusChecks.delete(card);
  }

  let disposeSheetMotion = null;
  function resetAudioObservation() {
    disposeSheetMotion?.(); disposeSheetMotion = null;
    if (QUIZBANK_MODE || allStudy) closeQuizBankAudioRecorder();
    audioObserver?.disconnect();
    pendingAudioStatusChecks.forEach(timer => window.clearTimeout(timer));
    pendingAudioStatusChecks.clear();
    audioStatusRequests.forEach(request => request.controller.abort());
    audioStatusRequests.clear();
  }

  function requestAudioAvailability(question) {
    const key = audioStatusKey(question);
    if (audioStatusRequests.has(key)) return audioStatusRequests.get(key).promise;
    const controller = new AbortController();
    const promise = audioApi("getQuizAudioStatus", question, { signal: controller.signal })
      .then(data => {
        // Do not update/cache an old chapter after cancellation, even if a response won the race.
        if (controller.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        return data;
      }).catch(error => {
        if (controller.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        throw error;
      }).finally(() => {
        if (audioStatusRequests.get(key)?.controller === controller) audioStatusRequests.delete(key);
      });
    audioStatusRequests.set(key, { controller, promise });
    return promise;
  }

  const audioObserver = "IntersectionObserver" in window
    ? new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) {
          cancelPendingAudioStatus(entry.target);
          return;
        }
        if (pendingAudioStatusChecks.has(entry.target)) return;
        const timer = window.setTimeout(() => {
          pendingAudioStatusChecks.delete(entry.target);
          audioObserver.unobserve(entry.target);
          entry.target._checkStudyAudio?.();
        }, STUDY_AUDIO_STATUS_DELAY_MS);
        pendingAudioStatusChecks.set(entry.target, timer);
      });
    }, { rootMargin: "120px" })
    : null;

  function observeAudioAvailability(card, question, button) {
    const check = async () => {
      const cached = cachedAudioAvailability(question);
      if (cached !== undefined) {
        paintAudioAvailability(button, cached);
        return;
      }
      try {
        const data = await requestAudioAvailability(question);
        // A confirmed upload may win after this request's finally removed its
        // abort handle. Never let that pre-upload response overwrite the save.
        if (cachedAudioAvailability(question) === true) {
          paintAudioAvailability(button, true);
          return;
        }
        if (data.temporaryUnavailable === true || typeof data.available !== "boolean") {
          paintAudioAvailability(button, null);
          return;
        }
        const available = data.available === true;
        cacheAudioAvailability(question, available);
        paintAudioAvailability(button, available);
      } catch (error) {
        if (error?.name === "AbortError") return;
        paintAudioAvailability(button, cachedAudioAvailability(question) === true ? true : null);
      }
    };
    card._checkStudyAudio = check;
    if (audioObserver) {
      audioObserver.observe(card);
    } else {
      const timer = window.setTimeout(() => {
        pendingAudioStatusChecks.delete(card);
        void check();
      }, STUDY_AUDIO_STATUS_DELAY_MS);
      pendingAudioStatusChecks.set(card, timer);
    }
  }

  async function playExplanation(question, controls) {
    const { root, play: button, key } = controls;
    controls.dismissNotice?.();
    controls.dismissNotice = null;
    if (pendingExplanation?.controls === controls) {
      cancelPendingExplanation();
      return;
    }
    cancelPendingExplanation();
    if (audioFocus) audioFocus.claimResumable(activePlayback?.focusAdapter);
    else stopStudyTts({ resume: false, reason: "resumable-request" });
    if (activePlayback?.key === key) {
      await startExplanationAudio(activePlayback.url, button, key, controls, activePlayback.durationHint)
        .catch(error => {
          if (activePlayback?.key !== key) return;
          if (error?.name === "NotAllowedError") controls.dismissNotice = showToast("Audio pronto. Tocca di nuovo Play per ascoltare.");
          else {
            disposeExplanationPlayback(activePlayback);
            controls.dismissNotice = showToast("La spiegazione audio non si è avviata. Riprova.");
          }
        });
      return;
    }
    if (activePlayback) disposeExplanationPlayback(activePlayback);
    const request = {
      id: ++explanationRequestId,
      root,
      button,
      controls,
      controller: new AbortController()
    };
    pendingExplanation = request;
    button.disabled = true;
    root.classList.remove("is-error");
    if (root.dataset) delete root.dataset.audioState;
    root.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    try {
      const start = async source => {
        if (request.controller.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        if (!source.blob.size) throw new Error("empty_audio_blob");
        await startExplanationAudio(URL.createObjectURL(source.blob), button, key, controls, source.durationMs / 1000);
      };
      const source = await fetchExplanationBlob(question, { signal: request.controller.signal });
      try {
        await start(source);
      } catch (error) {
        if (source.recovered || error?.name === "AbortError" || request.controller.signal.aborted) throw error;
        // A successful HTTP transfer can still be truncated or undecodable.
        // Use the same signed fallback as a network error, once per tap.
        await start(await fetchExplanationBlob(question, { signal: request.controller.signal, firstError: error }));
      }
      if (pendingExplanation !== request || request.id !== explanationRequestId) return;
      cacheAudioAvailability(question, true);
      paintAudioAvailability(controls.surface, true);
    } catch (error) {
      if (pendingExplanation !== request || request.id !== explanationRequestId) return;
      if (error?.name === "AbortError") return;
      const code = String(error?.message || "");
      if (code === "quizbank_content_changed_refresh_required") return;
      const definitelyMissing = code === "quiz_audio_not_found" || code === "audio_blob_404" || code === "quiz_audio_requires_review";
      if (definitelyMissing) {
        cacheAudioAvailability(question, false);
        paintAudioAvailability(controls.surface, false);
        showToast("Questa spiegazione audio non è disponibile.");
      } else {
        root.classList.add("is-error");
        root.dataset.audioState = "retry";
        controls.dismissNotice = showToast("L'audio non si è caricato. Tocca di nuovo per riprovare.");
      }
    } finally {
      if (pendingExplanation === request) {
        pendingExplanation = null;
        button.disabled = false;
        root.classList.remove("is-loading");
        button.removeAttribute("aria-busy");
      }
    }
  }

  async function fetchExplanationBlob(question, { signal, firstError = null } = {}) {
    function validate(blob) {
      if (!blob?.size) throw new Error("empty_audio_blob");
      if (/^(text\/|application\/(?:json|xml))/i.test(blob.type)) throw new Error("invalid_audio_response");
    }
    if (!firstError) {
      try {
        const source = await audioApi("getQuizAudioBlob", question, { blob: true, signal });
        validate(source?.blob);
        return source;
      } catch (error) {
        if (error?.name === "AbortError" || error?.retryable === false || error?.message === "quizbank_content_changed_refresh_required") throw error;
        firstError = error;
      }
    }

    // Use the signed object only after an explicit click, so scrolling never
    // creates a second audio request for every visible question.
    try {
      signal?.throwIfAborted?.();
      let playback;
      try {
        playback = await audioApi("getQuizAudioPlayback", question, { signal });
      } catch (error) {
        // No object was requested. Spend that last read on the protected
        // endpoint only if the signing service was temporarily unavailable.
        if (![502, 503, 504].includes(error.status) || signal?.aborted || document.hidden || navigator.onLine === false) throw error;
        await new Promise((resolve, reject) => {
          const cancel = () => {
            window.clearTimeout(timer);
            reject(new DOMException("Cancelled", "AbortError"));
          };
          const timer = window.setTimeout(() => {
            signal?.removeEventListener("abort", cancel);
            resolve();
          }, 600);
          signal?.addEventListener("abort", cancel, {once: true});
        });
        if (document.hidden || navigator.onLine === false) throw error;
        const source = await audioApi("getQuizAudioBlob", question, { blob: true, signal });
        validate(source?.blob);
        return { ...source, recovered: true };
      }
      if (!playback?.audioUrl) throw new Error("audio_url_missing");
      const request = createTimedAudioRequest(signal);
      try {
        const response = await fetch(playback.audioUrl, { cache: "no-store", signal: request.signal });
        if (!response.ok) throw new Error(`audio_url_${response.status}`);
        const blob = await response.blob();
        validate(blob);
        return { blob, durationMs: Number(playback.durationMs) || 0, recovered: true };
      } catch (error) {
        throw request.signal.reason || error;
      } finally {
        request.cleanup();
      }
    } catch (error) {
      const missing = code => ["quiz_audio_not_found", "audio_blob_404", "audio_url_404"].includes(code);
      if (missing(error?.message)) {
        if (missing(firstError?.message)) throw new Error("quiz_audio_not_found");
        throw firstError;
      }
      throw error;
    }
  }

  function filterQuestions() {
    const query = normalize(elements.search.value);
    let visible = 0;
    elements.list.querySelectorAll(".study-question-card").forEach(card => {
      const text = normalize(card.dataset.search);
      const matches = !query || (QUIZBANK_MODE
        ? query.split(/\s+/u).every(word => text.includes(word))
        : text.includes(query));
      card.classList.toggle("hidden", !matches);
      if (matches) visible += 1;
    });
    elements.count.textContent = query
      ? `${visible} di ${questions.length} domande`
      : studyPageSummary || `${questions.length} domande da studiare`;
    topicReader?.filter(Boolean(query));
    elements.emptySearch.classList.toggle("hidden", visible !== 0);
    if (QUIZBANK_MODE) {
      const clear = document.getElementById("quizbank-clear-search");
      clear.hidden = !elements.search.value;
      const url = (globalThis.MagicRoutes?.current() || new URL(location.href));
      if (elements.search.value) url.searchParams.set("q", elements.search.value);
      else url.searchParams.delete("q");
      (globalThis.MagicRoutes?.replace || history.replaceState.bind(history))(history.state, "", url.pathname + url.search);
    }
  }

  function hideVideoSurfaces() {
    videoClass?.suspend();
    videoView = false; hubView = false;
    document.getElementById('study-hub').classList.add('hidden');
    document.getElementById('study-videos').classList.add('hidden');
    document.body.classList.remove('study-video-active', 'study-hub-active');
  }

  function showStudyHub() {
    if (TRIAL_MODE) { showPicker(); return; }
    showPicker({ scroll: false });
    window.MagicPaint?.show("hub");
    hubView = true;
    elements.chapters.classList.add('hidden');
    document.getElementById('study-paths').classList.add('hidden');
    document.getElementById('study-hub').classList.remove('hidden');
    const hub = document.getElementById('study-hub');
    if (!hub.querySelector("[data-study-word-entry]")) {
      hub.querySelector(".vc-section-heading").after(wordSlot("capitoli"));
    }
    syncWordEntries();
    document.getElementById('study-hub-figures').classList.toggle('hidden', !FIGURE_STUDY_ENABLED);
    document.body.classList.add('study-hub-active');
    elements.title.textContent = 'Studia';
    elements.subtitle.textContent = 'Video Class e quiz per capitolo';
    document.title = 'MagicBook | Studia';
    document.getElementById('study-hub-title').focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function studyVideoIdentity() {
    const current = getSession();
    return current?.phone === session.phone && current?.deviceId === session.deviceId
      ? `${current.phone}:${current.deviceId}` : '';
  }

  function showPendingCards(root, label) {
    const panel = document.createElement('div');
    panel.className = 'mb-pending-cards';
    panel.setAttribute('role', 'status');
    const message = document.createElement('span');
    message.textContent = label;
    panel.append(message);
    root.replaceChildren(panel);
  }

  async function showVideoClass({ restore = false } = {}) {
    if (TRIAL_MODE) { showPicker(); return; }
    showPicker({ scroll: false });
    const ownRequest = loadRequestId;
    window.MagicPaint?.show('videos');
    videoView = true;
    elements.chapters.classList.add('hidden');
    document.getElementById('study-paths').classList.add('hidden');
    const root = document.getElementById('study-videos');
    root.classList.remove('hidden');
    document.body.classList.add('study-video-active');
    elements.title.textContent = 'Video Class';
    elements.subtitle.textContent = 'Lezioni, quiz spiegati e parole';
    document.title = 'MagicBook | Video Class';
    try {
      if (!videoClass) {
        showPendingCards(root, 'Apro Video Class…');
        videoClassModule ||= import('./video-class.js?v=11-trucchi-paths1&art=2e0d6787e201&lite=1').catch(error => { videoClassModule = null; throw error; });
        const module = await videoClassModule;
        if (ownRequest !== loadRequestId || !videoView) return;
        videoClass = module.createVideoClass({ root, identity: studyVideoIdentity, toast: showToast,
          request: async options => {
            if (!studyVideoIdentity()) throw new Error('unauthorized');
            const query = new URLSearchParams({ action: 'getVideoClasses', phone: session.phone, deviceId: session.deviceId });
            const data = await fetchStudyJson(`${API}?${query}`, { ...options, headers: authHeaders(), cache: 'no-store' });
            saveAccessToken(data.accessToken, data.accessTokenExpiresAt);
            return data;
          },
          navigate: navigateStudy,
          header: (title, subtitle) => { elements.title.textContent = title; elements.subtitle.textContent = subtitle; }
        });
      }
      await videoClass.render((globalThis.MagicRoutes?.current() || new URL(location.href)), { restore });
    } catch (_) {
      if (ownRequest !== loadRequestId || !videoView) return;
      root.textContent = 'Non è stato possibile aprire Video Class. ';
      const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'vc-button'; retry.textContent = 'Riprova';
      retry.addEventListener('click', () => void showVideoClass(), { once: true }); root.append(retry);
    }
  }

  function navigateStudy(path, options = {}) {
    routePush({ screen: 'study' }, '', path);
    renderStudyRoute(options);
  }

  function studyUrl(params) {
    return "/studia-quiz?" + new URLSearchParams({bank: "all", ...(fromLibrary ? {from: "libreria"} : {}), ...params});
  }

  // Chapter IDs are shared with the All Quiz catalog and its reader.
  function chapterAccent(id) {
    const groups = {
      blue: [4, 8, 20],
      red: [2, 3, 5, 11, 14, 21, 22],
      amber: [7, 9, 18],
      slate: [1, 6, 10, 13, 16, 25],
      teal: [12, 15, 17, 19, 24],
      violet: [23]
    };
    return Object.keys(groups).find(color => groups[color].includes(Number(id))) || "slate";
  }

  if (allStudy && studyParams.has("chapter")) {
    document.body.dataset.studyAccent = chapterAccent(studyParams.get("chapter"));
  }

  function studyLink(title, detail, href, bn = false, total = null, chapterId = "") {
    const link = document.createElement("a");
    link.className = "study-chapter";
    publicLink(link,href);
    appendStudyCopy(link, title, detail, bn, total, chapterId);
    return link;
  }

  function illustrateChapter(link, chapter) {
    link.dataset.studyAccent = chapterAccent(String(chapter));
    link.append(catalogArt(chapter, "", true));
  }

  function appendStudyCopy(link, title, detail, bn, total, chapterId) {
    const copy = document.createElement("span");
    copy.className = "study-chapter-copy";
    const strong = document.createElement("strong");
    strong.textContent = title;
    const small = document.createElement("small");
    small.textContent = detail;
    if (bn) small.lang = "bn";
    link.append(copy);
    if (total !== null) {
      link.classList.add("study-catalog-row");
      const line = document.createElement("span");
      line.className = "study-catalog-title";
      const count = document.createElement("span");
      count.className = "study-catalog-count";
      const italian = document.createElement("span");
      italian.textContent = total + (total === 1 ? " domanda" : " domande");
      const bangla = document.createElement("span");
      bangla.lang = "bn";
      bangla.textContent = toBanglaNumber(total) + "টি প্রশ্ন";
      count.append(italian, bangla);
      if (chapterId) {
        const chapter = document.createElement("span");
        chapter.textContent = "Capitolo " + chapterId;
        count.prepend(chapter);
      }
      line.append(strong, count);
      copy.append(line, small);
    } else {
      copy.append(strong, small);
      const arrow = document.createElement("img");
      arrow.src = "/icons/next.png"; arrow.alt = ""; arrow.className = "study-system-arrow";
      link.append(arrow);
    }
  }

  function animateStudyChooser(root) {
    chooserMotion = new AbortController();
    const {signal} = chooserMotion;
    import('./study-road-motion.mjs?v=1').then(({animateStudyRoad}) => {
      animateStudyRoad(root.querySelector('.study-scene'), signal);
    }).catch(() => { /* Keep the complete still illustration available offline. */ });
    function centerButtonInk() {
      const context = document.createElement('canvas').getContext('2d');
      for (const label of root.querySelectorAll('.study-edition-action span')) {
        if (!label.offsetWidth) continue;
        label.style.setProperty('--ink-offset','0px');
        const baseline = document.createElement('i');
        baseline.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
        label.append(baseline);
        const style=getComputedStyle(label);
        context.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
        const run=context.measureText(label.textContent);
        const inkCenter=baseline.getBoundingClientRect().top+(run.actualBoundingBoxDescent-run.actualBoundingBoxAscent)/2;
        const box=label.parentElement.getBoundingClientRect();
        baseline.remove();
        label.style.setProperty('--ink-offset',(box.top+box.height/2-inkCenter).toFixed(2)+'px');
      }
    }
    window.addEventListener('resize', centerButtonInk, {signal});
    document.fonts.ready.then(() => { if (!signal.aborted) centerButtonInk(); });
  }

  function catalogArt(chapter, figure, overview = false) {
    const coverClass = overview ? "study-catalog-art" : "study-topic-cover";
    if (!figure) return window.MagicBookChapterArt.coverImage(chapter, coverClass);
    const image = new Image();
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.className = "study-topic-figure";
    if (/\/5\d{2}\.png$/.test(figure)) image.classList.add("study-road-diagram");
    image.addEventListener("error", () => {
      image.className = coverClass;
      image.src = window.MagicBookChapterArt.coverUrl(chapter);
    }, {once: true});
    image.src = assetUrl(figure, "topic-cutout-v1");
    return image;
  }

  function chapterVideos(chapter) {
    const identity = studyAdmin()?.studyPrincipal;
    const box = document.createElement('details');
    box.className = 'chapter-films';
    const summary = document.createElement('summary');
    const play = document.createElement('span');
    play.className = 'chapter-films-play';
    play.setAttribute('aria-hidden','true');
    const title = document.createElement('strong');
    title.textContent = 'Video del capitolo';
    const bn = document.createElement('span');
    bn.lang = 'bn';
    bn.textContent = 'অধ্যায়ের সব ভিডিও';
    summary.append(play, title, bn);
    const list = document.createElement('div');
    list.className = 'chapter-films-list';
    box.append(summary, list);
    const disposers = [];
    let request, cache;
    function clear() {
      request?.abort();
      request = null;
      while (disposers.length) disposers.pop()();
      list.replaceChildren();
    }
    function note(text) {
      const row = document.createElement('p');
      row.setAttribute('role','status');
      row.textContent = text;
      list.replaceChildren(row);
      return row;
    }
    function paint(items) {
      const fragment = document.createDocumentFragment();
      for (const topic of chapter.topics) {
        for (const video of items.filter(v => v.topic === topic.id)) {
          const row = document.createElement('div');
          row.className = 'chapter-film';
          const name = document.createElement('div');
          const line = document.createElement('strong');
          line.textContent = topic.title;
          const translated = document.createElement('span');
          translated.lang = 'bn'; translated.textContent = topic.titleBn;
          name.append(line,translated);
          row.append(name);
          const kind = document.createElement('small');
          kind.textContent = video.figure ? 'Figura' : 'Argomento';
          row.append(kind);
          if (video.figure) {
            const anchor = document.createElement('span');
            anchor.hidden = true; row.append(anchor);
            disposers.push(window.MagicFigureVideo.attach({
              figure:video.figure, title:topic.title, before:anchor, indexed:true, buttonClass:'fvp-action'
            }));
          } else {
            const button = topicVideoButton(chapter.id,topic,false,row,true);
            row.append(button);
            disposers.push(() => window.MagicQuizVideo.destroyButton(button));
          }
          fragment.append(row);
        }
      }
      if (!fragment.childElementCount) note('Nessun video disponibile per questo capitolo.');
      else list.replaceChildren(fragment);
    }
    async function show() {
      clear();
      if (!box.open || !identity || identity !== studyAdmin()?.studyPrincipal || document.hidden) return;
      if (cache?.until > Date.now()) return paint(cache.items);
      const controller = request = new AbortController();
      const timeout = setTimeout(() => controller.abort(),20000);
      note('Cerco i video…');
      try {
        const response = await fetchStudyJson(API, {method:'POST', cache:'no-store', signal:controller.signal,
          headers:authHeaders({json:true}), body:JSON.stringify({action:'getStudyChapterVideos',chapters:chapter.id,
            phone:session.phone,deviceId:session.deviceId})});
        if (controller !== request || !box.open || identity !== studyAdmin()?.studyPrincipal || !box.isConnected) return;
        if (!Array.isArray(response.videos)) throw Error('missing_index');
        saveAccessToken(response.accessToken,response.accessTokenExpiresAt);
        paint(response.videos);
        cache = {until:Date.now()+60000,items:response.videos};
      } catch {
        if (controller !== request || !box.open) return;
        const retry = document.createElement('button');
        retry.type = 'button'; retry.textContent = 'Riprova'; retry.onclick = show;
        note('Elenco non disponibile. ').append(retry);
      } finally {
        clearTimeout(timeout);
        if (request === controller) request = null;
      }
    }
    box.ontoggle = show;
    function suspend() { box.open = false; clear(); }
    const lifetime = new AbortController();
    document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); }, {signal:lifetime.signal});
    window.addEventListener('pagehide',suspend,{signal:lifetime.signal});
    stopChapterVideos = () => {
      lifetime.abort(); box.ontoggle = null; clear(); cache = null; box.remove(); stopChapterVideos = null;
    };
    return box;
  }

  function topicVideoButton(chapterId, topic, manage, host, indexed = false) {
    const identity = studyVideoIdentity();
    const id = "topic_" + chapterId + "_" + topic.id;
    async function api(action, fields, signal) {
      if (!identity || studyVideoIdentity() !== identity) throw new Error("unauthorized");
      if (action === "playStudyTopicCut") {
        const response = await fetch(API, {method: "POST", cache: "no-store", signal,
          headers: authHeaders({json: true}), body: JSON.stringify({action, ...fields, phone: session.phone, deviceId: session.deviceId})});
        if (studyVideoIdentity() !== identity || !response.ok || !response.headers.get("content-type")?.startsWith("video/mp4")) {
          await response.body?.cancel();
          throw new Error("video_unavailable");
        }
        return response;
      }
      const data = await fetchStudyJson(API, {method: "POST", cache: "no-store", signal,
        headers: authHeaders({json: true}), body: JSON.stringify({action, ...fields, phone: session.phone, deviceId: session.deviceId})});
      signal?.throwIfAborted();
      if (studyVideoIdentity() !== identity) throw new Error("unauthorized");
      saveAccessToken(data.accessToken, data.accessTokenExpiresAt);
      return data;
    }
    return window.MagicQuizVideo.createButton({
      indexed, isPresenting: () => indexed, topicVideo: true, manageTopic: manage, question: {id, question: topic.title},
      cacheScope: studyTheoryScope,
      isCurrent: () => Boolean(identity) && studyVideoIdentity() === identity && host.isConnected && !host.closest(".hidden"),
      onOpen: () => { window.MagicQuizTheory?.close(); stopPlayback(); },
      clipApi: api,
      request: (action, video, signal) => api(action, {questionId: id, video}, signal)
    });
  }

  function enableTopicQuiz(root, grid, chapter, manageVideos) {
    const links = [...grid.children];
    const saved = (globalThis.MagicRoutes?.current() || new URL(location.href)).searchParams.get("topics");
    const savedIds = new Set((saved || "").split(","));
    const chosen = new Set(chapter.topics.filter(t => savedIds.has(t.id)).map(t => t.id));
    const footer = document.createElement("div");
    footer.className = "study-quiz-dock";
    const summary = document.createElement("span");
    summary.setAttribute("role", "status");
    const start = document.createElement("button");
    start.type = "button";
    start.textContent = "Avvia quiz";
    footer.append(summary, start);
    root.append(footer);

    const options = links.map((link, index) => {
      const topic = chapter.topics[index - 1];
      const row = document.createElement("div");
      row.className = "study-topic-row";
      const check = document.createElement("input");
      check.type = "checkbox";
      check.className = "study-topic-check";
      check.setAttribute("aria-label", topic ? "Seleziona per il quiz: " + topic.title : "Seleziona tutto il capitolo per il quiz");
      link.replaceWith(row);
      row.append(check, link);
      if (topic && manageVideos && window.MagicQuizVideo) {
        const video = topicVideoButton(chapter.id, topic, true, row);
        video.classList.add("study-manage-video");
        row.append(video);
      }
      const section = chapter.id === "1" && topic && window.MagicChapterIndex?.sectionTitle(topic.id);
      if (section) {
        const heading = document.createElement("h2");
        heading.className = "study-topic-group-title";
        heading.textContent = section;
        row.before(heading);
      }
      check.addEventListener("change", () => {
        if (topic) {
          if (check.checked) chosen.add(topic.id);
          else chosen.delete(topic.id);
        } else {
          chosen.clear();
          if (check.checked) chapter.topics.forEach(t => chosen.add(t.id));
        }
        const url = (globalThis.MagicRoutes?.current() || new URL(location.href));
        if (chosen.size) url.searchParams.set("topics", [...chosen].join(","));
        else url.searchParams.delete("topics");
        routeReplace(history.state, "", url);
        updateSelection();
      });
      return check;
    });
    function updateSelection() {
      summary.textContent = chosen.size === 1 ? "1 argomento selezionato" : chosen.size + " argomenti selezionati";
      footer.hidden = chosen.size === 0;
      const selection = [...chosen].join(",");
      options.forEach((check, index) => {
        check.checked = index ? chosen.has(chapter.topics[index - 1].id) : chosen.size === chapter.topics.length;
        check.indeterminate = !index && chosen.size > 0 && !check.checked;
        const url = (routes ? routes.original(links[index]) : new URL(links[index].href));
        if (selection) url.searchParams.set("picked", selection);
        else url.searchParams.delete("picked");
        publicLink(links[index],url.href);
      });
    }
    start.addEventListener("click", () => {
      if (!chosen.size) return;
      const query = new URLSearchParams({source: "all", study: "1", chapters: chapter.id, topics: [...chosen].join(",")});
      location.assign(studyVisit("/quiz?" + query));
    });
    updateSelection();
  }

  async function showStudyDirectory(chooseBank) {
    stopChapterVideos?.();
    showPicker({scroll: false});
    const ownRequest = loadRequestId;
    const root = document.getElementById("study-directory");
    elements.chapters.classList.add("hidden");
    document.getElementById("study-paths").classList.add("hidden");
    if (chooseBank) {
      window.MagicPaint?.show("hub");
      const heading = document.createElement("h2");
      heading.lang = "bn";
      heading.textContent = "কীভাবে শিখবেন?";
      const cards = document.getElementById("study-bank-options").content.cloneNode(true);
      const video = document.createElement("div");
      video.className = "vc-hub study-video-cover";
      video.append(document.querySelector("#study-hub .vc-hub-video").cloneNode(true));
      root.classList.add("study-bank-picker");
      root.replaceChildren(heading, wordSlot("capitoli"), cards, video);
      syncWordEntries();
      root.classList.remove("hidden");
      elements.title.textContent = "Studia quiz";
      animateStudyChooser(root);
      return;
    }
    elements.loading.classList.remove("hidden");
    const controller = new AbortController();
    sheetRequest = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const query = new URLSearchParams({action:"getAllStudyCatalog", phone:session.phone, deviceId:session.deviceId});
      const data = await fetchStudyJson(API + "?" + query, {headers:authHeaders(), cache:"no-store", signal:controller.signal});
      if (ownRequest !== loadRequestId || !studyVideoIdentity()) return;
      saveAccessToken(data.accessToken, data.accessTokenExpiresAt);
      let chapter = data.chapters.find(c => c.id === studyParams.get("chapter"));
      if (studyParams.has("chapter") && !chapter) throw new Error("invalid_study_selection");
      if (chapter?.id === "1" && window.MagicChapterIndex) {
        chapter = {...chapter, topics: window.MagicChapterIndex.orderedTopics(chapter.topics)};
      }
      const grid = document.createElement("div"); grid.className = "study-chapter-grid";
      if (chapter?.id === "1") grid.classList.add("study-lesson-cards");
      if (chapter) {
        const entire = studyLink("Tutto il capitolo", "পুরো অধ্যায়", studyUrl({chapter:chapter.id,read:"1"}), true, chapter.count);
        entire.append(catalogArt(chapter.id, ""));
        grid.append(entire);
        for (const topic of chapter.topics) {
          const link = studyLink(topic.title, topic.titleBn, studyUrl({chapter:chapter.id,topic:topic.id,read:"1"}), true, topic.count);
          link.id = "study-topic-" + topic.id;
          link.append(catalogArt(chapter.id, topic.figure || topic.referenceFigure));
          grid.append(link);
        }
      } else {
        grid.append(wordSlot("capitoli"));
        for (const c of data.chapters) {
          const link = studyLink(c.title, c.titleBn, studyUrl({chapter:c.id}), true, c.count, c.id);
          illustrateChapter(link, c.id);
          grid.append(link);
        }
      }
      root.classList.remove("study-bank-picker");
      root.replaceChildren(grid);
      showChapterWords(chapter?.id);
      if (chapter && data.canViewChapterVideos === true && studyAdmin()) root.prepend(chapterVideos(chapter));
      if (chapter && chapter.topics.length) enableTopicQuiz(root, grid, chapter, data.canManageTopicVideos === true);
      root.classList.remove("hidden");
      document.body.classList.toggle("study-topic-directory", Boolean(chapter));
      elements.title.textContent = chapter ? chapter.title : "All Quiz";
      if (chapter && studyParams.has("ritorno")) {
        document.getElementById("study-topic-" + studyParams.get("ritorno"))?.focus();
      }
      if (chapter) setWordSection?.({
        chapter: chapter.id, topic: "", title: chapter.title, titleBn: chapter.titleBn,
        total: chapter.count, imageUrl: window.MagicBookChapterArt.coverUrl(chapter.id)
      });
      document.title = chapter ? chapter.title + " | All Quiz" : "All Quiz";
    } catch (error) {
      if (ownRequest !== loadRequestId) return;
      elements.error.classList.remove("hidden");
      elements.errorMessage.textContent = "Non è stato possibile aprire il catalogo. Riprova.";
    } finally {
      clearTimeout(timeout);
      if (ownRequest === loadRequestId) elements.loading.classList.add("hidden");
    }
  }

  function showStudyPagination(base, page, pages) {
    const nav = document.getElementById("study-pagination");
    nav.replaceChildren();
    function addPage(rel, label, target) {
      const link = document.createElement("a");
      link.className = "tmm-nav study-page-arrow";
      link.rel = rel;
      link.setAttribute("aria-label", label + ", " + target + " di " + pages);
      publicLink(link, studyUrl({...base, page:String(target)}));
      nav.append(link);
    }
    if (pages > 1 && page > 1) addPage("prev", "Pagina precedente", page - 1);
    if (page < pages) addPage("next", "Pagina successiva", page + 1);
    nav.hidden = !nav.childElementCount;
  }

  function showStudyPractice(data) {
    const base = {chapter:String(currentChapter), ...(studyParams.get("picked") ? {picked:studyParams.get("picked")} : {}), ...(studyTopic ? {topic:studyTopic} : {}), read:"1"};
    const bar = document.getElementById("study-practice");
    const practice = new URLSearchParams({source:"all",study:"1",chapters:base.chapter, ...(studyTopic ? {topic:studyTopic} : {})});
    publicLink(document.querySelector(".study-practice-link"),"/quiz?" + practice);
    bar.replaceChildren(studyLink("Fai il quiz", "এই বিষয় থেকে কুইজ করুন", "/quiz?" + practice, true));
    bar.hidden = false;
    showStudyPagination(base, Number(studyPageNumber), data.pages);
    const rawTitle = data.title.trim();
    const topicTitle = rawTitle === "isola traffico" ? "Isola di traffico"
      : rawTitle.charAt(0).toLocaleUpperCase("it") + rawTitle.slice(1);
    const chapterLabel = document.createElement("span");
    chapterLabel.className = "study-reader-chapter-label";
    chapterLabel.textContent = "Capitolo " + String(currentChapter).padStart(2, "0");
    const name = document.createElement("span");
    name.textContent = sharedTopic ? CHAPTERS[currentChapter - 1] : topicTitle;
    elements.title.replaceChildren(chapterLabel, " ", name);
    document.title = topicTitle + " | " + chapterLabel.textContent;
    document.body.classList.add("study-topic-reader");
    const sectionFigure = studyTopic && sharedTopic?.figure;
    setWordSection?.({
      chapter: currentChapter, topic: studyTopic, total: data.total,
      title: studyTopic ? sharedTopic?.title || topicTitle : CHAPTERS[currentChapter - 1],
      titleBn: studyTopic ? sharedTopic?.titleBn : questions[0]?.chapterTitleBn,
      figure: Boolean(sectionFigure),
      imageUrl: sectionFigure ? assetUrl(sectionFigure, "topic-cutout-v1") : window.MagicBookChapterArt.coverUrl(currentChapter)
    });
    elements.reader.setAttribute("aria-labelledby", "study-title");

    elements.search.placeholder = "Cerca quiz";
    const searchLabel = elements.search.closest("label").querySelector(".sr-only");
    searchLabel.textContent = data.pages > 1 ? "Cerca quiz nella pagina corrente" : "Cerca quiz";
    studyPageSummary = data.total + (data.total === 1 ? " domanda" : " domande")
      + " · " + toBanglaNumber(data.total) + "টি প্রশ্ন";
    if (data.pages > 1) studyPageSummary += " · Pagina " + studyPageNumber + " di " + data.pages;
    elements.count.textContent = studyPageSummary;
  }

  function renderStudyRoute(options = {}) {
    window.MagicPaint?.show('cards');
    if (QUIZBANK_MODE) {
      const chapter = chapterFromLocation();
      if (new URLSearchParams((window.MagicRoutes?.current() || window.location).search).has("scheda") && !chapter) {
        showQuizBankError(new Error("quizbank_invalid_sheet")); return;
      }
      if (chapter) void openChapter(chapter, { updateHistory: false });
      else if (quizBankReady) showPicker();
      else void loadQuizBankCatalog();
      return;
    }
    if (allStudy) {
      if (studyParams.get("read") === "1" && chapterFromLocation()) void openChapter(chapterFromLocation(), {updateHistory:false});
      else void showStudyDirectory(false);
      return;
    }
    normalizeFigureStudyLocation();
    const chapter = chapterFromLocation();
    const view = new URLSearchParams((window.MagicRoutes?.current() || window.location).search).get('view');
    if (isFigureStudyLocation()) void showFigureStudy();
    else if (chapter) void openChapter(chapter, { updateHistory: false });
    else if (!TRIAL_MODE && view === 'videos') void showVideoClass(options);
    else if (!TRIAL_MODE && (!view || view === 'chapters') && !new URLSearchParams((window.MagicRoutes?.current() || window.location).search).has("bank")) void showStudyDirectory(true);
    else if (TRIAL_MODE || view === 'chapters') {
      showPicker();
      showChapterWords();
    }
    else showStudyHub();
  }

  document.getElementById('study-hub').addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault(); navigateStudy(link.getAttribute('href'));
  });

  function isFigureStudyLocation() {
    return FIGURE_STUDY_ENABLED && !chapterFromLocation() && new URLSearchParams((window.MagicRoutes?.current() || window.location).search).get('view') === 'figures';
  }

  function normalizeFigureStudyLocation() {
    if (FIGURE_STUDY_ENABLED) return;
    const url = (globalThis.MagicRoutes?.current() || new URL(location.href));
    if (url.searchParams.get('view') !== 'figures') return;
    for (const key of ['view', 'category', 'figure', 'q']) url.searchParams.delete(key);
    (globalThis.MagicRoutes?.replace || history.replaceState.bind(history))({ ...history.state, screen: 'study' }, '', url.pathname + url.search + url.hash);
  }

  async function requestTopicPhoto(chapter, id, signal) {
    const current = getSession();
    if (current?.phone !== session.phone || current?.deviceId !== session.deviceId) throw new Error("unauthorized");
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, {once: true});
    const timeout = setTimeout(abort, 18000);
    try {
      const response = await fetch(API, {
        method: "POST", headers: authHeaders({json: true}), cache: "no-store", signal: controller.signal,
        body: JSON.stringify({
          action: id ? "getStudyTopicPhoto" : "getStudyTopicImages", chapters: String(chapter),
          entryId: studyTopic, questionId: id, phone: session.phone, deviceId: session.deviceId
        })
      });
      if (!response.ok) throw new Error("photo_unavailable");
      return id ? await response.blob() : (await response.json()).images;
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
    }
  }

  async function requestFigureStudy(action, params, options) {
    const current = getSession();
    if (current?.phone !== session.phone || current?.deviceId !== session.deviceId) throw new Error('unauthorized');
    const query = new URLSearchParams({ action, phone: session.phone, deviceId: session.deviceId, ...params });
    const data = await fetchStudyJson(`${API}?${query}`, { ...options, headers: authHeaders(), cache: 'no-store' });
    saveAccessToken(data.accessToken, data.accessTokenExpiresAt);
    return data;
  }

  async function showFigureStudy() {
    if (!FIGURE_STUDY_ENABLED) { normalizeFigureStudyLocation(); showPicker(); return; }
    showPicker({ scroll: false });
    const ownRequest = loadRequestId;
    window.MagicPaint?.show('figures');
    figureView = true;
    elements.chapters.classList.add('hidden');
    document.body.classList.add('study-figures-active');
    const root = document.getElementById('study-figures');
    root.classList.remove('hidden');
    document.getElementById('study-path-quiz').removeAttribute('aria-current');
    document.getElementById('study-path-figures').setAttribute('aria-current', 'page');
    elements.title.textContent = 'Segnali e figure';
    elements.subtitle.textContent = 'Scegli una categoria e impara a riconoscerle.';
    try {
      if (!figureStudy) {
        showPendingCards(root, 'Apro le figure…');
        figureStudyModule ||= import('./figure-study.js?v=3-headlight-paths1&lite=1').catch(error => { figureStudyModule = null; throw error; });
        const module = await figureStudyModule;
        if (ownRequest !== loadRequestId || !figureView) return;
        figureStudy ||= module.createFigureStudy({ root,
          identity: () => { const current = getSession(); return `${current?.phone || ''}:${current?.deviceId || ''}`; },
          request: requestFigureStudy,
          navigate: path => { routePush({ screen: 'studyFigures' }, '', path); void showFigureStudy(); },
          header: (title, subtitle) => { elements.title.textContent = title; elements.subtitle.textContent = subtitle; }
        });
      }
      figureStudy.render((globalThis.MagicRoutes?.current() || new URL(location.href)));
    } catch (_) {
      if (ownRequest !== loadRequestId) return;
      root.textContent = 'Non è stato possibile aprire le figure. Controlla la connessione.';
      const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'fs-button'; retry.textContent = 'Riprova';
      retry.addEventListener('click', () => void showFigureStudy(), { once: true }); root.append(retry);
    }
  }
  document.getElementById('study-paths').addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (link.id === 'study-path-figures') {
      if (!FIGURE_STUDY_ENABLED) return;
      routePush({ screen: 'studyFigures' }, '', link.getAttribute('href')); void showFigureStudy();
    } else showPicker({ updateHistory: true });
  });

  elements.back.addEventListener("click", () => {
    if (allStudy) {
      location.href = studyVisit(studyParams.has("read") ? studyUrl({chapter:studyParams.get("chapter"), ...(studyParams.get("chapter") === "1" && studyTopic ? {ritorno:studyTopic} : {}), ...(studyParams.get("picked") ? {topics:studyParams.get("picked")} : {})}) :
        studyParams.has("chapter") ? studyUrl({}) : fromLibrary ? "/home?libro=all" : "/studia-quiz?view=chapters");
      return;
    }
    if (QUIZBANK_MODE) {
      if (currentChapter || (window.MagicRoutes?.current() || window.location).search) { routePush({}, "", "/quizbank"); currentChapter = null; showPicker(); }
      else location.href = "/home";
      return;
    }
    if (document.getElementById("study-directory")?.matches(":not(.hidden)")) {
      location.href = "/home";
      return;
    }
    if (videoView) {
      if (videoClass) videoClass.back(); else navigateStudy('/studia-quiz');
    } else if (figureView) {
      if (!figureStudy || figureStudy.isRoot()) showPicker({ updateHistory: true });
      else figureStudy.back();
    } else if (currentChapter) showPicker({ updateHistory: true });
    else if (fromLibrary) location.href = studyVisit('/home?libro=magic');
    else if (!TRIAL_MODE && !hubView) navigateStudy('/studia-quiz');
    else window.location.href = HOME;
  });
  elements.retry.addEventListener("click", () => {
    if (QUIZBANK_MODE || allStudy || !currentChapter) renderStudyRoute();
    else if (currentChapter) openChapter(currentChapter, { updateHistory: false });
  });
  if (!QUIZBANK_MODE) elements.search.addEventListener("input", filterQuestions);
  window.addEventListener("popstate", () => {
    normalizeFigureStudyLocation();
    renderStudyRoute({ restore: true });
  });
  window.addEventListener("pageshow", event => {
    normalizeFigureStudyLocation();
    if (event.persisted && videoView) videoClass?.foreground();
    if (event.persisted) {
      if (TRIAL_MODE && !getTrialSession()) {
        window.location.replace(trialOfferUrl("Prova gratuita scaduta"));
        return;
      }
      if (!TRIAL_MODE && !studyVideoIdentity()) return;
      if (resumeStudyRequest) {
        resumeStudyRequest = false;
        renderStudyRoute({ restore: true });
        return;
      }
      if (resumeFigures && isFigureStudyLocation()) void showFigureStudy();
      resumeFigures = false;
    }
    if (!currentChapter) renderStudyIntro();
    if (event.persisted && currentChapter) {
      elements.list.querySelectorAll(".study-question-card").forEach(card => {
        if (!card._checkStudyAudio) return;
        if (audioObserver) audioObserver.observe(card);
        else void card._checkStudyAudio();
      });
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !currentChapter) renderStudyIntro();
  });
  window.addEventListener("pagehide", event => {
    resetStudyTheory();
    // Only unfinished GETs need to be resumed. Completed cards, filter, focus
    // and scroll position belong to the browser's restored document.
    resumeStudyRequest = event.persisted && !QUIZBANK_MODE && !elements.loading.classList.contains("hidden");
    if (resumeStudyRequest) loadRequestId++;
    sheetRequest?.abort();
    if (!event.persisted) leaveSharedTopic();
    if (event.persisted) videoClass?.pause();
    else videoClass?.destroy();
    resumeFigures = event.persisted && figureView && Boolean(document.querySelector('#study-figures [aria-busy="true"]'));
    if (resumeFigures) figureStudy?.suspend();
    else if (!event.persisted) figureStudy?.destroy();
    if (currentChapter && !allStudy) markStudyChapterExit(currentChapter);
    stopPlayback();
    resetAudioObservation();
  });

  function setQuizBankCapabilities(data = {}) {
    quizBankCanUploadAudio = data.canUploadAudio === true;
  }

  function showQuizBankError(error) {
    clearStudyTheory();
    setQuizBankCapabilities();
    loadRequestId += 1;
    sheetRequest?.abort();
    resetAudioObservation(); stopPlayback();
    helpRequest?.abort();
    questions = []; elements.list.replaceChildren();
    elements.loading.classList.add("hidden");
    elements.chapters.classList.add("hidden");
    elements.reader.classList.add("hidden");
    elements.error.classList.remove("hidden");
    const permissionDenied = ["quizbank_access_denied", "quizbank_admin_required", "quizbank_preview_forbidden"].includes(error.message);
    const sessionDenied = ["unauthorized", "expired", "not_found", "device_replaced", "device_mismatch", "device_limit", "token_expired"].includes(error.message);
    const denied = permissionDenied || sessionDenied;
    if (denied) { quizBankReady = false; ttsCache.clear(); helpCache.clear(); audioStatusCache.clear(); }
    document.title = denied ? "Accesso riservato | QuizBank" : "QuizBank | Riprova";
    const messages = {
      quizbank_access_denied: "QuizBank è incluso con Magic Book attivo. Riprova a verificare l’accesso.",
      quizbank_admin_required: "Solo gli amministratori possono caricare spiegazioni audio.",
      quizbank_preview_forbidden: "Non è stato possibile verificare l’accesso a QuizBank. Riprova.",
      unauthorized: "Accedi con il tuo numero di telefono per aprire QuizBank.",
      expired: "Il tuo accesso a Magic Book è scaduto. Rinnovalo per continuare a usare QuizBank.",
      device_replaced: "L’accesso è stato spostato su un altro dispositivo.",
      device_mismatch: "Questo dispositivo non è autorizzato. Accedi di nuovo.",
      device_limit: "Hai raggiunto il limite di dispositivi per questo account.",
      quizbank_not_configured: "Il collegamento a QuizBank non è ancora configurato su questo ambiente.",
      quizbank_archive_unavailable: "Non riesco a leggere l’archivio QuizBank. Controlla bucket, nome del file e permessi di lettura.",
      quizbank_invalid_archive: "Il file deve contenere le 50 schede complete, con 30 domande ciascuna.",
      quizbank_invalid_sheet: "Questa scheda non esiste. Torna all’elenco delle 50 schede."
    };
    elements.errorMessage.textContent = messages[error.message] || (denied
      ? "La sessione non è più valida. Accedi nuovamente per continuare."
      : "QuizBank non è disponibile al momento. Controlla la connessione e riprova.");
    elements.retry.hidden = sessionDenied || error.message === "quizbank_invalid_sheet";
    const login = document.getElementById("quizbank-error-login");
    login.href = quizBankLoginPath();
    login.hidden = !sessionDenied;
    elements.error.focus({ preventScroll: true });
  }

  async function loadQuizBankCatalog({ keepView = false } = {}) {
    // Recheck the existing entitlement on resume without resetting a valid
    // sheet's search, controls, media and scroll position.
    const ownRequest = keepView ? loadRequestId : ++loadRequestId;
    sheetRequest?.abort(); sheetRequest = new AbortController();
    const controller = sheetRequest;
    const deadline = window.setTimeout(() => controller.abort(), 15_000);
    if (!keepView) {
      elements.error.classList.add("hidden"); elements.loading.classList.remove("hidden");
    }
    try {
      const query = new URLSearchParams({ action: "catalog", phone: session.phone, deviceId: session.deviceId });
      const data = await fetchStudyJson(`${API}?${query}`, { headers: authHeaders(), cache: "no-store", signal: controller.signal });
      if (ownRequest !== loadRequestId) return;
      if (data.sheets?.length !== 50 || data.questionCount !== 1500) throw new Error("quizbank_invalid_archive");
      if (!studyVideoIdentity()) { showQuizBankError(new Error("unauthorized")); return; }
      saveAccessToken(data.accessToken, data.accessTokenExpiresAt);
      const changedRole = quizBankCanUploadAudio !== (data.canUploadAudio === true);
      setQuizBankCapabilities(data);
      quizBankReady = true;
      if (!keepView) showPicker();
      else if (changedRole && currentChapter) renderStudyRoute();
    } catch (error) { if (ownRequest === loadRequestId) showQuizBankError(error); }
    finally { window.clearTimeout(deadline); }
  }

  if (QUIZBANK_MODE) {
    void import('/quizbank-intro.js?v=1-after-entry').then(({ mountQuizBankIntro }) => {
      mountQuizBankIntro({
        surface: document.getElementById('quizbank-main'),
        getPhone: () => quizBankReady && studyVideoIdentity() ? session.phone : null,
        isReady: () => elements.loading.classList.contains('hidden') && elements.error.classList.contains('hidden')
          && (!elements.chapters.classList.contains('hidden') || !elements.reader.classList.contains('hidden'))
      });
    }).catch(() => { /* An unavailable presentation must never block studying. */ });
    document.getElementById("quizbank-previous").addEventListener("click", () => void openChapter(currentChapter - 1));
    document.getElementById("quizbank-next").addEventListener("click", () => void openChapter(currentChapter + 1));
    window.MagicQuizBankSheet.bindSearch(
      document.getElementById("quizbank-search-form"), elements.search,
      document.getElementById("quizbank-clear-search"), filterQuestions
    );
    window.addEventListener("storage", () => {
      if (!studyVideoIdentity()) showQuizBankError(new Error("unauthorized"));
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !studyVideoIdentity()) showQuizBankError(new Error("unauthorized"));
    });
    window.addEventListener("pageshow", event => {
      if (!event.persisted || !studyVideoIdentity()) return;
      if (quizBankReady && elements.loading.classList.contains("hidden") &&
          elements.error.classList.contains("hidden") && (!currentChapter || quizSessionTokenExpiresAt > Date.now())) {
        void loadQuizBankCatalog({ keepView: true });
      } else {
        quizBankReady = false;
        renderStudyRoute();
      }
    });
  }

  if (allStudy) {
    const checkStudyIdentity = () => {
      if (!studyVideoIdentity()) location.replace("/studia");
    };
    window.addEventListener("storage", checkStudyIdentity);
  }
  buildChapterPicker();
  renderStudyRoute();
  if (!TRIAL_MODE && !QUIZBANK_MODE && location.pathname === "/studia" &&
      studyParams.get("from") === "dizionario" && studyParams.get("feature") === "parole") {
    openDictionaryLessons();
    window.addEventListener("pageshow", event => {
      if (event.persisted && !wordReader?.visible) openDictionaryLessons();
    });
  }
  window.MagicPaint?.done();
})();
