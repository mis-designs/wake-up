// Run node scripts/build-first-paint.mjs after changing the shared inline shell.
// No additional blocking request is needed, even on an offline page restoration.
import { readFileSync, writeFileSync } from "node:fs";
const read = file => readFileSync(new URL("../"+file, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const compact = file => read(file).split("\n").map(line=>line.trim()).filter(line=>line&&!line.startsWith("//")).join("\n");
const head = entry => [
  "<!-- first-paint:start -->", "<style>", compact("src/first-paint.css"), "</style>",
  `<script data-mb-entry="${entry}">`, compact("src/first-paint.js"), "</script>", "<!-- first-paint:end -->"
].join("\n");
const frame = [
  "<!-- first-frame:start -->",
  '<div id="mb-frame" hidden role="status" aria-live="polite" aria-atomic="true">',
  '  <span class="mb-announcement"></span>',
  '  <div class="mb-plan" aria-hidden="true">',
  '    <div class="mb-top"><i></i><em></em><i></i></div>',
  '    <div class="mb-stage"><b></b><i></i><em></em></div>',
  '    <div class="mb-pair"><span><i></i></span><span><i></i></span></div>',
  '    <div class="mb-list">'+'<span><b></b><i></i></span>'.repeat(6)+'</div>',
  '  </div>',
  '  <div class="mb-recover" hidden>',
  '    <p>La pagina non è ancora pronta.<br><bdi lang="bn">পেজটি এখনও প্রস্তুত নয়।</bdi></p>',
  '    <button type="button">Riprova · <bdi lang="bn">আবার চেষ্টা করুন</bdi></button>',
  '  </div>',
  '</div>', '<script>window.MagicPaint.mounted()</script>', '<!-- first-frame:end -->'
].join("\n");
const pages = { index:"app", "study-quiz":"cards", quizbank:"cards", quiz:"quiz", aula:"cards", "aggiungi-spiegazioni":"cards", "libreria-font":"cards", privacypolicy:"reader" };
for (const [name, entry] of Object.entries(pages)) {
  const file = name+".html";
  const old = read(file);
  const updated = old.replace(/<!-- first-paint:start -->[\s\S]*?<!-- first-paint:end -->/,()=>head(entry))
    .replace(/<!-- first-frame:start -->[\s\S]*?<!-- first-frame:end -->/,()=>frame);
  if (!updated.includes(head(entry)) || !updated.includes(frame)) throw Error("Missing first paint slot in "+file);
  if (updated !== old) {
    if (process.argv.includes("--check")) throw Error("Stale first paint shell in "+file);
    writeFileSync(new URL("../"+file,import.meta.url), updated);
  }
}
