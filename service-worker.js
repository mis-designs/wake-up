const CACHE_NAME = "magicbook-pwa-v507-reader-zoom";
const STATIC_ASSETS = [
  "/app-routes.js?v=1",
  "/member-profile.js?v=6-install&plans=2",
  "/member-library.js?v=2-tools",
  "/home-library-preview.css?v=16-book-taps&tools=3",
  "/success-book.css?v=3-centered",
  "/assets/fonts/anek-bangla/bengali-500.woff2?v=1",
  "/assets/fonts/anek-bangla/bengali-600.woff2?v=1",
  "/video-tutorial.css?v=3-icons",
  "/video-tutorial.js?v=1",
  "/road-demo.js?v=3&lite=1",
  "/road-demo.css?v=4-halo",
  "/assets/success-book/cover.webp?v=1",
  "/assets/success-book/magic-cover.webp?v=1",
  "/assets/success-book/quiz-cover.webp?v=4d1ad1be03b1",
  "/icons/new_quiz_book_cover_2027.webp?v=49d80029c5b1",
  "/android-home-compact.css?v=8&hub=1",
  "/android-home-compact.js?v=8",
  "/study-chapter-art.js?v=1",
  "/all-quiz-menu.js?v=3-paths1&hub=2&included=1",
  "/icons/native-home-outline.svg?v=1",
  "/icons/figure-video-thinking.png",
  "/icons/figure-video-meaning.svg",
  "/icons/topic-selected.svg",
  "/figure-video-player.js?v=12-parts",
  "/figure-parts.mjs?v=1",
  "/figure-cut-player.mjs?v=1",
  "/classroom-clip-media.js?v=4-parts",
  "/video-cut-playback.mjs?v=1",
  "/figure-video-player.css?v=8-parts",
  "/account-role.js?v=3-study-admin",
  "/account-role.css?v=1",
  "/magic-reels-entry.css?v=1",
  "/icons/video-upload.png",
  "/quiz-video-thumbnail.js?v=1",
  "/tmm-controls.css?v=1",
  "/tmm-controls.js?v=1",
  "/quiz-video.js?v=27-parts&lite=1",
  "/video-episodes.mjs?v=1",
  "/classroom-scene-editor.js?v=8-parts",
  "/video-gallery.js?v=11-parts&lite=1",
  "/video-gallery.css?v=6-chapters",
  "/quiz-video.css?v=10-parts",
  "/quiz-video-optimizer.js?v=4-episodes",
  "/quiz-theory-index.js?v=3-all-figure-free",
  "/quiz-theory.js?v=1-protected&media=2",
  "/quiz-theory.css?v=2-white-sticker",
  "/icons/pial_sirr_sticker.png",
  "/quizbank-figures.js?v=3-figure-labels&media=3&letters=2",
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
  "/quiz-english.js?v=1&voice=2",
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
  "/loading-ui.css?v=4-context&paint=1&lite=1",
  "/loading-ui.js?v=2-context&paint=1&lite=1",
  "/style.css?v=78-reader-retry&hub=2&offer=1&chapters=2&zoom=1",
  "/starter-offer.js?v=2-january",
  "/admin-user-editor.css?v=1&included=1",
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
  "/welcome-page.css?v=7-phone-books&offer=2-x32&plans=2",
  "/welcome-page.js?v=5-all-chapters&offer=2-x32&lite=1",
  "/join-offer.js?v=2-x32&lite=1",
  "/assets/group-x32.jpg?v=2a4cc8ab0159",
  "/home-offers.css?v=12-allquiz-deck&books=5&brand=2&dock=2",
  "/master-library.js?v=22-phone",
  "/app-install.mjs?v=5-phone",
  "/app-install.css?v=4",
  "/study-road-motion.mjs?v=1",
  "/study-road-motion.css?v=1",
  "/home-offers.js?v=12-allquiz-deck&art=fbda23c8df0e&books=1&join=2",
  "/home-animation.js?v=4-hat&art=fbda23c8df0e&books=1",
  "/home-utilities.js?v=2-admin",
  "/icons/new-product.png?v=4a7cb69839df",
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
  "/android-study-shell.css?v=20-liquid&books=2",
  "/android-study-shell.js?v=20-home-motion&local=1&tools=2",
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
  "/video-class.js?v=11-trucchi-paths1&art=2e0d6787e201&lite=1",
  "/video-class-model.mjs?v=5-trucchi",
  "/car-indicator.mjs?v=1",
  "/car-indicator.css?v=1",
  "/video-progress.mjs?v=3",
  "/video-progress.mjs?v=4",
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
  "/magic-dictionary.css?v=1.4.1-dictionary-cleanup&button=wordbook-pairs&lessons=1",
  "/screen-protection.css?v=1.1.0",
  "/offline-notice.css?v=1.0.0",
  "/offline-notice.js?v=1.1.0&lite=1",
  "/learning-sync.js?v=8-device-only",
  "/italian-display.js?v=1",
  "/audio-focus.js?v=1-resumable-tts&effects=1",
  "/app-popup.js?v=2",
  "/figure-detail.js?v=8-finale",
  "/figure-detail.js?v=10-photos",
  "/figure-detail.css?v=5-video",
  "/figure-catalog.mjs?v=2-complete",
  "/src/learning-insights.css?v=11-study-results&ui=11-review",
  "/src/learning-insights.js?v=14-home-icons-paths1&ui=9-intact-figures&media=2&review=1&local=1&lookup=1&lite=1",
  "/homebg.css?v=5-home-offers",
  "/mystyle.css?v=61-shared-recorder&paint=1&review=1",
  "/quiz-chrome.css?v=1-outline&navigation=2",
  "/audio-player-ui.css?v=10-web-quiz-slim",
  "/script.js?v=20261221-private&books=4&reels=2&offer=1&brand=2&included=1&check=1&install=2&lite=1&plans=2&zoom=1",
  "/study-quiz.html",
  "/italian-speech.js?v=1&voice=2",
  "/study-word-reader.js?v=10-sheets",
  "/illustrated-sheets.mjs?v=1",
  "/icons/confronta.png",
  "/icons/impara-parole.png",
  "/assets/video-class/study-chapters/chapter-02.webp",
  "/study-word-reader.css?v=10-insets",
  "/icons/word-lessons-italian-audio.svg",
  "/study-quiz.css?v=67-word-card",
  "/icons/topic-vero.webp",
  "/icons/topic-falso.webp?v=2",
  "/icons/italian_audio.svg",
  "/study-topic-reader.css?v=21-soft-dock",
  "/study-topic-reader.js?v=17-preferences&lite=1",
  "/study-chapter-index.js?v=4-groups",
  "/study-word-insights.js?v=4-bn",
  "/icons/idea_trucchi.png",
  "/study-quiz.js?v=107-study-admin&art=2e0d6787e201&layout=2&included=1&words=3&check=1&series=1&letters=2&moments=5&lite=1&voice=2&lessons=1",
  "/figure-study.css?v=2",
  "/figure-study.js?v=3-headlight-paths1&lite=1",
  "/figure-study-catalog.mjs?v=2",
  "/figure-study-data.mjs?v=2",
  "/figure-study-notes.mjs?v=1",
  "/quiz-audio-identity.js?v=2-live-catalog-reconcile",
  "/quiz.js?v=20261219-admin-dot&index=1&local=1&paint=2&layout=2&review=1&included=1&fit=2&edge=1&lookup=1&series=1&letters=2&moments=5&lite=1&voice=2",
  "/icons/help-ascolta.webp",
  "/icons/help-ascolta-still.webp",
  "/icons/help-bangla-flag.webp",
  "/quiz-help.css?v=20261209-allbooks",
  "/quiz-help.js?v=20261219-words&reading=2",
  "/quiz-surface.css?v=2-start",
  "/quiz-workspace.css?v=1-allbooks",
  "/quiz-live.css?v=15-edge-glow",
  "/quiz-workspace.js?v=10-edge-glow",
  "/icons/corretto.webp?v=6452c2b8273c",
  "/icons/sbagliato.webp?v=3147e0ad9ef6",
  "/quiz-word-labels.js?v=1",
  "/quiz-illustrations.js?v=1",
  "/patenteGlossaryResolver.js?v=1.0.0",
  "/patenteContextResolverV3.js?v=4.2.0-word-senses",
  "/quizHelpRuntimeV3Loader.js?v=3.0.2-translation-integrity",
  "/quiz-help-preview.js?v=1-personal-bangla-preview-context",
  "/magic-dictionary.js?v=1.4.2-headlight&button=wordbook-pairs&voice=it2&lite=1&lessons=1",
  "/screen-protection.js?v=1.2.0-paths1",
  "/icons/compact-v1/no-internet.webp",
  "/icons/explain_quiz.svg",
  "/icons/compact-v1/loading_headlight.webp",
  "/icons/compact-v1/loading_backup.webp",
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

// Cache Storage does not enforce HTTP caching directives. Only public, bundled
// resources with an exact manifest URL may be read, written or migrated.
const PUBLIC_FILES = new Set(STATIC_ASSETS.filter(asset =>
  /\.(?:js|mjs|css|woff2?|ttf|png|jpe?g|svg|webp|gif)$/i.test(new URL(asset, self.location.origin).pathname)));
const VERSIONED_STATIC_ASSETS = new Set([...PUBLIC_FILES].filter(asset =>
  asset.startsWith("/icons/compact-v1/") || new URL(asset, self.location.origin).searchParams.has("v")));
function bypassStorage(request) {
  return ["no-store","no-cache","reload","only-if-cached"].includes(request.cache) ||
    ["Authorization","X-Quiz-Session","Range","If-Range","X-TMM-Vocabulary-Proof"].some(name => request.headers.has(name)) ||
    /\bno-cache\b/i.test(request.headers.get("Pragma") || "") ||
    /\b(no-store|no-cache)\b/i.test(request.headers.get("Cache-Control") || "");
}
function reusableStaticResponse(response, asset) {
  if (response?.status !== 200 || response.redirected) return false;
  if (response.url && response.url !== new URL(asset, self.location.origin).href) return false;
  const h = response.headers;
  if (/\b(private|no-store|no-cache)\b/i.test(h.get("Cache-Control") || "") ||
      h.has("Content-Range") || h.has("Set-Cookie") ||
      (h.get("Vary") || "").split(",").some(key => key.trim() && !/^accept-encoding$/i.test(key.trim()))) return false;
  const type = (h.get("Content-Type") || "").split(";")[0].toLowerCase().trim();
  const path = asset.split("?")[0];
  if (/\.m?js$/.test(path)) return /^(text|application)\/(java|ecma)script$/.test(type);
  if (path.endsWith(".css")) return type === "text/css";
  if (/\.(woff2?|ttf)$/.test(path)) return /^font\/(woff2?|ttf)$/.test(type);
  return type.startsWith("image/");
}

// The browser already loaded the no-store document. Do not fetch it again.
const ENTRY_PATHS = new Set([
  "/app-routes.js", "/android-webview-mode.js", "/account-role.js",
  "/app-popup.js", "/screen-protection.js", "/screen-protection.css",
  "/script.js", "/style.css", "/assets/daisyui.css", "/mobile-experience.css",
  "/loading-ui.js", "/loading-ui.css", "/login-experience.css", "/welcome-page.css"
]);

async function installStaticAssets() {
  const cache = await caches.open(CACHE_NAME);
  const previous = (await caches.keys()).filter(key => key.startsWith("magicbook-pwa-") && key !== CACHE_NAME);
  const warm = new Map();
  for (const key of previous) {
    try {
      const oldCache = await caches.open(key);
      for (const request of await oldCache.keys()) {
        const url = new URL(request.url);
        const asset = url.pathname + url.search;
        if (url.origin === self.location.origin && VERSIONED_STATIC_ASSETS.has(asset) &&
            !bypassStorage(request) && !warm.has(asset)) warm.set(asset,oldCache);
      }
    } catch { /* An unavailable old cache cannot block the new release. */ }
  }
  const entries = [...PUBLIC_FILES].filter(asset => ENTRY_PATHS.has(asset.split("?")[0]));
  const copy = async asset => {
    const oldCache = warm.get(asset);
    if (oldCache) {
      try {
        const saved = await oldCache.match(asset);
        if (reusableStaticResponse(saved, asset)) {
          await cache.put(asset, saved);
          return;
        }
      } catch { /* Fetch entry files normally when migration fails. */ }
    }
    if (!ENTRY_PATHS.has(asset.split("?")[0])) return;
    const fresh = await fetch(asset, {credentials:"omit", redirect:"error"});
    if (reusableStaticResponse(fresh, asset)) await cache.put(asset, fresh);
  };
  for (let i = 0; i < entries.length; i += 3) {
    await Promise.allSettled(entries.slice(i, i + 3).map(copy));
  }
  // Inspect only URLs actually present. Keep the memory footprint bounded
  // even when a previous installation contains hundreds of public images.
  const available = [...warm.keys()].filter(asset => !ENTRY_PATHS.has(asset.split("?")[0]));
  for (let i = 0; i < available.length; i += 6) {
    await Promise.allSettled(available.slice(i, i + 6).map(copy));
  }
}

self.addEventListener("install", event => {
  event.waitUntil(installStaticAssets().catch(() => {}));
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

// Never re-open a previous user's page on a failed navigation. This response
// contains no account data, URL interpolation or dependencies on the network.
function offlinePage() {
  return new Response(`<!doctype html><html lang="it"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Magic Book · Connessione</title>
    <style>body{display:grid;place-items:center;min-height:100svh;margin:0;text-align:center;background:#f4faf7;color:#123e34;font:16px/1.5 system-ui,sans-serif}
    main{max-width:23em;padding:24px}strong{letter-spacing:.15em}h1{font-size:1.55em}a{display:block;margin:24px auto;padding:13px;border-radius:14px;color:#fff;background:#07634d;font-weight:650;text-decoration:none}</style>
    <main><strong>MAGIC BOOK</strong><h1>Connessione interrotta</h1>
    <p>Controlla la rete e riprova.</p><p lang="bn">ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।</p>
    <a href="">Riprova · <span lang="bn">আবার চেষ্টা করুন</span></a></main>
    <script>addEventListener("online",()=>location.reload(),{once:true})</script></html>`, {
    status:503,
    headers:{
      "Content-Type":"text/html; charset=utf-8", "Cache-Control":"no-store", "Referrer-Policy":"no-referrer",
      "Content-Security-Policy":"default-src 'none'; script-src 'sha256-f+Im3F4BDl8Iep+E++XvuZw/VTakbC7LtbflgjJ6T1g='; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    }
  });
}

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    if (url.pathname === "/index.html" || url.pathname === "/quiz.html") {
      event.respondWith(Response.redirect(self.location.origin + "/", 302));
      return;
    }
    // Preserve the server's status and Permissions-Policy, including admin recording.
    event.respondWith(fetch(request, {cache:"no-store"}).catch(offlinePage));
    return;
  }

  const asset = url.pathname + url.search;
  if (!PUBLIC_FILES.has(asset) || bypassStorage(request)) return;
  event.respondWith((async () => {
    const versioned = VERSIONED_STATIC_ASSETS.has(asset);
    const savedFile = async () => {
      try {
        const cache = await caches.open(CACHE_NAME);
        const saved = await cache.match(asset);
        if (reusableStaticResponse(saved,asset)) return saved;
      } catch { /* Quota errors must not block an online load. */ }
    };
    if (versioned) {
      const copy = await savedFile();
      if (copy) return copy;
    }
    let response;
    try { response = await fetch(request); }
    catch (error) {
      // Unversioned files only need a storage read when the network is down.
      if (!versioned) {
        const fallback = await savedFile();
        if (fallback) return fallback;
      }
      throw error;
    }
    // Keep only the public key. Request headers can contain device identifiers.
    const copy = reusableStaticResponse(response,asset) ? response.clone() : null;
    event.waitUntil(caches.open(CACHE_NAME).then(cache =>
      copy ? cache.put(asset,copy) : cache.delete(asset)
    ).catch(()=>{}));
    return response;
  })());
});
