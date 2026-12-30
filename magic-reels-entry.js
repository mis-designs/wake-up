// This entry belongs to the existing, master-only gallery bundle.
(() => {
  const home = document.getElementById('home');
  const pial = document.getElementById('webClassButton');
  const gallery = document.getElementById('videoGalleryEntry');
  const native = document.documentElement.classList.contains('android-webview');
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'magicReelsButton';
  button.setAttribute('aria-haspopup','dialog');
  button.innerHTML = '<span class="mr-home-copy"><strong>Magic Reels</strong><small lang="bn">অধ্যায়ভিত্তিক ভিডিও</small></span>' +
    '<span class="mr-stack" aria-hidden="true"><i></i><i></i><i></i><b><svg viewBox="0 0 24 24"><path d="M6 4Q6 2 8 3L21 11Q22.5 12 21 13L8 21Q6 22 6 20Z"/></svg></b></span>';
  const caption = '<span class="pial-bg" aria-hidden="true"></span><span class="mr-home-copy"><strong>Pial Sir Class</strong><small lang="bn">বাংলায় ক্লাস</small></span>';
  let owner, viewer, pending, sheet;
  function principal() {
    return window.AccountRole?.status(readStoredSession()?.accessToken)?.principal || '';
  }
  function sync() {
    const next = gallery.hidden ? '' : principal();
    if (owner !== next) { viewer?.reset(); owner = next; }
    if (!next || document.body.classList.contains('guest-trial-mode')) {
      home.querySelector('.mr-native')?.remove();
      button.remove();
      pial.classList.remove('mr-half');
      pial.querySelectorAll('.mr-home-copy,.pial-bg').forEach(n=>n.remove());
      return;
    }
    if (native) {
      const area = home.querySelector('.native-home');
      if (!area || area.contains(button)) return;
      const pair = document.createElement('nav');
      pair.className = 'mr-native';
      if (!area.querySelector('.vivid-video')) {
        const link = document.createElement('a');
        link.className = 'mr-half'; link.href = '/video'; link.innerHTML = caption;
        pair.append(link);
      }
      pair.append(button);
      area.append(pair);
    } else if (home.contains(pial)) {
      if (!pial.classList.contains('mr-half')) {
        pial.classList.add('mr-half');
        pial.insertAdjacentHTML('beforeend',caption);
      }
      if (pial.nextElementSibling !== button) pial.after(button);
    } else button.remove();
  }
  function styles() {
    if (!sheet) sheet = new Promise((resolve,reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet'; link.href = '/magic-reels.css?v=1';
      link.onload = resolve;
      link.onerror = () => { link.remove(); sheet = null; reject(Error('styles')); };
      document.head.append(link);
    });
    return sheet;
  }
  button.addEventListener('click',async () => {
    if (pending || !owner || owner !== principal()) return;
    const id = owner;
    pending = true;
    button.setAttribute('aria-busy','true');
    const label = button.querySelector('strong');
    label.textContent = 'Apertura…';
    try {
      [viewer] = await Promise.all([import('/magic-reels.mjs?v=1&lite=1'), styles()]);
      if (owner !== id || principal() !== id || !button.getClientRects().length || document.hidden) return;
      viewer.open(button,id,principal);
      label.textContent = 'Magic Reels';
    } catch { label.textContent = 'Riprova'; }
    finally {
      pending = false;
      button.removeAttribute('aria-busy');
      if (label.textContent === 'Apertura…') label.textContent = 'Magic Reels';
    }
  });
  const watch = new MutationObserver(sync);
  watch.observe(gallery,{attributes:true,attributeFilter:['hidden']});
  watch.observe(home,{childList:true,subtree:true});
  window.addEventListener('magicbook:logout',()=>{ owner = ''; viewer?.reset(); button.remove(); });
  window.addEventListener('pageshow',sync);
  window.addEventListener('storage',sync);
  sync();
})();
