// Display and WhatsApp drafts only. Subscription changes still require approval.
(() => {
  if (window.MagicStarter) return;
  const start = Date.parse("2026-12-23T00:00:00+01:00");
  const end = Date.parse("2027-01-11T00:00:00+01:00");
  const active = (now = Date.now()) => now >= start && now < end;
  const bn = value => String(value).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[Number(d)]);
  // Match a promotion by its regular package, never by the promotional duration.
  const plans = [
    { baseDays:30, days:90, price:"10€", name:"স্টার্টার" },
    { baseDays:90, days:180, price:"20€", name:"প্লাস" },
    { baseDays:365, days:365, price:"30€", name:"কমপ্লিট" }
  ].map(p => Object.freeze({...p, label:bn(p.days)+" দিন"}));
  const until = "১০ জানুয়ারি";
  const featured = plans[2];
  const headline = featured.price+"-এ "+featured.label;
  const details = plans.slice(0,2).map(p => p.price+"-এ "+p.label).join(" · ");
  const promotion = Object.freeze({
    until, featured, headline, details, plans:Object.freeze(plans),
    summary:until+" পর্যন্ত অফার\n"+plans.map(p => "• "+p.name+" "+p.label+" — "+bn(p.price)).join("\n")
  });
  const offer = () => active() ? promotion : null;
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
  window.MagicStarter = Object.freeze({active, offer, refresh});
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("pageshow", refresh);
  window.addEventListener("pagehide", () => clearTimeout(timer));
  refresh();
})();
