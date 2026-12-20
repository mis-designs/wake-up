(() => {
  "use strict";
  const HELP_MANIFEST_SOURCE = "https://www.tmmbooks.eu/dist/patente/quiz-help-runtime-manifest.json";
  const LOCAL_HELP_SOURCE = "/data/patente/quiz-help-runtime-v2.json";
  let libraryPromise = null;
  let quizIdIndex = null;
  let requestId = 0;
  let activeWordPlayback = null;
  let wordAudioRequestId = 0;
  const wordAudioCache = new Map();
  const questionHelpCache = new Map();
  function currentQuestion() {
    return Array.isArray(quiz) ? quiz[current] : null;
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

  function figureNumber(question) {
    const source = String(question?.figure || question?.img || "");
    return source.match(/(\d+)(?=\.[a-z0-9]+$|$)/i)?.[1] || "";
  }

  function fingerprint(question) {
    return hash(`${normalize(question?.question)}|${figureNumber(question)}`);
  }

  function loadLibrary() {
    if (!libraryPromise) {
      window.QUIZ_HELP_RUNTIME_V3_MANIFEST_URL = HELP_MANIFEST_SOURCE;
      const remote = Promise.resolve().then(() => {
        if (!window.QuizHelpRuntimeV3?.load) throw new Error("quiz_help_runtime_v3_missing");
        return window.QuizHelpRuntimeV3.load();
      });
      libraryPromise = remote
        .catch(() => fetch(LOCAL_HELP_SOURCE, { cache: "force-cache" })
          .then(response => {
            if (!response.ok) throw new Error(`quiz_help_local_${response.status}`);
            return response.json();
          }))
        .catch(error => {
          libraryPromise = null;
          throw error;
        });
    }
    return libraryPromise;
  }

  // Start downloading the synchronized TMM Books catalog before the user opens
  // the panel. The content-hashed runtime remains safely cached by the browser.
  const prewarmLibrary = () => loadLibrary().catch(() => {});
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(prewarmLibrary, { timeout: 1500 });
  } else {
    window.setTimeout(prewarmLibrary, 500);
  }

  function displayForm(question, canonical, aliases = []) {
    const normalizedQuestion = ` ${normalize(question)} `;
    return [...new Set([...(aliases || []), canonical])]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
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
    const quizBank = typeof QUIZBANK_MODE !== "undefined" && QUIZBANK_MODE;
    if (data?.resolver) {
      let helpQuestion = question;
      if (quizBank) {
        // Occurrence IDs name a sheet position, not an All Books quiz.
        const candidates = Object.entries(data.runtime?.quizzes || {}).filter(([, row]) =>
          normalize(row.question) === normalize(question.question) && fingerprint(row) === fingerprint(question));
        if (candidates.length !== 1) return null;
        helpQuestion = { ...question, id: candidates[0][0] };
      }
      const resolved = data.resolver.resolve(helpQuestion);
      if (!resolved) return null;
      const questionBn = usableBanglaTranslation(
        resolved.questionBnStandard || resolved.questionBnEasy || resolved.questionBn
      );
      return {
        ...resolved,
        words: visibleKeywords(resolved.words),
        questionBn,
        questionBnEasy: questionBn,
        questionBnStandard: questionBn
      };
    }
    if (!quizIdIndex) {
      quizIdIndex = new Map();
      Object.values(data.quizzes).forEach(value => {
        if (!Array.isArray(value) || !value[0]) return;
        const id = String(value[0]).toLocaleLowerCase("it-IT");
        quizIdIndex.set(id, value);
        const digits = id.match(/\d+/)?.[0];
        if (digits) quizIdIndex.set(String(Number(digits)), value);
      });
    }
    const sourceId = String(question?.id ?? "").trim().toLocaleLowerCase("it-IT");
    const sourceDigits = sourceId.match(/\d+/)?.[0];
    const row = data.quizzes[fingerprint(question)]
      || (!quizBank && quizIdIndex.get(sourceId))
      || (!quizBank && sourceDigits ? quizIdIndex.get(String(Number(sourceDigits))) : null);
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
      contextBn: String(contextBn || "").trim(),
      chapter: { italian: chapter[0] || "", bangla: chapter[1] || "" },
      topic: { italian: topic[0] || "", bangla: topic[1] || "" },
      words
    };
  }

  function questionHelpKey(question) {
    return `${String(question?.id || "").trim()}|${fingerprint(question)}`;
  }

  async function resolveQuestionHelp(question, options = {}) {
    let help = null;
    let libraryLoaded = false;
    try {
      const data = await loadLibrary();
      libraryLoaded = true;
      help = decodeHelp(question, data);
    } catch (error) {
      console.warn("[Magic Book quiz help]", error?.message || error);
    }

    const synchronizedTranslation = usableBanglaTranslation(
      help?.questionBnStandard
      || help?.questionBnEasy
      || help?.questionBn
      || ""
    );
    let verifiedTranslation = synchronizedTranslation || usableBanglaTranslation(
      question.question_bd || question.questionBD || ""
    );
    let translationSource = synchronizedTranslation
      ? "runtime_v3"
      : verifiedTranslation
        ? String(question?.questionTranslationSource || "catalog")
        : "";

    if (!verifiedTranslation && typeof fetchBengaliAudio === "function") {
      options.onAutomaticBackup?.();
      try {
        const cacheKey = `${String(question?.id || fingerprint(question))}_bn_help`;
        const translated = await fetchBengaliAudio(question, cacheKey, { requireAudio: false });
        verifiedTranslation = usableBanglaTranslation(translated?.translation);
        if (verifiedTranslation) {
          translationSource = String(translated?.translationSource || "automatic");
        }
      } catch (_) {
        verifiedTranslation = "";
      }
    }

    return {
      ...(help || {}),
      translation: verifiedTranslation,
      translationSource,
      chapter: help?.chapter || null,
      topic: help?.topic || null,
      words: Array.isArray(help?.words) ? help.words : [],
      isPartial: !libraryLoaded || !verifiedTranslation
    };
  }

  function getQuestionHelp(question, options = {}) {
    const key = questionHelpKey(question);
    let request = questionHelpCache.get(key);
    if (!request) {
      request = resolveQuestionHelp(question, options)
        .then(help => {
          if (help?.isPartial) questionHelpCache.delete(key);
          return help;
        })
        .catch(error => {
          questionHelpCache.delete(key);
          throw error;
        });
      questionHelpCache.set(key, request);
    }
    return request;
  }

  window.QuizHelpData = Object.freeze({ getQuestionHelp });

  function disposeWordAudio(playback) {
    if (!playback) return;
    if (activeWordPlayback === playback) activeWordPlayback = null;
    wordAudioRequestId += 1;
    playback.controller?.abort();
    playback.audio?.pause();
    playback.audio?.removeAttribute("src");
    playback.audio?.load();
    playback.button.classList.remove("is-playing", "is-loading");
    playback.button.removeAttribute("aria-busy");
    if (playback.button === allWordsButton) {
      playback.button.setAttribute("aria-pressed", "false");
      el("keyword-translation-status").textContent = "";
    }
    playback.button.disabled = false;
    if (playback.url) URL.revokeObjectURL(playback.url);
  }

  function stopWordAudio({ resume = false, reason = "manual" } = {}) {
    const playback = activeWordPlayback;
    if (!playback) return;
    const focus = window.MagicAudioFocus;
    if (playback.focusToken && focus?.isCurrent(playback.focusToken)) {
      void focus.cancelTransient(playback.focusToken, { resume, reason });
      return;
    }
    disposeWordAudio(playback);
  }

  function completeWordAudio(playback, { resume = true } = {}) {
    if (!playback || activeWordPlayback !== playback) return false;
    const focus = window.MagicAudioFocus;
    disposeWordAudio(playback);
    if (playback.focusToken && focus) {
      void focus.completeTransient(playback.focusToken, { resume });
    }
    return true;
  }

  window.stopQuizHelpAudio = () => stopWordAudio({ resume: false, reason: "context-change" });

  function wordAudioUrl(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
  }

  function keywordSpeech(word) {
    return word.ttsBn || [word.bangla, word.simpleBn].filter(Boolean).join("। ");
  }

  // Keep each TTS request within the quiz audio limit and preserve word boundaries.
  function speechParts(text) {
    const parts = [];
    while (text.length > 500) {
      const boundary = text.lastIndexOf(" ", 500);
      const end = boundary > 0 ? boundary : 500;
      parts.push(text.slice(0, end));
      text = text.slice(end).trimStart();
    }
    if (text) parts.push(text);
    return parts;
  }

  async function playKeyword(word, button) {
    const group = button === allWordsButton;
    const text = keywordSpeech(word);
    const cleanText = String(text || "").trim();
    if (!usableBanglaTranslation(cleanText)) {
      showAudioUnavailableToast?.("Audio bangla non disponibile");
      return;
    }
    if (typeof TRIAL_MODE !== "undefined" && TRIAL_MODE) {
      showAudioUnavailableToast?.("Audio parole disponibile con l'accesso completo");
      return;
    }

    const key = hash(word.italian + "|" + cleanText);
    if (activeWordPlayback?.key === key) {
      stopWordAudio({ resume: false, reason: "manual" });
      return;
    }

    const controller = new AbortController();
    const playback = { audio: null, url: "", button, key, controller, focusToken: null };
    const deadline = setTimeout(() => controller.abort(), 15000);
    controller.signal.addEventListener("abort", () => clearTimeout(deadline), {once:true});
    const focus = window.MagicAudioFocus;
    window.cancelPendingQuizExplanationAudio?.({ preserveStartedPlayback: Boolean(focus) });
    if (focus) {
      playback.focusToken = focus.beginTransient({
        key: `quiz-word:${key}`,
        stop: () => disposeWordAudio(playback)
      });
    } else {
      stopAllAudio?.();
    }
    activeWordPlayback = playback;
    const ownRequest = ++wordAudioRequestId;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    if (group) {
      button.setAttribute("aria-pressed", "true");
      el("keyword-translation-status").textContent = "Preparazione della spiegazione…";
    }
    try {
      const cached = async (cacheKey, url) => {
        if (wordAudioCache.has(cacheKey)) return wordAudioCache.get(cacheKey);
        const data = await fetchQuizJson(url, {signal:controller.signal});
        if (!data?.audio) throw Error("audio_not_available");
        if (wordAudioCache.size >= 48) wordAudioCache.delete(wordAudioCache.keys().next().value);
        wordAudioCache.set(cacheKey, data.audio);
        return data.audio;
      };
      const [it, ...clips] = await Promise.all([
        group || QUIZBANK_MODE ? null : cached("it:"+word.italian, buildQuizApiUrl("getItalianAudio", { text: word.italian })).catch(()=>null),
        ...speechParts(cleanText).map(part => cached("bn:"+part, buildQuizApiUrl("getTTS", { text: part })).catch(()=>null))
      ]);
      clearTimeout(deadline);
      if (ownRequest !== wordAudioRequestId || activeWordPlayback !== playback) return;
      button.classList.remove("is-loading");
      button.removeAttribute("aria-busy");
      button.classList.add("is-playing");
      if (controller.signal.aborted) throw Error("audio_timeout");
      const play = async base64 => {
        if (controller.signal.aborted) return;
        if (!base64) throw Error("audio_not_available");
        if (playback.url) URL.revokeObjectURL(playback.url);
        const audio = playback.audio = new Audio(playback.url = wordAudioUrl(base64));
        // A WebView can stall after play() with neither an error nor an end.
        // Limit inactivity, not the duration of a spoken example.
        let stalled, cancel;
        try {
          await new Promise((resolve,reject) => {
            cancel = resolve;
            controller.signal.addEventListener("abort",cancel,{once:true});
            audio.onended = resolve;
            audio.onerror = () => reject(Error("audio_unavailable"));
            audio.ontimeupdate = () => {
              clearTimeout(stalled);
              stalled = setTimeout(() => {
                audio.pause();
                reject(Error("audio_stalled"));
              }, 12000);
            };
            audio.ontimeupdate();
            audio.play().catch(reject);
          });
        } finally {
          clearTimeout(stalled);
          controller.signal.removeEventListener("abort",cancel);
          audio.onended = audio.onerror = audio.ontimeupdate = null;
        }
      };
      if (it) await play(it).catch(()=>{});
      if (controller.signal.aborted || ownRequest !== wordAudioRequestId) return;
      const example = el("keyword-translation-text");
      example.textContent = word.simpleBn || word.bangla || "";
      if (group) el("keyword-translation-status").textContent = "Spiegazione in bangla…";
      for (const clip of clips) {
        if (controller.signal.aborted || ownRequest !== wordAudioRequestId) return;
        await play(clip);
      }
      completeWordAudio(playback, {resume:true});
    } catch (error) {
      clearTimeout(deadline);
      if (ownRequest !== wordAudioRequestId || activeWordPlayback !== playback) return;
      if (completeWordAudio(playback, { resume: true })) {
        showAudioUnavailableToast?.("Audio bangla non disponibile");
      }
    }
  }


  const el = id => document.getElementById(id);
  const questionText = el("question");
  const workspace = el("quiz-help-workspace");
  const translationText = el("quiz-help-translation-text");
  const translationStatus = el("quiz-help-translation-status");
  const wordsList = el("quiz-help-words");
  const allWordsButton = el("keyword-help-audio");
  const listen = el("quiz-question-listen");
  const audio = el("quiz-italian-audio");
  const toggles = [el("quiz-help-toggle"), el("quiz-question-keywords")];

  function getShortKeywordBangla(entry) {
    // Never slice a definition mid-sentence: reviewed glosses are short, other meanings wrap.
    return window.QuizWordLabels?.meaning(entry) || String(entry?.bangla || "").trim().replace(/\s+/gu, " ");
  }

  function prepareKeywordEntriesForDisplay(entries) {
    const byConcept = new Map();
    const order = [];
    const entryScore = entry => {
      const canonical = normalize(
        entry?.canonicalItalian || entry?.lemma || entry?.italian
      );
      const visible = normalize(entry?.italian);
      return (canonical && canonical === visible ? 8 : 0)
        + (String(entry?.id || "").startsWith("w_") ? 4 : 0)
        + (entry?.simpleIt ? 1 : 0);
    };

    (entries || []).forEach(rawEntry => {
      if (!rawEntry?.italian) return;
      const canonical = normalize(
        rawEntry.canonicalItalian || rawEntry.lemma || rawEntry.italian
      );
      const visible = normalize(rawEntry.italian);
      if (!canonical || !visible) return;

      // Una frase tecnica composta non può essere attivata da una sua singola parola.
      if (
        rawEntry.type === "technical_phrase" &&
        canonical.includes(" ") &&
        !visible.includes(" ")
      ) return;

      const next = {
        ...rawEntry,
        italian: String(rawEntry.italian).trim(),
        fullBangla: rawEntry.fullBangla || rawEntry.bangla,
        bangla: getShortKeywordBangla(rawEntry)
      };
      if (!next.bangla) return;

      if (!byConcept.has(canonical)) {
        order.push(canonical);
        byConcept.set(canonical, next);
        return;
      }

      const current = byConcept.get(canonical);
      if (entryScore(next) > entryScore(current)) byConcept.set(canonical, next);
    });

    const byVisible = new Map();
    const visibleOrder = [];
    order.map(key => byConcept.get(key)).forEach(entry => {
      const visible = normalize(entry.italian);
      if (!byVisible.has(visible)) {
        visibleOrder.push(visible);
        byVisible.set(visible, entry);
        return;
      }
      if (entryScore(entry) > entryScore(byVisible.get(visible))) {
        byVisible.set(visible, entry);
      }
    });
    return visibleOrder.map(key => byVisible.get(key));
  }

  function renderWords(words = [], narration = "") {
    words = prepareKeywordEntriesForDisplay(words);
    wordsList.replaceChildren();
    allWordsButton.classList.toggle("hidden", !words.length);
    allWordsButton.setAttribute("aria-pressed", "false");
    allWordsButton.onclick = words.length ? () => {
      const ttsBn = usableBanglaTranslation(narration) || words.map(keywordSpeech).filter(Boolean).join(" ");
      const simpleBn = words.map(word => [word.bangla, word.simpleBn].filter(Boolean).join("। ")).join(" ");
      void playKeyword({ italian: "", ttsBn, simpleBn }, allWordsButton);
    } : null;
    el("keyword-translation-status").textContent = words.length ? "" : "Parole chiave non disponibili per questa domanda.";
    for (const word of words) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "keyword-word-button";
      button.classList.add("magic-loading-control");
      for (const [lang, name, value] of [
        ["it", "keyword-italian", word.italian],
        ["bn", "keyword-bangla", word.bangla || word.simpleBn]
      ]) {
        const label = document.createElement("span");
        label.lang = lang;
        label.className = name;
        label.textContent = lang === "it" && window.MagicItalianDisplay
          ? window.MagicItalianDisplay.initialUppercase(value || "") : value || "";
        button.append(label);
      }
      button.addEventListener("click", async () => {
        const ticket = requestId;
        if (await window.QuizIllustrations?.showWord(word, button)) return;
        if (ticket === requestId && button.isConnected) {
          void playKeyword(word, button);
        }
      });
      wordsList.append(button);
    }
  }
  async function render() {
    const question = currentQuestion();
    if (!question?.question) return;
    const ownRequest = ++requestId;
    stopWordAudio();
    workspace.setAttribute("aria-busy", "true");
    el("keyword-translation-status").textContent = "";
    el("keyword-translation-text").textContent = "";
    translationText.textContent = "";
    translationStatus.classList.add("magic-loading-inline-status", "is-loading");
    translationStatus.textContent = "Caricamento traduzione…";
    wordsList.replaceChildren();
    allWordsButton.classList.add("hidden");
    allWordsButton.onclick = null;

    let help = null;
    try {
      help = await getQuestionHelp(question, {
        onAutomaticBackup: () => {
          if (ownRequest === requestId) {
            translationStatus.textContent = "Creo la traduzione automatica di backup…";
          }
        }
      });
    } catch (error) {
      if (ownRequest !== requestId) return;
      console.warn("[Magic Book quiz help]", error?.message || error);
    }
    if (ownRequest !== requestId) return;
    workspace.setAttribute("aria-busy", "false");
    const verifiedTranslation = usableBanglaTranslation(help?.translation);
    translationText.textContent = verifiedTranslation;
    translationStatus.classList.remove("is-loading");
    translationStatus.textContent = verifiedTranslation
      ? (help?.translationSource === "automatic" ? "Traduzione automatica di backup." : "")
      : (question.question_en ? "Traduzione in bangla non disponibile al momento." : "Traduzione non disponibile al momento.");
    workspace.classList.toggle("is-dense", verifiedTranslation.length > 450);
    renderWords(help?.words || [], help?.ttsBn);
  }

  function setOpen(active) {
    workspace.classList.toggle("hidden", !active);
    workspace.setAttribute("aria-hidden", String(!active));
    for (const button of [...toggles, questionText]) {
      button.setAttribute("aria-expanded", String(active));
    }
  }
  // Only the shared reading area scrolls on short screens. Show the start
  // of the translation without losing more of the question than necessary.
  function revealHelp() {
    const area = document.querySelector(".quiz-reading-space");
    if (area.scrollHeight <= area.clientHeight) return;
    const view = area.getBoundingClientRect();
    const top = workspace.getBoundingClientRect().top;
    if (top <= view.top) return;
    const line = parseFloat(getComputedStyle(translationText).lineHeight);
    const needed = translationText.getBoundingClientRect().top + 3 * line - view.bottom;
    if (needed > 0) area.scrollTop += Math.min(top - view.top, Math.ceil(needed));
  }
  function open() {
    if (!currentQuestion() || !workspace.classList.contains("hidden")) return;
    setOpen(true);
    void render();
    revealHelp();
  }
  function close() {
    if (workspace.classList.contains("hidden") && !workspace.contains(document.activeElement)) return;
    const restore = workspace.contains(document.activeElement);
    ++requestId;
    setOpen(false);
    document.querySelector(".quiz-reading-space").scrollTop = 0;
    workspace.setAttribute("aria-busy","false");
    stopWordAudio();
    if (restore) questionText.focus({preventScroll:true});
  }
  document.querySelector(".quiz-font-controls").addEventListener("click", event => {
    if (event.target.closest("#text-size-reset")) {
      document.querySelector(".quiz-reading-space").scrollTop = 0;
      document.querySelector(".question-area").scrollTop = 0;
      workspace.scrollTop = 0;
      workspace.querySelectorAll(".translation-card-body").forEach(node => node.scrollTop = 0);
    }
    if (!workspace.classList.contains("hidden")) revealHelp();
  });
  questionText.addEventListener("click", event => {
    if (!event.target.closest(".quiz-image-word")) open();
  });
  questionText.addEventListener("keydown", event => {
    if (event.target !== questionText || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    open();
  });
  for (const button of toggles) button.onclick = () => {
    if (workspace.classList.contains("hidden")) open();
    else { stopAllAudio(); close(); }
  };
  document.querySelectorAll("[data-help-close]").forEach(button => button.onclick = () => {
    stopAllAudio();
    close();
    (toggles.find(node=>node.getClientRects().length) || questionText).focus({preventScroll:true});
  });
  listen.onclick = () => audio.click();
  function syncListen() {
    for (const state of ["is-playing", "is-loading"]) listen.classList.toggle(state, audio.classList.contains(state));
    listen.setAttribute("aria-pressed", String(audio.classList.contains("is-playing")));
    listen.setAttribute("aria-busy", String(audio.classList.contains("is-loading")));
    listen.setAttribute("aria-label", audio.getAttribute("aria-label"));
    listen.disabled = audio.disabled;
  }
  new MutationObserver(syncListen).observe(audio,{attributes:true,attributeFilter:["class","aria-label","disabled"]});
  syncListen();
  window.addEventListener("magicbook:quiz-question-change", () => {
    ++requestId;
    stopWordAudio();
    document.querySelector(".question-area").scrollTop = 0;
    workspace.scrollTop = 0;
    workspace.querySelectorAll(".translation-card-body,.translation-carousel,.keyword-source-list").forEach(node => node.scrollTop = 0);
  });
  window.addEventListener("magicbook:quiz-question-ready", () => {
    if (!workspace.classList.contains("hidden")) void render();
  });
  window.addEventListener("magicbook:quiz-help-close", close);
  window.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.defaultPrevented || workspace.classList.contains("hidden")
      || [...document.querySelectorAll("dialog[open], .modal-overlay, [aria-modal=true]")].some(node => node.getClientRects().length)) return;
    event.preventDefault();
    workspace.querySelector("[data-help-close]").click();
  });
  window.addEventListener("pagehide", () => { close(); wordAudioCache.clear(); questionHelpCache.clear(); });
})();
