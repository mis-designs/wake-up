// Presentation only. The protected player still owns authorization, media, cuts and teardown.
let stylesheet;
function layout() {
  if (!stylesheet) stylesheet = new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/study-media.css?v=3';
    link.onload = resolve;
    link.onerror = () => { link.remove(); stylesheet = null; reject(new Error('media_styles')); };
    document.head.append(link);
  });
  return stylesheet;
}
const jumpArt = {
  back: '/icons/10_second_back.webp?v=760e94adcb60',
  skip: '/icons/10_second_forward.webp?v=eb7f5420a885'
};
const glyphs = {
  play:'M7 4v16l13-8z', pause:'M8 5v14M16 5v14',
  muted:'M11 4 5 9H2v6h3l6 5zM16 9l6 6M22 9l-6 6',
  sound:'M11 4 5 9H2v6h3l6 5zM15 8q4 4 0 8M18 5q7 7 0 14',
  enter:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  exit:'M9 4v5H4m11-5v5h5M9 20v-5H4m11 5v-5h5'
};
export function formatFilmTime(seconds) {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
}

// Don't offer a jump longer than half of the excerpt the learner can watch.
export function jumpSeconds(duration) {
  if (!Number.isFinite(duration) || duration < 10) return 0;
  return duration < 20 ? 5 : 10;
}

