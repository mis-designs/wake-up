const labels = { all: "Quiz Book", magic: "Magic Book", bank: "QuizBank" };
const cleanId = value => /^[\w-]{1,100}$/.test(String(value ?? "")) && !Object.hasOwn(Object.prototype, value);
const scope = identity => {
  let a = 2166136261, b = 5381;
  for (const c of identity) {
    a = Math.imul(a ^ c.charCodeAt(0), 16777619);
    b = Math.imul(b, 33) ^ c.charCodeAt(0);
  }
  return "mb.trail.1." + (a >>> 0).toString(36) + "." + (b >>> 0).toString(36) + ".";
};
const clock = seconds => Math.floor(seconds/60) + ":" + String(Math.floor(seconds%60)).padStart(2, "0");
const count = (n, total) => n + "/" + total;
const left = n => !n ? "Completato" : n === 1 ? "Ne manca 1" : "Ne mancano " + n;
const sectionName = (bank, ch) => (bank === "bank" ? "Scheda " : "Capitolo ") + String(ch).padStart(2, "0");
const titleOf = v => String(v || "").slice(0, 100);

function chapterStats(record, topic = "", total = 0) {
  const seen = new Set(), attempts = new Set(), positions = new Set();
  for (const [id, point] of Object.entries(record?.seen || {})) {
    if (!Array.isArray(point) || (topic && point[0] !== topic)) continue;
    seen.add(id);
    const position = point[topic ? 2 : 1];
    if (Number.isInteger(position)) positions.add(position);
  }
  for (const [id, key] of Object.entries(record?.attempts || {})) {
    if (!topic || key === topic || seen.has(id)) attempts.add(id);
  }
  let next = 1;
  while (positions.has(next)) next++;
  return { seen, next, positions, tried:attempts.size, total: total || (topic ? record?.places?.[topic]?.total : record?.total) || 0 };
}

