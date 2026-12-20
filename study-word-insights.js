(() => {
  "use strict";
  function create(trigger, request) {
    let section, cached, dismiss, pending, returningTo = "";
    const key = () => section && section.chapter + "/" + section.topic;

    function close(restoreFocus = true) {
      pending?.abort();
      pending = null;
      dismiss?.({restoreFocus});
      dismiss = null;
      trigger.setAttribute("aria-expanded", "false");
    }

    function open(pushEntry = true) {
      if (!section || dismiss || returningTo) return;
      const current = section;
      const overlay = document.getElementById("study-word-template").content.firstElementChild.cloneNode(true);
      const find = selector => overlay.querySelector(selector);
      find("#word-sheet-scope").textContent = current.title;
      find(".word-sheet-bn").textContent = current.titleBn || "";
      find(".word-sheet-total").textContent = current.total + (current.total === 1 ? " domanda" : " domande");
      const art = find(".word-sheet-art");
      const picture = art.querySelector("img");
      art.classList.toggle("word-sheet-sign", Boolean(current.figure));
      if (current.imageUrl) {
        picture.onerror = () => { art.hidden = true; };
        picture.src = current.imageUrl;
      } else {
        art.hidden = true;
      }
      document.body.append(overlay);
      function finish() {
        close();
        if (history.state?.studyWordScope === key()) {
          returningTo = location.href;
          history.back();
        }
      }
      find(".study-help-close").onclick = finish;
      dismiss = window.MagicBookPopup.mount(overlay, {
        bodyClass: "study-words-open", returnFocus: trigger, onDismiss: finish,
        initialFocus: find(".word-sheet"), focusable: () => overlay.querySelectorAll("button,input,[tabindex='0']")
      });
      trigger.setAttribute("aria-expanded", "true");
      if (pushEntry) history.pushState({...history.state, studyWordScope: key()}, "");

      const status = find(".word-sheet-status");
      const search = find(".word-sheet-search");
      const list = find(".word-sheet-list");
      const more = find(".word-sheet-more");
      const empty = find(".word-sheet-empty");
      const filters = overlay.querySelectorAll("[data-filter]");
      let filter = "all", limit = 12;

      function render() {
        const query = search.value.trim().normalize("NFC").toLocaleLowerCase("it");
        const rows = cached.words.filter(row => (row.word.includes(query) || cached.meanings?.[row.word]?.normalize("NFC").includes(query)) &&
          (filter === "all" || (filter === "vero" ? row.falso === 0 : row.vero === 0)));
        const observation = find(".word-sheet-observation");
        const match = rows.find(row => row.vero === 0 || row.falso === 0);
        observation.hidden = !match;
        if (match) {
          const count = match.vero + match.falso;
          const allTrue = match.falso === 0;
          observation.dataset.verdict = allTrue ? "vero" : "falso";
          find(".word-clue-term").textContent = match.word;
          const translation = find(".word-clue-bn");
          translation.hidden = !cached.meanings?.[match.word];
          translation.textContent = cached.meanings?.[match.word] || "";
          find(".word-clue-ratio").textContent = count + " su " + count;
          find(".word-clue-verdict").textContent = allTrue ? "domande vere" : "domande false";
        }
        const words = find(".word-sheet-words");
        const fragment = document.createDocumentFragment();
        for (const {word, vero, falso} of rows.slice(0, limit)) {
          const card = document.createElement("li");
          const title = document.createElement("strong");
          title.textContent = word;
          const bar = document.createElement("div");
          bar.className = "word-sheet-bar";
          bar.setAttribute("aria-hidden", "true");
          const values = document.createElement("div");
          values.className = "word-sheet-values";
          for (const [label, count, color] of [["Vero", vero, "word-positive"], ["Falso", falso, "word-negative"]]) {
            if (count > 0) {
              const segment = document.createElement("i");
              segment.className = color;
              segment.style.flexGrow = String(count);
              bar.append(segment);
            }
            const value = document.createElement("span");
            value.className = color;
            const number = document.createElement("b");
            number.textContent = String(count);
            value.append(label + " ", number);
            values.append(value);
          }
          if (!cached.meanings) {
            card.append(title, bar, values);
            fragment.append(card);
            continue;
          }
          const pair = document.createElement("div");
          pair.className = "word-sheet-pair";
          pair.append(title);
          const bn = cached.meanings?.[word];
          if (bn) {
            const translation = document.createElement("span");
            translation.lang = "bn";
            translation.textContent = bn;
            pair.append(translation);
          }
          card.append(pair, bar, values);
          fragment.append(card);
        }
        words.replaceChildren(fragment);
        words.hidden = !rows.length;
        empty.hidden = Boolean(rows.length);
        empty.textContent = query ? "Nessuna parola corrispondente." :
          filter === "all" ? "Nessuna parola ricorrente in questa sezione." :
          "Nessuna parola ricorrente con sole risposte " + (filter === "vero" ? "vere." : "false.");
        more.hidden = limit >= rows.length;
      }
      function resetList() { limit = 12; list.scrollTop = 0; render(); }
      const searchToggle = find(".word-search-toggle");
      const searchField = find(".word-search-field");
      searchToggle.onclick = () => {
        const opening = searchField.hidden;
        searchField.hidden = !opening;
        searchToggle.setAttribute("aria-expanded", String(opening));
        searchToggle.setAttribute("aria-label", opening ? "Chiudi ricerca" : "Cerca una parola");
        if (opening) search.focus();
        else {
          search.value = "";
          resetList();
          searchToggle.focus();
        }
      };
      search.oninput = resetList;
      for (const button of filters) button.onclick = () => {
        filter = button.dataset.filter;
        for (const item of filters) item.setAttribute("aria-pressed", String(item === button));
        resetList();
      };
      more.onclick = () => { limit += 24; render(); if (more.hidden) list.focus({preventScroll:true}); };
      async function load() {
        const controller = new AbortController();
        pending = controller;
        const timeout = setTimeout(() => controller.abort(), 15000);
        try {
          if (!cached) {
            const result = await request(current, controller.signal);
            if (pending !== controller) return;
            if (result.total !== current.total || !Array.isArray(result.words)) throw new Error("invalid_word_counts");
            cached = result;
          }
          status.hidden = true;
          find(".word-sheet-content").hidden = false;
          searchToggle.hidden = cached.words.length === 0;
          render();
        } catch {
          if (pending !== controller) return;
          const retry = document.createElement("button");
          retry.type = "button"; retry.textContent = "Riprova";
          retry.onclick = () => {
            retry.disabled = true;
            status.replaceChildren("Caricamento parole…");
            void load();
          };
          status.replaceChildren("Conteggi non disponibili. ", retry);
        } finally {
          clearTimeout(timeout);
          if (pending === controller) pending = null;
        }
      }
      void load();
    }

    window.MagicBookPopup.registerHistoryLayer(() => {
      if (returningTo) {
        const samePage = returningTo === location.href;
        returningTo = "";
        return samePage;
      }
      if (dismiss) { close(); return true; }
      if (section && history.state?.studyWordScope === key()) { open(false); return true; }
      return false;
    });
    trigger.onclick = () => open();
    addEventListener("pagehide", () => { close(false); cached = null; });
    return next => {
      close(false);
      section = next;
      cached = null;
      trigger.hidden = !section;
    };
  }
  window.MagicStudyWords = {create};
})();
