// Embedded ahead of all stylesheet requests. The shell contains no account data.
window.MagicPaint = (() => {
  const root = document.documentElement;
  const entry = document.currentScript.dataset.mbEntry;
  root.setAttribute("data-mb-loading", "");
  let screen = entry, frame, watchdog, generation = 0, pending, retryPart;
  let started = false, fault = false, parked = false, owner;
  // Do not store a token, phone or route in markup or the page cache key.
  function account() {
    try {
      const session = JSON.parse(localStorage.getItem("user_session") || localStorage.getItem("session") || "null");
      return JSON.stringify([localStorage.getItem("loggedIn"), session?.phone, session?.deviceId,
        localStorage.getItem("phone"), localStorage.getItem("deviceId")]);
    } catch { return null; }
  }
  const failures = new WeakSet();
  const path = location.pathname;
  if (entry === "app") {
    let member = false;
    try { member = localStorage.getItem("loggedIn") === "true"; } catch {}
    screen = /capitolo-\d+|\/libro-|\/exam$/.test(path) ? "viewer"
      : /capitoli|\/magic-book\/?$/.test(path) ? "chapters"
      : /\/scegli-quiz|\/quiz$/.test(path) ? "quizMode"
      : path === "/login" ? "login"
      : member ? "home" : "login";
  }
  function layout() {
    if (["login","welcome","join"].includes(screen)) return "login";
    if (["viewer","exam","trialBook","reader","about"].includes(screen)) return "reader";
    if (["quiz","quizMode","examMode"].includes(screen)) return "quiz";
    return screen === "home" ? "home" : "cards";
  }
  function required() {
    return Array.from(document.querySelectorAll("link[data-mb-css]")).filter(link => {
      const tags = link.dataset.mbCss.split(" ");
      return tags.includes("base") || tags.includes(screen);
    });
  }
  function draw(error) {
    if (!frame) return;
    frame.dataset.view = layout();
    frame.querySelector(".mb-plan").hidden = error;
    frame.querySelector(".mb-recover").hidden = !error;
    frame.querySelector(".mb-announcement").textContent = error ? "" : "Caricamento in corso";
    frame.hidden = false;
    root.setAttribute("data-mb-loading", "");
  }
  function problem() {
    clearTimeout(watchdog);
    fault = true;
    draw(true);
  }
  function arm() {
    clearTimeout(watchdog);
    if (!parked) watchdog = setTimeout(problem, 8000);
  }
  function check() {
    if (!frame || parked || !started || pending) return;
    const needed = required();
    if (needed.some(link => failures.has(link))) return problem();
    if (needed.some(link => !link.sheet || link.disabled || link.media === "print")) return;
    clearTimeout(watchdog);
    frame.hidden = true;
    root.removeAttribute("data-mb-loading");
    fault = false;
  }
  function watch(event) {
    const link = event.target;
    if (link.tagName !== "LINK" || !link.hasAttribute("data-mb-css")) return;
    if (event.type === "error") failures.add(link);
    else if (link.media !== "all") link.media = "all";
    // Let the page's own load handler apply its classes before revealing it.
    if (!frame || !frame.hidden) queueMicrotask(check);
  }
  document.addEventListener("load", watch, true);
  document.addEventListener("error", watch, true);
  function show(name, prepare) {
    screen = name;
    const ticket = ++generation;
    pending = !!prepare;
    retryPart = null;
    fault = false;
    if (prepare) {
      Promise.resolve().then(() => ticket === generation && prepare()).then(() => {
        if (ticket !== generation) return;
        pending = false;
        check();
      }, () => {
        if (ticket !== generation) return;
        retryPart = prepare;
        problem();
      });
    }
    // A cached transition resolves in the same microtask checkpoint, before paint.
    draw(false);
    arm();
    check();
  }
  function retry() {
    if (!fault) return;
    const failed = required().filter(link => failures.has(link));
    if (!failed.length && !retryPart) { fault = false; location.reload(); return; }
    for (const link of failed) link.replaceWith(link.cloneNode());
    show(screen, retryPart);
  }
  function mounted() {
    frame = document.getElementById("mb-frame");
    frame.querySelector("button").onclick = retry;
    // Some modal owners isolate all body siblings. Only the loading surface
    // must remain reachable if a popup mounts behind a stylesheet error.
    new MutationObserver(() => {
      if (frame.inert) frame.inert = false;
    }).observe(frame, { attributes: true, attributeFilter: ["inert"] });
    draw(fault);
  }
  function done() { started = true; check(); }
  window.addEventListener("pagehide", () => { parked = true; owner = account(); clearTimeout(watchdog); });
  window.addEventListener("pageshow", event => {
    parked = false;
    if (!event.persisted || !frame) return;
    if (owner !== account()) {
      // Never restore another account's page. A normal return needs no redraw.
      parked = true;
      screen = "login";
      draw(false);
      location.reload();
      return;
    }
    if (frame.hidden) return;
    if (!fault) arm();
    check();
  });
  arm();
  return { mounted, done, problem, show };
})();
