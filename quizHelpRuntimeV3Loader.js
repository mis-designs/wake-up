(function exposeQuizHelpRuntimeV3Loader(root) {
  "use strict";

  function hasBengaliCharacters(value = "") {
    return [...String(value || "")].some(character => {
      const codePoint = character.codePointAt(0);
      return codePoint >= 0x0980 && codePoint <= 0x09ff;
    });
  }

  function assertTranslationEncoding(runtime) {
    const questionTranslations = Object.values(runtime.quizzes || {})
      .map(quiz => String(quiz?.question_bn_easy || quiz?.question_bn_standard || quiz?.question_bn || "").trim())
      .filter(Boolean);
    const validQuestionTranslations = questionTranslations.filter(hasBengaliCharacters).length;
    if (questionTranslations.length && validQuestionTranslations / questionTranslations.length < 0.9) {
      throw new Error("quiz_help_runtime_translation_encoding_invalid");
    }

    // A single plate can contain a literal letter or sign such as STOP.
    // These are intentional inscriptions, not translations in another script.
    const wordTranslations = Object.values(runtime.entries || {})
      .filter(entry => !(/^(?:[A-Z]|STOP|ALT-POLIZIA|BUS|Telepass)$/.test(entry.bn || "") &&
        entry.bn.toLowerCase() === String(entry.canonical_italian).toLowerCase()))
      .map(entry => String(entry?.bn || "").trim())
      .filter(Boolean);
    const validWordTranslations = wordTranslations.filter(hasBengaliCharacters).length;
    if (wordTranslations.length && validWordTranslations / wordTranslations.length < 0.9) {
      throw new Error("quiz_help_runtime_word_encoding_invalid");
    }
  }

  const available = new Map(), pending = new Map();
  const ttl = 10 * 60_000;
  let owner = "";
  function clear() {
    for (const job of pending.values()) job.controller.abort();
    pending.clear();
    available.clear();
    owner = "";
  }
  root.addEventListener?.("pagehide", clear);
  root.addEventListener?.("storage", event => {
    if (!event.key || ["user_session","accessToken","allBooks.accessToken"].includes(event.key)) clear();
  });
  async function load(question, {signal, matchTextOnly = false} = {}) {
    const resolver = root.PatenteContextResolverV3;
    if (!question || !resolver || signal?.aborted) throw new Error("question_required");
    const id = matchTextOnly ? "" : [
      question.helpId, question.canonical_quiz_id, question.canonicalQuizId,
      question.quiz_id, question.quizId, question.id
    ].map(resolver.normalizeQuizId).find(Boolean) || "";
    const fp = resolver.hashFingerprint(question);
    const key = id + "|" + fp;
    const token = await root.PrivateMedia?.access();
    if (!token || signal?.aborted) throw new Error("access_required");
    if (owner !== token) { clear(); owner = token; }
    const hit = available.get(key);
    if (hit && hit.expires > Date.now()) return hit.bundle;
    if (pending.has(key)) return pending.get(key).promise;
    if (pending.size >= 16) throw new Error("help_busy");
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, {once:true});
    const timer = setTimeout(abort, 8500);
    const job = { controller };
    pending.set(key,job);
    job.promise = (async () => {
      const result = await root.fetch("/api/study-help", {
        method:"POST", mode:"same-origin", credentials:"same-origin", cache:"no-store", redirect:"error",
        headers:{"Content-Type":"application/json", Authorization:"Bearer " + token},
        body: JSON.stringify({kind:"quiz", id, fp}), signal:controller.signal
      });
      if (!result.ok) throw new Error("help_unavailable");
      const runtime = await result.json();
      if (controller.signal.aborted || owner !== token) throw new Error("cancelled");
      if (runtime?.source === "runtime_v2" && runtime.quizzes && runtime.words) return runtime;
      if (runtime?.schema_version !== "3.0.0" ||
          !runtime.quizzes || !runtime.entries) throw new Error("invalid_help");
      assertTranslationEncoding(runtime);
      const bundle = { runtime, resolver:resolver.create(runtime) };
      if (available.size >= 64) available.delete(available.keys().next().value);
      available.set(key, {bundle, expires:Date.now()+ttl});
      return bundle;
    })().finally(() => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (pending.get(key) === job) pending.delete(key);
    });
    return job.promise;
  }
  root.QuizHelpRuntimeV3 = {enabled:()=>true, load, clear};
})(typeof globalThis !== "undefined" ? globalThis : window);
