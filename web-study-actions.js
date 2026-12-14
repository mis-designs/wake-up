(function webStudyActions(root) {
  'use strict';
  const doc = root.document;
  if (doc.documentElement.classList.contains('android-webview')) return;

  // Move the existing controls, preserving their IDs and navigation owners.
  const homeActions = doc.querySelector('.member-learning-actions');
  const homeActionsSlot = doc.createComment('home learning actions');
  homeActions.before(homeActionsSlot);
  const homeTools = doc.querySelector('.member-links');
  const compactHome = root.matchMedia('(max-width: 820px)');
  const shortcuts = ['quizButton', 'webStudyButton', 'webClassButton'].map(id => {
    const button = doc.getElementById(id), slot = doc.createComment('chapter shortcut');
    button.before(slot); return {button, slot};
  });
  const desktopPreview = () => !compactHome.matches && doc.documentElement.hasAttribute('data-library-preview');
  function placeShortcuts() {
    if (compactHome.matches) homeTools.before(homeActions); else homeActionsSlot.after(homeActions);
    const trial = doc.body.classList.contains('guest-trial-mode');
    for (const {button, slot} of shortcuts) {
      if (compactHome.matches) homeActions.append(button);
      else if (button.id === 'webClassButton' && !trial && desktopPreview()) homeTools.append(button);
      else slot.after(button);
    }
    doc.getElementById('webStudyButton').href = !desktopPreview() || trial
      ? '/studia' : '/magic-book/studia';
  }
  let guestLayout = doc.body.classList.contains('guest-trial-mode');
  new MutationObserver(() => {
    const guest = doc.body.classList.contains('guest-trial-mode');
    if (guest !== guestLayout) { guestLayout = guest; placeShortcuts(); }
  }).observe(doc.body, {attributes:true, attributeFilter:['class']});
  root.addEventListener('magicbook:library-preview', placeShortcuts);
  compactHome.addEventListener('change', placeShortcuts);
  placeShortcuts();

  // The carousel owns selection; this browser adapter only presents its title.
  const chapterHeading = doc.querySelector('#chapters .lesson-head h2');
  const chapterHeadingText = doc.createElement('span');
  chapterHeadingText.className = 'selected-chapter-title';
  chapterHeading.replaceChildren(chapterHeadingText);
  chapterHeading.setAttribute('aria-live', 'polite');
  chapterHeading.setAttribute('aria-atomic', 'true');
  chapterHeading.classList.add('web-chapter-heading');
  const chapterHeader = doc.querySelector('#appHeader .header-center');
  const chapterBoard = doc.querySelector('#chapters .lesson-board');
  function placeChapterTitle() {
    if (compactHome.matches) chapterBoard.before(chapterHeading);
    else chapterHeader.append(chapterHeading);
  }
  compactHome.addEventListener('change', placeChapterTitle);
  placeChapterTitle();
  const pagination = doc.createElement('nav');
  pagination.className = 'chapter-pagination';
  pagination.setAttribute('aria-label', 'Navigazione capitoli');
  const previous = doc.createElement('button');
  const next = doc.createElement('button');
  function direction(button, label, direction) {
    button.type = 'button';
    button.className = `chapter-pagination-direction ${direction}`;
    button.setAttribute('aria-label', `Capitolo ${label.toLowerCase()}`);
    const arrow = doc.createElement('span');
    arrow.className = 'chapter-pagination-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    const text = doc.createElement('span');
    text.className = 'chapter-pagination-label';
    text.textContent = label;
    button.append(arrow, text);
  }
  direction(previous, 'Precedente', 'previous');
  direction(next, 'Successivo', 'next');
  const pages = Array.from({ length: 5 }, () => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'chapter-pagination-page';
    const label = doc.createElement('span');
    button.append(label);
    return button;
  });
  pagination.append(previous, ...pages, next);
  doc.getElementById('chapterCardDots').after(pagination);
  let activeChapter = 0, chapterCount = 25;
  function updatePagination(chapter, total) {
    if (chapter === activeChapter && total === chapterCount) return;
    activeChapter = chapter;
    chapterCount = total;
    const start = Math.max(1, Math.min(chapter - 2, total - pages.length + 1));
    pages.forEach((button, index) => {
      const number = start + index;
      button.dataset.chapter = number;
      button.firstElementChild.textContent = number;
      button.setAttribute('aria-label', `Vai al capitolo ${number}`);
      if (number === chapter) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    previous.disabled = chapter === 1;
    next.disabled = chapter === total;
    previous.dataset.chapter = chapter - 1;
    next.dataset.chapter = chapter + 1;
  }
  function focusCurrentPage() {
    pages.find(button => Number(button.dataset.chapter) === activeChapter)?.focus({ preventScroll: true });
  }
  pagination.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    root.selectChapter(Number(button.dataset.chapter));
    if (pages.includes(button) || button.disabled) focusCurrentPage();
  });
  pagination.addEventListener('keydown', event => {
    const target = { ArrowLeft: activeChapter - 1, ArrowRight: activeChapter + 1, Home: 1, End: chapterCount }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    root.selectChapter(target);
    focusCurrentPage();
  });
  let currentTitle = '';
  function fitChapterTitle() {
    const available = chapterHeading.clientWidth;
    if (!available || !currentTitle) return;
    chapterHeadingText.style.fontSize = '';
    // Re-measure because letter spacing stays fixed while the glyphs shrink.
    for (let pass = 0; pass < 3; pass++) {
      const natural = chapterHeadingText.getBoundingClientRect().width;
      if (natural <= available) break;
      const size = parseFloat(root.getComputedStyle(chapterHeadingText).fontSize);
      chapterHeadingText.style.fontSize = `${Math.floor(size * (available - 2) / natural * 100) / 100}px`;
    }
  }
  function refreshSelected(title, chapter, total) {
    if (Number.isInteger(chapter) && Number.isInteger(total)) updatePagination(chapter, total);
    if (!title || title === currentTitle) return;
    currentTitle = title;
    chapterHeadingText.textContent = title;
    fitChapterTitle();
  }
  const titleSizeObserver = new ResizeObserver(fitChapterTitle);
  titleSizeObserver.observe(chapterHeading);
  doc.fonts.ready.then(fitChapterTitle);
  doc.fonts.addEventListener('loadingdone', fitChapterTitle);
  root.addEventListener('pagehide', () => {
    titleSizeObserver.disconnect();
    doc.fonts.removeEventListener('loadingdone', fitChapterTitle);
  });
  root.addEventListener('pageshow', event => {
    if (event.persisted) {
      titleSizeObserver.observe(chapterHeading);
      doc.fonts.addEventListener('loadingdone', fitChapterTitle);
      fitChapterTitle();
    }
  });

  const overlay = doc.getElementById('quizModeOverlay');
  const examBody = doc.querySelector('#examModeOverlay .qms-body');
  const examCards = [...examBody.children];
  const heading = overlay.querySelector('.qms-title');
  heading.id = 'webQuizOptionsTitle';
  heading.tabIndex = -1;
  heading.textContent = 'Quiz';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', heading.id);

  // Reuse the original Exam controls/listeners, never duplicate the quiz engine.
  const exam = doc.createElement('details');
  exam.className = 'web-exam-options';
  const summary = doc.createElement('summary');
  const title = doc.createElement('strong');
  title.textContent = 'Exam';
  const subtitle = doc.createElement('span');
  subtitle.textContent = '80 quiz, 30 quiz e PDF';
  summary.append(title, subtitle);
  const content = doc.createElement('div');
  content.className = 'web-exam-content';
  exam.append(summary, content);
  const modes = overlay.querySelector('.qms-body');
  modes.prepend(exam);
  const hub = doc.createElement('div');
  hub.className = 'qms-body web-quiz-hub';
  modes.before(hub);
  const magic = root.MagicBookAllQuizMenu.createMagic(() => {
    root.history.pushState({ ...root.history.state, [historyKey]: 'practice' }, '', baseUrl);
    showPractice(true);
    heading.focus();
  }, () => startStudyQuiz());
  const hubClose = doc.createElement('button');
  hubClose.type = 'button';
  hubClose.className = 'figure-detail-close web-quiz-close';
  hubClose.setAttribute('aria-label', 'Chiudi');
  const cross = doc.createElement('img');
  cross.src = '/icons/tmm-close.svg';
  cross.alt = '';
  hubClose.append(cross);
  hubClose.onclick = () => close();
  heading.after(hubClose);

  function showPractice(active) {
    overlay.dataset.quizView = active ? 'practice' : 'hub';
    heading.textContent = active ? 'Fai il quiz' : 'Quiz';
    modes.hidden = !active;
    hub.hidden = active;
    modes.scrollTop = 0;
  }
  summary.addEventListener('click', event => {
    if (!trialGuestMode) return;
    event.preventDefault();
    close({ forNavigation: true });
    openTrialPaywall('Exam');
  });

  let unmount = null, returnFocus = null, baseState, baseUrl, closing = false, restoring = false;
  const historyKey = 'magicBookQuizOptions';

  function reset({ restoreFocus = false } = {}) {
    if (!unmount) return false;
    const parent = overlay.parentNode, next = overlay.nextSibling;
    unmount({ restoreFocus });
    // The shared modal owner removes its node. Retain these canonical controls.
    parent.insertBefore(overlay, next);
    unmount = null;
    overlay.classList.add('hidden');
    overlay.classList.remove('qms-visible');
    hub.replaceChildren();
    examBody.append(...examCards);
    closing = false;
    return true;
  }

  function allowAllQuiz() {
    if (!trialGuestMode) return true;
    close({ forNavigation: true });
    openTrialPaywall('All Quiz');
    return false;
  }

  function open() {
    if (unmount) return;
    closing = false;
    if (!restoring) {
      returnFocus = doc.activeElement;
      baseState = root.history.state;
      baseUrl = root.location.href;
    }
    const book = desktopPreview() && !trialGuestMode &&
      (doc.getElementById('home').dataset.openBook || (!doc.getElementById('chapters').classList.contains('hidden') && 'magic'));
    exam.hidden = book === 'magic' && doc.getElementById('home').dataset.openBook === 'magic';
    const view = restoring ? root.history.state?.[historyKey] : book === 'magic' ? 'practice' : book === 'all' ? 'all' : 'hub';
    if (book === 'magic') hub.replaceChildren();
    else {
      const allQuiz = root.MagicBookAllQuizMenu.create(CHAPTER_TITLES, allowAllQuiz);
      hub.replaceChildren(...(view === 'all' ? [allQuiz] : [magic, allQuiz]));
    }
    showPractice(view === 'practice');
    if (view === 'all') heading.textContent = 'Quiz Book';
    content.append(...examCards);
    exam.open = false;
    subtitle.textContent = trialGuestMode ? 'Richiede accesso completo' : '80 quiz, 30 quiz e PDF';
    if (!restoring) root.history.pushState({ ...baseState, [historyKey]: view }, '', baseUrl);
    unmount = root.MagicBookPopup.mount(overlay, {
      bodyClass: 'qms-open', returnFocus, initialFocus: heading,
      focusable: () => overlay.querySelectorAll('button, summary, a[href], details[open] input'),
      onDismiss: () => close()
    });
    hub.scrollTop = 0;
  }

  function close({ forNavigation = false } = {}) {
    if (!unmount) return false;
    if (forNavigation) {
      root.history.replaceState(baseState, '', baseUrl);
      reset();
      currentScreen = baseState?.screen || 'chapters';
    } else if (!closing) {
      closing = true;
      appActionGate.cancel();
      root.history.back();
    }
    return true;
  }

  root.MagicBookPopup.registerHistoryLayer(event => {
    if (!unmount) {
      if (!event.state?.[historyKey] || root.location.href !== baseUrl || !(trialGuestMode || readStoredSession())) return false;
      appActionGate.cancel();
      restoring = true;
      try { openQuizModeScreen(); } finally { restoring = false; }
      return true;
    }
    const samePage = root.location.href === baseUrl;
    appActionGate.cancel();
    if (samePage && event.state?.[historyKey]) {
      closing = false;
      const view = event.state[historyKey];
      showPractice(view === 'practice');
      if (view === 'all') heading.textContent = 'Quiz Book';
      (view === 'hub' ? magic.querySelector('button') : heading).focus();
      return true;
    }
    reset({ restoreFocus: samePage });
    if (samePage) currentScreen = baseState?.screen || 'chapters';
    return samePage;
  });
  root.addEventListener('pagehide', () => reset());

  for (const [id, view] of [['webStudyButton', 'chapters'], ['webClassButton', 'videos']]) {
    doc.getElementById(id).addEventListener('click', event => {
      // A trial cannot bypass the existing study/video entitlement via a new link.
      if (trialGuestMode) {
        event.preventDefault();
        if (view === 'videos') { openTrialPaywall('Pial sir class'); return; }
        scheduleExclusiveAppNavigation('web-study-trial', null, () => { root.location.href = '/studia-quiz/prova-gratis'; }, 0);
        return;
      }
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      scheduleExclusiveAppNavigation(`web-study-${view}`, null, () => { const href = doc.getElementById(id).href;
        root.location.href = root.MagicRoutes && view==='chapters' && desktopPreview()
          ? root.MagicRoutes.visit('/studia-quiz?view=chapters&bank=magic&from=libreria') : href; }, 0);
    });
  }

  // Supplied GIFs get one short viewing window; controls and labels never move.
  const classButton = doc.getElementById('webClassButton');
  const icon = classButton.querySelector('.lesson-class-icon img');
  const badge = classButton.querySelector('.lesson-new img');
  const reduced = root.matchMedia('(prefers-reduced-motion: reduce)');
  let timer = 0, seen = false;
  function settle() {
    root.clearTimeout(timer); timer = 0;
    classButton.classList.remove('is-introducing');
    if (icon) icon.src = 'assets/easy-video-still.png';
    badge.removeAttribute('src');
  }
  badge.addEventListener('error', settle);
  if (icon) icon.addEventListener('error', () => { icon.style.visibility = 'hidden'; });
  const observer = new IntersectionObserver(entries => {
    if (!entries[0].isIntersecting || doc.hidden || reduced.matches || doc.documentElement.hasAttribute('data-native-motion-paused')) { settle(); return; }
    if (seen) return;
    seen = true;
    if (icon) icon.src = 'icons/easy_video.gif';
    badge.src = 'assets/new-class.gif';
    classButton.classList.add('is-introducing');
    timer = root.setTimeout(settle, 4000);
  });
  observer.observe(classButton);
  reduced.addEventListener('change', settle);
  new MutationObserver(() => {
    if (doc.documentElement.hasAttribute('data-native-motion-paused')) settle();
  }).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-native-motion-paused'] });
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) settle(); });
  root.addEventListener('pagehide', () => { settle(); observer.disconnect(); });
  root.addEventListener('pageshow', event => { if (event.persisted) observer.observe(classButton); });
  root.MagicBookWebStudyActions = Object.freeze({ open, close, reset, refreshSelected });
})(window);
