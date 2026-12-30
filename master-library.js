// Shared approval for private Home previews. Tear them down with the session.
const home = document.getElementById('home');
// iPadOS may present a Mac user agent. Window width alone would also
// misclassify tablets in landscape and narrow desktop windows.
const appleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const installPreview = appleMobile ? 'ios' : /Android/i.test(navigator.userAgent) ? true : 'desktop';
let pending, attemptedToken, expiresTimer;
function session() {
  if (document.body.classList.contains('guest-trial-mode')) return null;
  const token = window.getCurrentAccessToken?.();
  const role = window.AccountRole?.status(token);
  if (!role?.master || !window.getCurrentSessionPhone?.()) return null;
  return { token, expires: role.expires, phone: window.getCurrentSessionPhone(), deviceId: window.getCurrentSessionDeviceId() };
}
function release() {
  pending?.abort();
  pending = null;
  attemptedToken = null;
  clearTimeout(expiresTimer);
}
async function sync() {
  const current = session();
  if (!current) { release(); return; }
  if (attemptedToken === current.token) return;
  release();
  if (document.hidden || (home.classList.contains('hidden') && document.getElementById('chapters').classList.contains('hidden'))) return;
  const controller = new AbortController();
  pending = controller;
  attemptedToken = current.token;
  expiresTimer = setTimeout(sync, Math.min(2147483647, current.expires - Date.now() + 10));
  try {
    const response = await fetch('/api/getPages', {
      method:'POST', cache:'no-store', signal:controller.signal,
      headers:{'Content-Type':'application/json', Authorization:'Bearer ' + current.token},
      body:JSON.stringify({action:'driverPreview', phone:current.phone, deviceId:current.deviceId, installPreview})
    });
    if (!response.ok) return;
    const {masterDrive, installDialog} = await response.json();
    if (controller.signal.aborted || session()?.token !== current.token) return;
    if (masterDrive === true) {
      if (installDialog && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches &&
          !/\bMagicBook(?:Viewer|Video|IOS)\//i.test(navigator.userAgent)) {
        import('/app-install.mjs?v=4').then(ui => {
          if (!controller.signal.aborted && session()?.token === current.token) {
            ui.mountInstaller(installDialog, current, session, controller.signal);
          }
        }).catch(()=>{ /* The preview is optional. */ });
      }
      import('/master-drive.mjs?v=7-clean').then(ui => ui.startHome({
        approval:masterDrive, signal:controller.signal, token:current.token,
        currentToken:()=>session()?.token,
        identity:()=>window.getCurrentSessionPhone() + ':' + window.getCurrentSessionDeviceId()
      })).catch(()=>{ /* The standard home stays usable if the optional preview fails. */ });
    }
  } catch { /* An incomplete request leaves the public home in place. */ }
}
const observer = new MutationObserver(sync);
for (const el of [home,document.getElementById('chapters'),document.body]) observer.observe(el,{attributes:true,attributeFilter:['class']});
observer.observe(document.getElementById('profileRoleBadge'),{attributes:true,attributeFilter:['data-master','hidden']});
window.addEventListener('storage',sync);
window.addEventListener('pageshow',sync);
window.addEventListener('pagehide',release);
document.addEventListener('visibilitychange',sync);
void sync();
