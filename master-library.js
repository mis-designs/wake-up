// The signed-in desktop shell starts with the public library. Only the server
// supplies the two-book layout, after checking the master session for this device.
const home = document.getElementById('home');
const normalShelf = home.querySelector('.member-library');
const cap = normalShelf.querySelector('.member-animation');
const capAnchor = document.createComment('home graduation cap');
cap.before(capAnchor);
const title = document.getElementById('headerChapterName');
const desktop = matchMedia('(min-width: 821px)');
const root = document.documentElement;
let sheet, preview, pending, attemptedToken, expiresTimer;

function session(includePhone = false) {
  if ((!includePhone && (!desktop.matches || root.classList.contains('android-webview'))) ||
      document.body.classList.contains('guest-trial-mode')) return null;
  const token = window.getCurrentAccessToken?.();
  const role = window.AccountRole?.status(token);
  if (!role?.master || !window.getCurrentSessionPhone?.()) return null;
  return { token, expires: role.expires, phone: window.getCurrentSessionPhone(), deviceId: window.getCurrentSessionDeviceId() };
}
function notifyLayout() {
  window.dispatchEvent(new Event('magicbook:library-preview'));
}
function setOpenBook(key) {
  if (key) home.dataset.openBook = key;
  else delete home.dataset.openBook;
  if (!home.classList.contains('hidden')) window.syncHomeHeaderTitle();
}
function release() {
  pending?.abort();
  pending = null;
  attemptedToken = null;
  clearTimeout(expiresTimer);
  sheet?.remove();
  sheet = null;
  if (!preview) return;
  preview.roadMotion?.abort();
  capAnchor.after(cap);
  cap.removeAttribute('id');
  preview.shelf.replaceWith(normalShelf);
  preview.bannerTitle.replaceWith(preview.bannerTitle.firstChild);
  preview.detail.remove();
  preview.back.remove();
  for (const [anchor, tool] of preview.adminSlots) { anchor.replaceWith(tool); }
  preview.adminRow.remove();
  preview = null;
  setOpenBook();
  delete root.dataset.libraryPreview;
  notifyLayout();
}
function render(focus = false) {
  if (!preview) return;
  const {detail, shelf, back} = preview;
  const url = (window.MagicRoutes?.current() || new URL(location.href));
  const key = !home.classList.contains('hidden') && url.pathname === '/home' && url.searchParams.get('libro');
  if (key !== 'all' && key !== 'magic') {
    const magicCover = shelf.querySelector('.book-cover-magic');
    if (cap.parentElement !== magicCover) magicCover.append(cap);
    detail.hidden = true;
    back.hidden = true;
    setOpenBook();
    return;
  }
  const cover = shelf.querySelector(key === 'all' ? '.member-quiz-book' : '.member-book');
  if (cap.parentElement !== title.parentElement) title.before(cap);
  const heading = detail.querySelector('#bookDetailTitle');
  const coverCopy = key === 'all' && detail.querySelector('.book-study-copy');
  const titleParent = coverCopy || detail.querySelector('.book-information');
  if (heading.parentElement !== titleParent) titleParent.prepend(heading);
  heading.hidden = key === 'magic';
  if (coverCopy) heading.removeAttribute('tabindex');
  else heading.tabIndex = -1;
  detail.querySelector('.book-portrait').src = cover.src;
  heading.textContent = key === 'all' ? 'Quiz Book' : 'Magic Book';
  for (const pane of detail.querySelectorAll('[data-collection]')) pane.hidden = pane.dataset.collection !== key;
  setOpenBook(key);
  detail.hidden = false;
  back.hidden = false;
  if (key === 'all' && !preview.roadMotion) {
    const motion = preview.roadMotion = new AbortController();
    import('./study-road-motion.mjs?v=1').then(({animateStudyRoad}) => {
      animateStudyRoad(detail.querySelector('.book-road-scene'), motion.signal);
    }).catch(() => { /* The study link also works with static artwork. */ });
  }
  if (focus) {
    const entry = key === 'magic' ? detail.querySelector('.book-reading') : heading.closest('a');
    (entry || heading).focus({preventScroll:true});
    window.scrollTo(0,0);
  }
}
function mount(markup) {
  const template = document.createElement('template');
  template.innerHTML = markup;
  const shelf = template.content.querySelector('.member-library');
  const detail = template.content.querySelector('.book-detail');
  if (!shelf || !detail) throw new Error('library unavailable');
  for (const a of detail.querySelectorAll('a[href="/quiz-book/studia"],a[href="/magic-book/studia"]')) {
    const dest = window.MagicRoutes.read(a.href);
    dest.searchParams.set('from','libreria');
    window.MagicRoutes.link(a,dest);
  }
  const quiz = shelf.querySelector('.member-quiz-open');
  const magic = shelf.querySelector('.book-cover-magic');
  function choose(book) {
    if (!session()) { release(); return; }
    const url = (window.MagicRoutes?.current() || new URL(location.href));
    url.searchParams.set('libro', book);
    window.MagicRoutes.push({...history.state, screen:'home', fromShelf:true}, '', url);
    render(true);
  }
  quiz.onclick = () => choose('all');
  magic.onclick = () => choose('magic');
  const back = detail.querySelector('.book-back');
  document.getElementById('appHeader').prepend(back);
  back.onclick = () => {
    if (history.state?.fromShelf) { history.back(); return; }
    const selected = home.dataset.openBook;
    const url = (window.MagicRoutes?.current() || new URL(location.href));
    url.searchParams.delete('libro');
    window.MagicRoutes.replace(history.state,'',url);
    render();
    (selected === 'all' ? quiz : magic).focus();
  };
  cap.id = 'memberHeaderCap';
  normalShelf.replaceWith(shelf);
  home.querySelector('.member-footer').before(detail);
  const banner = home.querySelector('.member-home .qb-entry-name');
  const bannerTitle = document.createElement('span');
  bannerTitle.className = 'qb-entry-title';
  banner.firstChild.before(bannerTitle);
  bannerTitle.append(bannerTitle.nextSibling);
  const adminRow = document.createElement('div');
  adminRow.className = 'library-admin-tools';
  const adminSlots = ['classroomEntry','videoGalleryEntry'].map(id => {
    const tool = document.getElementById(id);
    const anchor = document.createComment(id);
    tool.before(anchor);
    adminRow.append(tool);
    return [anchor, tool];
  });
  home.querySelector('.member-utilities').after(adminRow);
  preview = {shelf, detail, back, bannerTitle, adminRow, adminSlots};
  root.dataset.libraryPreview = '';
  notifyLayout();
  render();
}
async function sync() {
  const current = session(true);
  if (!current) { release(); return; }
  if (attemptedToken === current.token) { render(); return; }
  release();
  if (document.hidden || (home.classList.contains('hidden') && document.getElementById('chapters').classList.contains('hidden'))) return;
  const controller = new AbortController();
  pending = controller;
  attemptedToken = current.token;
  expiresTimer = setTimeout(sync, Math.min(2147483647, current.expires - Date.now() + 10));
  try {
    const withShelf = Boolean(session());
    const response = await fetch('/api/getPages', {
      method:'POST', cache:'no-store', signal:controller.signal,
      headers:{'Content-Type':'application/json', Authorization:'Bearer ' + current.token},
      body:JSON.stringify({action:withShelf ? 'desktopLibraryPreview' : 'driverPreview', phone:current.phone, deviceId:current.deviceId})
    });
    if (!response.ok) return;
    const {markup,masterDrive} = await response.json();
    if (controller.signal.aborted || session(true)?.token !== current.token) return;
    if (masterDrive === true) {
      import('/master-drive.mjs?v=1').then(ui => ui.startHome({
        approval:masterDrive, signal:controller.signal, token:current.token,
        currentToken:()=>session(true)?.token,
        identity:()=>window.getCurrentSessionPhone() + ':' + window.getCurrentSessionDeviceId()
      })).catch(()=>{ /* The standard home stays usable if the optional preview fails. */ });
    }
    if (!markup || !withShelf || !session()) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/home-library-preview.css?v=14';
    link.media = 'not all';
    sheet = link;
    link.onload = () => {
      if (controller.signal.aborted || session()?.token !== current.token) return;
      link.media = '(min-width: 821px)';
      mount(markup);
    };
    document.head.append(link);
  } catch { /* An incomplete request leaves the public home in place. */ }
}
const observer = new MutationObserver(sync);
for (const el of [home,document.getElementById('chapters'),document.body]) observer.observe(el,{attributes:true,attributeFilter:['class']});
observer.observe(document.getElementById('profileRoleBadge'),{attributes:true,attributeFilter:['data-master','hidden']});
desktop.addEventListener('change',()=>{ release(); void sync(); });
window.addEventListener('pageshow',sync);
window.addEventListener('magicbook:home-route', () => {
  const page=location.pathname;
  if (!session() && page==='/quiz-book') {location.replace('/quiz-book/studia'); return;}
  if (!session() && page==='/magic-book/copertina') {location.replace('/magic-book'); return;}
  if (preview) render();
});
window.addEventListener('storage',sync);
window.addEventListener('pageshow',sync);
window.addEventListener('pagehide',release);
document.addEventListener('visibilitychange',sync);
window.addEventListener('popstate',() => {
  const previous = home.dataset.openBook;
  render();
  if (previous && preview && !home.dataset.openBook && !home.classList.contains('hidden')) {
    preview.shelf.querySelector(previous === 'all' ? '.member-quiz-open' : '.book-cover-magic').focus();
  }
});
void sync();
