// Public tutorial. The chapter starts are rounded down from the supplied subtitles.
// A cue is a position in this one video, never a request for another lesson.
const tutorial = { provider: 'youtube', id: 'DBl6x2K2Swc' };
const chapters = [
  [0, 'পরিচিতি'],
  [24, 'প্যাকেজ ও দাম'],
  [46, 'ফোন নম্বর দিয়ে লগইন'],
  [76, 'প্রোফাইল, মেয়াদ ও সেটিংস'],
  [88, 'কুইজ ব্যাংক ও প্রশ্নপত্র'],
  [105, 'অডিও ও বাংলা অনুবাদ'],
  [128, 'কুইজ শুরু ও উত্তর দেখার নিয়ম'],
  [160, 'লেখা ছোট বা বড় করা'],
  [172, 'সত্য বা মিথ্যা বেছে নেওয়া'],
  [201, 'ফলাফল ও ভুলের ব্যাখ্যা'],
  [216, 'সাকসেস বুক পড়া'],
  [247, 'কুইজ বুক পরিচিতি'],
  [270, 'অধ্যায় ধরে কুইজ শেখা'],
  [302, 'ছবি ও প্রশ্নের ব্যাখ্যা'],
  [326, 'বিষয়ভিত্তিক কুইজ দেওয়া'],
  [348, 'ম্যাজিক বুক পড়া'],
  [395, 'ম্যাজিক বুকের প্রশ্ন ও অডিও'],
  [421, 'প্রশ্নের ভিডিও ব্যাখ্যা'],
  [439, 'মিশ্র ও এক অধ্যায়ের কুইজ'],
  [462, 'একাধিক অধ্যায় বেছে নেওয়া'],
  [480, 'অভিধান ও উচ্চারণ'],
  [502, 'পড়াশোনার অগ্রগতি'],
  [512, 'ভুল প্রশ্ন আবার দেখা'],
  [521, 'পিয়াল স্যারের ক্লাস'],
  [564, 'অ্যাক্সেস ও নবায়ন']
];

const dialog = document.getElementById('videoTutorial');
const closeButton = dialog.querySelector('.tutorial-close');
const stage = dialog.querySelector('.tutorial-frame');
const loader = dialog.querySelector('.magic-loading-indicator');
const failure = dialog.querySelector('.tutorial-error');
const caption = dialog.querySelector('.tutorial-caption span');
const hint = caption.textContent;
const list = dialog.querySelector('nav');
const digits = n => String(n).padStart(2, '0').replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);

let session, selected, sourceUrl, unwatch;
const buttons = chapters.map(([seconds, title]) => {
  const button = document.createElement('button');
  const time = document.createElement('span');
  time.textContent = digits(Math.floor(seconds / 60)) + ':' + digits(seconds % 60);
  button.type = 'button';
  button.append(time, title);
  list.append(button);
  button.addEventListener('click', () => jump(seconds));
  return button;
});

function highlight(seconds) {
  let index = chapters.length - 1;
  while (index > 0 && seconds < chapters[index][0]) index--;
  if (selected === buttons[index]) return;
  selected?.removeAttribute('aria-current');
  selected = buttons[index];
  selected.setAttribute('aria-current', 'time');
}

function stop() {
  const old = session;
  session = null;
  clearTimeout(old?.timeout);
  clearInterval(old?.clock);
  try { old?.player?.destroy(); } catch { /* The frame may already be detached. */ }
  stage.replaceChildren();
  loader.hidden = true;
}

function fail() {
  stop();
  const link = failure.querySelector('a');
  link.hidden = !navigator.onLine;
  link.href = 'https://www.youtube.com/watch?v=' + tutorial.id + '&t=' + chapters[buttons.indexOf(selected)][0] + 's';
  failure.querySelector('p').textContent = navigator.onLine
    ? 'ভিডিওটি চালানো যায়নি।' : 'ইন্টারনেট সংযোগ নেই। সংযোগ ফিরে এলে আবার চেষ্টা করুন।';
  failure.hidden = false;
}

function play(s, seek) {
  if (document.hidden || s !== session) return;
  caption.textContent = hint;
  if (seek) s.player.seekTo(s.seconds, true);
  s.player.playVideo();
}