function storeFor(identity, storage) {
  const key = scope(identity);
  const memory = new Map();
  let durable = !!storage;
  function read(name) {
    if (durable) {
      try {
        const raw = storage.getItem(key + name);
        if (!raw || raw.length > 200000) return {};
        const data = JSON.parse(raw);
        if (!data || typeof data !== "object" || Array.isArray(data)) return {};
        if (name.startsWith("last.") && (!cleanId(data.bank) || !Number.isInteger(data.n))) return {};
        return data;
      } catch { return {}; }
    }
    return memory.get(name) || {};
  }
  function write(name, value) {
    if (durable) {
      try { storage.setItem(key + name, JSON.stringify(value)); return; }
      catch { durable = false; }
    }
    memory.set(name, value);
  }
  const chapter = (bank, ch) => read(bank + "." + ch);
  function save(bank, ch, question, topic, position, place) {
    const id = String(question?.id ?? "");
    if (!Object.hasOwn(labels, bank) || !/^[1-9]\d?$/.test(ch) || !cleanId(id)) return;
    const r = chapter(bank, ch);
    const map = k => r[k] && typeof r[k] === "object" && !Array.isArray(r[k]) ? r[k] : (r[k] = {});
    const section = cleanId(topic) ? topic : "";
    if (place) {
      map("seen")[id] = [section, position, place.topic ? place.n : question.topicPosition];
      if (!place.topic) r.total = place.total;
      if (place.chapterTotal) r.total = place.chapterTotal;
      map("places")[place.topic || "chapter"] = place;
      r.latest = place;
    } else {
      const tried = map("attempts");
      if (Object.hasOwn(tried, id) && (!section || tried[id] === section)) return;
      tried[id] = section;
    }
    write(bank + "." + ch, r);
  }
  return { key, read, write, chapter, save, get durable() { return durable; } };
}
function connect(identity) {
  if (!identity) return null;
  let storage;
  try { storage = localStorage; } catch { /* tab only */ }
  return storeFor(identity, storage);
}
function el(tag, cls, text) {
  const n = document.createElement(tag);
  n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function glyph(shape) {
  const icon = el("span","mt-glyph");
  icon.setAttribute("aria-hidden","true");
  const paths = {
    open:"M6 18 18 6M6 6h12v12", tick:"m4 12 5 5L20 6", prev:"m15 6-6 6 6 6",
    next:"m9 6 6 6-6 6", back:"M3 9h11a6 6 0 0 1 0 12h-2M8 4 3 9l5 5",
    pages:"M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"
  };
  icon.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="' + paths[shape] + '"/></svg>';
  return icon;
}
// The cut lines follow the actual order. A skipped item leaves an opening.
function slices() {
  const cut = el("span","mt-slices");
  cut.setAttribute("aria-hidden","true");
  return cut;
}
function paint(node, done, total, positions) {
  const cut = node.querySelector(".mt-slices");
  node.classList.toggle("mt-complete", done === total && total > 0);
  if (!cut) return;
  if (!Number.isFinite(total) || total < 1 || total>86400) return;
  const size = Math.min(Math.ceil(total), 48);
  if (cut.children.length !== size) {
    cut.replaceChildren();
    for (let i=0;i<size;i++) {
      cut.append(el("i",""));
    }
  }
  let first = true;
  for (let i=0;i<size;i++) {
    const start = Math.floor(total*i/size), stop = Math.floor(total*(i+1)/size);
    let n = positions ? 0 : Math.max(0,Math.min(done,stop)-start);
    if (positions) for (let j=start;j<stop;j++) if (positions.has(j+1)) n++;
    const pct = Math.round(n*100/(stop-start));
    cut.children[i].style.setProperty("--lit",pct+"%");
    cut.children[i].classList.toggle("mt-here",first && pct < 100);
    if (pct < 100) first = false;
  }
}

function path(place) {
  const { bank, ch, topic, page } = place;
  if (!/^[1-9]\d?$/.test(ch)) return "";
  if (bank === "bank") return "/quizbank?scheda=" + ch;
  if (bank === "magic") return "/studia-quiz/capitolo-" + String(ch).padStart(2,"0");
  if (bank !== "all") return "";
  const p = new URLSearchParams({bank:"all",chapter:String(ch),read:"1"});
  if (cleanId(topic)) p.set("topic",topic);
  else if (Number.isInteger(page) && page > 1) p.set("page", String(page));
  return "/studia-quiz?" + p;
}
function jump(store, place) {
  const to = path(place);
  if (!to) return;
  try {
    sessionStorage.setItem(store.key + "jump", JSON.stringify({ ...place, at:Date.now() }));
  } catch { /* the page still opens */ }
  location.assign(window.MagicRoutes?.visit(to) || to);
}
function takeJump(store, bank, ch, topic, page) {
  try {
    const key = store.key + "jump";
    const place = JSON.parse(sessionStorage.getItem(key));
    sessionStorage.removeItem(key);
    if (place && place.bank === bank && place.ch === ch && place.topic === topic && place.page === page &&
        Date.now() - place.at < 120000 && Number.isInteger(place.n)) return place.n;
  } catch { /* optional bookmark */ }
  return 0;
}
function reader({store, bank, ch, topic, page, title, offset, total, chapterTotal, list, questions, current, clearSearch}) {
  if (!store || !questions.length || total <= 0) return;
  const life = new AbortController();
  const cards = [...list.querySelectorAll(".study-question-card")];
  const panel = el("div", "mt-reader");
  const text = el("div", "mt-line");
  const done = el("strong",""), missing = el("span","");
  const bar = el("div","mt-bar");
  const go = el("button","mt-go");
  const target = el("span","");
  const note = el("small","mt-note");
  const summary = document.querySelector(".topic-caption")?.lastElementChild;
  const miniSummary = summary && el("p","mt-compact");
  if (summary) summary.after(miniSummary);
  go.type = "button";
  go.append(target,glyph("open"));
  text.append(done,missing);
  bar.append(text,slices());
  panel.append(bar,go,note);
  const reader = list.closest("#study-reader");
  reader.querySelector(".study-reader-toolbar").before(panel);
  let next, last = 0, timer, frame, userScroll = false, anchor, anchorTimer;
  function releaseAnchor() {
    anchor?.disconnect();
    anchor = null;
    clearTimeout(anchorTimer);
  }
  function draw() {
    const r = store.chapter(bank,ch);
    const stats = chapterStats(r,topic,total);
    const full = offset === 0 && questions.length === total;
    const n = full ? questions.filter(q => stats.seen.has(String(q.id))).length : Math.min(total,stats.seen.size);
    const place = r.places?.[topic || "chapter"];
    last = place?.n || 0;
    next = full ? questions.findIndex(q => !stats.seen.has(String(q.id))) + 1 : stats.next;
    if (n === total) next = 0;
    paint(panel,n,total,stats.positions);
    done.textContent = count(n,total) + " viste";
    missing.textContent = n === total ? "Tutte viste" : left(total-n);
    target.textContent = !next ? "Rileggi" : !n ? "Inizia" : "Vai alla " + next;
    go.setAttribute("aria-label", !next ? "Rileggi dalla prima domanda" : "Vai alla prima domanda da vedere, numero " + next);
    const info = [];
    if (last) info.push("Ultima vista " + last);
    if (!last && stats.tried) info.push(stats.tried + " affrontate nei quiz");
    if (!store.durable) info.push("Solo in questa scheda");
    note.textContent = info.join(". ");
    note.hidden = !info.length;
    if (miniSummary) miniSummary.textContent = count(n,total) + " viste · " + (total-n) + " da vedere";
    for (let i=0; i<cards.length; i++) cards[i].classList.toggle("mt-seen",stats.seen.has(String(questions[i].id)));
  }
  function mark(card) {
    const i = Number(card.dataset.questionIndex);
    const q = questions[i];
    if (!q || !current() || document.hidden || !card.isConnected) return;
    if (last === offset+i+1 && card.classList.contains("mt-seen")) return;
    const place = { bank,ch,topic,page,n:offset+i+1,total,chapterTotal,title:titleOf(title),at:Date.now() };
    store.save(bank,ch,q,topic || q.topicId,topic ? q.chapterPosition : place.n,place);
    store.write("last." + bank,place);
    draw();
  }
  function visit(n) {
    if (!current()) return;
    releaseAnchor();
    userScroll=false;
    clearTimeout(timer);
    if (n <= offset || n > offset + questions.length) {
      jump(store,{bank,ch,topic,n,page:Math.ceil(n/25)});
      return;
    }
    clearSearch();
    const card = cards[n-offset-1];
    if (!card) return;
    card.tabIndex = -1;
    card.focus({preventScroll:true});
    const text = card.querySelector("button.study-question-text");
    if (text?.getAttribute("aria-expanded") === "false") text.click();
    mark(card);
    // The action row and topic artwork can resize after the first frame.
    const center = () => card.scrollIntoView({block:"center",behavior:"instant"});
    center();
    if (!window.ResizeObserver) return;
    anchor = new ResizeObserver(() => {
      if (document.hidden || document.activeElement!==card || userScroll || !current()) return releaseAnchor();
      const bounds = card.getBoundingClientRect();
      if (bounds.bottom > innerHeight || bounds.top < 0) center();
    });
    anchor.observe(reader);
    anchor.observe(list);
    anchorTimer = setTimeout(releaseAnchor,1500);
  }
  const opts = {signal:life.signal};
  window.addEventListener("pointerdown",releaseAnchor,{passive:true,...opts});
  go.addEventListener("click", () => visit(next || 1), opts);
  list.addEventListener("click", e => {
    const card = e.target.closest(".study-question-card");
    if (card) mark(card);
  }, {capture:true,...opts});
  // Reading by scrolling also works. A page load, fast swipe, background tab or
  // jump alone must never mark every card on the screen as studied.
  function settle() {
    clearTimeout(timer);
    if (!userScroll) return;
    timer = setTimeout(() => {
      if (document.hidden || Array.from(document.querySelectorAll("dialog[open],[aria-modal='true']")).some(node => node.getClientRects().length)) return;
      const center = document.elementFromPoint(innerWidth/2,innerHeight*.54);
      const card = center?.closest(".study-question-card");
      if (card && list.contains(card)) mark(card);
    },2200);
  }
  for (const event of ["touchmove","wheel"]) window.addEventListener(event,()=>{userScroll=true;},{passive:true,...opts});
  window.addEventListener("keydown",event=>{
    if (["PageDown","PageUp","ArrowUp","ArrowDown"," "].includes(event.key)) userScroll=true;
  },opts);
  window.addEventListener("scroll",settle,{passive:true,...opts});
  document.addEventListener("visibilitychange",() => clearTimeout(timer),opts);
  window.addEventListener("pageshow",draw,opts);
  window.addEventListener("storage",e => { if (e.key === store.key + bank + "." + ch && current()) draw(); },opts);
  draw();
  const requested = takeJump(store,bank,ch,topic,page);
  if (requested) frame = requestAnimationFrame(() => visit(requested));
  return () => {
    releaseAnchor(); clearTimeout(timer); cancelAnimationFrame(frame); life.abort();
    panel.remove();
    miniSummary?.remove();
  };
}

function recordQuiz(store, bank, sheet, q, topic, answers, index) {
  if (!store) return;
  const ch = Number(bank === "bank" ? sheet : q.chapter);
  store.save(bank,ch,q,topic);
  const steps = answers.flatMap((a,i)=>a.answer === 0 || a.answer === 1 ? [i+1] : []);
  store.write("quiz",{bank,ch,steps,done:steps.length,total:answers.length,n:index+1,at:Date.now()});
}

function openLog(store, trigger) {
  const modal = el("dialog","mt-log");
  modal.setAttribute("aria-label","Il tuo percorso");
  const header = el("header","");
  const close = el("button","mt-close","×");
  close.type = "button"; close.setAttribute("aria-label","Chiudi");
  close.onclick = () => modal.close();
  const intro = el("div","");
  intro.append(el("h2","","Il tuo percorso"),el("small","","Su questo dispositivo"));
  header.append(intro,close); modal.append(header);
  const recent = Object.keys(labels).map(k => store.read("last." + k));
  recent.push({...store.read("video"),type:"video"},{...store.read("quiz"),type:"quiz"});
  for (const p of recent.filter(p => p.at && Number.isFinite(p.total) && p.total>0).sort((a,b) => b.at-a.at)) {
    let label, detail, action, fn, n = p.done;
    if (p.type === "video") {
      label = "Video Class";
      detail = [clock(n) + " visti",clock(Math.ceil(p.total-n)) + " da vedere"];
      action = "Apri a " + clock(p.position);
      fn = () => {
        const to = "/studia-quiz?" + new URLSearchParams({view:"videos",group:p.group,lesson:p.id});
        location.assign(window.MagicRoutes?.visit(to) || to);
      };
    } else if (p.type === "quiz" && labels[p.bank]) {
      label = "Ultimo quiz · " + labels[p.bank];
      detail = [count(n,p.total) + " risposte", (p.total-n) + " in bianco"];
    } else if (labels[p.bank] && path(p)) {
      const stats = chapterStats(store.chapter(p.bank,p.ch),p.topic,p.total);
      const seen = Math.min(stats.positions.size,p.total);
      const index = seen === p.total ? p.n : stats.next;
      label = labels[p.bank];
      detail = [count(seen,p.total) + " viste",left(p.total-seen)];
      action = (seen===p.total?"Rivedi la ":"Vai alla ") + index;
      fn = () => jump(store,{...p,n:index,page:p.bank==="all" && !p.topic ? Math.ceil(index/25) : 1});
      n = seen;
    } else continue;
    const row = el(fn ? "button":"section","mt-log-row");
    if (fn) { row.type = "button"; row.onclick = fn; }
    row.append(el("small","",label));
    if (p.title) row.append(el("strong","",titleOf(p.title)));
    const summary = el("span","mt-summary");
    summary.append(...detail.map(t=>el("span","",t)));
    row.append(slices(),summary);
    if (action) row.append(el("b","",action + " ↗"));
    paint(row,n,p.total,Array.isArray(p.steps) ? new Set(p.steps) : null);
    modal.append(row);
  }
  if (modal.children.length === 1) {
    const row = el("a","mt-log-row");
    row.href = "/studia-quiz";
    row.append(el("strong","","Scegli da dove partire"),slices(),el("b","","Apri Studia quiz ↗"));
    modal.append(row);
  }
  document.body.append(modal);
  modal.showModal();
  const detach = window.MagicBookPopup?.mount(modal,{returnFocus:trigger,bodyClass:"mt-log-open",initialFocus:close,
    focusable:()=>modal.querySelectorAll("button:not([tabindex=\"-1\"]),a"),onDismiss:()=>modal.close()});
  modal.addEventListener("close",()=>{ if (detach) detach(); else { modal.remove(); trigger.focus(); } },{once:true});
}
// Overlay in the coordinates of the supplied 1080 x 1350 photo.
// The wheel and console stay together at every viewport width.
function dashboard() {
  const scene = el("span","driver-scene");
  scene.setAttribute("aria-hidden","true");
  scene.innerHTML = `<span class="driver-photo">
    <svg viewBox="0 0 1080 1350" focusable="false">
      <defs>
        <linearGradient id="driver-glass" x1="0" x2="0.8" y1="0" y2="1">
          <stop stop-color="#fcfefe"/><stop offset="0.59" stop-color="#d8e9eb"/><stop offset="1" stop-color="#afc7d2"/>
        </linearGradient>
      </defs>
      <path d="M682 567 926 590 861 823 643 728Z" fill="url(#driver-glass)"/>
      <path d="M682 567 926 590 905 666 654 681Z" fill="#fff" opacity=".32"/>
      <g transform="translate(781 681) rotate(13) skewX(-2)">
        <path d="M-46 46a65 65 0 1 1 92 0" fill="none" stroke="#c3dada" stroke-width="10" stroke-linecap="round"/>
        <path class="driver-sweep" d="M-46 46a65 65 0 1 1 92 0" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round" pathLength="100"/>
        <text text-anchor="middle" fill="#123b41" y="12" font-size="39" font-weight="650"></text>
        <path d="M-106 0h19M-101 8h14M-98 16h11M87 0h19M87 8h14M87 16h11" stroke="#75a49f" stroke-width="3"/>
      </g>
    </svg></span>`;
  return scene;
}
function driverView(identity, store) {
  const native = document.documentElement.classList.contains("android-webview");
  const host = document.querySelector(native ? "#home .native-home" : "#home .member-home");
  if (!host) return;
  host.querySelector(".driver-view")?.remove();
  if (!store) return;
  const view = el("section","driver-view");
  view.setAttribute("aria-label","Posto di guida");
  const display = el("button","driver-resume");
  display.type = "button";
  const scene = dashboard();
  const line = el("span","driver-text");
  const last = Object.keys(labels).map(k=>store.read("last."+k)).filter(p=>
    p && p.at && Object.hasOwn(labels,p.bank) && path(p) && Number.isInteger(p.total) &&
    p.total>0 && p.total<=10000 && Number.isInteger(p.n) && p.n>0 && p.n<=p.total
  ).sort((a,b)=>b.at-a.at)[0];
  let percent = 0;
  if (last) {
    const stats = chapterStats(store.chapter(last.bank,last.ch),last.topic,last.total);
    const done = Math.min(stats.positions.size,last.total);
    const index = done===last.total ? last.n : stats.next;
    const verb = done===last.total ? "Rivedi" : "Riprendi";
    percent = done===last.total ? 100 : Math.min(99,Math.round(done/last.total*100));
    const title = titleOf(last.title) || sectionName(last.bank,last.ch);
    line.append(el("small","",labels[last.bank]+" · "+sectionName(last.bank,last.ch)),
      el("strong","",title),el("span","driver-detail",done+" di "+last.total+" viste"),
      el("span","driver-action",verb+" dalla "+index));
    display.setAttribute("aria-label",title+". "+done+" di "+last.total+" viste. "+verb+" dalla domanda "+index);
    display.onclick=()=>{
      const id=identity();
      if (id && scope(id)===store.key) jump(store,{...last,n:index,page:last.bank==="all" && !last.topic ? Math.ceil(index/25):1});
    };
  } else {
    line.append(el("small","","Quiz Book"),el("strong","","Scegli un capitolo"),el("span","driver-action","Inizia a studiare"));
    display.onclick=()=>location.assign(window.MagicRoutes?.visit("/studia-quiz?bank=all") || "/studia-quiz?bank=all");
  }
  scene.querySelector("text").textContent=last ? percent+"%" : "VIA";
  scene.querySelector(".driver-sweep").setAttribute("stroke-dasharray",percent+" 100");
  display.append(scene,line,glyph("next"));
  view.append(display);
  if (native && host.querySelector("#nativeHomeTitle")) host.querySelector("#nativeHomeTitle").after(view);
  else host.prepend(view);
}
function home(identity) {
  const header = document.documentElement.classList.contains("android-webview") ? document.body : document.getElementById("appHeader");
  if (!header) return;
  header.querySelector(".mt-entry")?.remove();
  const store = connect(identity());
  driverView(identity,store);
  if (!store) return;
  const entry = el("button","mt-entry");
  entry.type = "button"; entry.setAttribute("aria-label","Il tuo percorso · Riprendi lo studio");
  entry.append(glyph("pages"),el("strong","","Percorso"));
  entry.onclick = () => {
    if (identity() && scope(identity()) === store.key) openLog(store,entry);
  };
  header.append(entry);
}


// Both readers use the displayed sentence alone. Never inspect a solution,
// image number or chapter to identify an unnamed sign for the learner.
export function sceneFor(sentence) {
  const text = String(sentence || "").toLowerCase();
  if (/\banimali selvatici\b/.test(text)) return "deer";
  if (/\banimali domestici\b/.test(text) && !/\btrasporto\b/.test(text)) return "pasture";
  if (/\b(?:tram|tramvai|tra[mn]viari[aeo]?)\b/.test(text)) return "tram";
  const conditions = text.replace(/\b(?:catene da neve|privi di neve|senza neve|non innevat[aeio])\b/g,"");
  if (/\b(?:nevica|nevicat[ae]|innevat[aeio]|neve)\b/.test(conditions)) return "snow";
  if (/\b(?:pioggia|piogge|piove|piovendo|piovos[aeio]|piovesse|piovere)\b/.test(text)
      && !/\b(?:piogge acide|senza pioggia|non piove)\b/.test(text)) return "rain";
  if (/\bvento\b/.test(text)) return "wind";
  if (/\bsorpass(?:[oi]|a(?:re|rlo|rla|rli|rle|ndo|no|t[aeio])?)\b/.test(text)) return "overtake";
  return "";
}

// On mobile the first unlock must happen during a real gesture, before
// the delayed animation. Keep one output per approved reader, idle between cues.
function momentOutput(signal, active) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio || !window.MagicAudioFocus?.tryBackground) return;
  let context, idle;
  function getOutput() {
    if (signal.aborted || document.hidden || !active() ||
        matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    try {
      if (!context || context.state === "closed") context = new Audio();
      if (context.state !== "running") context.resume().catch(()=>{});
      clearTimeout(idle);
      idle = setTimeout(()=>context.suspend().catch(()=>{}),4500);
      return context;
    } catch { /* Playback is optional, including on locked mobile browsers. */ }
  }
  window.addEventListener("click", event=>{
    if (!event.isTrusted || context?.state === "running") return;
    const target = event.target;
    if (target.closest?.("#mode-final-btn,#mode-immediate-btn,#prev-btn,#next-btn,.progress-dot") ||
        (target.closest?.(".study-question-text") && sceneFor(target.closest(".study-question-card")?.dataset.search))) {
      getOutput();
    }
  },{capture:true,signal});
  signal.addEventListener("abort",()=>{
    clearTimeout(idle);
    // Let an in-flight release finish before closing the output.
    if (context) setTimeout(()=>context.close().catch(()=>{}),320);
  },{once:true});
  return getOutput;
}

