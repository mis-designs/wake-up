const doc = document;
const source = 'https://www.canva.com/design/DAHLyZHWUYo/qHS9sfdQAw2ku5raxvnX6Q/view';
export function embed(host) {
  let disposed = false, cancelAttempt = () => {};
  function start(focusPending = false) {
    if (disposed) return;
    cancelAttempt();
    const frame = doc.createElement('iframe');
    frame.title = 'আরও বই ও ক্লাস';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allow = 'fullscreen';
    frame.allowFullscreen = true;
    frame.setAttribute('sandbox','allow-scripts allow-same-origin');
    const status = doc.createElement('div');
    status.className = 'offer-loading';
    status.setAttribute('role', 'status');
    status.tabIndex = -1;
    status.innerHTML = '<span class="magic-loading-indicator magic-loading-indicator--panel"><span class="magic-loading-indicator__media"><img class="magic-loading-indicator__image" src="/icons/loading_headlight.gif" alt=""></span><span>লোড হচ্ছে…</span></span>';
    const image = status.querySelector('img');
    image.addEventListener('error', () => {
      if (image.dataset.backup) image.hidden = true;
      else { image.dataset.backup = 'true'; image.src = '/icons/loading_backup.gif'; }
    });
    let active = true;
    const finish = () => {
      if (!active || disposed) return;
      clearTimeout(timer);
      if (doc.activeElement === status) frame.focus();
      status.remove();
    };
    const fail = message => {
      if (!active || disposed) return;
      active = false;
      clearTimeout(timer);
      frame.removeEventListener('load', finish);
      frame.remove();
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
    frame.addEventListener('load', finish, { once: true });
    frame.addEventListener('error', () => fail('ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'), { once: true });
    frame.src = `${source}?embed`;
    host.append(status, frame);
    if (focusPending) status.focus();
    cancelAttempt = () => {
      active = false;
      clearTimeout(timer);
      frame.removeEventListener('load', finish);
      frame.remove(); status.remove();
    };
  }
  start();
  return () => {
    disposed = true;
    cancelAttempt();
  };
}
