(function exposeMagicDictionary(root, factory) {
  "use strict";

  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.MagicDictionaryFeature = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createMagicDictionary(root) {
  "use strict";

  const VERSION = "1.4.1";
  const DICTIONARY_LANGUAGE_PAUSE_MS = 550;
  const MANIFEST_URL = "https://www.tmmbooks.eu/dist/patente/quiz-help-runtime-manifest.json";
  const FALLBACK_URL = "/data/patente/quiz-help-runtime-v2.json";
  const STORAGE_PREFIX = "magicbook.wordLearning.v1";
  const GATE_INTERVAL_MS = 12 * 60 * 60 * 1000;
  const REQUIRED_CORRECT = 5;
  const CATALOG_LIMIT = 800;
  const HISTORY_LIMIT = CATALOG_LIMIT;
  const RECENT_REPEAT_GUARD = 50;
  const PAGE_SIZE = 60;
  const WORD_ARRIVAL_SPEECH_DELAY_MS = 90;
  const BASE_ENTRY_PATTERN = /^(?:w|gw)_/u;
  const AI_ENTRY_PATTERN = /^ai_kw_/u;
  const BENGALI_PATTERN = /[\u0980-\u09ff]/u;
  const FUNCTION_WORDS = new Set([
    "a", "ad", "al", "allo", "alla", "ai", "agli", "alle",
    "da", "dal", "dallo", "dalla", "dai", "dagli", "dalle",
    "di", "del", "dello", "della", "dei", "degli", "delle",
    "in", "nel", "nello", "nella", "nei", "negli", "nelle",
    "con", "su", "sul", "sullo", "sulla", "sui", "sugli", "sulle",
    "per", "tra", "fra", "e", "ed", "o", "od", "oppure", "ma", "che",
    "il", "lo", "la", "i", "gli", "le", "un", "uno", "una",
    "chi", "cui", "quale", "quali", "questo", "questa", "questi", "queste",
    "quello", "quella", "quelli", "quelle", "esso", "essa", "essi", "esse",
    "essere", "è", "sono", "sia", "si"
  ]);

  let catalogPromise = null;
  let catalog = [];
  let manifestInfo = null;
  let activeQuiz = null;
  let answerLocked = false;
  let dictionaryFilter = "all";
  let dictionaryVisibleCount = PAGE_SIZE;
  let dictionaryReturnScreen = "chapters";
  let photoIndex = new Map(), photoView;
  let inertTargets = [];
  let italianSpeechRequestId = 0;
  let italianSpeechTimer = 0;
  let italianSpeechFocusToken = null;
  let dictionaryPlayback = null;
  const dictionaryAudioCache = new Map();
  const memoryStorage = new Map();

  function italianSpeechVoice(synthesis) {
    const voices = typeof synthesis?.getVoices === "function" ? synthesis.getVoices() : [];
    if (!Array.isArray(voices)) return null;
    return voices.find(voice => String(voice?.lang || "").toLocaleLowerCase("it-IT") === "it-it")
      || voices.find(voice => String(voice?.lang || "").toLocaleLowerCase("it-IT").startsWith("it"))
      || null;
  }

  function clearItalianSpeech() {
    italianSpeechRequestId += 1;
    if (italianSpeechTimer) {
      root.clearTimeout?.(italianSpeechTimer);
      italianSpeechTimer = 0;
    }
    italianSpeechFocusToken = null;
    try {
      root.speechSynthesis?.cancel?.();
    } catch {
      // Unsupported or unavailable speech must never interrupt the exercise.
    }
  }

  function stopItalianSpeech({ resume = false, reason = "manual" } = {}) {
    const token = italianSpeechFocusToken;
    const focus = root.MagicAudioFocus;
    if (token && focus?.isCurrent?.(token)) {
      void focus.cancelTransient(token, { resume, reason });
      return;
    }
    clearItalianSpeech();
  }

  function completeItalianSpeech(token, requestId, { resume = true } = {}) {
    if (requestId !== italianSpeechRequestId || italianSpeechFocusToken !== token) return false;
    italianSpeechRequestId += 1;
    italianSpeechTimer = 0;
    italianSpeechFocusToken = null;
    if (token && root.MagicAudioFocus) {
      void root.MagicAudioFocus.completeTransient(token, { resume });
    }
    return true;
  }

  function speakItalian(value, options = {}) {
    stopDictionaryAudio();
    const text = String(value || "").trim();
    const synthesis = root.speechSynthesis;
    const Utterance = root.SpeechSynthesisUtterance;
    if (!text || !synthesis || typeof synthesis.speak !== "function" || typeof Utterance !== "function") {
      stopItalianSpeech();
      return false;
    }

    const focus = root.MagicAudioFocus;
    root.cancelPendingQuizExplanationAudio?.({ preserveStartedPlayback: Boolean(focus) });
    root.cancelPendingStudyExplanationAudio?.();
    let focusToken = null;
    if (focus) {
      focusToken = focus.beginTransient({
        key: `dictionary-it:${hashString(text)}`,
        stop: clearItalianSpeech
      });
    } else {
      clearItalianSpeech();
    }
    italianSpeechFocusToken = focusToken;
    const requestId = ++italianSpeechRequestId;

    const speak = () => {
      italianSpeechTimer = 0;
      if (requestId !== italianSpeechRequestId) return;
      try {
        const utterance = new Utterance(text);
        utterance.lang = "it-IT";
        utterance.rate = 0.92;
        utterance.pitch = 1;
        utterance.volume = 1;
        const voice = italianSpeechVoice(synthesis);
        if (voice) utterance.voice = voice;
        utterance.onend = () => completeItalianSpeech(focusToken, requestId, { resume: true });
        utterance.onerror = () => completeItalianSpeech(focusToken, requestId, { resume: true });
        synthesis.speak(utterance);
      } catch {
        completeItalianSpeech(focusToken, requestId, { resume: true });
      }
    };

    const delayMs = Math.max(0, Number(options.delayMs) || 0);
    if (delayMs && typeof root.setTimeout === "function") italianSpeechTimer = root.setTimeout(speak, delayMs);
    else speak();
    return true;
  }

  function normalizeItalian(value = "") {
    return String(value)
      .normalize("NFC")
      .toLocaleLowerCase("it-IT")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[\u2018\u2019`\u00b4]/gu, "'")
      .replace(/[^\p{L}\p{N}']+/gu, " ")
      .trim()
      .replace(/\s+/gu, " ");
  }

  function normalizeBangla(value = "") {
    return String(value).normalize("NFKC").trim().replace(/[।.]+$/u, "").trim();
  }

  function hashString(value = "") {
    let hash = 2166136261;
    for (const character of String(value)) {
      hash ^= character.codePointAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function seededRandom(seedText = "") {
    let state = Number.parseInt(hashString(seedText), 36) || 1;
    return () => {
      state += 0x6D2B79F5;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(values, seedText) {
    const list = [...values];
    const random = seededRandom(seedText);
    for (let index = list.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1));
      [list[index], list[swapIndex]] = [list[swapIndex], list[index]];
    }
    return list;
  }

  function readLocal(key) {
    try {
      return root.localStorage?.getItem(key) ?? memoryStorage.get(key) ?? null;
    } catch {
      return memoryStorage.get(key) ?? null;
    }
  }

  function writeLocal(key, value) {
    const serialized = String(value);
    memoryStorage.set(key, serialized);
    try {
      root.localStorage?.setItem(key, serialized);
    } catch {
      // Memory fallback keeps the session usable in private browsing.
    }
  }

  function parseJson(value, fallback = null) {
    try {
      return JSON.parse(String(value || ""));
    } catch {
      return fallback;
    }
  }

  function storedSession() {
    return parseJson(readLocal("user_session"), null)
      || parseJson(readLocal("session"), null)
      || {};
  }

  function currentPhone() {
    const session = storedSession();
    return String(session.phone || readLocal("phone") || "").replace(/\D+/gu, "");
  }

  function isAuthenticated() {
    return Boolean(currentPhone() && (readLocal("loggedIn") === "true" || storedSession().phone));
  }

  function isTrialRoute() {
    const path = String(root.location?.pathname || "");
    return path.startsWith("/prova-gratis") || path.includes("prova-gratis");
  }

  function preferenceKey() {
    const identity = currentPhone() || String(root.MAGICBOOK_UID || "anonymous");
    return `${STORAGE_PREFIX}.${hashString(identity)}`;
  }

  function normalizeHistory(history, limit = HISTORY_LIMIT) {
    const seen = new Set();
    const ordered = [];
    for (const value of Array.isArray(history) ? history : []) {
      const id = String(value || "").trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ordered.push(id);
    }
    return ordered.slice(-Math.max(REQUIRED_CORRECT, Number(limit) || HISTORY_LIMIT));
  }

  function readPreference() {
    const value = parseJson(readLocal(preferenceKey()), {});
    return {
      disabled: value?.disabled === true,
      disabledAt: Number(value?.disabledAt || 0),
      lastCompletedAt: Number(value?.lastCompletedAt || 0),
      history: normalizeHistory(value?.history),
      active: value?.active && typeof value.active === "object" ? value.active : null
    };
  }

  function writePreference(value) {
    writeLocal(preferenceKey(), JSON.stringify({
      disabled: value?.disabled === true,
      disabledAt: Number(value?.disabledAt || 0),
      lastCompletedAt: Number(value?.lastCompletedAt || 0),
      history: normalizeHistory(value?.history),
      active: value?.active && typeof value.active === "object" ? value.active : null
    }));
  }

  function isGateDue(now = Date.now()) {
    if (!isAuthenticated() || isTrialRoute()) return false;
    const preference = readPreference();
    if (preference.disabled) return false;
    if (preference.active?.manual !== true && preference.active?.wordIds?.length === REQUIRED_CORRECT) return true;
    return !preference.lastCompletedAt || now - preference.lastCompletedAt >= GATE_INTERVAL_MS;
  }

  async function sha256(text) {
    if (!root.crypto?.subtle || typeof TextEncoder === "undefined") return "";
    const bytes = new TextEncoder().encode(text);
    const digest = await root.crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
  }

  async function fetchJson(url, options = {}) {
    const response = await root.fetch(url, options);
    if (!response.ok) throw new Error(`dictionary_fetch_${response.status}`);
    return response.json();
  }

  async function loadV3Runtime() {
    if (root.QuizHelpRuntimeV3?.load) {
      try {
        const loaded = await root.QuizHelpRuntimeV3.load();
        if (loaded?.runtime && loaded?.manifest) return loaded;
      } catch {
        // The independent loader below keeps the entry gate available on home.
      }
    }

    const source = String(root.QUIZ_HELP_RUNTIME_V3_MANIFEST_URL || MANIFEST_URL);
    const manifestResponse = await root.fetch(source, { cache: "no-cache" });
    if (!manifestResponse.ok) throw new Error(`dictionary_manifest_${manifestResponse.status}`);
    const manifest = await manifestResponse.json();
    if (manifest?.schema_version !== "3.0.0" || Number(manifest?.quiz_count) !== 7139 || !manifest?.sha256) {
      throw new Error("dictionary_manifest_invalid");
    }

    const runtimeUrl = new URL(manifest.url, source).href;
    const runtimeResponse = await root.fetch(runtimeUrl, { cache: "force-cache" });
    if (!runtimeResponse.ok) throw new Error(`dictionary_runtime_${runtimeResponse.status}`);
    const runtimeText = await runtimeResponse.text();
    const digest = await sha256(runtimeText);
    if (digest && digest !== manifest.sha256) throw new Error("dictionary_runtime_hash_mismatch");
    const runtime = JSON.parse(runtimeText);
    if (runtime?.schema_version !== "3.0.0" || Object.keys(runtime?.quizzes || {}).length !== 7139) {
      throw new Error("dictionary_runtime_invalid");
    }
    return { manifest, runtime, runtimeUrl };
  }

  function isFunctionWord(entry) {
    const normalized = normalizeItalian(entry?.canonical_italian || entry?.it || "");
    const lemma = normalizeItalian(entry?.lemma || "");
    if (root.PatenteGlossaryResolver?.isGrammarHidden) {
      try {
        if (root.PatenteGlossaryResolver.isGrammarHidden(entry)) return true;
      } catch {
        // Fall through to the local compatibility list.
      }
    }
    return FUNCTION_WORDS.has(normalized) || FUNCTION_WORDS.has(lemma);
  }

  function usableEntry(entry) {
    const italian = String(entry?.canonical_italian || entry?.it || entry?.forms?.[0] || "").trim();
    const bangla = normalizeBangla(entry?.bn || "");
    return Boolean(
      entry?.id
      && italian.length > 1
      && italian.length <= 80
      && BENGALI_PATTERN.test(bangla)
      && !isFunctionWord(entry)
    );
  }

  function entryKey(entry) {
    return normalizeItalian(entry?.lemma || entry?.canonical_italian || entry?.it || "");
  }

  function toStudyWord(entry, overrides = null, useCount = 0) {
    const source = overrides || entry;
    return {
      id: String(entry.id),
      it: String(entry.canonical_italian || entry.forms?.[0] || entry.lemma || "").trim(),
      bn: normalizeBangla(source.bn || entry.bn),
      simpleBn: String(source.simple_bn || source.tts_bn || entry.simple_bn || entry.tts_bn || source.bn || entry.bn || "").trim(),
      type: entry.type === "technical_phrase" ? "phrase" : "word",
      sourceId: String(source.id || entry.id),
      descriptionId: String((source.simple_bn || source.tts_bn) ? source.id || entry.id
        : (entry.simple_bn || entry.tts_bn) ? entry.id : source.id || entry.id),
      useCount: Number(useCount || 0)
    };
  }

  function buildV3Catalog(runtime) {
    const entries = Object.values(runtime?.entries || {});
    const usage = new Map();
    Object.values(runtime?.quizzes || {}).forEach(quiz => {
      (quiz?.entry_ids || []).forEach(id => usage.set(id, (usage.get(id) || 0) + 1));
    });

    const authoritativeByKey = new Map();
    entries
      .filter(entry => AI_ENTRY_PATTERN.test(String(entry?.id || "")) && usableEntry(entry))
      .sort((left, right) => (usage.get(right.id) || 0) - (usage.get(left.id) || 0))
      .forEach(entry => {
        const keys = new Set([entryKey(entry), normalizeItalian(entry.canonical_italian)]);
        keys.forEach(key => {
          if (key && !authoritativeByKey.has(key)) authoritativeByKey.set(key, entry);
        });
      });

    const selected = new Map();
    const selectedConceptKeys = new Set();
    entries
      .filter(entry => BASE_ENTRY_PATTERN.test(String(entry?.id || "")) && usableEntry(entry))
      .sort((left, right) => String(left.id).localeCompare(String(right.id), "it"))
      .forEach(entry => {
        const conceptKey = entryKey(entry);
        const displayKey = normalizeItalian(entry.canonical_italian || entry.forms?.[0]);
        if (!conceptKey || !displayKey) return;
        const authoritative = authoritativeByKey.get(conceptKey)
          || authoritativeByKey.get(normalizeItalian(entry.canonical_italian));
        const current = selected.get(displayKey);
        const next = toStudyWord(entry, authoritative, usage.get(authoritative?.id || entry.id));
        if (!current || String(entry.id).startsWith("w_")) selected.set(displayKey, next);
        selectedConceptKeys.add(conceptKey);
      });

    const additions = entries
      .filter(entry => (
        AI_ENTRY_PATTERN.test(String(entry?.id || ""))
        && entry.type === "word"
        && usableEntry(entry)
        && (usage.get(entry.id) || 0) >= 2
      ))
      .sort((left, right) => (
        (usage.get(right.id) || 0) - (usage.get(left.id) || 0)
        || String(left.canonical_italian || "").localeCompare(String(right.canonical_italian || ""), "it")
      ));

    for (const entry of additions) {
      if (selected.size >= CATALOG_LIMIT) break;
      const conceptKey = entryKey(entry);
      const displayKey = normalizeItalian(entry.canonical_italian);
      if (!conceptKey || !displayKey || selectedConceptKeys.has(conceptKey) || selected.has(displayKey)) continue;
      selected.set(displayKey, toStudyWord(entry, null, usage.get(entry.id)));
      selectedConceptKeys.add(conceptKey);
    }

    return [...selected.values()]
      .filter(word => word.it && BENGALI_PATTERN.test(word.bn))
      .sort((left, right) => left.it.localeCompare(right.it, "it", { sensitivity: "base" }));
  }

  function buildV2Catalog(runtime) {
    return Object.entries(runtime?.words || {})
      .map(([id, value]) => ({
        id,
        it: String(value?.[0] || "").trim(),
        bn: normalizeBangla(value?.[1] || ""),
        simpleBn: String(value?.[3] || value?.[5] || value?.[1] || "").trim(),
        type: String(value?.[0] || "").trim().includes(" ") ? "phrase" : "word",
        sourceId: id,
        descriptionId: id,
        useCount: 0
      }))
      .filter(word => word.it.length > 1 && BENGALI_PATTERN.test(word.bn) && !FUNCTION_WORDS.has(normalizeItalian(word.it)))
      .sort((left, right) => left.it.localeCompare(right.it, "it", { sensitivity: "base" }));
  }

  async function loadCatalog(options = {}) {
    if (options.force === true) catalogPromise = null;
    if (catalogPromise) return catalogPromise;

    catalogPromise = (async () => {
      try {
        const loaded = await loadV3Runtime();
        const words = buildV3Catalog(loaded.runtime);
        if (words.length < 300) throw new Error("dictionary_catalog_too_small");
        catalog = words;
        manifestInfo = loaded.manifest;
        return catalog;
      } catch (error) {
        console.warn("[magic-dictionary] shared runtime unavailable; using local fallback", error);
        const fallback = await fetchJson(FALLBACK_URL, { cache: "force-cache" });
        catalog = buildV2Catalog(fallback);
        manifestInfo = { sha256: "local-v2", work_progress: null };
        if (catalog.length < REQUIRED_CORRECT * 4) throw new Error("dictionary_fallback_invalid");
        return catalog;
      }
    })();

    try {
      return await catalogPromise;
    } catch (error) {
      catalogPromise = null;
      throw error;
    }
  }

  function findWord(id) {
    return catalog.find(word => word.id === id) || null;
  }

  function selectFreshWords(words, history = [], seed = VERSION) {
    const knownIds = new Set();
    const available = (Array.isArray(words) ? words : []).filter(word => {
      const id = String(word?.id || "");
      if (!id || knownIds.has(id)) return false;
      knownIds.add(id);
      return true;
    });
    const orderedHistory = normalizeHistory(history);
    const seen = new Set(orderedHistory);
    const fresh = available.filter(word => !seen.has(word.id));

    if (fresh.length >= REQUIRED_CORRECT) {
      return shuffled(fresh, `${seed}|fresh`).slice(0, REQUIRED_CORRECT);
    }

    const selected = shuffled(fresh, `${seed}|remaining-fresh`);
    const selectedIds = new Set(selected.map(word => word.id));
    const guardSize = Math.min(RECENT_REPEAT_GUARD, Math.max(0, available.length - REQUIRED_CORRECT));
    const recentIds = new Set(orderedHistory.slice(-guardSize));
    const recycled = available.filter(word => !selectedIds.has(word.id) && !recentIds.has(word.id));
    return [
      ...selected,
      ...shuffled(recycled, `${seed}|new-cycle`).slice(0, REQUIRED_CORRECT - selected.length)
    ];
  }

  function chooseGateWords(preference, now = Date.now()) {
    const seed = `${currentPhone()}|${Math.floor(now / GATE_INTERVAL_MS)}|${manifestInfo?.sha256 || VERSION}`;
    return selectFreshWords(catalog, preference.history, seed);
  }

  function createGateSession(preference, now = Date.now()) {
    const selected = chooseGateWords(preference, now);
    return {
      startedAt: now,
      sourceVersion: String(manifestInfo?.sha256 || VERSION),
      wordIds: selected.map(word => word.id),
      currentIndex: 0,
      correctCount: 0
    };
  }

  function ensureElements() {
    if (!root.document) return;

    // MagicBook controls its Italian/Bangla teaching copy. Do not let the
    // browser replace the Italian prompt according to the device language.
    const documentElement = root.document.documentElement;
    if (documentElement) {
      documentElement.lang = "it";
      documentElement.setAttribute("translate", "no");
      documentElement.classList.add("notranslate");
    }

    if (root.document.getElementById("magicWordGate")) return;

    const gate = root.document.createElement("div");
    gate.id = "magicWordGate";
    gate.className = "magic-word-gate hidden notranslate";
    gate.lang = "it";
    gate.setAttribute("translate", "no");
    gate.setAttribute("role", "dialog");
    gate.setAttribute("aria-modal", "true");
    gate.setAttribute("aria-labelledby", "magicWordGateTitle");
    gate.innerHTML = `
      <div class="magic-word-gate-card">
        <div class="magic-word-gate-progress" aria-hidden="true"><span id="magicWordGateMeter"></span></div>
        <div id="magicWordGateContent" class="magic-word-gate-content" aria-live="polite"></div>
      </div>`;

    const dictionary = root.document.createElement("section");
    dictionary.id = "magicDictionaryScreen";
    dictionary.className = "magic-dictionary-screen hidden notranslate";
    dictionary.lang = "it";
    dictionary.setAttribute("translate", "no");
    dictionary.setAttribute("aria-labelledby", "magicDictionaryTitle");
    dictionary.innerHTML = `
      <header class="magic-dictionary-header">
        <button id="magicDictionaryBack" class="magic-dictionary-back" type="button" aria-label="Indietro">
          <img src="icons/go-back.png" alt="">
        </button>
        <div class="magic-dictionary-header-title"><h1 id="magicDictionaryTitle">Dizionario</h1></div>
        <div class="magic-dictionary-language-badge" aria-label="Italiano e Bangla">
          <span>IT</span><i aria-hidden="true"></i><span lang="bn">বাংলা</span>
        </div>
      </header>
      <main class="magic-dictionary-main">
        <section class="magic-dictionary-dashboard" aria-labelledby="magicDictionaryOverviewTitle">
          <article class="magic-dictionary-overview">
            <span class="magic-dictionary-eyebrow"><i></i> ITALIANO · বাংলা</span>
            <h2 id="magicDictionaryOverviewTitle">Costruisci il tuo vocabolario della patente.</h2>
            <p>Le stesse traduzioni utilizzate nei quiz, organizzate per imparare e ripassare con continuità.</p>
            <div class="magic-dictionary-metrics">
              <div><strong id="magicDictionaryTotal">—</strong><span>Voci disponibili</span></div>
              <div><strong id="magicDictionaryLearned">0</strong><span>Già viste</span></div>
            </div>
          </article>
          <article class="magic-dictionary-plan">
            <div class="magic-dictionary-plan-top">
              <span class="magic-dictionary-plan-icon" aria-hidden="true">Aa</span>
              <span class="magic-dictionary-plan-chip">OGNI 12 ORE</span>
            </div>
            <h2>Ripasso rapido</h2>
            <p id="magicDictionaryNextReview">Disponibile ora</p>
            <div class="magic-dictionary-goal">
              <div id="magicDictionaryProgressRing" class="magic-dictionary-progress-ring"><strong id="magicDictionaryProgress">0%</strong></div>
              <div><strong>5 parole nuove</strong><span>Circa 2 minuti</span></div>
            </div>
            <button id="magicDictionaryPractice" class="magic-dictionary-practice" type="button"><span>Inizia il ripasso</span><small>5 parole</small></button>
          </article>
        </section>
        <section class="magic-dictionary-featured" aria-label="Parola in evidenza">
          <div id="magicDictionaryFeaturedSymbol" class="magic-dictionary-featured-symbol" aria-hidden="true">Aa</div>
          <div class="magic-dictionary-featured-copy">
            <span id="magicDictionaryFeaturedKind">PAROLA IN EVIDENZA</span>
            <h2 id="magicDictionaryFeaturedItalian">—</h2>
            <strong id="magicDictionaryFeaturedBangla" lang="bn">—</strong>
            <p id="magicDictionaryFeaturedMeaning" lang="bn"></p>
          </div>
          <small>Dal catalogo dei quiz</small>
        </section>
        <section class="magic-dictionary-tools" aria-label="Cerca e filtra">
          <label class="magic-dictionary-search"><span class="sr-only">Cerca nel dizionario</span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="2"></circle><path d="M16 16L21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path></svg><input id="magicDictionarySearch" type="search" placeholder="Cerca in italiano o Bangla…" autocomplete="off"></label>
          <div id="magicDictionaryFilters" class="magic-dictionary-filters" role="group" aria-label="Tipo di voce">
            <button class="is-active" type="button" data-filter="all">Tutte</button>
            <button type="button" data-filter="word">Parole</button>
            <button type="button" data-filter="phrase">Locuzioni</button>
          </div>
        </section>
        <section class="magic-dictionary-list-heading">
          <div><span>VOCABOLARIO</span><h2>Esplora tutte le voci</h2></div>
          <p id="magicDictionaryStatus" class="magic-dictionary-status" role="status">Caricamento del dizionario…</p>
        </section>
        <div id="magicDictionaryList" class="magic-dictionary-list"></div>
        <button id="magicDictionaryMore" class="magic-dictionary-more hidden" type="button" aria-controls="magicDictionaryList">
          <span class="magic-dictionary-more-media" aria-hidden="true">
            <img src="/icons/more.gif" width="36" height="36" alt="" loading="lazy" draggable="false">
            <span class="magic-dictionary-more-still"><i></i><i></i><i></i></span>
          </span><span>Mostra altre parole</span>
        </button>
        <section class="magic-dictionary-settings">
          <div><strong>Ripasso ogni 12 ore</strong><p id="magicDictionaryGateStatus">Attivo</p></div>
          <button id="magicDictionaryEnableGate" class="hidden" type="button">Riattiva</button>
        </section>
      </main>`;

    root.document.body.append(dictionary, gate);
    bindEvents();
  }

  function setGateOpen(open) {
    const gate = root.document?.getElementById("magicWordGate");
    if (!gate) return;
    const wasOpen = !gate.classList.contains("hidden");
    gate.classList.toggle("hidden", !open);
    root.document.body?.classList.toggle("magic-word-gate-open", open);
    if (!open) stopItalianSpeech();

    if (open && !wasOpen) {
      inertTargets = [...root.document.body.children].filter(element => element !== gate && !element.inert);
      inertTargets.forEach(element => { element.inert = true; });
    } else if (!open && wasOpen) {
      inertTargets.forEach(element => { element.inert = false; });
      inertTargets = [];
    }
  }

  function gateContent() {
    return root.document?.getElementById("magicWordGateContent");
  }

  function renderGateLoading() {
    const content = gateContent();
    if (!content) return;
    stopItalianSpeech();
    root.document.getElementById("magicWordGateMeter").style.width = "0%";
    content.innerHTML = `
      <span class="magic-word-kicker">IL TUO RIPASSO</span>
      <div class="magic-loading-indicator magic-loading-indicator--panel" role="status">
        <span class="magic-loading-indicator__media" aria-hidden="true"><img class="magic-loading-indicator__image" src="icons/loading_headlight.gif" alt=""></span>
        <span class="sr-only">Preparazione parole in corso</span>
      </div>
      <h2 id="magicWordGateTitle">Preparo le tue 5 parole…</h2>
      <p>Un piccolo allenamento prima di iniziare.</p>`;
  }

  function renderGateError() {
    const content = gateContent();
    if (!content) return;
    stopItalianSpeech();
    content.innerHTML = `
      <span class="magic-word-kicker">CONNESSIONE</span>
      <div class="magic-word-symbol">↻</div>
      <h2 id="magicWordGateTitle">Non riesco a caricare le parole</h2>
      <p>Controlla la connessione e riprova. Il tuo progresso non viene perso.</p>
      <button id="magicWordGateRetry" class="magic-word-primary" type="button">Riprova</button>`;
    root.document.getElementById("magicWordGateRetry")?.addEventListener("click", () => onAuthenticated({ forceReload: true }));
  }

  function distractorsFor(word, session) {
    const distinct = catalog.filter(candidate => candidate.id !== word.id && candidate.bn !== word.bn);
    return shuffled(distinct, `${session.sourceVersion}|${word.id}|options`).slice(0, 3);
  }

  function renderGateQuestion() {
    const content = gateContent();
    if (!content || !activeQuiz) return;
    if (activeQuiz.correctCount >= REQUIRED_CORRECT) {
      finishGateSession();
      return;
    }
    const wordId = activeQuiz.wordIds[activeQuiz.currentIndex];
    const word = findWord(wordId);
    if (!word) {
      activeQuiz = null;
      void onAuthenticated({ forceNew: true });
      return;
    }

    answerLocked = false;
    const completed = Number(activeQuiz.correctCount || 0);
    const options = shuffled([word, ...distractorsFor(word, activeQuiz)], `${activeQuiz.sourceVersion}|${word.id}|order`);
    const meter = root.document.getElementById("magicWordGateMeter");
    if (meter) meter.style.width = `${(completed / REQUIRED_CORRECT) * 100}%`;

    content.innerHTML = `
      <header class="word-review-cover">
        <div class="magic-word-topline"><span class="magic-word-kicker">5 PAROLE OGNI 12 ORE</span><strong>${completed + 1} / ${REQUIRED_CORRECT}</strong></div>
        <h2 id="magicWordGateTitle" class="magic-word-prompt" lang="it" tabindex="-1">${escapeHtml(word.it)}</h2>
      </header>
      <div class="word-review-page">
      <p class="magic-word-question-label">Qual è il significato corretto?</p>
      <div class="magic-word-options" role="group" aria-label="Scegli il significato">
        ${options.map(option => `<button type="button" data-word-id="${escapeHtml(option.id)}" lang="bn"><span class="word-review-pair"><span lang="bn">${escapeHtml(option.bn)}</span><span lang="it" hidden>${escapeHtml(option.it)}</span></span></button>`).join("")}
      </div>
      <p id="magicWordFeedback" class="magic-word-feedback" role="status"></p>
      <button id="magicWordNext" class="word-review-next" type="button" hidden>${completed + 1 === REQUIRED_CORRECT ? "Concludi il ripasso" : "Prossima parola"}</button>
      ${activeQuiz.manual
        ? '<button id="magicWordManualClose" class="magic-word-optout" type="button">Chiudi allenamento</button>'
        : '<button id="magicWordOptOut" class="magic-word-optout" type="button"><span lang="bn">শব্দচর্চা বন্ধ করুন</span> <span lang="it">Disattiva il ripasso</span></button>'}
      </div>`;

    content.querySelectorAll("[data-word-id]").forEach(button => {
      button.addEventListener("click", () => answerGateQuestion(button, button.dataset.wordId, word.id));
    });
    root.document.getElementById("magicWordNext").addEventListener("click", renderGateQuestion, { once: true });
    root.document.getElementById("magicWordOptOut")?.addEventListener("click", renderOptOutConfirmation);
    root.document.getElementById("magicWordManualClose")?.addEventListener("click", closeManualPractice);
    content.querySelector(".magic-word-prompt")?.focus();
    speakItalian(word.it, { delayMs: WORD_ARRIVAL_SPEECH_DELAY_MS });
  }

  function closeManualPractice() {
    const preference = readPreference();
    if (preference.active?.manual === true) {
      preference.active = null;
      writePreference(preference);
    }
    activeQuiz = null;
    setGateOpen(false);
  }

  function answerGateQuestion(button, selectedId, correctId) {
    if (answerLocked || !activeQuiz) return;
    const feedback = root.document.getElementById("magicWordFeedback");
    const correct = selectedId === correctId;
    const choices = gateContent().querySelectorAll("[data-word-id]");
    for (const choice of choices) {
      const isAnswer = choice.dataset.wordId === correctId;
      choice.querySelector('[lang="it"]').hidden = false;
      choice.classList.toggle("is-correct", isAnswer);
      choice.disabled = correct || !isAnswer;
    }
    if (!correct) {
      button.classList.add("is-wrong");
      const rightChoice = Array.from(choices).find(choice => choice.dataset.wordId === correctId);
      if (feedback) feedback.textContent = `La risposta corretta è «${rightChoice.querySelector('[lang="bn"]').textContent}». Selezionala per continuare.`;
      rightChoice.focus({ preventScroll: true });
      const selectedWord = findWord(selectedId);
      if (selectedWord?.it) speakItalian(selectedWord.it);
      return;
    }

    answerLocked = true;
    stopItalianSpeech();
    if (feedback) feedback.textContent = "Corretto!";
    activeQuiz.correctCount = Number(activeQuiz.correctCount || 0) + 1;
    activeQuiz.currentIndex = Number(activeQuiz.currentIndex || 0) + 1;

    const preference = readPreference();
    preference.active = activeQuiz;
    writePreference(preference);

    const next = root.document.getElementById("magicWordNext");
    next.hidden = false;
    next.focus({ preventScroll: true });
  }

  function openHomeAfterUnlock() {
    const gate = root.document?.getElementById("magicWordGate");
    gate?.classList.add("is-unlocking");
    root.setTimeout(() => {
      setGateOpen(false);
      gate?.classList.remove("is-unlocking");
      if (typeof root.showHome === "function") {
        root.showHome();
        return;
      }
      if (typeof root.location?.assign === "function") root.location.assign("/home");
      else if (root.location) root.location.href = "/home";
    }, 280);
  }

  function finishGateSession() {
    stopItalianSpeech();
    const manualSession = activeQuiz?.manual === true;
    const preference = readPreference();
    const completedIds = [...(activeQuiz?.wordIds || [])];
    preference.lastCompletedAt = Date.now();
    const completed = new Set(completedIds);
    preference.history = normalizeHistory([
      ...preference.history.filter(id => !completed.has(id)),
      ...completedIds
    ]);
    preference.active = null;
    writePreference(preference);
    activeQuiz = null;

    const meter = root.document.getElementById("magicWordGateMeter");
    if (meter) meter.style.width = "100%";
    const content = gateContent();
    if (!content) return;
    if (manualSession) {
      content.innerHTML = `
        <span class="magic-word-kicker">ALLENAMENTO COMPLETATO</span>
        <div class="magic-word-symbol is-success">✓</div>
        <h2 id="magicWordGateTitle">5 parole ripassate</h2>
        <p>Ottimo lavoro. Puoi continuare a consultare il dizionario.</p>
        <button id="magicWordGateEnter" class="magic-word-primary" type="button">Torna al dizionario</button>`;
      root.document.getElementById("magicWordGateEnter")?.addEventListener("click", () => {
        setGateOpen(false);
        renderDictionary();
      });
      root.document.getElementById("magicWordGateEnter")?.focus();
      return;
    }

    content.innerHTML = `
      <span class="magic-word-kicker">ACCESSO COMPLETATO</span>
      <div class="magic-word-unlock" aria-hidden="true">
        <span class="magic-word-unlock-shackle"></span>
        <span class="magic-word-unlock-body"><i></i></span>
      </div>
      <h2 id="magicWordGateTitle">Accesso sbloccato</h2>
      <p>Hai completato le 5 parole. Apertura della Home…</p>
      <div class="magic-word-unlock-line" aria-hidden="true"><span></span></div>`;

    const reducedMotion = root.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
    root.setTimeout(openHomeAfterUnlock, reducedMotion ? 240 : 1650);
  }

  function renderOptOutConfirmation() {
    const content = gateContent();
    if (!content) return;
    stopItalianSpeech();
    content.innerHTML = `
      <span class="magic-word-kicker">PRIMA DI DISATTIVARE</span>
      <div class="magic-word-symbol">?</div>
      <h2 id="magicWordGateTitle">Sei sicuro?</h2>
      <p>Questo metodo ti aiuta a imparare con costanza almeno cinque parole ogni giorno. Se lo disattivi, il ripasso non apparirà più quando entri.</p>
      <div class="magic-word-confirm-actions">
        <button id="magicWordKeepLearning" class="magic-word-primary" type="button">No, continuo a imparare</button>
        <button id="magicWordDisable" class="magic-word-danger" type="button">Sì, disattiva</button>
      </div>`;
    root.document.getElementById("magicWordKeepLearning")?.addEventListener("click", renderGateQuestion);
    root.document.getElementById("magicWordDisable")?.addEventListener("click", disableGate);
    root.document.getElementById("magicWordKeepLearning")?.focus();
  }

  function disableGate() {
    const preference = readPreference();
    preference.disabled = true;
    preference.disabledAt = Date.now();
    preference.active = null;
    writePreference(preference);
    activeQuiz = null;
    updateGateSetting();
    setGateOpen(false);
  }

  function enableGate() {
    const preference = readPreference();
    preference.disabled = false;
    preference.disabledAt = 0;
    preference.lastCompletedAt = 0;
    preference.active = null;
    writePreference(preference);
    updateGateSetting();
  }

  async function onAuthenticated(options = {}) {
    ensureElements();
    if (!isGateDue() && options.forceNew !== true) {
      updateGateSetting();
      return false;
    }

    setGateOpen(true);
    renderGateLoading();
    try {
      await loadCatalog({ force: options.forceReload === true });
      const preference = readPreference();
      const resumable = preference.active
        && Array.isArray(preference.active.wordIds)
        && preference.active.wordIds.length === REQUIRED_CORRECT
        && preference.active.wordIds.every(id => findWord(id));
      activeQuiz = resumable && options.forceNew !== true
        ? preference.active
        : createGateSession(preference);
      preference.active = activeQuiz;
      writePreference(preference);
      renderGateQuestion();
      return true;
    } catch (error) {
      console.error("[magic-dictionary] gate unavailable", error);
      renderGateError();
      return false;
    }
  }

  function escapeHtml(value = "") {
    return String(value)
      .replace(/&/gu, "&amp;")
      .replace(/</gu, "&lt;")
      .replace(/>/gu, "&gt;")
      .replace(/"/gu, "&quot;")
      .replace(/'/gu, "&#39;");
  }

  function dictionaryLearningStats(words, preference, now = Date.now()) {
    const availableIds = new Set((Array.isArray(words) ? words : []).map(word => word?.id).filter(Boolean));
    const learned = normalizeHistory(preference?.history).filter(id => availableIds.has(id)).length;
    const total = availableIds.size;
    const percent = total ? Math.min(100, Math.round((learned / total) * 100)) : 0;
    const lastCompletedAt = Number(preference?.lastCompletedAt || 0);
    let nextReview = "Disponibile ora";

    if (preference?.disabled === true) {
      nextReview = "Ripasso disattivato";
    } else if (lastCompletedAt > 0) {
      const remainingMinutes = Math.ceil(Math.max(0, lastCompletedAt + GATE_INTERVAL_MS - now) / 60000);
      if (remainingMinutes > 0) {
        const hours = Math.floor(remainingMinutes / 60);
        const minutes = remainingMinutes % 60;
        nextReview = hours > 0
          ? `Tra ${hours} h${minutes ? ` ${minutes} min` : ""}`
          : `Tra ${Math.max(1, minutes)} min`;
      }
    }

    return { learned, total, percent, nextReview };
  }

  function featuredDictionaryWord(now = Date.now()) {
    if (!catalog.length) return null;
    const date = new Date(now);
    const dayKey = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
    return shuffled(catalog, `featured|${dayKey}|${manifestInfo?.sha256 || VERSION}`)[0] || null;
  }

  function updateDictionaryDashboard(preference = readPreference()) {
    if (!catalog.length) return;
    const stats = dictionaryLearningStats(catalog, preference);
    const total = root.document?.getElementById("magicDictionaryTotal");
    const learned = root.document?.getElementById("magicDictionaryLearned");
    const progress = root.document?.getElementById("magicDictionaryProgress");
    const ring = root.document?.getElementById("magicDictionaryProgressRing");
    const nextReview = root.document?.getElementById("magicDictionaryNextReview");
    const featured = featuredDictionaryWord();

    if (total) {
      total.textContent = String(stats.total);
      total.setAttribute("aria-label", `${stats.total} voci sincronizzate`);
    }
    if (learned) learned.textContent = String(stats.learned);
    if (progress) progress.textContent = `${stats.percent}%`;
    if (ring) ring.style.setProperty("--dictionary-progress", `${stats.percent}%`);
    if (nextReview) nextReview.textContent = stats.nextReview;

    if (featured) {
      const phrase = featured.type === "phrase";
      const symbol = root.document?.getElementById("magicDictionaryFeaturedSymbol");
      const kind = root.document?.getElementById("magicDictionaryFeaturedKind");
      const italian = root.document?.getElementById("magicDictionaryFeaturedItalian");
      const bangla = root.document?.getElementById("magicDictionaryFeaturedBangla");
      const meaning = root.document?.getElementById("magicDictionaryFeaturedMeaning");
      if (symbol) symbol.textContent = phrase ? "“”" : "Aa";
      if (kind) kind.textContent = phrase ? "LOCUZIONE IN EVIDENZA" : "PAROLA IN EVIDENZA";
      if (italian) italian.textContent = featured.it;
      if (bangla) bangla.textContent = featured.bn;
      if (meaning) meaning.textContent = featured.simpleBn;
    }
  }

  function filteredDictionaryWords() {
    const input = root.document?.getElementById("magicDictionarySearch");
    const query = String(input?.value || "").normalize("NFKC").trim().toLocaleLowerCase("it-IT");
    return catalog.filter(word => {
      if (dictionaryFilter !== "all" && word.type !== dictionaryFilter) return false;
      if (!query) return true;
      return `${word.it} ${word.bn} ${word.simpleBn}`.normalize("NFKC").toLocaleLowerCase("it-IT").includes(query);
    });
  }

  function audioButton(word) {
    return `<button class="magic-dictionary-audio" type="button" lang="it"
      data-dictionary-audio="sequence" data-entry-id="${escapeHtml(word.id)}"
      aria-label="Ascolta ${escapeHtml(word.it)} in italiano, poi Bangla e descrizione" aria-pressed="false"
      title="Ascolta italiano, Bangla e descrizione">
      <img class="magic-dictionary-audio-icon" src="/icons/human_talking.png" width="28" height="28" alt="" draggable="false">
      <span class="magic-dictionary-audio-fallback" aria-hidden="true">IT/BN</span>
      <span class="magic-loading-indicator magic-loading-indicator--inline magic-dictionary-audio-loading" aria-hidden="true"><img class="magic-loading-indicator__image" src="/icons/loading_headlight.gif" alt=""></span>
    </button>`;
  }

  function dictionarySpeechParts(word) {
    const parts = [
      { entryId: word.id, language: "it", part: "label", text: word.it },
      { entryId: word.sourceId, language: "bn", part: "label", text: word.bn }
    ];
    if (normalizeBangla(word.simpleBn) && normalizeBangla(word.simpleBn) !== normalizeBangla(word.bn)) {
      parts.push({ entryId: word.descriptionId || word.sourceId, language: "bn", part: "description", text: word.simpleBn });
    }
    return parts;
  }

  function dictionaryAudioIdentity() {
    const session = storedSession();
    return {
      phone: currentPhone(),
      deviceId: String(session.deviceId || readLocal("deviceId") || ""),
      accessToken: String(readLocal("accessToken") || session.accessToken || "")
    };
  }

  function resetDictionaryPlayback(playback) {
    if (!playback || playback.disposed) return;
    playback.disposed = true;
    if (dictionaryPlayback === playback) dictionaryPlayback = null;
    playback.controller.abort();
    root.clearTimeout(playback.timer);
    if (playback.audio) {
      playback.audio.onended = playback.audio.onerror = null;
      playback.audio.pause();
      playback.audio.removeAttribute("src");
      playback.audio.load();
    }
    if (playback.url) { root.URL.revokeObjectURL(playback.url); playback.url = null; }
    playback.button.classList.remove("is-loading", "is-playing");
    playback.button.removeAttribute("aria-busy");
    playback.button.setAttribute("aria-pressed", "false");
    playback.button.setAttribute("aria-label", playback.label);
  }

  function stopDictionaryAudio() {
    const playback = dictionaryPlayback;
    if (!playback) return;
    if (playback.token && root.MagicAudioFocus?.isCurrent(playback.token)) {
      void root.MagicAudioFocus.cancelTransient(playback.token, { resume: false, reason: "dictionary-stop" });
    } else resetDictionaryPlayback(playback);
  }

  function finishDictionaryAudio(playback, message = "") {
    if (dictionaryPlayback !== playback) return;
    resetDictionaryPlayback(playback);
    if (playback.token) void root.MagicAudioFocus?.completeTransient(playback.token, { resume: true });
    const status = playback.button.closest("article")?.querySelector(".magic-dictionary-audio-message");
    if (status) {
      status.textContent = message;
      status.hidden = !message;
    }
  }

  async function playDictionaryAudio(button) {
    if (dictionaryPlayback?.button === button) { stopDictionaryAudio(); return; }
    const word = findWord(button.dataset.entryId);
    if (!word) return;
    stopItalianSpeech();
    // beginTransient supersedes the previous word without losing a suspended explanation.
    if (!root.MagicAudioFocus) stopDictionaryAudio();
    const identity = dictionaryAudioIdentity();
    const text = word.it;
    const parts = dictionarySpeechParts(word);
    const key = JSON.stringify([identity.phone, identity.deviceId, parts]);
    const playback = { button, label: button.getAttribute("aria-label"), controller: new root.AbortController(), audio: null, timer: 0, token: null };
    root.cancelPendingQuizExplanationAudio?.({ preserveStartedPlayback: Boolean(root.MagicAudioFocus) });
    root.cancelPendingStudyExplanationAudio?.();
    playback.token = root.MagicAudioFocus?.beginTransient({ key: `dictionary:${key}`, stop: () => resetDictionaryPlayback(playback) });
    dictionaryPlayback = playback;
    const message = button.closest("article")?.querySelector(".magic-dictionary-audio-message");
    if (message) { message.hidden = true; message.textContent = ""; }
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    button.setAttribute("aria-label", `Caricamento audio. Tocca per annullare: ${text}`);
    const current = () => dictionaryPlayback === playback
      && dictionaryAudioIdentity().phone === identity.phone
      && dictionaryAudioIdentity().deviceId === identity.deviceId;
    const discardStale = () => {
      if (dictionaryPlayback === playback) stopDictionaryAudio();
      else resetDictionaryPlayback(playback);
    };
    playback.timer = root.setTimeout(() => finishDictionaryAudio(playback, "Audio non disponibile. Tocca l’icona per riprovare."), 30_000);
    try {
      if (!identity.phone || !identity.deviceId) throw new Error("dictionary_session");
      // Prepare the complete short reading before playback: the language pause
      // is deliberate, not a wait for a network response between languages.
      const groups = await Promise.all(parts.map(async part => {
        const cacheKey = JSON.stringify([identity.phone, identity.deviceId, part]);
        const cached = dictionaryAudioCache.get(cacheKey);
        if (cached) return { ...part, clips: cached, cacheKey };
        const response = await root.fetch("/api/quiz", {
          method: "POST", cache: "no-store", signal: playback.controller.signal,
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${identity.accessToken}` },
          body: JSON.stringify({ action: "getDictionaryAudio", phone: identity.phone, deviceId: identity.deviceId, ...part })
        });
        if (!current()) throw new Error("dictionary_stale");
        if (response.status === 401 || response.status === 403) throw new Error("dictionary_session");
        if (!response.ok) throw new Error("dictionary_audio");
        const data = await response.json();
        if (!current()) throw new Error("dictionary_stale");
        const clips = data.clips || [{ audio: data.audio, mimeType: data.mimeType }];
        if (data.language !== part.language || !Array.isArray(clips) || !clips.length || clips.length > 4
          || clips.some(clip => typeof clip.audio !== "string" || !clip.audio || clip.audio.length > 4 * 1024 * 1024)) throw new Error("dictionary_audio");
        if (data.accessToken) {
          writeLocal("accessToken", data.accessToken);
          writeLocal("accessTokenExpiresAt", data.accessTokenExpiresAt);
        }
        // Small, session-only cache: repeat taps do not generate new speech requests.
        if (dictionaryAudioCache.size >= 12) dictionaryAudioCache.delete(dictionaryAudioCache.keys().next().value);
        dictionaryAudioCache.set(cacheKey, clips);
        return { ...part, clips, cacheKey };
      }));
      if (!current()) { discardStale(); return; }
      const queue = groups.flatMap(group => group.clips.map(clip => ({ ...clip, language: group.language, part: group.part, cacheKey: group.cacheKey })));
      const audio = new root.Audio();
      playback.audio = audio;
      let index = 0;
      const playNext = async () => {
        if (!current()) { discardStale(); return; }
        const data = queue[index];
        try {
          root.clearTimeout(playback.timer);
          if (playback.url) root.URL.revokeObjectURL(playback.url);
          const encoded = data.audio.replace(/^data:audio\/[a-z0-9.+-]+;base64,/iu, "").replace(/\s/gu, "");
          if (!/^[a-z0-9+/]+=*$/iu.test(encoded)) throw new Error("dictionary_audio");
          const mime = /^audio\/(mpeg|wav|ogg|mp4|webm)$/u.test(data.mimeType) ? data.mimeType : "audio/mpeg";
          const bytes = Uint8Array.from(root.atob(encoded), character => character.charCodeAt(0));
          playback.url = root.URL.createObjectURL(new root.Blob([bytes], { type: mime }));
          audio.src = playback.url;
          audio.onended = () => {
            if (!current()) { discardStale(); return; }
            root.clearTimeout(playback.timer);
            const previous = queue[index++];
            if (index >= queue.length) { finishDictionaryAudio(playback); return; }
            const pause = previous.language !== queue[index].language ? DICTIONARY_LANGUAGE_PAUSE_MS
              : previous.part !== queue[index].part ? 280 : 100;
            playback.timer = root.setTimeout(() => { void playNext(); }, pause);
          };
          audio.onerror = () => {
            dictionaryAudioCache.delete(data.cacheKey);
            finishDictionaryAudio(playback, "Audio non disponibile. Tocca l’icona per riprovare.");
          };
          playback.timer = root.setTimeout(() => finishDictionaryAudio(playback, "Audio non disponibile. Tocca l’icona per riprovare."), 20_000);
          await audio.play();
          if (!current()) { discardStale(); return; }
          root.clearTimeout(playback.timer);
          playback.timer = root.setTimeout(() => finishDictionaryAudio(playback), 60_000);
          button.classList.remove("is-loading");
          button.classList.add("is-playing");
          button.removeAttribute("aria-busy");
          button.setAttribute("aria-pressed", "true");
          button.setAttribute("aria-label", `Interrompi la lettura: ${text}`);
        } catch (error) {
          if (dictionaryPlayback !== playback) return;
          if (error?.name !== "NotAllowedError") dictionaryAudioCache.delete(data.cacheKey);
          finishDictionaryAudio(playback, error?.name === "NotAllowedError"
            ? "Audio pronto: tocca di nuovo l’icona per ascoltare."
            : "Audio non disponibile. Tocca l’icona per riprovare.");
        }
      };
      await playNext();
    } catch (error) {
      if (dictionaryPlayback !== playback) return;
      if (!current()) { discardStale(); return; }
      finishDictionaryAudio(playback, error?.name === "NotAllowedError"
        ? "Audio pronto: tocca di nuovo l’icona per ascoltare."
        : error?.message === "dictionary_session" ? "Accedi di nuovo per ascoltare."
          : "Audio non disponibile. Controlla la connessione e tocca l’icona per riprovare.");
    }
  }

  function renderDictionary() {
    stopDictionaryAudio();
    const list = root.document?.getElementById("magicDictionaryList");
    const status = root.document?.getElementById("magicDictionaryStatus");
    const more = root.document?.getElementById("magicDictionaryMore");
    const total = root.document?.getElementById("magicDictionaryTotal");
    if (!list || !status || !more || !total) return;
    list.setAttribute("aria-busy", "false");

    const filtered = filteredDictionaryWords();
    const visible = filtered.slice(0, dictionaryVisibleCount);
    status.textContent = filtered.length === catalog.length
      ? `${catalog.length} parole e locuzioni sincronizzate`
      : `${filtered.length} risultati`;

    if (!visible.length) {
      list.innerHTML = `<p class="magic-dictionary-empty">Nessuna parola trovata.</p>`;
    } else {
      list.innerHTML = visible.map(word => `
        <article class="magic-dictionary-word is-${word.type}">
          <div class="magic-dictionary-term"><div><h3>${escapeHtml(word.it)}</h3></div></div>
          <div class="magic-dictionary-language-row" lang="bn"><div><strong>${escapeHtml(word.bn)}</strong><p>${escapeHtml(word.simpleBn)}</p></div>${audioButton(word)}</div>
          <p class="magic-dictionary-audio-message" role="status" lang="it" hidden></p>
        </article>`).join("");
      list.querySelectorAll(".magic-dictionary-audio-icon").forEach(img => {
        img.addEventListener("error", () => img.parentElement.classList.add("is-icon-missing"), { once: true });
      });
      list.querySelectorAll('.magic-dictionary-word').forEach((card, index) => {
        const word = visible[index];
        const record = photoIndex.get(word.id) || photoIndex.get(word.it.trim().toLocaleLowerCase('it'));
        if (!record) return;
        const button = root.document.createElement('button');
        button.type = 'button'; button.textContent = 'Foto · ছবি'; button.setAttribute('aria-expanded','false');
        card.querySelector('.magic-dictionary-term').append(button);
        const image = root.document.createElement('img');
        image.hidden = true; image.alt = record.alt || word.it;
        image.style.cssText = 'max-width:100%;height:auto;max-height:18rem;object-fit:contain';
        card.append(image);
        button.onclick = async () => {
          if (!image.hidden) { image.hidden = true; button.setAttribute('aria-expanded','false'); return; }
          button.disabled = true;
          try {
            const blob = await root.WordPhotos.read({action:'photo',wordKey:record.wordKey,version:record.updatedAt},photoView?.signal);
            if (!card.isConnected) return;
            root.WordPhotos.display(image,blob); image.hidden = false;
            button.setAttribute('aria-expanded','true');
          } catch { button.textContent = 'Riprova foto · আবার দেখুন'; }
          finally { button.disabled = false; }
        };
      });
    }
    more.classList.toggle("hidden", visible.length >= filtered.length);
    updateGateSetting();
  }

  function updateGateSetting() {
    const preference = readPreference();
    const label = root.document?.getElementById("magicDictionaryGateStatus");
    const enable = root.document?.getElementById("magicDictionaryEnableGate");
    if (label) label.textContent = preference.disabled
      ? "Disattivato su questo dispositivo"
      : "Attivo · 5 parole prima dell’accesso";
    enable?.classList.toggle("hidden", !preference.disabled);
    updateDictionaryDashboard(preference);
  }

  async function showDictionary(options = {}) {
    stopDictionaryAudio();
    photoView?.abort(); photoView = new AbortController();
    const activePhotoView = photoView;
    photoIndex.clear();
    ensureElements();
    dictionaryReturnScreen = ["home", "statistics", "errors"].includes(options.returnScreen)
      ? options.returnScreen
      : "chapters";
    const screen = root.document?.getElementById("magicDictionaryScreen");
    screen?.classList.remove("hidden");
    if (screen) screen.scrollTop = 0;
    root.scrollTo?.(0, 0);
    const status = root.document?.getElementById("magicDictionaryStatus");
    if (status) status.textContent = "Caricamento del dizionario…";
    const list = root.document?.getElementById("magicDictionaryList");
    if (list) {
      list.setAttribute("aria-busy", "true");
      list.innerHTML = `
        <div class="magic-loading-indicator magic-loading-indicator--panel magic-loading-indicator--grid" role="status">
          <span class="magic-loading-indicator__media" aria-hidden="true"><img class="magic-loading-indicator__image" src="icons/loading_headlight.gif" alt=""></span>
          <span class="magic-loading-indicator__label">Caricamento del dizionario…</span>
        </div>`;
    }
    try {
      const [ , pictures ] = await Promise.all([loadCatalog(),
        root.WordPhotos?.read({action:'catalogue'},activePhotoView.signal).catch(() => [])]);
      if (activePhotoView.signal.aborted) return;
      for (const record of pictures || []) {
        photoIndex.set(record.wordKey,record);
        photoIndex.set(record.italian.trim().toLocaleLowerCase('it'),record);
      }
      dictionaryVisibleCount = PAGE_SIZE;
      const search = root.document?.getElementById("magicDictionarySearch");
      if (search && options.query) search.value = String(options.query).slice(0, 120);
      renderDictionary();
    } catch (error) {
      if (status) status.textContent = "Dizionario non disponibile. Riprova tra poco.";
      console.error("[magic-dictionary] dictionary unavailable", error);
    }
  }

  function hideDictionary() {
    photoView?.abort(); photoIndex.clear();
    stopDictionaryAudio();
    root.document?.getElementById("magicDictionaryScreen")?.classList.add("hidden");
  }

  async function startManualPractice() {
    ensureElements();
    setGateOpen(true);
    renderGateLoading();
    try {
      await loadCatalog();
      const preference = readPreference();
      activeQuiz = createGateSession(preference);
      activeQuiz.manual = true;
      renderGateQuestion();
    } catch (error) {
      renderGateError();
    }
  }

  function bindMoreIcon() {
    const more = root.document.getElementById("magicDictionaryMore");
    if (!more) return;
    let timer = 0;
    const stop = () => { root.clearTimeout(timer); timer = 0; more.classList.remove("is-animating"); };
    const start = () => {
      stop();
      if (root.document.hidden || root.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
      more.classList.add("is-animating");
      // Keep the GIF playful on arrival, then settle so it never distracts from study.
      timer = root.setTimeout(stop, 4500);
    };
    more.querySelector("img")?.addEventListener("error", () => { more.classList.add("is-icon-missing"); stop(); }, { once: true });
    more.addEventListener("pointerenter", start);
    more.addEventListener("focus", start);
    more.addEventListener("click", stop);
    root.document.addEventListener("visibilitychange", () => { if (root.document.hidden) stop(); });
    if (root.IntersectionObserver) {
      new root.IntersectionObserver(entries => { if (entries[0]?.isIntersecting) start(); else stop(); }, { threshold: .5 }).observe(more);
    } else start();
  }

  function bindEvents() {
    bindMoreIcon();
    root.document.getElementById("magicDictionaryList")?.addEventListener("click", event => {
      const button = event.target.closest("[data-dictionary-audio]");
      if (button) void playDictionaryAudio(button);
    });
    root.document.addEventListener("visibilitychange", () => {
      if (root.document.hidden) stopDictionaryAudio();
    });
    root.addEventListener?.("pagehide", stopDictionaryAudio);
    root.addEventListener?.("popstate", stopDictionaryAudio);
    root.addEventListener?.("offline", stopDictionaryAudio);
    // The main router hides existing screens directly; observe that canonical
    // visibility rather than adding a second navigation handler.
    const dictionaryScreen = root.document.getElementById("magicDictionaryScreen");
    if (dictionaryScreen && root.MutationObserver) {
      new root.MutationObserver(() => {
        if (dictionaryScreen.hidden || dictionaryScreen.classList.contains("hidden")) stopDictionaryAudio();
      }).observe(dictionaryScreen, { attributes: true, attributeFilter: ["class", "hidden"] });
    }
    root.addEventListener?.("storage", event => {
      if ([null, "phone", "deviceId", "user_session", "session", "loggedIn"].includes(event.key)) {
        stopDictionaryAudio();
        dictionaryAudioCache.clear();
      }
    });
    root.document.getElementById("magicDictionaryBack")?.addEventListener("click", () => {
      hideDictionary();
      if (dictionaryReturnScreen === "home" && typeof root.showHome === "function") root.showHome();
      else if (dictionaryReturnScreen === "statistics" && typeof root.showLearningStatistics === "function") root.showLearningStatistics();
      else if (dictionaryReturnScreen === "errors" && typeof root.showLearningErrors === "function") root.showLearningErrors();
      else if (typeof root.showChapters === "function") root.showChapters();
      else root.location.href = "/home";
    });
    root.document.getElementById("magicDictionaryPractice")?.addEventListener("click", startManualPractice);
    root.document.getElementById("magicDictionarySearch")?.addEventListener("input", () => {
      dictionaryVisibleCount = PAGE_SIZE;
      renderDictionary();
    });
    root.document.getElementById("magicDictionaryFilters")?.addEventListener("click", event => {
      const button = event.target.closest("[data-filter]");
      if (!button) return;
      dictionaryFilter = button.dataset.filter || "all";
      dictionaryVisibleCount = PAGE_SIZE;
      root.document.querySelectorAll("#magicDictionaryFilters [data-filter]").forEach(item => {
        item.classList.toggle("is-active", item === button);
      });
      renderDictionary();
    });
    root.document.getElementById("magicDictionaryMore")?.addEventListener("click", () => {
      const previousCount = root.document.querySelectorAll("#magicDictionaryList article").length;
      dictionaryVisibleCount += PAGE_SIZE;
      renderDictionary();
      const firstNew = root.document.querySelectorAll("#magicDictionaryList article")[previousCount];
      if (firstNew) {
        firstNew.tabIndex = -1;
        firstNew.focus({ preventScroll: true });
        firstNew.scrollIntoView({ block: "nearest" });
      }
    });
    root.document.getElementById("magicDictionaryEnableGate")?.addEventListener("click", enableGate);

    root.document.getElementById("magicWordGate")?.addEventListener("keydown", event => {
      if (event.key === "Escape") event.preventDefault();
      if (event.key !== "Tab") return;
      const focusable = [...event.currentTarget.querySelectorAll("button:not([disabled]), input:not([disabled])")];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && root.document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && root.document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
  }

  function bootstrap() {
    ensureElements();
    if (isAuthenticated()) void onAuthenticated();
  }

  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", ensureElements, { once: true });
    else ensureElements();
    root.addEventListener?.("load", bootstrap, { once: true });
  }

  return {
    VERSION,
    GATE_INTERVAL_MS,
    REQUIRED_CORRECT,
    CATALOG_LIMIT,
    buildV2Catalog,
    buildV3Catalog,
    enableGate,
    hideDictionary,
    isGateDue,
    loadCatalog,
    onAuthenticated,
    readPreference,
    showDictionary,
    startManualPractice,
    __test: {
      hashString,
      dictionaryLearningStats,
      normalizeHistory,
      normalizeItalian,
      speakItalian,
      stopItalianSpeech,
      playDictionaryAudio,
      stopDictionaryAudio,
      audioButton,
      dictionarySpeechParts,
      selectFreshWords,
      seededRandom,
      shuffled
    }
  };
});
