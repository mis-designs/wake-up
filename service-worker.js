const CACHE_NAME = "magicbook-pwa-v460-success-index";
const STATIC_ASSETS = [
  "/app-routes.js?v=1",
  "/member-library.js?v=1",
  "/home-library-preview.css?v=16-book-taps",
  "/success-book.css?v=3-centered",
  "/assets/fonts/anek-bangla/bengali-500.woff2?v=1",
  "/assets/success-book/cover.webp?v=1",
  "/assets/success-book/magic-cover.webp?v=1",
  "/android-home-compact.css?v=8&hub=1",
  "/android-home-compact.js?v=8",
  "/study-chapter-art.js?v=1",
  "/all-quiz-menu.js?v=3-paths1&hub=1",
  "/icons/native-home-outline.svg?v=1",
  "/icons/figure-video-thinking.png",
  "/icons/figure-video-meaning.svg",
  "/icons/topic-selected.svg",
  "/figure-video-player.js?v=7-figure-clips",
  "/video-cut-playback.mjs?v=1",
  "/figure-video-player.css?v=6-finale",
  "/account-role.js?v=2",
  "/account-role.css?v=1",
  "/icons/video-upload.png",
  "/quiz-video-thumbnail.js?v=1",
  "/tmm-controls.css?v=1",
  "/tmm-controls.js?v=1",
  "/quiz-video.js?v=22-figure-clips",
  "/classroom-scene-editor.js?v=7-figures",
  "/video-gallery.js?v=9-figure-clips",
  "/video-gallery.css?v=6-chapters",
  "/quiz-video.css?v=8-clips",
  "/quiz-video-optimizer.js?v=3-reduction",
  "/quiz-theory-index.js?v=3-all-figure-free",
  "/quiz-theory.js?v=1-protected&media=2",
  "/quiz-theory.css?v=2-white-sticker",
  "/icons/pial_sirr_sticker.png",
  "/quizbank-figures.js?v=3-figure-labels&media=2",
  "/",
  "/index.html",
  "/quiz.html",
  "/icons/favorite_after.png",
  "/icons/audio-start.png",
  "/icons/favorite_before.png",
  "/assets/fonts/ekush/ekush.css?v=1",
  "/assets/fonts/ekush/ekush-regular.woff2?v=1",
  "/quizbank.html",
  "/quizbank.css?v=13-language-actions",
  "/quizbank-sheet.js?v=4-practice",
  "/quiz-english.js?v=1",
  "/quiz-english.css?v=1",
  "/quiz-audio-recorder.js?v=2-study-file",
  "/quiz-audio-recorder.js?v=1",
  "/quiz-audio-recorder.css?v=2-add-voice",
  "/icons/add_voice.png",
  "/quizHelpRuntimeV3Loader.js?v=3.0.3-cancellable",
  "/libreria-font.html",
  "/libreria-font.css?v=3-glass-specimen",
  "/magic-styles.css?v=3-liquid-glass",
  "/icons/magic-sparkles.svg",
  "/privacypolicy.html",
  "/privacy-policy.css?v=1-editorial-policy",
  "/privacy-policy.js?v=1-index-navigation",
  "/assets/fonts/magicbook-bangla-fonts.css?v=1-adorsho",
  "/assets/daisyui.css?v=2-learning-shell",
  "/loading-ui.css?v=4-context&paint=1",
  "/loading-ui.js?v=2-context&paint=1",
  "/style.css?v=78-reader-retry&hub=1",
  "/admin-user-editor.css?v=1",
  "/admin-panel.css?v=2-spacing",
  "/web-study-actions.css?v=16-balanced-home&hub=1",
  "/web-study-actions.js?v=11-desktop-library-paths1",
  "/web-action-effects.js?v=4-lesson-cover",
  "/icons/easy_video.gif",
  "/assets/easy-video-still.png",
  "/assets/new-class.gif",
  "/mobile-experience.css?v=4-admin-scroll",
  "/login-experience.css?v=7-independent",
  "/login-experience.js?v=3-clean",
  "/welcome-page.css?v=4-login-home",
  "/welcome-page.js?v=2-clean",
  "/home-offers.css?v=12-allquiz-deck&books=2",
  "/master-library.js?v=16-master-panorama&books=1",
  "/study-road-motion.mjs?v=1",
  "/study-road-motion.css?v=1",
  "/home-offers.js?v=12-allquiz-deck&art=fbda23c8df0e&books=1",
  "/home-animation.js?v=4-hat&art=fbda23c8df0e&books=1",
  "/home-utilities.js?v=2-admin",
  // HOME_ANIMATION_ASSETS_START
  "/assets/home-animations/catalog.mjs?v=fbda23c8df0e",
  "/icons/Home%20Page%20Animation/Graduation_Hat.svg?v=bf38809e3e4c",
  "/assets/home-animations/40f2b1238323.png?v=6406120541f0",
  // HOME_ANIMATION_ASSETS_END
  "/offer-frequency.mjs?v=3-allquiz",
  "/icons/New%20tag%20button.svg?v=26186f6f0240",
  "/quizbank-home.css?v=5-mobile-caption",
  "/quizbank-home.js?v=4-direct-entry",
  "/quizbank-intro-policy.mjs?v=1",
  "/quizbank-intro.js?v=1-after-entry",
  "/login-signs.mjs?v=1",
  "/greeting-view.mjs?v=1-shared-login",
  "/icons/mdesignstextlogo.png",
  "/android-webview-mode.js?v=7-native-only",
  "/android-app-theme.css?v=14-welcome-split",
  "/assets/fonts/magicbook-latin-fonts.css?v=1",
  "/android-study-shell.css?v=20-liquid&books=1",
  "/android-study-shell.js?v=20-home-motion&local=1",
  "/android-chapter-ring.mjs?v=1",
  "/android-study-atlas.css?v=5",
  "/native-liquid-progress.mjs?v=1",
  "/android-mode-screens.css?v=3-headlight",
  "/android-mode-screens.js?v=2-thumb",
  "/icons/native-chapter-clover.svg",
  "/android-rotary-model.mjs?v=9-local-greetings",
  "/assets/native-chapter-covers.json?v=2",
  "/assets/fonts/norwester/norwester.woff",
  "/assets/fonts/el-messiri/ElMessiri.ttf",
  "/icons/mg_book.svg",
  "/icons/clich_here.svg",
  "/icons/Arrow%20bent%20upword%20icon.svg",
  "/icons/Arrow%20bent%20downward%20icon.svg",
  "/icons/native/lines_left_side.svg",
  "/icons/native/lines_right_side.svg",
  "/icons/native/roudabout.svg",
  "/icons/study_quiz.svg",
  "/video-class.css?v=9-trucchi",
  "/video-class.js?v=11-trucchi-paths1&art=2e0d6787e201",
  "/video-class-model.mjs?v=5-trucchi",
  "/car-indicator.mjs?v=1",
  "/car-indicator.css?v=1",
  "/video-progress.mjs?v=3",
  "/video-player.mjs?v=3",
  "/video-facebook.mjs?v=1",
  "/assets/video-class/teacher.webp?v=2e0d6787e201",
  "/assets/video-class/road-basics.webp",
  "/assets/video-class/danger-signs.webp",
  "/assets/video-class/section-theory.webp",
  "/assets/video-class/section-quiz.webp",
  "/icons/save_before.svg",
  "/icons/save_after.svg",
  "/icons/link_interface_icon.svg",
  "/icons/favorite_section_icon_heart.png",
  "/icons/native-action-scallop.svg",
  "/icons/tmm-close.svg",
  "/icons/do_quiz.svg",
  "/icons/dictionary.svg",
  "/icons/human_talking.png",
  "/icons/more.gif",
  "/icons/exam.svg",
  "/icons/Statistics.png",
  "/icons/errors.png",
  "/magic-dictionary.css?v=1.4.1-dictionary-cleanup&button=wordbook-pairs",
  "/screen-protection.css?v=1.1.0",
  "/offline-notice.css?v=1.0.0",
  "/offline-notice.js?v=1.1.0",
  "/learning-sync.js?v=8-device-only",
  "/italian-display.js?v=1",
  "/audio-focus.js?v=1-resumable-tts",
  "/app-popup.js?v=2",
  "/figure-detail.js?v=8-finale",
  "/figure-detail.js?v=10-photos",
  "/figure-detail.css?v=5-video",
  "/figure-catalog.mjs?v=2-complete",
  "/src/learning-insights.css?v=11-study-results&ui=11-review",
  "/src/learning-insights.js?v=14-home-icons-paths1&ui=9-intact-figures&media=2&review=1&local=1",
  "/homebg.css?v=5-home-offers",
  "/mystyle.css?v=61-shared-recorder&paint=1",
  "/quiz-chrome.css?v=1-outline&navigation=2",
  "/audio-player-ui.css?v=10-web-quiz-slim",
  "/script.js?v=20261214-admin-english-paths1&insights=2&masthead=1&reader=2&start=1&paint=1&books=1",
  "/study-quiz.html",
  "/study-word-reader.js?v=2-feedback",
  "/study-word-reader.css?v=1",
  "/icons/word-lessons-italian-audio.svg",
  "/study-quiz.css?v=63-topic-video&scene=1&pager=1&words=2",
  "/icons/topic-vero.webp",
  "/icons/topic-falso.webp?v=2",
  "/icons/italian_audio.svg",
  "/study-topic-reader.css?v=20-video",
  "/study-topic-reader.js?v=11-video",
  "/study-chapter-index.js?v=4-groups",
  "/study-word-insights.js?v=3",
  "/icons/idea_trucchi.png",
  "/study-quiz.js?v=105-master-panorama&art=2e0d6787e201&media=2&scene=1&index=1&paint=1&pager=1&words=2",
  "/figure-study.css?v=2",
  "/figure-study.js?v=3-headlight-paths1",
  "/figure-study-catalog.mjs?v=2",
  "/figure-study-data.mjs?v=2",
  "/figure-study-notes.mjs?v=1",
  "/quiz-audio-identity.js?v=2-live-catalog-reconcile",
  "/quiz.js?v=20261219-admin-dot&index=1&local=1&paint=1",
  "/icons/help-ascolta.webp",
  "/icons/help-ascolta-still.webp",
  "/icons/help-bangla-flag.webp",
  "/quiz-help.css?v=20261209-allbooks",
  "/quiz-help.js?v=20261219-words",
  "/quiz-surface.css?v=2-start",
  "/quiz-workspace.css?v=1-allbooks",
  "/quiz-live.css?v=3-admin-dot",
  "/quiz-workspace.js?v=3-daylight",
  "/quiz-word-labels.js?v=1",
  "/quiz-illustrations.js?v=1",
  "/patenteGlossaryResolver.js?v=1.0.0",
  "/patenteContextResolverV3.js?v=4.2.0-word-senses",
  "/quizHelpRuntimeV3Loader.js?v=3.0.2-translation-integrity",
  "/quiz-help-preview.js?v=1-personal-bangla-preview-context",
  "/magic-dictionary.js?v=1.4.2-headlight&button=wordbook-pairs",
  "/screen-protection.js?v=1.2.0-paths1",
  "/icons/no-internet.gif",
  "/icons/explain_quiz.svg",
  "/icons/loading_headlight.gif",
  "/icons/loading_backup.gif",
  "/icons/superato.png",
  "/icons/dizionario.png?v=6d8000501111",
  "/icons/statistiche-patente.png?v=bf425fd51a49",
  "/icons/errori-patente.png?v=cfedf73692e7",
  "/icons/go-back.png",
  "/icons/next.png",
  "/icons/back.png",
  "/assets/admin/update.png",
  "/assets/admin/ADMIN_PROFILE_LOGO.jpg",
  "/data/patente/quiz-help-runtime-v2.json",
  "/manifest.webmanifest?v=16",
  "/icons/mg_logo.png",
  "/icons/ui%20mobile.svg",
  "/icons/intro01.jpg?v=20260701",
  "/assets/images/study_quiz_section_cover.png",
  "/assets/fonts/hadi-rounded/hadi-rounded-regular.woff2?v=1",
  "/assets/fonts/adorsho-lipi/adorsho-lipi-regular.woff2?v=1",
  "/assets/fonts/ekushey-lal-sabuj/ekushey-lal-sabuj-regular.woff2?v=1"
];

