import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  applyCuratedQuizTranslation,
  getCuratedQuizTranslation,
  isUsableBengaliTranslation,
  listCuratedQuizTranslations
} from "../api/quiz-translations.mjs";
import { isExactCatalogQuestion } from "../api/quiz.js";

const targetQuestion = "La carreggiata non comprende le piste ciclabili";
test("the camper statements use the same reviewed wording for study and Bengali audio", () => {
  const catalog = JSON.parse(readFileSync(new URL("../api/_video-gallery-allbooks.json", import.meta.url)));
  const { questions } = JSON.parse(readFileSync(new URL("../api/_all-study.json", import.meta.url)));
  const reviewedIds = ["q00287", "q00288", "q00289", "q00290"];
  for (const id of reviewedIds) {
    const [key, [, , translation]] = Object.entries(questions).find(([, row]) => row[0] === id);
    const row = catalog.find(entry => entry.id === key);
    assert.equal(row.correct, false);
    assert.equal(getCuratedQuizTranslation({ question: row.question }), translation);
  }
  assert.equal(getCuratedQuizTranslation({ id: "qb_s02_q11",
    question: "Le autocaravan (camper) sono veicoli destinati ai lavori agricoli" }),
    "ক্যাম্পার হলো কৃষিকাজের জন্য তৈরি যানবাহন।");
});
const targetTranslation = "গাড়ি চলার অংশের মধ্যে সাইকেল চলার পথ অন্তর্ভুক্ত নয়।";
const tatsQuestion = "I rimorchi T.A.T.S. sono destinati al trasporto di attrezzature che non devono costituire oggetto di commercio, ma essere impiegate solo per il tempo libero";

test("automatic translation accepts only the exact catalog question", () => {
  assert.equal(isExactCatalogQuestion("cap1_q50", tatsQuestion), true);
  assert.equal(isExactCatalogQuestion("cap1_q50", `${tatsQuestion} testo alterato`), false);
  assert.equal(isExactCatalogQuestion("unknown", tatsQuestion), false);
});

test("the known carreggiata question has a precise curated Bengali translation", () => {
  assert.equal(getCuratedQuizTranslation({ id: "q00149", question: targetQuestion }), targetTranslation);
  assert.equal(getCuratedQuizTranslation({ id: "149", question: `${targetQuestion}.` }), targetTranslation);
  assert.equal(getCuratedQuizTranslation({ id: "wrong", question: targetQuestion }), targetTranslation);
  assert.equal(getCuratedQuizTranslation({ id: "q00149", question: "Domanda diversa" }), "");
});

test("curated translations replace an inaccurate database value and remain valid Bengali", () => {
  const row = applyCuratedQuizTranslation({
    id: "q00149",
    question: targetQuestion,
    question_bd: "সড়কটিতে সাইকেল চলার পথ নেই।"
  });
  assert.equal(row.question_bd, targetTranslation);
  assert.equal(row.questionTranslationSource, "curated");
  assert.equal(isUsableBengaliTranslation(row.question_bd), true);
  assert.equal(isUsableBengaliTranslation("??? ?????"), false);
  assert.equal(isUsableBengaliTranslation("traduzione italiana"), false);
  assert.ok(listCuratedQuizTranslations().every(item => item.translation.length <= 200));
});

test("the V2 fifth field is contextual speech, never the question translation", () => {
  const runtime = JSON.parse(readFileSync(new URL("../data/patente/quiz-help-runtime-v2.json", import.meta.url), "utf8"));
  const filled = Object.values(runtime.quizzes || {}).filter(row => String(row?.[4] || "").trim());
  assert.ok(filled.length > 0);
  assert.ok(filled.every(row => (row?.[3] || []).some(id => String(id).startsWith("ctx_"))));

  const studySource = readFileSync(new URL("../study-quiz.js", import.meta.url), "utf8");
  const helpSource = readFileSync(new URL("../quiz-help.js", import.meta.url), "utf8");
  assert.match(studySource, /wordIds = \[\], contextBn = ""/);
  assert.match(helpSource, /wordIds = \[\], contextBn = ""/);
  assert.doesNotMatch(studySource, /questionBD \|\| translation/);
  assert.doesNotMatch(helpSource, /questionBnEasy:\s*contextBn/);
});

test("corrupt remote translations are rejected before the V3 runtime is used", () => {
  const loader = readFileSync(new URL("../quizHelpRuntimeV3Loader.js", import.meta.url), "utf8");
  assert.match(loader, /assertTranslationEncoding\(runtime\)/);
  assert.match(loader, /quiz_help_runtime_translation_encoding_invalid/);
  assert.match(loader, /codePoint >= 0x0980 && codePoint <= 0x09ff/);
});

