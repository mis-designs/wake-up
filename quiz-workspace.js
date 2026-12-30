// The quiz engine owns the draw, answers, timer, and final submission.
// This view keeps only per-attempt feedback, bookmarks and reading preferences.
(() => {
  "use strict";
  const el = id => document.getElementById(id);
  const surface = document.querySelector(".quiz-container");
  const modal = el("correction-mode-modal");
  const immediate = el("mode-immediate-btn");
  const final = el("mode-final-btn");
  const bookmark = el("bookmark-btn");
  const feedback = el("answer-feedback");
  const system = matchMedia("(prefers-color-scheme: dark)");
  const saved = new Set();
  const checks = new Map();
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const seenScenes = new Set();
  const replay = el("quiz-replay-btn");
  const animationsOn = () => !reducedMotion.matches && window.MagicQuizPreferences?.enabled("animations") !== false;
  const edgeGlow = createEdgeGlow(el("quiz-edge-glow"));

  function createEdgeGlow(edge) {
    const enabled = () => !document.hidden && window.MagicQuizPreferences?.enabled("edgeGlow") !== false;
    let context, resume, idle, stillTimer, cancelSound, passVideo;
    let revision = 0;
    function stop() {
      revision++;
      clearTimeout(stillTimer);
      edge.hidden = true;
      cancelSound?.();
      if (passVideo) passVideo.muted = true;
      passVideo = null;
    }
    function show(tone, kind) {
      if (!enabled()) return;
      clearTimeout(stillTimer);
      edge.dataset.tone = tone;
      edge.dataset.kind = kind;
      edge.hidden = false;
      if (reducedMotion.matches) stillTimer = setTimeout(() => { edge.hidden = true; }, 650);
    }
    edge.addEventListener("animationend", () => { edge.hidden = true; });
    reducedMotion.addEventListener?.("change", stop);

    // Unlock during a gesture, before the server answers. Never queue a sound
    // to play on a later interaction if the browser blocks audio.
    function prime() {
      if (!enabled() || !window.MagicAudioFocus?.tryBackground) return;
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      try {
        if (!context || context.state === "closed") context = new Audio();
        resume = context.state === "running" ? null : context.resume().catch(() => {});
        clearTimeout(idle);
        idle = setTimeout(() => context?.suspend().catch(() => {}), 10000);
      } catch { /* The visual cue works without sound. */ }
    }
    async function chime() {
      if (!context || !enabled()) return;
      const request = revision;
      if (context.state !== "running" && resume) {
        const start = performance.now();
        await resume;
        if (performance.now() - start > 240) return;
      }
      if (request !== revision || edge.hidden || !enabled() || context?.state !== "running") return;
      cancelSound?.();
      const audio = context;
      let oscillator, volume, release;
      const stopNote = () => {
        release?.();
        if (cancelSound === stopNote) cancelSound = null;
        if (volume) volume.disconnect();
        if (oscillator) oscillator.disconnect();
      };
      release = window.MagicAudioFocus.tryBackground(stopNote);
      if (!release) return;
      cancelSound = stopNote;
      try {
        // A single, low-volume glass ping with a soft attack and short decay.
        const t = audio.currentTime;
        oscillator = audio.createOscillator();
        volume = audio.createGain();
        oscillator.frequency.setValueAtTime(810, t);
        oscillator.frequency.exponentialRampToValueAtTime(1080, t + .045);
        volume.gain.setValueAtTime(0, t);
        volume.gain.linearRampToValueAtTime(.052, t + .012);
        volume.gain.exponentialRampToValueAtTime(.0001, t + .27);
        oscillator.connect(volume).connect(audio.destination);
        oscillator.onended = stopNote;
        oscillator.start(t);
        oscillator.stop(t + .28);
      } catch { stopNote(); }
    }
    function answer(correct, request) {
      if (revision !== request || surface.inert || !enabled()) return;
      show(correct ? "green" : "amber", "answer");
      if (correct) chime();
    }
    function result({correct, totalQuestions, passingScore, passed}, video) {
      if (!enabled() || !(totalQuestions > 0) || !(passingScore > 0)) return;
      // The verdict always comes from the existing grading rule. For short
      // practice sets, a lone wrong answer must not turn a zero score mint.
      if (passed) {
        show(correct === totalQuestions ? "perfect" : "green", "result");
        // The existing one-shot applause is the success sound when available.
        if (!video) { chime(); return; }
        passVideo = video;
        video.addEventListener("error", () => fallback(video), {once:true});
      } else if (correct * 3 <= totalQuestions * 2) {
        show("red", "result");
      } else {
        show(passingScore - correct === 1 ? "mint" : "amber", "result");
      }
    }
    function fallback(video) {
      if (video !== passVideo || video.currentTime > 0 || edge.hidden) return;
      passVideo = null;
      chime();
    }
    function dispose() {
      stop();
      clearTimeout(idle);
      context?.close().catch(() => {});
      context = resume = null;
    }
    return { enabled, prime, stop, dispose, answer, result, fallback, revision: () => revision };
  }
  const markImage = el("answer-mark-image");
  function clearMark() {
    markImage.hidden = true;
    markImage.onload = markImage.onerror = null;
    markImage.removeAttribute("src");
  }
  function playMark(correct) {
    if (document.hidden || !animationsOn()) return;
    markImage.onload = () => { markImage.hidden = false; };
    markImage.onerror = clearMark;
    markImage.src = correct ? "/icons/corretto.webp?v=6452c2b8273c" : "/icons/sbagliato.webp?v=3147e0ad9ef6";
  }
  let scene, artwork, cue, fits;
  function stopScene() {
    scene?.abort();
    scene = null;
  }
  function forgetCue() {
    stopScene();
    cue?.life.abort();
    cue = null;
    replay.hidden = true;
  }
  function refreshReplay() {
    const enabled = animationsOn();
    if (!edgeGlow.enabled()) edgeGlow.dispose();
    if (document.hidden || !enabled) clearMark();
    if (!enabled) stopScene();
    replay.hidden = !(cue?.kind && enabled && cue.access.active() && !document.hidden &&
      (!fits || fits(cue.kind)));
  }
  function watchRoom(target) {
    if (target.observer || !fits || typeof ResizeObserver !== "function") return;
    const observer = target.observer = new ResizeObserver(refreshReplay);
    for (const selector of [".quiz-reading-space",".quiz-question-content","#quiz-help-workspace","#quiz-theory-slot"]) {
      const node = document.querySelector(selector);
      if (node) observer.observe(node);
    }
    target.life.signal.addEventListener("abort",()=>observer.disconnect(),{once:true});
  }
  window.addEventListener("magic-quiz-preferences",refreshReplay);
  reducedMotion.addEventListener?.("change",refreshReplay);
  document.addEventListener?.("visibilitychange",refreshReplay);
  window.addEventListener("pageshow",refreshReplay);

  // The replay belongs to this sentence, independently of the shorter lifetime
  // of a single pass. It never advances the quiz or grants a new effect.
  function cueScene(question, preview) {
    forgetCue();
    if (!preview || typeof AbortController !== "function" || !reducedMotion.addEventListener) return;
    const target = cue = {life:new AbortController()};
    target.ready = Promise.resolve(preview).then(access => {
      if (target !== cue || !access?.active()) return;
      const kind = access.sceneFor(question.question);
      if (!kind) return;
      Object.assign(target,{kind,access});
      access.signal.addEventListener("abort", forgetCue, {once:true,signal:target.life.signal});
      watchRoom(target);
      refreshReplay();
    }).catch(()=>{ /* No scene without a live grant. */ });
    if (animationsOn() && !document.hidden) startScene(target,false);
  }
  replay.onclick = () => {
    refreshReplay();
    if (replay.hidden || !cue) return;
    cue.access.output?.();
    startScene(cue,true);
  };
  function startScene(target, manual) {
    stopScene();
    const owner = scene = new AbortController();
    const {signal} = owner;
    const cancel = () => owner.abort();
    for (const event of ["pointerdown","keydown","wheel","resize","pagehide","visibilitychange"]) {
      window.addEventListener(event,cancel,{capture:true, passive:true, signal});
    }
    const expiry = setTimeout(cancel, 1350);
    const dwell = setTimeout(async () => {
      try {
        await target.ready;
        const {kind,access} = target;
        if (signal.aborted || !kind || !access.active() || !animationsOn() ||
            (!manual && seenScenes.has(kind))) return cancel();
        artwork ??= import("./quiz-moments.js?v=4-replay");
        const {playScene,sceneFits} = await artwork;
        if (signal.aborted || !access.active() || !animationsOn()) return cancel();
        clearTimeout(expiry);
        fits = sceneFits;
        watchRoom(target);
        refreshReplay();
        if (playScene(kind, signal, cancel, access.output)) seenScenes.add(kind);
        else cancel();
      } catch {
        if (target === cue) replay.hidden = true;
        cancel();
      }
    }, manual ? 0 : 170);
    signal.addEventListener("abort", () => { clearTimeout(dwell); clearTimeout(expiry); }, {once:true});
  }
  let theme = "system", mode = "", index = -1;
  let previous, run;
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };

  // Keep the zoom for this attempt only, independent of old saved sizes.
  const sizes = [85, 90, 100, 110, 120, 130, 140, 150, 160];
  const normalSize = sizes.indexOf(100);
  let sizeIndex = normalSize;
  function setScale(step) {
    sizeIndex = Math.max(0, Math.min(step, sizes.length - 1));
    const percent = sizes[sizeIndex];
    document.body.style.setProperty("--quiz-text-scale", percent / 100);
    el("text-size-decrease").disabled = sizeIndex === 0;
    el("text-size-increase").disabled = sizeIndex === sizes.length - 1;
    el("text-size-reset").disabled = percent === 100;
    el("text-size-reset").setAttribute("aria-label", `Ripristina testo al 100%, ora ${percent}%`);
  }
  el("text-size-decrease").onclick = () => setScale(sizeIndex - 1);
  el("text-size-increase").onclick = () => setScale(sizeIndex + 1);
  el("text-size-reset").onclick = () => setScale(normalSize);

  function setTheme(value) {
    theme = ["dark","light"].includes(value) ? value : "system";
    const dark = theme === "system" ? system.matches : theme === "dark";
    document.body.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]').content = dark ? "#0e1914" : "#f4f8f6";
    for (const button of modal.querySelectorAll("[data-theme-choice]")) {
      const active = button.dataset.themeChoice === theme;
      button.setAttribute("aria-pressed", String(active));
      button.classList.toggle("is-active", active);
    }
    write("magicbook.quizTheme", theme);
  }
  for (const button of modal.querySelectorAll("[data-theme-choice]")) {
    button.onclick = () => setTheme(button.dataset.themeChoice);
  }
  setTheme(read("magicbook.quizTheme") || "light");
  system.addEventListener("change", () => { if (theme === "system") setTheme(theme); });

  function reset() {
    edgeGlow.stop();
    clearMark();
    forgetCue();
    seenScenes.clear();
    for (const value of checks.values()) value.controller?.abort();
    checks.clear();
    saved.clear();
    previous = null;
    index = -1;
    mode = "";
  }
  function dismiss() {
    run = null;
    reset();
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden", "true");
    surface.inert = false;
    paintFeedback();
  }
  function choose({canCheck, count, start}) {
    reset();
    setScale(normalSize);
    run = start;
    immediate.disabled = !canCheck;
    el("quiz-start-count").textContent = count === 1 ? "1 domanda" : count + " domande";
    const hint = el("quiz-immediate-hint");
    hint.hidden = canCheck;
    hint.textContent = canCheck ? "" : "In questa sessione puoi correggere solo alla fine.";
    immediate.setAttribute("aria-disabled", String(!canCheck));
    surface.inert = true;
    modal.classList.remove("hidden");
    modal.setAttribute("aria-hidden", "false");
    modal.scrollTop = 0;
    el("correction-mode-title").focus({preventScroll:true});
  }
  function begin(value) {
    if (!run || (value === "immediate" && immediate.disabled)) return;
    const start = run;
    run = null;
    mode = value;
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden","true");
    surface.inert = false;
    start();
    el("question").focus({preventScroll:true});
  }
  immediate.onclick = () => begin("immediate");
  final.onclick = () => begin("final");
  modal.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); returnToBook(); }
    if (event.key !== "Tab") return;
    const items = modal.querySelectorAll("button:not(:disabled)");
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && (event.target === first || event.target.id === "correction-mode-title")) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && event.target === last) { event.preventDefault(); first.focus(); }
  });

  const addVoice = el("quiz-audio-explanation-btn");
  const adminTools = el("quiz-audio-admin-tools");
  addVoice.onclick = () => el("quiz-audio-add").click();
  function syncVoice() {
    addVoice.classList.toggle("hidden", adminTools.classList.contains("hidden") ||
      el("quiz-audio-add").dataset.hasAudio === "true" || !el("quiz-audio-explanation-shell").classList.contains("hidden"));
  }
  const voiceObserver = new MutationObserver(syncVoice);
  for (const target of [adminTools, el("quiz-audio-add"), el("quiz-audio-explanation-shell")]) {
    voiceObserver.observe(target, {attributes:true,attributeFilter:["class","data-has-audio"]});
  }

  function paintBookmark() {
    const active = saved.has(previous?.id ?? index);
    bookmark.setAttribute("aria-pressed", String(active));
    bookmark.setAttribute("aria-label", active ? "Rimuovi dai preferiti" : "Salva domanda");
    bookmark.classList.toggle("is-saved", active);
    bookmark.querySelector("img").src = "icons/favorite_" + (active ? "after" : "before") + ".png";
  }
  bookmark.onclick = () => {
    if (saved.has(previous?.id ?? index)) saved.delete(previous?.id ?? index);
    else saved.add(previous?.id ?? index);
    paintBookmark();
  };

  function paintFeedback() {
    const state = checks.get(index);
    const correct = state?.correct;
    const ready = typeof correct === "boolean";
    const solution = ready ? (correct ? state.value : 1 - state.value) : null;
    feedback.classList.toggle("hidden", !state);
    feedback.classList.toggle("is-correct", correct === true);
    feedback.classList.toggle("is-wrong", correct === false);
    feedback.classList.toggle("is-unavailable", !!state?.failed);
    const verdict = previous?.question_en
      ? (correct ? "Correct!" : "Incorrect. Answer")
      : (correct ? "Corretto!" : "Sbagliato. Era");
    el("answer-feedback-title").textContent = ready ? verdict :
      state?.failed ? "Verifica non disponibile" : state ? "Verifica in corso…" : "";
    el("answer-feedback-text").textContent = ready ?
      (previous?.question_en ? ["FALSE","TRUE"] : ["FALSO","VERO"])[solution] : "";
    el("retry-answer").hidden = !state?.failed;
    for (const [value,id] of ["falso","vero"].entries()) {
      const button = el(id);
      button.disabled = !!state;
      button.classList.toggle("is-locked", !!state);
      button.classList.toggle("is-correct-answer", solution === value);
      button.classList.toggle("is-wrong-answer", correct === false && state.value === value);
    }
  }

  async function check(position, state) {
    const request = edgeGlow.revision();
    edgeGlow.prime();
    const controller = new AbortController();
    state.controller = controller;
    state.failed = false;
    paintFeedback();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const solution = getQuestionCorrectAnswer(state.question);
      if (solution !== null) {
        state.correct = solution === state.value;
      } else {
        const result = await fetchQuizJson(QUIZ_API + "?action=checkQuizAnswer", {
          method:"POST", headers:{"Content-Type":"application/json"}, signal:controller.signal,
          body:JSON.stringify({action:"checkQuizAnswer",phone:getQuizPhone(),deviceId:getQuizDeviceId(),
            answers:[{id:state.question.id,answer:state.value}],
            ...(QUIZBANK_MODE ? {chapters:getQuizRouteInfo().chapters,quizbankRevision} : {})})
        });
        if (typeof result?.correct !== "boolean") throw Error("missing_feedback");
        state.correct = result.correct;
      }
    } catch { state.failed = true; }
    finally {
      clearTimeout(timeout);
      state.controller = null;
      if (checks.get(position) === state) {
        if (position === index) {
          paintFeedback();
          // Animate only a newly confirmed answer, never a revisit, timeout or final review.
          if (!controller.signal.aborted && typeof state.correct === "boolean") {
            playMark(state.correct);
            edgeGlow.answer(state.correct, request);
          }
        }
        paintDot(el("progress").children[position], position);
      }
    }
  }
  function paintDot(dot, position) {
    const correct = checks.get(position)?.correct;
    dot?.classList.toggle("progress-dot--correct",correct === true);
    dot?.classList.toggle("progress-dot--wrong",correct === false);
  }
  el("retry-answer").onclick = () => {
    const state = checks.get(index);
    if (state?.failed && !state.controller) void check(index,state);
  };
  function answered(value) {
    stopScene();
    if (mode !== "immediate") return;
    const state = {question:previous,value};
    checks.set(index,state);
    void check(index,state);
  }
  function show(question, position, total, admin, preview) {
    if (position !== index || previous !== question) {
      edgeGlow.stop();
      clearMark();
    }
    if (previous !== question) {
      document.querySelector(".question-area").scrollTop = 0;
      document.querySelector(".quiz-reading-space").scrollTop = 0;
      window.MagicQuizTheory?.close({restoreFocus:false});
    }
    index = position;
    previous = question;
    document.body.classList.toggle("is-admin-quiz",admin);
    const badge = el("question-badge");
    badge.querySelector("[data-question-current]").textContent = String(index+1).padStart(2,"0");
    badge.querySelector("[data-question-total]").textContent = total;
    badge.setAttribute("aria-label","Domanda " + (index+1) + " di " + total);
    el("quiz-italian-audio").querySelector("span").textContent = question.question_en ? "English" : "Italiano";
    paintBookmark();
    paintFeedback();
    window.QuizIllustrations?.question(question);
    cueScene(question,preview);
  }
  function cancelChecks() {
    edgeGlow.dispose();
    clearMark();
    stopScene();
    for (const value of checks.values()) value.controller?.abort();
  }
  window.addEventListener("pagehide",cancelChecks);
  window.QuizWorkspace = Object.freeze({choose,show,paintDot,answered,cancelChecks,dismiss,edgeGlow,
    canAnswer: () => !!mode && index >= 0 && !checks.has(index)});
})();
