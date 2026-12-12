(() => {
  'use strict';

  function coverUrl(chapter) {
    return '/assets/video-class/study-chapters/chapter-' + String(chapter).padStart(2, '0') + '.webp';
  }

  function coverImage(chapter, className) {
    const image = new Image();
    image.alt = '';
    image.className = className;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', () => { image.hidden = true; }, { once: true });
    image.src = coverUrl(chapter);
    return image;
  }

  window.MagicBookChapterArt = Object.freeze({ coverUrl, coverImage });
})();
