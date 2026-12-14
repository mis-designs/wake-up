'use strict';
const {createHash} = require('node:crypto');
// This module runs after authorization and question selection. The preview
// must never replace a source sentence, a recording identity or a grade.
function key(text) {
  const canonical = text.normalize('NFC').replace(/\s+/gu,' ').trim();
  return createHash('sha256').update(canonical).digest('hex');
}
function englishRows(rows, role, requested) {
  if (role !== 'admin' || requested !== 'en') return rows;
  const translations = require('../api/_admin-quiz-en.json');
  return rows.map(row => {
    const english = row.question && translations[key(row.question)];
    return {...row, question_en:english || null};
  });
}
module.exports = {englishRows,key};
