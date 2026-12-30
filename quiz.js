// ─────────────────────────────────────────────────────────────────────────────
// QUIZ API CONFIG
// ─────────────────────────────────────────────────────────────────────────────
const CLIENT_AUTH_RESET_VERSION = "2026-04-device-reset-1";
const CLIENT_AUTH_RESET_KEY = "client_auth_reset_version";
const QUIZBANK_MODE = (window.MagicRoutes?.current() || window.location).pathname.replace(/\/+$/, "") === "/quiz" && new URLSearchParams((window.MagicRoutes?.current() || window.location).search).get("source") === "quizbank";
const QUIZBANK_SHEET = new URLSearchParams((window.MagicRoutes?.current() || window.location).search).get("scheda") || "";
const QUIZBANK_VALID_SHEET = /^\d{1,2}$/.test(QUIZBANK_SHEET) && Number(QUIZBANK_SHEET) >= 1 && Number(QUIZBANK_SHEET) <= 50;
const ALL_QUIZ_MODE = (window.MagicRoutes?.current() || window.location).pathname.replace(/\/+$/, "") === "/quiz" && new URLSearchParams((window.MagicRoutes?.current() || window.location).search).get("source") === "all";
const studyPractice = ALL_QUIZ_MODE && new URLSearchParams((window.MagicRoutes?.current() || window.location).search).get("study") === "1";
const studySelectionParams = new URLSearchParams((window.MagicRoutes?.current() || window.location).search);
const studyReturn = new URLSearchParams({ bank: "all", chapter: studySelectionParams.get("chapters") || "1", read: "1" });
if (studySelectionParams.has("topic")) studyReturn.set("topic", studySelectionParams.get("topic"));
if (studySelectionParams.has("topics")) {
  studyReturn.delete("read");
  studyReturn.set("topics", studySelectionParams.get("topics"));
}
const quizDestination = to => window.MagicRoutes?.visit(to) || to;
const HOME_ROUTE = studyPractice ? "/studia-quiz?" + studyReturn : ALL_QUIZ_MODE ? "/home" : QUIZBANK_MODE ? (QUIZBANK_VALID_SHEET ? `/quizbank?scheda=${Number(QUIZBANK_SHEET)}` : "/quizbank") : "/magic-book";
if (QUIZBANK_MODE) document.querySelector(".exit-btn")?.setAttribute("aria-label", "Torna alla scheda");
const TRIAL_MODE = (window.MagicRoutes?.current() || window.location).pathname.replace(/\/+$/, "") === "/quiz/prova-gratis";
const TRIAL_HOME_ROUTE = "/?trialOffer=1";
const TRIAL_ALLOWED_CHAPTERS = new Set(["1", "3"]);
const RESULT_VIDEO_SOURCES = {
  pass: "assets/videos/results-v1/pass.mp4",
  fail: "assets/videos/results-v1/fail.mp4"
};
const PASSING_SCORE_RATIO = 0.9;

function syncQuizViewportHeight() {
  const height = window.visualViewport?.height || window.innerHeight;
  if (!height) return;
  document.documentElement.style.setProperty("--quiz-viewport-height", `${Math.round(height)}px`);
}

syncQuizViewportHeight();
window.addEventListener("pageshow", syncQuizViewportHeight);
window.addEventListener("resize", syncQuizViewportHeight);
window.addEventListener("orientationchange", syncQuizViewportHeight);
window.visualViewport?.addEventListener("resize", syncQuizViewportHeight);

function calculateQuizResult(correctAnswers, totalQuestions) {
  const total = Number(totalQuestions) || 0;
  const correct = Number(correctAnswers) || 0;

  if (total <= 0) {
    return {
      passed: false,
      passingScore: 0,
      scorePercentage: 0
    };
  }

  const passingScore = Math.ceil(total * PASSING_SCORE_RATIO);
  const scorePercentage = Math.round((correct / total) * 100);

  return {
    passed: correct >= passingScore,
    passingScore,
    scorePercentage
  };
}

function getCorrectAnswerCount(result) {
  const candidates = [
    result?.correct,
    result?.correctAnswers,
    result?.correctCount
  ];

  for (const value of candidates) {
    const numberValue = Number(value);
    if (Number.isFinite(numberValue)) return numberValue;
  }

  return 0;
}

function getResultTotalQuestions(result) {
  const candidates = [
    result?.totalQuestions,
    quiz.length,
    answers.length,
    result?.total,
    result?.questionCount
  ];

  for (const value of candidates) {
    const numberValue = Number(value);
    if (Number.isFinite(numberValue) && numberValue > 0) return numberValue;
  }

  return 0;
}

function normalizeQuizResult(result, totalQuestions = getResultTotalQuestions(result)) {
  const correctAnswers = getCorrectAnswerCount(result);
  const calculated = calculateQuizResult(correctAnswers, totalQuestions);

  return {
    ...result,
    correct: correctAnswers,
    totalQuestions: Number(totalQuestions) || 0,
    passingScore: calculated.passingScore,
    scorePercentage: calculated.scorePercentage,
    passed: calculated.passed
  };
}

function hasCurrentClientAuthResetVersion() {
  try {
    return localStorage.getItem(CLIENT_AUTH_RESET_KEY) === CLIENT_AUTH_RESET_VERSION;
  } catch {
    return false;
  }
}

function quizLoginDestination() {
  if (!QUIZBANK_MODE) return quizDestination(HOME_ROUTE);
  return QUIZBANK_VALID_SHEET ? `/login#quizbank/${Number(QUIZBANK_SHEET)}/quiz` : "/login#quizbank";
}

if (!TRIAL_MODE && !hasCurrentClientAuthResetVersion()) {
  window.location.href = quizLoginDestination();
  throw new Error("client_auth_reset_required");
}

const QUIZ_API = QUIZBANK_MODE ? "/api/quizbank" : "/api/quiz";
let quizbankRevision = "";
let quizbankContentNoticeShown = false;
const quizbankRequests = new Set();
function quizBankIdentityMatches() {
  const session = getQuizSession();
  return !!session && session.phone === getQuizPhone() && session.deviceId === getQuizDeviceId();
}

// Only the QuizBank variant adds deadlines and cancellation to shared transports.
async function fetchQuizBankResource(url, options = {}) {
  if (!QUIZBANK_MODE) {
    const response = await fetch(url, options);
    const renewed = response.headers?.get("X-Access-Token");
    if (renewed && options.headers && response.ok && !options.signal?.aborted && quizBankIdentityMatches()
      && new Headers(options.headers).get("Authorization") === `Bearer ${getQuizAccessToken()}`) {
      saveQuizAccessToken(renewed, Number(response.headers.get("X-Access-Token-Expires")));
    }
    return response;
  }
  if (!quizBankIdentityMatches()) { await handleQuizAccessError("unauthorized"); throw new Error("unauthorized"); }
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener("abort", abort, { once: true });
  if (options.signal?.aborted) controller.abort();
  quizbankRequests.add(controller);
  const timeout = setTimeout(abort, options.method === "POST" ? 30000 : 15000);
  try {
    const response = await fetch(url, { ...options, cache: "no-store", signal: controller.signal });
    // Buffer the body under the deadline too; media retains its original type/headers.
    const bytes = await response.arrayBuffer();
    if (controller.signal.aborted) throw new DOMException("Cancelled", "AbortError");
    if (!quizBankIdentityMatches()) { await handleQuizAccessError("unauthorized"); throw new Error("unauthorized"); }
    const result = new Response(bytes, { status: response.status, statusText: response.statusText, headers: response.headers });
    saveQuizAccessToken(result.headers.get("X-Access-Token"), Number(result.headers.get("X-Access-Token-Expires")));
    if (result.status === 401 || result.status === 403) {
      const data = await result.clone().json().catch(() => ({}));
      await handleQuizAccessError(data.error || "quizbank_access_denied");
      throw new Error(data.error || "quizbank_access_denied");
    }
    if (result.status === 409) {
      const data = await result.clone().json().catch(() => ({}));
      if (data.error === "quizbank_content_changed_refresh_required") {
        if (!quizbankContentNoticeShown) {
          quizbankContentNoticeShown = true;
          void showMessage("Scheda aggiornata", "Ricarica la pagina prima di usare o salvare gli audio. Le risposte restano qui finché non ricarichi.");
        }
        throw Object.assign(new Error(data.error), { retryable: false });
      }
    }
    return result;
  } finally {
    clearTimeout(timeout); quizbankRequests.delete(controller);
    options.signal?.removeEventListener("abort", abort);
  }
}
window.addEventListener("pagehide", () => { for (const controller of quizbankRequests) controller.abort(); });
window.addEventListener("storage", () => {
  if (QUIZBANK_MODE && !quizBankIdentityMatches()) void handleQuizAccessError("unauthorized");
});
document.addEventListener("visibilitychange", () => {
  if (QUIZBANK_MODE && !document.hidden && !quizBankIdentityMatches()) void handleQuizAccessError("unauthorized");
});
const ASSET_API = "/api/asset";
const QUIZ_FIGURE_PRESENTATION = "numberless-v2";
const EXPLANATION_EXTENSIONS = ["png", "webp", "jpg", "jpeg"];
// v1 mixed complete listings with individually discovered figures: it cannot prove absence.
const EXPLANATION_FIGURES_CACHE_KEY = "magicbook_explanation_figures_v3";
const EXPLANATION_AVAILABILITY_TTL_MS = 300_000;
const QUIZ_MODE_CONFIG = {
  exam80: { title: "Exam", timerMinutes: 50 },
  exam30: { title: "Exam", timerMinutes: 20 },
  default: { title: "Quiz", timerMinutes: 20 }
};

function setQuizTitle(title = "MagicBook | Quiz") {
  document.title = title;
}

function buildAssetUrl(params) {
  const search = new URLSearchParams(params);
  return `${ASSET_API}?${search.toString()}`;
}

// Trim outer paper on the live question only. The review keeps its full frame.
const LIVE_FIGURE_PRESENTATION = "quiz-fit-v1";

function buildFigureImageUrl(figure, presentation = LIVE_FIGURE_PRESENTATION) {
  const key = getNormalizedFigureKey({ figure });
  const labels = key === "fig602" ? "hs1" : key === "fig971" ? "ab1" : "";
  return buildAssetUrl({
    kind: "figure",
    figure: String(figure || "").trim(),
    presentation,
    ...(labels ? { labels } : {})
  });
}

function loadQuizBankFigure(img, question, onReady = () => {}, isCurrent = () => true) {
  img.alt = "Figura della domanda";
  img.style.transform = question.figureRotation === 90 ? "rotate(90deg)" : "";
  img.style.objectFit = "contain";
  const presentation = img.id === "figure" ? LIVE_FIGURE_PRESENTATION : QUIZ_FIGURE_PRESENTATION;
  const url = window.MagicQuizBankFigures.source(question.figure, presentation);
  window.MagicQuizBankFigures.load(img, question, { onReady, isCurrent, url });
}

function stopQuizLoadingFigures() {}

function startQuizLoadingFigures() {
  const img = document.getElementById("quiz-loading-figure-img");
  if (img) img.src = "icons/compact-v1/loading_headlight.webp";
}

function buildExplanationImageUrl(figure, value, ext) {
  return buildAssetUrl({
    kind: "explanation",
    figure: String(figure || "").trim(),
    value: String(value ?? "").trim(),
    ext
  });
}

function getQuizRouteInfo() {
  const path = (window.MagicRoutes?.current() || window.location).pathname.replace(/\/+$/, "") || "/quiz";
  const params = new URLSearchParams((window.MagicRoutes?.current() || window.location).search);
  const chapterMatch = path.match(/^\/quiz\/capitolo-(\d{1,2})$/);
  const examMatch = path.match(/^\/quiz\/esame-(80|30)$/);
  if (QUIZBANK_MODE) return { chapters: QUIZBANK_VALID_SHEET ? String(Number(QUIZBANK_SHEET)) : "", mode: "default" };
  if (TRIAL_MODE) {
    const chapter = params.get("chapter") || "";
    return { chapters: TRIAL_ALLOWED_CHAPTERS.has(chapter) ? chapter : "", mode: "default" };
  }

  if (chapterMatch) {
    return { chapters: String(Number(chapterMatch[1])), mode: "default" };
  }
  if (examMatch) {
    return { chapters: "", mode: examMatch[1] === "80" ? "exam80" : "exam30" };
  }
  if (path === "/quiz/multi") {
    return { chapters: params.get("chapters") || "", mode: "default" };
  }
  return {
    chapters: params.get("chapters") || "",
    mode: params.get("mode") || ""
  };
}

function getRequestedQuizMode() {
  const mode = getQuizRouteInfo().mode || "";
  return Object.prototype.hasOwnProperty.call(QUIZ_MODE_CONFIG, mode) ? mode : "default";
}

function getQuizModeConfig(mode = quizMode) {
  return QUIZ_MODE_CONFIG[mode] || QUIZ_MODE_CONFIG.default;
}

function formatTimer(totalSeconds) {
  const safeSeconds = Math.max(0, Number(totalSeconds) || 0);
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
}

function getQuizTimerPresentation(remainingSeconds, adminMode = false) {
  const normalizedSeconds = Math.trunc(Number(remainingSeconds) || 0);
  const isOvertime = adminMode && normalizedSeconds <= 0;
  const displayedTime = formatTimer(isOvertime ? Math.abs(normalizedSeconds) : normalizedSeconds);
  return {
    text: isOvertime ? `+${displayedTime}` : displayedTime,
    ariaLabel: isOvertime
      ? `Tempo supplementare Admin: ${displayedTime}`
      : "Tempo rimanente",
    isOvertime
  };
}

function parseStoredQuizSession(rawSession) {
  if (!rawSession) return null;

  try {
    const session = JSON.parse(rawSession);
    if (session?.loggedIn === false) return null;
    return {
      phone: session?.phone || "",
      deviceId: session?.deviceId || "",
      accessToken: session?.accessToken || "",
      accessTokenExpiresAt: session?.accessTokenExpiresAt || 0
    };
  } catch (err) {
    console.warn("[quiz] Stored session is not readable");
    return null;
  }
}

function getQuizSession() {
  try {
    const loggedIn = localStorage.getItem("loggedIn");
    const sessionCandidates = [
      parseStoredQuizSession(localStorage.getItem("user_session")),
      parseStoredQuizSession(localStorage.getItem("session"))
    ].filter(Boolean);

    const fallbackSession = {
      phone: localStorage.getItem("phone") || "",
      deviceId: localStorage.getItem("deviceId") || "",
      accessToken: localStorage.getItem("accessToken") || "",
      accessTokenExpiresAt: Number(localStorage.getItem("accessTokenExpiresAt") || 0)
    };

    const session = sessionCandidates.find(item => item.phone && item.deviceId)
      || (loggedIn === "true" && fallbackSession.phone && fallbackSession.deviceId ? fallbackSession : null);

    if (!session?.phone || !session?.deviceId) return null;
    return session;
  } catch (err) {
    console.warn("[quiz] Session check unavailable");
    return null;
  }
}

function requireQuizSession() {
  const session = getQuizSession();
  if (!session) {
    window.location.href = quizLoginDestination();
    throw new Error("missing_quiz_session");
  }
  return session;
}

