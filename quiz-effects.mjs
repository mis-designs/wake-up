// The server checks only the issued sentences. The browser uses exactly
// the same rule, independent of the answer, sign number or topic.
export function animalSceneFor(sentence) {
  const text = String(sentence || "").toLowerCase();
  if (/\banimali selvatici\b/.test(text)) return "deer";
  if (/\banimali domestici\b/.test(text) && !/\btrasporto\b/.test(text)) return "pasture";
  return "";
}

// On mobile the first unlock must happen during a real gesture, before
// the delayed animation. Keep one output per approved reader, idle between cues.
function momentOutput(signal, active, sceneFor) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio || !window.MagicAudioFocus?.tryBackground) return;
  let context, idle;
  function getOutput() {
    if (signal.aborted || document.hidden || !active() || window.MagicQuizPreferences?.enabled("animations") === false ||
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

// Each reader owns one revocable lifetime. Nothing here mounts a private
// panel, reads history or changes the permissions issued by the server.
export function bindEffects({ signal, expires, current, sceneFor }) {
  if (signal.aborted || !Number.isFinite(expires) || expires <= Date.now() || !current()) return;
  const life = new AbortController();
  const options = {signal:life.signal};
  let timer;
  function active() {
    return !signal.aborted && !life.signal.aborted && Date.now() < expires && current();
  }
  function stop() {
    clearTimeout(timer);
    life.abort();
    signal.removeEventListener('abort',stop);
  }
  function check() { if (!active()) stop(); }
  for (const name of ['storage','pageshow','focus']) window.addEventListener(name,check,options);
  document.addEventListener('visibilitychange',check,options);
  signal.addEventListener('abort',stop,{once:true});
  function expiry() {
    if (!active()) return stop();
    timer = setTimeout(expiry, Math.min(2147483647, Math.max(1,expires-Date.now()+10)));
  }
  expiry();
  const output = sceneFor ? momentOutput(life.signal, active, sceneFor) : undefined;
  return { active, signal:life.signal, sceneFor, output, stop };
}

export function startAnimals({signal, token, currentToken, identity, expires}) {
  const owner = identity();
  if (!owner || !token) return;
  return bindEffects({
    signal, expires, sceneFor: animalSceneFor,
    current: () => identity() === owner && currentToken() === token
  });
}
