/* Place the existing quiz help in the question's reading flow on desktop. */
(() => {
  "use strict";
  window.MagicQuizDesktopHelp = Object.freeze({ create });

  function create({ workspace, content, words, detail, context, translation, status, questionButton, hasFigure, onChange, onClose }) {
    const media = window.matchMedia("(min-width: 951px) and (hover: hover) and (pointer: fine)");
    const columns = document.getElementById("quiz-help-columns-template").content.firstElementChild.cloneNode(true);
    const translationBody = columns.querySelector(".quiz-help-inline-translation");
    const wordBody = columns.querySelector(".quiz-help-inline-vocabulary");
    const originalNodes = [...content.childNodes];
    const meanings = new WeakMap();
    const toolbar = document.getElementById("quiz-help-tools");
    const keywordsButton = toolbar.querySelector("#quiz-question-keywords");
    const listenButton = toolbar.querySelector("#quiz-question-listen");
    const audioButton = document.getElementById("quiz-italian-audio");
    let active = false;
    let returnTarget = questionButton;

    keywordsButton.addEventListener("click", () => {
      // The question owns the disclosure, timers and cancellation.
      const opening = workspace.classList.contains("hidden");
      questionButton.click();
      if (opening && active) returnTarget = keywordsButton;
    });
    listenButton.addEventListener("click", () => audioButton.click());
    function syncAudio() {
      listenButton.disabled = audioButton.disabled;
      listenButton.setAttribute("aria-label", audioButton.getAttribute("aria-label"));
      listenButton.setAttribute("aria-pressed", String(audioButton.classList.contains("is-playing")));
      listenButton.setAttribute("aria-busy", String(audioButton.classList.contains("is-loading")));
    }
    new MutationObserver(syncAudio).observe(audioButton, { attributes: true, attributeFilter: ["class", "disabled", "aria-label"] });
    syncAudio();

    columns.querySelectorAll("button").forEach(button => button.addEventListener("click", onClose));
    media.addEventListener("change", onChange);

    function showMeaning(button) {
      const bengali = meanings.get(button);
      if (!bengali) return;
      const meaning = document.createElement("span");
      meaning.className = "quiz-help-word-bn";
      meaning.lang = "bn";
      meaning.textContent = bengali;
      button.appendChild(meaning);
    }

    function close() {
      if (!active) return;
      const original = translationBody.querySelector(".demo-original");
      originalNodes.forEach(node => content.appendChild(node));
      if (original) content.querySelector("#quiz-help-source").after(original);
      columns.remove();
      words.querySelectorAll(".quiz-help-word-bn").forEach(node => node.remove());
      workspace.classList.remove("is-inline-desktop", "has-topic-figure");
      keywordsButton.setAttribute("aria-expanded", "false");
      returnTarget = questionButton;
      active = false;
    }

    return Object.freeze({
      get returnTarget() { return returnTarget; },
      get active() { return active; },
      sync() {
        if (!media.matches || workspace.classList.contains("hidden")) { close(); return; }
        if (active) return;
        active = true;
        workspace.classList.add("is-inline-desktop");
        workspace.classList.toggle("has-topic-figure", !!hasFigure());
        keywordsButton.setAttribute("aria-expanded", "true");
        translationBody.append(translation, status);
        const original = content.querySelector(".demo-original");
        if (original) translationBody.prepend(original);
        wordBody.append(words, detail, context);
        content.appendChild(columns);
        words.querySelectorAll(".quiz-help-word").forEach(showMeaning);
      },
      focusClose() { columns.querySelector("button").focus({ preventScroll: true }); },
      close,
      registerWord(button, word) {
        meanings.set(button, word.bangla);
        if (active) showMeaning(button);
      }
    });
  }
})();