// Only called for successful, private responses. Home never accepts a
// quizMoments grant. Only masterDrive may mount panels or connect history.
// The role reader is a local revocation check, never the source of the grant.
async function activate({ approval, quizMoments, token, currentToken, identity, signal, mount, moments }) {
  const master = approval === true;
  if (signal.aborted || (!master && !(moments && quizMoments === true))) return;
  if (!window.AccountRole) await import("/account-role.js?v=3-study-admin");
  const owner = window.AccountRole.status(token);
  const principal = master ? "principal" : "studyPrincipal";
  if (!owner[principal] || (master && !owner.master)) return;
  const [phone,device] = JSON.parse(owner[principal]);
  const key = phone + ":" + device;
  const life = new AbortController();
  const options = {signal:life.signal};
  const link = master ? document.createElement('link') : null;
  let timer, dispose;
  function active() {
    if (signal.aborted || life.signal.aborted || identity() !== key) return false;
    const role = window.AccountRole.status(currentToken());
    return Date.now() < owner.expires && role[principal] === owner[principal] && (!master || role.master);
  }
  function stop() {
    if (life.signal.aborted) return;
    clearTimeout(timer);
    life.abort();
    signal.removeEventListener('abort',stop);
    link?.remove();
    dispose?.();
  }
  if (!active()) return;
  function check() { if (!active()) stop(); }
  for (const name of ['storage','pageshow','focus']) window.addEventListener(name,check,options);
  document.addEventListener('visibilitychange',check,options);
  signal.addEventListener('abort',stop,{once:true});
  function expiry() {
    if (!active()) return stop();
    timer = setTimeout(expiry, Math.min(2147483647, Math.max(1,owner.expires-Date.now()+10)));
  }
  expiry();
  const access = { active, signal: life.signal, sceneFor, output:moments ? momentOutput(life.signal,active) : undefined };
  if (!master) return access;
  link.rel='stylesheet';
  link.href='/master-drive.css?v=1';
  link.media='not all';
  link.onerror=stop;
  link.onload=()=>{
    if (!active()) return stop();
    link.media='all';
    try { dispose=mount(connect(key),active); } catch { stop(); }
  };
  document.head.append(link);
  return access;
}