// Only explicitly versioned, bundled public files are immutable for a release.
// HTML, APIs, manifests, mutable images and explicit reload/no-store requests
// keep their existing network-first behavior.
const VERSIONED_STATIC_ASSETS = new Set(STATIC_ASSETS.filter(asset => {
  const url = new URL(asset, self.location.origin);
  return url.searchParams.has("v") && /\.(?:js|mjs|css|woff2?|ttf|png|jpe?g|svg|webp|gif)$/i.test(url.pathname);
}));
function reusableStaticResponse(response) {
  return response?.ok && !/\b(?:private|no-store)\b/i.test(response.headers.get("Cache-Control") || "");
}

// The full manifest is a cache allowlist, not a download queue. Only the public
// entry shell is installed up front. Other resources are cached as they are used.
const ENTRY_PATHS = new Set([
  "/index.html", "/app-routes.js", "/android-webview-mode.js", "/account-role.js",
  "/app-popup.js", "/screen-protection.js", "/screen-protection.css",
  "/script.js", "/style.css", "/assets/daisyui.css", "/mobile-experience.css",
  "/loading-ui.js", "/loading-ui.css", "/login-experience.css", "/welcome-page.css"
]);

async function installStaticAssets() {
  const cache = await caches.open(CACHE_NAME);
  const previous = (await caches.keys()).filter(key => key.startsWith("magicbook-pwa-") && key !== CACHE_NAME);
  const warm = await Promise.all(previous.map(key => caches.open(key)));
  const entries = STATIC_ASSETS.filter(asset => ENTRY_PATHS.has(asset.split("?")[0]));
  const copy = async asset => {
    if (VERSIONED_STATIC_ASSETS.has(asset)) {
      for (const oldCache of warm) {
        const saved = await oldCache.match(asset);
        if (reusableStaticResponse(saved)) {
          await cache.put(asset, saved);
          return;
        }
      }
    }
    if (ENTRY_PATHS.has(asset.split("?")[0])) await cache.add(asset);
  };
  // Limit concurrent requests, and never fetch optional assets to migrate a cache.
  for (let i = 0; i < entries.length; i += 3) {
    await Promise.allSettled(entries.slice(i, i + 3).map(copy));
  }
  if (warm.length) {
    const optional = [...VERSIONED_STATIC_ASSETS].filter(asset => !ENTRY_PATHS.has(asset.split("?")[0]));
    await Promise.allSettled(optional.map(copy));
  }
}

