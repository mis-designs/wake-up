(() => {
  "use strict";

  const readerSizes = ["default", "large", "xlarge"];
  const readerLabels = ["100%", "115%", "130%"];
  let readerSizeIndex = 0;
  try {
    readerSizeIndex = Math.max(0, readerSizes.indexOf(localStorage.getItem("magicph-reader-size")));
  } catch (_) {}

  const decreaseText = document.getElementById("text-size-decrease");
  const increaseText = document.getElementById("text-size-increase");
  const textSizeValue = document.getElementById("text-size-value");

  function applyReaderSize() {
    const size = readerSizes[readerSizeIndex];
    if (size === "default") document.documentElement.removeAttribute("data-reader-size");
    else document.documentElement.dataset.readerSize = size;
    if (textSizeValue) textSizeValue.textContent = readerLabels[readerSizeIndex];
    if (decreaseText) decreaseText.disabled = readerSizeIndex === 0;
    if (increaseText) increaseText.disabled = readerSizeIndex === readerSizes.length - 1;
    try { localStorage.setItem("magicph-reader-size", size); } catch (_) {}
  }

  decreaseText?.addEventListener("click", () => {
    readerSizeIndex = Math.max(0, readerSizeIndex - 1);
    applyReaderSize();
  });
  increaseText?.addEventListener("click", () => {
    readerSizeIndex = Math.min(readerSizes.length - 1, readerSizeIndex + 1);
    applyReaderSize();
  });
  applyReaderSize();

  const HELP_MANIFEST_SOURCE = "https://www.tmmbooks.eu/dist/patente/quiz-help-runtime-manifest.json";
  const LOCAL_HELP_SOURCE = "/data/patente/quiz-help-runtime-v2.json";
  const questionArea = document.querySelector(".question-area");
  const questionText = document.getElementById("question");
  const clickHint = document.querySelector(".quiz-click-hint");
  const workspace = document.getElementById("quiz-help-workspace");
  const translationText = document.getElementById("quiz-help-translation-text");
  const translationStatus = document.getElementById("quiz-help-translation-status");
  const context = document.getElementById("quiz-help-context");
  const chapterIt = document.getElementById("quiz-help-chapter-it");
  const chapterBn = document.getElementById("quiz-help-chapter-bn");
  const topicIt = document.getElementById("quiz-help-topic-it");
  const topicBn = document.getElementById("quiz-help-topic-bn");
  const wordsList = document.getElementById("quiz-help-words");
  const wordDetail = document.getElementById("quiz-help-word-detail");
  const helpSource = document.getElementById("quiz-help-source");
  const helpQuestion = document.getElementById("quiz-help-question");
  const helpContent = workspace?.querySelector(".quiz-help-content");
  const quizSurface = document.querySelector(".quiz-container");
  const questionScroller = document.querySelector(".quiz-question-content");
  const figureWrap = document.getElementById("figure-wrap");
  // Only the installed shell takes over the phone screen. Browser phone help stays
  // in its original reading flow, including on small/landscape phones.
  const isNativeQuiz = document.documentElement.classList.contains("android-webview");
  const phoneHelpQuery = window.matchMedia("(max-width: 600px), (max-width: 950px) and (max-height: 500px) and (pointer: coarse)");
  const workspaceHome = document.createComment("quiz-help-inline-home");
  const figureHome = document.createComment("quiz-help-figure-home");
  workspace?.before(workspaceHome);
  figureWrap?.before(figureHome);
  let fullscreenHelp = false;
  let quizWasInert = false;
  let questionScrollBeforeHelp = 0;
  let restoreInertAfterOffline = false;
  let libraryPromise = null;
  let quizIdIndex = null;
  let requestId = 0;
  let activeWordPlayback = null;
  let wordAudioRequestId = 0;
  const wordAudioCache = new Map();
  const questionHelpCache = new Map();
  // Named PC-only presentation; the existing data/audio and phone owners stay here.
  const desktopHelp = !isNativeQuiz ? window.MagicQuizDesktopHelp?.create({
    workspace, content: helpContent, words: wordsList,
    detail: wordDetail, context, translation: translationText, status: translationStatus,
    questionButton: questionText, hasFigure: () => getFigureKey(currentQuestion()),
    onChange: syncHelpPresentation, onClose: close
  }) : null;

  // Make the existing click-to-open help discoverable on the first question,
  // including the free-trial route, without covering or replacing the question.
  questionArea?.classList.toggle("quiz-help-discoverable", Number(current) === 0);

  // At most three short CSS reminders per quiz; no polling or timer. Once help
  // has been used, the existing dismissed state suppresses every reminder.
  const hintedQuestions = new Set();
  function updateWebHint() {
    if (isNativeQuiz) return;
    const index = Number(current);
    const show = !!currentQuestion() && [0, 5, 10].includes(index)
      && !hintedQuestions.has(index) && !clickHint?.classList.contains("is-dismissed")
      && !document.hidden;
    questionArea?.classList.toggle("quiz-help-discoverable", show);
    if (show) hintedQuestions.add(index);
  }
  updateWebHint();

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

  async function playBanglaWord(text, button) {
    const cleanText = String(text || "").trim();
    if (!usableBanglaTranslation(cleanText)) {
      showAudioUnavailableToast?.("Audio bangla non disponibile");
      return;
    }
    if (typeof TRIAL_MODE !== "undefined" && TRIAL_MODE) {
      showAudioUnavailableToast?.("Audio parole disponibile con l'accesso completo");
      return;
    }

    const key = hash(cleanText);
    if (activeWordPlayback?.key === key) {
      stopWordAudio({ resume: false, reason: "manual" });
      return;
    }

    const controller = new AbortController();
    const playback = { audio: null, url: "", button, key, controller, focusToken: null };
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
    try {
      let data = wordAudioCache.get(key);
      if (!data) {
        data = await fetchQuizJson(
          buildQuizApiUrl("getTTS", { text: cleanText }),
          { signal: controller.signal }
        );
        if (!data?.audio) throw new Error("audio_not_available");
        wordAudioCache.set(key, data);
      }
      if (ownRequest !== wordAudioRequestId || activeWordPlayback !== playback) return;

      const url = wordAudioUrl(data.audio);
      const audio = new Audio(url);
      playback.audio = audio;
      playback.url = url;
      audio.addEventListener("play", () => button.classList.add("is-playing"));
      audio.addEventListener("ended", () => completeWordAudio(playback, { resume: true }), { once: true });
      audio.addEventListener("error", () => {
        if (completeWordAudio(playback, { resume: true })) {
          showAudioUnavailableToast?.("Audio bangla non disponibile");
        }
      }, { once: true });
      button.classList.remove("is-loading");
      button.removeAttribute("aria-busy");
      await audio.play();
    } catch (error) {
      if (error?.name === "AbortError" || ownRequest !== wordAudioRequestId || activeWordPlayback !== playback) return;
      if (completeWordAudio(playback, { resume: true })) {
        showAudioUnavailableToast?.("Audio bangla non disponibile");
      }
    }
  }

  function renderContext(help) {
    const visible = Boolean(help?.chapter?.italian || help?.topic?.italian);
    context.classList.toggle("hidden", !visible);
    chapterIt.textContent = window.MagicItalianDisplay.uppercase(help?.chapter?.italian);
    chapterBn.textContent = help?.chapter?.bangla || "";
    topicIt.textContent = window.MagicItalianDisplay.uppercase(help?.topic?.italian);
    topicBn.textContent = help?.topic?.bangla || "";
  }

  function showWordDetail(word, trigger) {
    stopWordAudio();
    const wasOpen = trigger.getAttribute("aria-expanded") === "true";
    wordsList.querySelectorAll("button").forEach(button => button.setAttribute("aria-expanded", "false"));
    wordDetail.classList.toggle("hidden", wasOpen);
    if (wasOpen) return;
    trigger.setAttribute("aria-expanded", "true");
    wordDetail.replaceChildren();
    const heading = document.createElement("strong");
    heading.textContent = `${window.MagicItalianDisplay.initialUppercase(word.italian)} · ${word.bangla}`;
    const italian = document.createElement("p");
    italian.textContent = window.MagicItalianDisplay.initialUppercase(word.simpleIt);
    const bangla = document.createElement("p");
    bangla.lang = "bn";
    bangla.textContent = word.simpleBn;
    const audio = document.createElement("button");
    audio.type = "button";
    audio.className = "quiz-help-word-audio magic-loading-control magic-glass-chip";
    audio.textContent = "Ascolta in Bangla";
    audio.addEventListener("click", () => playBanglaWord(word.ttsBn || `${word.bangla}। ${word.simpleBn}`, audio));
    wordDetail.append(heading, italian, bangla, audio);
    wordDetail.classList.remove("hidden");
    // Reveal the expanded meaning within the active reading area.
    wordDetail.scrollIntoView({ block: "nearest", behavior: "instant" });
  }

  function renderWords(words = []) {
    wordsList.replaceChildren();
    wordDetail.classList.add("hidden");
    if (!words.length) {
      const empty = document.createElement("p");
      empty.className = "quiz-help-empty";
      empty.textContent = "Parole chiave non disponibili per questa domanda.";
      wordsList.appendChild(empty);
      return;
    }
    words.forEach(word => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "quiz-help-word magic-glass-chip";
      button.setAttribute("aria-expanded", "false");
      button.setAttribute("aria-controls", "quiz-help-word-detail");
      const italian = document.createElement("strong");
      italian.textContent = window.MagicItalianDisplay.initialUppercase(word.italian);
      button.append(italian);
      desktopHelp?.registerWord(button, word);
      button.addEventListener("click", () => showWordDetail(word, button));
      wordsList.appendChild(button);
    });
  }

  function hasBlockingQuizLayer() {
    return ["modal-open", "loading-open", "magic-offline-active"]
      .some(name => document.body.classList.contains(name));
  }

  function setHelpFullscreen(enabled) {
    if (enabled === fullscreenHelp) return;
    fullscreenHelp = enabled;
    if (enabled) {
      questionScrollBeforeHelp = questionScroller.scrollTop;
      quizWasInert = quizSurface.hasAttribute("inert");
      const current = currentQuestion();
      helpQuestion.textContent = current?.question_en || current?.question || questionText.textContent;
      helpQuestion.lang = current?.question_en ? 'en' : 'it';
      helpSource.hidden = false;
      if (getFigureKey(currentQuestion()) && figureWrap) {
        // Move the existing protected figure, never refetch or clone a stale URL.
        helpSource.appendChild(figureWrap);
        helpSource.classList.add("has-figure");
      }
      document.body.appendChild(workspace);
      workspace.classList.add("is-fullscreen");
      workspace.setAttribute("role", "dialog");
      workspace.setAttribute("aria-modal", "true");
      workspace.setAttribute("tabindex", "-1");
      document.body.classList.add("quiz-help-fullscreen-open");
      quizSurface.setAttribute("inert", "");
      helpContent.setAttribute("tabindex", "0");
      helpContent.setAttribute("role", "region");
      helpContent.setAttribute("aria-label", "Domanda e traduzione");
      helpContent.scrollTop = 0;
      workspace.focus({ preventScroll: true });
      return;
    }
    if (figureWrap?.parentNode === helpSource) figureHome.after(figureWrap);
    workspaceHome.after(workspace);
    helpSource.hidden = true;
    helpSource.classList.remove("has-figure");
    helpQuestion.textContent = "";
    workspace.classList.remove("is-fullscreen");
    workspace.removeAttribute("role");
    workspace.removeAttribute("aria-modal");
    workspace.removeAttribute("tabindex");
    helpContent.removeAttribute("tabindex");
    helpContent.removeAttribute("role");
    helpContent.removeAttribute("aria-label");
    document.body.classList.remove("quiz-help-fullscreen-open");
    if (!quizWasInert) {
      if (document.body.classList.contains("magic-offline-active")) restoreInertAfterOffline = true;
      else if (!hasBlockingQuizLayer()) quizSurface.removeAttribute("inert");
    }
    questionScroller.scrollTop = questionScrollBeforeHelp;
  }

  function syncHelpPresentation() {
    if (workspace.classList.contains("hidden") || hasBlockingQuizLayer()) return;
    const hadFocus = workspace.contains(document.activeElement);
    desktopHelp?.sync();
    setHelpFullscreen(isNativeQuiz && phoneHelpQuery.matches);
    questionArea.classList.toggle("has-web-help", !isNativeQuiz && !desktopHelp?.active);
    if (desktopHelp?.active && hadFocus && (!workspace.contains(document.activeElement) || !document.activeElement.getClientRects().length)) {
      desktopHelp.focusClose();
    }
    if (!fullscreenHelp && !desktopHelp?.active && hadFocus) {
      workspace.querySelector("[data-help-close]").focus({ preventScroll: true });
      workspace.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }

  async function render() {
    const question = currentQuestion();
    if (!question?.question) return;
    const ownRequest = ++requestId;
    stopWordAudio();
    workspace.setAttribute("aria-busy", "true");
    wordDetail.classList.add("hidden");
    context.open = false;
    translationText.textContent = "";
    translationStatus.classList.add("magic-loading-inline-status", "is-loading");
    translationStatus.textContent = "Caricamento traduzione…";
    renderContext(null);
    wordsList.replaceChildren();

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
    renderContext(help);
    renderWords(help?.words || []);
  }

  function open() {
    if (hasBlockingQuizLayer()) return;
    workspace.classList.remove("hidden");
    workspace.setAttribute("aria-hidden", "false");
    desktopHelp?.sync();
    setHelpFullscreen(isNativeQuiz && phoneHelpQuery.matches);
    if (desktopHelp?.active) {
      desktopHelp.focusClose();
      revealWebHelp();
    } else if (!isNativeQuiz) {
      questionArea.classList.add("has-web-help");
      workspace.querySelector("[data-help-close]")?.focus({ preventScroll: true });
      revealWebHelp();
    }
    questionText?.setAttribute("aria-expanded", "true");
    const loading = render();
    const openedRequest = requestId;
    const openedScroll = questionScroller.scrollTop;
    // The loading placeholder may initially fit without scrolling. Reveal the
    // completed panel only if this request is still current and the reader has
    // not moved in the meantime; late results never pull them away.
    void loading.then(() => {
      if (!isNativeQuiz && requestId === openedRequest
        && !workspace.classList.contains("hidden")
        && Math.abs(questionScroller.scrollTop - openedScroll) < 2) revealWebHelp();
    });
  }

  function revealWebHelp() {
    if (desktopHelp?.active) {
      // Keep short questions on screen. With a tall figure, bring the start of the help into view.
      const available = questionScroller.getBoundingClientRect();
      const panel = workspace.getBoundingClientRect();
      if (panel.top > available.bottom - Math.min(140, available.height / 2)) {
        questionScroller.scrollTop += panel.top - available.top - Math.min(80, available.height / 3);
      }
      return;
    }
    // One existing scroller, not a second page or nested mobile scroll area.
    if (window.matchMedia("(min-width: 768px) and (min-height: 501px), (min-width: 951px)").matches) questionScroller.scrollTop = 0;
    else {
      const contextSpace = Math.min(64, Math.max(0, questionScroller.clientHeight - 180));
      questionScroller.scrollTop += workspace.getBoundingClientRect().top
        - questionScroller.getBoundingClientRect().top - contextSpace;
    }
  }

  function close() {
    const restoreFocus = workspace.contains(document.activeElement);
    const returnTarget = desktopHelp?.returnTarget || questionText;
    requestId += 1;
    workspace.classList.add("hidden");
    workspace.setAttribute("aria-hidden", "true");
    workspace.setAttribute("aria-busy", "false");
    questionText?.setAttribute("aria-expanded", "false");
    desktopHelp?.close();
    setHelpFullscreen(false);
    questionArea.classList.remove("has-web-help");
    stopWordAudio();
    if (restoreFocus && !hasBlockingQuizLayer()) returnTarget?.focus({ preventScroll: true });
  }

  questionText?.addEventListener("click", () => {
    questionArea.classList.remove("quiz-help-discoverable");
    clickHint?.classList.add("is-dismissed");
    if (workspace.classList.contains("hidden")) open();
    else close();
  });
  document.querySelectorAll("[data-help-close]").forEach(button => button.addEventListener("click", close));
  window.addEventListener("magicbook:quiz-question-change", close);
  if (!isNativeQuiz) {
    window.addEventListener("magicbook:quiz-question-change", updateWebHint);
    // Only genuinely empty reading space activates the question. Figure,
    // keywords, recording tools and every other control retain their owner.
    questionArea.addEventListener("click", event => {
      if (![questionArea, questionScroller, document.querySelector(".quiz-question-actions")].includes(event.target)) return;
      if (window.getSelection()?.toString()) return;
      questionText?.click();
    });
    const hideWebHint = () => questionArea.classList.remove("quiz-help-discoverable");
    document.addEventListener("visibilitychange", () => { if (document.hidden) hideWebHint(); });
    window.addEventListener("pagehide", hideWebHint);
  }
  window.addEventListener("magicbook:quiz-help-close", close);
  workspace?.addEventListener("keydown", event => {
    if (hasBlockingQuizLayer()) return;
    if (event.key !== "Escape") {
      if (fullscreenHelp) trapQuizDialogFocus(event, workspace);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  phoneHelpQuery.addEventListener("change", syncHelpPresentation);
  window.addEventListener("pagehide", close);
  window.addEventListener("online", () => {
    if (restoreInertAfterOffline && !fullscreenHelp && !hasBlockingQuizLayer()) {
      quizSurface.removeAttribute("inert");
    }
    restoreInertAfterOffline = false;
    syncHelpPresentation();
  });
  new MutationObserver(() => {
    if ((fullscreenHelp || desktopHelp?.active) && (document.body.classList.contains("modal-open") || document.body.classList.contains("loading-open"))) close();
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(() => {
    if (!workspace.classList.contains("hidden")) close();
  }).observe(questionText, { childList: true, characterData: true, subtree: true });
})();
