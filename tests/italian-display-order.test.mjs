import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const formatterSource = readFileSync(new URL("../italian-display.js", import.meta.url), "utf8");
const quizPage = readFileSync(new URL("../quiz.html", import.meta.url), "utf8");
const studyPage = readFileSync(new URL("../study-quiz.html", import.meta.url), "utf8");
const quizScript = readFileSync(new URL("../quiz.js", import.meta.url), "utf8");
const helpScript = readFileSync(new URL("../quiz-help.js", import.meta.url), "utf8");
const helpStyles = readFileSync(new URL("../quiz-help.css", import.meta.url), "utf8");
const studyScript = readFileSync(new URL("../study-quiz.js", import.meta.url), "utf8");
const worker = readFileSync(new URL("../service-worker.js", import.meta.url), "utf8");

function section(source, startText, endText) {
  const start = source.indexOf(startText);
  const end = source.indexOf(endText, start + startText.length);
  assert.notEqual(start, -1, `${startText} must exist`);
  assert.notEqual(end, -1, `${endText} must follow ${startText}`);
  return source.slice(start, end);
}

test("shared Italian display casing preserves source spelling after the first letter", () => {
  const sandbox = { window: {} };
  runInNewContext(formatterSource, sandbox);
  const display = sandbox.window.MagicItalianDisplay;

  assert.equal(display.initialUppercase("segnale"), "Segnale");
  assert.equal(display.initialUppercase("in corrispondenza"), "In corrispondenza");
  assert.equal(display.initialUppercase("'arresto"), "'Arresto");
  assert.equal(display.initialUppercase("ABS"), "ABS");
  assert.equal(display.uppercase("pedoni ciclisti"), "PEDONI CICLISTI");
});

test("keywords precede chapter and topic context across help surfaces", () => {
  const reviewPanel = section(quizScript, "function renderReviewTranslationPanel", "function fallbackReviewTranslationHelp");
  const studyHelp = section(studyScript, "function renderHelp", "function renderWordDetail");

  const wordsIndex = quizPage.indexOf('id="quiz-help-words"');
  assert.ok(wordsIndex > 0 && wordsIndex < quizPage.indexOf('id="keyword-translation-text"'));
  assert.ok(reviewPanel.indexOf("panel.appendChild(wordsGroup)") < reviewPanel.indexOf("panel.appendChild(context)"));
  assert.equal((reviewPanel.match(/panel\.appendChild\(context\)/gu) || []).length, 1);
  assert.ok(studyHelp.indexOf("wordsSection.appendChild(words)") < studyHelp.indexOf("wordsSection.appendChild(detail)"));
  assert.ok(studyHelp.indexOf("container.appendChild(wordsSection)") < studyHelp.indexOf("container.append(footer)"));
  assert.match(helpStyles, /\.quiz-help-context\s*\{[^}]*margin-top:\s*8px;/u);
  assert.match(studyHelp, /createElement\("dl"\)/);
  assert.match(studyHelp, /\["Capitolo", chapter\], \["Argomento", topic\]/);
});

test("quiz and study renderers use the shared Italian case owner", () => {
  for (const source of [quizScript, helpScript, studyScript]) {
    assert.match(source, /MagicItalianDisplay\.initialUppercase/u);
    if (source === quizScript) assert.match(source, /MagicItalianDisplay\.uppercase/u);
    if (source === helpScript) assert.match(source, /lang === "it" && window\.MagicItalianDisplay/);
  }

  for (const [page, file] of [[quizPage, "quiz.js"], [studyPage, "study-quiz.js"]]) {
    const script = page.match(new RegExp('src="(' + file.replace(".", "\\.") + '\\?[^"]+)"'))?.[1];
    assert.ok(script && page.indexOf("italian-display.js?v=1") < page.indexOf(script));
    assert.ok(worker.includes("/" + script.replaceAll("&amp;", "&")));
  }
  assert.match(worker, /\/italian-display\.js\?v=1/u);
});
