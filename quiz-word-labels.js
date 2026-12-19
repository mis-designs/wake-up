/* Owner-reviewed concise reading labels. Full explanations remain in the help data. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QuizWordLabels = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const reviewed = Object.freeze({
    'manovra': 'গাড়ি চালানোর কৌশল',
    'manovre': 'গাড়ি চালানোর কৌশল',
    'specchi retrovisori': 'পিছনে দেখার আয়না',
    'specchio retrovisore': 'পিছনে দেখার আয়না',
    'specchietti retrovisori': 'পিছনে দেখার আয়না',
    'specchietto retrovisore': 'পিছনে দেখার আয়না'
  });
  const normalize = value => String(value || '').normalize('NFKC').trim().toLocaleLowerCase('it-IT').replace(/\s+/gu, ' ');
  function meaning(entry) {
    return reviewed[normalize(entry?.italian || entry?.it)]
      || reviewed[normalize(entry?.canonicalItalian || entry?.lemma)]
      || String(entry?.bangla || entry?.bn || '').trim().replace(/\s+/gu, ' ');
  }
  return Object.freeze({ meaning });
});
