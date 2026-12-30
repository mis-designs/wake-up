const doc = document;
const source = '/assets/group-x32.jpg?v=2a4cc8ab0159';
let loadedPoster;

// Reuse the same image for the expanded view and subsequent visits to the catalogue.
function showPoster(host, poster) {
  const preview = doc.createElement('button');
  preview.type = 'button';
  preview.className = 'offer-poster';
  preview.setAttribute('aria-haspopup', 'dialog');
  preview.append(poster);
  const viewer = doc.createElement('dialog');
  viewer.className = 'offer-viewer';
  viewer.setAttribute('aria-label', 'TMM Bangla Patente · X32');
  viewer.innerHTML = '<header><strong>TMM Bangla Patente · X32</strong><button type="button" aria-label="বন্ধ করুন">×</button></header><div><button type="button" aria-label="জুম" aria-pressed="false"></button></div>';
  const close = viewer.querySelector('header button');
  const viewport = viewer.querySelector('div');
  const zoom = viewport.firstElementChild;
  preview.onclick = () => {
    zoom.append(poster);
    zoom.setAttribute('aria-pressed', 'false');
    viewer.showModal();
    viewport.scrollTo(0, 0);
  };
  zoom.onclick = event => {
    const enlarge = zoom.getAttribute('aria-pressed') !== 'true';
    const rect = poster.getBoundingClientRect();
    const x = event.detail ? (event.clientX - rect.left) / rect.width : .5;
    const y = event.detail ? (event.clientY - rect.top) / rect.height : .5;
    zoom.setAttribute('aria-pressed', String(enlarge));
    viewport.scrollTo(x * poster.width - viewport.clientWidth / 2, y * poster.height - viewport.clientHeight / 2);
  };
  close.onclick = () => viewer.close();
  viewer.onclick = event => { if (event.target === viewer) viewer.close(); };
  viewer.onclose = () => { if (viewer.isConnected) preview.append(poster); };
  host.append(preview, viewer);
  return () => {
    if (viewer.open) viewer.close();
    viewer.remove();
    preview.remove();
    poster.remove();
  };
}

export function embed(host) {
  let disposed = false, cancelAttempt = () => {};
  function start(focusPending = false) {
    if (disposed) return;
    cancelAttempt();
    if (loadedPoster) {
      cancelAttempt = showPoster(host, loadedPoster);
      return;
    }
    const poster = doc.createElement('img');
    poster.width = 1055;
    poster.height = 1429;
    poster.alt = 'TMM Bangla Patente · X32 · ৩০ জানুয়ারি থেকে ক্লাস। Smart €89, Luxury €119, Premium €149, VIP €170। বড় করে দেখুন';
    poster.draggable = false;
    poster.oncontextmenu = event => event.preventDefault();
    const status = doc.createElement('div');
    status.className = 'offer-loading';
    status.setAttribute('role', 'status');
    status.tabIndex = -1;
    status.innerHTML = '<span class="magic-loading-indicator magic-loading-indicator--panel"><span class="magic-loading-indicator__media"><img class="magic-loading-indicator__image" src="/icons/compact-v1/loading_headlight.webp" alt=""></span><span>লোড হচ্ছে…</span></span>';
    const image = status.querySelector('img');
    image.addEventListener('error', () => {
      if (image.dataset.backup) image.hidden = true;
      else { image.dataset.backup = 'true'; image.src = '/icons/compact-v1/loading_backup.webp'; }
    });
    let active = true;
    const stop = () => {
      active = false;
      clearTimeout(timer);
      poster.onload = poster.onerror = null;
    };
    poster.onload = () => {
      if (!active || disposed) return;
      stop();
      const restore = doc.activeElement === status;
      status.remove();
      loadedPoster = poster;
      cancelAttempt = showPoster(host, poster);
      if (restore) host.querySelector('.offer-poster').focus();
    };
    const fail = message => {
      if (!active || disposed) return;
      stop();
      poster.removeAttribute('src');
      status.classList.add('offer-loading--error');
      const copy = doc.createElement('p');
      copy.textContent = message;
      const retry = doc.createElement('button');
      retry.type = 'button';
      retry.className = 'offer-retry';
      retry.textContent = 'আবার চেষ্টা করুন';
      retry.addEventListener('click', () => start(true), { once: true });
      status.replaceChildren(copy, retry);
    };
    const timer = setTimeout(() => fail('লোড হতে সময় লাগছে।'), 12000);
    poster.onerror = () => fail('ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।');
    host.append(status);
    if (focusPending) status.focus();
    cancelAttempt = () => {
      stop();
      poster.removeAttribute('src');
      status.remove();
    };
    poster.src = source;
  }
  start();
  return () => {
    disposed = true;
    cancelAttempt();
  };
}
