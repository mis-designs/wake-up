// Display and WhatsApp drafts only. Subscription changes still require approval.
(() => {
  if (window.MagicStarter) return;
  const start = Date.parse("2026-12-23T00:00:00+01:00");
  const end = Date.parse("2027-01-01T00:00:00+01:00");
  const active = (now = Date.now()) => now >= start && now < end;
  let timer, last;
  function refresh() {
    clearTimeout(timer);
    const now = Date.now(), enabled = active(now);
    if (enabled !== last) {
      last = enabled;
      document.documentElement.toggleAttribute("data-starter-offer", enabled);
      window.dispatchEvent(new Event("magicbook:starter-change"));
    }
    if (!document.hidden && now < end) {
      timer = setTimeout(refresh, Math.min(2147483647, (now < start ? start : end) - now + 5));
    }
  }
  window.MagicStarter = Object.freeze({active, refresh});
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("pageshow", refresh);
  window.addEventListener("pagehide", () => clearTimeout(timer));
  refresh();
})();