export async function mount(video, signal) {
  await layout();
  if (signal.aborted || !video.isConnected || video.closest('.mb-cinema')) return;
  const panel = video.parentElement;
  if (!panel.classList.contains('mb-film-slot')) return;
  const dialog = panel.parentElement;
  const management = dialog.querySelector('.quiz-video-management');
  const question = dialog.querySelector('.quiz-video-question');
  const title = dialog.querySelector('h2');
  const originalTitle = title.textContent;
  panel.className = 'mb-cinema';
  panel.insertAdjacentHTML('beforeend', `
    <div class="mb-film-controls" role="group" aria-label="Comandi video">
      <div class="mb-film-time">
        <time>0:00</time><input type="range" min="0" max="0" step="0.1" value="0" disabled aria-label="Posizione nel video"><time>0:00</time>
      </div>
      <div class="mb-film-keys">
        <button type="button" data-key="sound"></button>
        <button type="button" data-key="back" hidden></button>
        <button type="button" data-key="play"></button>
        <button type="button" data-key="skip" hidden></button>
        <button type="button" data-key="enter"></button>
      </div>
    </div>`);
  const bar = panel.querySelector('input');
  const [elapsed, total] = panel.querySelectorAll('time');
  const key = name => panel.querySelector('[data-key="' + name + '"]');
  const listen = (target, type, fn) => target.addEventListener(type, fn, {signal});
  let jump;
  function updateJumps(duration) {
    const seconds = jumpSeconds(duration);
    if (jump === seconds) return;
    jump = seconds;
    panel.classList.toggle('mb-film-short', !jump);
    for (const [name, direction] of [['back', 'Indietro'], ['skip', 'Avanti']]) {
      const button = key(name);
      button.hidden = !jump;
      if (!jump) continue;
      button.title = direction + ' di ' + jump + ' secondi';
      button.setAttribute('aria-label', button.title);
      const fallback = `<svg aria-hidden="true" viewBox="0 0 32 32">
        <path d="M10 7a11.8 11.8 0 1 1-5.6 8M10.8 1.8 10 7l5.3 1.1"/>
        <text x="16" y="21.4" text-anchor="middle">${jump}</text></svg>`;
      if (jump !== 10) {
        button.innerHTML = fallback;
        continue;
      }
      const image = new Image(36, 36);
      image.alt = '';
      image.draggable = false;
      image.onerror = () => {
        if (image.parentNode === button && !signal.aborted) button.innerHTML = fallback;
      };
      button.replaceChildren(image);
      image.src = jumpArt[name];
    }
  }
  const icon = (button, glyph, label) => {
    if (button.dataset.icon === glyph) return;
    button.dataset.icon = glyph;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + glyphs[glyph] + '"/></svg>';
  };
  function renderTime() {
    const end = Number.isFinite(video.duration) ? video.duration : 0;
    const time = Math.min(end, video.currentTime || 0);
    bar.disabled = !end;
    updateJumps(end);
    bar.max = String(end);
    bar.value = String(time);
    elapsed.textContent = formatFilmTime(time);
    total.textContent = formatFilmTime(end);
    bar.style.setProperty('--at', (end ? time / end * 100 : 0) + '%');
    bar.setAttribute('aria-valuetext', elapsed.textContent + ' di ' + total.textContent);
  }
  function refresh() {
    const playing = !video.paused && !video.ended;
    icon(key('play'), playing?'pause':'play', playing?'Pausa':video.ended?'Rivedi':'Riproduci');
    icon(key('sound'), video.muted?'muted':'sound',video.muted?'Attiva audio':'Disattiva audio');
    const full = document.fullscreenElement === panel;
    icon(key('enter'), full?'exit':'enter',full?'Riduci':'Schermo intero');
    key('enter').disabled = !document.fullscreenEnabled && !video.webkitEnterFullscreen;
    key('play').disabled = !video.getAttribute('src') || Boolean(video.error);
    panel.classList.toggle('mb-film-error', Boolean(video.error));
    const floating = !management?.childElementCount && (!video.hidden || !video.hasAttribute('src')) && !video.error;
    dialog.classList.toggle('mb-film-view', floating);
    const label = (floating && question?.textContent.trim()) || originalTitle;
    if (title.textContent !== label) title.textContent = label;
    if (video.videoWidth && video.videoHeight) {
      dialog.style.setProperty('--film-ratio', String(video.videoWidth / video.videoHeight));
    }
    panel.classList.toggle('mb-film-pending', !video.videoWidth || !video.videoHeight);
    // Data-saving browsers may wait for a gesture before even supplying metadata.
    panel.classList.toggle('mb-film-startable', video.paused && !key('play').disabled);
    if (!playing || !full) showControls();
    if (full && (video.ended || video.hidden || video.error)) document.exitFullscreen().catch(() => {});
    renderTime();
  }
  function seek(t) {
    if (Number.isFinite(video.duration)) video.currentTime = Math.max(0, Math.min(t, video.duration));
  }
  function play() {
    if (key('play').disabled) return;
    if (!video.paused) { video.pause(); return; }
    if (video.ended) seek(0);
    video.play().catch(refresh);
  }
  key('play').onclick = play;
  key('sound').onclick = () => { video.muted = !video.muted; };
  key('back').onclick = () => seek(video.currentTime - jump);
  key('skip').onclick = () => seek(video.currentTime + jump);
  key('enter').onclick = async () => {
    try {
      if (document.fullscreenElement === panel) await document.exitFullscreen();
      else if (document.fullscreenEnabled && panel.requestFullscreen) await panel.requestFullscreen();
      else video.webkitEnterFullscreen?.();
    } catch { refresh(); }
  };
  bar.oninput = () => seek(bar.valueAsNumber);
  bar.onkeydown = event => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const delta = jump ? 5 : 0.1;
    seek(video.currentTime + (event.key === 'ArrowLeft' ? -delta : delta));
  };
  let idle;
  function showControls() {
    clearTimeout(idle);
    panel.classList.remove('mb-film-idle');
    if (document.fullscreenElement === panel && !video.paused) {
      idle = setTimeout(() => panel.classList.add('mb-film-idle'), 2800);
    }
  }
  listen(panel,'pointermove',showControls);
  listen(panel,'focusin',showControls);
  listen(panel,'keydown',showControls);
  listen(panel,'click',showControls);
  listen(video,'click', () => { if (!panel.classList.contains('mb-film-idle')) play(); });
  listen(video,'timeupdate',renderTime);
  listen(document,'fullscreenchange', () => { refresh(); showControls(); });
  listen(video,'playing',showControls);
  for (const event of ['play','pause','volumechange','loadedmetadata','resize','durationchange','emptied','ended','error','loadstart']) listen(video,event,refresh);
  const observer = new MutationObserver(refresh);
  observer.observe(video, {attributes:true, attributeFilter:['src','hidden']});
  if (management) observer.observe(management, {childList:true});
  // Let translated titles wrap without pushing the bottom keys off a small screen.
  const headerSize = new ResizeObserver(([entry]) => {
    dialog.style.setProperty('--film-header', Math.ceil(entry.contentRect.height) + 'px');
  });
  headerSize.observe(title.parentElement);
  signal.addEventListener('abort', () => {
    clearTimeout(idle);
    headerSize.disconnect();
    observer.disconnect();
    if (document.fullscreenElement === panel) document.exitFullscreen().catch(() => {});
  }, {once:true});
  video.controls = false;
  dialog.classList.remove('mb-film-opening');
  refresh();
}