let memoryTrialId = "";
function getTrialId() {
  let id = memoryTrialId;
  try { id = sessionStorage.getItem("magicbook_trial_id") || id; } catch { /* private browsing fallback */ }
  if (!/^[a-zA-Z0-9_-]{16,80}$/.test(id)) {
    const randomPart = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : `${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;
    id = `trial_${randomPart}`;
    memoryTrialId = id;
    try { sessionStorage.setItem("magicbook_trial_id", id); } catch { /* memory fallback */ }
  }
  return id;
}

const QUIZ_SESSION = TRIAL_MODE ? { phone: "trial", deviceId: getTrialId(), accessToken: "" } : requireQuizSession();

function getQuizPhone() {
  return QUIZ_SESSION.phone;
}

function getQuizDeviceId() {
  return QUIZ_SESSION.deviceId;
}

function getQuizAccessToken() {
  try {
    return localStorage.getItem("accessToken") || QUIZ_SESSION.accessToken || "";
  } catch {
    return QUIZ_SESSION.accessToken || "";
  }
}

function saveQuizAccessToken(accessToken, accessTokenExpiresAt) {
  if (!accessToken || !accessTokenExpiresAt) return;
  QUIZ_SESSION.accessToken = accessToken;
  QUIZ_SESSION.accessTokenExpiresAt = accessTokenExpiresAt;

  try {
    localStorage.setItem("accessToken", accessToken);
    localStorage.setItem("accessTokenExpiresAt", String(accessTokenExpiresAt));
    const raw = localStorage.getItem("user_session");
    const session = raw ? JSON.parse(raw) : {};
    if (session?.phone) {
      session.accessToken = accessToken;
      session.accessTokenExpiresAt = accessTokenExpiresAt;
      localStorage.setItem("user_session", JSON.stringify(session));
    }
  } catch {
    // Best effort: top-level localStorage keys are already updated.
  }
}

let quizSessionToken = "";
let quizSessionTokenExpiresAt = 0;
const QUIZ_SESSION_REFRESH_SKEW_MS = 90 * 1000;
let quizSessionRefreshPromise = null;

function getQuizSessionToken() {
  return quizSessionToken;
}

function isQuizSessionProtectedAction(action) {
  return ["getItalianAudio", "getBengaliAudio", "getTTS", "checkQuiz", "checkQuizAnswer", "getQuizTheory", "getQuizTheoryAudio", "getQuizVideo", "saveVideoSeries", "createQuizVideoUpload", "uploadQuizVideoChunk", "confirmQuizVideoUpload", "deleteQuizVideo", "cleanupQuizVideo"].includes(String(action || ""));
}

function quizApiAction(url) {
  try {
    return new URL(url, window.location.origin).searchParams.get("action") || "";
  } catch {
    return "";
  }
}

async function refreshQuizSession() {
  if (TRIAL_MODE) return { ok: false, error: new Error("trial_session_refresh_not_needed") };
  if (quizSessionRefreshPromise) return quizSessionRefreshPromise;

  quizSessionRefreshPromise = (async () => {
    const routeInfo = getQuizRouteInfo();
    const response = await fetch(QUIZ_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(getQuizAccessToken() ? { Authorization: `Bearer ${getQuizAccessToken()}` } : {}),
        ...(quizSessionToken ? { "X-Quiz-Session": quizSessionToken } : {})
      },
      body: JSON.stringify({
        action: "refreshQuizSession",
        phone: getQuizPhone(),
        deviceId: getQuizDeviceId(),
        chapters: routeInfo.chapters,
        mode: ALL_QUIZ_MODE ? "allquiz" : getRequestedQuizMode()
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(String(data?.error || `quiz_session_refresh_${response.status}`));
      error.status = response.status;
      throw error;
    }
    if (!data?.quizSessionToken || !data?.quizSessionTokenExpiresAt) {
      throw new Error("invalid_quiz_session_refresh");
    }

    if (data.accessToken && data.accessTokenExpiresAt) {
      saveQuizAccessToken(data.accessToken, data.accessTokenExpiresAt);
    }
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
  if (ALL_QUIZ_MODE || QUIZBANK_MODE || TRIAL_MODE || !quizSessionToken || !quizSessionTokenExpiresAt) return { ok: true };
  if (quizSessionTokenExpiresAt > Date.now() + QUIZ_SESSION_REFRESH_SKEW_MS) return { ok: true };
  return refreshQuizSession();
}

function createBoundedCache(maxEntries = 36) {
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
    delete(key) { entries.delete(key); },
    clear() { entries.clear(); }
  };
}

function createQuizDrawId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

function buildQuizApiUrl(action, params = {}) {
  if (TRIAL_MODE) {
    const query = new URLSearchParams({ action, trialId: getQuizDeviceId() });
    const guestKey = sessionStorage.getItem("magicbook_trial_guest_key") || "";
    if (guestKey) query.set("guestKey", guestKey);
    const chapter = getQuizRouteInfo().chapters;
    if (chapter) query.set("chapter", chapter);
    const activeTrialToken = getQuizSessionToken();
    if (activeTrialToken) query.set("trialToken", activeTrialToken);
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "" && key !== "chapters" && key !== "mode") query.set(key, String(value));
    });
    return `/api/trial?${query.toString()}`;
  }
  const query = new URLSearchParams({
    action,
    phone: getQuizPhone(),
    deviceId: getQuizDeviceId()
  });

  if (action === "getQuiz") {
    query.set("draw", createQuizDrawId());
    window.MagicQuizEnglish?.ask(query);
    query.set("mediaIndex", "1");
    if (!QUIZBANK_MODE) query.set("audioIndex", "1");
  }

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && (value !== "" || key === "topics")) {
      query.set(key, value);
    }
  });

  return `${QUIZ_API}?${query.toString()}`;
}

const quizTheoryButtons = new Set();
const quizTheoryRequests = new Set();
const quizTheoryScope = `magic:${QUIZBANK_MODE ? "quizbank" : "book"}:${createQuizDrawId()}`;

function clearQuizTheoryButtons(kind) {
  for (const button of quizTheoryButtons) {
    if (kind && button.dataset.quizTheoryEntry !== kind) continue;
    window.MagicQuizTheory?.destroyButton(button);
    button.remove(); quizTheoryButtons.delete(button);
  }
}
function resetQuizTheory() {
  window.MagicQuizVideo?.reset();
  for (const controller of quizTheoryRequests) controller.abort();
  window.MagicQuizTheory?.reset();
}
async function requestQuizTheory(question, action, language, signal) {
  if (TRIAL_MODE && action === "getQuizTheoryAudio") {
    openTrialAudioOffer("Spiegazioni audio"); throw new Error("trial_premium_audio");
  }
  if (!TRIAL_MODE && !quizBankIdentityMatches()) { resetQuizTheory(); throw new Error("unauthorized"); }
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  quizTheoryRequests.add(controller);
  const timeout = setTimeout(abort, 28_000);
  try {
    const data = await fetchQuizJson(`${TRIAL_MODE ? "/api/trial" : QUIZ_API}?action=${encodeURIComponent(action)}`, {
      method: "POST", cache: "no-store", signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...(TRIAL_MODE
        ? { trialId: getQuizDeviceId(), trialToken: getQuizSessionToken() }
        : { phone: getQuizPhone(), deviceId: getQuizDeviceId() }),
        questionId: String(question.id), question: question.question, figure: String(question.figure ?? ""),
        ...(QUIZBANK_MODE ? { audioIdentityToken: question.audioIdentityToken || "" } : {}),
        ...(action === "getQuizTheoryAudio" ? { language } : action.includes("Video") ? { video: language } : {}) })
    });
    if (controller.signal.aborted) throw new DOMException("Cancelled", "AbortError");
    if (!TRIAL_MODE && !quizBankIdentityMatches()) { resetQuizTheory(); throw new Error("unauthorized"); }
    return data;
  } finally {
    clearTimeout(timeout); quizTheoryRequests.delete(controller);
    signal?.removeEventListener("abort", abort);
  }
}
function createQuizTheoryButton(question, kind, isCurrent) {
  // A dormant trial may read issued-question text, never premium theory audio.
  if (!window.MagicQuizTheory) return null;
  const button = window.MagicQuizTheory.createButton({ question, cacheScope: quizTheoryScope,
    isCurrent: () => !quizAccessErrorHandled && (TRIAL_MODE || quizBankIdentityMatches()) && isCurrent(),
    request: (action, language, signal) => requestQuizTheory(question, action, language, signal) });
  button.addEventListener("click", () => stopAllAudio(), { capture: true });
  button.dataset.quizTheoryEntry = kind;
  quizTheoryButtons.add(button);
  return button;
}
window.addEventListener("pagehide", resetQuizTheory);
function clearPrivateQuizToolsOnSwitch() {
  if (TRIAL_MODE || quizBankIdentityMatches()) return;
  resetQuizTheory();
  canSeeAnswerHints = false;
  updateAdminCorrectDots();
}
window.addEventListener("storage", clearPrivateQuizToolsOnSwitch);
window.addEventListener("pageshow", clearPrivateQuizToolsOnSwitch);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) clearPrivateQuizToolsOnSwitch();
});

function getQuizAccessErrorMessage(error) {
  if (QUIZBANK_MODE && ["quizbank_access_denied", "quizbank_access_required", "quizbank_preview_forbidden"].includes(error)) return "QuizBank è incluso con Magic Book attivo. Riprova a verificare l’accesso.";
  if (QUIZBANK_MODE && error === "quizbank_admin_required") return "Solo gli amministratori possono aggiungere spiegazioni audio.";
  if (error === "expired") return "Accesso scaduto. Contatta il supporto per rinnovare.";
  if (error === "not_found") return "Numero non autorizzato.";
  if (error === "device_replaced") return "Questo dispositivo non è più autorizzato perché l’accesso è stato spostato su un altro dispositivo.";
  if (error === "device_mismatch") return "Questo dispositivo non è più autorizzato.";
  if (error === "quiz_session_expired") return "Sessione quiz scaduta. Riapri il quiz.";
  return "Accesso non autorizzato.";
}

function isExamQuizMode(mode = quizMode) {
  return mode === "exam80" || mode === "exam30";
}

function getQuizLoadErrorMessage(mode = quizMode) {
  return isExamQuizMode(mode)
    ? "Non è stato possibile avviare l’Exam. Riprova tra qualche istante."
    : "Non è stato possibile caricare il quiz. Riprova tra qualche istante.";
}

function isQuizAccessError(error) {
  return ["expired", "not_found", "device_replaced", "device_mismatch", "unauthorized", "quiz_session_expired", "trial_session_expired"].includes(error);
}

let quizAccessErrorHandled = false;

function isQuizRevokedSessionError(error) {
  return ["expired", "not_found", "device_replaced", "device_mismatch"].includes(error);
}

function clearQuizSessionDataForLogout() {
  driveRequest?.abort();
  try {
    [
      "loggedIn",
      "phone",
      "expiry",
      "user_session",
      "session",
      "accessToken",
      "accessTokenExpiresAt",
      "quizSessionToken",
      "quizSessionTokenExpiresAt",
      "renewPopupLastShown"
    ].forEach(key => localStorage.removeItem(key));
  } catch (err) {
    console.warn("[quiz] Session cleanup unavailable");
  }
}

async function handleQuizAccessError(error) {
  resetQuizTheory(); clearQuizTheoryButtons();
  if (quizAccessErrorHandled) return;
  quizAccessErrorHandled = true;
  canSeeAnswerHints = false;
  updateAdminCorrectDots();
  window.QuizWorkspace?.dismiss();
  if (!TRIAL_MODE) {
    setQuizTitle(ALL_QUIZ_MODE ? "Accesso riservato | All Quiz" : QUIZBANK_MODE ? "Accesso riservato | QuizBank" : "Accesso riservato | Magic Book");
    for (const controller of quizbankRequests) controller.abort();
    clearInterval(timerInterval); stopAllAudio(); closeInlineAudioRecorder();
    resetSharedAudioPlayer(); resetReviewAudioPlayer();
    italianAudioCache.clear(); bengaliAudioCache.clear(); sharedAudioAvailabilityCache.clear();
    quiz = []; answers = []; lastQuizSet = null; quizbankRevision = "";
    document.getElementById("question").textContent = "";
    document.getElementById("figure")?.removeAttribute("src");
    document.getElementById("quiz-help-translation-text").textContent = "";
    document.getElementById("progress").replaceChildren();
    modalReviewList?.replaceChildren();
    window.dispatchEvent(new Event("magicbook:quiz-help-close"));
  }

  try {
    hideLoading();
    if (isQuizRevokedSessionError(error)) clearQuizSessionDataForLogout();
    await showMessage("Accesso", getQuizAccessErrorMessage(error));
  } finally {
    const target = TRIAL_MODE ? TRIAL_HOME_ROUTE : HOME_ROUTE;
    window.location.href = window.MagicRoutes?.visit(target) || target;
  }
}

async function fetchQuizJson(url, options = {}) {
  const { allowSessionRefresh = true, ...fetchOptions } = options;
  const action = quizApiAction(url);
  if (allowSessionRefresh && !TRIAL_MODE && isQuizSessionProtectedAction(action)) {
    const freshSession = await ensureFreshQuizSession();
    if (!freshSession.ok && [401, 403].includes(Number(freshSession.error?.status))) {
      await handleQuizAccessError(freshSession.error?.message || "unauthorized");
      throw freshSession.error;
    }
  }

  const headers = new Headers(fetchOptions.headers || {});
  if (!TRIAL_MODE) {
    const accessToken = getQuizAccessToken();
    const activeQuizToken = getQuizSessionToken();
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    if (activeQuizToken) headers.set("X-Quiz-Session", activeQuizToken);
  }

  const response = await fetchQuizBankResource(url, { ...fetchOptions, headers });

  let data = null;
  try {
    data = await response.json();
  } catch (err) {
    data = null;
  }

  const error = data?.error;
  if (
    allowSessionRefresh
    && !TRIAL_MODE
    && !QUIZBANK_MODE
    && isQuizSessionProtectedAction(action)
    && (error === "quiz_session_expired" || error === "token_expired")
  ) {
    const refreshed = await refreshQuizSession();
    if (refreshed.ok) {
      return fetchQuizJson(url, { ...fetchOptions, allowSessionRefresh: false });
    }
    if ([401, 403].includes(Number(refreshed.error?.status))) {
      await handleQuizAccessError(refreshed.error?.message || "unauthorized");
    }
    throw new Error("quiz_session_refresh_unavailable");
  }

  if (response.status === 401 || response.status === 403 || isQuizAccessError(error)) {
    await handleQuizAccessError(error || "unauthorized");
    throw new Error(error || "unauthorized");
  }

  if (!response.ok) {
    const failure = new Error(error || `quiz_api_${response.status}`);
    if (!TRIAL_MODE && response.status === 503 && data?.speechUnavailable === true &&
        (action === "getItalianAudio" || action === "getTTS")) {
      failure.speechUnavailable = true;
      failure.spokenText = new URLSearchParams(String(url).split("?")[1]).get("text");
    }
    throw failure;
  }

  return data;
}

let quiz = [];
let answers = [];
let current = 0;
let quizMode = getRequestedQuizMode();
function syncNativeQuizSection() {
  if (!document.documentElement.classList.contains("android-webview")) return;
  document.documentElement.dataset.nativeQuizSection = isExamQuizMode() ? "exam" : "quiz";
}
syncNativeQuizSection();
setQuizTitle(`MagicBook | ${getQuizModeConfig(quizMode).title || "Quiz"}`);
let quizDurationMinutes = getQuizModeConfig(quizMode).timerMinutes;
let time = quizDurationMinutes * 60;
let quizStartedAt = 0;
let learningSessionId = "";
let isFinishing = false;
let lastQuizSet = null;
let isAdmin = false;
let canSeeAnswerHints = false;
let driveRequest, driveQuiz, driveResult, driveReady;

function prepareQuizDisplay({masterDrive, quizMoments, animalMoments, quizSessionTokenExpiresAt: expires}) {
  driveRequest?.abort();
  driveReady = driveResult = driveQuiz = null;
  const animals = animalMoments === true && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (TRIAL_MODE || (masterDrive !== true && quizMoments !== true && !animals)) return;
  const request = driveRequest = new AbortController();
  const token = getQuizAccessToken();
  const session = {
    token, signal:request.signal, expires,
    currentToken:()=>getQuizSession() && getQuizAccessToken(),
    identity:()=>{
      const current=getQuizSession();
      return current ? current.phone + ':' + current.deviceId : '';
    }
  };
  if (animals) {
    driveReady = import('/quiz-effects.mjs?v=2-preferences').then(ui=>ui.startAnimals(session)).catch(()=>{});
    return;
  }
  driveReady = import('/master-drive.mjs?v=7-clean').then(ui => ui.startQuiz({
    ...session, approval:masterDrive, quizMoments
  }, preview=>{
    driveQuiz = preview;
    if (preview && driveResult) preview.result(...driveResult);
  })).catch(()=>{ /* The standard quiz and scores remain available. */ });
}
let modalResolver = null;
let modalFocusOrigin = null;
let reviewTranslationGeneration = 0;
let reviewTranslationRequestSequence = 0;
let isTtsPlaying = false;
let isBengaliPlaying = false;
let italianAudioId = 0;
let banglaAudioId = 0;
let googleItalianAudio = null;
let googleTTSAudio = null;
let googleItalianAudioUrl = "";
let googleTTSAudioUrl = "";
let italianTtsRequest = null;
let bengaliTtsRequest = null;
let italianAudioFocusToken = null;
let bengaliAudioFocusToken = null;
const italianAudioCache = createBoundedCache(36);
const bengaliAudioCache = createBoundedCache(36);

function beginLearningQuizSession() {
  if (ALL_QUIZ_MODE || QUIZBANK_MODE || TRIAL_MODE || !window.MagicBookLearningSync) {
    learningSessionId = "";
    return;
  }
  learningSessionId = window.MagicBookLearningSync.generateEventId("ses");
}

const modal = document.getElementById("custom-modal");
const modalCard = modal.querySelector(".modal-card");
const quizContainer = document.querySelector(".quiz-container");
const modalBadge = modal.querySelector(".modal-badge");
const modalTitle = document.getElementById("modal-title");
const modalMessage = document.getElementById("modal-message");
const modalConfirm = document.getElementById("modal-confirm");
const modalCancel = document.getElementById("modal-cancel");
const modalRifai  = document.getElementById("modal-rifai");
const modalIconShell = document.getElementById("modal-icon-shell");
const externalAndroidQuiz = !document.documentElement.classList.contains("android-webview")
  && (/Android/i.test(navigator.userAgent) || navigator.userAgentData?.platform === "Android");
const modalIcon = document.getElementById("modal-icon");
const modalIconFallback = document.getElementById("modal-icon-fallback");
const modalStats         = document.getElementById("modal-stats");
const modalScoreFraction = document.getElementById("modal-score-fraction");
const modalScorePct      = document.getElementById("modal-score-pct");
const modalWrongCount    = document.getElementById("modal-wrong-count");
const modalCorrectCount  = document.getElementById("modal-correct-count");
const modalReview = document.getElementById("modal-review");
const modalReviewList = document.getElementById("modal-review-list");
const REVIEW_TRANSLATION_WAIT_MS = 5000;
const loadingOverlay = document.getElementById("loading-overlay");
const loadingText = document.getElementById("loading-text");
const prevButton = document.getElementById("prev-btn");
const nextButton = document.getElementById("next-btn");
const nextIconWrap = document.getElementById("next-icon-wrap");
const nextLabel = document.getElementById("next-label");
const explanationButton = document.getElementById("explanation-btn");
const explanationModal = document.getElementById("explanation-modal");
const explanationClose = document.getElementById("explanation-close");
const explanationLoading = document.getElementById("explanation-loading");
const explanationImage = document.getElementById("explanation-image");
const explanationError = document.getElementById("explanation-error");
let explanationLoadId = 0;

/***********************
 * AUDIO
 ***********************/

const italianAudioBtn = document.querySelector(".audio-btn[aria-label='Ascolta in italiano']");
const banglaAudioBtn  = document.querySelector(".audio-btn[aria-label='Ascolta in Bengali']");
const sharedAudioShell = document.getElementById("quiz-audio-explanation-shell");
const sharedAudioPlayer = document.getElementById("quiz-audio-explanation");
const sharedAudioPlay = document.getElementById("quiz-audio-play");
const sharedAudioProgress = document.getElementById("quiz-audio-progress");
const sharedAudioSpeed = document.getElementById("quiz-audio-speed");
const sharedAudioArtwork = document.getElementById("quiz-audio-artwork");
const quizAudioAdminTools = document.getElementById("quiz-audio-admin-tools");
const quizAudioAdd = document.getElementById("quiz-audio-add");
const quizAudioAddPlus = quizAudioAdd?.querySelector("span");
const quizAudioAddEditIcon = quizAudioAdd?.querySelector("img");
const quizAudioEditMenu = document.getElementById("quiz-audio-edit-menu");
const quizAudioRerecord = document.getElementById("quiz-audio-rerecord");
const quizAudioDelete = document.getElementById("quiz-audio-delete");
const quizRecorderTemplate = document.getElementById("quiz-recorder-template");

const sharedAudio = new Audio();
sharedAudio.preload = "metadata";
const reviewAudio = new Audio();
reviewAudio.preload = "metadata";
const SHARED_AUDIO_AVAILABILITY_DELAY_MS = 350;
const QUIZ_IMAGE_REQUEST_DELAY_MS = 140;
const SHARED_AUDIO_SPEED_STEPS = [1, 1.25, 1.5, 2];
let sharedAudioQuestion = "";
let sharedAudioLoading = null;
let sharedAudioFrame = 0;
let sharedAudioSpeedStep = 0;
let sharedAudioSpeedValue = SHARED_AUDIO_SPEED_STEPS[sharedAudioSpeedStep];
let sharedAudioRequestId = 0;
let sharedAudioPlayRequestId = 0;
let sharedAudioPlayPending = false;
let sharedAudioLoadController = null;
let sharedAudioObjectUrl = "";
let sharedAudioSeeking = false;
let sharedAudioDurationHint = 0;
let sharedAudioContext = null;
let sharedAudioFailure = null;
let sharedAudioAvailabilityTimer = 0;
let sharedAudioAvailabilityController = null;
let reviewAudioButton = null;
let reviewAudioKey = "";
let reviewAudioObjectUrl = "";
let reviewAudioRequestId = 0;
let reviewAudioPending = false;
let reviewAudioController = null;
let quizImageRequestTimer = 0;
let quizImageRequestId = 0;
const audioFocus = window.MagicAudioFocus;
const sharedAudioAvailabilityCache = new Map();
const loadedQuizFigures = new Set();

function setSharedAudioSuspended(isSuspended) {
  sharedAudioPlayer?.classList.toggle("is-interrupted", isSuspended);
  if (isSuspended) {
    sharedAudioPlayer?.setAttribute("aria-label", "Spiegazione in pausa durante l'altro audio");
    sharedAudioPlay?.setAttribute("aria-label", "Riprendi ora la spiegazione");
    return;
  }
  if (sharedAudioPlayer?.dataset.audioState) {
    setSharedAudioVisualState(sharedAudioPlayer.dataset.audioState);
  }
  setSharedAudioPlaying(!sharedAudio.paused && !sharedAudio.ended);
}

const sharedAudioFocusAdapter = Object.freeze({
  isPlaying: () => sharedAudio.hasAttribute("src") && !sharedAudio.paused && !sharedAudio.ended,
  canResume: () => Boolean(sharedAudioQuestion) && sharedAudio.hasAttribute("src") && !sharedAudio.ended,
  pause: () => sharedAudio.pause(),
  resume: async (_reason, isCurrent = () => true) => {
    if (!sharedAudioFocusAdapter.canResume()) return;
    await waitForSharedAudioReady();
    if (!isCurrent()) return;
    await sharedAudio.play();
  },
  setSuspended: setSharedAudioSuspended
});

function setReviewAudioSuspended(isSuspended) {
  reviewAudioButton?.classList.toggle("is-interrupted", isSuspended);
  if (isSuspended) {
    reviewAudioButton?.setAttribute("aria-label", "Spiegazione in pausa durante l'altro audio");
    return;
  }
  setReviewAudioButtonState(
    reviewAudioButton,
    !reviewAudio.paused && !reviewAudio.ended ? "playing" : "idle"
  );
}

const reviewAudioFocusAdapter = Object.freeze({
  isPlaying: () => reviewAudio.hasAttribute("src") && !reviewAudio.paused && !reviewAudio.ended,
  canResume: () => Boolean(reviewAudioButton) && reviewAudio.hasAttribute("src") && !reviewAudio.ended,
  pause: () => reviewAudio.pause(),
  resume: async (_reason, isCurrent = () => true) => {
    if (!reviewAudioFocusAdapter.canResume()) return;
    await waitForReviewAudioReady();
    if (!isCurrent()) return;
    await reviewAudio.play();
  },
  setSuspended: setReviewAudioSuspended
});

function setSharedAudioVisualState(state) {
  if (!sharedAudioPlayer) return;
  const normalized = ["active", "loading", "inactive", "error"].includes(state) ? state : "inactive";
  sharedAudioPlayer.classList.remove("is-active", "is-loading", "is-inactive", "is-error");
  sharedAudioPlayer.classList.add(`is-${normalized}`);
  sharedAudioPlayer.dataset.audioState = normalized;
  sharedAudioPlayer.setAttribute("aria-label", normalized === "active"
    ? "Spiegazione audio"
    : normalized === "loading"
      ? "Caricamento spiegazione audio"
      : "Spiegazione audio non disponibile");
}

function setSharedAudioVisibility(isVisible) {
  sharedAudioShell?.classList.toggle("hidden", !isVisible);
  sharedAudioPlayer?.classList.toggle("hidden", !isVisible);
  sharedAudioShell?.setAttribute("aria-hidden", isVisible ? "false" : "true");
  sharedAudioPlayer?.setAttribute("aria-hidden", isVisible ? "false" : "true");
}

function setSharedAudioPlaying(isPlaying) {
  sharedAudioPlay?.classList.toggle("is-playing", isPlaying);
  sharedAudioPlay?.setAttribute("aria-label", isPlaying ? "Metti in pausa la spiegazione" : "Riproduci spiegazione");
  sharedAudioPlayer?.classList.toggle("is-playing", isPlaying);
  sharedAudioArtwork?.classList.toggle("is-spinning", isPlaying);
}

function setSharedAudioFailure(error, stage) {
  sharedAudioFailure = {
    code: String(error?.message || error || "quiz_audio_unknown_error"),
    stage: String(stage || "unknown"),
    questionId: String(sharedAudioContext?.id ?? ""),
    figure: QuizAudioIdentity.normalizeFigure(sharedAudioContext?.figure ?? "")
  };
  setSharedAudioVisualState("error");
}

async function reportSharedAudioFailure() {
  if (sharedAudioFailure?.code === "quizbank_content_changed_refresh_required") return;
  if (!isAdmin) {
    showAudioUnavailableToast("L'audio non è disponibile al momento. Riprova tra poco.");
    return;
  }
  const failure = sharedAudioFailure || {
    code: "quiz_audio_not_available",
    stage: "availability",
    questionId: String(sharedAudioContext?.id ?? ""),
    figure: QuizAudioIdentity.normalizeFigure(sharedAudioContext?.figure ?? "")
  };
  await showMessage(
    "Errore spiegazione audio",
    `Fase: ${failure.stage}\nCodice: ${failure.code}\nDomanda ID: ${failure.questionId || "non disponibile"}\nFigura: ${failure.figure || "none"}`
  );
}

function revokeSharedAudioObjectUrl() {
  if (!sharedAudioObjectUrl) return;
  URL.revokeObjectURL(sharedAudioObjectUrl);
  sharedAudioObjectUrl = "";
}

function resetSharedAudioPlayer() {
  audioFocus?.clearResumable(sharedAudioFocusAdapter);
  if (sharedAudioAvailabilityTimer) window.clearTimeout(sharedAudioAvailabilityTimer);
  sharedAudioAvailabilityTimer = 0;
  sharedAudioAvailabilityController?.abort();
  sharedAudioAvailabilityController = null;
  sharedAudioLoadController?.abort();
  sharedAudioLoadController = null;
  sharedAudioRequestId += 1;
  sharedAudioPlayRequestId += 1;
  sharedAudioPlayPending = false;
  sharedAudio.pause();
  revokeSharedAudioObjectUrl();
  sharedAudio.removeAttribute("src");
  sharedAudio.load();
  setSharedAudioVisibility(false);
  setSharedAudioPlaying(false);
  sharedAudioPlay?.classList.remove("is-loading");
  sharedAudioPlay?.removeAttribute("aria-busy");
  sharedAudioProgress?.style.setProperty("--progress", "0%");
  if (sharedAudioProgress) sharedAudioProgress.value = "0";
  sharedAudioQuestion = "";
  sharedAudioLoading = null;
  sharedAudioFailure = null;
  sharedAudioSeeking = false;
  sharedAudioDurationHint = 0;
  if (sharedAudioFrame) cancelAnimationFrame(sharedAudioFrame);
  sharedAudioFrame = 0;
  setSharedAudioVisualState("loading");
}

function paintSharedAudioProgress() {
  if (!sharedAudioProgress) return;
  if (sharedAudioSeeking) return;
  const duration = Number.isFinite(Number(sharedAudio.duration)) && Number(sharedAudio.duration) > 0
    ? Number(sharedAudio.duration)
    : sharedAudioDurationHint;
  const currentTime = Number(sharedAudio.currentTime);
  const percent = Number.isFinite(duration) && duration > 0 && Number.isFinite(currentTime)
    ? Math.max(0, Math.min(100, currentTime / duration * 100))
    : 0;
  sharedAudioProgress.value = String(percent);
  sharedAudioProgress.setAttribute("aria-valuenow", percent.toFixed(1));
  sharedAudioProgress.style.setProperty("--progress", `${percent}%`);
}

function seekSharedAudioFromProgress() {
  if (!sharedAudioProgress) return;
  const duration = Number.isFinite(Number(sharedAudio.duration)) && Number(sharedAudio.duration) > 0
    ? Number(sharedAudio.duration)
    : sharedAudioDurationHint;
  if (!Number.isFinite(duration) || duration <= 0) return;
  const percent = Math.max(0, Math.min(100, Number(sharedAudioProgress.value) || 0));
  try { sharedAudio.currentTime = duration * percent / 100; } catch (_) { return; }
  sharedAudioProgress.setAttribute("aria-valuenow", percent.toFixed(1));
  sharedAudioProgress.style.setProperty("--progress", `${percent}%`);
}

function formatSharedAudioSpeed(value) {
  return `${String(value).replace(".", ",")}\u00d7`;
}

function cycleSharedAudioSpeed() {
  sharedAudioSpeedStep = (sharedAudioSpeedStep + 1) % SHARED_AUDIO_SPEED_STEPS.length;
  sharedAudioSpeedValue = SHARED_AUDIO_SPEED_STEPS[sharedAudioSpeedStep];
  sharedAudio.playbackRate = sharedAudioSpeedValue;
  if (!sharedAudioSpeed) return;
  sharedAudioSpeed.textContent = formatSharedAudioSpeed(sharedAudioSpeedValue);
  sharedAudioSpeed.setAttribute("aria-label", `Velocit\u00e0 ${sharedAudioSpeedValue}x`);
}

function animateSharedAudioProgress() {
  paintSharedAudioProgress();
  if (!sharedAudio.paused && !sharedAudio.ended) sharedAudioFrame = requestAnimationFrame(animateSharedAudioProgress);
}

async function requestSharedAudio(action, question, { signal } = {}) {
  const audioQuestion = question?.audioQuestion || question?.question || question || "";
  const audioFigure = question?.audioFigure ?? question?.figure ?? "";
  const identityPayload = {
    ...(studyPractice ? {mode: "allstudy"} : {}),
    questionId: question?.id ?? "",
    question: String(audioQuestion),
    figure: QuizAudioIdentity.normalizeFigure(audioFigure),
    quizAudioIdentityVersion: QuizAudioIdentity.VERSION,
    audioIdentityToken: question?.audioIdentityToken || ""
  };
  const response = await fetchQuizBankResource(QUIZ_API, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      ...(getQuizAccessToken() ? { Authorization: `Bearer ${getQuizAccessToken()}` } : {})
    },
    body: JSON.stringify({
      action,
      phone: getQuizPhone(),
      deviceId: getQuizDeviceId(),
      ...identityPayload
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `quiz_audio_${response.status}`);
  return data;
}

async function requestSharedAudioBlob(question, { signal } = {}) {
  const audioQuestion = question?.audioQuestion || question?.question || question || "";
  const audioFigure = question?.audioFigure ?? question?.figure ?? "";
  const identityPayload = {
    questionId: question?.id ?? "",
    question: String(audioQuestion),
    figure: QuizAudioIdentity.normalizeFigure(audioFigure),
    quizAudioIdentityVersion: QuizAudioIdentity.VERSION,
    audioIdentityToken: question?.audioIdentityToken || ""
  };
  const response = await fetchQuizBankResource(QUIZ_API, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      ...(getQuizAccessToken() ? { Authorization: `Bearer ${getQuizAccessToken()}` } : {})
    },
    body: JSON.stringify({
      action: "getQuizAudioBlob",
      ...(studyPractice ? {mode: "allstudy"} : {}),
      phone: getQuizPhone(),
      deviceId: getQuizDeviceId(),
      ...identityPayload
    })
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data?.error || `quiz_audio_${response.status}`);
  }

  const blob = await response.blob();
  if (!blob.size) throw new Error("empty_audio_blob");
  const mimeType = String(blob.type || "audio/webm").startsWith("audio/")
    ? blob.type
    : "audio/webm";
  return {
    blob: new Blob([blob], { type: mimeType }),
    durationMs: Number(response.headers.get("X-Audio-Duration-Ms")) || 0
  };
}

function reviewAudioIdentityKey(question) {
  return [
    String(question?.id ?? ""),
    String(question?.audioQuestion || question?.question || ""),
    QuizAudioIdentity.normalizeFigure(question?.audioFigure ?? question?.figure ?? ""),
    ...(QUIZBANK_MODE ? [question?.audioIdentityToken || ""] : [])
  ].join("\u001f");
}

function setReviewAudioButtonState(button, state = "idle") {
  if (!button) return;
  const baseLabel = button.dataset.audioLabel || "Ascolta la spiegazione audio";
  const unavailable = button.dataset.audioUnavailable === "true";
  button.classList.toggle("is-loading", state === "loading");
  button.classList.toggle("is-playing", state === "playing");
  button.disabled = state === "loading" || unavailable;
  button.setAttribute("aria-busy", state === "loading" ? "true" : "false");
  button.setAttribute("aria-pressed", state === "playing" ? "true" : "false");
  button.setAttribute("aria-disabled", unavailable ? "true" : "false");
  button.setAttribute("aria-label", unavailable
    ? "Spiegazione audio non disponibile per questa domanda"
    : state === "loading"
      ? "Caricamento della spiegazione audio"
      : state === "playing"
        ? "Metti in pausa la spiegazione audio"
        : baseLabel);
}

function setReviewAudioStatus(button, message, { unavailable = false } = {}) {
  if (!button) return;
  const row = button.closest(".modal-review-item");
  const status = row?.querySelector(".modal-review-audio-status");
  if (status) {
    status.textContent = message;
    status.dataset.status = unavailable ? "unavailable" : "error";
    status.hidden = false;
  }
  if (unavailable) {
    button.dataset.audioUnavailable = "true";
    button.classList.add("is-unavailable");
  } else {
    delete button.dataset.audioUnavailable;
    button.classList.remove("is-unavailable");
  }
  setReviewAudioButtonState(button, "idle");
}

function clearReviewAudioStatus(button) {
  if (!button) return;
  const row = button.closest(".modal-review-item");
  const status = row?.querySelector(".modal-review-audio-status");
  if (status) {
    status.hidden = true;
    status.textContent = "";
    delete status.dataset.status;
  }
  if (button.dataset.audioUnavailable !== "true") {
    button.classList.remove("is-unavailable");
  }
}

function showReviewAudioFailure(button, error) {
  const code = String(error?.message || error || "quiz_audio_unknown_error").toLowerCase();
  const unavailable = /quiz_audio_(not_found|requires_review|legacy_not_found|legacy_not_ambiguous)/.test(code);
  setReviewAudioStatus(
    button,
    code === "quizbank_content_changed_refresh_required"
      ? "La scheda è stata aggiornata. Ricarica la pagina."
      : unavailable
      ? "Spiegazione audio non disponibile per questa domanda."
      : "Audio non disponibile al momento. Riprova.",
    { unavailable }
  );
}

function revokeReviewAudioObjectUrl() {
  if (!reviewAudioObjectUrl) return;
  URL.revokeObjectURL(reviewAudioObjectUrl);
  reviewAudioObjectUrl = "";
}

function resetReviewAudioPlayer() {
  audioFocus?.clearResumable(reviewAudioFocusAdapter);
  reviewAudioController?.abort();
  reviewAudioController = null;
  reviewAudioPending = false;
  reviewAudioRequestId += 1;
  reviewAudio.pause();
  revokeReviewAudioObjectUrl();
  reviewAudio.removeAttribute("src");
  reviewAudio.load();
  setReviewAudioButtonState(reviewAudioButton, "idle");
  reviewAudioButton = null;
  reviewAudioKey = "";
}

function cancelPendingQuizExplanationAudio({ preserveStartedPlayback = false } = {}) {
  sharedAudioPlayRequestId += 1;
  if (sharedAudioPlayPending) {
    sharedAudioPlayPending = false;
    if (!preserveStartedPlayback) sharedAudio.pause();
    sharedAudioLoadController?.abort();
    sharedAudioLoadController = null;
    sharedAudioLoading = null;
    sharedAudioPlay?.classList.remove("is-loading");
    sharedAudioPlay?.removeAttribute("aria-busy");
    if (sharedAudioQuestion) setSharedAudioVisualState("active");
  }
  if (reviewAudioPending) resetReviewAudioPlayer();
}

window.cancelPendingQuizExplanationAudio = cancelPendingQuizExplanationAudio;

function handleReviewPlaybackFailure(button, error) {
  if (error?.name === "NotAllowedError" && reviewAudio.src) {
    reviewAudioPending = false;
    reviewAudioController = null;
    setReviewAudioStatus(button, "Audio pronto. Tocca di nuovo Play per ascoltare.");
    return;
  }
  resetReviewAudioPlayer();
  showReviewAudioFailure(button, error);
}

async function toggleReviewAudio(button, question) {
  if (!button || button.dataset.audioUnavailable === "true") return;
  clearReviewAudioStatus(button);
  const audioKey = reviewAudioIdentityKey(question);
  if (reviewAudioPending && reviewAudioButton === button && reviewAudioKey === audioKey) {
    resetReviewAudioPlayer();
    return;
  }
  if (reviewAudioButton === button && reviewAudioKey === audioKey && reviewAudio.src) {
    const requestId = reviewAudioRequestId;
    audioFocus?.claimResumable(reviewAudioFocusAdapter);
    try {
      if (reviewAudio.paused) await reviewAudio.play();
      else {
        audioFocus?.markManualPause(reviewAudioFocusAdapter);
        reviewAudio.pause();
      }
    } catch (error) {
      if (requestId === reviewAudioRequestId) handleReviewPlaybackFailure(button, error);
    }
    return;
  }

  stopAllAudio();
  resetReviewAudioPlayer();
  reviewAudioButton = button;
  reviewAudioKey = audioKey;
  const requestId = reviewAudioRequestId;
  const controller = new AbortController();
  reviewAudioController = controller;
  reviewAudioPending = true;
  setReviewAudioButtonState(button, "loading");

  try {
    const result = await requestSharedAudioBlob(question, { signal: controller.signal });
    if (requestId !== reviewAudioRequestId || reviewAudioButton !== button) return;
    reviewAudioObjectUrl = URL.createObjectURL(result.blob);
    reviewAudio.src = reviewAudioObjectUrl;
    await reviewAudio.play();
    if (requestId === reviewAudioRequestId && reviewAudioButton === button) reviewAudioPending = false;
  } catch (error) {
    if (requestId !== reviewAudioRequestId || reviewAudioButton !== button) return;
    handleReviewPlaybackFailure(button, error);
  }
}

reviewAudio.addEventListener("play", () => {
  reviewAudioPending = false;
  reviewAudioController = null;
  audioFocus?.setResumable(reviewAudioFocusAdapter);
  setReviewAudioButtonState(reviewAudioButton, "playing");
});
reviewAudio.addEventListener("pause", () => setReviewAudioButtonState(reviewAudioButton, "idle"));
reviewAudio.addEventListener("ended", () => {
  audioFocus?.clearResumable(reviewAudioFocusAdapter);
  setReviewAudioButtonState(reviewAudioButton, "idle");
  try { reviewAudio.currentTime = 0; } catch (_) {}
});

async function loadSharedAudioBlob(question, requestId, signal) {
  const result = await requestSharedAudioBlob(question, { signal });
  if (requestId !== sharedAudioRequestId || !sharedAudioQuestion) return;
  revokeSharedAudioObjectUrl();
  sharedAudioDurationHint = Math.max(sharedAudioDurationHint, Math.max(0, Number(result.durationMs) || 0) / 1000);
  sharedAudioObjectUrl = URL.createObjectURL(result.blob);
  sharedAudio.src = sharedAudioObjectUrl;
  sharedAudio.load();
}

async function loadSharedAudioSource(question, requestId) {
  // The production CSP allows media only from self/blob. Loading the
  // authenticated same-origin blob directly is reliable across browsers and
  // avoids losing the user's play gesture during a signed-URL fallback.
  const controller = new AbortController();
  sharedAudioLoadController = controller;
  try {
    await loadSharedAudioBlob(question, requestId, controller.signal);
  } finally {
    if (sharedAudioLoadController === controller) sharedAudioLoadController = null;
  }
}

function updateQuizAudioAdminTool(hasAudio) {
  if (!quizAudioAdd) return;
  quizAudioAdd.dataset.hasAudio = hasAudio ? "true" : "false";
  quizAudioAdd.classList.toggle("has-audio", hasAudio);
  quizAudioAdd.setAttribute("aria-label", hasAudio ? "Modifica spiegazione audio" : "Aggiungi spiegazione audio");
  quizAudioAdd.setAttribute("aria-expanded", "false");
  quizAudioAddPlus?.classList.toggle("hidden", hasAudio);
  quizAudioAddEditIcon?.classList.toggle("hidden", !hasAudio);
  quizAudioEditMenu?.classList.add("hidden");
  if (QUIZBANK_MODE) quizAudioAdminTools?.classList.add("hidden");
}

function sharedAudioAvailabilityKey(question) {
  const id = String(question?.id ?? "").trim();
  const audioQuestion = String(question?.audioQuestion || question?.question || "").trim();
  const audioFigure = QuizAudioIdentity.normalizeFigure(question?.audioFigure ?? question?.figure ?? "");
  return `${id}\u001f${audioQuestion}\u001f${audioFigure}${QUIZBANK_MODE ? `\u001f${question?.audioIdentityToken || ""}` : ""}`;
}

function invalidateSharedAudioAvailability(question) {
  sharedAudioAvailabilityCache.delete(sharedAudioAvailabilityKey(question));
}

function applySharedAudioAvailability(data, question, requestId) {
  if (requestId !== sharedAudioRequestId) return;
  updateQuizAudioAdminTool(data.available === true);
  if (QUIZBANK_MODE) quizAudioAdminTools?.classList.toggle("hidden", !isAdmin || !!question.question_en || data.available !== false || data.temporaryUnavailable === true);
  if (data.available) {
    setSharedAudioVisibility(true);
    sharedAudioQuestion = {
      id: question.id ?? "",
      question: String(question.audioQuestion || question.question),
      figure: question.audioFigure ?? question.figure ?? "",
      audioIdentityToken: question.audioIdentityToken || ""
    };
    sharedAudioDurationHint = Math.max(0, Number(data.durationMs) || 0) / 1000;
    sharedAudioFailure = null;
    // Availability is lightweight; the audio blob is downloaded only after
    // the user explicitly presses Play.
    setSharedAudioVisualState("active");
    return;
  }

  setSharedAudioVisibility(false);
  sharedAudioFailure = {
    code: data.requiresReview ? "quiz_audio_requires_review" : "quiz_audio_not_found",
    stage: "availability",
    questionId: String(question.id ?? ""),
    figure: QuizAudioIdentity.normalizeFigure(question.figure ?? "")
  };
  setSharedAudioVisualState("inactive");
}

function updateSharedAudioAvailability(question) {
  resetSharedAudioPlayer();
  const requestId = sharedAudioRequestId;
  sharedAudioContext = question ? {
    id: question.id ?? "",
    question: String(question.question || ""),
    figure: question.figure ?? ""
  } : null;
  if (TRIAL_MODE || question?.hasSharedAudioSource === false || !question?.question || !sharedAudioPlayer) {
    setSharedAudioVisibility(false);
    return;
  }
  setSharedAudioVisualState("loading");
  const cacheKey = sharedAudioAvailabilityKey(question);
  const cached = sharedAudioAvailabilityCache.get(cacheKey);
  if (cached && (!cached.sheetExpiresAt || cached.sheetExpiresAt > Date.now())) {
    applySharedAudioAvailability(cached, question, requestId);
    return;
  }

  sharedAudioAvailabilityTimer = window.setTimeout(async () => {
    sharedAudioAvailabilityTimer = 0;
    if (requestId !== sharedAudioRequestId) return;
    const controller = new AbortController();
    sharedAudioAvailabilityController = controller;
    try {
      const data = await requestSharedAudio("getQuizAudioStatus", question, { signal: controller.signal });
      if (requestId !== sharedAudioRequestId) return;
      if (data.temporaryUnavailable !== true) sharedAudioAvailabilityCache.set(cacheKey, data);
      applySharedAudioAvailability(data, question, requestId);
    } catch (error) {
      if (error?.name === "AbortError" || requestId !== sharedAudioRequestId) return;
      updateQuizAudioAdminTool(false);
      setSharedAudioFailure(error, "status");
    } finally {
      if (sharedAudioAvailabilityController === controller) sharedAudioAvailabilityController = null;
    }
  }, SHARED_AUDIO_AVAILABILITY_DELAY_MS);
}

async function playSharedAudio() {
  if (!sharedAudioQuestion || sharedAudioPlayer?.dataset.audioState === "inactive") {
    await reportSharedAudioFailure();
    return;
  }
  // A playback failure leaves the explanation available. The error toast asks
  // the learner to try again, so a fresh explicit tap must be allowed to load
  // the same authenticated blob request again.
  if (sharedAudioPlayer?.dataset.audioState === "error") {
    sharedAudioFailure = null;
    setSharedAudioVisualState("active");
  }
  if (sharedAudioPlayPending) {
    cancelPendingQuizExplanationAudio();
    return;
  }
  audioFocus?.claimResumable(sharedAudioFocusAdapter);
  const requestId = sharedAudioRequestId;
  const playRequestId = ++sharedAudioPlayRequestId;
  sharedAudioPlayPending = true;
  try {
    if (!sharedAudio.src) {
      sharedAudioPlay?.classList.add("is-loading");
      sharedAudioPlay?.setAttribute("aria-busy", "true");
      setSharedAudioVisualState("loading");
      sharedAudioLoading ||= loadSharedAudioSource(sharedAudioQuestion, requestId);
      await sharedAudioLoading;
      if (requestId !== sharedAudioRequestId || playRequestId !== sharedAudioPlayRequestId) return;
      sharedAudioPlay?.classList.remove("is-loading");
      sharedAudioPlay?.removeAttribute("aria-busy");
      setSharedAudioVisualState("active");
    }
    if (sharedAudio.paused) {
      // Call play directly on a repeat tap: awaiting metadata first loses
      // Safari's user activation. play() already waits for usable media.
      await sharedAudio.play();
      if (playRequestId !== sharedAudioPlayRequestId) return;
      setSharedAudioVisualState("active");
    } else {
      audioFocus?.markManualPause(sharedAudioFocusAdapter);
      sharedAudio.pause();
    }
  } catch (error) {
    if (requestId !== sharedAudioRequestId || playRequestId !== sharedAudioPlayRequestId) return;
    sharedAudioPlay?.classList.remove("is-loading");
    sharedAudioPlay?.removeAttribute("aria-busy");
    sharedAudioLoading = null;
    if (error?.name === "NotAllowedError" && sharedAudio.src) {
      // The asynchronous download can outlive iOS user activation. Keep the
      // authenticated blob so the next explicit tap plays without a fetch.
      sharedAudioFailure = null;
      setSharedAudioVisualState("active");
      setSharedAudioPlaying(false);
      showAudioUnavailableToast("Audio pronto. Tocca di nuovo Play per ascoltare.");
      return;
    }
    sharedAudio.pause();
    revokeSharedAudioObjectUrl();
    sharedAudio.removeAttribute("src");
    sharedAudio.load();
    setSharedAudioFailure(error, "playback");
    await reportSharedAudioFailure();
  } finally {
    if (playRequestId === sharedAudioPlayRequestId) {
      sharedAudioPlayPending = false;
      sharedAudioPlay?.classList.remove("is-loading");
      sharedAudioPlay?.removeAttribute("aria-busy");
    }
  }
}

function waitForSharedAudioReady() {
  if (sharedAudio.readyState >= HTMLMediaElement.HAVE_METADATA) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("audio_metadata_timeout"));
    }, 10000);
    const cleanup = () => {
      clearTimeout(timeout);
      sharedAudio.removeEventListener("loadedmetadata", ready);
      sharedAudio.removeEventListener("canplay", ready);
      sharedAudio.removeEventListener("error", failed);
    };
    const ready = () => { cleanup(); resolve(); };
    const failed = () => { cleanup(); reject(new Error("audio_media_error")); };
    sharedAudio.addEventListener("loadedmetadata", ready);
    sharedAudio.addEventListener("canplay", ready);
    sharedAudio.addEventListener("error", failed);
  });
}

sharedAudioPlay?.addEventListener("click", playSharedAudio);
sharedAudioProgress?.addEventListener("pointerdown", event => { sharedAudioSeeking = true; sharedAudioProgress.setPointerCapture?.(event.pointerId); });
sharedAudioProgress?.addEventListener("touchstart", () => { sharedAudioSeeking = true; }, { passive: true });
sharedAudioProgress?.addEventListener("input", seekSharedAudioFromProgress);
sharedAudioProgress?.addEventListener("change", () => { seekSharedAudioFromProgress(); sharedAudioSeeking = false; paintSharedAudioProgress(); });
sharedAudioProgress?.addEventListener("pointerup", () => { seekSharedAudioFromProgress(); sharedAudioSeeking = false; paintSharedAudioProgress(); });
sharedAudioProgress?.addEventListener("pointercancel", () => { seekSharedAudioFromProgress(); sharedAudioSeeking = false; paintSharedAudioProgress(); });
sharedAudioProgress?.addEventListener("touchend", () => { seekSharedAudioFromProgress(); sharedAudioSeeking = false; paintSharedAudioProgress(); }, { passive: true });
sharedAudioSpeed?.addEventListener("click", cycleSharedAudioSpeed);
sharedAudio.addEventListener("play", () => { audioFocus?.setResumable(sharedAudioFocusAdapter); setSharedAudioPlaying(true); if (sharedAudioFrame) cancelAnimationFrame(sharedAudioFrame); animateSharedAudioProgress(); });
sharedAudio.addEventListener("pause", () => { setSharedAudioPlaying(false); if (sharedAudioFrame) cancelAnimationFrame(sharedAudioFrame); sharedAudioFrame = 0; });
sharedAudio.addEventListener("ended", () => { audioFocus?.clearResumable(sharedAudioFocusAdapter); setSharedAudioPlaying(false); if (sharedAudioFrame) cancelAnimationFrame(sharedAudioFrame); sharedAudioFrame = 0; sharedAudioSeeking = false; if (sharedAudioProgress) sharedAudioProgress.value = "0"; sharedAudioProgress?.style.setProperty("--progress", "0%"); });
[
  "loadedmetadata",
  "durationchange",
  "canplay",
  "timeupdate",
  "seeking",
  "seeked"
].forEach(eventName => sharedAudio.addEventListener(eventName, paintSharedAudioProgress));

let inlineAudioRecorder = null;
let inlineAudioQuestion = null;

function closeInlineAudioRecorder() {
  inlineAudioRecorder?.close();
  inlineAudioQuestion = null;
}

function openInlineAudioRecorder(event) {
  event?.stopPropagation();
  if (!isAdmin || TRIAL_MODE || !quiz[current] || quiz[current].question_en || !window.MagicQuizAudioRecorder) return;
  if (QUIZBANK_MODE && (quizAudioAdminTools?.classList.contains("hidden") || quizAudioAdd?.dataset.hasAudio === "true")) return;
  if (!inlineAudioRecorder) {
    const quizAudioRecorder = quizRecorderTemplate.content.firstElementChild.cloneNode(true);
    quizRecorderTemplate.after(quizAudioRecorder);
    inlineAudioRecorder = window.MagicQuizAudioRecorder.create({
      root: quizAudioRecorder,
      ...(QUIZBANK_MODE ? { maxBytes: 3 * 1024 * 1024 } : {}),
      save: saveInlineAudioRecording,
      isCurrent: question => isAdmin && !TRIAL_MODE && question === quiz[current],
      returnFocus: () => quizAudioAdd,
      onSaved: (_result, { question }) => {
        inlineAudioQuestion = null;
        invalidateSharedAudioAvailability(question);
        updateSharedAudioAvailability(question);
        showAudioUnavailableToast("Spiegazione audio salvata");
        quizAudioAdd?.focus({ preventScroll: true });
      }
    });
  }
  sharedAudio.pause();
  audioFocus?.cancelAll();
  inlineAudioQuestion = quiz[current];
  inlineAudioRecorder.open({ trigger: quizAudioAdd, question: inlineAudioQuestion });
}

function blobAsAudioDataUrl(blob, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const reader = new FileReader();
    const cleanup = () => signal?.removeEventListener("abort", abort);
    const abort = () => {
      cleanup();
      reader.abort();
      reject(signal.reason || new DOMException("Cancelled", "AbortError"));
    };
    reader.onload = () => { cleanup(); resolve(String(reader.result || "")); };
    reader.onerror = () => { cleanup(); reject(reader.error || new Error("audio_read_failed")); };
    signal?.addEventListener("abort", abort, { once: true });
    reader.readAsDataURL(blob);
  });
}

async function quizAudioAdminApi(action, question, extra = {}, { signal } = {}) {
  signal?.throwIfAborted();
  if (QUIZBANK_MODE && action !== "saveQuizAudio") throw new Error("quizbank_audio_action_unavailable");
  const response = await fetchQuizBankResource(QUIZ_API, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      ...(getQuizAccessToken() ? { Authorization: `Bearer ${getQuizAccessToken()}` } : {})
    },
    body: JSON.stringify({
      action,
      phone: getQuizPhone(),
      deviceId: getQuizDeviceId(),
      questionId: question?.id ?? "",
      question: String(question?.question || ""),
      figure: QuizAudioIdentity.normalizeFigure(question?.figure ?? ""),
      quizAudioIdentityVersion: QuizAudioIdentity.VERSION,
      audioIdentityToken: question?.audioIdentityToken || "",
      ...extra
    })
  });
  const data = await response.json().catch(() => ({}));
  signal?.throwIfAborted();
  if (!response.ok) {
    if (QUIZBANK_MODE && response.status === 409) {
      if (data?.error === "quiz_audio_already_exists") {
        invalidateSharedAudioAvailability(question); updateSharedAudioAvailability(question);
      }
      throw Object.assign(new Error("Esiste già una spiegazione o è necessaria una verifica. Nessun audio è stato sostituito."), { retryable: false });
    }
    throw new Error(data?.error || `quiz_audio_${response.status}`);
  }
  return data;
}

async function saveInlineAudioRecording({ blob, mimeType, durationMs }, signal) {
  signal.throwIfAborted();
  const question = inlineAudioQuestion;
  if (!isAdmin || TRIAL_MODE || !question || question !== quiz[current]) {
    throw Object.assign(new Error("Registrazione non più disponibile."), { retryable: false });
  }
  if (QUIZBANK_MODE) {
    if (blob.size > 3 * 1024 * 1024) throw Object.assign(new Error("Registrazione troppo grande. Registra un audio più breve."), { retryable: false });
    const audioBase64 = await blobAsAudioDataUrl(blob, signal);
    signal.throwIfAborted();
    if (question !== quiz[current] || !isAdmin) throw Object.assign(new Error("Registrazione non più disponibile."), { retryable: false });
    return quizAudioAdminApi("saveQuizAudio", question, { audioBase64, audioMimeType: mimeType, audioDurationMs: durationMs }, { signal });
  }
  const created = await quizAudioAdminApi("createQuizAudioUpload", question,
    { audioMimeType: mimeType }, { signal });
  signal.throwIfAborted();
  try {
    const upload = await fetch(created.uploadUrl, {
      method: "PUT",
      signal,
      headers: { "Content-Type": String(created.uploadContentType || mimeType) },
      body: blob
    });
    signal.throwIfAborted();
    if (!upload.ok) throw new Error(`r2_upload_${upload.status}`);
    return await quizAudioAdminApi("confirmQuizAudioUpload", question,
      { audioDurationMs: durationMs }, { signal });
  } catch (error) {
    // Preserve the existing single fallback, but never continue an obsolete save.
    signal.throwIfAborted();
    if (error?.name === "AbortError") throw error;
    const audioBase64 = await blobAsAudioDataUrl(blob, signal);
    signal.throwIfAborted();
    return quizAudioAdminApi("saveQuizAudio", question, {
      audioBase64, audioMimeType: mimeType, audioDurationMs: durationMs
    }, { signal });
  }
}

quizAudioAdd?.addEventListener("click", event => {
  event.stopPropagation();
  if (quizAudioAdd.dataset.hasAudio !== "true") {
    openInlineAudioRecorder(event);
    return;
  }
  if (QUIZBANK_MODE) return;
  const willOpen = quizAudioEditMenu?.classList.contains("hidden");
  quizAudioEditMenu?.classList.toggle("hidden", !willOpen);
  quizAudioAdd.setAttribute("aria-expanded", String(willOpen));
});
quizAudioRerecord?.addEventListener("click", event => {
  event.stopPropagation();
  quizAudioEditMenu?.classList.add("hidden");
  quizAudioAdd?.setAttribute("aria-expanded", "false");
  openInlineAudioRecorder(event);
});
quizAudioDelete?.addEventListener("click", async event => {
  event.stopPropagation();
  const question = quiz[current];
  quizAudioEditMenu?.classList.add("hidden");
  quizAudioAdd?.setAttribute("aria-expanded", "false");
  const accepted = await showConfirm(
    "Eliminare la spiegazione?",
    "L'audio di questa domanda verrà eliminato.",
    "Elimina",
    "Annulla"
  );
  if (!accepted) return;
  try {
    await quizAudioAdminApi("deleteQuizAudio", question);
    invalidateSharedAudioAvailability(question);
    sharedAudioAvailabilityCache.set(sharedAudioAvailabilityKey(question), { available: false });
    resetSharedAudioPlayer();
    updateQuizAudioAdminTool(false);
    showAudioUnavailableToast("Spiegazione audio eliminata");
  } catch (error) {
    await showMessage("Eliminazione non riuscita", error.message || "Riprova.");
  }
});

document.addEventListener("click", event => {
  if (!quizAudioAdminTools?.contains(event.target)) {
    quizAudioEditMenu?.classList.add("hidden");
    quizAudioAdd?.setAttribute("aria-expanded", "false");
  }
});

let _audioToastTimer = null;

function showAudioUnavailableToast(message = "Audio non disponibile") {
  const toast = document.getElementById("audio-toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(_audioToastTimer);
  _audioToastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2800);
}

const MAX_INLINE_TTS_BYTES = 3 * 1024 * 1024;

function audioUrlFromBase64(value, mimeType = "audio/mpeg") {
  const encoded = String(value || "").replace(/^data:[^,]+,/, "");
  if (!encoded || encoded.length > Math.ceil(MAX_INLINE_TTS_BYTES * 4 / 3) + 16) {
    throw new Error("audio_payload_too_large");
  }
  const binary = atob(encoded);
  if (binary.length > MAX_INLINE_TTS_BYTES) throw new Error("audio_payload_too_large");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

function cancelQuizTtsRequest(kind) {
  const request = kind === "it" ? italianTtsRequest : bengaliTtsRequest;
  request?.controller.abort();
  if (kind === "it") italianTtsRequest = null;
  else bengaliTtsRequest = null;
}

function disposeGeneratedAudio(player, objectUrl) {
  if (player) {
    player.pause();
    player.removeAttribute("src");
    player.load();
  }
  if (objectUrl) URL.revokeObjectURL(objectUrl);
}

function clearQuizTtsPlayback(kind) {
  if (kind === "it") {
    window.MagicQuizEnglish?.stop(italianAudioBtn);
    italianAudioId += 1;
    cancelQuizTtsRequest("it");
    disposeGeneratedAudio(googleItalianAudio, googleItalianAudioUrl);
    googleItalianAudio = null;
    googleItalianAudioUrl = "";
    isTtsPlaying = false;
    italianAudioFocusToken = null;
    italianAudioBtn?.classList.remove("is-playing", "is-loading");
    italianAudioBtn?.removeAttribute("aria-busy");
    return;
  }

  window.MagicQuizEnglish?.stop(banglaAudioBtn);
  banglaAudioId += 1;
  cancelQuizTtsRequest("bn");
  disposeGeneratedAudio(googleTTSAudio, googleTTSAudioUrl);
  googleTTSAudio = null;
  googleTTSAudioUrl = "";
  isBengaliPlaying = false;
  bengaliAudioFocusToken = null;
  banglaAudioBtn?.classList.remove("is-playing", "is-loading");
  banglaAudioBtn?.removeAttribute("aria-busy");
}

function beginQuizTtsFocus(kind, key) {
  cancelPendingQuizExplanationAudio({ preserveStartedPlayback: Boolean(audioFocus) });
  if (!audioFocus) {
    stopAllAudio();
    const fallbackToken = Object.freeze({ id: `${kind}-${Date.now()}`, key });
    if (kind === "it") italianAudioFocusToken = fallbackToken;
    else bengaliAudioFocusToken = fallbackToken;
    return fallbackToken;
  }

  const token = audioFocus.beginTransient({
    key,
    stop: () => clearQuizTtsPlayback(kind)
  });
  if (kind === "it") italianAudioFocusToken = token;
  else bengaliAudioFocusToken = token;
  return token;
}

function isCurrentQuizTts(kind, token, requestId) {
  const localToken = kind === "it" ? italianAudioFocusToken : bengaliAudioFocusToken;
  const localRequestId = kind === "it" ? italianAudioId : banglaAudioId;
  return localToken === token
    && localRequestId === requestId
    && (!audioFocus || audioFocus.isCurrent(token));
}

function completeQuizTts(kind, token, requestId, { resume = true } = {}) {
  if (!isCurrentQuizTts(kind, token, requestId)) return false;
  clearQuizTtsPlayback(kind);
  if (audioFocus) void audioFocus.completeTransient(token, { resume });
  return true;
}

function cancelQuizTts(kind, { resume = false, reason = "manual" } = {}) {
  const token = kind === "it" ? italianAudioFocusToken : bengaliAudioFocusToken;
  if (token && audioFocus?.isCurrent(token)) {
    void audioFocus.cancelTransient(token, { resume, reason });
    return;
  }
  clearQuizTtsPlayback(kind);
}

function stopAllAudio() {
  cancelPendingQuizExplanationAudio();
  audioFocus?.cancelAll();
  clearQuizTtsPlayback("it");
  clearQuizTtsPlayback("bn");
  window.stopQuizHelpAudio?.();
  sharedAudio.pause();
  reviewAudio.pause();
  setSharedAudioPlaying(false);
  italianAudioBtn?.classList.remove("is-playing", "is-loading");
  banglaAudioBtn?.classList.remove("is-playing", "is-loading");
}

function hasTrialAudioPreview(question = quiz[current]) {
  return !TRIAL_MODE || question?.trialAudioPreview === true;
}

function openTrialAudioOffer(language = "Audio") {
  window.location.href = quizDestination(`${TRIAL_HOME_ROUTE}&feature=${encodeURIComponent(`${language} completo`)}`);
}

function updateTrialAudioButtons(question) {
  if (!TRIAL_MODE) return;
  const available = hasTrialAudioPreview(question);
  [italianAudioBtn, banglaAudioBtn].forEach(button => {
    button?.classList.toggle("is-trial-preview", available);
    button?.classList.toggle("is-trial-locked", !available);
  });
  italianAudioBtn?.setAttribute("aria-label", available ? "Ascolta l’anteprima in italiano" : "Audio italiano Premium");
  banglaAudioBtn?.setAttribute("aria-label", available ? "Ascolta l’anteprima in Bengali" : "Audio Bengali Premium");
}

async function fetchItalianAudio(text, cacheKey, questionId, audioIdentityToken = "") {
  if (QUIZBANK_MODE) cacheKey += `:${audioIdentityToken}`;
  const cached = italianAudioCache.get(cacheKey);
  if (cached) return cached;
  if (italianTtsRequest?.key === cacheKey) return italianTtsRequest.promise;
  cancelQuizTtsRequest("it");

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);
  const request = { key: cacheKey, controller, promise: null };
  request.promise = (async () => {
    try {
      const res = await fetchQuizJson(
        buildQuizApiUrl("getItalianAudio", { text, questionId: String(questionId || ""), ...(QUIZBANK_MODE ? { audioIdentityToken } : {}) }),
        { signal: controller.signal }
      );
      const data = res;
      if (!data.audio) throw new Error(data.error || "no audio in response");
      italianAudioCache.set(cacheKey, data);
      return data;
    } finally {
      clearTimeout(timeoutId);
    }
  })().finally(() => {
    if (italianTtsRequest === request) italianTtsRequest = null;
  });
  italianTtsRequest = request;
  return request.promise;
}

async function speakItalian() {
  if (!quiz.length) return;
  const q = quiz[current];
  if (!q || !q.question) return;
  if (!hasTrialAudioPreview(q)) {
    openTrialAudioOffer("Audio italiano");
    return;
  }

  if (italianAudioFocusToken || isTtsPlaying) {
    cancelQuizTts("it", { resume: false, reason: "manual" });
    return;
  }

  const cacheKey = String(q.id || current) + "_it";
  const identityKey = QUIZBANK_MODE ? `${cacheKey}:${q.audioIdentityToken || ""}` : cacheKey;
  const focusToken = beginQuizTtsFocus("it", `quiz-question-it:${cacheKey}`);
  const myId = ++italianAudioId;
  if (q.question_en && !TRIAL_MODE && window.MagicQuizEnglish) {
    return window.MagicQuizEnglish.speak(q,italianAudioBtn,resume =>
      completeQuizTts("it",focusToken,myId,{resume}));
  }
  italianAudioBtn?.classList.add("is-loading");
  italianAudioBtn?.setAttribute("aria-busy", "true");

  try {
    const data = italianAudioCache.get(identityKey) || await fetchItalianAudio(q.question, cacheKey, q.id, q.audioIdentityToken || "");
    if (!isCurrentQuizTts("it", focusToken, myId)) return;
    italianAudioBtn?.classList.remove("is-loading");
    italianAudioBtn?.removeAttribute("aria-busy");

    const blobUrl = audioUrlFromBase64(data.audio);

    const audio = new Audio(blobUrl);
    googleItalianAudio = audio;
    googleItalianAudioUrl = blobUrl;
    isTtsPlaying = true;
    italianAudioBtn?.classList.add("is-playing");

    const done = () => {
      completeQuizTts("it", focusToken, myId, { resume: true });
    };

    audio.onended = done;
    audio.onerror = () => {
      if (completeQuizTts("it", focusToken, myId, { resume: true })) showAudioUnavailableToast();
    };
    await audio.play();
  } catch (error) {
    if (error?.speechUnavailable && isCurrentQuizTts("it", focusToken, myId) &&
        window.MagicQuizEnglish?.speakOffline?.(error,"it",q.question,italianAudioBtn,ok => {
          if (completeQuizTts("it",focusToken,myId) && !ok) showAudioUnavailableToast();
        })) return;
    if (!completeQuizTts("it", focusToken, myId, { resume: true })) return;
    if (error?.message === "quizbank_content_changed_refresh_required") return;
    showAudioUnavailableToast(error?.name === "NotAllowedError"
      ? "Audio pronto. Tocca di nuovo per ascoltare."
      : "L’audio italiano non si è caricato. Riprova.");
  }
}

// Prefers the synchronized TMM Books/All Books text and uses the protected
// automatic translator only when no catalog translation exists.
// Returns { audio: base64_mp3, translation: bengaliText }.
async function fetchBengaliAudio(question, cacheKey, options = {}) {
  if (QUIZBANK_MODE) cacheKey += `:${question?.audioIdentityToken || ""}`;
  const cached = bengaliAudioCache.get(cacheKey);
  if (cached) return cached;
  const requestKey = `${cacheKey}:${options.requireAudio === false ? "translation" : "audio"}`;
  if (bengaliTtsRequest?.key === requestKey) return bengaliTtsRequest.promise;
  cancelQuizTtsRequest("bn");

  const controller = new AbortController();
  const timeoutId  = setTimeout(() => controller.abort(), 15000);

  const request = { key: requestKey, controller, promise: null };
  request.promise = (async () => {
    try {
      const questionId = String(question?.id || "");
      let synchronizedTranslation = "";
      if (options.skipRuntimeLookup !== true) {
        try {
          const runtime = await window.QuizHelpRuntimeV3?.load?.();
          const resolved = runtime?.resolver?.resolve(question);
          const candidate = String(
            resolved?.questionBnStandard || resolved?.questionBnEasy || resolved?.questionBn || ""
          ).trim();
          if ([...candidate].some(character => {
            const codePoint = character.codePointAt(0);
            return codePoint >= 0x0980 && codePoint <= 0x09ff;
          })) synchronizedTranslation = candidate;
        } catch (_) {}
      }

      if (!synchronizedTranslation) {
        const catalogCandidate = String(question?.question_bd || question?.questionBD || "").trim();
        if ([...catalogCandidate].some(character => {
          const codePoint = character.codePointAt(0);
          return codePoint >= 0x0980 && codePoint <= 0x09ff;
        })) synchronizedTranslation = catalogCandidate;
      }

      const automaticBackup = !synchronizedTranslation;
      const res = await fetchQuizJson(
        buildQuizApiUrl(automaticBackup ? "getBengaliAudio" : "getTTS", {
          text: automaticBackup ? String(question?.question || "") : synchronizedTranslation,
          questionId,
          ...(QUIZBANK_MODE ? { audioIdentityToken: question?.audioIdentityToken || "" } : {})
        }),
        { signal: controller.signal }
      );
      const translatedText = automaticBackup
        ? String(res?.translation || "").trim()
        : synchronizedTranslation;
      if (![...translatedText].some(character => {
        const codePoint = character.codePointAt(0);
        return codePoint >= 0x0980 && codePoint <= 0x09ff;
      })) throw new Error("translation_not_available");
      const data = {
        ...res,
        translation: translatedText,
        translationSource: String(
          res?.translationSource || (automaticBackup ? "automatic" : "tmm_books")
        )
      };
      if (!data.audio && options.requireAudio !== false) throw new Error(data.error || "no audio in response");
      if (data.audio) bengaliAudioCache.set(cacheKey, data);
      return data;
    } finally {
      clearTimeout(timeoutId);
    }
  })().finally(() => {
    if (bengaliTtsRequest === request) bengaliTtsRequest = null;
  });
  bengaliTtsRequest = request;
  return request.promise;
}

// Bengali TTS — single reliable path via GAS proxy.
// The server receives only the synchronized Bengali text and generates its audio.
// banglaAudioId guards stale async callbacks after navigation.
function playBanglaAudio() {
  if (!quiz.length) return;
  const q = quiz[current];
  if (!q || !q.question) return;
  if (!hasTrialAudioPreview(q)) {
    openTrialAudioOffer("Audio Bengali");
    return;
  }

  if (bengaliAudioFocusToken || isBengaliPlaying) {
    cancelQuizTts("bn", { resume: false, reason: "manual" });
    return;
  }

  const cacheKey = String(q.id || current) + "_bn";
  const focusToken = beginQuizTtsFocus("bn", `quiz-question-bn:${cacheKey}`);
  const myId = ++banglaAudioId;
  banglaAudioBtn?.classList.add("is-loading");
  banglaAudioBtn?.setAttribute("aria-busy", "true");

  fetchBengaliAudio(q, cacheKey)
    .then(data => {
      if (!isCurrentQuizTts("bn", focusToken, myId)) return;
      banglaAudioBtn?.classList.remove("is-loading");
      banglaAudioBtn?.removeAttribute("aria-busy");

      const blobUrl = audioUrlFromBase64(data.audio);

      const audio = new Audio(blobUrl);
      googleTTSAudio = audio;
      googleTTSAudioUrl = blobUrl;
      isBengaliPlaying = true;
      banglaAudioBtn?.classList.add("is-playing");

      const done = () => {
        completeQuizTts("bn", focusToken, myId, { resume: true });
      };

      audio.onended = done;
      audio.onerror = () => {
        if (completeQuizTts("bn", focusToken, myId, { resume: true })) showAudioUnavailableToast();
      };
      audio.play().catch(() => {
        if (completeQuizTts("bn", focusToken, myId, { resume: true })) showAudioUnavailableToast();
      });
    })
    .catch(err => {
      if (!isCurrentQuizTts("bn", focusToken, myId)) return;
      if (err?.speechUnavailable && window.MagicQuizEnglish?.speakOffline?.(err,"bn",err.spokenText,banglaAudioBtn,ok => {
        if (completeQuizTts("bn",focusToken,myId) && !ok) showAudioUnavailableToast();
      })) return;
      if (completeQuizTts("bn", focusToken, myId, { resume: true })) {
        if (err.message !== "quizbank_content_changed_refresh_required") showAudioUnavailableToast("Audio bangla non disponibile");
      }
    });
}

/***********************
 * IMAGE LOADER
 ***********************/

function getExplanationValue(question) {
  return explanationFigures.has(getNormalizedFigureKey(question)) ? "0" : null;
}

function getNormalizedFigureKey(question) {
  const figure = getFigureKey(question).normalize("NFKC").toLowerCase();
  const clean = figure.split(/[?#]/, 1)[0].replace(/\\/g, "/");
  const basename = clean.split("/").pop() || clean;
  const match = basename.match(/^(?:fig[\s_-]*)?0*(\d+)(?:\.[a-z0-9]+)?$/i);
  return match ? `fig${Number(match[1])}` : basename.replace(/\.[a-z0-9]+$/i, "");
}

let explanationFiguresExpiresAt = 0;
let explanationFiles = Object.create(null);
let explanationFiguresComplete = false;
let explanationFigures = readCachedExplanationFigures();
let explanationFiguresRequest = null;
let explanationFiguresController = null;
let explanationFiguresRetryAt = 0;
let explanationChecksSuspended = false;
const explanationFigureChecks = new Map();
const explanationProbeCache = new Map();

function cancelExplanationProbes() {
  for (const check of explanationFigureChecks.values()) check.controller.abort();
  explanationFigureChecks.clear();
}

// Installed once per document, not per question or popup.
window.addEventListener("magicbook:quiz-question-change", cancelExplanationProbes);
window.addEventListener("pagehide", () => {
  explanationChecksSuspended = true;
  explanationFiguresController?.abort();
  cancelExplanationProbes();
});
window.addEventListener("pageshow", event => {
  explanationChecksSuspended = false;
  if (event.persisted && quiz[current]) updateExplanationButton(quiz[current]);
});

function validExplanationFile(figure, entry) {
  const match = typeof entry?.file === "string" && entry.file.match(/^(fig[1-9]\d*)(?:_[01])?\.(webp|png|jpg|jpeg)$/);
  return match && match[1] === figure ? entry : null;
}

function readCachedExplanationFigures() {
  try {
    const cached = JSON.parse(localStorage.getItem(EXPLANATION_FIGURES_CACHE_KEY) || "null");
    const age = Date.now() - Number(cached?.savedAt);
    if (typeof cached?.complete === "boolean" && age >= 0 && age < EXPLANATION_AVAILABILITY_TTL_MS
      && Array.isArray(cached.figures) && cached.figures.every(value => /^fig\d+$/.test(value))) {
      explanationFiguresExpiresAt = Number(cached.savedAt) + EXPLANATION_AVAILABILITY_TTL_MS;
      explanationFiguresComplete = cached.complete;
      explanationFiles = Object.assign(Object.create(null), cached.files);
      return new Set(cached.figures);
    }
  } catch (_) {}
  return new Set();
}

async function refreshExplanationFigures() {
  if (QUIZBANK_MODE || TRIAL_MODE || explanationChecksSuspended || explanationFiguresExpiresAt > Date.now()) return explanationFigures;
  if (explanationFiguresRequest) return explanationFiguresRequest;
  if (explanationFiguresRetryAt > Date.now()) return explanationFigures;
  const controller = new AbortController();
  explanationFiguresController = controller;
  const timeout = setTimeout(() => controller.abort(), 8_000);
  const request = (async () => {
    try {
      const data = await fetchQuizJson(buildQuizApiUrl("getExplanationFigures"), { signal: controller.signal });
      if (!Array.isArray(data?.figures) || !data.figures.every(value => /^fig\d+$/.test(value))) {
        throw new Error("invalid_explanation_listing");
      }
      if (controller.signal.aborted) return explanationFigures;
      explanationFigures = new Set(data.figures);
      explanationFiguresComplete = data.complete === true;
      explanationFiles = Object.assign(Object.create(null), data.files);
      // Reusing a server-side snapshot must not restart its five-minute lifetime.
      const remaining = Number.isFinite(data.maxAgeMs)
        ? Math.max(0, Math.min(data.maxAgeMs, EXPLANATION_AVAILABILITY_TTL_MS))
        : EXPLANATION_AVAILABILITY_TTL_MS;
      const savedAt = Date.now() - (EXPLANATION_AVAILABILITY_TTL_MS - remaining);
      explanationFiguresExpiresAt = savedAt + EXPLANATION_AVAILABILITY_TTL_MS;
      explanationFiguresRetryAt = 0;
      explanationProbeCache.clear();
      try {
        localStorage.setItem(EXPLANATION_FIGURES_CACHE_KEY, JSON.stringify({
          figures: [...explanationFigures], savedAt, complete: explanationFiguresComplete, files: explanationFiles
        }));
      } catch (_) {}
    } catch (_) {
      // Optional help availability must not retry on every render/navigation.
      // fetchQuizJson still handles authentication failures centrally.
      if (!explanationChecksSuspended) explanationFiguresRetryAt = Date.now() + 30_000;
    } finally {
      clearTimeout(timeout);
      if (explanationFiguresController === controller) explanationFiguresController = null;
    }
    return explanationFigures;
  })().finally(() => {
    if (explanationFiguresRequest === request) explanationFiguresRequest = null;
  });
  explanationFiguresRequest = request;
  return request;
}

async function checkExplanationFigure(figureKey) {
  if (!/^fig\d+$/.test(figureKey) || explanationChecksSuspended) return false;
  if (explanationFigures.has(figureKey)) return true;
  if (explanationFiguresComplete && explanationFiguresExpiresAt > Date.now()) return false;
  for (const [key, entry] of explanationProbeCache) {
    if (entry.expiresAt <= Date.now()) explanationProbeCache.delete(key);
  }
  if (explanationProbeCache.has(figureKey)) return explanationProbeCache.get(figureKey).available;
  if (explanationFigureChecks.has(figureKey)) return explanationFigureChecks.get(figureKey).promise;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  const check = (async () => {
    let available = false;
    let ttl = 60_000;
    try {
      const response = await fetch(`/api/asset?kind=explanationLookup&figure=${figureKey}`, { signal: controller.signal });
      const result = response.ok && await response.json();
      if (controller.signal.aborted) return false;
      if (result?.figure !== figureKey) throw new Error("invalid_figure");
      if (result.file !== null) {
        const entry = validExplanationFile(figureKey, result.file);
        if (!entry) throw new Error("invalid_file");
        explanationFiles[figureKey] = entry;
        explanationFigures.add(figureKey);
        available = true;
      }
    } catch (_) {
      ttl = 10_000;
    }
    if (!controller.signal.aborted) {
      if (explanationProbeCache.size >= 64) explanationProbeCache.delete(explanationProbeCache.keys().next().value);
      explanationProbeCache.set(figureKey, { available, expiresAt: Date.now() + ttl });
    }
    return available;
  })().finally(() => {
    clearTimeout(timeout);
    if (explanationFigureChecks.get(figureKey)?.controller === controller) explanationFigureChecks.delete(figureKey);
  });
  explanationFigureChecks.set(figureKey, { promise: check, controller });
  return check;
}

function checkCurrentExplanationFigure(question) {
  const figureKey = getNormalizedFigureKey(question);
  if (!figureKey || explanationFigures.has(figureKey)) return;
  void refreshExplanationFigures().then(async () => {
    if (explanationChecksSuspended || quizAccessErrorHandled || getNormalizedFigureKey(quiz[current]) !== figureKey) return;
    const available = await checkExplanationFigure(figureKey);
    if (!explanationChecksSuspended && available && getNormalizedFigureKey(quiz[current]) === figureKey) {
      updateExplanationButton(quiz[current]);
    }
  });
}

function getFigureKey(question) {
  const figure = String(question?.figure ?? "").trim();
  const normalized = figure.toLowerCase();
  if (!figure || ["0", "false", "null", "undefined"].includes(normalized)) return "";
  return figure;
}

function updateExplanationButton(question) {
  if (QUIZBANK_MODE) { explanationButton?.classList.add("hidden"); return; }
  if (!explanationButton) return;
  const available = getExplanationValue(question) !== null && Boolean(getFigureKey(question));
  explanationButton.classList.toggle("hidden", !available);
  explanationButton.disabled = !available;
  if (!available && explanationModal && !explanationModal.classList.contains("hidden")) {
    closeExplanation();
  }
  if (!available) checkCurrentExplanationFigure(question);
}

function closeExplanation() {
  explanationLoadId += 1;
  explanationModal?.classList.add("hidden");
  explanationModal?.setAttribute("aria-hidden", "true");
  explanationImage?.classList.add("hidden");
  explanationImage?.removeAttribute("src");
  document.body.classList.remove("modal-open");
}

function loadExplanationCandidate(sources, index, loadId) {
  if (!explanationImage || loadId !== explanationLoadId) return;
  if (index >= sources.length) {
    explanationLoading?.classList.add("hidden");
    explanationError?.classList.remove("hidden");
    return;
  }

  explanationImage.onload = () => {
    if (loadId !== explanationLoadId) return;
    explanationLoading?.classList.add("hidden");
    explanationImage.classList.remove("hidden");
  };
  explanationImage.onerror = () => loadExplanationCandidate(sources, index + 1, loadId);
  explanationImage.src = sources[index];
}

function openExplanation() {
  const question = quiz[current];
  const explanationValue = getExplanationValue(question);
  const figure = getFigureKey(question);
  if (!explanationModal || explanationValue === null || !figure) return;

  const loadId = ++explanationLoadId;
  const key = getNormalizedFigureKey(question);
  const entry = validExplanationFile(key, explanationFiles[key]);
  const sources = entry ? [buildAssetUrl({ kind: "explanation", figure: key, value: "0",
    ext: entry.file.split(".").pop(), file: entry.file, v: String(Number(entry.version) || 0) })] : [];
  // Only an explicit open may need the legacy paths (old index or replaced image).
  sources.push(...EXPLANATION_EXTENSIONS.map(extension => buildExplanationImageUrl(figure, explanationValue, extension)));

  explanationImage?.classList.add("hidden");
  explanationError?.classList.add("hidden");
  explanationLoading?.classList.remove("hidden");
  explanationModal.classList.remove("hidden");
  explanationModal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
  loadExplanationCandidate(sources, 0, loadId);
}

document.getElementById("figure-retry")?.addEventListener("click", () => loadQuizImage(quiz[current]));
function loadQuizImage(q) {
  const img        = document.getElementById("figure");
  const figureWrap = document.getElementById("figure-wrap");
  const skeleton   = document.getElementById("img-skeleton");
  if (!img || !figureWrap) return;
  figureWrap.querySelectorAll(".quizbank-figure-note").forEach(note => note.remove());
  img.alt = "Figura della domanda";
  img.hidden = false;
  if (QUIZBANK_MODE) img.style.transform = "";

  // Instantly hide any previous image and detach stale handlers.
  // A short cancellable dwell avoids hitting the image endpoint when the user
  // is only moving rapidly across questions.
  if (quizImageRequestTimer) window.clearTimeout(quizImageRequestTimer);
  quizImageRequestTimer = 0;
  const requestId = ++quizImageRequestId;
  img.classList.remove("img-ready");
  img.onload  = null;
  img.onerror = null;
  img.removeAttribute("src");

  const figVal   = String(q.figure ?? "").trim().toLowerCase();
  const noFigure = figVal === "" || figVal === "0" || figVal === "false" ||
                   figVal === "null" || figVal === "undefined";
  figureWrap.classList.toggle("figure-pair", getNormalizedFigureKey(q) === "fig971");

  document.getElementById("figure-error")?.classList.add("hidden");
  if (noFigure) {
    figureWrap.classList.add("hidden");
    skeleton?.classList.add("hidden");
    return;
  }

  figureWrap.classList.remove("hidden");
  skeleton?.classList.remove("hidden");
  if (QUIZBANK_MODE && !noFigure) {
    quizImageRequestTimer = window.setTimeout(() => {
      quizImageRequestTimer = 0;
      if (requestId !== quizImageRequestId) return;
      loadQuizBankFigure(img, q, () => { skeleton?.classList.add("hidden"); img.classList.add("img-ready"); }, () => requestId === quizImageRequestId);
    }, QUIZ_IMAGE_REQUEST_DELAY_MS);
    return;
  }

  const requestedSource = buildFigureImageUrl(q.figure);
  img.onload = () => {
    if (requestId !== quizImageRequestId) return;
    loadedQuizFigures.add(requestedSource);
    skeleton?.classList.add("hidden");
    img.classList.add("img-ready");
  };
  img.onerror = () => {
    if (requestId !== quizImageRequestId) return;
    skeleton?.classList.add("hidden");
    img.hidden = true;
    document.getElementById("figure-error")?.classList.remove("hidden");
  };
  const startRequest = () => {
    if (requestId !== quizImageRequestId) return;
    quizImageRequestTimer = 0;
    img.src = requestedSource;
  };
  if (loadedQuizFigures.has(requestedSource)) startRequest();
  else quizImageRequestTimer = window.setTimeout(startRequest, QUIZ_IMAGE_REQUEST_DELAY_MS);
}

let loadingPreview;
function showLoading(message = "Caricamento...") {
  // Hand slow requests to the existing animation and quiz retry dialog.
  clearTimeout(loadingPreview);
  loadingPreview = setTimeout(() => window.MagicPaint?.done(), 700);
  window.dispatchEvent(new Event("magicbook:quiz-help-close"));
  loadingText.innerText = message;
  loadingOverlay.classList.remove("hidden");
  loadingOverlay.setAttribute("aria-hidden", "false");
  loadingOverlay.setAttribute("aria-busy", "true");
  document.body.classList.add("loading-open");
  startQuizLoadingFigures();
}

function hideLoading() {
  clearTimeout(loadingPreview);
  window.MagicPaint?.done();
  stopQuizLoadingFigures();
  loadingOverlay.classList.add("hidden");
  loadingOverlay.setAttribute("aria-hidden", "true");
  loadingOverlay.setAttribute("aria-busy", "false");
  document.body.classList.remove("loading-open");
}

function returnToBook() {
  resetQuizTheory(); clearQuizTheoryButtons();
  window.location.href = quizDestination(TRIAL_MODE ? TRIAL_HOME_ROUTE : HOME_ROUTE);
}

function rifaiScheda() {
  if (QUIZBANK_MODE || quizMode === "exam80" || quizMode === "exam30") {
    stopAllAudio();
    current = 0;
    isFinishing = false;
    loadQuiz();
    return;
  }

  if (!lastQuizSet || !lastQuizSet.length) {
    returnToBook();
    return;
  }

  stopAllAudio();
  quiz    = lastQuizSet.slice();
  answers = quiz.map(q => ({ id: q.id, answer: null }));
  current = 0;
  isFinishing = false;

  promptCorrectionMode();
}

function promptCorrectionMode() {
  current = 0;
  clearInterval(timerInterval);
  window.dispatchEvent(new Event("magicbook:quiz-help-close"));
  buildProgressBar();
  window.QuizWorkspace.choose({
    count: quiz.length,
    canCheck: !TRIAL_MODE && Boolean(quizSessionToken),
    start() {
      beginLearningQuizSession();
      showQuestion();
      startTimer();
    }
  });
}

// LOAD QUIZ
async function loadQuiz() {
  resetQuizTheory(); clearQuizTheoryButtons();
  showLoading("Caricamento quiz...");
  let recoveryAction = null;

  try {
    const routeInfo = getQuizRouteInfo();
    const chapters = routeInfo.chapters || "";
    if (QUIZBANK_MODE && !QUIZBANK_VALID_SHEET) throw new Error("quizbank_invalid_sheet");
    if (TRIAL_MODE && !TRIAL_ALLOWED_CHAPTERS.has(chapters)) throw new Error("trial_chapter_forbidden");
    quizMode = getRequestedQuizMode();
    syncNativeQuizSection();
    const practiceScope = {};
    if (studyPractice) {
      for (const key of ["topic", "topics"]) {
        if (studySelectionParams.has(key)) practiceScope[key] = studySelectionParams.get(key);
      }
    }
    const url = buildQuizApiUrl("getQuiz", { chapters, ...practiceScope, mode: studyPractice ? "allstudy" : ALL_QUIZ_MODE ? "allquiz" : quizMode === "default" ? "" : quizMode });
    const data = await fetchQuizJson(url, { cache: "no-store" });

    if (data.accessToken && data.accessTokenExpiresAt) {
      saveQuizAccessToken(data.accessToken, data.accessTokenExpiresAt);
    }

    isAdmin = QUIZBANK_MODE ? data.canUploadAudio === true : data.isAdmin === true;
    // The server can allow hints without granting audio editing or changing the timer.
    canSeeAnswerHints = !TRIAL_MODE && (isAdmin || data.canSeeAnswerHints === true) && quizBankIdentityMatches();
    prepareQuizDisplay(data);
    console.log("[quiz] admin mode", isAdmin ? "enabled" : "disabled");
    quizSessionToken = data.quizSessionToken || "";
    quizSessionTokenExpiresAt = data.quizSessionTokenExpiresAt || 0;
    if (TRIAL_MODE) {
      quizSessionToken = data.trialToken || "";
      quizSessionTokenExpiresAt = data.trialTokenExpiresAt || 0;
    }
    quizDurationMinutes = Number(data.timerMinutes) || getQuizModeConfig(quizMode).timerMinutes;
    if (!Array.isArray(data.quiz)) {
      throw new Error("invalid_quiz_response");
    }
    if (QUIZBANK_MODE) {
      if (data.quiz.length !== 30 || !/^[a-f0-9]{64}$/.test(data.quizbankRevision || "") || data.quiz.some((q, i) => q.id !== `qb_s${String(Number(chapters)).padStart(2, "0")}_q${String(i + 1).padStart(2, "0")}`)) throw new Error("invalid_quiz_response");
      quizbankRevision = data.quizbankRevision;
    }
    quiz = data.quiz;
    if (!TRIAL_MODE) window.MagicQuizEnglish?.bind(quiz);
    if (!TRIAL_MODE) window.MagicQuizVideo?.applySheetIndex?.(quiz, data.missingVideos);
    if (!TRIAL_MODE && data.audioIndex) {
      sharedAudioAvailabilityCache.clear();
      for (const question of quiz) {
        const status = data.audioIndex[question.id];
        if (typeof status?.available === "boolean" && !(isAdmin && status.available)) {
          sharedAudioAvailabilityCache.set(sharedAudioAvailabilityKey(question), QUIZBANK_MODE
            ? status : { ...status, sheetExpiresAt: Date.now() + 5 * 60_000 });
        }
      }
    }
    quizbankContentNoticeShown = false;

    const modeConfig = getQuizModeConfig(quizMode);
    const titleEl = document.querySelector(".top-bar h2");
    if (titleEl) titleEl.innerText = QUIZBANK_MODE ? `Scheda ${String(Number(chapters)).padStart(2, "0")}` : data.title || modeConfig.title || "Quiz";
    setQuizTitle(`${QUIZBANK_MODE ? "QuizBank" : "MagicBook"} | ${data.title || modeConfig.title || "Quiz"}`);

    // inizializza risposte
    answers = quiz.map(q => ({ id: q.id, answer: null }));
    promptCorrectionMode();
  } catch (err) {
    if (quizAccessErrorHandled) return;
    console.error("[quiz] loadQuiz failed:", err.message);
    hideLoading();
    if (QUIZBANK_MODE && err.message === "quizbank_invalid_sheet") {
      await showMessage("Scheda non valida", "Scegli una scheda da 1 a 50 in QuizBank.");
      returnToBook(); return;
    }
    recoveryAction = await showConfirm(
      isExamQuizMode() ? "Exam non disponibile" : "Quiz non disponibile",
      getQuizLoadErrorMessage(),
      "Riprova",
      QUIZBANK_MODE ? "Torna alla scheda" : "Torna al menu"
    );
  } finally {
    hideLoading();
  }

  if (recoveryAction === true) {
    void loadQuiz();
  } else if (recoveryAction === false) {
    returnToBook();
  }
}
loadQuiz();

let _resultScrollCleanup = null;

function attachResultScroll() {
  if (_resultScrollCleanup) { _resultScrollCleanup(); _resultScrollCleanup = null; }
  let lastY = 0;
  const handler = () => {
    const y = modalCard.scrollTop;
    if (y > 70 && y > lastY) {
      modalStats.classList.add("stats-collapsed");
    } else if (y < lastY || y < 20) {
      modalStats.classList.remove("stats-collapsed");
    }
    lastY = y;
  };
  modalCard.addEventListener("scroll", handler, { passive: true });
  _resultScrollCleanup = () => {
    modalCard.removeEventListener("scroll", handler);
    modalStats.classList.remove("stats-collapsed");
  };
}

const MODAL_FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  '[tabindex]:not([tabindex="-1"])'
].join(",");

function getModalFocusableElements(root = modalCard) {
  return Array.from(root.querySelectorAll(MODAL_FOCUSABLE_SELECTOR))
    .filter(element => !element.closest(".hidden") && element.getClientRects().length > 0);
}

function focusModalDialog() {
  modalCard.setAttribute("tabindex", "-1");
  try {
    modalCard.focus({ preventScroll: true });
  } catch (_) {
    modalCard.focus();
  }
}

function handleModalKeyboard(event) {
  if (modal.classList.contains("hidden")) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeModal(false);
    return;
  }
  if (event.key !== "Tab") return;
  trapQuizDialogFocus(event, modalCard);
}

// The shared dialog keyboard owner also serves the phone translation reader.
function trapQuizDialogFocus(event, root) {
  if (event.key !== "Tab") return;
  const focusable = getModalFocusableElements(root);
  if (!focusable.length) {
    event.preventDefault();
    root.focus({ preventScroll: true });
    return;
  }

  const first = focusable[0];
  const last = focusable.at(-1);
  const active = document.activeElement;
  if (event.shiftKey && (active === root || active === first || !root.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !root.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

function resetModalState() {
  reviewTranslationGeneration += 1;
  if (_resultScrollCleanup) { _resultScrollCleanup(); _resultScrollCleanup = null; }
  modal.classList.remove("modal-fullscreen");
  modalCard.classList.remove("modal-result", "modal-pass", "modal-fail", "modal-time-expired");
  modalCard.setAttribute("role", "dialog");
  modalBadge.innerText = "Quiz";
  modalIconShell.classList.add("hidden");
  modalIconShell.onclick = null;
  modalIconShell.removeAttribute("role");
  modalIconShell.removeAttribute("tabindex");
  modalIconShell.removeAttribute("aria-label");
  stopResultVideo();
  modalIcon.classList.add("hidden");
  modalIconFallback.classList.add("hidden");
  modalStats.classList.add("hidden");
  modalReview.classList.add("hidden");
  modalReviewList.replaceChildren();
  modalRifai.style.display = "none";
  const oldBanner = document.getElementById("_result_stats_banner");
  driveResult = null;
  if (oldBanner) oldBanner.remove();
}

function stopResultVideo() {
  const video = document.getElementById("modal-result-video");
  if (!video) return;
  video.onerror = null;
  video.onended = null;
  modalIconShell.onclick = null;
  video.pause();
  video.removeAttribute("src");
  video.load();
  video.remove();
}

function setModalVideo(videoSrc, fallbackIconSrc, fallbackText, options = {}) {
  if (externalAndroidQuiz || !videoSrc) {
    setModalIcon(fallbackIconSrc, fallbackText);
    return;
  }

  const modalResultVideo = document.createElement("video");
  modalResultVideo.id = "modal-result-video";
  modalResultVideo.className = "modal-result-video";
  modalResultVideo.playsInline = true;
  modalResultVideo.preload = "none";
  modalResultVideo.setAttribute("controlslist", "nodownload");
  modalIconShell.prepend(modalResultVideo);
  const shouldMute = options.muted === true;
  const shouldLoop = options.loop !== false;
  const endIconSrc = String(options.endIconSrc || "").trim();
  modalIcon.classList.add("hidden");
  modalIconFallback.classList.add("hidden");
  modalResultVideo.src = videoSrc;
  modalResultVideo.currentTime = 0;
  modalResultVideo.loop = shouldLoop;
  modalResultVideo.muted = shouldMute;
  modalResultVideo.volume = shouldMute ? 0 : 1;
  modalIconShell.setAttribute("role", "button");
  modalIconShell.setAttribute("tabindex", "0");
  modalIconShell.setAttribute("aria-label", "Riproduci video risultato");
  modalIconShell.onclick = () => {
    modalResultVideo.muted = shouldMute || !window.QuizWorkspace.edgeGlow.enabled();
    modalResultVideo.volume = modalResultVideo.muted ? 0 : 1;
    modalResultVideo.play().catch(() => {});
  };
  modalResultVideo.onerror = () => {
    modalResultVideo.classList.add("hidden");
    setModalIcon(fallbackIconSrc, fallbackText);
  };
  modalResultVideo.onended = !shouldLoop && endIconSrc
    ? () => {
        modalResultVideo.pause();
        modalResultVideo.muted = true;
        modalResultVideo.volume = 0;
        setModalIcon(endIconSrc, fallbackText);
      }
    : null;
  modalResultVideo.play().catch(() => {
    if (!shouldMute) window.QuizWorkspace.edgeGlow.fallback(modalResultVideo);
  });
}

function setModalIcon(iconSrc, fallbackText) {
  modalIconShell.onclick = null;
  modalIconShell.removeAttribute("role");
  modalIconShell.removeAttribute("tabindex");
  modalIconShell.removeAttribute("aria-label");
  stopResultVideo();

  if (!iconSrc) {
    modalIcon.classList.add("hidden");
    modalIconFallback.innerText = fallbackText;
    modalIconFallback.classList.remove("hidden");
    return;
  }

  modalIcon.src = iconSrc;
  modalIcon.alt = modalTitle.innerText;
  modalIcon.classList.remove("hidden");
  modalIconFallback.classList.add("hidden");
  modalIcon.onerror = () => {
    modalIcon.classList.add("hidden");
    modalIconFallback.innerText = fallbackText;
    modalIconFallback.classList.remove("hidden");
  };
}

function openModal({
  title,
  message,
  confirmText = "OK",
  cancelText = "Annulla",
  showCancel = false,
  badgeText = "Quiz",
  result = null,
  timeExpired = false
}) {
  window.QuizWorkspace.edgeGlow.stop();
  window.dispatchEvent(new Event("magicbook:quiz-help-close"));
  if (modal.classList.contains("hidden")) {
    modalFocusOrigin = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  }
  resetModalState();
  modalTitle.innerText = title;
  modalMessage.innerText = message;
  modalConfirm.innerText = confirmText;
  modalCancel.innerText = cancelText;
  modalCancel.style.display = showCancel ? "block" : "none";
  modalBadge.innerText = badgeText;
  modalCard.classList.toggle("modal-time-expired", timeExpired);
  modalCard.setAttribute("role", timeExpired ? "alertdialog" : "dialog");

  if (result) {
    const normalizedResult = normalizeQuizResult(result);
    const total       = normalizedResult.totalQuestions;
    const corrette    = normalizedResult.correct;
    const nonRisposte = result._nonRisposte ?? 0;
    const sbagliate   = Math.max(0, total - corrette - nonRisposte);
    const isPassed    = normalizedResult.passed === true;
    const passingScore = normalizedResult.passingScore;
    const elapsedSeconds = Math.max(0, Number(normalizedResult._elapsedSeconds) || 0);

    console.log("[quiz] result →", { corrette, nonRisposte, sbagliate, total, isPassed });

    modal.classList.add("modal-fullscreen");
    modalCard.classList.add("modal-result", isPassed ? "modal-pass" : "modal-fail");
    modalIconShell.classList.remove("hidden");
    setModalVideo(
      isPassed ? RESULT_VIDEO_SOURCES.pass : RESULT_VIDEO_SOURCES.fail,
      isPassed ? "icons/promosso.png" : "icons/bocciato.png",
      isPassed ? "OK" : "X",
      {
        muted: !isPassed || !window.QuizWorkspace.edgeGlow.enabled(),
        loop: !isPassed,
        endIconSrc: isPassed ? "icons/superato.png" : ""
      }
    );
    window.QuizWorkspace.edgeGlow.result(normalizedResult, document.getElementById("modal-result-video"));

    // In exam mode, starting again must draw a new randomized exam.
    modalRifai.innerText = quizMode === "exam80" || quizMode === "exam30" ? "Nuovo Exam" : "Rifai scheda";
    modalRifai.style.display = "block";

    // Keep the summary on the same theme as the review, including live system changes.
    const correttePct    = total > 0 ? (corrette    / total) * 100 : 0;
    const nonRispostePct = total > 0 ? (nonRisposte / total) * 100 : 0;
    const sbagliAtePct   = total > 0 ? (sbagliate   / total) * 100 : 0;
    const pct            = normalizedResult.scorePercentage;

    const banner = document.createElement("div");
    banner.id = "_result_stats_banner";
    banner.style.cssText = [
      "background:var(--quiz-paper)",
      "color:var(--quiz-muted)",
      "border-radius:20px",
      "padding:18px 16px 14px",
      "display:flex",
      "flex-direction:column",
      "gap:12px",
      "box-shadow:0 4px 18px rgba(37,41,67,0.1)",
      "margin-bottom:4px"
    ].join(";");

    banner.innerHTML = `
      <div style="display:flex;justify-content:space-around;align-items:center;">
        <div style="text-align:center;">
          <div style="font-size:2.2rem;font-weight:900;line-height:1;color:var(--result-positive);">${corrette}</div>
          <div style="font-size:0.62rem;font-weight:800;text-transform:uppercase;letter-spacing:.07em;margin-top:4px;">Corrette</div>
        </div>
        <div style="font-size:1.4rem;font-weight:300;color:rgba(37,41,67,.15);">|</div>
        <div style="text-align:center;">
          <div style="font-size:2.2rem;font-weight:900;line-height:1;">${nonRisposte}</div>
          <div style="font-size:0.62rem;font-weight:800;text-transform:uppercase;letter-spacing:.07em;margin-top:4px;">Non risp.</div>
        </div>
        <div style="font-size:1.4rem;font-weight:300;color:rgba(37,41,67,.15);">|</div>
        <div style="text-align:center;">
          <div style="font-size:2.2rem;font-weight:900;line-height:1;color:var(--result-negative);">${sbagliate}</div>
          <div style="font-size:0.62rem;font-weight:800;text-transform:uppercase;letter-spacing:.07em;margin-top:4px;">Sbagliate</div>
        </div>
      </div>
      <div style="width:100%;height:14px;border-radius:999px;background:#eef0f8;overflow:hidden;display:flex;">
        <div style="height:100%;width:${correttePct.toFixed(1)}%;background:#15d66b;${correttePct > 0 && sbagliAtePct === 0 && nonRispostePct === 0 ? "border-radius:999px;" : "border-radius:999px 0 0 999px;"};transition:width .65s ease;"></div>
        <div style="height:100%;width:${nonRispostePct.toFixed(1)}%;background:#c8cad8;transition:width .65s ease;"></div>
        <div style="height:100%;width:${sbagliAtePct.toFixed(1)}%;background:#ee2f4b;${sbagliAtePct > 0 && correttePct === 0 && nonRispostePct === 0 ? "border-radius:999px;" : "border-radius:0 999px 999px 0;"};transition:width .65s ease;"></div>
      </div>
      <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;text-align:center;font-size:0.76rem;font-weight:700;letter-spacing:.03em;">
        <span>Risultato: ${corrette}/${total} corrette</span>
        <span>Percentuale: ${pct}%</span>
        <span>Minimo richiesto: ${passingScore}/${total}</span>
        <span>Tempo impiegato: ${formatTimer(elapsedSeconds)}</span>
      </div>
    `;

    modalReview.parentNode.insertBefore(banner, modalReview);
    if (driveRequest && !driveRequest.signal.aborted) {
      driveResult = [banner, {
        correct:corrette, blank:nonRisposte, wrong:sbagliate,
        score:`${corrette}/${total} (${pct}%)`, target:`${passingScore}/${total}`, time:formatTimer(elapsedSeconds)
      }];
      driveQuiz?.result(...driveResult);
    }

    console.log("[quiz] stats banner injected — corrette:", corrette, "nonRisposte:", nonRisposte, "sbagliate:", sbagliate);

    // ── Render review (wrapped so a throw here can't hide the stats) ──
    try {
      const reviewItems = buildAnswerReview(normalizedResult);
      renderAnswerReview(reviewItems);
    } catch (err) {
      console.error("[quiz] review render failed:", err.message);
    }
  }

  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
  quizContainer?.setAttribute("inert", "");
  requestAnimationFrame(() => {
    if (!timeExpired) {
      focusModalDialog();
      return;
    }
    try {
      modalConfirm.focus({ preventScroll: true });
    } catch (_) {
      modalConfirm.focus();
    }
  });

  if (result) {
    // Reset scroll position then attach hide-on-scroll for stats
    modalCard.scrollTop = 0;
    requestAnimationFrame(() => attachResultScroll());
  }

  return new Promise(resolve => {
    modalResolver = resolve;
  });
}

function closeModal(result) {
  window.QuizWorkspace.edgeGlow.stop();
  clearQuizTheoryButtons("review");
  stopResultVideo();
  resetReviewAudioPlayer();
  reviewTranslationGeneration += 1;
  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("modal-open");
  quizContainer?.removeAttribute("inert");

  const focusOrigin = modalFocusOrigin;
  modalFocusOrigin = null;
  if (focusOrigin?.isConnected) {
    requestAnimationFrame(() => focusOrigin.focus({ preventScroll: true }));
  }

  if (modalResolver) {
    modalResolver(result);
    modalResolver = null;
  }
  schedulePendingTimerExpiry();
}

function showMessage(title, message, confirmText = "Chiudi") {
  return openModal({ title, message, confirmText, showCancel: false });
}

function showConfirm(title, message, confirmText = "Conferma", cancelText = "Annulla") {
  return openModal({ title, message, confirmText, cancelText, showCancel: true });
}

function showResult(result) {
  const normalizedResult = normalizeQuizResult(result);
  return openModal({
    title:       normalizedResult.passed ? "Promosso" : "Bocciato",
    message:     normalizedResult.passed ? "Hai superato il quiz." : "Riprova e migliora il risultato.",
    confirmText: "Chiudi",
    showCancel:  false,
    badgeText:   "Esito",
    result: normalizedResult
  });
}

function normalizeAnswerValue(value) {
  if (value === null || value === undefined || value === "") return null;

  if (typeof value === "number") {
    if (value === 1) return 1;
    if (value === 0) return 0;
  }

  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();

    if (["1", "true", "vero", "v", "yes"].includes(normalized)) return 1;
    if (["0", "false", "falso", "f", "no"].includes(normalized)) return 0;
  }

  return null;
}

function answerLabel(value, english = false) {
  if (english) return value === 1 ? "True" : value === 0 ? "False" : "Unanswered";
  if (value === 1) return "Vero";
  if (value === 0) return "Falso";
  return "Non risposta";
}

function getQuestionCorrectAnswer(question = {}) {
  const possibleKeys = [
    "correct",
    "answer",
    "ans",
    "correct_answer",
    "correctAnswer",
    "correct_answer_value",
    "correctValue",
    "correct_value",
    "adminCorrectAnswer",
    "admin_correct_answer",
    "admin_answer",
    "rightAnswer",
    "right_answer",
    "risposta",
    "rispostaCorretta",
    "risposta_corretta",
    "corretta",
    "soluzione",
    "solution",
    "value"
  ];

  for (const key of possibleKeys) {
    const normalized = normalizeAnswerValue(question[key]);
    if (normalized !== null) return normalized;
  }

  return null;
}

function getServerReviewItems(result = {}) {
  const reviewArrays = [
    result.review,
    result.details,
    result.answers,
    result.results,
    result.questions
  ];

  const review = reviewArrays.find(Array.isArray);
  if (!review) return [];

  return review.map((item, index) => {
    // Match question by ID (authoritative) then fall back to index
    const qIndex = quiz.findIndex(q => String(q.id) === String(item.id));
    const qi     = qIndex !== -1 ? qIndex : index;
    const q      = qIndex >= 0 || item.id == null ? quiz[qi] : null;

    // item.correct from the server is a BOOLEAN: did the user answer correctly?
    // It is NOT the correct answer value — never use it as normalizeAnswerValue input.
    const isCorrect  = typeof item.correct === "boolean"   ? item.correct
                     : typeof item.isCorrect === "boolean" ? item.isCorrect
                     : false;

    const userAnswer = normalizeAnswerValue(
      item.userAnswer ?? item.user_answer ?? item.selected ?? item.selectedAnswer ?? answers[qi]?.answer
    );

    // Derive what the correct answer must have been from isCorrect + userAnswer
    let correctAnswer;
    if (QUIZBANK_MODE && (item.correctAnswer === 0 || item.correctAnswer === 1)) {
      correctAnswer = item.correctAnswer;
    } else if (isCorrect) {
      correctAnswer = userAnswer;
    } else if (userAnswer === 1) {
      correctAnswer = 0;
    } else if (userAnswer === 0) {
      correctAnswer = 1;
    } else {
      correctAnswer = null;
    }

    return {
      id:            q?.id ?? item.id ?? "",
      index:         qi + 1,
      question_en:   q?.question_en,
      question:      q?.question || item.question || `Domanda ${qi + 1}`,
      figure:        q?.figure ?? item.figure ?? null,
      figureRotation: q?.figureRotation ?? item.figureRotation ?? 0,
      sourceRevision: q?.sourceRevision || "",
      audioQuestion: q?.audioQuestion || q?.question || item.audioQuestion || item.question || `Domanda ${qi + 1}`,
      audioFigure:   q?.audioFigure ?? q?.figure ?? item.audioFigure ?? item.figure ?? null,
      audioIdentityToken: q?.audioIdentityToken || item.audioIdentityToken || "",
      helpQuestion: {
        id: q?.id ?? item.id ?? "",
        sourceRevision: q?.sourceRevision || "",
        audioIdentityToken: q?.audioIdentityToken || "",
        question: q?.question || item.question || `Domanda ${qi + 1}`,
        figure: q?.figure ?? item.figure ?? null,
        question_bd: q?.question_bd ?? q?.questionBD ?? item.question_bd ?? item.questionBD ?? "",
        questionTranslationSource: q?.questionTranslationSource || item.questionTranslationSource || ""
      },
      userAnswer,
      correctAnswer,
      isCorrect
    };
  });
}

function buildAnswerReview(result = {}) {
  const serverItems = getServerReviewItems(result);
  if (serverItems.length) return serverItems;

  if (!quiz.some(question => getQuestionCorrectAnswer(question) !== null)) {
    return [];
  }

  return quiz.map((question, index) => {
    const userAnswer    = normalizeAnswerValue(answers[index]?.answer);
    const correctAnswer = getQuestionCorrectAnswer(question);
    const isCorrect     = correctAnswer !== null && userAnswer !== null
      ? userAnswer === correctAnswer
      : false;

    return {
      id:            question.id ?? "",
      index:         index + 1,
      question_en:   question.question_en,
      question:      question.question || `Domanda ${index + 1}`,
      figure:        question.figure ?? null,
      figureRotation: question.figureRotation || 0,
      sourceRevision: question.sourceRevision || "",
      audioQuestion: question.audioQuestion || question.question || `Domanda ${index + 1}`,
      audioFigure:   question.audioFigure ?? question.figure ?? null,
      audioIdentityToken: question.audioIdentityToken || "",
      helpQuestion: {
        id: question.id ?? "",
        sourceRevision: question.sourceRevision || "",
        audioIdentityToken: question.audioIdentityToken || "",
        question: question.question || `Domanda ${index + 1}`,
        figure: question.figure ?? null,
        question_bd: question.question_bd ?? question.questionBD ?? "",
        questionTranslationSource: question.questionTranslationSource || ""
      },
      userAnswer,
      correctAnswer,
      isCorrect
    };
  });
}

const REVIEW_TRANSLATION_ICON_PATH = "M5.80688 18.5304C5.82459 18.5005 5.84273 18.4709 5.8613 18.4413C7.2158 16.2881 7.99991 13.7418 7.99991 11C7.99991 8.79086 9.79077 7 11.9999 7C14.209 7 15.9999 8.79086 15.9999 11C15.9999 12.017 15.9307 13.0186 15.7966 14M13.6792 20.8436C14.2909 19.6226 14.7924 18.3369 15.1707 17M19.0097 18.132C19.6547 15.8657 20 13.4732 20 11C20 6.58172 16.4183 3 12 3C10.5429 3 9.17669 3.38958 8 4.07026M3 15.3641C3.64066 14.0454 4 12.5646 4 11C4 9.54285 4.38958 8.17669 5.07026 7M11.9999 11C11.9999 14.5172 10.9911 17.7988 9.24707 20.5712";

function createReviewTranslationIcon() {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(namespace, "path");
  path.setAttribute("d", REVIEW_TRANSLATION_ICON_PATH);
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "2");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.appendChild(path);
  return svg;
}

function hasBanglaText(value = "") {
  return [...String(value || "")].some(character => {
    const codePoint = character.codePointAt(0);
    return codePoint >= 0x0980 && codePoint <= 0x09ff;
  });
}

function closeReviewTranslation(button) {
  if (!button) return;
  const panel = document.getElementById(button.getAttribute("aria-controls") || "");
  if (panel) {
    setReviewTranslationExpanded(button, panel, false);
  } else {
    button.setAttribute("aria-expanded", "false");
    if (button.dataset.expandLabel) button.setAttribute("aria-label", button.dataset.expandLabel);
    button.closest(".modal-review-item")?.classList.remove("is-translation-open");
  }
}

function closeOtherReviewTranslations(currentButton) {
  modalReviewList
    .querySelectorAll('.modal-review-translation-button[aria-expanded="true"]')
    .forEach(button => {
      if (button !== currentButton) closeReviewTranslation(button);
    });
}

function setReviewTranslationExpanded(button, panel, expanded) {
  button.setAttribute("aria-expanded", String(expanded));
  const actionLabel = expanded ? button.dataset.collapseLabel : button.dataset.expandLabel;
  if (actionLabel) button.setAttribute("aria-label", actionLabel);
  panel.classList.toggle("hidden", !expanded);
  button.closest(".modal-review-item")?.classList.toggle("is-translation-open", expanded);
}

function createReviewHelpLabel(text) {
  const label = document.createElement("span");
  label.className = "modal-review-translation-label";
  label.textContent = text;
  return label;
}

function renderReviewTranslationLoading(panel) {
  panel.replaceChildren();
  panel.dataset.helpState = "loading";
  panel.setAttribute("aria-busy", "true");

  const status = document.createElement("p");
  status.className = "modal-review-translation-loading magic-loading-indicator";
  status.setAttribute("role", "status");
  const media = document.createElement("span");
  media.className = "magic-loading-indicator__media";
  media.setAttribute("aria-hidden", "true");
  const image = document.createElement("img");
  image.className = "magic-loading-indicator__image";
  image.src = "icons/compact-v1/loading_headlight.webp";
  image.alt = "";
  const label = document.createElement("span");
  label.className = "magic-loading-indicator__label";
  label.textContent = "Carico traduzione e parole chiave…";
  media.appendChild(image);
  status.append(media, label);
  panel.append(status);
}

function renderReviewTranslationPanel(panel, help = {}, item) {
  panel.replaceChildren();
  panel.dataset.helpState = help?.isPartial ? "partial" : "ready";
  panel.removeAttribute("aria-busy");

  const translationGroup = document.createElement("div");
  translationGroup.className = "modal-review-translation-group";
  translationGroup.appendChild(createReviewHelpLabel("TRADUZIONE BANGLA"));

  const translation = document.createElement("p");
  const translationText = String(help?.translation || "").trim();
  const hasTranslation = hasBanglaText(translationText);
  translation.className = "modal-review-translation-text";
  translation.classList.toggle("is-missing", !hasTranslation);
  if (hasTranslation) {
    translation.lang = "bn";
    translation.setAttribute("translate", "no");
  }
  translation.textContent = hasTranslation
    ? translationText
    : "Traduzione non disponibile al momento.";
  translationGroup.appendChild(translation);

  if (hasTranslation && help?.translationSource === "automatic") {
    const note = document.createElement("small");
    note.className = "modal-review-translation-note";
    note.textContent = "Traduzione automatica di supporto.";
    translationGroup.appendChild(note);
  }
  panel.appendChild(translationGroup);

  const contextValues = [
    { label: "Capitolo", value: String(help?.chapter?.italian || "").trim() },
    { label: "Argomento", value: String(help?.topic?.italian || "").trim() }
  ];
  const context = document.createElement("div");
  context.className = "modal-review-translation-context";
  context.setAttribute("aria-label", "Capitolo e argomento");
  contextValues.forEach(item => {
    const tag = document.createElement("span");
    const tagValue = item.value || `${item.label} non disponibile`;
    tag.className = "modal-review-translation-tag";
    tag.classList.toggle("is-missing", !item.value);
    tag.setAttribute("aria-label", `${item.label}: ${item.value || "non disponibile"}`);
    tag.textContent = item.value
      ? window.MagicItalianDisplay.uppercase(tagValue)
      : tagValue;
    context.appendChild(tag);
  });
  const wordsGroup = document.createElement("div");
  wordsGroup.className = "modal-review-translation-words-group";
  wordsGroup.appendChild(createReviewHelpLabel("PAROLE CHIAVE"));
  const words = document.createElement("div");
  words.className = "modal-review-translation-words";
  const wordItems = Array.isArray(help?.words)
    ? help.words.filter(word => String(word?.italian || "").trim() && hasBanglaText(word?.bangla))
    : [];

  if (!wordItems.length) {
    const empty = document.createElement("p");
    empty.className = "modal-review-translation-empty";
    empty.textContent = "Parole chiave non disponibili per questa domanda.";
    words.appendChild(empty);
  } else {
    wordItems.forEach(word => {
      const chip = document.createElement("span");
      chip.className = "modal-review-translation-word";
      const italian = document.createElement("strong");
      italian.textContent = window.MagicItalianDisplay.initialUppercase(word.italian);
      const bangla = document.createElement("span");
      bangla.lang = "bn";
      bangla.setAttribute("translate", "no");
      bangla.textContent = String(word.bangla || "").trim();
      chip.append(italian, bangla);
      words.appendChild(chip);
    });
  }
  wordsGroup.appendChild(words);
  panel.appendChild(wordsGroup);
  panel.appendChild(context);
  window.MagicQuizEnglish?.original(panel,item);
}

function fallbackReviewTranslationHelp(item) {
  const translation = String(item?.helpQuestion?.question_bd || "").trim();
  return {
    translation: hasBanglaText(translation) ? translation : "",
    translationSource: item?.helpQuestion?.questionTranslationSource || "catalog",
    words: [],
    isPartial: true
  };
}

function waitForReviewTranslation(request, fallback) {
  let timeoutId = 0;
  const deadline = new Promise(resolve => {
    timeoutId = window.setTimeout(
      () => resolve({ help: fallback, timedOut: true }),
      REVIEW_TRANSLATION_WAIT_MS
    );
  });
  return Promise.race([
    Promise.resolve(request).then(help => ({ help, timedOut: false })),
    deadline
  ]).finally(() => window.clearTimeout(timeoutId));
}

async function toggleReviewTranslation(button, panel, item) {
  const isExpanded = button.getAttribute("aria-expanded") === "true";
  if (isExpanded) {
    closeReviewTranslation(button);
    return;
  }

  closeOtherReviewTranslations(button);
  setReviewTranslationExpanded(button, panel, true);
  if (["loading", "ready"].includes(panel.dataset.helpState)) return;

  const modalGeneration = reviewTranslationGeneration;
  const requestId = ++reviewTranslationRequestSequence;
  panel.dataset.requestId = String(requestId);
  renderReviewTranslationLoading(panel);

  const fallbackHelp = fallbackReviewTranslationHelp(item);
  let help = fallbackHelp;
  let helpRequest = null;
  let timedOut = false;
  try {
    const getQuestionHelp = window.QuizHelpData?.getQuestionHelp;
    if (typeof getQuestionHelp === "function") {
      helpRequest = Promise.resolve(getQuestionHelp(item.helpQuestion || item));
      const outcome = await waitForReviewTranslation(helpRequest, fallbackHelp);
      help = outcome.help;
      timedOut = outcome.timedOut;
    }
  } catch (error) {
    console.warn("[quiz] review translation unavailable", error?.message || error);
  }

  if (
    modalGeneration !== reviewTranslationGeneration
    || panel.dataset.requestId !== String(requestId)
    || !panel.isConnected
  ) return;
  if (button.getAttribute("aria-expanded") !== "true") {
    panel.dataset.helpState = "idle";
    panel.removeAttribute("aria-busy");
    panel.replaceChildren();
    return;
  }
  renderReviewTranslationPanel(panel, help, item);

  if (timedOut && helpRequest) {
    const renderLateHelp = lateHelp => {
      if (
        modalGeneration !== reviewTranslationGeneration
        || panel.dataset.requestId !== String(requestId)
        || !panel.isConnected
        || button.getAttribute("aria-expanded") !== "true"
      ) return;
      renderReviewTranslationPanel(panel, lateHelp, item);
    };

    void helpRequest.then(renderLateHelp).catch(() => {});

    if (!hasBanglaText(help?.translation)) {
      const question = item.helpQuestion || item;
      const cacheKey = `${String(question?.id || item.index)}_bn_help`;
      void fetchBengaliAudio(question, cacheKey, {
        requireAudio: false,
        skipRuntimeLookup: true
      }).then(translated => {
        const translation = String(translated?.translation || "").trim();
        if (!hasBanglaText(translation)) return;
        renderLateHelp({
          ...fallbackHelp,
          translation,
          translationSource: String(translated?.translationSource || "automatic"),
          isPartial: true
        });
      }).catch(() => {});
    }
  }
}

function createReviewTranslationDisclosure(item) {
  const panelId = `modal-review-translation-${item.index}`;
  const buttonId = `${panelId}-button`;
  const tools = document.createElement("div");
  tools.className = "modal-review-tools";

  const button = document.createElement("button");
  button.type = "button";
  button.id = buttonId;
  button.className = "modal-review-translation-button";
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", panelId);
  button.dataset.expandLabel = `Mostra traduzione Bangla e parole chiave della domanda ${item.index}`;
  button.dataset.collapseLabel = `Nascondi traduzione Bangla e parole chiave della domanda ${item.index}`;
  button.setAttribute("aria-label", button.dataset.expandLabel);

  const icon = document.createElement("span");
  icon.className = "modal-review-translation-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.appendChild(createReviewTranslationIcon());
  const label = document.createElement("span");
  label.className = "modal-review-translation-button-label";
  label.lang = "bn";
  label.setAttribute("translate", "no");
  label.textContent = "বাংলা";
  button.append(icon, label);
  tools.appendChild(button);

  const panel = document.createElement("section");
  panel.id = panelId;
  panel.className = "modal-review-translation-panel hidden";
  panel.dataset.helpState = "idle";
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-labelledby", buttonId);
  panel.setAttribute("translate", "no");
  button.addEventListener("click", event => {
    event.stopPropagation();
    void toggleReviewTranslation(button, panel, item);
  });

  return { tools, panel };
}

function renderAnswerReview(items = []) {
  clearQuizTheoryButtons("review");
  resetReviewAudioPlayer();
  modalReviewList.replaceChildren();

  if (!items.length) {
    modalReview.classList.add("hidden");
    return;
  }

  const fragment = document.createDocumentFragment();

  items.forEach(item => {
    const isUnanswered = item.userAnswer === null || item.userAnswer === undefined;
    const stateClass   = item.isCorrect ? "is-correct" : isUnanswered ? "is-unanswered" : "is-wrong";

    const row = document.createElement("div");
    row.className = `modal-review-item ${stateClass}`;

    const status = document.createElement("span");
    status.className = "modal-review-status";
    status.textContent = item.question_en
      ? (item.isCorrect ? "Correct" : isUnanswered ? "Unanswered" : "Incorrect")
      : (item.isCorrect ? "Corretta" : isUnanswered ? "Non risp." : "Sbagliata");

    const title = document.createElement("strong");
    title.className = "modal-review-question";
    title.textContent = item.index + ". " + (item.question_en || item.question);
    if (item.question_en) title.lang = "en";

    const answersText = document.createElement("p");
    answersText.className = "modal-review-answer";
    if (item.question_en) status.lang = answersText.lang = "en";
    // Graders that return only a verdict cannot supply a solution for a skipped item.
    if (isUnanswered && item.correctAnswer == null) {
      answersText.textContent = item.question_en ? "You skipped this question." : "Non hai risposto a questa domanda.";
    } else if (item.question_en) {
      answersText.textContent = (isUnanswered ? "" : "Your answer · " + answerLabel(item.userAnswer,true) + "  |  ")
        + "Correct answer · " + answerLabel(item.correctAnswer,true);
    } else answersText.textContent = isUnanswered
      ? `Non risposta | Corretta: ${answerLabel(item.correctAnswer)}`
      : `La tua risposta: ${answerLabel(item.userAnswer)} | Corretta: ${answerLabel(item.correctAnswer)}`;

    const translationDisclosure = createReviewTranslationDisclosure(item);
    const theoryButton = createQuizTheoryButton(item, "review", () =>
      !modal.classList.contains("hidden") && modalReviewList.contains(theoryButton));
    if (theoryButton) translationDisclosure.tools.appendChild(theoryButton);
    const reviewAudioStatus = document.createElement("p");
    reviewAudioStatus.className = "modal-review-audio-status";
    reviewAudioStatus.setAttribute("role", "status");
    reviewAudioStatus.hidden = true;
    row.append(status, title, answersText, translationDisclosure.tools, reviewAudioStatus);

    const reviewAudioControl = document.createElement("button");
    reviewAudioControl.type = "button";
    reviewAudioControl.className = "modal-review-audio-button magic-loading-control";
    reviewAudioControl.classList.toggle("is-trial-locked", TRIAL_MODE);
    reviewAudioControl.dataset.audioLabel = `Ascolta la spiegazione audio della domanda ${item.index}`;
    setReviewAudioButtonState(reviewAudioControl, "idle");

    const explainIcon = document.createElement("img");
    explainIcon.className = "modal-review-explain-icon";
    explainIcon.src = "icons/explain_quiz.svg";
    explainIcon.alt = "";
    explainIcon.setAttribute("aria-hidden", "true");
    explainIcon.loading = "lazy";
    explainIcon.decoding = "async";
    reviewAudioControl.appendChild(explainIcon);
    reviewAudioControl.addEventListener("click", event => {
      event.stopPropagation();
      if (TRIAL_MODE) openTrialAudioOffer("Spiegazioni audio");
      else toggleReviewAudio(reviewAudioControl, item);
    });

    // Show question image if present
    const figVal = String(item.figure ?? "").trim().toLowerCase();
    const hasFig = figVal !== "" && figVal !== "0" && figVal !== "false" &&
                   figVal !== "null" && figVal !== "undefined";
    if (hasFig) {
      row.classList.add("has-figure");
      const figureShell = document.createElement("div");
      figureShell.className = "modal-review-figure-shell";
      const img = document.createElement("img");
      img.className = "modal-review-img";
      img.alt = "Figura della domanda";
      img.loading = "lazy";
      figureShell.appendChild(img);
      if (QUIZBANK_MODE) loadQuizBankFigure(img, item);
      else window.MagicQuizBankFigures.load(img, item, { url: buildFigureImageUrl(item.figure, QUIZ_FIGURE_PRESENTATION) });
      figureShell.appendChild(reviewAudioControl);
      row.appendChild(figureShell);
    } else {
      row.appendChild(reviewAudioControl);
    }

    row.appendChild(translationDisclosure.panel);

    fragment.appendChild(row);
  });

  modalReviewList.appendChild(fragment);
  modalReview.classList.remove("hidden");
}

modalConfirm.addEventListener("click", () => closeModal(true));
modalCancel.addEventListener("click", () => closeModal(false));
modalRifai.addEventListener("click", () => closeModal("rifai"));
modal.addEventListener("click", event => {
  if (event.target === modal) closeModal(false);
});
modal.addEventListener("keydown", handleModalKeyboard);
explanationClose?.addEventListener("click", closeExplanation);
explanationModal?.addEventListener("click", event => {
  if (event.target === explanationModal) closeExplanation();
});

/***********************
 * PROGRESS BAR
 ***********************/

function buildProgressBar() {
  const bar = document.getElementById("progress");
  bar.replaceChildren();
  quiz.forEach((_, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "progress-dot progress-dot--unanswered";
    btn.textContent = i + 1;
    btn.setAttribute("aria-label", `Vai alla domanda ${i + 1}`);
    btn.addEventListener("click", () => {
      stopAllAudio();
      current = i;
      showQuestion();
    });
    bar.appendChild(btn);
  });
}

function updateProgressBar() {
  const dots = document.querySelectorAll(".progress-dot");
  dots.forEach((dot, i) => {
    dot.classList.remove("progress-dot--answered", "progress-dot--current", "progress-dot--unanswered");
    const answered = answers[i]?.answer === 0 || answers[i]?.answer === 1;
    dot.classList.add(answered ? "progress-dot--answered" : "progress-dot--unanswered");
    dot.classList.toggle("progress-dot--current", i === current);
    dot.toggleAttribute("data-answered", answered);
    window.QuizWorkspace.paintDot(dot, i);
    if (i === current) dot.setAttribute("aria-current", "step");
    else dot.removeAttribute("aria-current");
    dot.setAttribute("aria-label", `Domanda ${i + 1}, ${answered ? "già risposta" : "da rispondere"}${i === current ? ", attuale" : ""}`);
  });

  const currentDot = dots[current];
  const progressBar = document.getElementById("progress");
  if (currentDot && progressBar) {
    const strip = progressBar.getBoundingClientRect();
    const active = currentDot.getBoundingClientRect();
    if (active.left < strip.left + 4 || active.right > strip.right - 4) {
      progressBar.scrollTo({
        left: Math.max(0, progressBar.scrollLeft + active.left - strip.left - ((progressBar.clientWidth - active.width) / 2)),
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
      });
    }
  }
}

function updateFinishButtonState() {
  const isLastQuestion = current === quiz.length - 1;
  const canHighlightFinish = isLastQuestion && allAnswered();

  nextButton.classList.toggle("is-finish", isLastQuestion);
  nextButton.classList.toggle("finish-attention", canHighlightFinish);
  nextIconWrap.classList.toggle("hidden", isLastQuestion);
  nextLabel.classList.toggle("hidden", !isLastQuestion);
  nextButton.setAttribute("aria-label", isLastQuestion ? "Fine quiz" : "Avanti");
  prevButton.disabled = current === 0;
}

let exitQuizPending = false;
async function exitQuiz() {
  if (exitQuizPending || document.body.classList.contains("loading-open")) return;
  exitQuizPending = true;
  try {
    const confirmed = await showConfirm(
      "Uscire dal quiz?",
      "Se esci adesso, il quiz non verrà completato.",
      "Esci",
      "Resta qui"
    );

    if (!confirmed) return;

    stopAllAudio();
    returnToBook();
  } finally {
    exitQuizPending = false;
  }
}

// Browser gestures and Android Back share one same-document guard;
// existing owners still control dismissals and confirmation, never data loss.
function installQuizBackGuard() {
  if (document.documentElement.classList.contains("quiz-back-ready")) return;
  const guard = () => history.pushState({ ...history.state, magicQuizBack: true }, "", location.href);
  try {
    if (!history.state?.magicQuizBack) guard();
  } catch { return; } // Keep the visible exit available if history is unavailable.
  document.documentElement.classList.add("quiz-back-ready");
  if (document.documentElement.classList.contains("android-webview")) {
    document.documentElement.classList.add("native-quiz-back-ready");
  }
  window.addEventListener("popstate", () => {
    guard();
    if (document.body.classList.contains("magic-offline-active")) return;
    if (document.body.classList.contains("loading-open")) return;
    if (!modal.classList.contains("hidden")) {
      if (modalCancel.style.display !== "none") closeModal(false);
      else modalConfirm.focus({ preventScroll: true });
      return;
    }
    if (explanationModal && !explanationModal.classList.contains("hidden")) {
      closeExplanation();
      return;
    }
    if (document.getElementById("quiz-media-dialog")?.open) {
      document.getElementById("quiz-media-close").click();
      return;
    }
    if (document.getElementById("correction-mode-modal")?.getAttribute("aria-hidden") === "false") {
      returnToBook();
      return;
    }
    if (document.getElementById("quiz-help-workspace")?.getAttribute("aria-hidden") === "false") {
      window.dispatchEvent(new Event("magicbook:quiz-help-close"));
      return;
    }
    void exitQuiz();
  });
}
installQuizBackGuard();

// MOSTRA DOMANDA
function updateAdminCorrectDots(question) {
  const wrappers = document.querySelectorAll(".answer-wrapper[data-answer-value]");
  const correctAnswer = canSeeAnswerHints && !quizAccessErrorHandled
    ? normalizeAnswerValue(question?.admin_correct_answer)
    : null;

  wrappers.forEach(wrapper => {
    const slot = wrapper.querySelector(".admin-correct-dot-slot");
    if (!slot) return;
    slot.replaceChildren();
    slot.classList.remove("is-visible");
    slot.removeAttribute("role");
    slot.removeAttribute("aria-label");

    const optionValue = normalizeAnswerValue(wrapper.dataset.answerValue);
    if (correctAnswer === null || optionValue !== correctAnswer) return;

    const dot = document.createElement("span");
    dot.className = "admin-correct-dot";
    dot.classList.add(optionValue === 1 ? "admin-correct-dot--true" : "admin-correct-dot--false");
    dot.setAttribute("aria-hidden", "true");
    slot.classList.add("is-visible");
    slot.setAttribute("role", "note");
    slot.setAttribute("aria-label", `Risposta corretta per Admin: ${answerLabel(optionValue)}`);
    if (question.question_en) slot.setAttribute("aria-label", "Correct answer · " + answerLabel(optionValue,true));
    slot.appendChild(dot);
  });
}

function showQuestion() {
  document.querySelectorAll('.quiz-video-button').forEach(button => { window.MagicQuizVideo?.destroyButton(button); button.remove(); });
  clearQuizTheoryButtons("quiz");
  const q = quiz[current];
  window.dispatchEvent(new Event("magicbook:quiz-question-change"));
  if (inlineAudioQuestion && inlineAudioQuestion !== q) closeInlineAudioRecorder();
  quizAudioAdminTools?.classList.toggle("hidden", !isAdmin || TRIAL_MODE || !!q.question_en);
  updateQuizAudioAdminTool(false);
  const veroBtn = document.getElementById("vero");
  const falsoBtn = document.getElementById("falso");
  if (!TRIAL_MODE && window.MagicQuizEnglish && (q.question_en !== undefined || document.documentElement.classList.contains("quiz-english-mode"))) {
    window.MagicQuizEnglish.present(q,italianAudioBtn);
  } else document.getElementById("question").innerText = q.question;
  updateProgressBar();
  updateTrialAudioButtons(q);

  loadQuizImage(q);
  updateExplanationButton(q);
  const theoryButton = createQuizTheoryButton(q, "quiz", () => quiz[current] === q);
  const actions = document.querySelector(".quiz-question-actions");
  if (theoryButton && actions) actions.insertBefore(theoryButton, actions.querySelector('.quiz-click-hint'));
  if (!TRIAL_MODE && actions && window.MagicQuizVideo) actions.insertBefore(window.MagicQuizVideo.createButton({
    question: q, cacheScope: quizTheoryScope, isAdmin: () => isAdmin,
    isCurrent: () => !quizAccessErrorHandled && quizBankIdentityMatches() && quiz[current] === q,
    onOpen: () => { window.MagicQuizTheory?.close(); stopAllAudio(); },
    request: (action, extra, signal) => requestQuizTheory(q, action, extra, signal)
  }), actions.querySelector('.quiz-click-hint'));
  void updateSharedAudioAvailability(q);

  // reset bottoni
  veroBtn.classList.remove("selected", "tap-feedback");
  falsoBtn.classList.remove("selected", "tap-feedback");

  // evidenzia risposta salvata
  veroBtn.setAttribute("aria-pressed", String(answers[current].answer === 1));
  falsoBtn.setAttribute("aria-pressed", String(answers[current].answer === 0));
  if (answers[current].answer === 1) {
    veroBtn.classList.add("selected");
  } else if (answers[current].answer === 0) {
    falsoBtn.classList.add("selected");
  }

  updateFinishButtonState();
  updateAdminCorrectDots(q);
  window.QuizWorkspace.show(q, current, quiz.length, canSeeAnswerHints, driveReady);
  window.dispatchEvent(new Event("magicbook:quiz-question-ready"));
}

// RISPOSTA
function answer(val) {
  if (isFinishing || !window.QuizWorkspace.canAnswer() || (val !== 0 && val !== 1)) return;
  const veroBtn = document.getElementById("vero");
  const falsoBtn = document.getElementById("falso");
  const selectedBtn = document.getElementById(val === 1 ? "vero" : "falso");
  const otherBtn = val === 1 ? falsoBtn : veroBtn;

  answers[current].answer = val;
  window.QuizWorkspace.answered(val);
  if (driveQuiz) {
    driveQuiz.answer(QUIZBANK_MODE ? 'bank' : ALL_QUIZ_MODE ? 'all' : 'magic', QUIZBANK_SHEET,
      quiz[current], studyPractice ? studySelectionParams.get('topic') : '', answers, current);
  }
  veroBtn.setAttribute("aria-pressed", String(val === 1));
  falsoBtn.setAttribute("aria-pressed", String(val === 0));

  // mantiene una sola risposta selezionata per volta
  veroBtn.classList.remove("selected", "tap-feedback");
  falsoBtn.classList.remove("selected", "tap-feedback");
  otherBtn.classList.remove("selected", "tap-feedback");

  selectedBtn.classList.remove("tap-feedback");
  void selectedBtn.offsetWidth;
  selectedBtn.classList.add("selected", "tap-feedback");
  updateFinishButtonState();
  updateProgressBar();
}

// NAVIGAZIONE
function next() {
  stopAllAudio();
  if (current < quiz.length - 1) {
    current++;
    showQuestion();
    return;
  }
  finishQuiz();
}

function prev() {
  stopAllAudio();
  if (current > 0) {
    current--;
    showQuestion();
  }
}

// TIMER
let timerInterval = null;
let timerCycleStartedAt = 0;
let timerExpiryPromptOpen = false;
let timerExpiryPending = false;

function getElapsedQuizSeconds() {
  const maxSeconds = quizDurationMinutes * 60;
  const elapsedSeconds = !quizStartedAt
    ? Math.max(0, maxSeconds - time)
    : Math.max(0, Math.floor((Date.now() - quizStartedAt) / 1000));
  return elapsedSeconds;
}

function paintQuizTimer() {
  const timer = document.getElementById("timer");
  if (!timer) return;
  const presentation = getQuizTimerPresentation(time, isAdmin);
  const clock = presentation.text.replace(/^(\+?)(\d+):/, (_, sign, minutes) => sign + minutes.padStart(2, "0") + ":");
  // Norwester has proportional digits. Reuse fixed cells on every tick.
  if (timer.childElementCount !== clock.length || timer.classList.contains("is-overtime") !== presentation.isOvertime) {
    timer.replaceChildren(...Array.from(clock, character => {
      const cell = document.createElement("span");
      if (character === ":") cell.className = "timer-separator";
      if (character === "+") cell.className = "timer-plus";
      return cell;
    }));
  }
  for (let i = 0; i < clock.length; i++) {
    const cell = timer.children[i];
    if (cell.textContent !== clock[i]) cell.textContent = clock[i];
  }
  timer.setAttribute("aria-label", presentation.ariaLabel);
  timer.classList.toggle("is-overtime", presentation.isOvertime);
}

function getTimerExpiryCopy(durationMinutes = quizDurationMinutes) {
  const minutes = Math.max(1, Math.round(Number(durationMinutes) || 20));
  const unit = minutes === 1 ? "minuto" : "minuti";
  return {
    title: "Tempo scaduto",
    message: `Sono trascorsi ${minutes} ${unit}. Vuoi continuare il quiz?`,
    confirmText: "Sì, continua",
    cancelText: "Chiudi quiz"
  };
}

function closeTransientQuizOverlaysForTimer() {
  window.MagicQuizTheory?.close({ restoreFocus: false });
  stopAllAudio();
  document.querySelector('#quiz-help-workspace:not(.hidden) [data-help-close]')?.click();
  if (explanationModal && !explanationModal.classList.contains("hidden")) {
    closeExplanation();
  }
}

function schedulePendingTimerExpiry() {
  if (!timerExpiryPending || timerExpiryPromptOpen) return;
  queueMicrotask(() => {
    if (
      !timerExpiryPending
      || timerExpiryPromptOpen
      || isAdmin
      || isFinishing
      || quizAccessErrorHandled
      || time > 0
    ) return;
    void handleUserTimerExpiry();
  });
}

async function handleUserTimerExpiry() {
  if (isAdmin || quizAccessErrorHandled) {
    timerExpiryPending = false;
    return;
  }
  if (isFinishing) {
    timerExpiryPending = true;
    return;
  }
  if (timerExpiryPromptOpen) return;
  if (!modal.classList.contains("hidden")) {
    timerExpiryPending = true;
    return;
  }

  timerExpiryPending = false;
  timerExpiryPromptOpen = true;
  closeTransientQuizOverlaysForTimer();
  const shouldContinue = await openModal({
    ...getTimerExpiryCopy(),
    showCancel: true,
    badgeText: "Tempo",
    timeExpired: true
  });
  timerExpiryPromptOpen = false;

  if (shouldContinue === true) {
    startTimer({ preserveElapsed: true });
    return;
  }
  returnToBook();
}

function startTimer({ preserveElapsed = false } = {}) {
  clearInterval(timerInterval);
  const cycleSeconds = quizDurationMinutes * 60;
  const now = Date.now();
  time = cycleSeconds;
  if (!preserveElapsed || !quizStartedAt) quizStartedAt = now;
  timerCycleStartedAt = now;
  timerExpiryPending = false;
  paintQuizTimer();
  timerInterval = setInterval(() => {
    const elapsedCycleSeconds = Math.max(0, Math.floor((Date.now() - timerCycleStartedAt) / 1000));
    time = cycleSeconds - elapsedCycleSeconds;
    paintQuizTimer();
    if (time <= 0 && !isAdmin) {
      clearInterval(timerInterval);
      timerInterval = null;
      time = 0;
      paintQuizTimer();
      void handleUserTimerExpiry();
    }
  }, 1000);
}

// CONTROLLO RISPOSTE
function allAnswered() {
  return answers.every(a => a.answer !== null);
}

// FINE QUIZ
async function finishQuiz(forceFinish = false) {
  if (isFinishing || (QUIZBANK_MODE && (quizAccessErrorHandled || quiz.length !== 30))) return;

  if (!forceFinish && !allAnswered()) {
    const confirmed = await showConfirm(
      "Risposte mancanti",
      "Non hai risposto a tutte le domande. Vuoi finire comunque?",
      "Si, termina",
      "Continua quiz"
    );

    if (!confirmed) return;
  }

  isFinishing = true;
  window.QuizWorkspace?.edgeGlow?.stop();
  window.QuizWorkspace?.edgeGlow?.prime();
  window.dispatchEvent(new Event("magicbook:quiz-help-close"));
  const localReviewOwner = { userId: getQuizPhone(), deviceId: getQuizDeviceId(), sessionId: learningSessionId };
  const elapsedSeconds = getElapsedQuizSeconds();
  showLoading("Controllo risultato...");

  // Count unanswered questions before sending
  const nonRisposte = answers.filter(a => a.answer === null).length;

  // Save the current quiz set so "Rifai scheda" can reuse it
  lastQuizSet = quiz.slice();

  // Validate payload integrity before sending.
  // Each entry must have a non-null id and a numeric answer (0 or 1).
  // Unanswered questions are sent as null — the server treats them as wrong.
  const payload = answers.map((a, i) => {
    const id = quiz[i]?.id ?? a.id;
    const answer = (a.answer === 1 || a.answer === 0) ? a.answer : null;
    return { id, answer };
  });

  const missingIds = payload.filter(a => a.id === null || a.id === undefined);
  if (missingIds.length > 0) {
    console.warn("[quiz] payload has entries with missing question IDs:", missingIds.length);
  }

  try {
    console.log("[quiz] submitting answers", payload.length);

    const data = await fetchQuizJson(TRIAL_MODE ? "/api/trial" : `${QUIZ_API}?action=checkQuiz`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: TRIAL_MODE || QUIZBANK_MODE ? "checkQuiz" : undefined,
        ...(QUIZBANK_MODE ? { chapters: getQuizRouteInfo().chapters, quizbankRevision } : {}),
        trialId: TRIAL_MODE ? getQuizDeviceId() : undefined,
        trialToken: TRIAL_MODE ? getQuizSessionToken() : undefined,
        phone: getQuizPhone(),
        deviceId: getQuizDeviceId(),
        answers: payload
      })
    });

    const result = normalizeQuizResult(data, payload.length);
    // Keep only answered questions with an explicit grade, on the current device.
    if (!TRIAL_MODE && !QUIZBANK_MODE && !ALL_QUIZ_MODE) {
      window.MagicBookLearningSync?.saveLocalReview?.({
        ...localReviewOwner,
        items: (Array.isArray(data.results) ? data.results : []).flatMap(item => {
          const index = quiz.findIndex(question => String(question.id) === String(item.id));
          const answer = payload[index]?.answer;
          if (index < 0 || (answer !== 0 && answer !== 1) || typeof item.correct !== "boolean") return [];
          const question = quiz[index];
          return [{ quizId: String(item.id), question: question.question, figureId: question.figure ?? item.figure,
            correct: item.correct,
            // Only a graded mistake needs a V/F prompt in the review notebook.
            ...(!item.correct ? { solution: answer === 0, translation: question.question_bd ?? question.questionBD } : {}) }];
        })
      });
    }
    result._nonRisposte = nonRisposte;
    result._elapsedSeconds = elapsedSeconds;

    clearInterval(timerInterval);
    timerExpiryPending = false;
    hideLoading();
    const returnAddress = location.pathname;
    if (window.MagicRoutes && !TRIAL_MODE) history.replaceState(history.state, "", "/risultato");
    const action = await showResult(result);
    if (window.MagicRoutes && !TRIAL_MODE) history.replaceState(history.state, "", returnAddress);

    if (action === "rifai") {
      rifaiScheda();
    } else {
      returnToBook();
    }
  } catch (err) {
    if (quizAccessErrorHandled) return;
    hideLoading();
    if (ALL_QUIZ_MODE && err.message === "all_quiz_updated") {
      clearInterval(timerInterval);
      timerExpiryPending = false;
      await showMessage("Catalogo aggiornato", "Le domande sono cambiate. Avvia un nuovo quiz per usare la versione aggiornata.");
      returnToBook();
      return;
    }
    if (QUIZBANK_MODE && err.message === "quizbank_revision_changed") {
      clearInterval(timerInterval); timerExpiryPending = false;
      const restart = await showConfirm("Scheda aggiornata", "Questa scheda è stata corretta mentre la svolgevi. Per controllare il risultato occorre ricominciare con le domande aggiornate.", "Ricomincia scheda", "Mantieni le risposte");
      if (restart) rifaiScheda();
      return;
    }
    if (QUIZBANK_MODE) timerExpiryPending = false;
    await showMessage(
      "Risultato non disponibile",
      "Non siamo riusciti a controllare il risultato. Verifica la connessione e riprova."
    );
    console.error("[quiz] finishQuiz failed:", err.message);
  } finally {
    hideLoading();
    isFinishing = false;
    schedulePendingTimerExpiry();
  }
}
