import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { getFigureDetail, normalizeFigureId } from "../figure-catalog.mjs";
import { FIGURE_STUDY_NOTES } from "../figure-study-notes.mjs";
import studyTheory from "./study-theory.cjs";
import identity from "../quiz-audio-identity.cjs";
import { audioContentSignature, quizAudioCatalog } from "../api/quiz-audio-catalog.mjs";
import { allQuizRecordingId } from "./all-quiz.mjs";

const require = createRequire(import.meta.url);
const rows = require("../api/_video-gallery-allbooks.json");
const byId = new Map(rows.map(row => [row.id, row]));
let index;
const noteFigures = {
  'tp0256_attraversamento-pedonale-non-regolato':'fig218',
  'tp0302_pannelli-distanza':'fig121', 'tp0303_pannelli-estensione':'fig122',
  'tp0306_fascia-oraria-giorni-lavorativi':'fig125', 'tp0307_pannelli-limitazione':'fig126'
};
// Reviewed illustrations for subjects whose questions do not supply a common figure.
const topicReferences = {
  "strada definizione": 558, "carreggiata": 558, "parti carreggiata": 554,
  "corsia": 554, "carreggiata doppio senso circolazione": 550,
  "attraversamento pedonale": 517, "isola traffico": 595,
  "intersezione raso": 601, "zona traffico limitato": 187, "aree pedonali": 186,
  "passaggio livello": 531, "strade extraurbane principali": 194, "autostrada": 200,
  "passo carrabile": 90, "piazzole": 240, "limite velocita generali": 197,
  "fascia oraria giorni festivi": 124, "continuazione prescrizione": 129,
  "termine prescrizione": 130, "svolta destra": 570, "impegno delle corsie": 554,
  "strada doppio senso marcia": 550, "incrocio urbano": 166, "sorpasso vietato": 56,
  "zone spazi sosta": 86, "zone sosta fermata autobus": 546,
  "sporgenza carico": 302, "proiettori anabbaglianti": 696, "luci anabbaglianti": 696,
  "obbligo anabbaglianti": 696, "uso luci anabbaglianti": 696, "uso abbaglianti": 695,
  "cintura sicurezza": 707
};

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
  for (const chapter of chapters.values()) {
    for (const topic of chapter.topics.values()) topic.figure = topicFigure(topic.rows);
  }
  return index = { chapters, questions };
}

// A mixed topic gets a thumbnail only when the same figure represents a majority of its questions.
function topicFigure(rows) {
  const counts = new Map();
  for (const {figure} of rows) {
    if (!figure) continue;
    const count = (counts.get(figure) || 0) + 1;
    if (count > rows.length / 2) return figure;
    counts.set(figure, count);
  }
  return "";
}

export function studyChapters() {
  return [...studyIndex().chapters.values()].map(({id, title, titleBn, rows, topics}) => ({
    id, title, titleBn, count: rows.length,
    topics: [...topics.values()].map(topic => {
      const reference = topicReferences[topic.title];
      return {
        id: topic.id, title: topic.title, titleBn: topic.titleBn,
        count: topic.rows.length, figure: topic.figure,
        referenceFigure: !topic.figure && reference ? `/img_sign/${reference}.png` : ""
      };
    })
  }));
}

export function studySelection(chapter, topic) {
  const section = studyIndex().chapters.get(String(chapter));
  const result = topic ? section?.topics.get(topic) : section;
  if (!result) throw Object.assign(new Error("invalid_study_selection"), {statusCode: 400});
  return result;
}

// Only catalogue entries can own a video. A translated title may change independently.
export function studyTopicVideoRow(id) {
  const match = /^topic_([1-9]\d?)_(tp\d+_[a-z0-9-]+)$/.exec(id);
  if (!match) return null;
  const [, chapter, topicId] = match;
  const topic = studyIndex().chapters.get(chapter)?.topics.get(topicId);
  return topic ? {id, mediaType: "studyTopic", chapter, topicId, question: topic.title} : null;
}

export function studyPage(chapter, topic, number = "1", layout = "") {
  const selection = studySelection(chapter, topic);
  const pages = Math.ceil(selection.rows.length / 25);
  const page = Number(number);
  if (!Number.isInteger(page) || page < 1 || page > pages) throw Object.assign(new Error("invalid_study_page"), {statusCode: 400});
  const firstFigure = selection.rows[0].figure || "";
  // Clients using the original topic layout cannot display exceptions to the header figure.
  const reader = layout === "reader";
  const unified = Boolean(topic && (reader || (layout === "topic" || layout === true)
    && selection.rows.every(row => (row.figure || "") === firstFigure)));
  const offset = unified ? 0 : (page - 1) * 25;
  const section = studyIndex().chapters.get(String(chapter));
  const quiz = (unified ? selection.rows : selection.rows.slice(offset, offset + 25)).map(row => {
    const [helpId, topicId, question_bd] = studyIndex().questions[row.id];
    const subject = section.topics.get(topicId);
    return {
      ...row, helpId, question_bd, questionTranslationSource: "catalog",
      chapterTitleBn: section.titleBn, topicTitle: subject.title, topicTitleBn: subject.titleBn
    };
  });
  const result = { quiz, offset, pages: unified ? 1 : pages, total: selection.rows.length, title: selection.title };
  if (unified || reader) {
    const ref = topic && topicReferences[selection.title];
    const mainFigure = topic ? selection.figure : topicFigure(quiz);
    const figure = mainFigure || (reader && ref ? `/img_sign/${ref}.png` : "");
    const figureId = normalizeFigureId(figure);
    const detail = mainFigure ? getFigureDetail(figureId) : null;
    const reviewed = topic && studyTheory.lessonForTopic(topic);
    const figureNote = topic && mainFigure && noteFigures[topic] === figureId && FIGURE_STUDY_NOTES[figureId];
    const note = reviewed || (figureNote && {...figureNote, source: studyTheory.regulationSource(figureNote.article)})
      || (topic ? studyTheory.examplesForTopic(topic, quiz) : null);
    result.sharedTopic = {
      figure, figureId, title: topic ? detail?.italian || selection.title : "Tutto il capitolo",
      titleBn: topic ? detail?.bangla || selection.titleBn : "পুরো অধ্যায়",
      illustrationOnly: !topic || !mainFigure,
      theory: note
    };
  }
  return result;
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
