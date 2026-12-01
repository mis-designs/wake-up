import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import identity from "../quiz-audio-identity.cjs";
import { audioContentSignature, quizAudioCatalog } from "../api/quiz-audio-catalog.mjs";
import { allQuizRecordingId } from "./all-quiz.mjs";

const require = createRequire(import.meta.url);
const rows = require("../api/_video-gallery-allbooks.json");
const byId = new Map(rows.map(row => [row.id, row]));
let index;
function studyIndex() {
  if (index) return index;
  const { questions, topics, chapterTitlesBn, topicTitlesBn } = require("../api/_all-study.json");
  const chapters = new Map();
  for (const row of rows) {
    const [, topic] = questions[row.id];
    if (!chapters.has(row.chapter)) chapters.set(row.chapter, { id: row.chapter, title: row.chapterTitle, titleBn: chapterTitlesBn[row.chapter], topics: new Map(), rows: [] });
    const chapter = chapters.get(row.chapter);
    chapter.rows.push(row);
    if (!chapter.topics.has(topic)) chapter.topics.set(topic, { id: topic, title: topics[topic], titleBn: topicTitlesBn[topic], rows: [] });
    chapter.topics.get(topic).rows.push(row);
  }
  return index = { chapters, questions };
}

export function studyChapters() {
  return [...studyIndex().chapters.values()].map(({id, title, titleBn, rows, topics}) => ({
    id, title, titleBn, count: rows.length, topics: [...topics.values()].map(t => ({id: t.id, title: t.title, titleBn: t.titleBn, count: t.rows.length}))
  }));
}

export function studySelection(chapter, topic) {
  const section = studyIndex().chapters.get(String(chapter));
  const result = topic ? section?.topics.get(topic) : section;
  if (!result) throw Object.assign(new Error("invalid_study_selection"), {statusCode: 400});
  return result;
}

export function studyPage(chapter, topic, number = "1") {
  const selection = studySelection(chapter, topic);
  const pages = Math.ceil(selection.rows.length / 25);
  const page = Number(number);
  if (!Number.isInteger(page) || page < 1 || page > pages) throw Object.assign(new Error("invalid_study_page"), {statusCode: 400});
  const offset = (page - 1) * 25;
  const quiz = selection.rows.slice(offset, offset + 25).map(row => {
    const [helpId, , question_bd] = studyIndex().questions[row.id];
    return { ...row, helpId, question_bd, questionTranslationSource: "catalog" };
  });
  return { quiz, offset, pages, total: selection.rows.length, title: selection.title };
}

let audioSignatures;
let legacySignatures;
export function allAudioIdentity(questionId, question, figure) {
  const row = byId.get(questionId);
  if (!row || row.question !== question || identity.normalizeQuizAudioFigure(figure) !== identity.normalizeQuizAudioFigure(row.figure)) {
    throw Object.assign(new Error("quiz_audio_catalog_mismatch"), {statusCode: 409});
  }
  const shared = allQuizRecordingId(questionId);
  if (shared) return quizAudioCatalog.resolve({questionId: shared, question, figure});
  const base = identity.getQuizAudioIdentity(question, figure);
  // All Books uses the text/figure identity. Isolate variants that disagree on content or answer.
  if (!audioSignatures) {
    audioSignatures = new Map();
    legacySignatures = new Map();
    for (const candidate of [...rows, ...quizAudioCatalog.rows]) {
      const {quizKey: key, legacyQuizKey} = identity.getQuizAudioIdentity(candidate.question, candidate.figure);
      const signature = audioContentSignature(candidate);
      if (!legacySignatures.has(legacyQuizKey)) legacySignatures.set(legacyQuizKey, signature);
      else if (legacySignatures.get(legacyQuizKey) !== signature) legacySignatures.set(legacyQuizKey, null);
      if (!audioSignatures.has(key)) audioSignatures.set(key, signature);
      else if (audioSignatures.get(key) !== signature) audioSignatures.set(key, null);
    }
  }
  if (audioSignatures.get(base.quizKey) !== null) return { ...base, legacySafe: legacySignatures.get(base.legacyQuizKey) !== null };
  const quizKey = "q2_" + createHash("sha256").update("all-study-variant:" + audioContentSignature(row)).digest("hex");
  return { ...base, quizKey, audioKey: "quiz-explanations/v2/" + quizKey + "/explanation.webm", legacySafe: false };
}
