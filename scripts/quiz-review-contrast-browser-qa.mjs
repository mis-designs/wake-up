// Run with PLAYWRIGHT_PATH pointing to Playwright and optionally BROWSER_CHANNEL=msedge.
// All resources, including the final grade, are local fixtures.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const root = fileURLToPath(new URL("../", import.meta.url));

function checkContrast() {
  const rgb = value => {
    if (!value.startsWith("rgb(")) throw new Error("Expected an opaque color, got " + value);
    return value.match(/\d+/g).map(Number);
  };
  function luminance(value) {
    const [r, g, b] = rgb(value).map(byte => {
      const c = byte / 255;
      return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    });
    return .2126 * r + .7152 * g + .0722 * b;
  }
  function backgrounds(node) {
    for (let el = node; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (style.opacity !== "1") throw new Error("Faded text inside " + el.className);
      if (style.backgroundImage !== "none") return style.backgroundImage.match(/rgba?\([^)]+\)/g);
      if (style.backgroundColor !== "rgba(0, 0, 0, 0)") return [style.backgroundColor];
    }
    throw new Error("Missing background for " + node.className);
  }
  const scores = {};
  for (const selector of [
    "#modal-title", "#modal-message", ".modal-card .modal-badge", ".modal-review-head",
    ".modal-review-question", ".modal-review-answer", ".modal-review-status",
    ".modal-review-translation-button", "#modal-rifai", "#modal-confirm",
    "#_result_stats_banner > div:first-child > div > div", "#_result_stats_banner span"
  ]) {
    const elements = [...document.querySelectorAll(selector)];
    if (!elements.length) throw new Error("Missing " + selector);
    const ratios = elements.flatMap(el => {
      if (!el.getClientRects().length) throw new Error("Hidden " + selector);
      const ink = luminance(getComputedStyle(el).color);
      return backgrounds(el).map(color => {
        const bg = luminance(color);
        return (Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05);
      });
    });
    scores[selector] = Math.min(...ratios);
  }
  return scores;
}

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome" });
try {
  for (const [width, theme, system, pass] of [
    [390, "dark", "light", true], [375, "light", "dark", false], [320, "system", "dark", false]
  ]) {
    const page = await browser.newPage({ viewport: { width, height: 740 }, colorScheme: system,
      isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce" });
    page.setDefaultTimeout(8000);
    const quiz = [1, 2, 3].map(id => ({ id, question: "Domanda di prova " + id }));
    let submissions = 0, draws = 0, audioChecks = 0, indexed = false, speechRequests = 0;
    const audioIndex = Object.fromEntries(quiz.map(q => [q.id, { available: false }]));
    await page.route("**/*", route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.hostname !== "quiz.local") return route.abort();
      if (url.pathname.startsWith("/api/")) {
        const action = url.searchParams.get("action") || (request.method() === "POST" && request.postDataJSON()?.action);
        if (action === "getQuizAudioStatus") audioChecks++;
        if (action === "getItalianAudio") {
          speechRequests++;
          return route.fulfill({ status:503, json:{error:"service_unavailable",speechUnavailable:true} });
        }
        if (action === "getQuiz") {
          draws++;
          indexed = url.searchParams.get("audioIndex") === "1";
          return route.fulfill({ json: { quiz, audioIndex, quizSessionToken: "fixture" } });
        }
        if (action === "checkQuiz") {
          submissions++;
          const results = request.postDataJSON().answers.map(({ id, answer }) => ({ id, correct: answer === 1 }));
          return route.fulfill({ json: { results, correct: results.filter(item => item.correct).length } });
        }
        return route.fulfill({ json: { available: false, figures: [], images: [] } });
      }
      const file = resolve(root, url.pathname === "/quiz" ? "quiz.html" : decodeURIComponent(url.pathname.slice(1)));
      return file.startsWith(root) && existsSync(file) && /\.(html|css|m?js|gif|webp|svg|png|woff2?|mp4)$/.test(file)
        ? route.fulfill({ path: file }) : route.abort();
    });
    await page.addInitScript(() => {
      const phone = "3310000000";
      let hash = 2166136261;
      for (const c of phone) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
      localStorage.setItem("magicbook.wordLearning.v1." + (hash >>> 0).toString(36), JSON.stringify({ lastCompletedAt: Date.now() }));
      localStorage.setItem("client_auth_reset_version", "2026-04-device-reset-1");
      localStorage.setItem("user_session", JSON.stringify({ phone, deviceId: "qa", accessToken: "fixture" }));
      window.__MAGICBOOK_DISABLE_SCREEN_PROTECTION__ = true;
      window.testSpeech = [];
      Object.defineProperty(window,"speechSynthesis",{value:{
        getVoices:()=>[{lang:"it-IT",localService:true}],
        speak(u){ window.testSpeech.push(u.text);u.onstart(); },
        cancel(){window.testSpeech.push("stopped");}
      }});
      Object.defineProperty(window,"SpeechSynthesisUtterance",{value:class {constructor(text){this.text=text;}}});
    });
    await page.goto("https://quiz.local/quiz");
    await page.locator("#theme-" + theme + "-btn").click();
    await page.locator("#mode-final-btn").click();
    await page.getByText("Domanda di prova 1", {exact:false}).first().waitFor();
    // Hold the first question past the 350ms debounce for the individual check.
    await page.waitForTimeout(500);
    assert.equal(draws, 1);
    assert.equal(indexed, true);
    assert.equal(audioChecks, 0);
    const speaker=page.locator("#quiz-italian-audio");
    await speaker.click();
    await page.locator("#quiz-italian-audio.is-playing").waitFor();
    await speaker.click();
    assert.deepEqual(await page.evaluate(()=>window.testSpeech),["Domanda di prova 1","stopped"]);
    assert.equal(speechRequests,1);
    for (const button of ["#vero", pass ? "#vero" : "#falso", pass ? "#vero" : null]) {
      if (button) await page.locator(button).click();
      await page.locator("#next-btn").press("Enter");
    }
    if (!pass) await page.locator("#modal-confirm").click();
    await page.locator(".modal-result .modal-review-answer").first().waitFor();
    assert.equal(await page.locator("#modal-title").innerText(), pass ? "Promosso" : "Bocciato");
    if (!pass) {
      assert.equal(await page.locator(".is-wrong .modal-review-answer").count(), 1);
      assert.equal(await page.locator(".is-unanswered .modal-review-answer").innerText(), "Non hai risposto a questa domanda.");
    }
    for (const mode of theme === "system" ? ["dark", "light"] : [theme]) {
      if (theme === "system") await page.emulateMedia({ colorScheme: mode });
      await page.waitForFunction(value => document.body.dataset.theme === value, mode);
      const scores = await page.evaluate(checkContrast);
      for (const [selector, ratio] of Object.entries(scores)) {
        assert.ok(ratio >= 4.5, [width, theme, mode, selector, ratio].join(" "));
      }
      console.log(width, theme, mode, "question", scores[".modal-review-question"].toFixed(2),
        "answer", scores[".modal-review-answer"].toFixed(2), "minimum", Math.min(...Object.values(scores)).toFixed(2));
    }
    assert.equal(submissions, 1);
    assert.equal(audioChecks, 0);
    await page.close();
  }
} finally {
  await browser.close();
}
