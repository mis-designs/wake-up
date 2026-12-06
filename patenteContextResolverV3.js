(function exposePatenteContextResolverV3(root, factory) {
  const glossaryResolver = typeof module === "object" && module.exports
    ? require("./patenteGlossaryResolver.js")
    : root?.PatenteGlossaryResolver;
  const api = factory(glossaryResolver);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.PatenteContextResolverV3 = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createResolverApi(GlossaryResolver) {
  "use strict";

  function normalizeItalian(value = "") {
    return String(value)
      .normalize("NFC")
      .toLocaleLowerCase("it-IT")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[\u2018\u2019`\u00b4]/gu, "'")
      .replace(/[^\p{L}\p{N}']+/gu, " ")
      .trim()
      .replace(/\s+/gu, " ");
  }

  function normalizeForMatch(value = "") {
    return normalizeItalian(value).replace(/'/gu, " ").replace(/\s+/gu, " ").trim();
  }

  function italianTokenStem(value = "") {
    const token = normalizeForMatch(value);
    if (token.length <= 3) return token;
    if (/[cg]i[ae]$/u.test(token)) return token.slice(0, -2);
    let stem = token.replace(/[aeio]$/u, "");
    if (/[ei]$/u.test(token) && /[cg]h$/u.test(stem)) stem = stem.slice(0, -1);
    return stem;
  }

  function containsItalianPhrase(text = "", phrase = "") {
    const sourceTokens = normalizeForMatch(text).split(" ").filter(Boolean);
    const phraseTokens = normalizeForMatch(phrase).split(" ").filter(Boolean);
    if (!phraseTokens.length || phraseTokens.length > sourceTokens.length) return false;
    for (let start = 0; start <= sourceTokens.length - phraseTokens.length; start += 1) {
      const matches = phraseTokens.every((token, offset) => {
        const sourceToken = sourceTokens[start + offset];
        return sourceToken === token || italianTokenStem(sourceToken) === italianTokenStem(token);
      });
      if (matches) return true;
    }
    return false;
  }

  function figureNumber(question = {}) {
    const source = String(question.figure || question.img || "");
    return source.match(/(\d+)(?=\.[a-z0-9]+$|$)/i)?.[1] || "";
  }

  function hashFingerprint(question = {}) {
    const value = `${normalizeItalian(question.question || question.q)}|${figureNumber(question)}`;
    let hash = 0x811c9dc5;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(36);
  }

  function normalizeQuizId(value = "") {
    const source = String(value || "").trim().toLocaleLowerCase("it-IT");
    if (/^q\d{5}$/u.test(source)) return source;
    const digits = source.match(/^(?:q)?(\d+)$/u)?.[1];
    if (!digits) return "";
    const number = Number(digits);
    return Number.isFinite(number) && number > 0
      ? `q${String(number).padStart(5, "0")}`
      : "";
  }

  function isPublishableEntry(entry) {
    return Boolean(
      entry &&
      ["approved", "high"].includes(entry.status) &&
      ["approved", "high"].includes(entry.confidence) &&
      entry.bn
    );
  }

  function tokenCount(value = "") {
    return normalizeItalian(value).split(" ").filter(Boolean).length;
  }

  function entryForms(entry, { forPhraseMatch = false } = {}) {
    const canonicalTokenCount = tokenCount(entry?.canonical_italian);
    return [
      entry?.canonical_italian,
      ...(entry?.aliases_it || []),
      ...(entry?.forms || []).map(form => typeof form === "string" ? form : form?.text)
    ]
      .filter(Boolean)
      .filter(form =>
        !forPhraseMatch ||
        entry?.type !== "technical_phrase" ||
        canonicalTokenCount <= 1 ||
        tokenCount(form) > 1
      )
      .filter((form, index, forms) =>
        forms.findIndex(candidate => normalizeItalian(candidate) === normalizeItalian(form)) === index
      );
  }

  function displayForm(questionText, entry) {
    const normalizedQuestion = ` ${normalizeForMatch(questionText)} `;
    const candidates = entryForms(entry, { forPhraseMatch: entry?.type === "technical_phrase" })
      .sort((left, right) => right.length - left.length);
    return candidates.find(candidate =>
      normalizedQuestion.includes(` ${normalizeForMatch(candidate)} `)
    ) || entry.canonical_italian;
  }

  function hasOverlap(candidate, ranges) {
    return ranges.some(range =>
      candidate.start < range.end && candidate.end > range.start
    );
  }

  function findLongestPhraseMatches(text, entries) {
    const normalized = normalizeForMatch(text);
    const matches = [];
    for (const entry of entries) {
      if (!entry || entry.type !== "technical_phrase" || !isPublishableEntry(entry)) continue;
      const forms = entryForms(entry, { forPhraseMatch: true })
        .map(normalizeForMatch)
        .filter(Boolean)
        .sort((left, right) => right.length - left.length);
      let best = null;
      for (const form of forms) {
        const start = (` ${normalized} `).indexOf(` ${form} `);
        if (start < 0) continue;
        const candidate = {
          entry,
          start,
          end: start + form.length,
          token_count: form.split(" ").length,
          length: form.length
        };
        if (!best || candidate.token_count > best.token_count || candidate.length > best.length) {
          best = candidate;
        }
      }
      if (best) matches.push(best);
    }
    matches.sort((left, right) =>
      Number(right.entry?.translation_authority === "package_v2") - Number(left.entry?.translation_authority === "package_v2") ||
      right.token_count - left.token_count ||
      right.length - left.length ||
      left.start - right.start ||
      left.entry.id.localeCompare(right.entry.id)
    );
    const selected = [];
    for (const match of matches) {
      if (hasOverlap(match, selected)) continue;
      selected.push(match);
    }
    return selected.sort((left, right) => left.start - right.start);
  }

  // Use the matched occurrence: one quiz can use the same modal in two senses.
  function reviewedKeyword(entry, question) {
    const surface = normalizeItalian(entry.display_italian || entry.canonical_italian);
    if (surface === "sorpassare" || surface === "sorpasso") {
      const definition = "সামনের যানবাহনকে পাশ কাটিয়ে এগিয়ে যাওয়া ( ওভারটেক )।";
      return { ...entry, bn: "ওভারটেক" + (surface === "sorpassare" ? " করা" : ""),
        simple_bn: definition, tts_bn: definition };
    }
    if (surface !== "puo" && surface !== "puo essere" && surface !== "si puo") return entry;
    const before = normalizeItalian(question.slice(0, entry.display_start));
    const after = normalizeItalian(question.slice(entry.display_end))
      .replace(/^(?:(?:sempre|anche|ancora|comunque|talvolta|quindi) )+/u, "");
    const impersonal = surface === "si puo" || /(?:^| )si$/u.test(before);
    let meaning = "করতে পারে";
    let explanation = "বাক্যভেদে কোনো কাজ করার সামর্থ্য, অনুমতি বা সম্ভাবনা বোঝায়।";
    if (surface === "puo essere" || /^essere\b/u.test(after)) {
      meaning = "হতে পারে";
      explanation = "কিছু হওয়ার সম্ভাবনা বোঝায়।";
    } else if (impersonal) {
      meaning = "করা যায়";
      explanation = "এখানে বোঝায় যে কাজটি করা সম্ভব বা তার অনুমতি আছে।";
      if (/^marciare\b/u.test(after)) meaning = "চলা যায়";
      if (/^sorpassare\b/u.test(after)) meaning = "ওভারটেক করা যায়";
    } else if (/^sorpassare\b/u.test(after)) {
      meaning = "ওভারটেক করতে পারে";
    } else if (/^(?:marciare|circolare)\b/u.test(after)) {
      meaning = "চলতে পারে";
    }
    return { ...entry, bn: meaning, simple_bn: explanation, tts_bn: meaning + "। " + explanation };
  }

  // Keep the entire meaning, including a negation at the end of a Bangla clause.
  function shortBangla(entry) {
    return String(entry?.bn || "").trim().replace(/\s+/gu, " ");
  }

  function reviewWord(word, questionText, position) {
    const term = normalizeItalian(word.italian);
    const beam = term.match(/^(?:(?:fari|proiettori|luci|luce)(?: a luce)? )?(anabbagliant[ei]|abbagliant[ei])$/u);
    if (beam && (term.includes(" ") || /বিম/u.test(word.bangla))) {
      const dipped = beam[1].startsWith("an");
      const bangla = dipped ? "লো বিম" : "হাই বিম";
      const simpleBn = dipped ? "হেডলাইটের যে আলো নিচের দিকে পড়ে ( লো বিম )।"
        : "দূরের রাস্তা দেখার জন্য হেডলাইটের আলো ( হাই বিম )।";
      return { ...word, bangla, simpleBn, simpleIt: dipped ? "Il fascio anabbagliante dei fari." : "Il fascio di profondità dei fari.", ttsBn: simpleBn };
    }
    if (!REVIEWED_TERMS.has(term)) return word;
    let before, after;
    if (Number.isInteger(position)) {
      before = normalizeItalian(questionText.slice(0, position));
      after = normalizeItalian(questionText.slice(position + word.italian.length));
    } else {
      // The offline catalog has aliases but no offsets. Require a unique match.
      const phrase = " " + normalizeItalian(questionText) + " ";
      const token = " " + term + " ";
      const at = phrase.indexOf(token);
      if (at < 0 || at !== phrase.lastIndexOf(token)) return word;
      before = phrase.slice(0, at).trim();
      after = phrase.slice(at + token.length).trim();
    }
    const meaning = (bangla, simpleBn, simpleIt) => ({...word, bangla, simpleBn, simpleIt, ttsBn: simpleBn});
    switch (term) {
      case "superare":
        if (/^(?:(?:il|i) limit[ei]|la velocita|la massa|il peso|(?:(?:i|gli|le) )?[0-9]+ (?:km|metri|tonnellate))\b/u.test(after)) {
          return meaning("সীমা ছাড়ানো", "এখানে নির্দিষ্ট মাপ, ওজন বা গতির সীমা ছাড়ানোর কথা বলা হয়েছে।", "Andare oltre il valore indicato.");
        }
        break;
      case "fermata":
      case "fermate": {
        const stop = after.match(/^(?:del |degli |dei |dell'|di (?:un |uno )?)(tram|autobus|filobus|scuolabus)\b/u);
        if (!stop || !/(?:^| )(?:alla|alle|delle|la|le|di)$/u.test(before)) break;
        const vehicle = {tram:"ট্রাম", autobus:"বাস", filobus:"ট্রলিবাস", scuolabus:"স্কুলবাস"}[stop[1]];
        const plural = term === "fermate";
        return meaning(vehicle + (plural ? " স্টপগুলো" : " স্টপ"), "যেখানে যাত্রীরা " + vehicle + " থেকে নামেন বা তাতে ওঠেন।",
          plural ? "I punti dove salgono e scendono i passeggeri." : "Il punto dove salgono e scendono i passeggeri.");
      }
      case "marcia":
        if (/^(?:bassa|alta|superiore|inferiore|inserita)\b/u.test(after) ||
            /(?:^| )(?:cambiare|innestare|prima|seconda|terza|quarta|quinta|sesta)$/u.test(before)) {
          return meaning("গিয়ার", "এখানে গাড়ির গিয়ার বোঝানো হয়েছে।", "Un rapporto del cambio del veicolo.");
        }
        break;
      case "basse":
      case "bassa":
        if (/(?:^| )marc(?:ia|e)$/u.test(before)) return meaning("কম নম্বরের", "কম নম্বরের গিয়ার, যেমন প্রথম বা দ্বিতীয় গিয়ার।", "Di un rapporto basso del cambio.");
        break;
      case "telepass":
        return meaning("টেলিপাস", "টেলিপাস দিয়ে টোলের টাকা স্বয়ংক্রিয়ভাবে পরিশোধ করা যায়।", "Il sistema per pagare il pedaggio in modo automatico.");
      case "alt polizia":
        return meaning("পুলিশের থামার নির্দেশ", "এখানে পুলিশ থামার নির্দেশ দিচ্ছে।", "L’ordine di fermarsi al posto di controllo della polizia.");
      case "carreggiate":
        return meaning("যান চলাচলের অংশগুলো", "রাস্তার যে অংশগুলো দিয়ে যানবাহন চলাচল করে।", "Le parti della strada destinate alla circolazione dei veicoli.");
      case "abbagliare":
        return meaning("আলোয় চোখ ধাঁধিয়ে দেওয়া", "তীব্র আলো চোখে পড়লে কিছুক্ষণের জন্য দেখতে অসুবিধা হয়।", "Rendere difficile la vista per qualche istante con una luce intensa.");
      case "abbagliamento":
        return meaning("আলোয় চোখ ধাঁধিয়ে যাওয়া", "তীব্র আলোয় চোখ ধাঁধিয়ে গেলে কিছুক্ষণের জন্য ভালো দেখা যায় না।", "La difficoltà momentanea a vedere a causa di una luce intensa.");
      case "bastone bianco rosso":
        return meaning("সাদা-লাল ছড়ি", "দৃষ্টি ও শ্রবণ উভয় ক্ষেত্রেই প্রতিবন্ধকতা আছে এমন পথচারী এই ছড়ি ব্যবহার করেন।", "Il bastone usato dai pedoni sordociechi.");
      case "attraversamento pedonale non regolato":
        return meaning("ট্রাফিক লাইট বা পুলিশের নিয়ন্ত্রণ ছাড়া পথচারী পারাপার", "এখানে পথচারী পারাপার নিয়ন্ত্রণের জন্য ট্রাফিক লাইট বা ট্রাফিক পুলিশ নেই।", "Un attraversamento senza semaforo o agente che regoli il traffico.");
    }
    return word;
  }

  const REVIEWED_TERMS = new Set(["superare", "fermata", "fermate", "marcia", "bassa", "basse",
    "telepass", "alt polizia", "carreggiate", "abbagliare", "abbagliamento", "bastone bianco rosso", "attraversamento pedonale non regolato"]);

  function entrySemanticKey(entry) {
    if (String(entry?.id || "").startsWith("ai_kw_")) {
      return normalizeItalian(entry?.canonical_italian || entry?.id);
    }
    return normalizeItalian(entry?.lemma || entry?.canonical_italian || entry?.id);
  }

  function preferEntry(left, right, questionText = "") {
    const score = entry => {
      const short = shortBangla(entry);
      const visible = normalizeItalian(displayForm(questionText, entry));
      const canonical = normalizeItalian(entry?.canonical_italian);
      return (canonical && canonical === visible ? 12 : 0)
        + (entry?.translation_authority === "package_v2" ? 64 : 0)
        + (String(entry?.id || "").startsWith("w_") ? 8 : 0)
        + (entry?.status === "approved" ? 4 : 0)
        + (entry?.confidence === "approved" ? 2 : 0)
        + (entry?.simple_it ? 1 : 0)
        - Math.min(short.length, 80) / 1000;
    };
    return score(right) > score(left) ? right : left;
  }

  function dedupeSemanticEntries(entries, questionText = "") {
    const order = [];
    const byKey = new Map();
    for (const entry of entries) {
      const key = entrySemanticKey(entry);
      if (!key) continue;
      if (!byKey.has(key)) {
        order.push(key);
        byKey.set(key, entry);
      } else {
        byKey.set(key, preferEntry(byKey.get(key), entry, questionText));
      }
    }
    const semanticEntries = order.map(key => byKey.get(key));
    const visibleOrder = [];
    const byVisible = new Map();
    for (const entry of semanticEntries) {
      const visible = normalizeItalian(displayForm(questionText, entry));
      if (!visible) continue;
      if (!byVisible.has(visible)) {
        visibleOrder.push(visible);
        byVisible.set(visible, entry);
      } else {
        byVisible.set(visible, preferEntry(byVisible.get(visible), entry, questionText));
      }
    }
    return visibleOrder.map(key => byVisible.get(key));
  }

  function create(runtime) {
    if (!runtime?.quizzes || !runtime?.entries) {
      throw new Error("quiz_help_runtime_v3_invalid");
    }
    if (!GlossaryResolver?.resolveVisibleEntries) {
      throw new Error("patente_glossary_resolver_missing");
    }

    const redirects = runtime.id_redirects || {};
    const glossaryIndex = GlossaryResolver.createIndex(runtime.entries);
    const entryById = id => {
      let current = String(id || "");
      const visited = new Set();
      while (redirects[current] && !visited.has(current)) {
        visited.add(current);
        current = redirects[current];
      }
      return runtime.entries[current] || null;
    };

    function findQuizId(question = {}) {
      const directCandidates = [
        question.canonical_quiz_id,
        question.canonicalQuizId,
        question.quiz_id,
        question.quizId,
        question.id
      ].map(normalizeQuizId).filter(Boolean);
      for (const candidate of directCandidates) {
        if (runtime.quizzes[candidate]) return candidate;
      }
      const fingerprint = hashFingerprint(question);
      const matches = runtime.fingerprint_index?.[fingerprint] || [];
      if (matches.length === 1) return matches[0];
      if (matches.length > 1) {
        const normalizedQuestion = normalizeItalian(question.question || question.q);
        const exact = matches.find(id =>
          normalizeItalian(runtime.quizzes[id]?.question) === normalizedQuestion
        );
        return exact || matches[0];
      }
      return "";
    }

    function resolve(question = {}) {
      const quizId = findQuizId(question);
      if (!quizId) return null;
      const quiz = runtime.quizzes[quizId];
      const questionText = question.question || question.q || quiz.question || "";
      const linked = (quiz.entry_ids || [])
        .map(entryById)
        .filter(isPublishableEntry);

      const glossary = GlossaryResolver.resolveVisibleEntries({
        questionText,
        linkedEntries: linked,
        allEntries: runtime.entries,
        index: glossaryIndex
      });
      const words = glossary.entries.map(entry => reviewedKeyword(entry, questionText));

      const visibleWords = words.map(entry => reviewWord({
        id: entry.id,
        meaningId: entry.meaning_id,
        italian: entry.display_italian || displayForm(questionText, entry),
        canonicalItalian: entry.canonical_italian,
        canonicalKey: entry.canonical_key || normalizeItalian(entry.canonical_italian),
        learningKey: entry.learning_key || entry.id,
        bangla: shortBangla(entry),
        simpleIt: entry.simple_it || "",
        simpleBn: entry.simple_bn || "",
        ttsBn: entry.tts_bn || "",
        translationAuthority: entry.translation_authority || "",
        type: entry.type,
        mode: entry.glossary_mode || "word",
        position: Number(entry.display_start) || 0,
        endPosition: Number(entry.display_end) || 0,
        hasMultipleMeanings: Boolean(entry.has_multiple_meanings),
        confidence: entry.confidence,
        status: entry.status
      }, questionText, entry.display_start));

      return {
        quizId,
        chapter: runtime.chapters?.[quiz.chapter_id] || null,
        topic: runtime.topics?.[quiz.topic_id] || null,
        questionBn: quiz.question_bn_easy || quiz.question_bn || "",
        questionBnEasy: quiz.question_bn_easy || quiz.question_bn || "",
        questionBnStandard: quiz.question_bn_standard || quiz.question_bn || "",
        ttsBn: visibleWords.map(word => word.ttsBn || [word.bangla, word.simpleBn].filter(Boolean).join("। ")).join(" "),
        glossaryAudit: glossary.audit,
        words: visibleWords
      };
    }

    return {
      findQuizId,
      resolve,
      entryById
    };
  }

  return {
    create,
    normalizeItalian,
    containsItalianPhrase,
    normalizeQuizId,
    hashFingerprint,
    findLongestPhraseMatches,
    isPublishableEntry,
    shortBangla,
    reviewWord,
    dedupeSemanticEntries
  };
});