export function startHome(options) {
  return activate({...options,moments:false,mount(store,active) {
    home(()=>active() ? options.identity() : '');
    return ()=>{
      document.querySelectorAll('.driver-view,.mt-entry').forEach(el=>el.remove());
      document.querySelector('dialog.mt-log[open]')?.close();
    };
  }});
}

export function startReader(options, details) {
  return activate({...options,moments:true,mount:(store,active)=>reader({...details,store,current:active})});
}

export function startQuiz(options, install) {
  return activate({...options,moments:true,mount(store,active) {
    let restore;
    const controls = {
      answer(...items) {
        try {
          if (active()) recordQuiz(store,...items);
        } catch { /* Local history must never interrupt an answer. */ }
      },
      result(original,totals) {
        if (!active() || !original.isConnected) return;
        const panel = el('section','');
        panel.id=original.id;
        panel.setAttribute('aria-label','Riepilogo del quiz');
        for (const [style,rows] of [
          ['drive-totals',[['Corrette',totals.correct],['In bianco',totals.blank],['Sbagliate',totals.wrong]]],
          ['drive-details',[['Punteggio',totals.score],['Minimo richiesto',totals.target],['Tempo impiegato',totals.time]]]
        ]) {
          const list=el('dl',style);
          for (const [title,value] of rows) {
            const item=el('div','');
            item.append(el('dt','',title),el('dd','',value));
            list.append(item);
          }
          panel.append(list);
        }
        original.replaceWith(panel);
        restore=()=>panel.replaceWith(original);
      }
    };
    install(controls);
    return ()=>{install(null);restore?.();};
  }});
}
