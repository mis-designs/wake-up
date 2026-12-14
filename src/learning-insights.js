(function initializeLearningInsights(root) {
  "use strict";

  const CONFIG = Object.freeze({
    endpoint: "/api/learning-insights",
    timeoutMs: 14_000,
    localStorageTimeoutMs: 1_500,
    recentReadMs: 60_000,
    pageSize: 8,
    maxLocalEvents: 250,
    validLenses: ["figure", "quiz", "parole", "argomenti", "capitoli"]
  });
  const EXPLANATION_EXTENSIONS = Object.freeze(["png", "webp", "jpg", "jpeg"]);
  const explanationAssetCache = new Map();
  const state = {
    mode: "statistics",
    lens: "figure",
    model: null,
    localReport: null,
    cachedAt: 0,
    isCached: false,
    isRefreshing: false,
    selectedKey: "",
    selectedChapter: 0,
    reviewChapter: 0,
    visibleCount: CONFIG.pageSize,
    userId: "",
    deviceId: "",
    cacheStorage: "",
    requestId: 0,
    controller: null,
    focusHeading: false
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function replaceSafeContent(element, html) {
    if (!element) return;
    const parsed = new root.DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
    element.replaceChildren(...Array.from(parsed.body.childNodes));
  }

  function normalizedUserId(value) {
    let userId = String(value || "").replace(/\D/g, "");
    if (userId.startsWith("39") && userId.length === 12) userId = userId.slice(2);
    return userId;
  }

  function readAuth() {
    try {
      const sessions = ["user_session", "session"].map(key => {
        try { return JSON.parse(root.localStorage?.getItem(key) || "null"); } catch { return null; }
      });
      const session = sessions.find(value => value?.phone) || {};
      const userId = normalizedUserId(session.phone || root.localStorage?.getItem("phone"));
      const deviceId = String(session.deviceId || root.localStorage?.getItem("deviceId") || "");
      const accessToken = String(root.localStorage?.getItem("accessToken") || session.accessToken || "");
      return userId && deviceId && accessToken ? { userId, deviceId, accessToken } : null;
    } catch {
      return null;
    }
  }

  function isModel(value) {
    if (!value || value.success !== true || !value.summary || !value.journey || !value.insight) return false;
    if (!Array.isArray(value.chapters) || value.chapters.length !== 25 || !Array.isArray(value.plan)) return false;
    const errors = value.errors;
    return Boolean(errors && ["figures", "questions", "words", "topics", "recovered"].every(key => Array.isArray(errors[key])));
  }

  function announce(message) {
    const status = root.document?.getElementById("learningInsightsStatus");
    if (status) status.textContent = String(message || "");
  }

  function formatPercent(value) {
    if (value === null || value === undefined || value === "") return "—";
    return Number.isFinite(Number(value)) ? `${Math.round(Number(value))}%` : "—";
  }

  function formatDate(value) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    return new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(date);
  }

  function plural(value, singular, pluralValue) {
    return Number(value) === 1 ? singular : pluralValue;
  }

  function clampPercent(value) {
    return Math.max(0, Math.min(100, Number(value) || 0));
  }

  function stateClass(status) {
    const allowed = new Set(["attenzione", "in_miglioramento", "recuperato", "solido", "pochi_dati", "in_pratica", "non_iniziato"]);
    const normalized = allowed.has(status) ? status : "in_pratica";
    return `is-${normalized.replace(/_/g, "-")}`;
  }

  function simpleStatusLabel(status) {
    return ({
      attenzione: "Da ripassare",
      in_miglioramento: "In miglioramento",
      recuperato: "Recuperato",
      solido: "Eccellente",
      pochi_dati: "Pochi dati",
      in_pratica: "Buono",
      non_iniziato: "Non iniziato"
    })[status] || "Pochi dati";
  }

  function iconForMode(mode) {
    if (document.documentElement.classList.contains("android-webview")) {
      return mode === "errors" ? "icons/errors.png" : "icons/Statistics.png";
    }
    return mode === "errors" ? "icons/errori-patente.png?v=cfedf73692e7" : "icons/statistiche-patente.png?v=bf425fd51a49";
  }

  function figureUrl(figureId) {
    const params = new URLSearchParams({
      kind: "figure",
      figure: String(figureId || ""),
      presentation: "numberless-v2"
    });
    return `/api/asset?${params}`;
  }

  function figureAssetId(item) {
    return String(item?.figureId || (item?.type === "figure" ? item?.id : "") || "").trim();
  }

  function explanationUrl(figureId, extension) {
    return `/api/asset?kind=explanation&figure=${encodeURIComponent(String(figureId || ""))}&value=0&ext=${encodeURIComponent(String(extension || "png"))}`;
  }

  async function findExplanationAsset(figureId) {
    const key = String(figureId || "").trim().toLowerCase();
    if (!key || typeof root.fetch !== "function") return "";
    const cached = explanationAssetCache.get(key);
    if (cached?.status === "ready") return cached.url;
    if (cached?.status === "missing") return "";
    if (cached?.promise) return cached.promise;

    const promise = (async () => {
      for (const extension of EXPLANATION_EXTENSIONS) {
        const url = explanationUrl(key, extension);
        try {
          const response = await root.fetch(url, { method: "HEAD", cache: "force-cache" });
          if (response.ok) return url;
        } catch {
          // A missing explanation is a normal content state, not a page error.
        }
      }
      return "";
    })().then(url => {
      explanationAssetCache.set(key, { status: url ? "ready" : "missing", url });
      return url;
    });
    explanationAssetCache.set(key, { status: "pending", promise });
    return promise;
  }

  function itemMetaLabel(item, chapterOverride = 0) {
    const rawType = String(item?.typeLabel || item?.type || "Ripasso").trim().toLowerCase();
    const type = ({
      figure: "FIGURA",
      figura: "FIGURA",
      question: "QUIZ",
      quiz: "QUIZ",
      word: "PAROLA",
      parola: "PAROLA",
      topic: "ARGOMENTO",
      argomento: "ARGOMENTO",
      chapter: "CAPITOLO",
      capitolo: "CAPITOLO"
    })[rawType] || String(item?.typeLabel || "Ripasso").toLocaleUpperCase("it-IT");
    const chapter = Number(item?.chapter || chapterOverride || 0);
    return chapter ? `${type} · CAP. ${chapter}` : type;
  }

  function formatQuizReference(quizId, chapter = 0) {
    const raw = String(quizId || "").trim();
    const chapterMatch = raw.match(/(?:cap|ch(?:apter)?)[_-]?0*(\d+)/i);
    const quizMatch = raw.match(/(?:^|[_-])q(?:uiz)?[_-]?0*(\d+)/i) || raw.match(/q[_-]?0*(\d+)/i);
    const chapterNumber = Number(chapterMatch?.[1] || chapter || 0);
    const quizNumber = Number(quizMatch?.[1] || 0);
    if (chapterNumber && quizNumber) return `CAP. ${chapterNumber} · QUIZ ${quizNumber}`;
    if (quizNumber) return `QUIZ ${quizNumber}`;
    if (chapterNumber) return `CAP. ${chapterNumber}`;
    return "QUIZ COLLEGATO";
  }

  function cssEscape(value) {
    if (root.CSS?.escape) return root.CSS.escape(String(value));
    return String(value).replace(/[^a-zA-Z0-9_-]/g, character => `\\${character}`);
  }

  function renderTop(mode) {
    const isErrors = mode === "errors";
    return `
      <header class="li-topbar">
        <button class="li-icon-button d-btn d-btn-ghost d-btn-square d-btn-sm" type="button" data-li-action="home" onclick="MagicBookLearningInsights.handleClick(event)" aria-label="Torna alla Home"><img src="icons/go-back.png" alt=""></button>
        <a class="li-brand" href="/home" data-li-action="home" onclick="MagicBookLearningInsights.handleClick(event)">
          <img src="${iconForMode(mode)}" alt=""><span><strong>${document.documentElement.classList.contains("android-webview") ? (isErrors ? "Errori" : "Statistiche") : "Magic Book"}</strong><small>${isErrors ? "Ripasso e recupero" : "I tuoi risultati"}</small></span>
        </a>
        <button class="li-refresh d-btn d-btn-ghost d-btn-sm" type="button" data-li-action="refresh" onclick="MagicBookLearningInsights.handleClick(event)" aria-label="${state.isRefreshing ? "Aggiornamento in corso" : "Aggiorna i dati"}" aria-busy="${state.isRefreshing}" ${state.isRefreshing ? 'aria-disabled="true"' : ""}><span class="li-refresh-icon" aria-hidden="true"><img src="assets/admin/update.png" alt=""></span><span class="li-refresh-label">${state.isRefreshing ? "Aggiorno" : "Aggiorna"}</span></button>
      </header>
      <nav class="li-route-nav" aria-label="Statistiche e ripasso">
        <button class="d-btn d-btn-ghost d-btn-sm" type="button" data-li-route="statistics" onclick="MagicBookLearningInsights.handleClick(event)" ${!isErrors ? 'aria-current="page"' : ""}><img src="${iconForMode("statistics")}" alt=""><span>Statistiche</span></button>
        <button class="d-btn d-btn-ghost d-btn-sm" type="button" data-li-route="errors" onclick="MagicBookLearningInsights.handleClick(event)" ${isErrors ? 'aria-current="page"' : ""}><img src="${iconForMode("errors")}" alt=""><span>Errori</span></button>
      </nav>`;
  }

  function freshnessBanner() {
    if (!state.model) return "";
    return resultScope(state.model);
  }

  function renderSkeleton() {
    const cells = Array.from({ length: 25 }, () => "<span></span>").join("");
    return `
      <div class="li-shell">
        ${renderTop(state.mode)}
        <main class="li-main li-skeleton" aria-hidden="true">
          <div class="li-skeleton-heading"><span></span><span></span></div>
          <div class="li-skeleton-top"><div class="li-skeleton-overview"><span></span><span></span><span></span><span></span></div><div class="li-skeleton-action"><span></span><span></span></div></div>
          <div class="li-skeleton-matrix">${cells}</div>
        </main>
        <p class="li-loading-copy magic-loading-indicator" role="status">
          <span class="magic-loading-indicator__media" aria-hidden="true"><img class="magic-loading-indicator__image" src="icons/loading_headlight.gif" alt=""></span>
          <span class="magic-loading-indicator__label">Carico i tuoi risultati…</span>
        </p>
      </div>`;
  }

  function metric(label, value, note, modifier = "") {
    return `<div class="li-metric ${modifier}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(note)}</small></div>`;
  }

  function catalogQuizCount(model) {
    return Number(model.dataQuality?.catalogQuizCount || model.dataQuality?.quizCatalogCount || 0);
  }

  function recentComparison(summary) {
    const recent = Number(summary.recentAccuracyPct);
    const overall = Number(summary.overallAccuracyPct);
    const recentCount = Number(summary.recentWindowSize || 0);
    if (!recentCount || !Number.isFinite(recent) || !Number.isFinite(overall)) return "Fai un quiz per vedere il risultato.";
    const delta = Math.round(recent - overall);
    if (delta >= 5) return "Negli ultimi quiz stai migliorando.";
    if (delta <= -5) return "Negli ultimi quiz hai fatto più errori del solito.";
    return "Il risultato degli ultimi quiz è stabile.";
  }

  function startedChapterCount(model) {
    return (model.chapters || []).filter(chapter => Number(chapter.attempts || 0) > 0).length;
  }

  function plainItemReason(item) {
    const attempts = Number(item?.attempts || 0);
    const wrong = Number(item?.wrong || 0);
    const differentQuizWrong = Number(item?.differentQuizWrong || 0);
    const activeErrors = Number(item?.activeErrors || 0);
    if (item?.status === "in_miglioramento") return "Le risposte più recenti stanno andando meglio.";
    if (item?.type === "figure") {
      if (differentQuizWrong > 1) return `Hai sbagliato ${differentQuizWrong} quiz diversi che usano questa figura.`;
      return wrong ? `${wrong} ${plural(wrong, "errore", "errori")} nei quiz che usano questa figura.` : "Ripassa la figura e riprova i quiz collegati.";
    }
    if (item?.type === "word") return wrong ? `Questa parola compare in ${wrong} ${plural(wrong, "risposta sbagliata", "risposte sbagliate")}.` : "Ripassa il significato di questa parola.";
    if (item?.type === "topic") return wrong ? `Hai fatto ${wrong} ${plural(wrong, "errore", "errori")} in questo argomento.` : "Ripassa questo argomento prima del prossimo quiz.";
    if (item?.type === "chapter") return activeErrors ? `${activeErrors} ${plural(activeErrors, "elemento da ripassare", "elementi da ripassare")} in questo capitolo.` : "Le risposte recenti stanno migliorando.";
    return attempts ? `${wrong} ${plural(wrong, "errore", "errori")} su ${attempts} ${plural(attempts, "tentativo", "tentativi")}.` : "Riprova questo quiz.";
  }

  function planActionLabel(item) {
    if (item?.action === "dictionary") return "Ripassa la parola";
    if (item?.action === "figure") return "Riprova con la figura";
    return "Ripassa adesso";
  }

  function planActionButton(item, label = planActionLabel(item)) {
    return `<button class="li-primary-action d-btn d-btn-primary d-btn-sm" type="button" data-li-plan-action="${escapeHtml(item.action)}" data-entity-id="${escapeHtml(item.entityId)}" data-chapter="${Number(item.chapter || 0)}" data-title="${escapeHtml(item.title)}" onclick="MagicBookLearningInsights.handleClick(event)">${escapeHtml(label)}<img src="icons/next.png" alt=""></button>`;
  }

  function renderOverview(model) {
    const summary = model.summary;
    const catalogCount = catalogQuizCount(model);
    const recentValue = Number(summary.recentWindowSize || 0) ? formatPercent(summary.recentAccuracyPct) : "—";
    const answered = Number(summary.totalAnswers || 0);
    const correct = Number(summary.totalCorrect || 0);
    return `
      <section class="li-overview" aria-labelledby="learningInsightsHeading">
        <header class="li-page-heading"><p class="li-kicker">Statistiche</p><h1 id="learningInsightsHeading" tabindex="-1">Come stai andando?</h1><p>Qui trovi i risultati utili per scegliere cosa fare adesso.</p></header>
        <div class="li-recent-score">
          <div><span>Ultimi ${Number(summary.recentWindowSize || 0)} quiz</span><strong>${recentValue}</strong><p>${escapeHtml(recentComparison(summary))}</p></div>
          <div class="li-score-track" role="progressbar" aria-label="Risposte corrette negli ultimi quiz" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${clampPercent(summary.recentAccuracyPct)}"><span style="--li-score:${clampPercent(summary.recentAccuracyPct)}%"></span></div>
        </div>
        <div class="li-metric-grid" aria-label="Riepilogo dei risultati">
          ${metric("Risposte corrette", answered ? `${correct} / ${answered}` : "—", answered ? formatPercent(summary.overallAccuracyPct) : "Nessuna risposta")}
          ${metric("Quiz fatti", `${Number(summary.uniqueQuizSeen || 0)}`, catalogCount ? `${formatPercent(summary.quizCoveragePct)} dei quiz disponibili` : "Quiz diversi")}
          ${metric("Capitoli iniziati", `${startedChapterCount(model)} / 25`, "Puoi continuare da dove eri rimasto")}
          ${metric("Da ripassare", `${Number(summary.activeErrors || 0)}`, `${Number(summary.recoveredThisWeek || 0)} recuperati questa settimana`, Number(summary.activeErrors || 0) ? "is-attention" : "is-positive")}
        </div>
      </section>`;
  }

  function renderReviewNow(model) {
    const planItem = Array.isArray(model.plan) ? model.plan[0] : null;
    const needed = Math.max(0, Number(model.minimumAnswers || 0) - Number(model.summary?.totalAnswers || 0));
    const nextChapter = [...model.chapters].sort((a, b) => Number(a.attempts || 0) - Number(b.attempts || 0) || Number(a.chapter) - Number(b.chapter))[0] || { chapter: 1, title: "Capitolo 1" };
    if (planItem) return `
      <aside class="li-review-now" aria-labelledby="liReviewNowTitle">
        <p class="li-kicker">Da ripassare</p><h2 id="liReviewNowTitle">${escapeHtml(planItem.title)}</h2>${planItem.titleBn ? `<p lang="bn" class="li-bangla-title">${escapeHtml(planItem.titleBn)}</p>` : ""}<p>${escapeHtml(plainItemReason(planItem))}</p><div class="li-review-meta"><span>${Number(planItem.estimatedMinutes || 0)} min</span>${planItem.chapter ? `<span>Capitolo ${Number(planItem.chapter)}</span>` : ""}</div>${planActionButton(planItem)}
      </aside>`;
    if (model.state === "empty") return `
      <aside class="li-review-now is-quiet" aria-labelledby="liReviewNowTitle"><p class="li-kicker">Inizia qui</p><h2 id="liReviewNowTitle">Fai il primo quiz</h2><p>Dopo le prime risposte vedrai cosa stai imparando e cosa ripassare.</p><button class="li-primary-action d-btn d-btn-primary d-btn-sm" type="button" data-li-action="start-quiz" data-chapter="1" onclick="MagicBookLearningInsights.handleClick(event)">Inizia il capitolo 1<img src="icons/next.png" alt=""></button></aside>`;
    if (model.state === "insufficient") return `
      <aside class="li-review-now is-quiet" aria-labelledby="liReviewNowTitle"><p class="li-kicker">Continua così</p><h2 id="liReviewNowTitle">Servono ancora alcuni quiz</h2><p>Ancora ${needed} ${plural(needed, "risposta", "risposte")} per mostrarti un ripasso più preciso.</p><button class="li-primary-action d-btn d-btn-primary d-btn-sm" type="button" data-li-action="start-quiz" data-chapter="${nextChapter.chapter}" onclick="MagicBookLearningInsights.handleClick(event)">Continua con il capitolo ${nextChapter.chapter}<img src="icons/next.png" alt=""></button></aside>`;
    return `
      <aside class="li-review-now is-positive" aria-labelledby="liReviewNowTitle"><p class="li-kicker">Continua così</p><h2 id="liReviewNowTitle">Niente di urgente da ripassare</h2><p>Puoi continuare con il prossimo capitolo o rifare un quiz.</p><button class="li-primary-action d-btn d-btn-primary d-btn-sm" type="button" data-li-action="start-quiz" data-chapter="${nextChapter.chapter}" onclick="MagicBookLearningInsights.handleClick(event)">Continua con un quiz<img src="icons/next.png" alt=""></button></aside>`;
  }

  function renderProgressGroups(model) {
    const good = (model.chapters || []).filter(chapter => ["solido", "in_miglioramento"].includes(chapter.status)).sort((a, b) => Number(b.recentAccuracyPct || 0) - Number(a.recentAccuracyPct || 0)).slice(0, 3);
    const review = (model.chapters || []).filter(chapter => chapter.status === "attenzione").sort((a, b) => Number(b.activeErrors || 0) - Number(a.activeErrors || 0)).slice(0, 3);
    const rows = (items, emptyCopy) => items.length
      ? `<ul>${items.map(chapter => `<li><span>${String(chapter.chapter).padStart(2, "0")}</span><p><strong>${escapeHtml(chapter.title)}</strong><small>${simpleStatusLabel(chapter.status)} · ${Number(chapter.attempts || 0)} ${plural(chapter.attempts, "tentativo", "tentativi")}</small></p></li>`).join("")}</ul>`
      : `<p class="li-group-empty">${escapeHtml(emptyCopy)}</p>`;
    return `<section class="li-progress-groups" aria-label="Capitoli principali"><div class="is-good"><header><span aria-hidden="true"></span><h2>Stai andando bene</h2></header>${rows(good, model.state === "ready" ? "Continua i quiz per mantenere i risultati." : "Fai ancora qualche quiz: qui vedrai i capitoli che vanno meglio.")}</div><div class="is-review"><header><span aria-hidden="true"></span><h2>Da ripassare</h2></header>${rows(review, model.state === "ready" ? "Nessun capitolo urgente da ripassare." : "Servono ancora alcuni quiz per consigliarti un capitolo.")}</div></section>`;
  }

  function chapterDetail(chapter) {
    if (!chapter) return "";
    const recent = chapter.recentAccuracyPct === null || chapter.recentAccuracyPct === undefined ? "—" : formatPercent(chapter.recentAccuracyPct);
    const accuracy = chapter.accuracyPct === null || chapter.accuracyPct === undefined ? "—" : formatPercent(chapter.accuracyPct);
    return `
      <aside id="liChapterDetail" class="li-chapter-detail" aria-label="Dettaglio capitolo ${chapter.chapter}">
        <button class="li-chapter-detail-close" type="button" data-li-chapter="${chapter.chapter}" onclick="MagicBookLearningInsights.handleClick(event)" aria-label="Chiudi dettaglio capitolo"><span aria-hidden="true"></span></button>
        <div class="li-chapter-detail-copy"><div class="li-detail-title">${chapter.localOnly ? '<span class="li-state">Risultati recenti</span>' : `<span class="li-state ${stateClass(chapter.status)}">${simpleStatusLabel(chapter.status)}</span>`}<small>Capitolo ${chapter.chapter}</small></div><h3 tabindex="-1">${escapeHtml(chapter.title)}</h3>${chapter.titleBn ? `<p lang="bn" class="li-bangla-title">${escapeHtml(chapter.titleBn)}</p>` : ""}</div>
        <dl><div><dt>Risposte valutate</dt><dd>${Number(chapter.attempts || 0)}</dd></div><div><dt>Risposte corrette</dt><dd>${accuracy}</dd></div>${chapter.localOnly ? `<div><dt>Domande da rivedere</dt><dd>${chapter.attempts ? Number(chapter.activeErrors || 0) : "—"}</dd></div>` : `<div><dt>Quiz visti</dt><dd>${formatPercent(chapter.coveragePct)}</dd></div><div><dt>Ultimi quiz</dt><dd>${recent}</dd></div><div><dt>Da ripassare</dt><dd>${Number(chapter.activeErrors || 0)}</dd></div><div><dt>Recuperati</dt><dd>${Number(chapter.resolvedErrors || 0)}</dd></div>`}</dl>
        <div class="li-detail-actions"><button class="li-primary-action d-btn d-btn-primary d-btn-sm" type="button" data-li-action="start-quiz" data-chapter="${chapter.chapter}" onclick="MagicBookLearningInsights.handleClick(event)">Fai il quiz</button><button class="li-secondary-action d-btn d-btn-ghost d-btn-sm" type="button" data-li-action="open-book" data-chapter="${chapter.chapter}" onclick="MagicBookLearningInsights.handleClick(event)">Ripassa il capitolo</button></div>
      </aside>`;
  }

  function chapterNode(chapter) {
    const selected = state.selectedChapter === chapter.chapter;
    return `<li><button type="button" class="li-chapter-cell ${stateClass(chapter.status)} ${selected ? "is-selected" : ""}" data-li-chapter="${chapter.chapter}" onclick="MagicBookLearningInsights.handleClick(event)" aria-expanded="${selected}" ${selected ? 'aria-controls="liChapterDetail"' : ""}><span class="li-chapter-number">${String(chapter.chapter).padStart(2, "0")}</span><span class="li-chapter-copy"><strong>${escapeHtml(chapter.title)}</strong><small>${simpleStatusLabel(chapter.status)}</small></span>${Number(chapter.activeErrors || 0) ? `<span class="li-chapter-count" aria-label="${Number(chapter.activeErrors)} da ripassare">${Number(chapter.activeErrors)}</span>` : ""}</button></li>`;
  }

  function renderChapterMatrix(model) {
    const selected = model.chapters.find(chapter => chapter.chapter === state.selectedChapter);
    const started = startedChapterCount(model);
    const reviewCount = model.chapters.filter(chapter => chapter.status === "attenzione").length;
    return `
      <section class="li-chapters" aria-labelledby="liChaptersTitle">
        <header class="li-section-heading"><div><h2 id="liChaptersTitle">I tuoi 25 capitoli</h2><p>${started} iniziati · ${reviewCount} da ripassare. Tocca un capitolo per vedere i dettagli.</p></div><div class="li-legend" aria-label="Stato dei capitoli"><span class="is-solido">Eccellente</span><span class="is-in-pratica">Buono</span><span class="is-in-miglioramento">In miglioramento</span><span class="is-attenzione">Da ripassare</span><span class="is-pochi-dati">Pochi dati</span><span class="is-non-iniziato">Non iniziato</span></div></header>
        <div class="li-chapter-workspace ${selected ? "is-open" : ""}"><ol class="li-chapter-matrix">${model.chapters.map(chapterNode).join("")}</ol>${chapterDetail(selected)}</div>
      </section>`;
  }

  function renderStatistics(model) {
    return renderStudyDashboard(model);
  }

  function renderLocalReport(report) {
    const model = localStudyModel(report);
    return state.mode === "errors" ? renderReviewNotebook(model) : renderStudyDashboard(model);
  }

  // Presentation only: never upload this bounded, graded snapshot as a server model.
  // capN_qN is the canonical Magic Book ID, verified against the private catalog in tests.
  function localChapter(quizId) {
    const match = /^cap([1-9]|1\d|2[0-5])_q[1-9]\d*$/.exec(String(quizId));
    return match ? Number(match[1]) : 0;
  }

  function localStudyModel(report) {
    const entries = [...new Map((report?.entries || []).filter(item =>
      item && typeof item.correct === "boolean" && item.quizId && Number.isFinite(item.at)
    ).map(item => [item.key || `${item.at}:${item.quizId}`, item])).values()].sort((a, b) => a.at - b.at);
    const latest = new Map();
    const misses = new Map();
    const batches = new Map();
    const titles = typeof CHAPTER_TITLES !== "undefined" ? CHAPTER_TITLES : [];
    const chapters = Array.from({ length: 25 }, (_, index) => ({ chapter: index + 1,
      title: titles[index] || `Capitolo ${index + 1}`, attempts: 0, correct: 0, wrong: 0, activeErrors: 0,
      accuracyPct: null, status: "non_iniziato", localOnly: true }));
    entries.forEach(item => {
      latest.set(item.quizId, item);
      if (!item.correct) misses.set(item.quizId, (misses.get(item.quizId) || 0) + 1);
      const chapter = chapters[localChapter(item.quizId) - 1];
      if (chapter) { chapter.attempts++; chapter[item.correct ? "correct" : "wrong"]++; }
      const suffix = `:${item.quizId}`;
      const batchId = item.key?.endsWith(suffix) ? item.key.slice(0, -suffix.length) : String(item.at);
      const batch = batches.get(batchId) || { at: item.at, correct: 0, total: 0 };
      batch.at = Math.max(batch.at, item.at); batch.total++; if (item.correct) batch.correct++;
      batches.set(batchId, batch);
    });
    const errors = [...latest.values()].filter(item => !item.correct).reverse();
    errors.forEach(item => { const chapter = chapters[localChapter(item.quizId) - 1]; if (chapter) chapter.activeErrors++; });
    chapters.forEach(chapter => {
      if (!chapter.attempts) return;
      chapter.accuracyPct = chapter.correct / chapter.attempts * 100;
      chapter.status = "in_pratica"; // No mastery classification from a short local history.
    });
    for (const item of latest.values()) {
      const chapter = chapters[localChapter(item.quizId) - 1];
      if (chapter) chapter.quizzesSeen = (chapter.quizzesSeen || 0) + 1;
    }
    const reviewQueue = errors.map(item => ({id:item.quizId, chapter:localChapter(item.quizId),
      question:item.question, figureId:item.figureId, wrong:misses.get(item.quizId)})).sort((a,b) => b.wrong-a.wrong);
    const correct = entries.filter(item => item.correct).length;
    return { localOnly: true, storage: report?.storage, generatedAt: entries.at(-1)?.at || null,
      chapters, reviewQueue, correctedQuestions: misses.size - errors.length, localErrors: errors, batches: [...batches.values()].sort((a, b) => a.at - b.at),
      summary: { totalAnswers: entries.length, totalCorrect: correct, totalWrong: entries.length - correct,
        overallAccuracyPct: entries.length ? correct / entries.length * 100 : null,
        uniqueQuizSeen: latest.size, activeErrors: errors.length },
      unknownChapterAnswers: entries.filter(item => !localChapter(item.quizId)).length };
  }

  function resultScope(model) {
    const updatedAt = model.generatedAt || state.cachedAt;
    const date = updatedAt ? formatDate(updatedAt) : "";
    const local = model.localOnly;
    const partial = local || model.dataQuality?.sourceTruncated;
    return `<details class="li-result-scope"><summary>${partial ? "Risultati recenti" : "Risultati disponibili"}${date ? ` · ${escapeHtml(date)}` : ""}<span>Come vengono calcolati</span></summary><p>${local
      ? "Sono incluse le risposte date, già valutate e salvate nelle ultime 24 ore su questo dispositivo, fino a 250. Le risposte in attesa di correzione non entrano nelle percentuali. Lo storico degli altri dispositivi o dei giorni precedenti potrebbe non essere incluso."
      : "Le percentuali confrontano le risposte corrette con tutte le risposte valutate nello storico disponibile. Ripetere una domanda conta come un nuovo tentativo. Non sono una previsione del risultato d’esame."}${state.isCached && !local ? " Stai vedendo l’ultimo aggiornamento disponibile; i quiz più recenti potrebbero non essere ancora inclusi." : ""}${model.storage === "memory" ? " In questa sessione il salvataggio permanente non è disponibile: questi risultati restano consultabili finché la pagina rimane aperta." : ""}</p></details>`;
  }

  function accuracyRing(summary) {
    const total = Number(summary.totalAnswers || 0);
    const correct = Number(summary.totalCorrect || 0);
    const pct = total ? clampPercent(correct / total * 100) : null;
    return `<div class="li-accuracy-ring" style="--li-ring-value:${pct || 0}%" role="img" aria-label="${total ? `${Math.round(pct)}% di risposte corrette: ${correct} su ${total}` : "Percentuale non ancora disponibile"}"><div><strong>${pct === null ? "—" : Math.round(pct)}${pct === null ? "" : "<small>%</small>"}</strong><span>risposte corrette</span></div></div>`;
  }

  function dashboardHeading(model, errors = false) {
    return `<header class="li-dashboard-heading"><div><p class="li-kicker">${errors ? "Impara dagli errori" : "Il tuo percorso"}</p><h1 id="learningInsightsHeading" tabindex="-1">${errors ? "Un passo alla volta, meno errori." : "Guarda i tuoi progressi."}</h1><p>${errors ? "Rivedi le domande e scegli il capitolo da allenare." : "Scopri cosa sai già e dove concentrare il prossimo ripasso."}</p></div>${resultScope(model)}</header>`;
  }

  function scorePanel(model) {
    const s = model.summary;
    const total = Number(s.totalAnswers || 0);
    return `<section class="li-chart-card li-score-panel" aria-labelledby="liAccuracyTitle"><header><p class="li-kicker">Le tue risposte</p><h2 id="liAccuracyTitle">Ogni risposta conta</h2></header><div class="li-score-visual">${accuracyRing(s)}<dl class="li-score-legend"><div><dt><i class="li-chart-key is-correct" aria-hidden="true"></i>Corrette</dt><dd>${total ? Number(s.totalCorrect || 0) : "—"}</dd></div><div><dt><i class="li-chart-key is-wrong" aria-hidden="true"></i>Sbagliate</dt><dd>${total ? Number(s.totalWrong || 0) : "—"}</dd></div></dl></div><footer>${total ? `<strong>${Number(s.totalCorrect || 0)} / ${total}</strong> risposte corrette · ${Number(s.uniqueQuizSeen || 0)} domande diverse` : "Concludi un quiz per vedere il tuo primo risultato."}</footer></section>`;
  }

  function activityPanel(model) {
    if (!model.localOnly) {
      const s = model.summary;
      const values = [
        { label: "Tutte le risposte", total: Number(s.totalAnswers || 0), pct: s.overallAccuracyPct },
        { label: `Ultime ${Number(s.recentWindowSize || 0)} risposte`, total: Number(s.recentWindowSize || 0), pct: s.recentAccuracyPct }
      ];
      return `<section class="li-chart-card li-activity-panel"><header><p class="li-kicker">Il confronto</p><h2>Come stanno andando le ultime risposte?</h2><p>Percentuale di risposte corrette, da 0 a 100%.</p></header><div class="li-comparison-bars">${values.map(row => `<div><span>${escapeHtml(row.label)}</span><strong>${row.total ? formatPercent(row.pct) : "—"}</strong><div class="li-chart-track" aria-hidden="true"><span style="width:${row.total ? clampPercent(row.pct) : 0}%"></span></div></div>`).join("")}</div><footer>${Number(s.recentWindowSize || 0) ? escapeHtml(recentComparison(s)) : "Le prossime correzioni daranno forma al tuo andamento."}</footer></section>`;
    }
    const batches = model.batches.slice(-8);
    return `<section class="li-chart-card li-activity-panel"><header><p class="li-kicker">La tua pratica</p><h2>Le ultime correzioni</h2><p>Risposte corrette nelle correzioni disponibili · scala 0–100%.</p></header>${batches.length ? `<div class="li-session-chart"><div class="li-chart-scale" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div><ol class="li-session-bars" style="--li-bar-count:${batches.length}">${batches.map((batch, index) => {
      const pct = Math.round(batch.correct / batch.total * 100);
      const time = new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit" }).format(new Date(batch.at));
      return `<li><div class="li-session-bar-area"><div class="li-session-fill" style="height:${pct}%" aria-hidden="true"></div><strong>${pct}%</strong></div><span>${time}</span><small>${batch.correct}/${batch.total}</small><span class="sr-only">Correzione ${index + 1}, ${escapeHtml(formatDate(batch.at))}: ${batch.correct} corrette su ${batch.total}</span></li>`;
    }).join("")}</ol></div>` : `<div class="li-chart-empty"><strong>Il prossimo quiz è il tuo punto di partenza.</strong><p>Qui vedrai i risultati delle correzioni, una dopo l’altra.</p></div>`}<footer>${batches.length ? `${batches.length} ${plural(batches.length, "correzione disponibile", "correzioni disponibili")} nelle ultime 24 ore${model.batches.length > 8 ? " · mostrate le ultime 8" : ""}. I numeri sotto ogni barra indicano corrette / totale.` : "Non ci sono ancora correzioni disponibili in questa vista."}</footer></section>`;
  }

  function nextStudyPanel(model) {
    const targets = model.chapters.filter(chapter => Number(chapter.activeErrors || 0) > 0)
      .sort((a, b) => b.activeErrors - a.activeErrors || a.chapter - b.chapter);
    const target = targets[0];
    const reviewNoun = model.localOnly ? ["domanda da rivedere", "domande da rivedere"] : ["elemento da ripassare", "elementi da ripassare"];
    const total = Number(model.summary.totalAnswers || 0);
    return `<aside class="li-chart-card li-next-study"><p class="li-kicker">Il prossimo passo</p><h2>${target ? "Un capitolo da rinforzare" : total ? "Continua ad allenarti" : "Comincia da un quiz"}</h2><p>${target ? `Nel capitolo ${target.chapter} ci sono ${target.activeErrors} ${plural(target.activeErrors, ...reviewNoun)}. Un ripasso mirato ti aiuta a riconoscerle.` : total ? "Scegli un capitolo e metti di nuovo alla prova quello che hai imparato." : "Dopo la correzione ritroverai qui percentuali, capitoli e domande da ripassare."}</p>${target ? `<div class="li-next-chapter"><span>${String(target.chapter).padStart(2, "0")}</span><strong>${escapeHtml(target.title)}</strong></div>` : ""}<button class="li-primary-action d-btn d-btn-primary" type="button" data-li-action="${target ? "start-quiz" : "home"}" ${target ? `data-chapter="${target.chapter}"` : ""} onclick="MagicBookLearningInsights.handleClick(event)">${target ? "Allenati su questo capitolo" : "Scegli un quiz"}<img src="icons/next.png" alt=""></button></aside>`;
  }

  function chapterCharts(model, errorsOnly = false) {
    const rows = errorsOnly ? model.chapters.filter(chapter => Number(chapter.activeErrors || 0) > 0) : model.chapters;
    const maxErrors = Math.max(1, ...rows.map(row => Number(row.activeErrors || 0)));
    const reviewNoun = model.localOnly ? ["domanda da rivedere", "domande da rivedere"] : ["elemento da ripassare", "elementi da ripassare"];
    const selected = model.chapters.find(chapter => Number(chapter.chapter) === state.selectedChapter);
    return `<section class="li-chart-card li-chapter-results" aria-labelledby="liChaptersTitle"><header class="li-section-heading"><div><p class="li-kicker">Capitolo per capitolo</p><h2 id="liChaptersTitle">${errorsOnly ? "Dove concentrare il ripasso" : "La mappa dei tuoi risultati"}</h2><p>${errorsOnly ? (model.localOnly ? "Domande da rivedere nell’ultima risposta disponibile." : "Domande, figure e parole da ripassare per capitolo.") : "Percentuale di risposte corrette. Tocca un capitolo per continuare."}</p></div><span class="li-scope-tag">${model.chapters.filter(chapter => Number(chapter.attempts || 0) > 0).length} capitoli affrontati</span></header>
      ${rows.length ? `<ol class="li-chapter-bars">${rows.map(chapter => {
        const total = Number(chapter.attempts || 0);
        const pct = total ? clampPercent(chapter.accuracyPct) : 0;
        const value = errorsOnly ? Number(chapter.activeErrors || 0) : pct;
        const width = errorsOnly ? value / maxErrors * 100 : value;
        return `<li><button type="button" class="li-chapter-bar ${state.selectedChapter === chapter.chapter ? "is-selected" : ""}" data-li-chapter="${chapter.chapter}" onclick="MagicBookLearningInsights.handleClick(event)" aria-expanded="${state.selectedChapter === chapter.chapter}" ${state.selectedChapter === chapter.chapter ? 'aria-controls="liChapterDetail"' : ""}><span class="li-chart-chapter-number">${String(chapter.chapter).padStart(2, "0")}</span><span class="li-chart-chapter-copy"><strong>${escapeHtml(chapter.title)}${chapter.titleBn ? `<span class="li-road-map-bn" lang="bn">${escapeHtml(chapter.titleBn)}</span>` : ""}</strong><small>${errorsOnly ? `${value} ${plural(value, ...reviewNoun)}` : total ? `${Number(chapter.correct || 0)} corrette su ${total}` : model.localOnly ? "Nessun risultato recente" : "Non ancora affrontato"}</small><span class="li-chart-track ${errorsOnly ? "is-review" : ""}" aria-hidden="true"><span style="width:${width}%"></span></span></span><b>${errorsOnly ? value : total ? `${Math.round(pct)}%` : "—"}</b></button></li>`;
      }).join("")}</ol>` : `<div class="li-chart-empty"><p>${Number(model.summary.totalAnswers || 0) ? "Nei capitoli riconosciuti non ci sono domande da rivedere." : "Concludi un quiz per scoprire quali capitoli ripassare."}</p></div>`}
      ${model.unknownChapterAnswers ? `<p class="li-chart-footnote">${model.unknownChapterAnswers} ${plural(model.unknownChapterAnswers, "risposta è inclusa", "risposte sono incluse")} nel totale ma non nel grafico per capitolo: il capitolo non è disponibile.</p>` : ""}${chapterDetail(selected)}</section>`;
  }

  function bnCount(n) { return Number(n).toLocaleString("bn-BD"); }

  function chapterName(chapter) {
    const name = String(chapter?.title || "").toLocaleLowerCase("it");
    return escapeHtml(name.charAt(0).toLocaleUpperCase("it") + name.slice(1));
  }

  function rankedReviewChapters(model) {
    return model.chapters.map(chapter => {
      const questions = model.reviewQueue.filter(q => q.chapter === chapter.chapter);
      return {chapter, count: questions.length, repeated: questions.filter(q => q.wrong > 1).length};
    }).filter(row => row.count).sort((a,b) => b.count - a.count || b.repeated - a.repeated || a.chapter.chapter - b.chapter.chapter);
  }

  function roadHeading(model, errors) {
    const partial = model.localOnly ? "Su questo dispositivo · এই ডিভাইসে গত ২৪ ঘণ্টা" : model.dataQuality?.sourceTruncated ? "Storico parziale · সাম্প্রতিক ফলাফল" : state.isCached ? "Ultimi risultati salvati · সংরক্ষিত ফলাফল" : "";
    return `<header class="li-road-heading"><h1 id="learningInsightsHeading" tabindex="-1">${errors ? "I tuoi errori" : "Statistiche"} <span lang="bn">${errors ? "আপনার ভুলগুলো" : "আপনার অগ্রগতি"}</span></h1><p>Quiz Magic Book <span lang="bn">· ম্যাজিক বুকের কুইজের ফল</span>${partial ? ` · ${partial}` : ""}</p>${resultScope(model)}</header>`;
  }

  function reviewAction(chapter, text, bangla) {
    return `<button type="button" class="li-road-action" data-li-review-chapter="${Number(chapter)}" onclick="MagicBookLearningInsights.handleClick(event)">${text} <span lang="bn">${bangla}</span></button>`;
  }

  function practiceAction(chapter) {
    return `<button type="button" class="li-road-action" data-li-action="start-quiz" data-chapter="${Number(chapter)}" onclick="MagicBookLearningInsights.handleClick(event)">Fai il quiz <span lang="bn">কুইজ করুন</span></button>`;
  }

  function studyRoadmap(model) {
    const ranked = rankedReviewChapters(model);
    const first = ranked[0];
    const attempted = model.summary.totalAnswers;
    const ungrouped = !first && model.reviewQueue.length > 0;
    const next = first?.chapter || model.chapters.find(ch => !ch.attempts) || model.chapters[0];
    const strength = model.chapters.filter(ch => ch.quizzesSeen >= 5 && ch.accuracyPct >= 80 &&
      (ch.recentAccuracyPct ?? ch.accuracyPct) >= 80 && !ranked.some(r => r.chapter.chapter === ch.chapter))
      .sort((a,b) => b.quizzesSeen - a.quizzesSeen || b.accuracyPct - a.accuracyPct)[0];
    const fixed = model.correctedQuestions;
    return `<section class="li-road-layout" aria-label="Percorso di studio"><article class="li-road-lead">
      <p class="li-road-label">${first ? "Da ripassare per primo" : attempted ? "Prossimo allenamento" : "Il tuo primo quiz"} <span lang="bn">${first ? "আগে ঝালিয়ে নিন" : "এখান থেকে শুরু করুন"}</span></p>
      <h2>${ungrouped ? "Le tue domande" : chapterName(next)}</h2>${!ungrouped && next.titleBn ? `<p class="li-road-chapter-bn" lang="bn">${escapeHtml(next.titleBn)}</p>` : ""}
      ${ungrouped ? `<p>Rivedi le domande salvate su questo dispositivo.</p><p lang="bn">এই ডিভাইসে সংরক্ষিত ভুল প্রশ্নগুলো আবার দেখুন।</p>${reviewAction(0,"Apri gli errori","ভুলগুলো দেখুন")}` : first ? `<p class="li-road-reason">${first.count} ${plural(first.count,"domanda da rivedere","domande da rivedere")}${first.repeated ? ` · ${first.repeated} ${plural(first.repeated,"sbagliata","sbagliate")} più volte` : ""}.</p><p lang="bn">এই অধ্যায়ে ${bnCount(first.count)}টি প্রশ্নে আপনার শেষ উত্তর ভুল ছিল।${first.repeated ? ` এর মধ্যে ${bnCount(first.repeated)}টিতে একাধিকবার ভুল হয়েছে।` : ""}</p>${reviewAction(next.chapter,"Rivedi gli errori","ভুলগুলো দেখুন")}` :
      `<p>${attempted ? "Nessuna domanda da rivedere nei risultati disponibili. Puoi proseguire con questo capitolo." : "Dopo il primo quiz troverai qui le domande su cui esercitarti."}</p><p lang="bn">${attempted ? "এখন ভুলের তালিকা খালি। এই অধ্যায়ে অনুশীলন করুন।" : "প্রথম কুইজের পর কোন প্রশ্নগুলো আবার অনুশীলন করবেন, তা এখানে দেখতে পাবেন।"}</p>${practiceAction(next.chapter)}`}
      </article><aside class="li-road-strength"><p class="li-road-label">Dove vai bene <span lang="bn">যেখানে আপনি ভালো করছেন</span></p>
      ${strength ? `<h2>${chapterName(strength)}</h2><p lang="bn">${escapeHtml(strength.titleBn || "")}</p><p>${strength.correct} risposte corrette su ${strength.attempts}.</p><p lang="bn">${bnCount(strength.quizzesSeen)}টি আলাদা প্রশ্নে অনুশীলন করেছেন। ${bnCount(strength.attempts)}টি উত্তরের মধ্যে ${bnCount(strength.correct)}টি সঠিক।</p>` :
      `<p>Servono più domande diverse per individuare un punto di forza.</p><p lang="bn">কোন অধ্যায়ে আপনি ভালো করছেন, তা বুঝতে আরও কয়েকটি আলাদা প্রশ্নের উত্তর দিন।</p>`}
      ${fixed ? `<div class="li-road-recovered"><strong>${fixed} ${plural(fixed,"domanda corretta","domande corrette")} al nuovo tentativo · in totale</strong><span lang="bn">সব অধ্যায় মিলিয়ে, আগে ভুল হয়েছিল এমন ${bnCount(fixed)}টি প্রশ্নের সঠিক উত্তর দিয়েছেন।</span></div>` : ""}
      </aside></section>${ranked.length > 1 ? `<section class="li-road-follow"><h2>Poi ripassa <span lang="bn">এরপর অনুশীলন করুন</span></h2>${ranked.slice(1,3).map(row => reviewAction(row.chapter.chapter,chapterName(row.chapter) + " · " + row.count, escapeHtml(row.chapter.titleBn || "") + " · " + bnCount(row.count) + "টি প্রশ্ন")).join("")}</section>` : ""}`;
  }

  function reviewQuestion(q) {
    const count = q.wrong > 1 ? `${q.wrong} volte · <span lang="bn">${bnCount(q.wrong)} বার ভুল</span>` : `Un errore · <span lang="bn">একবার ভুল</span>`;
    const example = q.note?.kind === "example";
    const note = q.note ? `<aside class="li-road-note" hidden>
      <strong>${example ? "Una frase vera sullo stesso segnale" : "Perché"} <span lang="bn">${example ? "এই সংকেত সম্পর্কে সঠিক তথ্য" : "কারণ"}</span></strong>
      <p>${escapeHtml(q.note.it)}</p><p lang="bn">${escapeHtml(q.note.bn)}</p></aside>` : "";
    return `<li><small class="${q.wrong > 1 ? "li-road-repeat" : ""}">${count}</small>
      <h3>${escapeHtml(q.question)}</h3>${reviewFigure(q.figureId)}
      ${q.translation ? `<p lang="bn">${escapeHtml(q.translation)}</p>` : ""}
      ${typeof q.answer === "boolean" ? `<div class="li-road-recall" data-answer="${q.answer}">
        <button type="button" data-li-recall="true" onclick="MagicBookLearningInsights.handleClick(event)">Vero · <span lang="bn">সত্য</span></button>
        <button type="button" data-li-recall="false" onclick="MagicBookLearningInsights.handleClick(event)">Falso · <span lang="bn">মিথ্যা</span></button>
        <p role="status"></p>${note}</div>` : ""}</li>`;
  }

  function renderReviewNotebook(model) {
    const ranked = rankedReviewChapters(model);
    const selected = model.chapters.find(ch => ch.chapter === state.reviewChapter);
    const questions = selected ? model.reviewQueue.filter(q => q.chapter === selected.chapter) : model.reviewQueue;
    const target = selected || ranked[0]?.chapter || (!questions.length ? model.chapters[0] : null);
    const shown = questions.slice(0, state.visibleCount);
    return `${roadHeading(model,true)}<section class="li-road-notebook"><header><h2 id="liReviewListTitle" tabindex="-1">${selected ? chapterName(selected) : "Domande da rivedere"} <span lang="bn">${selected ? escapeHtml(selected.titleBn || "") : "আবার অনুশীলন করুন"}</span></h2><p><strong>${questions.length} ${plural(questions.length,"domanda","domande")} · <span lang="bn">${bnCount(questions.length)}টি প্রশ্ন</span></strong></p>${model.localOnly && model.summary.totalAnswers ? `<p>Risposte corrette su questo dispositivo · ${model.summary.totalCorrect} / ${model.summary.totalAnswers}</p>` : ""}<p lang="bn">একাধিকবার ভুল হওয়া প্রশ্নগুলো আগে দেখুন। কুইজে সঠিক উত্তর দিলে সেই প্রশ্নটি এই তালিকা থেকে সরে যাবে।</p></header>
    ${selected || ranked.length > 1 ? `<div class="li-road-filters" aria-label="Filtra per capitolo">${selected ? reviewAction(0,"Vedi tutti gli errori","সব ভুল দেখুন") : ranked.map(row=>reviewAction(row.chapter.chapter,chapterName(row.chapter),escapeHtml(row.chapter.titleBn || ""))).join("")}</div>` : ""}
    ${shown.length ? `<ol class="li-road-questions">${shown.map(reviewQuestion).join("")}</ol>` : `<p>${model.summary.totalAnswers ? "La lista di ripasso è vuota per i risultati selezionati." : "Qui compariranno le domande sbagliate nel tuo primo quiz."}</p>`}
    ${shown.length < questions.length ? `<button type="button" class="li-road-action" data-li-action="more" onclick="MagicBookLearningInsights.handleClick(event)">Altre domande <span lang="bn">আরও দেখুন</span></button>` : ""}
    ${target ? `<footer><strong>${chapterName(target)}</strong>${practiceAction(target.chapter)}</footer>` : ""}</section>`;
  }

  function renderStudyDashboard(model) {
    if (Array.isArray(model.reviewQueue)) return `${roadHeading(model, false)}${studyRoadmap(model)}<div class="li-road-charts">${scorePanel(model)}${activityPanel(model)}</div>${chapterCharts(model)}`;
    return `${dashboardHeading(model)}<div class="li-dashboard-grid">${scorePanel(model)}${activityPanel(model)}${nextStudyPanel(model)}</div>${chapterCharts(model)}`;
  }

  const LENSES = Object.freeze([
    { id: "figure", label: "Figure", key: "figures" },
    { id: "quiz", label: "Quiz", key: "questions" },
    { id: "parole", label: "Parole", key: "words" },
    { id: "argomenti", label: "Argomenti", key: "topics" },
    { id: "capitoli", label: "Capitoli", key: "chapters" }
  ]);

  function activeLens() {
    return LENSES.find(item => item.id === state.lens) || LENSES[0];
  }

  function itemKey(item) {
    return `${item.type}:${item.id}`;
  }

  function lensForType(type) {
    return ({ figure: "figure", question: "quiz", quiz: "quiz", word: "parole", topic: "argomenti", chapter: "capitoli" })[type] || "figure";
  }

  function chapterErrorItems(model) {
    return (model.chapters || [])
      .filter(chapter => Number(chapter.activeErrors || 0) > 0 || chapter.status === "attenzione" || chapter.status === "in_miglioramento")
      .map(chapter => ({
        type: "chapter",
        id: String(chapter.chapter),
        typeLabel: "Capitolo",
        title: chapter.title,
        titleBn: chapter.titleBn,
        chapter: chapter.chapter,
        attempts: chapter.attempts,
        wrong: chapter.wrong,
        accuracy: chapter.accuracyPct,
        status: chapter.status,
        statusLabel: simpleStatusLabel(chapter.status),
        activeErrors: Number(chapter.activeErrors || 0),
        reason: Number(chapter.activeErrors || 0) > 0
          ? `${chapter.activeErrors} ${plural(chapter.activeErrors, "elemento da ripassare", "elementi da ripassare")} in questo capitolo.`
          : "Le risposte recenti stanno migliorando.",
        relatedQuiz: []
      }));
  }

  function itemsForLens(model, lens = activeLens()) {
    return lens.id === "capitoli"
      ? chapterErrorItems(model)
      : (Array.isArray(model.errors?.[lens.key]) ? model.errors[lens.key] : []);
  }

  function reviewFigure(figureId) {
    return figureId ? `<div class="li-media-frame"><img class="li-figure-image" loading="lazy" decoding="async" src="${figureUrl(figureId)}" alt="Figura della domanda"><span class="li-media-fallback">Figura non disponibile</span></div>` : "";
  }

  function renderRelatedQuiz(item) {
    const rows = Array.isArray(item.relatedQuiz) ? item.relatedQuiz : [];
    if (!rows.length) return "";
    return `<div class="li-related"><h4>Quiz collegati</h4><ul>${rows.map(row => `<li><span>${escapeHtml(formatQuizReference(row.quizId, row.chapter))}</span><p>${escapeHtml(row.question)}</p>${row.figureId !== figureAssetId(item) ? reviewFigure(row.figureId) : ""}</li>`).join("")}</ul></div>`;
  }

  function renderErrorDetail(item) {
    if (!item) return `<aside class="li-detail-placeholder" aria-label="Dettaglio da ripassare"><span class="li-placeholder-route" aria-hidden="true"></span><h3>Scegli un elemento</h3><p>Qui vedrai gli errori fatti, i quiz collegati e cosa puoi fare adesso.</p></aside>`;
    const chapter = Number(item.chapter || item.relatedQuiz?.[0]?.chapter || 0);
    const figureId = figureAssetId(item);
    const explanationFigure = item.type === "figure" ? figureId : "";
    return `
      <aside class="li-error-detail" id="liErrorDetail-${escapeHtml(item.type)}-${escapeHtml(item.id)}" aria-label="Dettaglio ${escapeHtml(item.title)}">
        <button class="li-detail-close" type="button" data-li-action="close-detail" onclick="MagicBookLearningInsights.handleClick(event)" aria-label="Chiudi dettaglio"><span aria-hidden="true"></span></button>
        ${figureId ? `<figure><div class="li-media-frame"><img class="li-figure-image" loading="lazy" decoding="async" src="${figureUrl(figureId)}" alt="${escapeHtml(item.title)}"><span class="li-media-fallback">Figura non disponibile</span></div></figure>` : ""}
        <div class="li-error-explanation"><div class="li-detail-title"><span class="li-state ${stateClass(item.status)}">${simpleStatusLabel(item.status)}</span><small>${escapeHtml(itemMetaLabel(item, chapter))}</small></div><h3 tabindex="-1">${escapeHtml(item.title)}</h3>${item.titleBn ? `<p lang="bn" class="li-bangla-title">${escapeHtml(item.titleBn)}</p>` : ""}${item.simpleItalian ? `<p class="li-simple-copy">${escapeHtml(item.simpleItalian)}</p>` : ""}${item.simpleBangla ? `<p lang="bn" class="li-simple-copy">${escapeHtml(item.simpleBangla)}</p>` : ""}${renderRelatedQuiz(item)}
          <div class="li-detail-actions">${item.type === "word" ? `<button class="li-primary-action d-btn d-btn-primary d-btn-sm" type="button" data-li-action="dictionary" data-query="${escapeHtml(item.title)}" onclick="MagicBookLearningInsights.handleClick(event)">Ripassa nel dizionario</button>` : ""}${chapter ? `<button class="li-primary-action d-btn d-btn-primary d-btn-sm" type="button" data-li-action="start-quiz" data-chapter="${chapter}" onclick="MagicBookLearningInsights.handleClick(event)">Riprova</button>` : ""}${explanationFigure ? `<button class="li-secondary-action li-explanation-action d-btn d-btn-ghost d-btn-sm" type="button" data-li-action="open-explanation" data-li-explanation-figure="${escapeHtml(explanationFigure)}" aria-expanded="false" aria-hidden="true" hidden onclick="MagicBookLearningInsights.handleClick(event)">Guarda la spiegazione</button>` : ""}</div>
          ${explanationFigure ? `<div class="li-explanation-panel" hidden><p class="li-explanation-label">Spiegazione della figura</p><div class="li-explanation-frame"><img class="li-explanation-image" loading="lazy" decoding="async" alt="Spiegazione della figura ${escapeHtml(item.title)}" data-li-explanation-image></div></div>` : ""}
        </div>
      </aside>`;
  }

  function renderErrorItem(item) {
    const key = itemKey(item);
    const selected = state.selectedKey === key;
    const detailId = `liErrorDetail-${item.type}-${item.id}`;
    const figureId = figureAssetId(item);
    return `<li class="li-error-row ${selected ? "is-selected" : ""}"><button type="button" data-li-detail="${escapeHtml(key)}" onclick="MagicBookLearningInsights.handleClick(event)" aria-expanded="${selected}" ${selected ? `aria-controls="${escapeHtml(detailId)}"` : ""}>${figureId ? `<span class="li-row-media"><img class="li-figure-image" loading="lazy" decoding="async" src="${figureUrl(figureId)}" alt=""><span class="li-media-fallback">Figura non disponibile</span></span>` : `<span class="li-error-index" aria-hidden="true">${escapeHtml(String(item.typeLabel || "R").slice(0, 1))}</span>`}<span class="li-error-copy"><small>${escapeHtml(itemMetaLabel(item))}</small><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(plainItemReason(item))}</span></span><span class="li-state ${stateClass(item.status)}">${simpleStatusLabel(item.status)}</span><span class="li-disclosure" aria-hidden="true"><span></span></span></button></li>`;
  }

  function renderErrorList(model) {
    const lens = activeLens();
    const all = itemsForLens(model, lens);
    const visible = all.slice(0, state.visibleCount);
    if (!all.length) {
      return `<div class="li-empty-list"><span class="li-empty-mark" aria-hidden="true"></span><h3>Niente da ripassare qui</h3><p>${model.state === "ready" ? "Continua così. Se farai altri errori, li troverai in questa categoria." : "Servono ancora alcuni quiz per capire cosa può essere utile ripassare."}</p><button class="li-secondary-action d-btn d-btn-ghost d-btn-sm" type="button" data-li-action="start-quiz" data-chapter="1" onclick="MagicBookLearningInsights.handleClick(event)">Continua con un quiz</button></div>`;
    }
    return `<ol class="li-error-list">${visible.map(renderErrorItem).join("")}</ol>${visible.length < all.length ? `<button class="li-more d-btn d-btn-ghost d-btn-sm" type="button" data-li-action="more" onclick="MagicBookLearningInsights.handleClick(event)">Mostra altri ${Math.min(CONFIG.pageSize, all.length - visible.length)}</button>` : ""}`;
  }

  function emergingSignals(model) {
    const candidates = [];
    [["figure", "figures"], ["argomenti", "topics"], ["parole", "words"], ["quiz", "questions"]].forEach(([lens, key]) => {
      (model.errors?.[key] || []).forEach(item => candidates.push({ item, lens }));
    });
    const priority = item => item.status === "attenzione" ? 3 : item.status === "in_miglioramento" ? 2 : 1;
    return candidates.sort((a, b) => priority(b.item) - priority(a.item) || Number(b.item.wrong || 0) - Number(a.item.wrong || 0) || Number(b.item.attempts || 0) - Number(a.item.attempts || 0)).filter((entry, index, list) => list.findIndex(candidate => itemKey(candidate.item) === itemKey(entry.item)) === index).slice(0, 3);
  }

  function renderEmerging(model) {
    const signals = emergingSignals(model);
    if (!signals.length) return `<section class="li-emerging is-quiet" aria-labelledby="liEmergingTitle"><header><div><p class="li-kicker">Da controllare</p><h2 id="liEmergingTitle">Per ora niente di urgente</h2></div><p>${model.state === "ready" ? "Continua con i quiz: questa area si aggiorna con i tuoi risultati." : "Servono ancora alcuni quiz per mostrarti cosa ripassare."}</p></header></section>`;
    return `<section class="li-emerging" aria-labelledby="liEmergingTitle"><header><div><p class="li-kicker">Da controllare</p><h2 id="liEmergingTitle">Guarda prima questi</h2></div><p>Gli elementi con più errori recenti.</p></header><div class="li-emerging-grid">${signals.map(({ item, lens }, index) => { const figureId = figureAssetId(item); return `<button type="button" class="li-emerging-card" data-li-emerging="${escapeHtml(itemKey(item))}" data-li-emerging-lens="${lens}" onclick="MagicBookLearningInsights.handleClick(event)"><span class="li-emerging-rank">0${index + 1}</span>${figureId ? `<span class="li-emerging-media"><img class="li-figure-image" loading="lazy" decoding="async" src="${figureUrl(figureId)}" alt=""><span class="li-media-fallback">Figura non disponibile</span></span>` : `<span class="li-emerging-type">${escapeHtml(item.typeLabel)}</span>`}<span class="li-emerging-copy"><small>${escapeHtml(itemMetaLabel(item))}</small><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(plainItemReason(item))}</span></span><span class="li-state ${stateClass(item.status)}">${simpleStatusLabel(item.status)}</span></button>`; }).join("")}</div></section>`;
  }

  function renderPlan(model) {
    const plan = Array.isArray(model.plan) ? model.plan.slice(0, 3) : [];
    if (!plan.length) return `<aside class="li-plan"><p class="li-kicker">Il tuo ripasso</p><h2>Servono ancora alcuni quiz</h2><p>Dopo altre risposte troverai qui da una a tre azioni brevi.</p><button class="li-secondary-action d-btn d-btn-ghost d-btn-sm" type="button" data-li-action="start-quiz" data-chapter="1" onclick="MagicBookLearningInsights.handleClick(event)">Continua con un quiz</button></aside>`;
    const minutes = plan.reduce((sum, item) => sum + Number(item.estimatedMinutes || 0), 0);
    return `<aside class="li-plan" aria-labelledby="liPlanTitle"><div class="li-plan-head"><div><p class="li-kicker">Il tuo ripasso</p><h2 id="liPlanTitle">${minutes} minuti in tutto</h2></div><span>${plan.length}</span></div><p class="li-plan-intro">Fai queste azioni nell’ordine che preferisci.</p><ol>${plan.map((item, index) => `<li><span class="li-plan-number">${index + 1}</span><div><strong>${escapeHtml(item.title)}</strong>${item.titleBn ? `<small lang="bn">${escapeHtml(item.titleBn)}</small>` : ""}<p>${escapeHtml(plainItemReason(item))}</p>${planActionButton(item)}</div></li>`).join("")}</ol></aside>`;
  }

  function renderRecovered(model) {
    const recovered = Array.isArray(model.errors?.recovered) ? model.errors.recovered.slice(0, 3) : [];
    if (!recovered.length) return "";
    return `<section class="li-recovered" aria-labelledby="liRecoveredTitle"><header><span class="li-recovered-mark" aria-hidden="true"></span><div><p class="li-kicker">Recuperati</p><h2 id="liRecoveredTitle">Questi elementi stanno andando meglio</h2></div></header><ul>${recovered.map(item => `<li><small>${escapeHtml(item.typeLabel)}</small><strong>${escapeHtml(item.title)}</strong><span>${simpleStatusLabel(item.status)}</span></li>`).join("")}</ul></section>`;
  }

  function renderErrors(model) {
    const lens = activeLens();
    const selected = resolveItem(state.selectedKey);
    const improvingCount = (model.chapters || []).filter(chapter => chapter.status === "in_miglioramento").length;
    return `
      ${model.reviewQueue ? renderReviewNotebook(model) : `${dashboardHeading(model, true)}
      <div class="li-dashboard-grid">${scorePanel(model)}<section class="li-chart-card li-review-intro"><p class="li-kicker">Il tuo ripasso</p><h2>${Number(model.summary.activeErrors || 0)}<span> elementi da ripassare</span></h2><p>Domande, figure e parole individuate nelle tue risposte.</p><p>${improvingCount} capitoli in miglioramento · ${Number(model.summary.recoveredThisWeek || 0)} elementi recuperati questa settimana.</p></section>${nextStudyPanel(model)}</div>
      ${chapterCharts(model, true)}`}
      ${(!model.reviewQueue || emergingSignals(model).length) ? renderEmerging(model) : ""}
      <div class="li-errors-layout">
        <section class="li-error-explorer" aria-labelledby="liLensHeading">
          <header class="li-lens-head"><div><p class="li-kicker">Scegli cosa vedere</p><h2 id="liLensHeading">${escapeHtml(lens.label)}</h2></div><span>${itemsForLens(model, lens).length} ${plural(itemsForLens(model, lens).length, "elemento", "elementi")}</span></header>
          <div class="li-lenses" role="tablist" aria-label="Categorie di errore">${LENSES.map(item => {
            const count = itemsForLens(model, item).length;
            return `<button class="d-btn d-btn-ghost d-btn-sm" type="button" role="tab" id="li-tab-${item.id}" aria-controls="li-panel-${item.id}" aria-selected="${item.id === state.lens}" tabindex="${item.id === state.lens ? "0" : "-1"}" data-li-lens="${item.id}" onclick="MagicBookLearningInsights.handleClick(event)"><span>${escapeHtml(item.label)}</span><small>${count}</small></button>`;
          }).join("")}</div>
          ${LENSES.filter(item => item.id !== state.lens).map(item => `<div id="li-panel-${item.id}" role="tabpanel" aria-labelledby="li-tab-${item.id}" hidden></div>`).join("")}
          <div class="li-explorer-body"><div id="li-panel-${state.lens}" class="li-list-pane" role="tabpanel" aria-labelledby="li-tab-${state.lens}" tabindex="0">${renderErrorList(model)}</div><div class="li-detail-pane">${renderErrorDetail(selected)}</div></div>
        </section>
        ${!model.reviewQueue || model.plan.length ? renderPlan(model) : ""}
      </div>
      ${renderRecovered(model)}`;
  }

  function renderErrorState(kind) {
    const auth = kind === "auth";
    const offline = kind === "offline";
    const timeout = kind === "timeout";
    const title = auth ? "La sessione non è più valida." : offline ? "Sei offline e non ci sono ancora dati salvati." : timeout ? "Il caricamento sta impiegando troppo tempo." : "Non riesco a leggere i dati adesso.";
    const body = auth ? "Accedi di nuovo per proteggere le tue statistiche personali." : offline ? "Torna online una volta per creare la prima copia locale delle statistiche." : timeout ? "I quiz continuano a funzionare. Riprova tra poco: le risposte registrate restano al sicuro." : "I quiz continuano a funzionare. Puoi riprovare senza perdere le risposte già registrate.";
    return `<div class="li-shell">${renderTop(state.mode)}<main class="li-main"><section class="li-failure" aria-labelledby="learningInsightsHeading"><span class="li-failure-mark ${offline ? "is-offline" : auth ? "is-auth" : ""}" aria-hidden="true"></span><p class="li-kicker">${auth ? "Accesso" : offline ? "Modalità offline" : timeout ? "Tempo scaduto" : "Interruzione temporanea"}</p><h1 id="learningInsightsHeading" tabindex="-1">${escapeHtml(title)}</h1><p>${escapeHtml(body)}</p><div><button class="li-primary-action d-btn d-btn-primary d-btn-sm" type="button" data-li-action="${auth ? "login" : "refresh"}" onclick="MagicBookLearningInsights.handleClick(event)">${auth ? "Accedi di nuovo" : "Riprova"}</button><button class="li-secondary-action d-btn d-btn-ghost d-btn-sm" type="button" data-li-action="home" onclick="MagicBookLearningInsights.handleClick(event)">Torna alla Home</button></div></section></main></div>`;
  }

  function focusHeading(content) {
    root.requestAnimationFrame?.(() => content?.querySelector("#learningInsightsHeading")?.focus({ preventScroll: true }));
  }

  function showFailure(kind, announcement) {
    const content = root.document?.getElementById("learningInsightsContent");
    replaceSafeContent(content, renderErrorState(kind));
    bindRenderedMedia();
    focusHeading(content);
    if (announcement) announce(announcement);
  }

  function focusSelectorFor(element) {
    if (!element) return "";
    const attributes = ["data-li-review-chapter", "data-li-route", "data-li-lens", "data-li-chapter", "data-li-detail", "data-li-emerging", "data-li-plan-action", "data-li-action", "data-entity-id", "data-chapter", "data-query"];
    const selector = attributes
      .filter(attribute => element.hasAttribute?.(attribute))
      .map(attribute => `[${attribute}="${cssEscape(element.getAttribute(attribute))}"]`)
      .join("");
    return selector || (element.id ? `#${cssEscape(element.id)}` : "");
  }

  function render() {
    const content = root.document?.getElementById("learningInsightsContent");
    if (!content) return;
    const restoreFocus = content.contains(root.document?.activeElement)
      ? focusSelectorFor(root.document.activeElement)
      : "";
    if (!state.model && !state.localReport) {
      replaceSafeContent(content, renderSkeleton());
      bindRenderedMedia();
      return;
    }
    replaceSafeContent(content, `<div class="li-shell">${renderTop(state.mode)}<main class="li-main">${state.model ? (state.mode === "errors" ? renderErrors(state.model) : renderStatistics(state.model)) : renderLocalReport(state.localReport)}</main></div>`);
    bindRenderedMedia();
    if (state.focusHeading) {
      state.focusHeading = false;
      focusHeading(content);
    } else if (restoreFocus) focusControl(restoreFocus);
  }

  function bindRenderedMedia() {
    root.document?.querySelectorAll(".li-figure-image").forEach(image => {
      const markUnavailable = () => {
        const frame = image.closest(".li-media-frame, .li-row-media, .li-emerging-media");
        frame?.classList.add("is-unavailable");
        image.alt = "Figura temporaneamente non disponibile";
      };
      if (image.complete && !image.naturalWidth) markUnavailable();
      else image.addEventListener("error", markUnavailable, { once: true });
    });
    root.document?.querySelectorAll("[data-li-explanation-figure]").forEach(button => {
      if (button.dataset.liExplanationBound === "true") return;
      button.dataset.liExplanationBound = "true";
      void findExplanationAsset(button.dataset.liExplanationFigure).then(url => {
        if (!button.isConnected) return;
        if (!url) {
          button.remove();
          return;
        }
        button.dataset.liExplanationUrl = url;
        button.hidden = false;
        button.removeAttribute("aria-hidden");
      });
    });
    root.document?.querySelectorAll(".li-explanation-image").forEach(image => {
      image.addEventListener("error", () => {
        const panel = image.closest(".li-explanation-panel");
        panel?.setAttribute("hidden", "");
        panel?.closest(".li-error-detail")?.querySelector("[data-li-action=\"open-explanation\"]")?.remove();
      }, { once: true });
    });
  }

  // A cache is optional: an unavailable WebView database must not block the server.
  // Do not clear the database or switch the durable outbox to memory on a slow read.
  async function localOperation(work, fallback) {
    let timeout;
    try {
      return await Promise.race([
        Promise.resolve().then(work),
        new Promise(resolve => { timeout = root.setTimeout(() => resolve(fallback), CONFIG.localStorageTimeoutMs); })
      ]);
    } catch { return fallback; }
    finally { root.clearTimeout(timeout); }
  }

  async function localAnswerRecords(userId) {
    try {
      const records = await localOperation(() => root.MagicBookLearningSync?.getLocalEvents?.(), null);
      return Array.isArray(records) ? records.filter(record => record && normalizedUserId(record.user_id) === userId && record.event_type === "answer_event") : null;
    } catch {
      return null;
    }
  }

  function pendingEvents(records) {
    return (records || []).filter(record => ["pending", "retry", "sending"].includes(record.status)).slice(-CONFIG.maxLocalEvents).map(({ event_id, event_type, user_id, payload }) => ({ event_id, event_type, user_id, payload }));
  }

  async function localPendingEvents(userId) {
    return pendingEvents(await localAnswerRecords(userId));
  }

  function localReport(records) {
    let review;
    try { review = root.MagicBookLearningSync?.getLocalReview?.(); } catch { /* Optional storage. */ }
    const unique = new Map((records || []).filter(record => record.event_id).map(record => [record.event_id, record]));
    return { entries: Array.isArray(review?.entries) ? review.entries : [], storage: review?.storage || "unavailable",
      attempts: records ? unique.size : null, pending: records ? [...unique.values()].filter(record => ["pending", "retry", "sending"].includes(record.status)).length : null };
  }

  async function readCache(userId) {
    return await localOperation(() => root.MagicBookLearningSync?.getInsightsCache?.(userId), null) || null;
  }

  function sameAccount(auth) {
    const current = readAuth();
    return current && current.userId === auth.userId && current.deviceId === auth.deviceId;
  }

  function assertCurrent(auth, signal) {
    if (signal?.aborted || !sameAccount(auth)) throw new DOMException("Cancelled", "AbortError");
  }

  function abortable(promise, signal) {
    if (!signal) return promise;
    return new Promise((resolve, reject) => {
      const cancel = () => reject(new DOMException("Cancelled", "AbortError"));
      if (signal.aborted) cancel();
      else signal.addEventListener("abort", cancel, { once: true });
      promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", cancel));
    });
  }

  let authRenewal = null;
  let recentRead = null;
  let recentFailure = null;
  function renewLearningAccess(auth) {
    const key = `${auth.userId}:${auth.deviceId}`;
    if (authRenewal?.key === key) return authRenewal.promise;
    const entry = { key };
    // Reuse the app's session validation; never register a device or bypass revocation.
    entry.promise = Promise.resolve().then(() => root.ensureAccessToken({ force: true }))
      .finally(() => { if (authRenewal === entry) authRenewal = null; });
    authRenewal = entry;
    return entry.promise;
  }

  // Shared authenticated read: the dock and the full statistics screen use one model.
  async function requestInsights(auth, localEvents, signal, canRenew = true, force = false) {
    assertCurrent(auth, signal);
    const key = JSON.stringify([auth.userId, auth.deviceId, auth.accessToken, localEvents]);
    const failureKey = JSON.stringify([auth.userId, auth.deviceId, auth.accessToken]);
    const failureAge = recentFailure ? Date.now() - recentFailure.at : -1;
    if (!force && recentFailure?.key === failureKey && failureAge >= 0 && failureAge < CONFIG.recentReadMs) {
      throw new Error("learning_insights_cooldown");
    }
    const age = recentRead ? Date.now() - recentRead.at : -1;
    if (!force && recentRead?.key === key && age >= 0 && age < CONFIG.recentReadMs) {
      return { response: { ok: true, status: 200 }, data: recentRead.data, auth, reused: true, receivedAt: recentRead.at };
    }
    recentRead = null;
    let response;
    let data;
    try {
      response = await root.fetch(CONFIG.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${auth.accessToken}` },
        body: JSON.stringify({ device_id: auth.deviceId, local_events: localEvents }),
        cache: "no-store", signal
      });
      data = await response.json().catch(() => ({}));
    } catch (error) {
      // Navigation cancellation is not a backend failure. No scheduled retry.
      if (!signal?.aborted && sameAccount(auth)) recentFailure = { key: failureKey, at: Date.now() };
      throw error;
    }
    assertCurrent(auth, signal);
    if (response.status !== 401 && response.status !== 403 && (!response.ok || !isModel(data))) {
      recentFailure = { key: failureKey, at: Date.now() };
    } else if (response.ok && isModel(data)) recentFailure = null;
    if (canRenew && response.status === 401 && data.error === "token_expired" && typeof root.ensureAccessToken === "function") {
      const latest = readAuth();
      const renewed = latest.accessToken !== auth.accessToken || await abortable(renewLearningAccess(auth), signal);
      assertCurrent(auth, signal);
      if (renewed) return requestInsights(readAuth(), localEvents, signal, false, force);
    }
    if (response.ok && isModel(data)) recentRead = { key, at: Date.now(), data };
    return { response, data, auth, receivedAt: Date.now() };
  }

  async function readProgress({ signal, onCached } = {}) {
    let auth = readAuth();
    if (!auth) throw new Error("progress_auth_required");
    const current = () => !signal?.aborted && sameAccount(auth) && readAuth()?.accessToken === auth.accessToken;
    const cache = await readCache(auth.userId);
    if (!current()) throw new DOMException("Cancelled", "AbortError");
    const cached = isModel(cache?.model) ? { model: cache.model, cached: true, storage: cache.storage } : null;
    if (cached) onCached?.(cached);
    if (root.navigator?.onLine === false) {
      if (cached) return cached;
      throw new Error("progress_offline");
    }
    const localEvents = await localPendingEvents(auth.userId);
    if (!current()) throw new DOMException("Cancelled", "AbortError");
    let result;
    try { result = await requestInsights(auth, localEvents, signal); }
    catch (error) {
      if (!current() || error?.name === "AbortError") throw error;
      if (cached) return cached;
      throw error;
    }
    const { response, data } = result;
    auth = result.auth;
    if (!current()) throw new DOMException("Cancelled", "AbortError");
    if (response.status === 401 || response.status === 403) throw new Error("progress_auth_required");
    if (!response.ok || !isModel(data)) {
      if (cached) return cached;
      throw new Error("progress_unavailable");
    }
    if (!result.reused) await localOperation(() => root.MagicBookLearningSync?.setInsightsCache?.(auth.userId, data), false);
    if (!current()) throw new DOMException("Cancelled", "AbortError");
    return { model: data, cached: false };
  }

  async function load({ force = false } = {}) {
    const auth = readAuth();
    if (!auth) {
      state.model = null;
      state.localReport = null;
      showFailure("auth", "Sessione richiesta.");
      return;
    }
    if (state.userId && (state.userId !== auth.userId || state.deviceId !== auth.deviceId)) {
      state.model = null;
      state.localReport = null;
      state.cachedAt = 0;
      state.isCached = false;
    }
    state.userId = auth.userId;
    state.deviceId = auth.deviceId;
    const requestId = ++state.requestId;
    state.controller?.abort();
    const controller = new AbortController();
    state.controller = controller;

    if (!force && !state.model) {
      const cache = await readCache(auth.userId);
      if (requestId !== state.requestId || !sameAccount(auth)) return;
      if (isModel(cache?.model)) {
        state.model = cache.model;
        state.cachedAt = Number(cache.cached_at || 0);
        state.cacheStorage = cache.storage || "indexedDB";
        state.isCached = true;
        render();
      }
    }

    const localRecords = await localAnswerRecords(auth.userId);
    const localEvents = pendingEvents(localRecords);
    if (requestId !== state.requestId || !sameAccount(auth)) return;
    state.localReport = localReport(localRecords);
    if (root.navigator?.onLine === false) {
      state.isRefreshing = false;
      if (state.model) {
        state.model = { ...state.model, summary: { ...state.model.summary, pendingLocalEvents: localEvents.length, pendingLocalIncluded: false } };
        state.isCached = true;
        render();
        announce("Modalità offline: mostro l’ultima copia salvata.");
      } else {
        render();
        announce("Mostro l’attività disponibile sul dispositivo.");
      }
      return;
    }

    state.isRefreshing = true;
    render();
    void root.MagicBookLearningSync?.flush?.({ reason: "insights-open" });
    let timedOut = false;
    const timeout = root.setTimeout(() => { timedOut = true; controller.abort(); }, CONFIG.timeoutMs);
    try {
      const { response, data, reused, receivedAt } = await requestInsights(auth, localEvents, controller.signal, true, force);
      if (requestId !== state.requestId) return;
      if (response.status === 401 || response.status === 403) {
        state.model = null;
        state.localReport = null;
        state.isRefreshing = false;
        showFailure("auth", "Sessione scaduta.");
        return;
      }
      if (!response.ok || !isModel(data)) throw new Error("learning_insights_unavailable");
      state.model = data;
      state.localReport = null;
      state.cachedAt = receivedAt;
      state.isCached = false;
      if (!reused) {
        const saved = await localOperation(() => root.MagicBookLearningSync?.setInsightsCache?.(auth.userId, data), false);
        state.cacheStorage = saved ? "device" : "memory";
      }
      if (requestId !== state.requestId || !sameAccount(auth)) return;
      announce("Statistiche aggiornate.");
    } catch (error) {
      if (requestId !== state.requestId || !sameAccount(auth)) return;
      if (error?.name === "AbortError" && !timedOut) return;
      if (timedOut) recentFailure = { key: JSON.stringify([auth.userId, auth.deviceId, auth.accessToken]), at: Date.now() };
      if (state.model) {
        state.isCached = true;
        announce(timedOut ? "Aggiornamento lento: mostro la copia salvata." : "Aggiornamento non disponibile: mostro la copia salvata.");
      } else {
        state.isRefreshing = false;
        announce("Il servizio non risponde: mostro i dati locali disponibili.");
      }
    } finally {
      root.clearTimeout(timeout);
      if (requestId === state.requestId && sameAccount(auth)) {
        state.isRefreshing = false;
        if (state.model || state.localReport) render();
      }
    }
  }

  function setLens(lens, { updateUrl = true, focus = true } = {}) {
    if (!CONFIG.validLenses.includes(lens)) lens = "figure";
    state.lens = lens;
    state.selectedKey = "";
    state.visibleCount = CONFIG.pageSize;
    if (updateUrl) {
      const url = (root.MagicRoutes?.current() || new URL(root.location.href));
      url.pathname = "/errori";
      url.searchParams.set("tipo", lens);
      (root.MagicRoutes?.replace || root.history.replaceState.bind(root.history))({ screen: "errors", lens }, "", `${url.pathname}${url.search}`);
    }
    render();
    if (focus) root.requestAnimationFrame?.(() => root.document?.querySelector(`[data-li-lens="${lens}"]`)?.focus());
  }

  function resolveItem(key) {
    if (!key) return null;
    const groups = [...Object.values(state.model?.errors || {}).filter(Array.isArray), chapterErrorItems(state.model || {})];
    return groups.flat().find(item => itemKey(item) === key) || null;
  }

  function focusControl(selector) {
    root.requestAnimationFrame?.(() => root.document?.querySelector(selector)?.focus({ preventScroll: true }));
  }

  function recallHandler(event) {
    const choice = event.target.closest("[data-li-recall]");
    if (choice) {
      const row = choice.closest(".li-road-recall");
      const answer = row.dataset.answer;
      const right = answer === choice.dataset.liRecall;
      row.querySelectorAll("button").forEach(button => {
        button.classList.toggle("is-answer", button.dataset.liRecall === answer);
        button.classList.toggle("is-missed", !right && button === choice);
      });
      const note = row.querySelector(".li-road-note");
      if (note) note.hidden = false;
      const solution = answer === "true" ? "Vero · সত্য" : "Falso · মিথ্যা";
      row.querySelector('[role="status"]').textContent = right ? `Corretto · সঠিক উত্তর` : `La risposta è ${solution}`;
      return true;
    }
    return false;
  }

  function handleClick(event) {
    if (recallHandler(event)) return;
    if (event.currentTarget?.tagName === "A") event.preventDefault();
    const pick = event.target.closest("[data-li-review-chapter]");
    if (pick) {
      const chapter = Number(pick.dataset.liReviewChapter);
      if (state.mode !== "errors") root.showLearningErrors?.({reviewChapter: chapter});
      else {
        const url = (root.MagicRoutes?.current() || new URL(root.location.href));
        if (chapter) url.searchParams.set("capitolo", chapter);
        else url.searchParams.delete("capitolo");
        (root.MagicRoutes?.replace || root.history.replaceState.bind(root.history))(root.history.state, "", url);
        state.reviewChapter = chapter;
        state.visibleCount = CONFIG.pageSize;
        render();
        focusControl("#liReviewListTitle");
      }
      return;
    }
    const route = event.target.closest("[data-li-route]");
    if (route) {
      route.dataset.liRoute === "errors" ? root.showLearningErrors?.() : root.showLearningStatistics?.();
      return;
    }
    const lens = event.target.closest("[data-li-lens]");
    if (lens) { setLens(lens.dataset.liLens); return; }
    const emerging = event.target.closest("[data-li-emerging]");
    if (emerging) {
      state.lens = CONFIG.validLenses.includes(emerging.dataset.liEmergingLens) ? emerging.dataset.liEmergingLens : lensForType(resolveItem(emerging.dataset.liEmerging)?.type);
      state.selectedKey = emerging.dataset.liEmerging;
      state.visibleCount = CONFIG.pageSize;
      const url = (root.MagicRoutes?.current() || new URL(root.location.href));
      url.pathname = "/errori";
      url.searchParams.set("tipo", state.lens);
      (root.MagicRoutes?.replace || root.history.replaceState.bind(root.history))({ screen: "errors", lens: state.lens }, "", `${url.pathname}${url.search}`);
      render();
      root.requestAnimationFrame?.(() => root.document?.querySelector(".li-error-detail")?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" }));
      return;
    }
    const chapter = event.target.closest("[data-li-chapter]");
    if (chapter) {
      const chapterNumber = Number(chapter.dataset.liChapter);
      const opening = state.selectedChapter !== chapterNumber;
      state.selectedChapter = opening ? chapterNumber : 0;
      render();
      focusControl(opening ? ".li-chapter-detail h3" : `[data-li-chapter="${chapterNumber}"]`);
      return;
    }
    const detail = event.target.closest("[data-li-detail]");
    if (detail) {
      const key = detail.dataset.liDetail;
      state.selectedKey = state.selectedKey === key ? "" : key;
      render();
      focusControl(`[data-li-detail="${cssEscape(key)}"]`);
      if (state.selectedKey) root.requestAnimationFrame?.(() => root.document?.querySelector(".li-error-detail h3")?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" }));
      return;
    }
    const planAction = event.target.closest("[data-li-plan-action]");
    if (planAction) {
      const action = planAction.dataset.liPlanAction;
      if (action === "dictionary") root.showMagicDictionary?.({ query: planAction.dataset.title });
      else if (action === "figure") {
        state.mode = "errors";
        state.lens = "figure";
        state.selectedKey = `figure:${planAction.dataset.entityId}`;
        state.visibleCount = CONFIG.pageSize;
        const url = (root.MagicRoutes?.current() || new URL(root.location.href));
        url.pathname = "/errori";
        url.searchParams.set("tipo", "figure");
        (root.MagicRoutes?.replace || root.history.replaceState.bind(root.history))({ screen: "errors", lens: "figure" }, "", `${url.pathname}${url.search}`);
        render();
        root.document?.querySelector(".li-error-detail")?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" });
      } else if (Number(planAction.dataset.chapter)) root.location.href = `/quiz/capitolo-${String(planAction.dataset.chapter).padStart(2, "0")}`;
      return;
    }
    const action = event.target.closest("[data-li-action]");
    if (!action) return;
    const chapterNumber = Number(action.dataset.chapter || 0);
    if (action.dataset.liAction === "home") root.showHome?.();
    else if (action.dataset.liAction === "refresh" && !state.isRefreshing) void load({ force: true });
    else if (action.dataset.liAction === "more") { state.visibleCount += CONFIG.pageSize; render(); }
    else if (action.dataset.liAction === "close-detail") { state.selectedKey = ""; render(); focusControl(".li-list-pane"); }
    else if (action.dataset.liAction === "start-quiz") root.location.href = `/quiz/capitolo-${String(chapterNumber || 1).padStart(2, "0")}`;
    else if (action.dataset.liAction === "open-book" && chapterNumber) root.openChapter?.(chapterNumber);
    else if (action.dataset.liAction === "open-explanation") {
      const detail = action.closest(".li-error-detail");
      const panel = detail?.querySelector(".li-explanation-panel");
      const image = panel?.querySelector("[data-li-explanation-image]");
      const url = action.dataset.liExplanationUrl;
      if (!panel || !image || !url) return;
      const opening = panel.hidden;
      if (opening && !image.getAttribute("src")) image.src = url;
      panel.hidden = !opening;
      action.setAttribute("aria-expanded", String(opening));
    }
    else if (action.dataset.liAction === "dictionary") root.showMagicDictionary?.({ query: action.dataset.query });
    else if (action.dataset.liAction === "login") root.logout?.(true, "expired");
  }

  function handleKeydown(event) {
    const tab = event.target.closest("[data-li-lens]");
    if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const current = CONFIG.validLenses.indexOf(tab.dataset.liLens);
    let next = current;
    if (event.key === "ArrowLeft") next = (current - 1 + CONFIG.validLenses.length) % CONFIG.validLenses.length;
    if (event.key === "ArrowRight") next = (current + 1) % CONFIG.validLenses.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = CONFIG.validLenses.length - 1;
    setLens(CONFIG.validLenses[next]);
  }

  function ensureEvents() {
    const screen = root.document?.getElementById("learningInsightsScreen");
    if (!screen || screen.dataset.bound === "true") return;
    screen.dataset.bound = "true";
    screen.addEventListener("keydown", handleKeydown);
  }

  function reducedMotion() {
    return root.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  }

  function show(mode, options = {}) {
    const auth = readAuth();
    if (!auth || (state.userId && (state.userId !== auth.userId || state.deviceId !== auth.deviceId))) {
      state.model = null;
      state.localReport = null;
      state.cachedAt = 0;
      state.isCached = false;
    }
    state.userId = auth?.userId || "";
    state.deviceId = auth?.deviceId || "";
    state.mode = mode === "errors" ? "errors" : "statistics";
    state.reviewChapter = Number((root.MagicRoutes?.current() || new URL(root.location.href)).searchParams.get("capitolo")) || 0;
    state.focusHeading = options.focus !== false;
    state.selectedChapter = 0;
    state.selectedKey = "";
    state.visibleCount = CONFIG.pageSize;
    if (state.mode === "errors") {
      const requested = (root.MagicRoutes?.current() || new URL(root.location.href)).searchParams.get("tipo") || options.lens || "figure";
      state.lens = CONFIG.validLenses.includes(requested) ? requested : "figure";
      if (!CONFIG.validLenses.includes(requested) && (root.MagicRoutes?.current() || root.location).pathname === "/errori") {
        const url = (root.MagicRoutes?.current() || new URL(root.location.href));
        url.searchParams.set("tipo", "figure");
        (root.MagicRoutes?.replace || root.history.replaceState.bind(root.history))({ screen: "errors", lens: "figure" }, "", `${url.pathname}${url.search}`);
      }
    }
    ensureEvents();
    render();
    void load();
  }

  function hide() {
    state.requestId += 1;
    state.controller?.abort();
    state.controller = null;
    state.isRefreshing = false;
  }

  root.MagicBookLearningInsights = Object.freeze({ show, hide, readProgress, refresh: () => load({ force: true }), handleClick, __testing: { state, isModel, renderLocalReport, localStudyModel, renderStudyDashboard } });
})(typeof window !== "undefined" ? window : globalThis);
