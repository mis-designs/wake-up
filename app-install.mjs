const filename = 'Magic-Book-1.5.apk';
const digest = 'd06bea1bd148cdd54757a0c6ab6cbdc52c16e1c18d473fbb422be77839713abc';
const partSize = 4 * 1024 * 1024;
async function validRelease(file) {
  if (file.size !== 8379129) return false;
  const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2,'0')).join('') === digest;
}

export function computerGuide(ua) {
  if (/Edg\//i.test(ua)) return ['Edge', 'Menu (…) → Altri strumenti → App → Installa questo sito come app.', 'মেনু (…) থেকে More tools → Apps → Install this site as an app বেছে নিন।'];
  if (/Chrome\/|Chromium\//i.test(ua)) return ['Chrome', 'Menu (⋮) → Trasmetti, salva e condividi → Installa questa pagina come app.', 'মেনু (⋮) থেকে Cast, save, and share → Install page as app বেছে নিন।'];
  if (/Macintosh/i.test(ua) && /Version\/.+Safari\//i.test(ua)) return ['Safari', 'Su macOS 14 o successivo scegli File → Aggiungi al Dock.', 'macOS 14 বা তার পরের সংস্করণে File → Add to Dock বেছে নিন।'];
  return ['Usa Chrome o Edge', 'Apri tmmmagic.eu in Chrome o Edge e scegli “Installa app”.', 'Chrome বা Edge দিয়ে tmmmagic.eu খুলে Installa app চাপুন।'];
}

// Call the browser during the original Home/Profile click. Never chain a
// second prompt after cancellation or consume a second click while pending.
export function desktopAction(nav, pwa) {
  let busy = false;
  let native = typeof nav.install === 'function';
  return async function request() {
    if (busy) return 'pending';
    if (nav.onLine === false) return 'unavailable';
    busy = true;
    try {
      if (native) {
        await nav.install();
        return 'accepted';
      }
      return pwa?.available() ? await pwa.request() : 'unavailable';
    } catch (error) {
      if (error?.name === 'AbortError') return 'dismissed';
      native = false;
      return 'unavailable';
    } finally {
      busy = false;
    }
  };
}

function computerInstaller(get, dialog, signal, active, show, close) {
  const install = get('Desktop'), status = get('Status');
  const [browser, it, bn] = computerGuide(navigator.userAgent);
  const request = desktopAction(navigator, window.MagicWebInstall);

  function render() {
    const offline = navigator.onLine === false;
    const installed = window.MagicWebInstall?.installed();
    const ready = !offline && !installed && window.MagicWebInstall?.available();
    get('Title').textContent = installed || offline || ready ? 'Magic Book' : browser;
    install.hidden = !ready;
    status.hidden = Boolean(ready);
    const message = installed ? ['Magic Book è già installata.', 'Magic Book আগেই ইনস্টল করা হয়েছে।']
      : offline ? ['Riconnettiti per installare Magic Book.', 'ইনস্টল করতে আবার ইন্টারনেটে সংযোগ করুন।']
      : [it, bn];
    const translation = document.createElement('span');
    translation.lang = 'bn';
    translation.textContent = message[1];
    status.replaceChildren(message[0], translation);
  }
  async function start() {
    if (!active()) return;
    const source = location.href;
    const result = await request();
    if (result === 'pending' || !active() || source !== location.href) return;
    if (result !== 'unavailable') {
      if (dialog.open) close();
      return;
    }
    render();
    if (!dialog.open) show();
  }
  install.addEventListener('click', start);
  for (const event of ['beforeinstallprompt','appinstalled','online','offline']) {
    window.addEventListener(event, () => {
      if (dialog.open && active()) render();
    }, {signal});
  }
  return start;
}

export function mountInstaller(markup, owner, session, signal) {
  const active = () => !signal.aborted && session()?.token === owner.token;
  if (!active() || window.MagicAppInstall || !window.HTMLDialogElement) return;
  const template = document.createElement('template');
  template.innerHTML = markup;
  const dialog = template.content.querySelector('dialog#masterInstaller');
  const menu = document.querySelector('#home .home-admin-pair');
  if (!menu || !dialog?.showModal) return;

  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = '/app-install.css?v=4';
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.id = 'masterInstallEntry';
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 15v3a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-3"/></svg>';
  const get = id => dialog.querySelector('#install' + id);
  const computer = get('Computer') && computerInstaller(get, dialog, signal, active, show, close);
  const title = get('Title'), options = get('Options'), guide = get('Guide');
  const android = get('Android'), apple = get('Apple');
  const appleHome = !computer && !android && (navigator.standalone || matchMedia('(display-mode: standalone)').matches);
  const label = android ? 'Scarica app' : appleHome ? 'Guida installazione' : 'Installa app';
  trigger.append(label);
  if (appleHome) title.textContent = 'Guida per Safari';
  const setup = get('Setup'), file = get('File'), notice = get('Notice');
  const next = get('Next'), offline = get('Offline');
  let removeLayer, task;

  function setNotice(message = '') {
    notice.textContent = message;
    notice.hidden = !message;
  }
  function showGuide(show) {
    options.hidden = show;
    guide.hidden = !show;
    title.textContent = show ? 'Installa con Safari' : 'Installa l’app';
    dialog.scrollTop = 0;
    if (dialog.open) (show ? title : apple).focus({preventScroll:true});
  }
  function dismiss() {
    task?.abort();
    removeLayer?.();
    removeLayer = null;
    dialog.close();
  }
  function close() {
    if (!dialog.open) return;
    if (removeLayer && history.state?.appInstall) history.back();
    else dismiss();
  }
  function open() {
    if (!active() || dialog.open) return;
    if (computer) return computer();
    if (!options) return show();
    showGuide(false);
    offline.hidden = next.hidden = setup.hidden = true;
    setNotice();
    show();
  }
  function show() {
    dialog.showModal();
    title.focus({preventScroll:true});
    const source = location.href;
    if (!window.MagicBookPopup?.registerHistoryLayer) return;
    try { history.pushState({...history.state,appInstall:true},'',source); } catch { return; }
    removeLayer = window.MagicBookPopup.registerHistoryLayer(() => {
      dismiss();
      return location.href === source;
    });
  }

  async function transfer(upload) {
    if (!android || task || !active()) return;
    offline.hidden = navigator.onLine !== false;
    next.hidden = true;
    setNotice();
    if (!offline.hidden) return;
    const controller = task = new AbortController();
    const timeout = setTimeout(()=>controller.abort(), 90000);
    android.disabled = apple.disabled = file.disabled = true;
    options.setAttribute('aria-busy','true');
    try {
      if (upload && !await validRelease(upload)) {
        setNotice('Scegli il file firmato originale ' + filename + '.');
        return;
      }
      const parts = [];
      for (let i=0; i<2; i++) {
        if (!active() || controller.signal.aborted) return;
        setNotice((upload ? 'Caricamento' : 'Download') + ' · ' + (i + 1) + ' di 2');
        const response = await fetch('/api/app-install', {
          method:'POST', cache:'no-store', signal:controller.signal,
          headers:{
            'Authorization':'Bearer ' + owner.token,
            'Content-Type':'application/octet-stream',
            'X-App-Phone':owner.phone, 'X-App-Device':owner.deviceId,
            'X-App-Operation':upload ? 'prepare' : 'read', 'X-App-Part':String(i)
          },
          body:upload ? upload.slice(i * partSize, (i+1) * partSize) : null
        });
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            setNotice('Accedi di nuovo come master admin.');
          } else if (!upload && [404,409,503].includes(response.status)) {
            setup.hidden = false;
            setNotice('APK non disponibile. Riprova o prepara la versione firmata.');
          } else {
            setNotice('Trasferimento non riuscito. Riprova.');
          }
          return;
        }
        if (!upload) parts.push(await response.arrayBuffer());
      }
      if (upload) {
        setNotice('APK pronto. Tocca Android per scaricarlo.');
        setup.hidden = true;
        return;
      }
      const apk = new Blob(parts, {type:'application/vnd.android.package-archive'});
      if (!await validRelease(apk)) throw Error('Invalid release');
      if (!active() || controller.signal.aborted) return;
      const link = document.createElement('a');
      link.download = filename;
      link.href = URL.createObjectURL(apk);
      dialog.append(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(link.href), 30000);
      setNotice();
      next.hidden = false;
    } catch {
      if (dialog.open && active()) setNotice('Trasferimento interrotto. Riprova.');
    } finally {
      clearTimeout(timeout);
      task = null;
      android.disabled = apple.disabled = file.disabled = false;
      options.removeAttribute('aria-busy');
      file.value = '';
    }
  }

  trigger.addEventListener('click', open);
  get('Close').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  if (options) {
    apple.addEventListener('click', () => showGuide(true));
    get('Back').addEventListener('click', () => showGuide(false));
    android.addEventListener('click', () => transfer(null));
    file.addEventListener('change', () => { if (file.files[0]) transfer(file.files[0]); });
    window.addEventListener('online', () => { offline.hidden = true; }, {signal});
  }

  css.onload = () => {
    if (!active()) return;
    document.body.append(dialog);
    menu.append(trigger);
    window.MagicAppInstall = Object.freeze({open, active, label});
    window.MagicMemberProfile?.sync();
  };
  signal.addEventListener('abort', () => {
    dismiss();
    dialog.remove();
    trigger.remove();
    css.remove();
    delete window.MagicAppInstall;
    window.MagicMemberProfile?.sync();
  }, {once:true});
  document.head.append(css);
}
