import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = relativePath => readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
const script = read("script.js");
const style = read("style.css");
const page = read("index.html");
const worker = read("service-worker.js");

test("all chapter cards show the matching official chapter title", () => {
  const titleBlock = script.match(/const CHAPTER_TITLES = Object\.freeze\(\[([\s\S]*?)\]\);/u);
  assert.ok(titleBlock, "CHAPTER_TITLES must exist");

  const titles = [...titleBlock[1].matchAll(/^\s*"([^"]+)",?$/gmu)].map(match => match[1]);
  assert.equal(titles.length, 25);
  assert.equal(titles[12], "Norme e circolazione veicoli");
  assert.equal(titles[24], "Manutenzione ed elementi del veicolo");

  assert.match(script, /class="chapter-card-title">\$\{chapterTitle\}<\/span>/u);
  assert.match(script, /card\.setAttribute\("aria-label", `Capitolo \$\{i\}: \$\{chapterTitle\}`\)/u);
});

test("chapter titles stay inside the mini cards without changing carousel geometry", () => {
  assert.match(
    style,
    /\.chapter-card-title\s*\{[\s\S]*?position:\s*absolute;[\s\S]*?bottom:\s*12px;[\s\S]*?-webkit-line-clamp:\s*2;[\s\S]*?overflow-wrap:\s*anywhere;/u
  );
  assert.match(style, /\.chapter-card\s*\{[\s\S]*?width:\s*140px;[\s\S]*?height:\s*185px;[\s\S]*?overflow:\s*hidden;/u);
});

test("the closed drawer casts no shadow and the chapter fade stays on the viewport", () => {
  const drawer = style.match(/^\.chapter-menu\s*\{([^}]+)\}/mu)[1];
  assert.match(drawer, /visibility:\s*hidden/);
  assert.match(drawer, /box-shadow:\s*none/);
  assert.match(style, /\.chapter-menu\.menu-open\s*\{[^}]*visibility:\s*visible;[^}]*box-shadow:\s*-/);
  const view = style.match(/^\.card-selector-viewport\s*\{([^}]+)\}/mu)[1];
  assert.match(view, /mask-image:\s*var\(--chapter-fade\)/);
  const stops = [...view.matchAll(/#000([\da-f]) (\d+)%/gu)].map(([,alpha,x]) => [alpha, Number(x)]);
  assert.ok(stops.length >= 6);
  assert.deepEqual(stops, stops.map(([a,x]) => [a,100-x]).reverse());
});

test("the bilingual vocabulary card precedes chapter one and uses the existing reader", () => {
  const html = read("study-quiz.html");
  const study = read("study-quiz.js");
  const card = html.match(/<template id="study-word-catalog-card">([\s\S]*?)<\/template>/u)?.[1];
  assert.ok(card);
  assert.match(card, /data-open-study-words="capitoli"[^>]+aria-controls="wordLessons"/u);
  assert.match(card, /Impara parole[\s\S]*lang="bn">শব্দার্থ শিখুন/u);
  assert.equal(card.match(/<button\b/gu)?.length, 1);
  assert.match(study, /grid\.append\(wordSlot\("capitoli"\)\);\s+for \(const c of data\.chapters\)/u);
  assert.match(study, /root\.replaceChildren\(grid\);\s+showChapterWords\(chapter\?\.id\)/u);
});

test("chapter-card titles ship with fresh stylesheet, script, and PWA cache versions", () => {
  assert.match(worker, /magicbook-pwa-v493-figure-labels-chapter-fade/u);
  for (const [html, file] of [
    [page, "style.css"], [page, "script.js"],
    [read("study-quiz.html"), "study-quiz.css"], [read("study-quiz.html"), "study-quiz.js"]
  ]) {
    const url = [...html.matchAll(/(?:href|src)="\/?([^"]+)"/gu)]
      .map(m => m[1].replaceAll("&amp;", "&")).find(path => path.startsWith(file + "?v="));
    assert.ok(url && url.length > file.length + 3, file);
    assert.ok(worker.includes('"/' + url + '"'), url);
  }
});