self.addEventListener("install", event => {
  event.waitUntil(
    installStaticAssets().catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys
        .filter(key => key.startsWith("magicbook-pwa-") && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (url.origin === self.location.origin && request.mode !== "navigate"
    && !["reload", "no-store", "no-cache"].includes(request.cache)
    && !request.headers.has("Authorization")
    && VERSIONED_STATIC_ASSETS.has(url.pathname + url.search)) {
    event.respondWith((async () => {
      let cache;
      let saved;
      try {
        cache = await caches.open(CACHE_NAME);
        saved = await cache.match(request);
      } catch (_) { /* Private mode/quota errors must not prevent an online load. */ }
      if (reusableStaticResponse(saved)) return saved;
      const response = await fetch(request);
      if (cache && reusableStaticResponse(response)) {
        event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
      }
      return response;
    })());
    return;
  }

  if (request.mode === "navigate" && (url.pathname === "/index.html" || url.pathname === "/quiz.html")) {
    event.respondWith(Response.redirect("/", 302));
    return;
  }

  const route = url.pathname;
  const fallbackPage = /^\/(?:quiz-book|quizbank)\/.+\/quiz$/.test(route) || /^\/quiz-book\/quiz(?:\/|$)/.test(route) || route==='/quizbank/quiz'
    ? "/quiz.html"
    : /^\/quizbank\//.test(route) ? "/quizbank.html"
    : route==='/quiz-book' ? "/index.html"
    : /^\/(?:quiz-book\/|magic-book\/studia(?:\/|$)|studia(?:\/|$)|video(?:\/|$)|figure(?:\/|$))/.test(route)
    ? "/study-quiz.html"
    : route==='/admin/aula' || route==='/aula' ? '/aula.html'
    : url.pathname === "/quizbank" || url.pathname === "/quizbank.html"
    ? "/quizbank.html"
    : url.pathname.startsWith("/privacypolicy")
    ? "/privacypolicy.html"
    : url.pathname.startsWith("/libreria-font")
      ? "/libreria-font.html"
    : url.pathname.startsWith("/studia-quiz")
      ? "/study-quiz.html"
      : url.pathname.startsWith("/quiz")
        ? "/quiz.html"
        : "/index.html";

  // The admin recorder must always receive the current Permissions-Policy
  // header. Never serve or store an older cached copy of this page.
  if (/^\/admin\/audio(?:\/|$)/.test(url.pathname) || url.pathname === "/aggiungi-spiegazioni" || url.pathname === "/aggiungi-spiegazioni.html") {
    event.respondWith(fetch(request, { cache: "no-store" }));
    return;
  }

  event.respondWith(
    fetch(request)
      .then(response => {
        if (request.mode === "navigate" && !response.ok) {
          return caches.match(fallbackPage)
            .then(cached => cached || response);
        }

        if (url.origin === self.location.origin && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => {
        if (request.mode === "navigate") {
          return caches.match(fallbackPage).then(cached => cached || Response.error());
        }
        return caches.match(request).then(cached => cached || Response.error());
      })
  );
});