function jump(seconds) {
  highlight(seconds);
  if (!session) return start(seconds);
  session.seconds = seconds;
  // Repeated taps during startup replace the pending cue without starting more players.
  if (session.ready) play(session, true);
}

async function start(seconds) {
  const s = session = { seconds };
  const current = () => session === s && dialog.open;
  const error = () => { if (current()) fail(); };
  failure.hidden = true;
  caption.textContent = hint;
  highlight(seconds);
  if (!navigator.onLine) return fail();
  loader.hidden = false;
  s.timeout = setTimeout(error, 18000);
  try {
    const [{ embedSource }, { loadYouTubeAPI }] = await Promise.all([
      import('./video-class-model.mjs?v=5-trucchi'), import('./video-player.mjs?v=3')
    ]);
    if (!current()) return;
    const YT = await loadYouTubeAPI();
    if (!current()) return;
    const initial = s.seconds;
    const url = new URL(embedSource(tutorial, location.origin, { start: initial }));
    url.searchParams.set('hl', 'bn');
    const frame = document.createElement('iframe');
    frame.title = 'ম্যাজিক বুক ব্যবহারের ভিডিও টিউটোরিয়াল';
    frame.allow = 'autoplay; encrypted-media; fullscreen';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.src = url.href;
    stage.replaceChildren(frame);
    s.player = new YT.Player(frame, {
      host: url.origin,
      events: {
        onReady() {
          if (!current()) return;
          clearTimeout(s.timeout);
          loader.hidden = true;
          s.ready = true;
          play(s, s.seconds !== initial);
        },
        onStateChange({data}) {
          if (!current()) return;
          clearInterval(s.clock);
          if (s.ready) {
            clearTimeout(s.timeout);
            // A stalled seek must leave the learner a way to retry the same topic.
            if (data === 3 && !document.hidden) s.timeout = setTimeout(error, 35000);
          }
          if (data === 1 && document.hidden) { s.player.pauseVideo(); return; }
          if (data === 1) {
            caption.textContent = hint;
            s.clock = setInterval(() => {
              if (current() && !document.hidden) highlight(s.player.getCurrentTime());
            }, 500);
          }
          if (data === 2 || data === 0) highlight(s.player.getCurrentTime());
        },
        onAutoplayBlocked() { if (current()) caption.textContent = 'ভিডিওতে প্লে বাটন চাপুন'; },
        onError: error
      }
    });
  } catch { error(); }
}

function dismiss() {
  stop();
  unwatch?.disconnect();
  unwatch = null;
  dialog.close();
}

function close() {
  if (!dialog.open) return;
  dismiss();
  if (history.state?.videoTutorial && location.href === sourceUrl) history.back();
  else sourceUrl = null;
}

window.MagicBookPopup?.registerHistoryLayer(() => {
  if (!sourceUrl) return false;
  const same = location.href === sourceUrl;
  sourceUrl = null;
  dismiss();
  return same;
});

document.addEventListener('click', event => {
  const trigger = event.target.closest('[data-tutorial]');
  if (!trigger || dialog.open || document.hidden) return;
  sourceUrl = location.href;
  if (window.MagicBookPopup && !history.state?.videoTutorial) {
    history.pushState({ ...history.state, videoTutorial: true }, '', sourceUrl);
  }
  dialog.showModal();
  list.scrollTop = 0;
  dialog.scrollTop = 0;
  const owner = trigger.closest('#home, #login, #landing, #nativeStudyDock');
  if (owner) {
    unwatch = new MutationObserver(() => {
      if (owner.hidden || owner.classList.contains('hidden')) {
        sourceUrl = null;
        dismiss();
      }
    });
    unwatch.observe(owner, { attributes: true, attributeFilter: ['class', 'hidden'] });
  }
  start(0);
});

failure.querySelector('button').addEventListener('click', () => {
  if (!session) start(chapters[buttons.indexOf(selected)][0]);
});
closeButton.addEventListener('click', close);
dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const r = dialog.getBoundingClientRect();
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) close();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden || !session) return;
  if (!session.ready) { close(); return; }
  clearTimeout(session.timeout);
  clearInterval(session.clock);
  session.player.pauseVideo();
});
window.addEventListener('offline', () => { if (session) fail(); });
window.addEventListener('magicbook:before-offline-notice', close);
window.addEventListener('pagehide', () => { sourceUrl = null; dismiss(); });
window.addEventListener('magicbook:logout', close);
