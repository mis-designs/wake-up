// Read-only presentation. Account access, expiration enforcement and admin rights stay with the server.
(() => {
  'use strict';
  if (window.MagicMemberProfile) return;
  const main = Boolean(document.getElementById('profileBtn'));
  const quiz = document.body.classList.contains('quiz-workspace');
  const route = () => (window.MagicRoutes?.current() || location).pathname;
  if (!main && route().includes('/prova-gratis')) return;
  const bn = value => String(value).replace(/\d/g, d=>'০১২৩৪৫৬৭৮৯'[Number(d)]);
  const calendar = new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Rome',day:'2-digit',month:'2-digit',year:'numeric'});
  function day(date) {
    const [d,m,y] = calendar.format(date).split('/').map(Number);
    return Date.UTC(y,m-1,d)/86400000;
  }
  function subscription(value, now=Date.now()) {
    if (value === null) return { unlimited:true };
    const date = typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value);
    const end = value ? new Date(value) : null;
    if (!end || !Number.isFinite(end.getTime())) return {unknown:true};
    const diff = day(end)-day(now);
    const expired = date ? diff<0 : end.getTime() < now;
    return {days:expired?-1:diff, expired, date:calendar.format(end)};
  }
  // Same public catalogue as the welcome page. The quiz pages have no #join subtree.
  const packages = [
  {
    "days": 30,
    "label": "৩০ দিন",
    "bn": "স্টার্টার",
    "price": "10€"
  },
  {
    "days": 90,
    "label": "৯০ দিন",
    "bn": "প্লাস",
    "price": "20€"
  },
  {
    "days": 365,
    "label": "৩৬৫ দিন",
    "bn": "কমপ্লিট",
    "price": "40€"
  }
];
  const notes = [
  "সব প্যাকেজেই ম্যাজিক বুক, ৭৮৬টি বাছাই করা কুইজ ও All Quiz পাবেন।",
  "স্টার্টারে ফোন থেকে পুরো ম্যাজিক বুক পড়ুন আর বাছাই করা কুইজ অনুশীলন করুন।",
  "প্লাসে স্টার্টারের সব সুবিধার সঙ্গে পাবেন পরীক্ষার অনুশীলন ও হোয়াটসঅ্যাপে সহায়তা।",
  "কমপ্লিটে প্লাসের সব সুবিধা নিয়ে পুরো এক বছর পড়তে ও রিভিশন দিতে পারবেন।"
];
  function draft(info,plan,offer) {
    const intro=info.expired?'আমার ম্যাজিক বুকের মেয়াদ শেষ হয়ে গেছে।':info.days===0?'আজ আমার ম্যাজিক বুকের মেয়াদ শেষ হচ্ছে।':'আমার ম্যাজিক বুকের মেয়াদ শেষ হতে আর মাত্র '+bn(info.days)+' দিন বাকি।';
    const deal = offer?.plans.find(p=>p.baseDays===plan.days);
    const selected = deal || plan;
    return 'আসসালামু আলাইকুম পিয়াল স্যার।\n'+intro+'\n\nআমি '+(deal?offer.until+' পর্যন্ত চলা অফারে ':'')+bn(selected.days)+' দিনের '+plan.bn+' প্যাকেজ ('+bn(parseInt(selected.price,10))+' ইউরো) দিয়ে রিনিউ করতে চাই।';
  }
  function account(){
    try {
      const session = main ? window.readStoredSession() :
        JSON.parse(localStorage.getItem('user_session') || localStorage.getItem('session') || 'null');
      if (!session?.phone || !session.deviceId || session.loggedIn === false || session.phone==='trial') return null;
      const key=String(session.phone)+'/'+session.deviceId;
      const role=window.AccountRole?.status(session.accessToken);
      const admin=role?.label ? (role.master?'Master Admin':'Admin') : '';
      const phone=String(session.phone).replace(/\D/g,'');
      if (!phone) return null;
      const display='+'+phone.replace(/^(39)(\d{3})(\d{3})(\d{4})$/,'$1 $2 $3 $4');
      const installer = main && role?.master && window.MagicAppInstall;
      const installLabel = installer && installer.active() ? installer.label : '';
      return {key,display,admin,installLabel,info:subscription(session.expiry)};
    } catch { return null; }
  }

  const root=document.documentElement;
  // Quiz preferences per member on this device. No account data in the value.
  let preferenceKey = '', preferences = {};
  const preferenceNames = ['animations','images','edgeGlow'];
  const enabled = name => preferences[name] !== false;
  window.MagicQuizPreferences = Object.freeze({enabled});
  function preferenceId(owner) {
    let id = 2166136261;
    for (const c of owner) id = Math.imul(id ^ c.charCodeAt(0), 16777619);
    return 'magic.quiz.prefs.' + (id >>> 0).toString(36);
  }
  function syncPreferences(key, refresh=false) {
    const next = key ? preferenceId(key) : '';
    if (next === preferenceKey && !refresh) return;
    preferenceKey = next;
    preferences = {};
    try {
      const saved = next && JSON.parse(localStorage.getItem(next));
      if (saved) for (const name of preferenceNames) preferences[name] = saved[name] !== false;
    } catch { /* Private storage may be unavailable. */ }
    applyPreferences();
  }
  function applyPreferences() {
    root.toggleAttribute('data-quiz-plain-words', !enabled('images'));
    for (const button of surface.querySelectorAll('[data-preference]')) {
      button.setAttribute('aria-checked', String(enabled(button.dataset.preference)));
    }
    window.dispatchEvent(new Event('magic-quiz-preferences'));
  }
  function togglePreference(name) {
    if (!preferenceKey || !preferenceNames.includes(name)) return;
    preferences[name] = !enabled(name);
    try { localStorage.setItem(preferenceKey, JSON.stringify(preferences)); }
    catch { /* Keep this choice for the current page. */ }
    applyPreferences();
  }
  const style=document.createElement('style');
  style.textContent=`
@font-face{font-family:AccountExo;src:url('/assets/fonts/exo2/exo2.woff2') format('woff2');font-weight:100 900}
@font-face{font-family:AccountTitle;src:url('/assets/fonts/norwester/norwester.woff') format('woff')}
@font-face{font-family:AccountAnek;src:url('/assets/fonts/anek-bangla/bengali-500.woff2') format('woff2');font-weight:100 500}
@font-face{font-family:AccountAnek;src:url('/assets/fonts/anek-bangla/bengali-600.woff2') format('woff2');font-weight:600}
@font-face{font-family:AccountAnek;src:url('/assets/fonts/anek-bangla/bengali-700.woff2') format('woff2');font-weight:700 900}
html[data-member-profile-open],html[data-member-profile-open] body {overflow:hidden!important}
html[data-member-warning] {--renew-h:calc(40px + env(safe-area-inset-top,0px))}
html[data-member-warning=quiz] body.quiz-workspace {height:calc(100dvh - var(--renew-h))!important;margin-top:var(--renew-h)!important}
html[data-member-warning=quiz] body.quiz-workspace .quiz-container {padding-top:0!important}
html[data-member-warning=study] body.study-page {margin-top:var(--renew-h)!important}
html[data-member-warning=study] .study-header {top:var(--renew-h)!important}
html[data-member-warning=study] {scroll-padding-top:var(--renew-h)}
html[data-member-warning=member] body.app-mode {margin-top:var(--renew-h)!important}
html[data-member-warning=member] body.app-mode #appHeader {top:var(--renew-h)!important}
html[data-member-warning=member] body.app-mode #viewer {top:var(--renew-h)!important;max-height:calc(100dvh - var(--renew-h))!important}
html[data-member-warning=member]:not(.android-webview) body.app-mode #home:not(.hidden) {min-height:calc(100svh - var(--member-header-height,60px) - var(--renew-h))!important}
html[data-member-warning=member][data-native-study-screen] body.app-mode :is(#home,#chapters){height:calc(100dvh - var(--native-dock-reserve) - var(--renew-h))!important}

`;
  document.head.append(style);
  const host=document.createElement('div');
  host.id='magic-profile-layer';
  host.style.display='contents';
  document.body.append(host);
  const ui=host.attachShadow({mode:'open'});
  ui.innerHTML='<style>'+`
dialog {margin:0;padding:0;position:fixed;inset:0;border:none;width:100%;height:100%;max-width:none;max-height:none;overflow:hidden;background:white;color:var(--ink);container:magic/size;overscroll-behavior:contain}
dialog[open]{display:flex;flex-direction:column}
dialog::backdrop{background:#fff}
:host{--ink:#102e2a;--sub:#516c65;--brand:#07634d;--line:#dce7e1;--warm:#8d4309;--mint:#e7f6ef;color:var(--ink);font:500 16px/1.35 AccountExo,AccountAnek,sans-serif}
*,*:before,*:after{box-sizing:border-box}
body,h1,h2,p{margin:0}
button,input,select{font:inherit;color:inherit;border:0;background:none;margin:0;padding:0;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
button:active{scale:.988}
:focus-visible{outline:3px solid #148c79;outline-offset:3px}
[tabindex="-1"]:focus{outline:none}
[hidden]{display:none!important}
:lang(bn){font-family:AccountAnek,AccountExo,sans-serif}
svg{display:block;flex-shrink:0}
.ico{display:inline-block;width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;vertical-align:middle}
#surface{min-height:0;flex:1;display:flex;flex-direction:column}
#surface>main{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#193f302e transparent;padding-bottom:env(safe-area-inset-bottom);background:white}
#warning:empty{display:none}
.warning{display:flex;width:100%;min-height:40px;padding:6px 12px;gap:8px;align-items:center;justify-content:center;background:linear-gradient(112deg,#fff7df,#fff0c8 53%,#fff5d8);border-bottom:1px solid #eedaac;color:#704016;font-size:clamp(14px,4.35cqw,17px);font-weight:550;line-height:1.4}
.warning .ico{width:18px;height:18px;stroke-width:1.9}
.warning b{font-weight:750}
.warning .act{font-weight:720;display:inline-flex;align-items:center;gap:4px;margin-left:5px;border-left:1px solid #dcc18e;padding-left:13px}
.warning .act .ico{width:16px}
.warning.urgent{background:linear-gradient(95deg,#fff4e8,#ffe4cf 65%,#ffeedf);color:#893a13;border-color:#f1d2b7}
.warning:focus-visible{outline-offset:-3px}
.warning:active{scale:1}
.top{display:grid;grid-template-columns:46px 1fr 46px;align-items:center;width:100%;max-width:1220px;margin:auto;padding:9px 16px;gap:6px;min-height:62px}
.header{flex:none;z-index:2;background:#fff;border-bottom:1px solid #e3ebe6;box-shadow:0 2px 10px #26574004}
.header .top h1{font-size:20px;font-weight:710;text-align:center;letter-spacing:-.03em}
.brand,.header h1.brand{font:normal 23px/1 AccountTitle;letter-spacing:.095em;text-transform:uppercase;color:#092b26}
.back,.quiet{width:44px;height:44px;border-radius:15px;background:#f9fbfa;border:1px solid #d9e5e0;display:grid;place-items:center;box-shadow:0 3px 8px #0e392908}
.back .ico{width:24px;height:24px;stroke-width:1.65}
.sponsor{display:block;width:113px;opacity:.65;height:auto;object-fit:contain}
.foot{display:flex;justify-content:center;align-items:center;padding:15px 0 10px;margin-top:auto}
/* Profile */
#surface>main.paper{background:radial-gradient(ellipse at 86% 0%,#e9f6f0,transparent 58%),linear-gradient(180deg,#f6fbf9,#fff 85%)}
.profilewrap,.planwrap{width:min(100%,480px);margin:auto;min-height:100%;display:flex;flex-direction:column;padding:0 clamp(16px,5.1cqw,26px)}
.pass-layout{display:flex;flex-direction:column;gap:clamp(20px,3.8cqh,36px);margin-top:clamp(24px,5cqh,54px);margin-bottom:26px}
.identity{display:flex;align-items:center;gap:14px;padding:0 3px}
.avatar{position:relative;width:59px;height:59px;flex-shrink:0;display:grid;place-items:center}
.avatar .seal{width:100%;height:100%;color:#0a6854;filter:drop-shadow(0 5px 5px #11584221)}
.avatar .person{position:absolute;color:#fff;stroke-width:1.55;width:31px;height:31px}
.identity small{font-size:14px;letter-spacing:.015em;font-weight:650;color:var(--brand)}
.identity strong{font-size:clamp(20px,6.1cqw,26px);font-weight:680;line-height:1.3;letter-spacing:.01em;display:block;font-variant-numeric:tabular-nums;margin:1px 0 0}
.pass{isolation:isolate;position:relative;overflow:hidden;border-radius:clamp(20px,6cqw,27px);background:#d2edee;container:pass/inline-size;color:#0b3645;box-shadow:0 18px 34px -19px #17424b52,0 3px 8px #0f393c0b}
.pass:after{content:"";position:absolute;inset:0;border:1px solid #1949581d;border-radius:inherit;pointer-events:none;box-shadow:inset 0 1px 0 #ffffffcf}
.pass-core{display:flex;flex-direction:column;position:relative;height:77cqw;padding:6cqw 6.4cqw 0;background:radial-gradient(ellipse 75% 66% at 92% 61%,#fff5cd 0%,#fff9e693 50%,transparent 86%),linear-gradient(145deg,#d4eaf3,#f1f8f6 56%,#f8f5e1);isolation:isolate}
.pass-art{position:absolute;left:0;right:0;bottom:0;height:40cqw;background:url('/assets/driver-landscape-v2.webp') 50% 100%/100% auto no-repeat;z-index:-1;mask-image:linear-gradient(to bottom,transparent 0%,transparent 23%,#0002 32%,#000c 51%,black 61%)}
.roadlines{position:absolute;width:60%;height:61%;right:0;top:0;opacity:.36;z-index:-2;mask-image:linear-gradient(225deg,#124d65 14%,transparent 80%)}
.passtop{display:flex;align-items:center;justify-content:space-between}
.passtop .brand{font-size:5.2cqw;letter-spacing:.1em;color:#103943}
.state{display:flex;align-items:center;gap:6px;border-radius:20px;background:#ffffffbb;border:1px solid #ffffffdd;padding:1.05cqw 2.8cqw;color:#106647;font-size:3.52cqw;font-weight:650}
.state:before{content:"";width:6px;height:6px;background:#109762;border-radius:50%}
.expired .state{color:#8e431d}
.expired .state:before{background:#d56937}
.leftcount{display:flex;align-items:baseline;gap:2.2cqw;line-height:1.15;font-size:8cqw;font-weight:620;margin:3.6cqw 0 .7cqw;letter-spacing:-.02em}
.leftcount b{font-size:16cqw;line-height:1.1;letter-spacing:-.04em;font-weight:650}
.leftcount.phrase{font-size:9cqw;padding:3.8cqw 0 .6cqw}
.until{display:flex;gap:1.7cqw;align-items:center;font-size:4.15cqw;line-height:1.5;color:#26505b;font-weight:550}
.until .ico{width:4.6cqw;height:4.6cqw;margin-top:-.2cqw}
.until b{font-family:AccountExo,sans-serif;font-weight:650;letter-spacing:.01em;font-size:4.2cqw}
.profile-actions:empty{display:none}
.install-app{display:flex;align-items:center;justify-content:center;gap:9px;min-height:46px;color:var(--brand);background:var(--mint);border-radius:14px;font-weight:650;font-size:15px}
.install-app .ico{width:20px}
.choices{background:#ffffffef;border:1px solid #dce8e4;border-radius:20px;box-shadow:0 6px 22px -12px #17424b2b;overflow:hidden}
.choice{--tone:#007660;--light:#e2f6ef;--end:#11a27c;display:grid;grid-template-columns:38px 1fr auto;gap:12px;align-items:center;text-align:left;width:100%;padding:14px;position:relative}
.choice[data-preference=images]{--tone:#7042af;--light:#f2ecfc;--end:#9862da}
.choice[data-preference=edgeGlow]{--tone:#0957a6;--light:#e6f4ff;--end:#087c98}
.choice[data-preference=edgeGlow][aria-checked=true] .symbol{box-shadow:inset 0 0 7px #37b9ff85,inset 0 0 1px 1px #58c4ff}
.choice+.choice:before{content:"";position:absolute;inset:0 15px auto 64px;height:1px;background:var(--line)}
.choice .symbol{display:grid;place-items:center;aspect-ratio:1;border-radius:13px;background:var(--light);color:var(--tone)}
.choice .ico{width:24px;height:24px;stroke-width:1.9}
.choice strong{display:block;font-weight:650;font-size:15px;line-height:1.23}
.choice small{display:block;font-size:15px;line-height:1.3;color:var(--sub);margin-top:3px}
.track{position:relative;width:58px;height:30px;border-radius:20px;background:linear-gradient(115deg,var(--tone),var(--end));box-shadow:inset 0 1px 3px #0001}
.track:after{content:"";position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:white;box-shadow:0 1px 4px #0004;transform:translateX(28px)}
.track:before{content:"ON";color:white;font:700 11px/30px AccountExo,sans-serif;margin-left:9px}
.choice[aria-checked=false] .symbol{background:#eff0f2;color:#596068}
.choice[aria-checked=false] .track{background:#434950}
.choice[aria-checked=false] .track:after{transform:none}
.choice[aria-checked=false] .track:before{content:"OFF";margin-left:31px}
.choice:focus-visible{outline:2px solid var(--tone);outline-offset:-4px;border-radius:16px}
@media(hover:hover){.choice:hover{background:#f8fafb}}
@media(prefers-reduced-motion:no-preference){.track:after{transition:transform .19s ease-out}.symbol{transition:color .18s,background .18s}}
@media(forced-colors:active){.track{border:1px solid ButtonText}.track:after{background:ButtonText}}
@container magic (max-width:375px){.choice{grid-template-columns:32px 1fr auto;padding:12px 10px;gap:8px}.choice strong,.choice small{font-size:14px}.choice+.choice:before{left:50px}}
.primary{display:flex;align-items:center;justify-content:center;min-height:57px;padding:12px 19px;gap:10px;width:100%;color:white;background:linear-gradient(120deg,#0b7158,#055540);border-radius:17px;font-size:20px;font-weight:700;line-height:1.4;box-shadow:0 9px 20px -9px #0a644e68,inset 0 1px 1px #fff3;transition:box-shadow .16s,background .16s}
.primary:hover{box-shadow:0 8px 26px -9px #004a3477;background:#005841}
.primary[disabled]{background:#e8f0ed;box-shadow:none;color:#60746e;cursor:not-allowed}
.primary[disabled]:active{scale:1}
.primary .ico{width:23px}
.primary.renew{position:relative}
.renew .ico{position:absolute;right:20px}
.profile-footer{margin-top:auto;padding-top:40px}
.profile-footer .foot{margin-top:0;padding-top:2px}
.logout{color:#bf2035;display:flex;align-items:center;justify-content:center;gap:9px;margin:0 auto;padding:10px 16px;font-weight:650;font-size:16px;min-height:46px}
.logout .ico{width:20px}
.profilewrap .sponsor,.planwrap .sponsor{width:112px;opacity:.5}
#surface .foot{padding-bottom:max(14px,env(safe-area-inset-bottom))}
/* Packages */
.starter-pitch{display:grid;justify-items:center;gap:4px;padding:13px 10px 11px;margin-bottom:12px;border:1px solid #d5ab45;border-radius:18px;background:linear-gradient(112deg,#0d2923,#163b32);color:white;text-align:center}
.starter-pitch small{font-size:14px;line-height:1.55;font-weight:650;color:#ffdf91}
.starter-pitch strong{font-size:24px;line-height:1.28}
.starter-pitch span{font-size:16px;line-height:1.35;color:#dcf4ea}
.plan-list .plan.special:not([aria-pressed=true]){background:#fffae9}
.plan-list .plan.special small{color:#775619;font-weight:650}
.plan-layout{display:flex;flex-direction:column;gap:24px;margin-block:clamp(24px,4.7cqh,52px) 25px}
.p-intro{text-align:center}
.p-intro h2{font-size:clamp(26px,7.6cqw,33px);font-weight:670;letter-spacing:-.025em}
.p-intro p{font-size:18px;color:var(--sub);margin-top:4px}
.plan-list{padding:5px 0;border-radius:23px;background:#fff;box-shadow:0 10px 28px -12px #163c3620;border:1px solid #d5e5dd;overflow:hidden}
.plan{position:relative;width:100%;display:flex;gap:13px;align-items:center;text-align:left;padding:13px 20px;min-height:76px}
.plan+.plan:before{content:"";height:1px;left:20px;right:20px;top:0;position:absolute;background:#e2eee8}
.plan[aria-pressed=true]{background:linear-gradient(90deg,#e4f6ed,#f2faf6);color:#00634c;box-shadow:inset 4px 0 #0c8b6a}
.plan:focus-visible{outline-offset:-3px}
.plan>span{display:grid;flex:1}
.plan strong{font-size:22px;line-height:1.2;font-weight:650}
.plan small{color:#466358;font-size:16px;line-height:1.25}
.plan>b{font-size:23px;letter-spacing:-.035em;font-weight:680}
.radio{height:22px;width:22px;border:1px solid #acc6b9;border-radius:50%;display:grid;place-items:center;color:transparent}
.radio .ico{width:16px;height:16px}
.plan[aria-pressed=true] .radio{background:#076951;color:#fff;border-color:#076951}
.plan-notes{display:flex;align-items:center;justify-content:center;min-height:4.7em;margin:8px 0;padding:4px 6px;font-size:17px;line-height:1.52;color:#425f56;text-align:center;text-wrap:pretty}
.p-cta{font-size:clamp(17px,5cqw,20px)}
@container magic (max-width:350px){
  .warning{gap:5px;padding-inline:5px;font-size:14px}.warning .act{padding-left:7px}
  .identity{gap:9px}.avatar{width:50px;height:50px}
  .passtop .brand{font-size:5.8cqw}.until{font-size:4.7cqw}.until b{font-size:4.7cqw}
  .plan{min-height:68px;padding:11px 15px}
}
@container magic (min-width:800px){
 .top{padding:12px 25px;min-height:76px}.header h1.brand{font-size:28px}.header .top h1:not(.brand){font-size:23px}
 .warning{min-height:41px;font-size:17px}
 .profilewrap,.planwrap{width:min(100%,1030px);padding:0 38px;justify-content:center}
 .pass-layout{display:grid;grid-template-columns:1.17fr 1fr;column-gap:clamp(44px,6.5cqw,88px);row-gap:32px;align-items:center;margin:auto 0;padding:45px 0}
 .pass{grid-row:1/3;grid-column:1}
 .identity,.profile-actions{grid-column:2}
 .identity{align-self:end;padding:0;gap:16px}
 .identity strong{font-size:clamp(23px,2.4cqw,30px)}
 .identity small{font-size:17px}
 .avatar{width:68px;height:68px}
 .profile-actions{align-self:start;border-top:1px solid #d6e5df;padding-top:30px}
 .profile-footer{margin-top:0;padding-top:4px}
 .pass-layout:has(.profile-actions:empty) .identity{grid-row:1/3;align-self:center}
 .planwrap .foot{margin-top:0;padding:22px}
 .plan-layout{display:grid;grid-template-columns:1fr 1.17fr;align-items:center;gap:6cqw;margin:auto 0;padding:30px 0}
 .p-intro{text-align:left}
 .p-intro h2{font-size:clamp(30px,3.6cqw,44px)}
 .p-intro p{font-size:21px}
}
@media(prefers-reduced-motion:no-preference){.pass-layout,.plan-layout{animation:appear .24s ease-out both}@keyframes appear{from{opacity:0;transform:translateY(4px)}}}
.sponsor{filter:brightness(0);opacity:.60;width:136px}
@container magic (max-height:620px){
.profilewrap .pass-layout{margin-top:16px;margin-bottom:8px;gap:17px}
.plan-layout{margin:18px 0 8px;gap:16px}
}
#warning{background:#fff;position:fixed;top:0;inset-inline:0;z-index:35;container:magic/inline-size;padding-top:env(safe-area-inset-top,0px)}
.warning{min-height:40px}
.top{padding-top:calc(9px + env(safe-area-inset-top,0px))}
.foot a{display:grid;min-height:44px;place-items:center}.motion{min-height:44px;font-size:15px;margin:auto}.profile-actions:not(:empty){display:grid;gap:12px}
`+'</style><div id="warning"></div><dialog aria-labelledby="accountTitle"><div id="surface"></div></dialog>';
  const surface=ui.querySelector('#surface');
  const dialog=ui.querySelector('dialog');
  const warning=ui.querySelector('#warning');
  const icons={
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v3a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-3"/>',
    runner:'<path d="M1.5 9H5M1 12.5h2.5M7 10l2.8-3.1 4.1.9 2.4 4 4.7-.7M14 8l-3.6 6 4.9 1.9 1.6 5M10.4 14l-2.8 4.5-5 .3"/><circle cx="16.3" cy="4" r="1.9"/>',
    glow:'<rect x="5.5" y="2" width="13" height="20" rx="4"/><path d="M10.5 19h3M2 9v6m20-6v6M12 6c.4 3 1 4 3.5 5-2.5.7-3.1 1.7-3.5 4.5-.4-2.8-1-3.8-3.5-4.5C11 10 11.6 9 12 6Z" stroke-width="1.5"/>',
    picture:'<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M4 18l5-4 3 2 5-6 4 4"/>',
  "arrow": "<path d=\"M3 12h17m-7-7 7 7-7 7\"/>",
  "back": "<path d=\"M7.5 6 3 10.5 7.5 15M4 10.5h11.25q5 0 5 5.5v1.5\"/>",
  "user": "<circle cx=\"12\" cy=\"7.5\" r=\"4.25\"/><path d=\"M4.6 21a7.4 7.6 0 0 1 14.8 0\"/>",
  "cal": "<rect x=\"3\" y=\"5\" rx=\"3.3\" width=\"18\" height=\"16\"/><path d=\"M7.5 3v4m9-4v4M3 10h18m-13 4h1m3 0h1m3 0h.4M8 17.5h1m3 0h1\"/>",
  "logout": "<path d=\"M12 3.5H6a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h6M10 12h11m-4.5-4.5L21 12l-4.5 4.5\"/>",
  "check": "<path d=\"m5 12 4.5 4.5L19 7\" stroke-width=\"2.6\"/>",
  "clock": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 6.5V12l3.5 2\"/>",
  "refresh": "<path d=\"M20 5v5h-5M4 19v-5h5m-4.4-5a8 8 0 0 1 14.8 0m0 6a8 8 0 0 1-14.8 0\"/>",
  "admin": "<path d=\"M12 8.5c2-2 2.5-3 2.5-4.3A2.5 2.5 0 0 0 9.5 4c0 1.5.6 2.5 2.5 4.5Zm0 4c-4-5-5-4-7 0l-2 4c-2 4 2 6 5 3L16 10c1-.7 2-.3 3 2l2 4c2 4-2 6-5 3l-2-2\"/>",
  "seal": "<path fill=\"currentColor\" stroke=\"none\" d=\"M16 1C17.63 1 19.13 3.44 20.9 4.17C22.67 4.91 25.45 4.24 26.61 5.39C27.76 6.55 27.09 9.33 27.83 11.1C28.56 12.87 31 14.37 31 16C31 17.63 28.56 19.13 27.83 20.9C27.09 22.67 27.76 25.45 26.61 26.61C25.45 27.76 22.67 27.09 20.9 27.83C19.13 28.56 17.63 31 16 31C14.37 31 12.87 28.56 11.1 27.83C9.33 27.09 6.55 27.76 5.39 26.61C4.24 25.45 4.91 22.67 4.17 20.9C3.44 19.13 1 17.63 1 16C1 14.37 3.44 12.87 4.17 11.1C4.91 9.33 4.24 6.55 5.39 5.39C6.55 4.24 9.33 4.91 11.1 4.17C12.87 3.44 14.37 1 16 1Z\"/>"
};
  const icon=(name,cls='')=>'<svg aria-hidden="true" class="ico '+cls+'" viewBox="'+(name==='seal'?'0 0 32 32':'0 0 24 24')+'">'+icons[name]+'</svg>';
  const wa="<svg width=\"23\" height=\"23\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" aria-hidden=\"true\">\n              <path d=\"M4.1 16.9A9.4 9.4 0 1 1 7.3 20L2 21.6z\" stroke-linejoin=\"round\"/>\n              <path d=\"M8.2 7.6Q7 9 8.6 11.6q2.2 3.3 5.2 4.2 2 .6 2.8-1.6l-2.7-1.3-1.1 1A9 9 0 0 1 10 11l.9-1.1-1.1-2.5z\" fill=\"currentColor\" stroke-width=\"1\" stroke-linejoin=\"round\"/></svg>";
  const foot='<div class="foot"><a href="https://www.facebook.com/share/14aaeMyWJGw/" target="_blank" rel="noopener noreferrer"><img class="sponsor" src="/icons/mdesignstextlogo.png" width="132" height="35" alt="MiskatDesigns"></a></div>';
  const lines='<svg class="roadlines" aria-hidden="true" viewBox="0 0 240 180" preserveAspectRatio="none" fill="none" stroke="#78b8b2" stroke-width=".66">'+Array.from({length:28},(_,i)=>'<path d="M-20 '+(20+i*4)+'C 60 '+(-80+i*6)+' 105 '+(70+i*5)+' 270 '+(-100+i*9)+'"/>').join('')+'</svg>';
  let owner='', plan=null, timer=0, controller, view='', signature='', returning=false;
  const trigger=document.getElementById('profileBtn');
  const header=name=>'<header class="header"><div class="top"><button type="button" class="back" aria-label="Indietro">'+icon('back')+'</button><h1 id="accountTitle" tabindex="-1">'+name+'</h1></div></header>';
  const motion=()=>document.querySelector('#profilePanel .native-motion-toggle');
  function choice(name, symbol, label, bnLabel) {
    return '<button class="choice" type="button" role="switch" aria-checked="'+enabled(name)+'" data-preference="'+name+'">'+
      '<span class="symbol">'+icon(symbol)+'</span><span><strong>'+label+'</strong><small lang="bn">'+bnLabel+'</small></span>'+
      '<span class="track" aria-hidden="true"></span></button>';
  }
  function profile({display,admin,info,installLabel}){
    const {unknown,unlimited,expired,days}=info;
    const title=unlimited?(admin||'সীমাহীন'):unknown?'মেয়াদ যাচাই করুন':expired?'মেয়াদ শেষ':days===0?'আজই শেষ দিন':'<b>'+bn(days)+'</b> দিন বাকি';
    const detail=unlimited?icon('check')+'নির্দিষ্ট কোনো মেয়াদ নেই':unknown?'মেয়াদের তথ্য পাওয়া যায়নি':icon('cal')+(expired?'মেয়াদ শেষ হয়েছে':'মেয়াদ শেষ হবে')+' <b>'+info.date+'</b>';
    const state=unknown?'Da verificare':expired?'Scaduto':'Attivo';
    const action=unlimited?'':unknown?'<button class="primary" data-retry>'+icon('refresh')+' Riprova</button>':'<button class="primary renew" lang="bn">রিনিউ করুন'+icon('arrow')+'</button>';
    const install=installLabel?'<button type="button" class="install-app" aria-haspopup="dialog">'+icon('download')+installLabel+'</button>':'';
    return header('Profilo')+'<main class="paper"><div class="profilewrap"><div class="pass-layout">'+
      '<div class="identity"><div class="avatar">'+icon('seal','seal')+icon(admin?'admin':'user','person')+'</div><div><small>'+(unlimited&&admin?'Telefono':admin||'Studente')+'</small><strong>'+display+'</strong></div></div>'+
      '<div class="pass '+(expired||unknown?'expired':'')+'"><div class="pass-core"><div class="pass-art"></div>'+lines+
      '<div class="passtop"><span class="brand">Magic Book</span><span class="state">'+state+'</span></div>'+
      '<div class="leftcount '+(days>0?'':'phrase')+'" lang="'+(unlimited&&admin?'it':'bn')+'">'+title+'</div><div class="until" lang="bn">'+detail+'</div></div></div>'+
      '<div class="profile-actions">'+action+'<div class="choices" role="group" aria-label="Preferenze quiz">'+
      choice('animations','runner','Animazioni quiz','কুইজের অ্যানিমেশন')+
      choice('edgeGlow','glow','Edge Glow e suoni','স্ক্রিনের ধারে আলো ও শব্দ')+
      choice('images','picture','Evidenzia parole con immagini','ছবিযুক্ত শব্দ রঙিন দেখান')+
      '</div>'+install+(motion()?'<button class="motion"></button>':'')+'</div></div>'+
      '<footer class="profile-footer"><button type="button" class="logout" lang="en">'+icon('logout')+'Log out</button>'+foot+'</footer></div></main>';
  }
  let offerShown;
  function plans(){
    offerShown = window.MagicStarter?.offer();
    const banner = offerShown ? '<div class="starter-pitch" lang="bn"><small>LIMITED OFFER · '+offerShown.until+' পর্যন্ত</small><strong>'+offerShown.headline+'</strong><span>'+offerShown.details+'</span></div>' : '';
    return header('Rinnovo')+'<main class="paper"><div class="planwrap"><div class="plan-layout">'+
      '<div class="p-intro" lang="bn"><h2>প্যাকেজ বেছে নিন</h2><p>কত দিনের জন্য রিনিউ করতে চান?</p></div>'+
      '<div>'+banner+'<div class="plan-list">'+packages.map(p=>{
        const deal=offerShown?.plans.find(item=>item.baseDays===p.days);
        const shown=deal || p;
        return '<button class="plan'+(deal?' special':'')+'" data-plan="'+p.days+'" data-days="'+shown.days+'" aria-pressed="'+(p===plan)+'"><span lang="bn"><strong>'+shown.label+'</strong><small>'+p.bn+(deal?' · অফার':'')+'</small></span><b>'+shown.price+'</b><i class="radio">'+icon('check')+'</i></button>';
      }).join('')+
      '</div><p class="plan-notes" lang="bn" aria-live="polite">'+notes[packages.indexOf(plan)+1]+'</p><button class="primary p-cta" lang="bn" '+(plan?'':'disabled')+'>'+wa+'হোয়াটসঅ্যাপে লিখুন</button></div></div>'+foot+'</div></main>';
  }
  function syncMotion(){
    const button=surface.querySelector('.motion');
    if (!button || !motion()) return;
    button.textContent=motion().getAttribute('aria-pressed')==='true' ? 'Attiva movimento della Home' : 'Disattiva movimento della Home';
    button.setAttribute('aria-pressed',motion().getAttribute('aria-pressed'));
  }
  function paint(user,next){
    view=next==='plans' && Number.isInteger(user.info.days)?'plans':'profile';
    signature=JSON.stringify(user);
    surface.innerHTML=view==='plans'?plans():profile(user);
    syncMotion();
    if (!dialog.open) dialog.showModal();
    surface.querySelector('h1').focus({preventScroll:true});
  }
  function close(){
    controller?.abort();
    controller=null; plan=null; signature=view=''; returning=false;
    if(dialog.open) dialog.close();
    surface.replaceChildren();
    trigger?.setAttribute('aria-expanded','false');
    root.removeAttribute('data-member-profile-open');
  }
  function reset(){
    clearTimeout(timer);
    syncPreferences('');
    owner='';
    close();
    warning.replaceChildren();
    root.removeAttribute('data-member-warning');
  }
  function sync(){
    clearTimeout(timer);
    const user=account();
    if (!user || (owner && owner!==user.key)) {reset();return;}
    owner=user.key;
    syncPreferences(owner);
    const {days}=user.info;
    const enabled=main ? document.body.classList.contains('app-mode') && !document.body.classList.contains('guest-trial-mode') :
      !document.body.classList.contains('study-trial-mode');
    const show=enabled && days>=0 && days<=15;
    if (show && warning.firstElementChild?.dataset.days!==String(days)) {
      const label=days===0?'আজই আপনার মেয়াদ শেষ':'আপনার আর মাত্র <b>'+bn(days)+' দিন</b> বাকি';
      warning.innerHTML='<button data-days="'+days+'" class="warning '+(days<=2?'urgent':'')+'" lang="bn">'+icon('clock')+'<span>'+label+'</span><span class="act">রিনিউ '+icon('arrow')+'</span></button>';
    } else if(!show && warning.firstChild) warning.replaceChildren();
    if(show) root.dataset.memberWarning=main?'member':quiz?'quiz':'study';
    else root.removeAttribute('data-member-warning');
    if(dialog.open && signature!==JSON.stringify(user)) paint(user,view);
    // A local calendar update only, never a polling request.
    if(!document.hidden && Number.isInteger(days)) timer=setTimeout(sync,60000-Date.now()%60000+20);
  }

  function push(next) {
    const path=main && document.getElementById('home')?.matches(':not(.hidden)')?'/profilo':location.href;
    history.pushState({...history.state,memberProfile:next,profilePushed:true},'',path);
  }
  function open(direct=false){
    const user=account();
    if(!user || (owner && user.key!==owner) || dialog.open)return;
    owner=user.key;
    if (!main && !window.MagicStarter) {
      import('/starter-offer.js?v=2-january').catch(()=>{ /* The standard plans stay available offline. */ });
    }
    syncPreferences(owner);
    if(!direct) push('profile');
    else history.replaceState({...history.state,memberProfile:'profile',profilePushed:false},'',location.href);
    root.setAttribute('data-member-profile-open','');
    trigger?.setAttribute('aria-expanded','true');
    paint(user,'profile');
  }
  function back(){
    if(returning)return;
    if(history.state?.profilePushed){
      returning=true;
      history.back();
    } else {
      close();
      if(location.pathname==='/profilo') history.replaceState({screen:'home'},'', '/home');
    }
  }
  window.MagicBookPopup.registerHistoryLayer(event=>{
    const next=event.state?.memberProfile;
    if(!dialog.open && !next)return;
    const user=account();
    if(!user || user.key!==owner){reset();return;}
    returning=false;
    if(!next){close();return true;}
    root.setAttribute('data-member-profile-open','');
    trigger?.setAttribute('aria-expanded','true');
    paint(user,next);
    return true;
  });
  dialog.addEventListener('cancel',e=>{ e.preventDefault();back(); });
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  warning.addEventListener('click',()=>open());
  async function retry(button){
    if(controller)return;
    if(!main){location.assign('/profilo');return;}
    const task=controller=new AbortController();
    button.disabled=true;
    button.textContent='Verifica…';
    try {
      await window.ensureAccessToken({force:true,signal:task.signal});
      if(!task.signal.aborted)sync();
    } finally {
      if(controller===task)controller=null;
      if(button.isConnected){
        button.disabled=false;
        button.textContent='Dati non disponibili. Riprova';
      }
    }
  }
  dialog.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button || button.disabled || returning)return;
    const user=account();
    if(!user || user.key!==owner){reset();return;}
    if(button.matches('.back'))return back();
    if(button.matches('.install-app'))return window.MagicAppInstall?.open();
    if(button.matches('.logout')){
      reset();
      if(main)document.getElementById('logoutBtn').click();
      else {
        window.clearQuizSessionDataForLogout?.();
        for(const key of ['user_session','session','phone','loggedIn','accessToken','accessTokenExpiresAt','expiry','quizSessionToken','quizSessionTokenExpiresAt','renewPopupDailyState','renewPopupLastShown'])localStorage.removeItem(key);
        location.replace('/');
      }
      return;
    }
    if(button.matches('[data-preference]'))return togglePreference(button.dataset.preference);
    if(button.matches('.motion')){motion()?.click();syncMotion();return;}
    if(button.matches('[data-retry]'))return retry(button);
    if(!Number.isInteger(user.info.days)){paint(user,'profile');return;}
    if(button.matches('.renew')){push('plans');paint(user,'plans');return;}
    if(view==='plans' && offerShown!==window.MagicStarter?.offer()){
      plan=null;
      paint(user,'plans');return;
    }
    if(button.matches('.plan')){
      plan=packages.find(p=>p.days===Number(button.dataset.plan));
      surface.querySelectorAll('.plan').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
      surface.querySelector('.plan-notes').textContent=notes[packages.indexOf(plan)+1];
      surface.querySelector('.p-cta').disabled=false;
    } else if(button.matches('.p-cta') && plan){
      const url='https://wa.me/393663584525?text='+encodeURIComponent(draft(user.info,plan,offerShown));
      window.open(url,'_blank','noopener,noreferrer');
    }
  });

  window.MagicMemberProfile=Object.freeze({open,sync,reset,isOpen:()=>dialog.open});
  window.addEventListener('magicbook:starter-change',()=>{
    plan=null;
    const user=account();
    if(dialog.open && view==='plans' && user?.key===owner)paint(user,'plans');
  });
  window.addEventListener('storage',e=>{
    if(e.key===preferenceKey)syncPreferences(owner,true);
    if(!e.key || ['user_session','session','phone','loggedIn','expiry','accessToken'].includes(e.key))sync();
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){clearTimeout(timer);controller?.abort();}
    else sync();
  });
  window.addEventListener('pagehide',()=>{clearTimeout(timer);controller?.abort();});
  window.addEventListener('pageshow',event=>{
    sync();
    if(event.persisted && owner)syncPreferences(owner,true);
  });
  if(main)new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class']});
  sync();
})();
