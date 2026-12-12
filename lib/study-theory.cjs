'use strict';
const {createHash} = require('node:crypto');
const catalog = require('../api/_all-study-theory.json');
const listato = 'https://ilportaledellautomobilista.it/documents/56611/57319/210926_Conseguimento%2BA-B%2Bitaliano.pdf/07091bb8-a16b-4fa1-b921-4fd21fa5b650';
const regulation = 'https://rivistagiuridica.aci.it/fileadmin/Documenti/regolamento_codice_della_strada.pdf';
const articlePages = {
  81:62, 83:62, 84:64, 85:65, 86:65, 87:65, 88:66, 89:66, 90:66, 91:66,
  92:67, 93:67, 94:67, 95:67, 96:67, 97:67, 98:67, 99:68,
  100:68, 101:68, 102:68, 103:68, 106:70, 107:70, 108:70,
  109:71, 110:71, 111:71, 112:71, 113:72, 114:72, 116:72,
  117:72, 118:73, 119:74, 120:74, 122:76, 123:77, 135:88
};
function regulationSource(article) {
  if (Array.isArray(article)) return {
    label: 'Regolamento · artt. ' + article.join(', '), url: regulation + '#page=' + articlePages[article[0]]
  };
  return {label: 'Regolamento · art. ' + article, url: regulation + '#page=' + articlePages[article]};
}

function lessonForTopic(id) {
  const lesson = Object.hasOwn(catalog.lessons, id) && catalog.lessons[id];
  if (!lesson) return null;
  const {it, bn, kind, article, pdfPage, pdfEnd, fromManual} = lesson;
  let source;
  if (kind === 'cds') source = {label: 'Codice della strada · art. ' + article, url: 'https://aci.gov.it/codice-della-strada/art-' + article + '/'};
  if (kind === 'reg') source = regulationSource(article);
  if (kind === 'list') source = {label: 'Listato ministeriale A/B · p. ' + article, url: listato + '#page=' + article};
  if (kind === 'unece') source = {label: 'Regolamento UNECE n. 121 · tabella 1', url: 'https://eur-lex.europa.eu/legal-content/IT/TXT/?uri=CELEX:42016X0108(01)'};
  if (kind === 'mit') {
    const pages = {1:['Patente A1','conseguimento-patente-a1'], 2:['Patente B','conseguimento-patente-b'], 3:['Rinnovo patente','rinnovo-patente']};
    const [label,slug] = pages[article];
    source = {label: 'Ministero dei Trasporti · ' + label, url: 'https://www.mit.gov.it/' + slug};
  }
  const extraSource = lesson.overtaking ? {label: 'Sorpasso · art. 148', url: 'https://aci.gov.it/codice-della-strada/art-148/'} : undefined;
  return {it, bn, source, pdfPage, extraSource, ...(fromManual ? {fromManual, pdfEnd} : {})};
}

function examplesForTopic(topicId, rows) {
  const examples = [];
  for (const ref of catalog.examples[topicId] || []) {
    const row = rows.find(q => q.id === ref.id);
    if (!row || row.correct !== true || !row.question_bd) continue;
    const signature = createHash('sha256').update(JSON.stringify([row.question,row.figure,row.correct])).digest('hex').slice(0,24);
    if (signature !== ref.signature) continue;
    examples.push({it: row.question, bn: row.question_bd, source: {
      label: 'Quesito ministeriale ' + ref.officialId + ' · Vero', url: listato + '#page=' + ref.page
    }});
  }
  if (!examples.length) return null;
  const [first, ...others] = examples;
  return {...first, example: true, others};
}

function attachClassroomTheory(chapter) {
  for (const unit of chapter.lessons) {
    const key = catalog.classroomTopics[unit.id];
    const lesson = key && lessonForTopic(key);
    if (lesson && lesson.pdfPage === unit.pdfPage) unit.reviewedTheory = lesson;
  }
}

module.exports = {lessonForTopic, examplesForTopic, attachClassroomTheory, regulationSource};
