// Italian function words and elided articles/prepositions. Keep meaning-bearing
// words such as non, mai, solo, sempre and può as separate, exact forms.
const functionWords = new Set((
  "a ad al allo alla ai agli alle all c che chi ci con cui d da dal dalla dalle dagli dai dallo dall " +
  "de dei del della delle degli dello dell di e ed è gli i il in l la le lo ma ne nei nel nella " +
  "nelle negli nello nell o od per se si sia siano sono su sui sul sulla sulle sugli sullo sull " +
  "tra fra un una uno"
).split(/\s+/));

export function studyWordCounts(questions, {compound = true} = {}) {
  const counts = new Map();
  for (const {question, correct} of questions) {
    if (typeof correct !== "boolean") throw new Error("invalid_study_verdict");
    // Never split 3,5t into 3 and 5t or give half of a compound its own meaning.
    const text = question.normalize("NFC").toLocaleLowerCase("it");
    const tokens = (compound ? text.replaceAll("’", "'")
      .match(/\d+,\d+\p{L}+|mezz'ora|air-bag|igienico-sanitari|[\p{L}\p{M}\p{N}]+/gu) : text.match(/[\p{L}\p{M}\p{N}]+/gu)) || [];
    for (const word of new Set(tokens)) {
      if (functionWords.has(word) || !/\p{L}/u.test(word) || word.length < 2) continue;
      if (!counts.has(word)) counts.set(word, {word, vero: 0, falso: 0});
      const row = counts.get(word);
      if (correct) row.vero++;
      else row.falso++;
    }
  }
  const frequency = row => row.vero + row.falso;
  const words = [...counts.values()].filter(row => frequency(row) >= 2)
    .sort((a, b) => frequency(b) - frequency(a) || a.word.localeCompare(b.word, "it"));
  return {total: questions.length, words};
}
