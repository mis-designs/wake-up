import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const context = { console };
context.globalThis = context;

for (const filename of ["patenteGlossaryResolver.js", "patenteContextResolverV3.js"]) {
  vm.runInNewContext(fs.readFileSync(path.join(root, filename), "utf8"), context, { filename });
}

const Glossary = context.PatenteGlossaryResolver;
const Resolver = context.PatenteContextResolverV3;

function entry(id, italian, type = "word") {
  return {
    id,
    canonical_italian: italian,
    lemma: italian,
    forms: [italian],
    aliases_it: [],
    type,
    bn: "বাংলা",
    simple_it: "",
    simple_bn: "বাংলা ব্যাখ্যা",
    tts_bn: "বাংলা",
    status: "high",
    confidence: "high",
    translation_authority: "package_v2"
  };
}

function runtimeFor(question, entries) {
  return {
    schema_version: "3.0.0",
    chapters: { ch01: { italian: "Doveri", bangla: "কর্তব্য" } },
    topics: { tp01: { italian: "Passo carrabile", bangla: "প্রবেশপথ" } },
    entries: Object.fromEntries(entries.map(item => [item.id, item])),
    quizzes: {
      q00220: {
        id: "q00220",
        chapter_id: "ch01",
        topic_id: "tp01",
        question,
        entry_ids: entries.map(item => item.id)
      }
    }
  };
}

test("q00220 hides isolated grammar and absorbs phrase components", () => {
  const question = "Il passo carrabile permette ai veicoli che circolano su una strada pubblica di accedere ad un'area laterale adibita alla sosta";
  const runtime = runtimeFor(question, [
    entry("ai_kw_passo_carrabile", "passo carrabile", "technical_phrase"),
    entry("ai_kw_passo", "passo"),
    entry("ai_kw_carrabile", "carrabile"),
    entry("ai_kw_permette", "permette"),
    entry("ai_kw_veicoli", "veicoli"),
    entry("ai_kw_che", "che"),
    entry("ai_kw_ad", "ad")
  ]);

  const result = Resolver.create(runtime).resolve({ id: "q00220", question });
  assert.deepEqual(
    Array.from(result.words, word => word.italian),
    ["passo carrabile", "permette", "veicoli"]
  );
  assert.deepEqual(
    Array.from(result.glossaryAudit.hidden_canonical_keys).sort(),
    ["ad", "carrabile", "che", "passo"]
  );
  assert.equal(result.glossaryAudit.grammar_hidden_count, 2);
});

test("function words remain valid inside useful multi-word phrases", () => {
  const question = "Il veicolo è ammesso ad alto rischio a condizione che rallenti";
  const phrases = [
    entry("phrase_ad", "ad alto rischio", "technical_phrase"),
    entry("phrase_che", "a condizione che", "technical_phrase"),
    entry("word_ad", "ad"),
    entry("word_che", "che")
  ];
  const runtime = runtimeFor(question, phrases);
  const result = Resolver.create(runtime).resolve({ id: "q00220", question });

  assert.deepEqual(
    Array.from(result.words, word => word.italian),
    ["ad alto rischio", "a condizione che"]
  );
  assert.ok(result.words.every(word => word.type === "technical_phrase"));
  assert.equal(result.glossaryAudit.grammar_hidden_count, 2);
});

test("the central grammar policy covers every hidden form and preserves teaching words", () => {
  for (const italian of Glossary.CONFIG.grammar_hidden) {
    assert.equal(
      Glossary.isGrammarHidden(entry(`hidden_${italian}`, italian), { surface: italian }),
      true,
      `${italian} must be hidden when isolated`
    );
  }
  for (const italian of Glossary.CONFIG.grammar_keep) {
    assert.equal(
      Glossary.isGrammarHidden(entry(`keep_${italian}`, italian), { surface: italian }),
      false,
      `${italian} must remain teachable`
    );
  }
  assert.equal(
    Glossary.isGrammarHidden(entry("phrase", "diritto di precedenza", "technical_phrase"), {
      surface: "diritto di precedenza"
    }),
    false
  );
});

