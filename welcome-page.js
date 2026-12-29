// Presentation only: existing public routing, authentication and package actions stay in script.js.
const landing = document.getElementById('landing');
const bookInfo = document.getElementById('welcomeBookInfo');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const contrast = matchMedia('(forced-colors: active)');
let pageHidden = false;

function syncMotion() {
  const disabled = reduced.matches || contrast.matches || document.documentElement.dataset.nativeMotionPaused === 'true';
  if (pageHidden || landing.classList.contains('hidden')) bookInfo.close();
  const running = !disabled && !bookInfo.open && !pageHidden && !document.hidden && !landing.classList.contains('hidden');
  landing.dataset.motion = running ? 'running' : 'paused';
}

reduced.addEventListener('change', syncMotion);
contrast.addEventListener('change', syncMotion);
document.addEventListener('visibilitychange', syncMotion);
window.addEventListener('pagehide', () => { pageHidden = true; syncMotion(); });
window.addEventListener('pageshow', () => { pageHidden = false; syncMotion(); });
new MutationObserver(syncMotion).observe(landing, { attributes: true, attributeFilter: ['class'] });
new MutationObserver(syncMotion).observe(document.documentElement, { attributes: true, attributeFilter: ['data-native-motion-paused'] });

const descriptions = {
  success: [
    'Ripassa segnali, regole e parole della patente in 18 capitoli con immagini e spiegazioni in bengalese.',
    '১৮টি অধ্যায়ে ছবি ও বাংলা ব্যাখ্যার সাহায্যে রাস্তার সংকেত, নিয়ম আর পরীক্ষার শব্দগুলো শিখুন।'
  ],
  quiz: [
    'Allenati con oltre 7.000 domande. Scegli un capitolo o fai un quiz misto per simulare l’esame.',
    '৭,০০০টিরও বেশি প্রশ্ন দিয়ে অনুশীলন করুন। একটি অধ্যায় বেছে নিন অথবা সব অধ্যায় মিলিয়ে মডেল পরীক্ষা দিন।'
  ],
  magic: [
    'Ripassa 786 quiz scelti tra le domande più importanti e quelle in cui si sbaglia più spesso.',
    'পরীক্ষার গুরুত্বপূর্ণ প্রশ্ন আর যেসব প্রশ্নে বেশি ভুল হয়, সেগুলো থেকে বাছাই করা ৭৮৬টি কুইজ অনুশীলন করুন।'
  ]
};
const detail = bookInfo.querySelector('.welcome-book-detail');
for (const cover of landing.querySelectorAll('.welcome-cover')) {
  const book = cover.querySelector('img');
  function bookFallback() {
    book.hidden = true;
    cover.querySelector('.welcome-book-fallback').hidden = false;
  }
  book.addEventListener('error', bookFallback, { once: true });
  if (book.complete && !book.naturalWidth) bookFallback();

  cover.addEventListener('click', () => {
    const key = cover.dataset.book;
    const [it, bn] = descriptions[key];
    detail.dataset.book = key;
    detail.replaceChildren();
    if (book.naturalWidth) {
      const art = book.cloneNode();
      art.removeAttribute('id');
      detail.append(art);
    }
    document.getElementById('welcomeBookName').textContent = book.alt;
    document.getElementById('welcomeBookItalian').textContent = it;
    document.getElementById('welcomeBookBangla').textContent = bn;
    bookInfo.showModal();
    syncMotion();
  });
}
bookInfo.querySelector('.welcome-book-close').addEventListener('click', () => bookInfo.close());
bookInfo.addEventListener('close', syncMotion);

