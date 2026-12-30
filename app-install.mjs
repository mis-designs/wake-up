const filename = 'Magic-Book-1.5.apk';
const digest = 'd06bea1bd148cdd54757a0c6ab6cbdc52c16e1c18d473fbb422be77839713abc';
const partSize = 4 * 1024 * 1024;
async function validRelease(file) {
  if (file.size !== 8379129) return false;
  const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2,'0')).join('') === digest;
}

export function computerGuide(ua) {
  if (/Edg\//i.test(ua)) return ['Microsoft Edge',
    ['Apri il menu (…) e scegli “Altri strumenti”, poi “App”.', 'তিনটি ডট (…) থেকে More tools, তারপর Apps বেছে নিন।'],
    ['Scegli “Installa questo sito come app” e conferma.', 'Install this site as an app বেছে নিয়ে নিশ্চিত করুন।']];
  if (/Chrome\/|Chromium\//i.test(ua)) return ['Google Chrome',
    ['Apri il menu (⋮) e scegli “Trasmetti, salva e condividi”.', 'তিনটি ডট (⋮) থেকে Cast, save, and share বেছে নিন।'],
    ['Seleziona “Installa questa pagina come app” e conferma.', 'Install page as app বেছে নিয়ে নিশ্চিত করুন।']];
  if (/Macintosh/i.test(ua) && /Version\/.+Safari\//i.test(ua)) return ['Safari · macOS 14 o successivo',
    ['Nel menu “File” scegli “Aggiungi al Dock”.', 'File মেনু থেকে Add to Dock বেছে নিন।'],
    ['Conferma con “Aggiungi”.', 'Add চাপুন।']];
  return ['Usa Chrome o Edge',
    ['Apri tmmmagic.eu in Chrome o Edge e accedi.', 'Chrome বা Edge দিয়ে tmmmagic.eu খুলে লগইন করুন।'],
    ['Nella Home scegli “Installa app”.', 'হোম থেকে Installa app বেছে নিন।']];
}

function computerInstaller(get, dialog, signal, active) {
  const install = get('Desktop'), instructions = get('Instructions'), status = get('Status');
  const [browser, ...steps] = computerGuide(navigator.userAgent);
  get('Title').textContent = /Macintosh/i.test(navigator.userAgent) ? 'Installa sul Mac' : 'Installa sul PC';
  get('Browser').textContent = browser;
  for (const [it, bn] of steps) {
    const item = document.createElement('li'), translation = document.createElement('span');
    translation.lang = 'bn';
    translation.textContent = bn;
    item.append(it, translation);
    get('Steps').append(item);
  }
  let busy = false;
  function render(outcome) {
    const pwa = window.MagicWebInstall;
    const installed = pwa?.installed();
    const offline = navigator.onLine === false;
    const ready = pwa?.available() && !offline;
    install.hidden = installed || (!busy && !ready);
    install.disabled = busy;
    instructions.hidden = installed || busy || ready || offline;
    let message;
    if (installed) message = ['Magic Book è installata. Aprila dall’elenco delle app.', 'Magic Book ইনস্টল হয়েছে। অ্যাপের তালিকা থেকে খুলুন।'];
    else if (offline) message = ['Riconnettiti per installare Magic Book.', 'ইনস্টল করতে আবার ইন্টারনেটে সংযোগ করুন।'];
    else if (outcome === 'dismissed') message = ['Installazione annullata. Puoi riprovare dal menu del browser.', 'ইনস্টল বাতিল হয়েছে। ব্রাউজারের মেনু থেকে আবার চেষ্টা করুন।'];
    else if (outcome === 'unavailable') message = ['Usa il menu del browser per continuare.', 'ব্রাউজারের মেনু থেকে ইনস্টল করুন।'];
    else if (!instructions.hidden && (browser === 'Google Chrome' || browser === 'Microsoft Edge')) {
      message = ['Se vedi “Apri nell’app”, Magic Book è già installata.', 'Open in app দেখালে Magic Book আগেই ইনস্টল করা আছে।'];
    }
    status.hidden = !message;
    status.replaceChildren();
    if (message) {
      const translation = document.createElement('span');
      translation.lang = 'bn';
      translation.textContent = message[1];
      status.append(message[0], translation);
    }
  }
  install.addEventListener('click', async () => {
    if (busy || !active() || !dialog.open || navigator.onLine === false) return;
    busy = true;
    install.disabled = true;
    const outcome = await window.MagicWebInstall.request();
    busy = false;
    if (dialog.open && active()) {
      render(outcome);
      if (install.hidden) get('Close').focus({preventScroll:true});
    }
  });
  for (const event of ['beforeinstallprompt','appinstalled','online','offline']) {
    window.addEventListener(event, () => {
      if (dialog.open && active()) render();
    }, {signal});
  }
  return render;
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
  css.href = '/app-install.css?v=2';
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.id = 'masterInstallEntry';
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 15v3a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-3"/></svg>Installa app';
  const get = id => dialog.querySelector('#install' + id);
  const computer = get('Computer') && computerInstaller(get, dialog, signal, active);
  const title = get('Title'), options = get('Options'), guide = get('Guide');
  const android = get('Android'), apple = get('Apple');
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
    title.textContent = show ? 'iPhone e iPad' : 'Installa l’app';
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
    if (computer) computer();
    else {
      showGuide(false);
      offline.hidden = next.hidden = setup.hidden = true;
      setNotice();
    }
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
    if (computer || task || !active()) return;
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
  if (!computer) {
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
    window.MagicAppInstall = Object.freeze({open, active});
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
