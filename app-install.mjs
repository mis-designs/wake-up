const filename = 'Magic-Book-1.5.apk';
const digest = 'd06bea1bd148cdd54757a0c6ab6cbdc52c16e1c18d473fbb422be77839713abc';
const partSize = 4 * 1024 * 1024;
async function validRelease(file) {
  if (file.size !== 8379129) return false;
  const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2,'0')).join('') === digest;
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
  css.href = '/app-install.css?v=1';
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.id = 'masterInstallEntry';
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 15v3a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-3"/></svg>Installa app';
  const get = id => dialog.querySelector('#install' + id);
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
    showGuide(false);
    offline.hidden = next.hidden = setup.hidden = true;
    setNotice();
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
    if (task || !active()) return;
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
  apple.addEventListener('click', () => showGuide(true));
  get('Back').addEventListener('click', () => showGuide(false));
  android.addEventListener('click', () => transfer(null));
  file.addEventListener('change', () => { if (file.files[0]) transfer(file.files[0]); });
  window.addEventListener('online', () => { offline.hidden = true; }, {signal});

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