// Native links retain new-tab/copy-link semantics; no delayed routing or extra requests.
document.addEventListener('click', event => {
  const link = event.target.closest?.('a[data-public-route]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const navigate = { welcome: window.showLandingScreen, login: window.showLoginScreen, join: window.showJoinScreen }[link.dataset.publicRoute];
  if (!navigate) return;
  event.preventDefault();
  navigate();
  window.scrollTo({ top: 0, behavior: 'instant' });
});

// Shared public-route focus also covers existing package Back and browser history.
// Never autofocus the phone field (and unexpectedly summon a mobile keyboard).
for (const [id, headingId] of [['landing', 'welcomeTitle'], ['login', 'loginTitle'], ['join', 'joinPackagesTitle']]) {
  const screen = document.getElementById(id);
  // During a route change the loading layer still hides the new heading.
  const isReady = () => !screen.classList.contains('hidden') && !document.documentElement.hasAttribute('data-mb-loading');
  let visible = isReady();
  const observer = new MutationObserver(() => {
    const next = isReady();
    if (next && !visible) {
      const heading = document.getElementById(headingId);
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    visible = next;
  });
  observer.observe(screen, { attributes: true, attributeFilter: ['class'] });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mb-loading'] });
}
syncMotion();

// Choosing a duration updates the plan description. Contact requires a separate tap.
const planChoices = [...document.querySelectorAll('#join .plan-choice')];
for (const choice of planChoices) {
  choice.addEventListener('click', () => {
    window.MagicStarter?.refresh();
    const next = choice.getAttribute('aria-pressed') === 'true' ? null : choice;
    window.selectPackage(next);
  });
}
document.querySelector('#join .pial-message')?.addEventListener('click', () => {
  const selected = planChoices.find(choice => choice.getAttribute('aria-pressed') === 'true');
  if (selected?.hasAttribute('data-offer') && !window.MagicStarter?.active()) {
    window.MagicStarter?.refresh();
    return;
  }
  window.openJoinWhatsApp(selected?.querySelector('b').textContent, selected?.dataset.days);
});

// The catalogue only runs while the visitor explicitly keeps this section open.
const plans = document.querySelector('#join .plans-more');
const offers = document.getElementById('joinOfferHost');
let stopOffers;
let offerVisit = 0;
async function syncCatalogue() {
  const visit = ++offerVisit;
  if (!plans.open || document.hidden || plans.closest('.hidden')) {
    stopOffers?.();
    stopOffers = null;
    offers.replaceChildren();
    return;
  }
  if (stopOffers) return;
  offers.textContent = 'লোড হচ্ছে…';
  try {
    const { embed } = await import('./join-offer.js?v=2-x32');
    if (visit !== offerVisit) return;
    offers.replaceChildren();
    stopOffers = embed(offers);
  } catch {
    if (visit !== offerVisit) return;
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'আবার চেষ্টা করুন';
    retry.addEventListener('click', syncCatalogue, {once:true});
    offers.replaceChildren(retry);
  }
}
function closeCatalogue() {
  plans.open = false;
  syncCatalogue();
}
plans.addEventListener('toggle', syncCatalogue);
document.addEventListener('visibilitychange', () => { if (document.hidden && plans.open) closeCatalogue(); });
window.addEventListener('pagehide', closeCatalogue);
new MutationObserver(closeCatalogue).observe(document.getElementById('join'), {attributes:true, attributeFilter:['class']});

// A captioned walkthrough of the controls. Demonstration labels only, no student data.
const guide = document.getElementById('bookGuide');
const startGuide = document.getElementById('openBookGuide');
const guideButton = name => guide.querySelector('[data-guide="' + name + '"]');
const scenes = [
  ['ফোন নম্বর দিয়ে প্রবেশ', 'প্যাকেজ নেওয়ার সময় যে নম্বরটি দিয়েছেন, সেটি লিখে Continua চাপুন।', 'Numero di telefono', 'Continua'],
  ['বই খুলুন', 'আমাদের চারটি বইয়ের অনলাইন সংস্করণ আছে। আপনার প্যাকেজে যে বইটি আছে, তার মলাটে চাপুন।', 'বই পড়ুন', 'Magic Book'],
  ['বাছাই করা কুইজ', 'Studia i quiz থেকে Magic Book বেছে নিন। ৭৮৬টি বাছাই করা কুইজ পড়তে অধ্যায়ের ছবিতে চাপুন।', 'Magic Book', '02   Segnali di pericolo'],
  ['বিষয় ধরে পড়ুন', 'All Quiz-এ অধ্যায় খুলুন। সব প্রশ্নের জন্য Tutto il capitolo চাপুন। আলাদা করে পড়তে একটি বিষয় বাছুন।', 'All Quiz', 'Tutto il capitolo'],
  ['শব্দ চিনুন', 'বাল্বে চাপলে বারবার আসা শব্দের বাংলা অর্থ পাবেন। Vero ও Falso দেখায় কতটি প্রশ্নে কোন উত্তর ছিল।', 'Parole ricorrenti', 'Strada     রাস্তা'],
  ['ভিডিও দেখুন', 'যে বিষয়ে ভিডিও আছে সেখানে Guarda video চাপুন। বন্ধ করলে আবার পড়ায় ফিরে আসবেন।', 'Banchina', '▶   Guarda video'],
  ['নিজে কুইজ দিন', 'এক বা একাধিক বিষয়ের পাশে টিক দিন। Avvia quiz চাপুন। পড়ার সময়ও Fai il quiz থেকে শুরু করতে পারেন।', '✓  Dosso       ✓  Cunetta', 'Avvia quiz'],
  ['প্রশ্ন বুঝে নিন', 'বাংলা চাপলে প্রশ্নের নিচে অনুবাদ খুলবে। স্পিকার চাপলে প্রশ্নটি শুনতে পাবেন।', 'Italiano', 'বাংলা'],
  ['উত্তর দিন', 'বাক্যটি সঠিক মনে হলে VERO, ভুল মনে হলে FALSO চাপুন। পরের প্রশ্নে যেতে ডান দিকের তির চাপুন।', 'VERO    /    FALSO', 'Avanti   →'],
  ['ভুলগুলো আবার দেখুন', 'শেষে ফলাফল দেখুন। একই প্রশ্ন আবার করতে Rifai scheda চাপুন। হোমে Errori থেকে ভুলগুলোও দেখতে পারবেন।', 'Errori', 'Rifai scheda'],
  ['কোন প্যাকেজ নেবেন?', 'প্যাকেজের মেয়াদ ও দাম দেখতে নিচে চাপুন। কোনো প্রশ্ন থাকলে পিয়াল স্যারকে হোয়াটসঅ্যাপে লিখুন।', 'Pial Sir WhatsApp', 'প্যাকেজ দেখুন']
];
let step = 0;
const timeline = guide.querySelector('.guide-timeline');
const stage = guide.querySelector('.guide-scene');
const digit = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const manual = () => reduced.matches || contrast.matches || document.hidden;
function guidePlay(on) {
  guide.dataset.playing = String(on);
  const last = step === scenes.length - 1;
  guideButton('play').setAttribute('aria-label', last ? 'আবার দেখুন' : on ? 'থামান' : 'চালান');
}
function showScene(index) {
  step = Math.min(scenes.length - 1, Math.max(0, index));
  const [title, caption, context, target] = scenes[step];
  const last = step === scenes.length - 1;
  const demo = document.createElement('div');
  demo.className = 'guide-demo';
  demo.dataset.frame = String(step);
  const label = document.createElement('span');
  label.textContent = context;
  const action = document.createElement(last ? 'button' : 'strong');
  action.textContent = target;
  if (last) {
    action.type = 'button';
    action.addEventListener('click', () => { guide.close(); window.showJoinScreen(); });
  } else {
    demo.setAttribute('aria-hidden', 'true');
  }
  demo.append(label, action);
  const heading = document.createElement('h2');
  heading.textContent = title;
  const description = document.createElement('p');
  description.textContent = caption;
  stage.replaceChildren(demo, heading, description);
  guide.querySelector('.guide-step').textContent = digit(step + 1) + ' / ' + digit(scenes.length);
  guideButton('previous').disabled = step === 0;
  guideButton('next').disabled = last;
  guidePlay(!last && guide.dataset.playing === 'true');
  timeline.replaceChildren(...scenes.map((_, i) => {
    const bar = document.createElement('i');
    if (i < step || last) bar.className = 'done';
    if (i === step && !last) bar.className = 'now';
    return bar;
  }));
}
timeline.addEventListener('animationend', event => {
  if (event.animationName === 'guide-progress' && guide.open && guide.dataset.playing === 'true' && !document.hidden) showScene(step + 1);
});
startGuide.hidden = false;
startGuide.addEventListener('click', () => {
  if (guide.open) return;
  guidePlay(!manual());
  showScene(0);
  guide.showModal();
});
guideButton('close').addEventListener('click', () => guide.close());
guideButton('previous').addEventListener('click', () => showScene(step - 1));
guideButton('next').addEventListener('click', () => showScene(step + 1));
guideButton('play').addEventListener('click', () => {
  if (step === scenes.length - 1) {
    guidePlay(!manual());
    showScene(0);
  } else guidePlay(guide.dataset.playing !== 'true');
});
function pauseGuide() { if (guide.open) guidePlay(false); }
function closeGuide() { if (guide.open) guide.close(); }
guide.addEventListener('close', () => {
  if (guide.open) return;
  guidePlay(false);
  stage.replaceChildren();
  timeline.replaceChildren();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGuide(); });
reduced.addEventListener('change', pauseGuide);
window.addEventListener('pagehide', closeGuide);
new MutationObserver(closeGuide).observe(document.getElementById('login'),{attributes:true,attributeFilter:['class']});
