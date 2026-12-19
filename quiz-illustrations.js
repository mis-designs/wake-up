// The photo service only returns names on entry. Fetch the protected file on demand.
(() => {
  "use strict";
  const el = id => document.getElementById(id);
  const dialog = el("quiz-media-dialog");
  const photo = el("quiz-media-image");
  const caption = el("quiz-media-caption");
  const normalize = value => String(value || "").normalize("NFKC").trim().toLocaleLowerCase("it-IT").replace(/\s+/g," ");
  // Same explicit singular/plural pairs as the AllBooks photo dictionary.
  const groups = [["auto parcheggiata","auto parcheggiate"],
    ["autocarro","autocarri"],
    ["autoveicolo","autoveicoli"],
    ["autovettura","autovetture"],
    ["bicicletta","biciclette"],
    ["ciclomotore","ciclomotori"],
    ["macchina agricola","macchine agricole"],
    ["macchina operatrice","macchine operatrici"],
    ["motociclo","motocicli"],
    ["motoveicolo","motoveicoli"],
    ["quadriciclo","quadricicli"],
    ["rimorchio","rimorchi"],
    ["veicolo a motore","veicoli a motore"],
    ["veicoli su rotaia","veicoli su rotaie"],
    ["veicolo","veicoli"],
    ["velocipede","velocipedi"],
    ["binario","Binari"],
    ["corsia","corsie"],
    ["corsia di accelerazione","corsie di accelerazione"],
    ["corsia di canalizzazione","corsie di canalizzazione"],
    ["corsia riservata","corsie riservate"],
    ["curva","curve"],
    ["curva stretta","curve strette"],
    ["distributore di carburante","distributori di carburante"],
    ["galleria","gallerie"],
    ["intersezione","intersezioni"],
    ["piazzola di sosta","piazzole di sosta","Piazzola Di Sosta"],
    ["strada","strade"],
    ["Strada Extraurbana","strade extraurbane"],
    ["strada extraurbana principale","strade extraurbane principali"],
    ["strada extraurbana secondaria","strade extraurbane secondarie"],
    ["strada urbana","strade urbane"],
    ["freccia direzionale","frecce direzionali"],
    ["luce","luci"],
    ["luce abbagliante","luci abbaglianti"],
    ["luce gialla lampeggiante","luci gialle lampeggianti"],
    ["pannello","Pannelli"],
    ["pannello distanziometrico","pannelli distanziometrici"],
    ["segnale","segnali"],
    ["segnale complementare","segnali complementari"],
    ["segnale di indicazione","segnali di indicazione"],
    ["segnale di obbligo","segnali di obbligo"],
    ["segnale di precedenza","segnali di precedenza"],
    ["segnale temporaneo","segnali temporanei"],
    ["semaforo","semafori"],
    ["bambino","Bambini"],
    ["organo di polizia","organi di polizia"],
    ["pedone","pedoni"],
    ["persona","persone"],
    ["cintura di sicurezza","cinture di sicurezza"],
    ["faro","fari"],
    ["freno","freni"],
    ["indicatore di direzione","indicatori di direzione"],
    ["pneumatico","pneumatici"],
    ["ruota","ruote"],
    ["specchietto retrovisore","specchietti retrovisori"],
    ["adesivo","Adesivi"],
    ["ostacolo","ostacoli"],
    ["manovra di sorpasso","manovre di sorpasso"],
    ["sosta","Sosta"]];
  let index, ticket = 0, pending, url, loading;
  function request(action, questionId, signal) {
    return fetch("/api/quiz", {
      method:"POST", cache:"no-store", signal,
      headers:{"Content-Type":"application/json","X-Quiz-Session":getQuizSessionToken()},
      body:JSON.stringify({action, phone:getQuizPhone(), deviceId:getQuizDeviceId(), questionId})
    });
  }
  async function load() {
    const controller = loading = new AbortController();
    const timeout = setTimeout(()=>controller.abort(), 9500);
    let images;
    try {
      const response = await request("quizPhotoIndex", undefined, controller.signal);
      if (!response.ok) throw Error("index_unavailable");
      ({images} = await response.json());
    } finally {
      clearTimeout(timeout);
      if (loading === controller) loading = null;
    }
    const names = new Map();
    for (const item of images) if (item.italian && item.id) names.set(normalize(item.italian), item);
    for (const group of groups) {
      const match = group.map(label => names.get(normalize(label))).find(Boolean);
      if (match) for (const label of group) if (!names.has(normalize(label))) names.set(normalize(label),match);
    }
    const terms = Array.from(names.keys()).filter(Boolean).sort((a,b)=>b.length-a.length)
      .map(term=>term.replace(/[.*+?^$|{}()[\]\\]/g,"\\$&").replace(/ /g,"\\s+"));
    const pattern = terms.length ? new RegExp("(?<![\\p{L}\\p{M}\\p{N}_])(?:"+terms.join("|")+")(?![\\p{L}\\p{M}\\p{N}_])","giu") : null;
    return {names,pattern};
  }
  function close() {
    pending?.abort();
    pending = null;
    if (dialog.open) dialog.close();
    photo.removeAttribute("src");
    if (url) URL.revokeObjectURL(url);
    url = null;
  }
  el("quiz-media-close").onclick = close;
  dialog.oncancel = close;
  dialog.onclick = event => { if (event.target === dialog) close(); };
  function release() {
    ++ticket;
    loading?.abort();
    index = null;
    close();
  }
  window.addEventListener("pagehide",release);
  window.addEventListener("magicbook:quiz-question-change",close);
  window.addEventListener("magicbook:quiz-help-close",close);
  window.addEventListener("magicbook:logout",release);
  async function show(item, trigger) {
    if (!item || !trigger.isConnected) return false;
    if (trigger.classList.contains("is-image-loading")) return true;
    close();
    stopAllAudio();
    const controller = pending = new AbortController();
    const timeout = setTimeout(()=>controller.abort(), 9000);
    trigger.classList.add("is-image-loading");
    try {
      const response = await request("quizPhoto", item.id, controller.signal);
      if (!response.ok || !response.headers.get("Content-Type")?.startsWith("image/")) throw Error("photo_missing");
      const data = await response.blob();
      if (pending !== controller || !trigger.isConnected) return true;
      photo.src = url = URL.createObjectURL(data);
      photo.alt = item.italian;
      await photo.decode();
      if (pending !== controller) return true;
      dialog.dataset.kind = "keyword";
      caption.replaceChildren();
      for (const [lang, text] of [["it",item.italian],["bn",item.bangla]]) {
        if (!text) continue;
        const label = document.createElement("span");
        label.lang = lang;
        label.textContent = text;
        caption.append(label);
      }
      caption.hidden = false;
      dialog.showModal();
      return true;
    } catch {
      if (pending !== controller) return true;
      close();
      return false;
    } finally {
      clearTimeout(timeout);
      trigger.classList.remove("is-image-loading");
    }
  }
  async function question(row) {
    const current = ++ticket;
    if (TRIAL_MODE || !getQuizSessionToken()) return;
    index ||= load().catch(() => null);
    const data = await index;
    if (!data?.pattern || current !== ticket || row.question_en) return;
    const target = el("question");
    const text = target.textContent;
    const fragment = document.createDocumentFragment();
    let offset = 0;
    for (const match of text.matchAll(data.pattern)) {
      const item = data.names.get(normalize(match[0]));
      if (!item) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "quiz-image-word";
      button.textContent = match[0];
      button.setAttribute("aria-haspopup","dialog");
      button.onclick = async event => {
        event.stopPropagation();
        if (!(await show(item,button))) showAudioUnavailableToast("Immagine non disponibile");
      };
      fragment.append(text.slice(offset,match.index),button);
      offset = match.index + match[0].length;
    }
    if (!offset) return;
    fragment.append(text.slice(offset));
    target.replaceChildren(fragment);
  }
  async function showWord(word, button) {
    const current = ticket;
    const data = await index;
    if (ticket !== current) return true;
    if (!data) return false;
    const match = [word.canonicalItalian,word.lemma,word.italian].map(term => data.names.get(normalize(term))).find(Boolean);
    return show(match,button);
  }
  window.QuizIllustrations = Object.freeze({question,showWord});
})();
