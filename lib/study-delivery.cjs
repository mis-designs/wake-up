const crypto = require("node:crypto");
const media = require("./media-access.cjs");
// Preview peers are set by the project owner in Vercel, never from a browser
// header. An unpaired preview cannot send proofs to the production site.
const preview = process.env.VERCEL_ENV === "preview";
const previewHost = process.env.STUDY_PREVIEW_PEER_HOST || "";
const target = !preview ? "https://www.tmmbooks.eu/api/study-help"
  : previewHost === "all-books-tmm-git-fix-book-media-privacy-mis-designs-projects.vercel.app"
    ? "https://" + previewHost + "/api/study-help" : null;
const scope = preview ? "school-study-catalog-preview-v1" : "school-study-catalog-v1";
const cache = new Map(), pending = new Map();
const duration = 5 * 60_000;
const digest = text => crypto.createHash("sha256").update(text).digest("hex");

function selector(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (body.kind === "dictionary") return {kind:"dictionary"};
  if (body.kind === "word" && typeof body.id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(body.id)) {
    return {kind:"word", id:body.id};
  }
  if (body.kind !== "quiz") return null;
  const {id="",fp=""} = body;
  if (typeof id !== "string" || typeof fp !== "string" || (!id && !fp)
      || (id && !/^q\d{5}$/.test(id)) || (fp && !/^[a-z0-9]{1,8}$/.test(fp))) return null;
  return {kind:"quiz", id, fp};
}

async function once(key, load, lifetime = 600000) {
  const prior = cache.get(key);
  if (prior && prior.until > Date.now()) return prior.value;
  if (pending.has(key)) return pending.get(key);
  if (pending.size >= 64) throw new Error("busy");
  const task = Promise.resolve().then(load).then(value => {
    if (value) {
      cache.delete(key);
      while (cache.size >= 160) cache.delete(cache.keys().next().value);
      cache.set(key,{value,until:Date.now()+lifetime});
    }
    return value;
  }).finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}

function validWindow(until) {
  const left = until - Date.now();
  return Number.isSafeInteger(until) && left > 0 && left <= duration;
}
async function post(url, body, headers = {}) {
  if (!url) throw new Error("preview_not_paired");
  if (preview) {
    // The deployment must also trust the calling project in Vercel.
    // Keep platform authentication separate from the application proof.
    const oidc = await require("@vercel/oidc").getVercelOidcToken();
    if (!oidc) throw new Error("preview_identity_missing");
    headers = {...headers, "x-vercel-trusted-oidc-idp-token": oidc};
  }
  const response = await fetch(url, {
    method:"POST", headers:{"Content-Type":"application/json", ...headers},
    body:JSON.stringify(body), redirect:"error", cache:"no-store", signal:AbortSignal.timeout(6000)
  });
  if (!response.ok) throw new Error("catalog_unavailable");
  return response.json();
}

// Service-only proof. Only its digest can be verified at the issuer.
// No student session, user identifier, or explanation ever goes into a URL.
function serviceProof(until) {
  return crypto.createHmac("sha256",process.env.SESSION_SECRET)
    .update(scope + "\n" + until).digest("hex");
}
let until = 0;
async function read(params) {
  return once(JSON.stringify(params), async () => {
    if (!validWindow(until) || until - Date.now() < 15000) until = Date.now() + duration;
    return post(target, params, { "X-TMM-Study-Proof": until+"."+serviceProof(until) });
  });
}

function fallback(params) {
  const local = require("../data/patente/quiz-help-runtime-v2.json");
  if (params.kind === "dictionary") return {fallback:true,words:local.words};
  if (params.kind !== "quiz" || !Object.hasOwn(local.quizzes, params.fp)) return null;
  const row = local.quizzes[params.fp];
  if (!row || (params.id && row[0] !== params.id)) return null;
  const [,chapter,topic,words] = row;
  return {source:"runtime_v2", quizzes:{[params.fp]:row}, chapters:{[chapter]:local.chapters[chapter]},
    topics:{[topic]:local.topics[topic]},words:Object.fromEntries(words.map(id=>[id,local.words[id]]))};
}

async function handle(req, res) {
  media.protect(res);
  res.setHeader("Content-Type","application/json; charset=utf-8");
  function finish(status, data) {
    res.statusCode = status;
    res.end(data ? JSON.stringify(data) : undefined);
  }
  if (req.method !== "POST") return finish(405);
  if (!media.sameApp(req)) return finish(403);
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] || "")) return finish(415);
  if (Number(req.headers["content-length"]) > 1024) return finish(413);
  let body = req.body;
  if (typeof body === "string") {
    if (body.length > 1024) return finish(413);
    try { body = JSON.parse(body); } catch { return finish(400); }
  }
  try {
    if (body?.kind === "verify") {
      const match = validWindow(body.until) && typeof body.digest === "string" &&
        /^[a-f0-9]{64}$/.test(body.digest) &&
        crypto.timingSafeEqual(Buffer.from(body.digest), Buffer.from(digest(serviceProof(body.until))));
      return finish(200,{verified: !!match});
    }
    const params = selector(body);
    if (!params) return finish(400);
    const auth = media.permission(req.headers.authorization);
    if (!auth || auth.scope === "basic") {
      return finish(auth ? 403 : 401);
    }
    if (params.kind === "word") return finish(403); // Only the server-side audio path uses this.
    const result = await read(params).catch(() => fallback(params));
    return result ? finish(200, result) : finish(503);
  } catch {
    return finish(503);
  }
}
module.exports = {handle, read, selector};
