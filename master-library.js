// The Home header is reserved for 3D. Keep Percorso dormant here, without
// changing the reader and quiz modules that save study history.
const home = document.getElementById('home');
// iPadOS may present a Mac user agent. Window width alone would also
// misclassify tablets in landscape and narrow desktop windows.
const appleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const installPreview = appleMobile ? 'ios' :
  /Android/i.test(navigator.userAgent) || navigator.userAgentData?.platform === 'Android' ? true : 'desktop';
// The web app on a phone's Home screen is distinct from the signed APK.
// Only the desktop install prompt is redundant in a standalone browser.
const installedDesktop = installPreview === 'desktop' &&
  (navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches);
let pending, attemptedToken, expiresTimer;
function session() {
  if (document.body.classList.contains('guest-trial-mode') || installedDesktop ||
      /\bMagicBook(?:Viewer|Video|IOS)\//i.test(navigator.userAgent)) return null;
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
  if (navigator.onLine === false || document.hidden ||
      (home.classList.contains('hidden') && document.getElementById('chapters').classList.contains('hidden'))) return;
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
    if (masterDrive === true && installDialog) {
      import('/app-install.mjs?v=5-phone').then(ui => {
        if (!controller.signal.aborted && session()?.token === current.token) {
          ui.mountInstaller(installDialog, current, session, controller.signal);
        }
      }).catch(()=>{ /* The preview is optional. */ });
    }
  } catch {
    // A dropped connection during startup must not lock this phone out
    // until the next login. Never repeat a server denial.
    if (pending === controller && navigator.onLine === false) release();
  }
}
const observer = new MutationObserver(sync);
for (const el of [home,document.getElementById('chapters'),document.body]) observer.observe(el,{attributes:true,attributeFilter:['class']});
observer.observe(document.getElementById('profileRoleBadge'),{attributes:true,attributeFilter:['data-master','hidden']});
window.addEventListener('storage',sync);
window.addEventListener('online',sync);
window.addEventListener('pageshow',sync);
window.addEventListener('pagehide',release);
document.addEventListener('visibilitychange',sync);
void sync();