test("the V2 fallback and both UI consumers enforce the same central policy", () => {
  const v2 = JSON.parse(fs.readFileSync(path.join(root, "data", "patente", "quiz-help-runtime-v2.json"), "utf8"));
  const hiddenFallbackWords = Object.values(v2.words || {}).filter(word => Glossary.isGrammarHidden({
    canonical_italian: word?.[0],
    lemma: word?.[0],
    type: "word"
  }, {
    surface: word?.[0]
  }));
  assert.equal(hiddenFallbackWords.length, 0);

  for (const filename of ["quiz-help.js", "study-quiz.js"]) {
    const source = fs.readFileSync(path.join(root, filename), "utf8");
    assert.match(source, /function visibleKeywords\(words = \[\]\)/u);
    assert.match(source, /grammar\.isGrammarHidden/u);
    assert.match(source, /words: visibleKeywords\(resolved\.words\)/u);
    assert.match(source, /const words = visibleKeywords\(wordIds\.map/u);
  }
});

test("the synchronized resolver and cache versions are deployed together", () => {
  const quizPage = fs.readFileSync(path.join(root, "quiz.html"), "utf8");
  const studyPage = fs.readFileSync(path.join(root, "study-quiz.html"), "utf8");
  const worker = fs.readFileSync(path.join(root, "service-worker.js"), "utf8");

  for (const source of [quizPage, studyPage, worker]) {
    assert.match(source, /patenteContextResolverV3\.js\?v=4\.2\.0-word-senses/u);
  }
  for (const [page, name] of [[quizPage, "quiz-help"], [studyPage, "study-quiz"]]) {
    const url = page.match(new RegExp('src="(' + name + '\\.js\\?[^"]+)"'))[1];
    assert.ok(worker.includes(url));
  }
});

test("Bangla modal gloss follows the Italian occurrence and the listening text", () => {
  for (const [question, expected] of [
    ["Il segnale può essere temporaneo", "হতে পারে"],
    ["Il veicolo può sorpassare", "ওভারটেক করতে পারে"],
    ["In curva si può sorpassare", "ওভারটেক করা যায়"],
    ["In una carreggiata extraurbana del tipo rappresentato si può sempre marciare per file parallele", "চলা যায়"]
  ]) {
    const result = Resolver.create(runtimeFor(question, [entry("modal", "può")])).resolve({id:"q00220", question});
    assert.equal(result.words[0].bangla, expected);
    assert.ok(result.words[0].ttsBn.startsWith(expected));
    assert.equal(result.ttsBn, result.words[0].ttsBn);
  }
});

test("overtaking includes the familiar Bangla loanword in both catalog versions", () => {
  const definition = "সামনের যানবাহনকে পাশ কাটিয়ে এগিয়ে যাওয়া ( ওভারটেক )।";
  const question = "In una carreggiata del tipo rappresentato si può sorpassare anche in curva";
  const result = Resolver.create(runtimeFor(question, [entry("verb", "sorpassare")])).resolve({id:"q00220", question});
  assert.equal(result.words[0].bangla, "ওভারটেক করা");
  assert.equal(result.words[0].simpleBn, definition);
  assert.equal(result.words[0].ttsBn, definition);
  const local = JSON.parse(fs.readFileSync(path.join(root, "data/patente/quiz-help-runtime-v2.json"), "utf8"));
  assert.equal(local.words.w_sorpasso[3], definition);
  assert.equal(local.words.w_sorpasso[5], definition);
});

test("the full Italian context selects the Bangla sense in both glossary paths", () => {
  for (const [question, term, expected] of [
    ["Il carico non deve superare il limite di sagoma stabilito per ogni tipo di veicolo", "superare", "সীমা ছাড়ানো"],
    ["La fermata del veicolo è la temporanea sospensione della marcia", "fermata", null],
    ["Occorre prestare attenzione ai pedoni presenti alla fermata del tram", "fermata", "ট্রাম স্টপ"],
    ["È opportuno innestare una marcia superiore", "marcia", "গিয়ার"],
    ["Durante la marcia si accendono i fari", "marcia", null],
    ["Il conducente può superare un autobus", "superare", null],
    ["In discesa è opportuno procedere con marce basse", "basse", "কম নম্বরের"],
    ["La strada è composta da due carreggiate", "carreggiate", "যান চলাচলের অংশগুলো"],
    ["Le luci anabbaglianti sono accese", "luci anabbaglianti", "লো বিম"]
  ]) {
    const item = entry("w", term);
    const word = Resolver.create(runtimeFor(question,[item])).resolve({id:"q00220",question}).words[0];
    const legacy = Resolver.reviewWord({italian:term,bangla:item.bn}, question);
    assert.equal(word.bangla, expected || item.bn, question);
    assert.equal(legacy.bangla, word.bangla);
    if (expected) assert.equal(word.ttsBn, word.simpleBn);
  }
  const whole = "ট্রাফিক লাইট বা ট্রাফিক পুলিশ দিয়ে নিয়ন্ত্রিত নয় এমন পথচারী পারাপার";
  assert.equal(Resolver.shortBangla({bn: whole}), whole);
});
