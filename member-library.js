const home = document.getElementById('home');
const normalShelf = home.querySelector('.member-library');
const desktop = matchMedia('(min-width: 821px)');
const root = document.documentElement;
let preview;

function enabled() {
  return desktop.matches && !root.classList.contains('android-webview') &&
    !document.body.classList.contains('guest-trial-mode') && !!window.getCurrentSessionPhone?.();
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
  if (!preview) return;
  preview.roadMotion?.abort();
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
    detail.hidden = true;
    back.hidden = true;
    setOpenBook();
    return;
  }
  const cover = shelf.querySelector(key === 'all' ? '.member-quiz-book' : '.member-book');
  const heading = detail.querySelector('#bookDetailTitle');
  const coverCopy = key === 'all' && detail.querySelector('.book-study-copy');
  const titleParent = coverCopy || detail.querySelector('.book-information');
  if (heading.parentElement !== titleParent) titleParent.prepend(heading);
  heading.hidden = key === 'magic';
  if (coverCopy) heading.removeAttribute('tabindex');
  else heading.tabIndex = -1;
  const portrait = detail.querySelector('.book-portrait');
  if (portrait.src !== cover.src) portrait.src = cover.src;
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
function mount() {
  const template = document.getElementById('desktopBooks').cloneNode(true);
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
    if (!enabled()) { release(); return; }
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

function sync() {
  if (!enabled()) return release();
  if (!preview) mount();
  else render();
}
desktop.addEventListener('change', sync);
new MutationObserver(sync).observe(home, {attributes:true, attributeFilter:['class']});
new MutationObserver(sync).observe(document.body, {attributes:true, attributeFilter:['class']});
window.addEventListener('pageshow', sync);
window.addEventListener('magicbook:home-route', sync);
window.addEventListener('popstate',() => {
  const previous = home.dataset.openBook;
  render();
  if (previous && preview && !home.dataset.openBook && !home.classList.contains('hidden')) {
    preview.shelf.querySelector(previous === 'all' ? '.member-quiz-open' : '.book-cover-magic').focus();
  }
});
sync();
