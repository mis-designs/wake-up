// Exercise the real reader in isolation. Only local assets and sample lessons are used.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const html = readFileSync(resolve(root, 'study-quiz.html'), 'utf8');
const dialogs = html.match(/<dialog id="wordLessons"[\s\S]*?<dialog id="wlViewer"[\s\S]*?<\/dialog>/u)[0];
const origin = 'http://lessons.local';
const browser = await chromium.launch({ channel: process.env.QA_BROWSER || 'chrome' });
try {
  const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (url.origin !== origin || !file.startsWith(resolve(root) + sep)) return route.abort();
    return route.fulfill({ path: file });
  });
  await page.route(origin + '/', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
    `<!doctype html><link rel="stylesheet" href="/study-word-reader.css">
    <link rel="stylesheet" href="/study-quiz.css"><body>${dialogs}
    <script src="/study-topic-reader.js"></script><script src="/study-word-reader.js"></script>` }));
  await page.goto(origin);
  await page.evaluate(cover => {
    const sections = [
      { id:'ch01', it:'Doveri nell’uso della strada', bn:'রাস্তা ব্যবহারের নিয়ম', cover },
      { id:'illustrate', it:'Parole illustrate', bn:'ছবিতে শব্দ শিখুন' },
      { id:'falso', it:'Trucchi Falso', bn:'শুধু মিথ্যা বাক্যে পাওয়া শব্দ' },
      { id:'confronto', it:'Vero Word vs Falso Word', bn:'সত্য ও মিথ্যা বাক্যের শব্দের তুলনা' }
    ];
    const clues = [true, false].map(answer => ({
      word:'particolarmente', meaning:'বিশেষভাবে', yes:answer ? 12 : 0, no:answer ? 0 : 12,
      example:{ answer, it:'Leggi particolarmente bene.', bn:'খুব ভালো করে পড়ুন।' }
    }));
    window.createStudyWordReader(async ({section}) => Response.json(section
      ? { section:{id:section}, items:[{clues}], total:1, page:1, pages:1 }
      : { sections })).open('capitoli', false);
  }, readFileSync(resolve(root, 'assets/video-class/study-chapters/chapter-01.webp'), 'base64'));
  const widths = [320, 375, 620, 621, 820, 821, 1440];
  const check = async (selector, validate) => {
    await page.locator(selector).first().waitFor();
    for (const width of widths) {
      await page.setViewportSize({ width, height:800 });
      await page.evaluate(() => document.fonts.ready);
      const failures = await page.locator(selector).evaluateAll(validate);
      assert.deepEqual(failures, [], selector + ' at ' + width + 'px');
    }
  };
  await check('.wl-cover', images => images.filter(img =>
    Math.abs(img.parentElement.getBoundingClientRect().right - img.getBoundingClientRect().right - 1) > 0.5
  ).map(img => img.parentElement.innerText));
  await page.locator('#wlModes button').last().click();
  assert.equal(await page.locator('.wl-badge .wl-false').count(), 2);
  assert.equal(await page.locator('.wl-badge .wl-true').count(), 1);
  for (const size of [100, 150]) {
    if (size === 150) await page.addStyleTag({ content:
      '#wordLessons .wl-chapter strong {font-size:27px} #wordLessons .wl-chapter [lang=bn] {font-size:25.5px}' });
    await check('.wl-chapter', cards => cards.filter(card => {
      const box = card.getBoundingClientRect(), text = card.firstElementChild.getBoundingClientRect();
      const last = card.lastElementChild.getBoundingClientRect();
      const inset = text.left - box.left;
      return inset < 12 || Math.abs(box.right - last.right - inset) > 0.5 ||
        (card.childElementCount > 1 && last.left - text.right < 10) ||
        [card, ...card.querySelectorAll('strong,[lang=bn]')].some(el => el.scrollWidth > el.clientWidth + 1);
    }).map(card => card.innerText));
  }
  await page.locator('.wl-chapter').last().press('Enter');
  await check('.wl-term-head', heads => heads.filter(head =>
    Math.abs(head.getBoundingClientRect().right - head.querySelector('.wl-sound').getBoundingClientRect().right) > 0.5
  ).map(head => head.innerText));
  console.log('Word reader insets verified at ' + widths.join(', ') + 'px');
} finally {
  await browser.close();
}
