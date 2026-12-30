(() => {
  "use strict";
  const icons = {
    photos: '<rect x="2.5" y="3.5" width="19" height="17" rx="3.5"/><circle cx="8" cy="9" r="1.8"/><path d="m3 17 4-4 3.5 3.5 5.5-6 5.5 5.5"/>',
    zoom: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5M7.5 10.5h6m-3-3v6"/>',
    book: '<path d="M12 6c-3-2-6-2-10-1v13c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Zm0 0v13"/>',
    highlight: [
      '<g class="topic-eye-off" stroke-width="2"><path d="M10.7429 5.09232C11.1494 5.03223 11.5686 5 12.0004 5C17.1054 5 20.4553 9.50484 21.5807 11.2868C21.7169 11.5025 21.785 11.6103 21.8231 11.7767C21.8518 11.9016 21.8517 12.0987 21.8231 12.2236C21.7849 12.3899 21.7164 12.4985 21.5792 12.7156C21.2793 13.1901 20.8222 13.8571 20.2165 14.5805M6.72432 6.71504C4.56225 8.1817 3.09445 10.2194 2.42111 11.2853C2.28428 11.5019 2.21587 11.6102 2.17774 11.7765C2.1491 11.9014 2.14909 12.0984 2.17771 12.2234C2.21583 12.3897 2.28393 12.4975 2.42013 12.7132C3.54554 14.4952 6.89541 19 12.0004 19C14.0588 19 15.8319 18.2676 17.2888 17.2766M3.00042 3L21.0004 21M9.8791 9.87868C9.3362 10.4216 9.00042 11.1716 9.00042 12C9.00042 13.6569 10.3436 15 12.0004 15C12.8288 15 13.5788 14.6642 14.1217 14.1213"/></g>',
      '<g class="topic-eye-on" stroke-width="2"><path d="M2.42012 12.7132C2.28394 12.4975 2.21584 12.3897 2.17772 12.2234C2.14909 12.0985 2.14909 11.9015 2.17772 11.7766C2.21584 11.6103 2.28394 11.5025 2.42012 11.2868C3.54553 9.50484 6.8954 5 12.0004 5C17.1054 5 20.4553 9.50484 21.5807 11.2868C21.7169 11.5025 21.785 11.6103 21.8231 11.7766C21.8517 11.9015 21.8517 12.0985 21.8231 12.2234C21.785 12.3897 21.7169 12.4975 21.5807 12.7132C20.4553 14.4952 17.1054 19 12.0004 19C6.8954 19 3.54553 14.4952 2.42012 12.7132Z"/><path d="M12.0004 15C13.6573 15 15.0004 13.6569 15.0004 12C15.0004 10.3431 13.6573 9 12.0004 9C10.3435 9 9.0004 10.3431 9.0004 12C9.0004 13.6569 10.3435 15 12.0004 15Z"/></g>'
    ].join("")
  };
  function button(label, icon, className) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = className;
    b.setAttribute("aria-label", label);
    b.title = label;
    b.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + icons[icon] + '</svg>';
    return b;
  }
  function showFocusHint(list, learner) {
    const question = list.querySelector(".study-question-text");
    if (!question || !learner) return;
    let hash = 2166136261;
    for (const digit of String(learner).replace(/\D/g, "")) {
      hash = Math.imul(hash ^ digit.charCodeAt(0), 16777619);
    }
    const key = "magicbook.studyFocusHint.v1." + (hash >>> 0).toString(36);
    const limit = 2;
    try {
      const visits = Number(localStorage.getItem(key)) || 0;
      if (visits >= limit) return;
      localStorage.setItem(key, String(visits + 1));
    } catch { /* The guide also works when preferences cannot be saved. */ }
    const hint = document.createElement("aside");
    hint.className = "topic-focus-hint";
    hint.id = "topic-focus-hint";
    const it = document.createElement("span");
    it.lang = "it";
    it.textContent = "Tocca una domanda per metterla a fuoco.";
    const bn = document.createElement("span");
    bn.lang = "bn";
    bn.textContent = "যে প্রশ্নটি পড়তে চান, সেটিতে ট্যাপ করুন।";
    hint.append(it, bn);
    question.closest(".topic-question-row").after(hint);
    question.setAttribute("aria-describedby", hint.id);
    return function dismiss(learned) {
      if (!hint.isConnected) return;
      question.removeAttribute("aria-describedby");
      hint.remove();
      if (learned) {
        try { localStorage.setItem(key, String(limit)); } catch {}
      }
    };
  }
  function showPhotos(card, photos, requestPhoto, cache) {
    card.classList.add("topic-gallery");
    const stage = document.createElement("div");
    stage.className = "topic-gallery-stage";
    card.prepend(stage);
    const caption = card.querySelector(".figure-detail-copy");
    caption.setAttribute("aria-live", "polite");
    const footer = card.querySelector("footer");
    const counter = document.createElement("span");
    let activeRequest, index = 0;
    async function show(indexToShow) {
      activeRequest?.abort();
      activeRequest = new AbortController();
      const {signal} = activeRequest;
      index = indexToShow;
      const photo = photos[index];
      const title = photo.italian.charAt(0).toLocaleUpperCase("it") + photo.italian.slice(1);
      caption.querySelector("h2").textContent = title;
      caption.querySelector("p").textContent = photo.bangla || "";
      counter.textContent = (index + 1) + " / " + photos.length;
      stage.innerHTML = '<div class="magic-loading-indicator magic-loading-indicator--panel" role="status" aria-label="Caricamento immagine"><span class="magic-loading-indicator__media" aria-hidden="true"><img class="magic-loading-indicator__image" src="/icons/compact-v1/loading_headlight.webp" alt=""></span></div>';
      try {
        let url = cache.get(photo.id);
        if (!url) {
          const blob = await requestPhoto(photo.id, signal);
          if (signal.aborted) return;
          url = URL.createObjectURL(blob);
          if (cache.size >= 8) {
            const oldest = cache.keys().next().value;
            URL.revokeObjectURL(cache.get(oldest));
            cache.delete(oldest);
          }
          cache.set(photo.id, url);
        }
        const picture = new Image();
        picture.alt = photo.alt || title;
        picture.src = url;
        await picture.decode();
        if (!signal.aborted) stage.replaceChildren(picture);
      } catch {
        if (signal.aborted) return;
        if (cache.has(photo.id)) URL.revokeObjectURL(cache.get(photo.id));
        cache.delete(photo.id);
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "topic-tool";
        retry.textContent = "Riprova immagine";
        retry.onclick = () => show(index);
        stage.replaceChildren(retry);
      }
    }
    if (photos.length > 1) {
      const nav = document.createElement("nav");
      nav.setAttribute("aria-label", "Immagini dell’argomento");
      function arrow(step, label, className) {
        const control = document.createElement("button");
        control.type = "button";
        control.className = className;
        control.setAttribute("aria-label", label);
        control.onclick = () => show((index + step + photos.length) % photos.length);
        return control;
      }
      const prev = arrow(-1, "Immagine precedente", "tmm-nav-prev");
      const next = arrow(1, "Immagine successiva", "tmm-nav");
      nav.append(prev, counter, next);
      footer.prepend(nav);
      card.addEventListener("keydown", event => {
        if (event.key === "ArrowRight") next.click();
        if (event.key === "ArrowLeft") prev.click();
      });
    }
    show(0);
    return () => activeRequest.abort();
  }

  let artwork;
  // Only an explicit opening of a question can start a crossing. Scrolling
  // through a list or listening to a sentence never requests the artwork.
  function rowMoments(dock, reduced, lifetime) {
    const firstDelay = 1000, rest = 15000;
    // Sharing the deadline across rows prevents a burst of crossings when
    // someone moves between questions. Only the open row owns a timer.
    let nextAt = 0;
    let current;
    function stop() {
      current?.abort();
      current = null;
    }
    lifetime.addEventListener("abort", stop, {once:true});
    const enabled = () => window.MagicQuizPreferences?.enabled("animations") !== false;
    window.addEventListener("magic-quiz-preferences", () => {
      if (!enabled()) stop();
    }, {signal:lifetime});
    function show(card,preview) {
      stop();
      if (!preview || !enabled() || lifetime.aborted || reduced.matches || document.hidden) return;
      const owner = current = new AbortController();
      const {signal} = owner;
      const cancel = () => owner.abort();
      // Opening the row can compensate for the previous row losing its bold
      // type. Its pending scroll event belongs to this click.
      const initialY = scrollY;
      window.addEventListener("scroll", () => {
        if (scrollY !== initialY) cancel();
      }, {passive:true, signal});
      for (const event of ["pointerdown","keydown","resize","pagehide","visibilitychange"]) {
        window.addEventListener(event,cancel,{capture:true, passive:true, signal});
      }
      reduced.addEventListener("change",cancel,{signal});
      let timer, timeout, crossing, access, kind;
      function finish() {
        if (!crossing) return;
        crossing.abort();
        crossing = null;
        nextAt = performance.now() + rest;
      }
      function repeat() {
        finish();
        if (!signal.aborted) schedule(rest);
      }
      function schedule(delay) {
        // The output sleeps between passes. Wake it silently ahead of a
        // replay, including when a different row inherits the remaining wait.
        if (delay <= firstDelay) {
          timer = setTimeout(play,delay);
          return;
        }
        const due = performance.now()+delay;
        timer = setTimeout(()=>{
          if (signal.aborted || document.hidden || reduced.matches || !card.isConnected) return cancel();
          timer = setTimeout(play,Math.max(0,Math.ceil(due-performance.now())));
          Promise.resolve(preview).then(grant=>{
            if (!signal.aborted && grant?.active() && grant.sceneFor(card.dataset.search)) grant.output?.();
          }).catch(()=>{ /* The drawing can still run without sound. */ });
        },delay-700);
      }
      async function play() {
        try {
          if (signal.aborted || document.hidden || reduced.matches || !card.isConnected) return cancel();
          timeout = setTimeout(cancel,1000);
          if (!access) {
            access = await preview;
            if (signal.aborted || !access?.active()) return cancel();
            kind = access.sceneFor(card.dataset.search);
            if (!kind) return cancel();
            access.signal.addEventListener("abort",cancel,{once:true,signal});
          } else if (!access.active()) return cancel();
          const gap = kind === "rain" || kind === "snow" ? 0 : 56;
          if (card.getBoundingClientRect().top < dock.getBoundingClientRect().bottom + gap) return cancel();
          artwork ??= import("./quiz-moments.js?v=4-replay");
          const {playRowMoment} = await artwork;
          if (signal.aborted || !access.active()) return cancel();
          clearTimeout(timeout);
          crossing = new AbortController();
          if (!playRowMoment(kind,card,dock,crossing.signal,cancel,repeat,access.output)) {
            crossing = null;
            cancel();
          }
        } catch { cancel(); }
      }
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        clearTimeout(timeout);
        finish();
      }, {once:true});
      schedule(Math.max(firstDelay,Math.ceil(nextAt-performance.now())));
    }
    return {show,stop};
  }

  function mount({ reader, list, learner, topic, imageUrl, fullSource, summary, requestFigureStudy, requestPhoto, stopAudio, createTopicVideo, getPreview }) {
    const life = new AbortController();
    const nav = document.querySelector(".study-header");
    const dock = document.createElement("section");
    const origin = document.createElement("div");
    dock.className = "topic-dock";
    dock.setAttribute("aria-label", "Argomento in studio");
    dock.innerHTML = '<div class="topic-surface"><div class="topic-caption"><h2></h2><p></p></div><div class="topic-tools"></div></div>';
    const surface = dock.firstElementChild, caption = dock.querySelector(".topic-caption");
    const tools = dock.querySelector(".topic-tools");
    const title = topic.title.charAt(0).toLocaleUpperCase("it") + topic.title.slice(1);
    caption.firstElementChild.textContent = title;
    caption.lastElementChild.textContent = summary;
    let active = null, frame = 0, last = -1, width = 0, start = 0, expanded = 0, travel = 0;
    let data, modulePromise, stopVideo;
    const compactHeight = 72;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const moments = rowMoments(dock, reduced, life.signal);
    const zoom = button("Ingrandisci figura", "zoom", "topic-zoom");
    const theoryLabel = topic.theory?.example ? "Dal listato" : "Teoria";
    const theory = button(theoryLabel, "book", "topic-tool");
    theory.append(theoryLabel);
    const eyeLabel = "Evidenzia tutte le domande";
    const all = button(eyeLabel, "highlight", "topic-tool topic-eye");
    const smallAll = button(eyeLabel, "highlight", "topic-mini-all");
    const dismissHint = showFocusHint(list, learner);
    function toggleAll(on) {
      reader.classList.toggle("topic-all", on);
      for (const b of [all, smallAll]) b.setAttribute("aria-pressed", String(on));
    }
    for (const b of [all, smallAll]) b.onclick = () => toggleAll(!reader.classList.contains("topic-all"));
    toggleAll(false);
    let focused = null;
    function focusQuestion(card) {
      focused?.classList.remove("topic-current");
      focused = card;
      focused?.classList.add("topic-current");
    }
    focusQuestion(list.querySelector(".study-question-card"));
    let image, thumb;
    if (imageUrl) {
      thumb = document.createElement("button");
      thumb.type = "button";
      thumb.className = "topic-thumb";
      thumb.setAttribute("aria-label", "Ingrandisci " + title);
      image = new Image();
      image.alt = title;
      image.onload = () => { thumb.classList.remove("topic-image-error"); thumb.setAttribute("aria-label", "Ingrandisci " + title); };
      image.onerror = () => { thumb.classList.add("topic-image-error"); thumb.setAttribute("aria-label", "Figura non disponibile. Riprova"); };
      thumb.setAttribute("aria-haspopup", "dialog");
      thumb.append(image);
      thumb.onclick = () => {
        if (thumb.classList.contains("topic-image-error")) image.src = imageUrl;
        else openDetail(thumb, false);
      };
      image.src = imageUrl;
      zoom.onclick = () => openDetail(zoom, false);
      surface.prepend(thumb);
      surface.append(zoom);
    }
    for (const b of [zoom, theory]) b.setAttribute("aria-haspopup", "dialog");
    theory.onclick = () => openDetail(theory, true);
    const illustratedTheory = topic.figureId && !topic.illustrationOnly;
    if (topic.theory || illustratedTheory) tools.append(theory);
    const lessonVideo = createTopicVideo?.(reader);
    if (lessonVideo) {
      lessonVideo.classList.add("fvp-action", "study-lesson-video");
      tools.append(lessonVideo);
    }
    tools.append(all);
    const photoCache = new Map();
    if (requestPhoto) {
      const photos = button("Immagini · " + title, "photos", "topic-tool topic-photos");
      photos.setAttribute("aria-haspopup", "dialog");
      photos.hidden = true;
      all.before(photos);
      async function findPhotos() {
        let items;
        try {
          items = await requestPhoto(null, life.signal);
        } catch {
          if (!life.signal.aborted && !navigator.onLine) {
            window.addEventListener("online", findPhotos, {once: true, signal: life.signal});
          }
          return;
        }
        if (life.signal.aborted || !items?.length) return;
        photos.hidden = false;
        photos.onclick = () => window.MagicBookFigureDetail.open(null, photos, {
          title, titleBn: topic.titleBn,
          addContent: card => showPhotos(card, items, requestPhoto, photoCache)
        });
      }
      void findPhotos();
    }
    surface.append(smallAll);
    function openDetail(trigger, showTheory) {
      if (!window.MagicBookFigureDetail) return;
      window.MagicBookFigureDetail.open(image, trigger, {
        title, titleBn: topic.titleBn, fullSource,
        addTheory(card) {
          if (!topic.theory && !illustratedTheory) return;
          const disclosure = document.createElement("details");
          disclosure.className = "topic-theory";
          const heading = document.createElement("summary");
          heading.textContent = topic.theory?.example ? "Esempi dal listato d’esame" : "Teoria";
          disclosure.append(heading);
          if (topic.theory) {
            for (const passage of [topic.theory, ...(topic.theory.others || [])]) {
              for (const lang of ["it", "bn"]) {
                const p = document.createElement("p");
                p.lang = lang;
                p.textContent = passage[lang];
                disclosure.append(p);
              }
              const credit = document.createElement("small");
              if (passage.fromManual) {
                const start = passage.pdfPage - 3;
                const end = passage.pdfEnd - 3;
                credit.append("Manuale di teoria · " + (end > start ? "pp. " + start + "–" + end : "p. " + start) + " (2008)");
              }
              for (const citation of [passage.source, passage.extraSource].filter(Boolean)) {
                if (credit.childNodes.length) credit.append(" · ");
                const link = document.createElement("a");
                link.href = citation.url;
                link.textContent = citation.label;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                credit.append(link);
              }
              if (!passage.source && passage.example) credit.textContent = "Dal listato · Affermazione vera";
              if (passage.pdfPage && !passage.fromManual) credit.append(" · Manuale 2008, p. " + (passage.pdfPage - 3));
              disclosure.append(credit);
            }
          }
          card.querySelector("footer").before(disclosure);
          const art = document.createElement("div");
          disclosure.append(art);
          let closed = false, loading = false, done = false;
          async function illustrated() {
            if (!illustratedTheory || !disclosure.open || closed || loading || done) return;
            loading = true;
            try {
              modulePromise ||= import("./figure-study-data.mjs?v=2").catch(e => { modulePromise = null; throw e; });
              const lib = await modulePromise;
              if (closed) return;
              data ||= lib.createFigureStudyData(requestFigureStudy);
              const manifest = await data.read("getExplanationFigures");
              if (closed) return;
              const src = lib.explanationImageSource(manifest, topic.figureId);
              if (src) {
                const pic = new Image();
                pic.alt = "Spiegazione illustrata · " + title;
                pic.onerror = retry;
                pic.src = src;
                art.replaceChildren(pic);
              } else if (!topic.theory) {
                art.textContent = "Spiegazione illustrata non disponibile.";
              }
              done = true;
            } catch { if (!closed) retry(); }
            finally { loading = false; }
          }
          function retry() {
            if (closed) return;
            done = false;
            const b = document.createElement("button");
            b.type = "button"; b.textContent = "Riprova spiegazione illustrata";
            b.onclick = () => { data?.invalidate("getExplanationFigures"); void illustrated(); };
            art.replaceChildren(b);
          }
          disclosure.addEventListener("toggle", illustrated);
          disclosure.open = showTheory;
          return () => { closed = true; data?.cancel(); };
        }
      });
    }
    reader.prepend(origin, dock);
    reader.classList.add("shared-topic");
    if (topic.figureId) stopVideo = window.MagicFigureVideo?.attach({
      figure: topic.figureId, image, title, before: all, buttonClass: "topic-tool topic-video", quiet: true
    });
    function measure() {
      const navHeight = Math.ceil(nav.getBoundingClientRect().height);
      width = dock.clientWidth;
      dock.style.setProperty("--topic-nav-height", navHeight + "px");
      const stickyTop = parseFloat(getComputedStyle(dock).top);
      start = origin.getBoundingClientRect().top + scrollY - stickyTop;
      // Measure the full title at its expanded width, including multi-line topics and font changes.
      const probe = caption.cloneNode(true);
      probe.className = "topic-caption topic-measure";
      probe.style.width = Math.max(100, width - 32) + "px";
      surface.append(probe);
      expanded = (image ? 151 : 20) + probe.offsetHeight + 66;
      probe.remove();
      travel = expanded - compactHeight;
      dock.style.marginBottom = "calc(" + travel + "px + var(--topic-nav-gap))";
      last = -1;
      paint();
    }
    function paint() {
      frame = 0;
      const progress = Math.min(1, Math.max(0, (scrollY - start) / Math.max(1, travel)));
      const p = reduced.matches ? Number(progress >= .5) : progress;
      if (p === last) return;
      last = p;
      const lerp = (a, b) => a + (b - a) * p;
      // Use the space inside the existing dock, keeping the quiz list anchored.
      const compactSize = width >= 600 ? 56 : 48;
      const compactAt = .72;
      const compact = p >= compactAt;
      let captionLeft = lerp(16,14);
      let captionRight = lerp(16,52);
      surface.style.height = lerp(expanded, compactHeight) + "px";
      if (thumb) {
        const remaining = (1-p) ** 3.5;
        const left = 12 + ((width-128)/2 - 12) * remaining;
        const size = compactSize + (128 - compactSize) * remaining;
        const top = lerp(12, (compactHeight - compactSize) / 2);
        thumb.style.transform = "translate(" + left + "px," + top + "px) scale(" + size/128 + ")";
        // Make room for the figure before the title reaches it, and for both controls.
        captionLeft = 16 + (compactSize + 6) * Math.min(1, p / .55);
        captionRight = 16 + 82 * Math.min(1, p / compactAt);
      }
      caption.style.setProperty("--align", (50*(1-p)) + "%");
      caption.style.left = captionLeft + "px";
      caption.style.width = (width - captionLeft - captionRight) + "px";
      const titleStart = image ? 151 : 20;
      const titleProgress = image ? p ** 1.15 : p;
      caption.style.top = (titleStart + (compactHeight/2 - titleStart)*titleProgress) + "px";
      caption.style.transform = "translateY(" + (-50*titleProgress) + "%)";
      caption.style.setProperty("--title-size", lerp(24, width >= 600 ? 18 : 17) + "px");
      caption.classList.toggle("topic-condensed", p >= .5);
      dock.classList.toggle("topic-compact", compact);
      smallAll.hidden = !compact;
      // Keep the action row below the shrinking caption while it leaves the viewport.
      tools.style.top = (expanded - 54 - travel*p*.24) + "px";
      tools.style.opacity = Math.max(0, 1-p*4);
      tools.inert = p > .23;
      tools.style.visibility = tools.inert ? "hidden" : "";
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
    const obs = new ResizeObserver(measure);
    obs.observe(nav); obs.observe(dock);
    reduced.addEventListener("change", measure, {signal:life.signal});
    addEventListener("scroll", schedule, { passive: true, signal: life.signal });
    document.fonts?.ready.then(() => { if (!life.signal.aborted) measure(); });
    measure();
    function collapse() {
      moments.stop();
      if (!active) return;
      stopAudio();
      active.setTopicOpen(false);
      active = null;
    }
    list.addEventListener("click", event => {
      const card = event.target.closest(".study-question-card");
      if (!card || !card.setTopicOpen || event.target.closest(".study-actions,.study-help,.quiz-audio-recorder") ||
          (event.target.closest("button,a,input") && !event.target.closest(".study-question-text"))) return;
      const before = card.getBoundingClientRect().top;
      const opening = card !== active;
      collapse();
      if (opening) {
        dismissHint?.(true);
        active = card;
        card.setTopicOpen(true);
        focusQuestion(card);
      }
      const delta = card.getBoundingClientRect().top - before;
      if (Math.abs(delta) > 1) window.scrollBy({top:delta, behavior:"instant"});
      const top = card.getBoundingClientRect().top;
      const edge = dock.getBoundingClientRect().bottom + parseFloat(getComputedStyle(dock).getPropertyValue("--topic-nav-gap"));
      if (opening && top < edge) window.scrollBy({top:top-edge, behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
      else if (opening) moments.show(card,getPreview?.());
    }, {signal:life.signal});
    return {
      filter(search) {
        moments.stop();
        reader.classList.toggle("topic-searching", search);
        if (active?.classList.contains("hidden")) collapse();
        if (!focused || focused.classList.contains("hidden")) {
          focusQuestion(list.querySelector(".study-question-card:not(.hidden)"));
        }
      },
      destroy() {
        if (lessonVideo) { window.MagicQuizVideo.destroyButton(lessonVideo); lessonVideo.remove(); }
        life.abort(); obs.disconnect(); cancelAnimationFrame(frame);
        for (const url of photoCache.values()) URL.revokeObjectURL(url);
        photoCache.clear();
        stopVideo?.(); data?.clear(); origin.remove(); dock.remove();
        dismissHint?.(false);
        focusQuestion(null);
        reader.classList.remove("shared-topic","topic-all","topic-searching");
      }
    };
  }
  window.MagicStudyTopic = Object.freeze({ mount, toolButton: button });
})();
