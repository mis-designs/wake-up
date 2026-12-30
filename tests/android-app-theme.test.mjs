import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const theme = read("android-app-theme.css");
const marker = read("android-webview-mode.js");
const app = read("script.js");
const worker = read("service-worker.js");

const pages = [
  "index.html",
  "quiz.html",
  "study-quiz.html",
  "aggiungi-spiegazioni.html",
  "libreria-font.html",
  "privacypolicy.html"
];

function rgb(hex) {
  const value = hex.replace("#", "");
  return [0, 2, 4].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16));
}

function luminance(hex) {
  const channels = rgb(hex).map((value) => {
    const normalized = value / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground, background) {
  const light = Math.max(luminance(foreground), luminance(background));
  const dark = Math.min(luminance(foreground), luminance(background));
  return (light + 0.05) / (dark + 0.05);
}

test("the installed-app palette uses the supplied role colors and stays WebView-scoped", () => {
  for (const token of ["#F5F5F7", "#1D1D1F", "#AAAAAA", "#007AFF", "#076AE0", "#69696E", "#76767A"]) {
    assert.match(theme, new RegExp(token, "i"));
  }

  assert.match(theme, /^html\.android-webview\s*\{/m);
  assert.doesNotMatch(theme, /(^|\})\s*:root\s*\{/m);
  assert.doesNotMatch(theme, /(^|\})\s*body\s*\{/m);
  assert.match(theme, /semantic status colors[\s\S]*remain owned/i);
});

test("the app marker precedes styles; only named route variants may follow the theme", () => {
  assert.match(marker, /MagicBookViewer/);
  assert.match(marker, /classList\.add\("android-webview"\)/);
  assert.match(marker, /dataset\.appPalette = "aura-fluid"/);

  for (const page of pages) {
    const html = read(page);
    const markerIndex = html.indexOf("/android-webview-mode.js?v=7-native-only");
    const firstStylesheetIndex = html.indexOf('rel="stylesheet"');
    // The standalone quiz uses the shared quiz workspace instead of the study shell.
    const themeIndex = html.indexOf(page === "quiz.html" ? "quiz-workspace.css?v=1-allbooks" : "/android-app-theme.css?v=14-welcome-split");
    assert.ok(themeIndex > firstStylesheetIndex, page);
    const stylesAfterTheme = [...html.slice(themeIndex).matchAll(/rel="stylesheet" href="([^"?]+)(?:\?[^"]+)?"/g)].map(match => match[1]);
    const routeStyles = {
      "index.html": ["/android-study-shell.css", "/welcome-page.css", "/home-offers.css", "/android-mode-screens.css", "/quizbank-home.css", "/home-library-preview.css", "/success-book.css", "/account-role.css", "/magic-reels-entry.css", "/video-gallery.css", "/quiz-video.css", "figure-video-player.css", "/tmm-controls.css", "/android-home-compact.css"],
      "quiz.html": ["quiz-theory.css", "/quiz-video.css", "figure-video-player.css", "/tmm-controls.css", "quiz-live.css", "/quiz-english.css"],
      "study-quiz.html": ["/quiz-video.css", "figure-video-player.css", "/tmm-controls.css", "/quiz-english.css"],
      "aggiungi-spiegazioni.html": ["figure-video-player.css", "/tmm-controls.css"]
    };
    // The tutorial stylesheet is present once for each lazy entry, outside the live quiz.
    if (page === "index.html") {
      for (const part of ["welcome", "home"]) {
        assert.ok(html.includes(`<template data-part-style="${part}"><link rel="stylesheet" href="/video-tutorial.css?v=3-icons"></template>`));
        routeStyles[page].push("/video-tutorial.css");
      }
    }
    assert.deepEqual(stylesAfterTheme, routeStyles[page] || []);
    if (["index.html", "study-quiz.html"].includes(page)) {
      const atlasIndex = html.indexOf("/android-study-atlas.css?v=5");
      assert.ok(atlasIndex > markerIndex && atlasIndex < themeIndex);
    }

    assert.ok(markerIndex >= 0, `${page} must load the WebView marker`);
    assert.ok(markerIndex < firstStylesheetIndex, `${page} must mark the app before CSS`);
    const studyIndex = html.indexOf("/android-study-shell.css?v=20-liquid");
    if (page === "index.html") {
      assert.ok(studyIndex > themeIndex);
      const modesIndex = html.indexOf("/android-mode-screens.css?v=3-headlight");
      assert.ok(modesIndex > studyIndex);
      const introIndex = html.indexOf('/quizbank-home.css?v=5-mobile-caption');
      assert.ok(introIndex > modesIndex);
    } else if (page === "quiz.html") {
      const surfaceIndex = html.indexOf("quiz-surface.css?v=2-start");
      assert.ok(surfaceIndex > markerIndex && surfaceIndex < themeIndex);
      assert.equal(html.includes("android-app-theme.css"), false);
      assert.equal(studyIndex, -1);
    } else {
      assert.equal(studyIndex, -1);
    }
  }
});

test("the app theme assets are available offline", () => {
  assert.match(worker, /\/android-study-atlas\.css\?v=5/);
  assert.match(worker, /\/android-webview-mode\.js\?v=7-native-only/);
  assert.match(worker, /\/android-app-theme\.css\?v=14-welcome-split/);
});

test("primary app color pairings meet WCAG AA for normal text", () => {
  const token = (name) => {
    const match = theme.match(new RegExp("--app-palette-" + name + ":\\s*(#[0-9a-f]{6});", "i"));
    assert.ok(match, `missing literal palette token: ${name}`);
    return match[1];
  };
  for (const role of ["surface", "background", "paper"]) {
    assert.ok(contrast(token("text"), token(role)) >= 4.5, `dark text on ${role} must pass AA`);
    assert.ok(contrast(token("muted"), token(role)) >= 4.5, `supporting text on ${role} must pass AA`);
  }
  assert.ok(contrast(token("border"), token("background")) >= 3, "structural border must be visible");
  for (const role of ["primary", "secondary"]) {
    assert.ok(contrast(token(`on-${role}`), token(role)) >= 4.5, `white labels on ${role} must pass AA`);
  }
  assert.ok(contrast(token("primary"), token("background")) >= 4.5, "selected chapter must pass AA");
  assert.ok(contrast(token("primary-strong"), token("background")) >= 4.5, "brand foreground must pass AA on the canvas");
  assert.match(theme, /\.privacy-hero h1 em,[^{}]+\{\s*color: var\(--app-palette-primary-strong\)/);
  assert.match(marker, /getComputedStyle\(root\)\.getPropertyValue\("--app-palette-primary"\)/);
});

test("Aura drag follows the pointer, resists edges and keeps a non-drag alternative", () => {
  assert.match(app, /dataset\.appPalette === "aura-fluid"/);
  assert.match(app, /function getResistedDragOffset\(rawDelta\)/);
  assert.match(app, /cardDragVelocity \* AURA_DRAG_PROJECTION_MS/);
  assert.match(app, /requestAnimationFrame\(\(\) =>/);
  assert.match(app, /pointercancel", e => endDrag\(e, true\)/);
  assert.match(app, /document\.createElement\("button"\)/);
  assert.match(app, /card\.tabIndex = isSelected \? 0 : -1/);
  assert.match(app, /e\.key === "Home"/);
  assert.match(app, /e\.key === "End"/);
  assert.match(theme, /\.chapter-card\.is-drag-preview/);
  assert.match(theme, /@media \(prefers-reduced-motion: reduce\)/);
});

test("thin section-only chrome is an Android variant, not a browser title rewrite", () => {
  assert.match(theme, /html\.android-webview \.app-header \{ height: 48px/);
  assert.match(theme, /html\.android-webview #learningInsightsScreen \.li-topbar \{ height: calc\(var\(--li-topbar-height\)/);
  assert.match(theme, /html\.android-webview \.admin-title small \{ display: none/);
  assert.match(read('src/learning-insights.js'), /classList\.contains\("android-webview"\) \? \(isErrors \? "Errori" : "Statistiche"\) : "Magic Book"/);
});
