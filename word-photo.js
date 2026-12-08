(() => {
  'use strict';
  const prefix = document.currentScript.dataset.product === 'books' ? 'allBooks.' : '';
  const cached = new Map(), pending = new Map(), displayed = new WeakMap();
  let scope = '', controller = new AbortController();
  function auth() {
    return Object.fromEntries(['phone','deviceId','accessToken'].map(key => [key,localStorage.getItem(prefix+key) || '']));
  }
  function reset() {
    controller.abort(); controller = new AbortController();
    cached.clear(); pending.clear(); scope = '';
  }
  window.addEventListener('pagehide', reset);
  window.addEventListener('storage', event => { if (!event.key || event.key === prefix+'accessToken') reset(); });
  async function read(fields, signal) {
    const identity = auth(), session = JSON.stringify(identity);
    if (session !== scope) { reset(); scope = session; }
    if (!identity.accessToken) throw new Error('photo_login_required');
    signal?.throwIfAborted();
    const key = JSON.stringify(fields), saved = cached.get(key);
    if (saved?.until > Date.now()) return saved.value;
    // Cancel viewer reads on close. Only unscoped gallery reads share a pending request.
    if (!signal && pending.has(key)) return pending.get(key);
    const signals = [controller.signal, AbortSignal.timeout(20000)];
    if (signal) signals.push(signal);
    const {version, ...payload} = fields;
    const request = fetch('/api/word-photo', {method:'POST', credentials:'same-origin', cache:'no-store',
      headers:{'Content-Type':'application/json'}, signal:AbortSignal.any(signals),
      body:JSON.stringify({...payload,...identity})}).then(async response => {
      if (!response.ok) throw new Error('photo_' + response.status);
      const value = fields.action === 'catalogue' ? (await response.json()).images : await response.blob();
      if (fields.action === 'photo' && value.type !== 'image/webp') throw new Error('photo_format');
      if (session !== JSON.stringify(auth()) || scope !== session) throw new Error('photo_session_changed');
      cached.set(key, {value,until:Date.now() + 60000});
      if (cached.size > 32) cached.delete(cached.keys().next().value);
      return value;
    }).finally(() => { if (pending.get(key) === request) pending.delete(key); });
    if (!signal) pending.set(key, request);
    return request;
  }
  function display(img, blob) {
    const url = URL.createObjectURL(blob);
    displayed.set(img, blob);
    // Keep the decoded picture in the element, retire the temporary URL immediately.
    const release = () => {
      URL.revokeObjectURL(url);
      img.removeEventListener('load', release); img.removeEventListener('error', release);
    };
    img.addEventListener('load', release); img.addEventListener('error', release);
    img.src = url;
  }
  window.WordPhotos = {read,display,displayed,reset};
})();
