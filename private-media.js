// Login and validation normally issue the grant. Renew only on first use
// after expiry or when restoring a session created by an earlier release.
(() => {
  "use strict";
  const marker = "__Host-magic-media";
  const path = "/api/asset";
  let pending, cooldown = 0, refresh;
  const retried = new WeakMap();
  function hasGrant() {
    try { return document.cookie.split(/;\s*/).some(part => part.startsWith(marker + "=")); }
    catch { return false; }
  }
  function token() {
    try { return localStorage.getItem("accessToken") || JSON.parse(localStorage.getItem("user_session") || "{}").accessToken || ""; } catch { return ""; }
  }
  function cancel() {
    pending?.controller.abort();
    pending = null;
  }
  function clear() {
    cancel();
    cooldown = 0;
    document.cookie = marker + "=; Path=/; Secure; SameSite=Strict; Max-Age=0";
    window.QuizHelpRuntimeV3?.clear?.();
  }
  let updating;
  async function access() {
    if (refresh && !hasGrant()) {
      if (!updating) updating = Promise.resolve().then(refresh).finally(() => { updating = null; });
      await updating;
    }
    return token();
  }
  function ensure() {
    if (hasGrant()) return Promise.resolve(true);
    if (pending) return pending.result;
    if (Date.now() < cooldown || !token()) return Promise.resolve(false);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const job = { controller };
    pending = job;
    job.result = (async () => {
      if (refresh) await access();
      if (hasGrant()) return true;
      const current = token();
      if (!current || controller.signal.aborted) return false;
      const response = await fetch(path + "?kind=session", {
        method: "POST", credentials: "same-origin", mode: "same-origin", redirect: "error",
        headers: { Authorization: "Bearer " + current }, cache: "no-store", signal: controller.signal
      });
      return response.ok && token() === current && hasGrant();
    })().catch(() => false).then(ok => {
      if (!ok && !controller.signal.aborted) cooldown = Date.now() + 15000;
      return ok;
    }).finally(() => {
      clearTimeout(timeout);
      if (pending === job) pending = null;
    });
    return job.result;
  }
  // Recover ordinary <img> tags on long-lived pages. Do not retry missing
  // objects, change an image already reused by another question, or poll.
  window.addEventListener("error", event => {
    const node = event.target;
    if (!node?.src || !["IMG", "VIDEO"].includes(node.tagName) || hasGrant() || !token()) return;
    const url = new URL(node.src, location.href);
    if (url.origin !== location.origin || url.pathname !== path || retried.get(node) === url.href) return;
    retried.set(node, url.href);
    event.stopImmediatePropagation();
    ensure().then(ok => {
      if (node.src !== url.href || !node.isConnected) return;
      if (ok) node.src = url.href;
      else node.dispatchEvent(new Event("error"));
    });
  }, true);
  window.addEventListener("pagehide", cancel);
  window.PrivateMedia = { access, ensure, clear, hasGrant, setRefresh(fn) { refresh = fn; } };
})();
