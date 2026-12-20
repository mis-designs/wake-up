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
  let scene, artwork;

  // Echo the words that are already on screen. Never derive a cue from the
  // solution, or identify an unlabelled sign for the learner.
  function sceneFor(question) {
    const text = String(question.question || "").toLowerCase();
    if (/\banimali selvatici\b/.test(text)) return "deer";
    if (/\banimali domestici\b/.test(text) && !/\btrasporto\b/.test(text)) return "pasture";
    if (/\b(?:vento laterale|raffiche di vento|forte vento)\b/.test(text)) return "wind";
    if (/\b(?:nevica|nevicate?|innevat[aei]|neve)\b/.test(text)
      && !/\b(?:catene|privi|non innevat[aei])\b/.test(text)) return "snow";
    return "";
  }
  function stopScene() {
    scene?.abort();
    scene = null;
  }
  function cueScene(question, preview) {
    stopScene();
    if (!preview) return;
    const kind = sceneFor(question);
    if (!kind || seenScenes.has(kind) || reducedMotion.matches || document.hidden ||
        typeof AbortController !== "function" || !reducedMotion.addEventListener) return;
    const owner = scene = new AbortController();
    const {signal} = owner;
    const cancel = () => owner.abort();
    for (const event of ["pointerdown","keydown","wheel","resize","pagehide","visibilitychange"]) {
      window.addEventListener(event,cancel,{capture:true, passive:true, signal});
    }
    reducedMotion.addEventListener("change", cancel, {signal});
    const expiry = setTimeout(cancel, 1350);
    const dwell = setTimeout(async () => {
      try {
        const access = await preview;
        if (signal.aborted || !access?.active()) return cancel();
        access.signal.addEventListener("abort", cancel, {once:true,signal});
        artwork ??= import("./quiz-moments.js?v=1-master");
        const {playScene} = await artwork;
        if (signal.aborted || !access.active()) return cancel();
        clearTimeout(expiry);
        if (playScene(kind, signal, cancel)) seenScenes.add(kind);
        else cancel();
      } catch { cancel(); }
    }, 170);
    signal.addEventListener("abort", () => { clearTimeout(dwell); clearTimeout(expiry); }, {once:true});
  }
  let theme = "system", scale = 1, mode = "", index = -1;
  let previous, run;
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };

  function setScale(value) {
    scale = Math.min(1.6, Math.max(.85, Math.round(value * 100) / 100));
    document.body.style.setProperty("--quiz-text-scale", scale);
    el("text-size-decrease").disabled = scale <= .85;
    el("text-size-increase").disabled = scale >= 1.6;
    write("magicbook.quizTextScale", String(scale));
  }
  setScale(Number(read("magicbook.quizTextScale")) ||
    ({large:1.15,xlarge:1.3})[read("magicph-reader-size")] || 1);
  el("text-size-decrease").onclick = () => setScale(scale - .1);
  el("text-size-increase").onclick = () => setScale(scale + .1);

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
    stopScene();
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
    run = start;
    immediate.disabled = !canCheck;
    el("quiz-start-count").textContent = count === 1 ? "1 domanda" : count + " domande";
    el("quiz-immediate-hint").textContent = canCheck
      ? "Vedi subito corretto o sbagliato"
      : "In questa sessione puoi correggere solo alla fine.";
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
    el("answer-feedback-title").textContent = ready ? (previous?.question_en ? "Correct answer" : "Risposta corretta") :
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
        if (position === index) paintFeedback();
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
    stopScene();
    for (const value of checks.values()) value.controller?.abort();
  }
  window.addEventListener("pagehide",cancelChecks);
  window.QuizWorkspace = Object.freeze({choose,show,paintDot,answered,cancelChecks,dismiss,
    canAnswer: () => !!mode && index >= 0 && !checks.has(index)});
})();