test("Bengali audio prefers synchronized text and securely falls back to automatic translation", () => {
  const quizSource = readFileSync(new URL("../quiz.js", import.meta.url), "utf8");
  const studySource = readFileSync(new URL("../study-quiz.js", import.meta.url), "utf8");
  const helpSource = readFileSync(new URL("../quiz-help.js", import.meta.url), "utf8");
  const quizApi = readFileSync(new URL("../api/quiz.js", import.meta.url), "utf8");
  const trialApi = readFileSync(new URL("../api/trial.js", import.meta.url), "utf8");
  assert.match(quizSource, /fetchBengaliAudio\(q, cacheKey\)/);
  assert.match(quizSource, /automaticBackup = !synchronizedTranslation/);
  assert.match(quizSource, /buildQuizApiUrl\(automaticBackup \? "getBengaliAudio" : "getTTS"/);
  assert.match(quizSource, /automaticBackup \? "automatic" : "tmm_books"/);
  assert.match(quizSource, /questionId = String\(question\?\.id \|\| ""\)/);
  assert.match(studySource, /questionId:\s*String\(question\.id \|\| ""\)/);
  assert.match(studySource, /action:\s*"getTTS"[\s\S]*?text:\s*value/);
  assert.match(studySource, /async function loadAutomaticTranslation\(question\)/);
  assert.match(studySource, /action:\s*"getBengaliAudio"/);
  assert.match(helpSource, /fetchBengaliAudio\(question, cacheKey, \{ requireAudio: false \}\)/);
  assert.match(quizApi, /action === "getBengaliAudio" && !isExactCatalogQuestion\(questionId, text\)[\s\S]*?translation_content_forbidden/);
  assert.match(quizApi, /action === "getTTS" && !BENGALI_TEXT_PATTERN\.test/);
  assert.match(trialApi, /!payload\.audioIds\?\.includes\(questionId\)/);
  assert.match(trialApi, /action === "getTTS" && !BENGALI_TEXT_PATTERN\.test/);
  assert.match(trialApi, /quiz\.flatMap\(q => \[q\.question, q\.question_bd\]/);
  assert.match(helpSource, /speechParts\(cleanText\)\.map\(part => cached\("bn:"\+part, buildQuizApiUrl\("getTTS", \{ text: part \}\)/);
  assert.doesNotMatch(studySource, /speechSynthesis|SpeechSynthesisUtterance/);
  assert.doesNotMatch(helpSource, /speechSynthesis|SpeechSynthesisUtterance/);
});

test("study mode treats synchronized V3 translations as authoritative before automatic backup", () => {
  const page = readFileSync(new URL("../study-quiz.html", import.meta.url), "utf8");
  const source = readFileSync(new URL("../study-quiz.js", import.meta.url), "utf8");

  const resolverPosition = page.indexOf("patenteContextResolverV3.js");
  const loaderPosition = page.indexOf("quizHelpRuntimeV3Loader.js");
  const studyPosition = page.indexOf("study-quiz.js");
  assert.ok(resolverPosition >= 0 && resolverPosition < loaderPosition);
  assert.ok(loaderPosition < studyPosition);
  assert.match(page, /QUIZ_HELP_RUNTIME_V3_DEFAULT_ENABLED\s*=\s*true/);
  assert.match(source, /let helpQuestion = question/);
  assert.match(source, /data\.resolver\.resolve\(helpQuestion\)/);
  assert.match(source, /fingerprint\(row\) === fingerprint\(question\)/);
  assert.match(source, /resolved\.questionBnStandard \|\| resolved\.questionBnEasy \|\| resolved\.questionBn/);
  assert.match(source, /if \(!usableBanglaTranslation\(help\.translation\)\)[\s\S]*?loadAutomaticTranslation\(question\)/);
  assert.match(source, /if \(verifiedTranslation && help\?\.translationSource === "automatic"\)[\s\S]*?note\.textContent = "Traduzione automatica"/);
  assert.doesNotMatch(source, /loadOnDemandTranslation/);
  assert.doesNotMatch(source, /requestIdleCallback\(prewarmHelpLibrary/);
  assert.match(source, /QuizHelpRuntimeV3\.load\(question/);
  assert.doesNotMatch(source, /REMOTE_HELP_TIMEOUT_MS/);
  // The audio player has a separate startup deadline. Only translation loading must wait for V3.
  const start = source.indexOf("async function getQuestionHelp(");
  const end = source.indexOf("function explanationDuration(", start);
  assert.ok(start >= 0 && end > start);
  const help = source.slice(start, end);
  assert.match(help, /async function getQuestionHelp\(/);
  assert.doesNotMatch(help, /Promise\.race/);
});
