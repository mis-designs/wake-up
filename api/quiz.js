import { animalSceneFor } from "../quiz-effects.mjs";
import { studyVideoIndex } from "../lib/study-video-index.mjs";
import { studyWordCounts } from "../lib/study-word-counts.mjs";
import { topicImages, serveTopicPhoto, quizDictionaryPhotos } from "../lib/study-topic-images.mjs";
import { studyChapters, studyPage, studySelection, studyTopicVideoRow, allAudioIdentity } from "../lib/all-study.mjs";
import { figureVideoPractice, drawAllQuiz, allQuizClaims, allQuizWithHints, gradeAllQuiz, allQuizRecordingId, issuedAllQuizRow } from "../lib/all-quiz.mjs";
import figureVideos from '../lib/figure-video.cjs';
import crypto from "crypto";
import { reelCatalogue } from '../lib/magic-reels.mjs';
import { gallerySnapshot, resolveGalleryRow, invalidateGallery } from '../lib/video-gallery.mjs';
import { isQuizTheoryAction, quizTheoryResponse } from "../lib/quiz-theory-response.mjs";
import { audioLookupKeys, selectAudioRow } from "../lib/quiz-audio-lookup.mjs";
import { decodeQuizAudioUpload, saveMissingQuizAudio } from "../lib/quiz-audio-upload.mjs";
import { createWorkCache } from "../lib/bounded-work-cache.mjs";
import { hasQuizBankCheck, writeQuizBankCheck, QUIZ_BANK_ALLOW_TTL_MS } from "../lib/quizbank-validation.mjs";
import { createRequire } from "module";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { neon } from "@neondatabase/serverless";
import { applyQuizFigureCorrections } from "./quiz-figure-corrections.mjs";
import { getExplanationFiguresFromObjectKeys, explanationListingMatchesAssets, explanationFilesFromObjects } from "./quiz-explanation-availability.mjs";
import { getMagicBookStorage, isMagicBookStorageConfigured } from "./magicbook-storage.mjs";
import { selectFigureStudyExamples } from "./figure-study.mjs";
import { getVideoClassCatalog } from "./video-class-catalog.mjs";
import { detectQuizAudioMimeType, normalizeQuizAudioMimeType } from "./audio-mime.mjs";
import { fetchServiceJson, fetchUpstreamJson, publicApiError, withOperationalTimeout } from "./upstream-fetch.mjs";
import { normalizeStudyChapter, selectStudyChapterRows } from "./study-quiz.mjs";
import { resolveDictionaryAudio, dictionarySpeechChunks } from "./dictionary-audio.mjs";
import { quizAudioCatalog, quizAudioLegacyRegistry } from "./quiz-audio-catalog.mjs";
import { matchesQuizAudioIdentityTicket } from "./quiz-audio-ticket.mjs";
import {
  applyCuratedQuizTranslation,
  getCuratedQuizTranslation
} from "./quiz-translations.mjs";
import {
  LOCAL_EXAM_ROWS,
  LOCAL_MAGIC_BOOK_ROWS,
  addLocalAdminAnswers,
  getLocalCatalog,
  gradeLocalQuiz,
  hideLocalCorrectAnswers,
  selectLocalQuizRows
} from "./local-quiz-bank.mjs";

const require = createRequire(import.meta.url);
const classroom = require('../lib/classroom.cjs');
const classroomTopics = createWorkCache({maxEntries:128,ttlMs:5*60*1000});
const quizVideo = require('../lib/quiz-video.cjs');
const videoArchive = require('../lib/video-archive.cjs');
const {englishRows} = require('../lib/quiz-english.cjs');
const masterAdmin = require('../lib/master-admin.cjs');
// One optional database query for the issued sheet. No media downloads or
// per-question R2 probes. Unknown objects still use the verified status route.
async function learnerAudioIndex(req, res, rows) {
  if (req.query?.audioIndex !== "1" || !isQuizAudioConfigured() || rows.length > 100 ||
      req.aborted || req.signal?.aborted || res.destroyed) return {};
  const controller = new AbortController();
  const cancel = () => controller.abort();
  req.once?.("aborted", cancel);
  res.once?.("close", cancel);
  req.signal?.addEventListener("abort", cancel, { once: true });
  try {
    const indexed = [];
    for (const row of rows) {
      if (!row || row.hasSharedAudioSource === false) continue;
      const question = row.audioQuestion || row.question;
      const figure = row.audioFigure ?? row.figure ?? "";
      try {
        const identity = String(row.id).startsWith("all_")
          ? allAudioIdentity(row.id, question, figure)
          : quizAudioCatalog.resolve({ questionId: row.id, question, figure });
        indexed.push([row.id, identity]);
      } catch { /* Leave an unrecognized row to the individual lookup. */ }
    }
    const keys = [...new Set(indexed.flatMap(([, identity]) => audioLookupKeys(identity)))];
    if (!keys.length || controller.signal.aborted) return {};
    const recordings = await withOperationalTimeout(getQuizAudioRows(keys, controller.signal), {
      service: "quiz_audio_index", timeoutMs: 350
    });
    if (controller.signal.aborted) return {};
    const audioIndex = {};
    for (const [id, identity] of indexed) {
      const { row, requiresReview } = selectAudioRow(identity, recordings, isLegacyQuizAudioAmbiguous);
      if (requiresReview) continue;
      if (!row) {
        audioIndex[id] = { available: false };
      } else {
        const known = quizAudioObjectAvailabilityCache.get(row.audio_key);
        if (known && known.expiresAt > Date.now()) {
          audioIndex[id] = { available: known.available, durationMs: row.audio_duration_ms || null };
        }
      }
    }
    return Object.keys(audioIndex).length ? { audioIndex } : {};
  } catch {
    return {};
  } finally {
    cancel();
    req.removeListener?.("aborted", cancel);
    res.removeListener?.("close", cancel);
    req.signal?.removeEventListener("abort", cancel);
  }
}

async function learnerMediaIndex(req, res, access, rows, claims) {
  if (req.aborted || req.signal?.aborted || res.destroyed || req.query?.mediaIndex !== "1" ||
      access.role !== "user" || !rows.length) return {};
  const [video, audio] = await Promise.all([
    learnerVideoIndex(req, access, rows, claims),
    learnerAudioIndex(req, res, rows)
  ]);
  return { ...video, ...audio };
}

async function learnerVideoIndex(req, access, rows, claims) {
  if (req.aborted || req.query?.mediaIndex !== "1" || access.role !== "user" || !rows.length) return {};
  try {
    const source = claims ? rows.map(row => issuedAllQuizRow(claims, row.id)) : rows;
    const missingVideos = await withOperationalTimeout(videoArchive.missingQuizVideos(source), {
      service: "quiz_video_index", timeoutMs: 350
    });
    return missingVideos?.ids.length && !req.aborted ? { missingVideos } : {};
  } catch {
    // Unknown availability: the normal per-question lookup stays enabled.
    return {};
  }
}

// A learner only needs the animal module for sheets with a matching sentence.
// Never send the full effects grant or master controls to a learner.
export function quizDisplayAccess(role, master, rows) {
  if (role === "user" && rows?.some(row => animalSceneFor(row.question))) return { animalMoments: true };
  if (role !== "admin") return {};
  return master ? { quizMoments: true, masterDrive: true } : { quizMoments: true };
}
function quizDisplayForSession(access, phone, deviceId, accessToken, rows) {
  return quizDisplayAccess(access.role, access.role === "admin" &&
    isQuizVideoMaster({phone,deviceId,accessToken:access.accessToken || accessToken}), rows);
}
export function isQuizVideoMaster(data) {
  const proof = verifySignedToken(data.accessToken, { phone: data.phone, deviceId: data.deviceId, purpose: 'access' });
  return proof.ok && isAdminPhone(data.phone) && masterAdmin.isMaster(proof.payload);
}
export async function serveQuizVideo({ action, row, master, owner, video, allowFigureRead = false }, req, res) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const onClose = () => { if (!res.writableEnded) abort(); };
  req.once?.('aborted', abort); res.once?.('close', onClose);
  const playback = action === 'playStudyTopicCut' || action === 'playFigureCut';
  const timer = setTimeout(abort, playback ? 265000 : 20000);
  try {
    const streamCut = playback ? (source,read,signal) =>
      require('../lib/study-topic-stream.cjs').stream(source,read,signal,res) : undefined;
    return await quizVideo.runRequest({ action, row, master, allowFigureRead, owner, data: video, signal: controller.signal, streamCut });
  } finally { clearTimeout(timer); req.removeListener?.('aborted', abort); res.removeListener?.('close', onClose); }
}
export async function playFigureCut(figure, video, req, res) {
  const match = /^(?:fig)?([1-9][0-9]{0,4})$/.exec(String(figure || ''));
  const row = match && figureVideos.resolveFigureVideoRow('fv_' + match[1]);
  if (!row || typeof video?.cutId !== 'string') return res.status(400).json({error:'invalid_clip'});
  try {
    return await serveQuizVideo({action:'playFigureCut',row,allowFigureRead:true,video:{cutId:video.cutId,block:video.block}},req,res);
  } catch (error) {
    if (res.destroyed || res.headersSent) { if (!res.writableEnded) res.destroy(); return; }
    throw error;
  }
}
export async function serveFigureVideo(figure, req, res, role, partId) {
  const match=/^(?:fig)?([1-9][0-9]{0,4})$/.exec(String(figure||''));
  const row=match&&figureVideos.resolveFigureVideoRow('fv_'+match[1]);
  if(!row)return {available:false};
  const video = await serveQuizVideo({action:'getQuizVideo',row,master:false,allowFigureRead:true,video:{partId}},req,res);
  if (!video.available && !video.playlist?.length) return video;
  const practice = figureVideoPractice(row.number);
  return { ...video, practice: practice && englishRows([practice],role,req.query?.quizLanguage)[0] };
}
const {
  QUIZ_AUDIO_IDENTITY_VERSION,
  getQuizAudioIdentity,
  normalizeQuizAudioFigure
} = require("../quiz-audio-identity.cjs");

const ACCESS_GAS_URL = process.env.GAS_ACCESS_URL;
const ACCESS_GAS_SECRET = process.env.GAS_SECRET;
const QUIZ_GAS_URL = process.env.QUIZ_GAS_URL;
const QUIZ_PROXY_SECRET = process.env.QUIZ_PROXY_SECRET;
const SESSION_SECRET = process.env.SESSION_SECRET;
const QUIZ_AUDIO_R2_BUCKET = process.env.QUIZ_AUDIO_R2_BUCKET;
const QUIZ_AUDIO_R2_ACCOUNT_ID = process.env.QUIZ_AUDIO_R2_ACCOUNT_ID;
const QUIZ_AUDIO_R2_ACCESS_KEY_ID = process.env.QUIZ_AUDIO_R2_ACCESS_KEY_ID;
const QUIZ_AUDIO_R2_SECRET_ACCESS_KEY = process.env.QUIZ_AUDIO_R2_SECRET_ACCESS_KEY;
const EXPLANATION_R2_ACCOUNT_ID = process.env.EXPLANATION_R2_ACCOUNT_ID
  || process.env.R2_ACCOUNT_ID
  || QUIZ_AUDIO_R2_ACCOUNT_ID;
const EXPLANATION_R2_ACCESS_KEY_ID = process.env.EXPLANATION_R2_ACCESS_KEY_ID
  || process.env.R2_ACCESS_KEY_ID
  || QUIZ_AUDIO_R2_ACCESS_KEY_ID;
const EXPLANATION_R2_SECRET_ACCESS_KEY = process.env.EXPLANATION_R2_SECRET_ACCESS_KEY
  || process.env.R2_SECRET_ACCESS_KEY
  || QUIZ_AUDIO_R2_SECRET_ACCESS_KEY;
// The audio bucket can be a different archive. List the same explanations/
// prefix that /api/asset serves, even when only BOOK_R2_* is configured.
const useBookListing = isMagicBookStorageConfigured() && (
  !explanationListingMatchesAssets()
  || !EXPLANATION_R2_ACCESS_KEY_ID
  || !EXPLANATION_R2_SECRET_ACCESS_KEY
);
const EXPLANATION_R2_BUCKET = useBookListing ? process.env.BOOK_R2_BUCKET.trim() : process.env.EXPLANATION_R2_BUCKET
  || process.env.R2_BUCKET_NAME
  || process.env.R2_BUCKET
  || QUIZ_AUDIO_R2_BUCKET;
const QUIZ_AUDIO_DATABASE_URL = process.env.DATABASE_URL || process.env.STORAGE_URL || process.env.NEON_DATABASE_URL;

const GET_ACTIONS = new Set(["getQuiz", "getExplanationFigures", "getItalianAudio", "getBengaliAudio", "getTTS"]);
const BENGALI_TEXT_PATTERN = /[\u0980-\u09ff]/u;
const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000;
const QUIZ_SESSION_TOKEN_TTL_MS = 30 * 60 * 1000;
const PASSING_SCORE_RATIO = 0.9;
const EXAM_CHAPTER_CODE = "0";
const EXAM_POOL_SIZE = 80;
const EXAM_QUIZ_MODES = {
  exam80: {
    mode: "exam80",
    questionCount: 80,
    timerMinutes: 50,
    sessionTtlMs: 55 * 60 * 1000,
    title: "Exam"
  },
  exam30: {
    mode: "exam30",
    questionCount: 30,
    timerMinutes: 20,
    sessionTtlMs: QUIZ_SESSION_TOKEN_TTL_MS,
    title: "Exam"
  }
};

let quizAudioDatabase = null;
// Identical simultaneous TTS requests share only the in-flight result. No
// settled audio or account data is retained; each caller still passes its access checks.
const quizMediaRequests = createWorkCache({ ttlMs: 0, maxPending: 64 });
// Only server-selected catalogue text reaches this cache. Store just the MP3,
// never a student, provider response, token, or an arbitrary TTS request.
const catalogSpeech = createWorkCache({
  maxEntries: 96, maxBytes: 8 * 1024 * 1024, ttlMs: 5 * 60_000,
  sizeOf: result => result?.cacheable ? result.audio.length : Infinity
});
async function speakCatalog({ action, text }) {
  const key = crypto.createHash("sha256").update(JSON.stringify([action, text])).digest("hex");
  const result = await catalogSpeech.run(key, async () => {
    const data = await forwardGetAction({ action, text });
    const audio = data?.audio;
    const cacheable = !data?.error && typeof audio === "string" && audio.length <= 512 * 1024 &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(audio) &&
      detectQuizAudioMimeType(Buffer.from(audio, "base64"), "audio/wav") === "audio/mpeg";
    return cacheable ? { audio, cacheable } : { uncached: data };
  });
  return result.cacheable ? { audio: result.audio } : result.uncached;
}
// Free-form speech can share in-flight work only. Never let a query populate
// the catalogue cache by supplying a valid ID and a different sentence.
function readQuestionSpeech(action, text, row, chapters) {
  const expected = action === "getItalianAudio" ? row?.question : action === "getTTS" ? row?.question_bd : null;
  return !chapters && typeof expected === "string" && expected && text === expected
    ? speakCatalog({action, text: expected})
    : forwardGetAction({action, text, chapters});
}
const pendingAccessReads = createWorkCache({ ttlMs: 0, maxPending: 64 });
const pendingAllQuizChecks = createWorkCache({ ttlMs: 0, maxPending: 64 });
// QuizBank stores only positive entitlement expiry times, never GAS/account
// responses. Keys include the verified access session and its phone/device.
const quizBankAllowedSessions = new Map();
const quizBankAccessPending = new Map();
const QUIZ_BANK_ALLOW_MAX_ENTRIES = 256;
const QUIZ_BANK_ACCESS_MAX_PENDING = 64;
let quizAudioStorage = null;
let quizAudioUploadStorage = null;
let explanationStorage = null;
const quizAudioObjectAvailabilityCache = new Map();
const QUIZ_AUDIO_OBJECT_CACHE_TTL_MS = 5 * 60 * 1000;
const EXPLANATION_FIGURES_CACHE_TTL_MS = 5 * 60 * 1000;
let explanationFiguresCache = { expiresAt: 0, figures: [] };
let explanationFiguresLoading = null;
const magicBookQuestionById = new Map(
  quizAudioCatalog.rows.map(row => [String(row.id ?? "").trim(), String(row.question ?? "").trim()])
);

function adminAudioIdentity(row) {
  const identity = quizAudioCatalog.resolve({ questionId: row.id, question: row.question, figure: row.figure });
  return { ...identity, legacySafe: identity.legacySafe && !isLegacyQuizAudioAmbiguous(identity.legacyQuizKey) };
}

export function getAdminItalianQuestionText(questionId) {
  const id = String(questionId ?? "").trim();
  if (!id) return "";
  return magicBookQuestionById.get(id) || "";
}

export function isExactCatalogQuestion(questionId, questionText) {
  const expected = magicBookQuestionById.get(String(questionId ?? "").trim()) || "";
  return Boolean(expected && expected === String(questionText ?? "").trim());
}

function isQuizAudioConfigured() {
  return Boolean(
    QUIZ_AUDIO_DATABASE_URL &&
    isQuizAudioStorageConfigured()
  );
}

function isQuizAudioStorageConfigured() {
  return Boolean(
    QUIZ_AUDIO_R2_BUCKET &&
    QUIZ_AUDIO_R2_ACCOUNT_ID &&
    QUIZ_AUDIO_R2_ACCESS_KEY_ID &&
    QUIZ_AUDIO_R2_SECRET_ACCESS_KEY
  );
}

function getQuizAudioDatabase() {
  if (!isQuizAudioConfigured()) {
    const error = new Error("quiz_audio_not_configured");
    error.statusCode = 503;
    throw error;
  }
  if (!quizAudioDatabase) quizAudioDatabase = neon(QUIZ_AUDIO_DATABASE_URL);
  return quizAudioDatabase;
}

function getQuizAudioStorage({ singleAttempt = false } = {}) {
  if (!isQuizAudioStorageConfigured()) {
    const error = new Error("quiz_audio_not_configured");
    error.statusCode = 503;
    throw error;
  }
  let client = singleAttempt ? quizAudioUploadStorage : quizAudioStorage;
  if (!client) {
    client = new S3Client({
      region: "auto",
      forcePathStyle: true,
      ...(singleAttempt ? { maxAttempts: 1 } : {}),
      endpoint: `https://${QUIZ_AUDIO_R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: QUIZ_AUDIO_R2_ACCESS_KEY_ID,
        secretAccessKey: QUIZ_AUDIO_R2_SECRET_ACCESS_KEY
      }
    });
    if (singleAttempt) quizAudioUploadStorage = client;
    else quizAudioStorage = client;
  }
  return client;
}

function getExplanationStorage() {
  if (useBookListing) return getMagicBookStorage().client;
  if (!EXPLANATION_R2_BUCKET
    || !EXPLANATION_R2_ACCOUNT_ID
    || !EXPLANATION_R2_ACCESS_KEY_ID
    || !EXPLANATION_R2_SECRET_ACCESS_KEY) {
    const error = new Error("explanation_r2_not_configured");
    error.statusCode = 503;
    throw error;
  }
  if (!explanationStorage) {
    explanationStorage = new S3Client({
      region: "auto",
      forcePathStyle: true,
      endpoint: `https://${EXPLANATION_R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: EXPLANATION_R2_ACCESS_KEY_ID,
        secretAccessKey: EXPLANATION_R2_SECRET_ACCESS_KEY
      }
    });
  }
  return explanationStorage;
}

async function listExplanationFigures() {
  if (explanationFiguresCache.expiresAt > Date.now()) return explanationFiguresCache.figures;
  if (explanationFiguresLoading) return explanationFiguresLoading;

  explanationFiguresLoading = (async () => {
    const keys = [];
    const objects = [];
    const visitedTokens = new Set();
    const deadline = AbortSignal.timeout(6500);
    let continuationToken;
    do {
      const page = await getExplanationStorage().send(new ListObjectsV2Command({
        Bucket: EXPLANATION_R2_BUCKET,
        Prefix: "explanations/",
        ContinuationToken: continuationToken
      }), { abortSignal: deadline });
      if ((!Array.isArray(page.Contents) && page.KeyCount !== 0) || visitedTokens.size >= 50) {
        throw new Error("incomplete_explanation_listing");
      }
      for (const object of page.Contents || []) {
        if (object?.Key) { keys.push(object.Key); objects.push(object); }
      }
      continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
      if (page.IsTruncated && (!continuationToken || visitedTokens.has(continuationToken))) {
        throw new Error("incomplete_explanation_listing");
      }
      if (continuationToken) visitedTokens.add(continuationToken);
    } while (continuationToken);

    const figures = getExplanationFiguresFromObjectKeys(keys);
    explanationFiguresCache = {
      figures,
      files: explanationFilesFromObjects(objects),
      expiresAt: Date.now() + EXPLANATION_FIGURES_CACHE_TTL_MS
    };
    return figures;
  })().finally(() => { explanationFiguresLoading = null; });

  return explanationFiguresLoading;
}

async function readQuizAudioObject(row) {
  const object = await getQuizAudioStorage().send(new GetObjectCommand({
    Bucket: QUIZ_AUDIO_R2_BUCKET,
    Key: row.audio_key
  }));
  const body = object.Body;
  if (!body) throw new Error("quiz_audio_body_missing");
  if (typeof body.transformToByteArray === "function") return body.transformToByteArray();
  if (typeof body.arrayBuffer === "function") return new Uint8Array(await body.arrayBuffer());
  if (Symbol.asyncIterator in Object(body)) {
    const chunks = [];
    for await (const chunk of body) chunks.push(Buffer.from(chunk));
    return new Uint8Array(Buffer.concat(chunks));
  }
  throw new Error("quiz_audio_body_unsupported");
}

function isMissingQuizAudioObject(error) {
  const code = String(error?.name || error?.Code || error?.code || "").toLowerCase();
  const status = Number(error?.$metadata?.httpStatusCode || error?.statusCode || 0);
  return status === 404 || code === "nosuchkey" || code === "notfound";
}

async function hasQuizAudioObject(row) {
  const audioKey = String(row?.audio_key || "");
  if (!audioKey) return false;
  const cached = quizAudioObjectAvailabilityCache.get(audioKey);
  if (cached && cached.expiresAt > Date.now()) return cached.available;
  try {
    const object = await getQuizAudioStorage().send(new HeadObjectCommand({
      Bucket: QUIZ_AUDIO_R2_BUCKET,
      Key: audioKey
    }));
    const available = Number(object.ContentLength || 0) > 0;
    quizAudioObjectAvailabilityCache.set(audioKey, {
      available,
      expiresAt: Date.now() + QUIZ_AUDIO_OBJECT_CACHE_TTL_MS
    });
    return available;
  } catch (error) {
    if (!isMissingQuizAudioObject(error)) throw error;
    quizAudioObjectAvailabilityCache.set(audioKey, {
      available: false,
      expiresAt: Date.now() + QUIZ_AUDIO_OBJECT_CACHE_TTL_MS
    });
    return false;
  }
}

function assertQuizAudioIdentityVersion(value) {
  if (Number(value) !== QUIZ_AUDIO_IDENTITY_VERSION) {
    const error = new Error("quiz_audio_identity_upgrade_required");
    error.statusCode = 409;
    throw error;
  }
}

function isLegacyQuizAudioAmbiguous(legacyQuizKey) {
  return (quizAudioLegacyRegistry?.collisions?.[legacyQuizKey]?.candidates?.length || 0) > 1;
}

async function requireQuizAudioAccess({ phone, deviceId, accessToken, adminOnly = false }, res) {
  const access = await ensureAccess({ phone, deviceId, accessToken });
  if (!access.ok) {
    const error = new Error(access.error || "unauthorized");
    error.statusCode = access.statusCode || 401;
    throw error;
  }
  const isAdmin = access.role === "admin";
  if (adminOnly && !isAdmin) {
    const error = new Error("admin_forbidden");
    error.statusCode = 403;
    throw error;
  }
  // Long quizzes can outlive an access token. Return the renewal once instead
  // of making every subsequent audio status request revalidate at Google.
  if (res && access.accessToken && verifySignedToken(accessToken, {phone, deviceId, purpose:"access"}).signatureValid) {
    res.setHeader("X-Access-Token", access.accessToken);
    res.setHeader("X-Access-Token-Expires", String(access.accessTokenExpiresAt));
  }
  return { access, isAdmin };
}

async function getQuizAudioRow(quizKey) {
  const sql = getQuizAudioDatabase();
  const rows = await sql`
    SELECT quiz_key, audio_key, audio_mime_type, audio_duration_ms
    FROM quiz_audio_explanations
    WHERE quiz_key = ${quizKey}
    LIMIT 1
  `;
  return rows[0] || null;
}

async function getQuizAudioRows(keys, signal) {
  const sql = getQuizAudioDatabase();
  return sql.query(`
    SELECT quiz_key, audio_key, audio_mime_type, audio_duration_ms
    FROM quiz_audio_explanations
    WHERE quiz_key = ANY($1::text[])
  `, [keys], { fetchOptions: { signal } });
}

export async function quizBankSheetAudioIndex(rows, identityFor, signal) {
  const identities = rows.map(identityFor);
  const keys = [...new Set(identities.flatMap(audioLookupKeys))];
  const recordings = await getQuizAudioRows(keys, signal);
  return Object.fromEntries(rows.map((question, index) => {
    const { row } = selectAudioRow(identities[index], recordings, isLegacyQuizAudioAmbiguous);
    return [question.id, { available: Boolean(row?.audio_key), durationMs: row?.audio_duration_ms || null }];
  }));
}

async function findQuizAudioRow(identity) {
  const rows = await getQuizAudioRows(audioLookupKeys(identity));
  return selectAudioRow(identity, rows, isLegacyQuizAudioAmbiguous);
}

async function getCanonicalQuizAudioCandidates(questionId, question, figure) {
  try {
    const identity = quizAudioCatalog.resolve({ questionId, question, figure });
    const row = quizAudioCatalog.rows.find(row => String(row.id) === String(questionId))
      || quizAudioCatalog.rows.find(row => quizAudioCatalog.identityFor(row).quizKey === identity.quizKey);
    return [{ identity, row }];
  } catch (_) { return []; }
}

async function resolveQuizAudioRow({ question, figure, questionId }) {
  const canonicalId = String(questionId).startsWith("all_") ? allQuizRecordingId(questionId) : questionId;
  if (String(questionId).startsWith("all_") && !canonicalId) {
    return { identity: { quizKey: "" }, result: { row: null, requiresReview: false } };
  }
  const identity = quizAudioCatalog.resolve({ questionId: canonicalId, question, figure });
  return { identity, result: await findQuizAudioRow(identity) };
}

function verifyQuizAudioIdentityToken({ token, phone, deviceId, questionId, question, figure }) {
  const verified = verifySignedToken(token, { phone, deviceId, purpose: "quiz-audio" });
  if (!verified.ok) return null;

  const identity = quizAudioCatalog.resolve({ questionId, question, figure });
  return matchesQuizAudioIdentityTicket(verified.payload, {
    questionId,
    quizKey: identity.quizKey,
    legacyQuizKey: identity.legacyQuizKey
  }) ? identity : null;
}

async function resolveQuizAudioRequest({
  question,
  figure,
  questionId,
  audioIdentityToken,
  phone,
  deviceId
}) {
  const trustedIdentity = verifyQuizAudioIdentityToken({
    token: audioIdentityToken,
    phone,
    deviceId,
    questionId,
    question,
    figure
  });

  if (trustedIdentity) {
    const trustedResult = await findQuizAudioRow(trustedIdentity);
    // A signed request proves its identity, never the contents of old audio.
    return { identity: trustedIdentity, result: trustedResult };
  }

  return resolveQuizAudioRow({ question, figure, questionId });
}

function attachQuizAudioIdentityTokens(rows, { phone, deviceId, ttlMs }) {
  return rows.map(row => {
    const audioQuestion = String(row?.audioQuestion || row?.question || "");
    if (!audioQuestion) return row;
    const audioFigure = row?.audioFigure ?? row?.figure ?? "";
    const identity = quizAudioCatalog.resolve({ questionId: row.id, question: audioQuestion, figure: audioFigure });
    const signed = createSignedToken({
      phone,
      deviceId,
      purpose: "quiz-audio",
      ttlMs,
      claims: {
        questionId: String(row?.id ?? ""),
        quizKey: identity.quizKey,
        legacyQuizKey: identity.legacyQuizKey
      }
    });
    return { ...row, audioIdentityToken: signed.token };
  });
}

async function attachCanonicalAudioSources(rows) {
  try {
    return await Promise.all(rows.map(async row => {
      // Single-chapter Magic Book rows have already been verified against the
      // audio DB. Preserve their exact catalog question/figure pair instead
      // of trying to infer another row with a similar text or id.
      if (row.audioQuestion) return row;
      const candidates = await getCanonicalQuizAudioCandidates(row.id, row.question, row.figure);
      const source = candidates[0]?.row;
      return source
        ? { ...row, audioQuestion: source.question, audioFigure: source.figure }
        : row;
    }));
  } catch (_) {
    // Audio metadata must never prevent the quiz itself from loading.
    return rows;
  }
}

async function moveLegacyQuizAudio(identity, { requireAmbiguous }) {
  if (identity.legacySafe === false) {
    const error = new Error("quiz_audio_requires_review"); error.statusCode = 409; throw error;
  }
  const ambiguous = isLegacyQuizAudioAmbiguous(identity.legacyQuizKey);
  if (Boolean(requireAmbiguous) !== ambiguous) {
    const error = new Error(requireAmbiguous ? "quiz_audio_legacy_not_ambiguous" : "quiz_audio_requires_review");
    error.statusCode = 409;
    throw error;
  }
  if (ambiguous) {
    const candidates = quizAudioLegacyRegistry.collisions[identity.legacyQuizKey]?.candidates || [];
    if (!candidates.some(candidate => candidate.figureKey === identity.figureKey)) {
      const error = new Error("quiz_audio_figure_not_in_legacy_candidates");
      error.statusCode = 400;
      throw error;
    }
  }
  const existingTarget = await getQuizAudioRow(identity.quizKey);
  if (existingTarget) {
    if (ambiguous) {
      const error = new Error("quiz_audio_target_already_has_audio");
      error.statusCode = 409;
      throw error;
    }
    const sql = getQuizAudioDatabase();
    await sql`DELETE FROM quiz_audio_explanations WHERE quiz_key = ${identity.legacyQuizKey}`;
    return existingTarget;
  }
  const sql = getQuizAudioDatabase();
  const moved = await sql`
    WITH legacy AS (
      SELECT audio_key, audio_mime_type, audio_duration_ms, created_by, created_at, updated_at
      FROM quiz_audio_explanations
      WHERE quiz_key = ${identity.legacyQuizKey}
    ),
    upserted AS (
      INSERT INTO quiz_audio_explanations (
        quiz_key, audio_key, audio_mime_type, audio_duration_ms, created_by, created_at, updated_at
      )
      SELECT
        ${identity.quizKey}, audio_key, audio_mime_type, audio_duration_ms, created_by, created_at, NOW()
      FROM legacy
      ON CONFLICT (quiz_key) DO NOTHING
      RETURNING quiz_key
    )
    DELETE FROM quiz_audio_explanations
    WHERE quiz_key = ${identity.legacyQuizKey}
      AND EXISTS (SELECT 1 FROM upserted)
    RETURNING quiz_key
  `;
  if (!moved.length) {
    const existing = await getQuizAudioRow(identity.quizKey);
    if (!existing) {
      const error = new Error("quiz_audio_legacy_not_found");
      error.statusCode = 404;
      throw error;
    }
  }
  return getQuizAudioRow(identity.quizKey);
}

async function deleteQuizAudioAssociation(matchedQuizKey, row) {
  const sql = getQuizAudioDatabase();
  const deleted = await sql`
    DELETE FROM quiz_audio_explanations
    WHERE quiz_key = ${matchedQuizKey}
    RETURNING audio_key
  `;
  if (!deleted.length || !row?.audio_key) return false;
  quizAudioObjectAvailabilityCache.delete(String(row.audio_key));
  const references = await sql`
    SELECT 1 FROM quiz_audio_explanations
    WHERE audio_key = ${row.audio_key}
    LIMIT 1
  `;
  if (!references.length) {
    await getQuizAudioStorage().send(new DeleteObjectCommand({
      Bucket: QUIZ_AUDIO_R2_BUCKET,
      Key: row.audio_key
    }));
  }
  return true;
}

async function syncPreviousQuizAudioAssociations(identity) {
  // All Books still uses these established keys. Point them at the confirmed
  // replacement too, instead of deleting a link used by the other app.
  for (const key of identity.previousQuizKeys || []) {
    const sql = getQuizAudioDatabase();
    await sql`
      INSERT INTO quiz_audio_explanations (
        quiz_key, audio_key, audio_mime_type, audio_duration_ms, created_by, created_at, updated_at
      )
      SELECT ${key}, audio_key, audio_mime_type, audio_duration_ms, created_by, created_at, updated_at
      FROM quiz_audio_explanations WHERE quiz_key = ${identity.quizKey}
      ON CONFLICT (quiz_key) DO UPDATE SET
        audio_key = EXCLUDED.audio_key,
        audio_mime_type = EXCLUDED.audio_mime_type,
        audio_duration_ms = EXCLUDED.audio_duration_ms,
        created_by = EXCLUDED.created_by,
        updated_at = EXCLUDED.updated_at
    `;
  }
}

async function retireSafeLegacyAssociation(identity) {
  if (identity.legacySafe === false) return;
  if (isLegacyQuizAudioAmbiguous(identity.legacyQuizKey)) return;
  const sql = getQuizAudioDatabase();
  await sql`
    DELETE FROM quiz_audio_explanations
    WHERE quiz_key = ${identity.legacyQuizKey}
  `;
}

function calculateQuizResult(correctAnswers, totalQuestions) {
  const total = Number(totalQuestions) || 0;
  const correct = Number(correctAnswers) || 0;

  if (total <= 0) {
    return {
      passed: false,
      passingScore: 0,
      scorePercentage: 0
    };
  }

  const passingScore = Math.ceil(total * PASSING_SCORE_RATIO);
  const scorePercentage = Math.round((correct / total) * 100);

  return {
    passed: correct >= passingScore,
    passingScore,
    scorePercentage
  };
}

function getCorrectAnswerCount(result) {
  const candidates = [
    result?.correct,
    result?.correctAnswers,
    result?.correctCount
  ];

  for (const value of candidates) {
    const numberValue = Number(value);
    if (Number.isFinite(numberValue)) return numberValue;
  }

  return 0;
}

function normalizeQuizResult(result, totalQuestions) {
  const correctAnswers = getCorrectAnswerCount(result);
  const calculated = calculateQuizResult(correctAnswers, totalQuestions);

  return {
    ...result,
    correct: correctAnswers,
    totalQuestions: Number(totalQuestions) || 0,
    passingScore: calculated.passingScore,
    scorePercentage: calculated.scorePercentage,
    passed: calculated.passed
  };
}

function normalizePhoneNumber(phone) {
  if (!phone) return "";

  let normalized = String(phone).replace(/\D/g, "");
  if (normalized.startsWith("39") && normalized.length === 12) {
    normalized = normalized.slice(2);
  }

  return normalized;
}

const ADMIN_PHONE_NUMBERS = new Set(
  (process.env.ADMIN_PHONE_NUMBERS || "")
    .split(/[\s,;]+/)
    .map(normalizePhoneNumber)
    .filter(Boolean)
);

function isAdminPhone(phone) {
  return ADMIN_PHONE_NUMBERS.has(normalizePhoneNumber(phone));
}

function isConfigured() {
  return ACCESS_GAS_URL && ACCESS_GAS_SECRET && SESSION_SECRET;
}

function getAuthError(authData) {
  const error = authData?.error || authData?.status;
  if (["expired", "not_found", "device_replaced", "device_mismatch", "device_limit", "busy", "temporary_error", "server_error"].includes(error)) return error;
  return "unauthorized";
}

function getAuthStatusCode(error) {
  if (error === "busy" || error === "temporary_error" || error === "server_error") return 503;
  if (error === "device_replaced" || error === "device_mismatch" || error === "device_limit") return 403;
  return 401;
}

function isAuthSuccess(authData) {
  return authData?.success === true || authData?.status === "success";
}

function base64UrlEncode(value) {
  return Buffer.from(value).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value) {
  const padded = value + "=".repeat((4 - value.length % 4) % 4);
  return Buffer.from(padded.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}

function signTokenPayload(encodedPayload) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(encodedPayload).digest("base64url");
}

function createSignedToken({ phone, deviceId, purpose, ttlMs, role = "user", claims = {} }) {
  const expiresAt = Date.now() + ttlMs;
  const payload = {
    ...(claims && typeof claims === "object" ? claims : {}),
    phone,
    deviceId,
    purpose,
    role: role === "admin" ? "admin" : "user",
    exp: expiresAt
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signTokenPayload(encodedPayload);

  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt
  };
}

function verifySignedToken(token, { phone, deviceId, purpose }) {
  if (!token || !phone || !deviceId) return { ok: false, error: "unauthorized" };

  const serializedToken = String(token);
  if (serializedToken.length > 4096) return { ok: false, error: "unauthorized" };

  const parts = serializedToken.split(".");
  if (parts.length !== 2) return { ok: false, error: "unauthorized" };

  const [encodedPayload, signature] = parts;
  if (encodedPayload.length > 3072 || signature.length > 128) {
    return { ok: false, error: "unauthorized" };
  }
  const expectedSignature = signTokenPayload(encodedPayload);
  const provided = Buffer.from(signature);
  const expected = Buffer.from(expectedSignature);

  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    return { ok: false, error: "unauthorized" };
  }

  let payload = null;
  try {
    payload = JSON.parse(base64UrlDecode(encodedPayload));
  } catch {
    return { ok: false, error: "unauthorized" };
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload) || payload.purpose !== purpose || payload.phone !== phone || payload.deviceId !== deviceId) {
    return { ok: false, error: "unauthorized" };
  }

  if (!Number.isFinite(payload.exp)) return { ok: false, error: "unauthorized" };

  if (payload.exp <= Date.now()) {
    return {
      ok: false,
      error: purpose === "quiz" ? "quiz_session_expired" : "token_expired",
      signatureValid: true,
      payload
    };
  }

  return { ok: true, payload };
}

function withPrivateAuthData(access, authData) {
  return Object.defineProperty(access, "authData", { value: authData });
}

async function ensureAccess({ phone, deviceId, accessToken, forceValidate = false, quizBankValidation = false, quizBankSignal }) {
  const tokenStatus = verifySignedToken(accessToken, { phone, deviceId, purpose: "access" });
  if (tokenStatus.ok && !forceValidate) {
    return { ok: true, usedAccessToken: true, role: tokenStatus.payload.role === "admin" && isAdminPhone(phone) ? "admin" : "user" };
  }

  const validate = () => validateAccess(phone, deviceId, { bounded: quizBankValidation, signal: quizBankSignal });
  const authData = quizBankValidation || forceValidate ? await validate()
    : await pendingAccessReads.run(JSON.stringify([phone, deviceId]), validate);
  if (!isAuthSuccess(authData)) {
    const error = getAuthError(authData);
    return { ok: false, error, statusCode: getAuthStatusCode(error) };
  }

  if (tokenStatus.ok) {
    return withPrivateAuthData({ ok: true, usedAccessToken: true, role: tokenStatus.payload.role === "admin" && isAdminPhone(phone) ? "admin" : "user" }, authData);
  }

  // An expired token with a valid signature can preserve the admin role only
  // while the phone is still in the server-side admin allow-list. Forged,
  // mismatched, and ordinary user tokens always renew as users.
  const renewedRole = tokenStatus.signatureValid
    && tokenStatus.payload?.role === "admin"
    && isAdminPhone(phone)
    ? "admin"
    : "user";
  const access = createSignedToken({
    phone,
    deviceId,
    purpose: "access",
    ttlMs: ACCESS_TOKEN_TTL_MS,
    claims: renewedRole === "admin" ? masterAdmin.preserveClaims(tokenStatus.payload) : {},
    role: renewedRole
  });

  return withPrivateAuthData({
    ok: true,
    usedAccessToken: false,
    role: renewedRole,
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt
  }, authData);
}

async function validateAccess(phone, deviceId, { bounded = false, signal } = {}) {
  if (!phone || !deviceId) return { success: false, error: "unauthorized" };

  const request = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: ACCESS_GAS_SECRET,
      action: "validate",
      phone,
      deviceId,
      registerDevice: false
    })
  };
  const config = { service: "access_service", timeoutMs: bounded ? 10_000 : 14_000 };
  // QuizBank additionally supports cancellation by the entitlement owner.
  if (bounded) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    try {
      return await withOperationalTimeout((async () => {
        controller.signal.throwIfAborted();
        const response = await fetch(ACCESS_GAS_URL, { ...request, signal: controller.signal });
        if (response.status >= 500 || response.status === 429) {
          await response.body?.cancel();
          throw new Error("access_service_unavailable");
        }
        if (!response.ok) {
          await response.body?.cancel();
          return { success: false, error: "unauthorized" };
        }
        return await response.json();
      })(), config);
    } catch {
      throw Object.assign(new Error("access_service_unavailable"), { statusCode: 503 });
    } finally {
      abort();
      signal?.removeEventListener("abort", abort);
    }
  }
  const { response, data } = await fetchUpstreamJson(ACCESS_GAS_URL, request, config);
  if ([401, 403].includes(response.status)) return { success: false, error: "unauthorized" };
  if (!response.ok || !data || typeof data !== "object" || Array.isArray(data)) {
    throw Object.assign(new Error("access_service_unavailable"), { statusCode: 503 });
  }
  return data;
}

function getRequestData(req) {
  const query = req.query || {};
  let body = req.body || {};
  if (typeof req.body === "string") {
    try {
      body = JSON.parse(req.body || "{}");
    } catch {
      const error = new Error("invalid_json");
      error.statusCode = 400;
      throw error;
    }
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    const error = new Error("invalid_request");
    error.statusCode = 400;
    throw error;
  }
  const authorization = String(req.headers?.authorization || "");
  const bearerMatch = authorization.match(/^Bearer\s+(.+)$/i);
  const headerAccessToken = bearerMatch?.[1] || "";
  const headerQuizSessionToken = String(req.headers?.["x-quiz-session"] || "");

  return {
    action: body.action || query.action,
    phone: body.phone || query.phone,
    deviceId: body.deviceId || query.deviceId,
    // Headers keep credentials out of URLs, browser history and request logs.
    // Query support remains as a temporary compatibility fallback for old clients.
    accessToken: body.accessToken || headerAccessToken || query.accessToken,
    quizSessionToken: body.quizSessionToken || headerQuizSessionToken || query.quizSessionToken,
    chapters: body.chapters || query.chapters,
    mode: body.mode || query.mode,
    text: body.text || query.text,
    entryId: body.entryId || query.entryId,
    language: body.language || query.language,
    part: body.part || query.part || "label",
    question: body.question || query.question,
    questionId: body.questionId ?? query.questionId,
    figure: Object.prototype.hasOwnProperty.call(body, "figure") ? body.figure : query.figure,
    quizAudioIdentityVersion: body.quizAudioIdentityVersion ?? query.quizAudioIdentityVersion,
    audioIdentityToken: body.audioIdentityToken || query.audioIdentityToken,
    audioDurationMs: body.audioDurationMs || query.audioDurationMs,
    audioBase64: body.audioBase64 || query.audioBase64,
    audioMimeType: body.audioMimeType || query.audioMimeType,
    video: body.video,
    vocabulary: body.vocabulary,
    answers: body.answers
  };
}

function hasValidRequestShape({ phone, deviceId, text, chapters, question, figure, questionId, accessToken, quizSessionToken, audioIdentityToken }) {
  if (!/^\d{6,15}$/.test(String(phone || "").replace(/\D/g, ""))) return false;
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(String(deviceId || ""))) return false;
  if (String(text || "").length > 500) return false;
  if (String(chapters || "").length > 200) return false;
  if (String(question || "").length > 1_500) return false;
  if (String(figure || "").length > 120) return false;
  if (String(questionId || "").length > 128) return false;
  if ([accessToken, quizSessionToken, audioIdentityToken].some(value => String(value || "").length > 4096)) return false;
  return true;
}

async function forwardGetAction({ action, chapters, text, mode, limit, count, questionCount }) {
  if (!QUIZ_GAS_URL || !QUIZ_PROXY_SECRET) {
    const error = new Error("quiz_media_service_not_configured");
    error.statusCode = 503;
    throw error;
  }
  const params = new URLSearchParams({
    action,
    token: QUIZ_PROXY_SECRET
  });

  if (action === "getQuiz") params.set("draw", crypto.randomUUID());
  if (chapters) params.set("chapters", chapters);
  if (text) params.set("text", text);
  if (mode) params.set("mode", mode);
  if (limit !== undefined && limit !== null) params.set("limit", String(limit));
  if (count !== undefined && count !== null) params.set("count", String(count));
  if (questionCount !== undefined && questionCount !== null) params.set("questionCount", String(questionCount));

  const url = `${QUIZ_GAS_URL}?${params.toString()}`;
  const load = () => fetchServiceJson(url, {}, { service: "quiz_service", timeoutMs: 12_000 });
  if (!["getItalianAudio", "getBengaliAudio", "getTTS"].includes(action)) return load();
  try {
    return await quizMediaRequests.run(JSON.stringify([action, text, chapters, mode, limit, count, questionCount]), load);
  } catch (error) {
    // Only after the access / content gates, and never on a provider denial.
    const status = error.details?.upstreamStatus;
    if (error.statusCode === 503 && error.details?.service === "quiz_service" &&
        (status == null || status === 429 || status >= 500)) error.speechUnavailable = true;
    throw error;
  }
}

function getExamModeConfig(mode) {
  return EXAM_QUIZ_MODES[String(mode || "").toLowerCase()] || null;
}

function getMappedValue(row, names) {
  if (!row || typeof row !== "object") return undefined;

  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(row, name)) return row[name];
  }

  const entries = Object.entries(row);
  for (const name of names) {
    const match = entries.find(([key]) => String(key).trim().toLowerCase() === String(name).trim().toLowerCase());
    if (match) return match[1];
  }

  return undefined;
}

function normalizeQuestionRow(row) {
  // image_0.png defines these database headers; image_1.png identifies the exam rows from index 790+.
  const normalized = applyQuizFigureCorrections({
    id: getMappedValue(row, ["id", "ID", "quiz_id", "quizId"]),
    chapter: getMappedValue(row, ["chapter", "Chapter", "capitolo", "Capitolo"]),
    question: getMappedValue(row, ["question", "Question", "q", "domanda", "Domanda"]),
    figure: getMappedValue(row, ["figure", "Figure", "img", "image", "Image", "figura", "Figura"]),
    correct: getMappedValue(row, ["correct", "Correct", "answer", "risposta", "Risposta"]),
    question_bd: getMappedValue(row, ["question_bd", "Question_BD", "questionBD", "questionBd"])
  });
  return applyCuratedQuizTranslation(normalized);
}

function isExamQuestion(question) {
  const chapter = String(question?.chapter ?? "").trim().toLowerCase();
  const id = String(question?.id ?? "").trim().toLowerCase();
  return chapter === EXAM_CHAPTER_CODE || chapter === "exam" || /^exam_q\d+$/.test(id);
}

function shuffleQuestions(questions) {
  const shuffled = questions.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function getExamPool(rows) {
  const normalized = rows.map(normalizeQuestionRow);
  return normalized.filter(isExamQuestion).slice(0, EXAM_POOL_SIZE);
}

function buildExamQuiz(rows, modeConfig) {
  const pool = getExamPool(rows);
  const requiredCount = modeConfig.questionCount === EXAM_POOL_SIZE ? EXAM_POOL_SIZE : modeConfig.questionCount;

  if (pool.length < requiredCount) {
    const err = new Error("invalid_exam_pool");
    err.statusCode = 502;
    err.details = { expected: requiredCount, received: pool.length };
    throw err;
  }

  return shuffleQuestions(pool).slice(0, modeConfig.questionCount);
}

async function addAdminCorrectAnswers(quiz) {
  return addLocalAdminAnswers(quiz);
}

// QuizBank is included with active Magic Book membership. Validate the account,
// device and expiry before reading private content. Uploads still require admin.
const quizBankAccessError = (error, statusCode) => Object.assign(new Error(error), { statusCode });

function requireSuccessfulQuizBankAccess(access) {
  if (!access.ok) throw quizBankAccessError(access.error || "unauthorized", access.statusCode || 401);
  return access;
}

async function authorizeAllQuiz(phone, deviceId, accessToken) {
  const proof = verifySignedToken(accessToken, { phone, deviceId, purpose: "access" });
  if (!proof.ok && !(proof.signatureValid && proof.error === "token_expired")) {
    return { ok: false, statusCode: 401, error: "unauthorized" };
  }
  // The draw and a session refresh can overlap. Share only that exact
  // in-flight validation, never reuse a settled permission or an admin check.
  const validate = () => ensureAccess({ phone, deviceId, accessToken, forceValidate: true, quizBankValidation: true });
  if (proof.payload.role === "admin") return validate();
  return pendingAllQuizChecks.run(quizBankSessionCacheKey(proof, accessToken), validate);
}

function quizBankSessionCacheKey(proof, token) {
  return crypto.createHash("sha256").update(JSON.stringify([
    proof.payload.phone, proof.payload.deviceId, token
  ])).digest("hex");
}

function waitForQuizBankAccess(req, entry) {
  entry.waiters++;
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = (settle, value) => {
      if (finished) return;
      finished = true;
      req.removeListener?.("aborted", cancel);
      req.signal?.removeEventListener("abort", cancel);
      if (--entry.waiters === 0 && !entry.settled) entry.controller.abort();
      settle(value);
    };
    const cancel = () => finish(reject, quizBankAccessError("quizbank_request_cancelled", 503));
    req.once?.("aborted", cancel);
    req.signal?.addEventListener("abort", cancel, { once: true });
    entry.promise.then(value => finish(resolve, value), error => finish(reject, error));
    if (req.aborted || req.signal?.aborted) cancel();
  });
}

export async function authorizeQuizBankPreview(req, res) {
  const requestStartedAt = Date.now();
  if (!isConfigured()) throw Object.assign(new Error("missing_server_config"), { statusCode: 503 });
  const data = getRequestData(req);
  if (!hasValidRequestShape(data)) throw Object.assign(new Error("invalid_request"), { statusCode: 400 });
  const proof = verifySignedToken(data.accessToken, { phone: data.phone, deviceId: data.deviceId, purpose: "access" });
  if (!proof.ok && !(proof.signatureValid && proof.error === "token_expired")) {
    throw quizBankAccessError(proof.error || "unauthorized", 401);
  }
  if (req.aborted || req.signal?.aborted) throw quizBankAccessError("quizbank_request_cancelled", 503);
  const isQuizBankAdmin = access => access.role === "admin" && isAdminPhone(proof.payload.phone);
  const validateSession = async signal => requireSuccessfulQuizBankAccess(await ensureAccess({
    phone: proof.payload.phone, deviceId: proof.payload.deviceId, accessToken: data.accessToken,
    quizBankValidation: true, quizBankSignal: signal || req.signal
  }));
  const authorized = access => {
    // A disconnected waiter must not continue to catalog/media/storage. It
    // does not cancel shared entitlement work needed by other callers.
    if (req.aborted || req.signal?.aborted) throw quizBankAccessError("quizbank_request_cancelled", 503);
    const canUploadAudio = isQuizBankAdmin(access);
    if (access.checkedUntil && !canUploadAudio) {
      writeQuizBankCheck(res, access.accessToken || data.accessToken, access.checkedUntil, SESSION_SECRET);
    }
    return { data, access, role: canUploadAudio ? "admin" : "user", canUploadAudio };
  };
  // Upload denial happens before entitlement reads, file decoding or archive
  // access. The allow-list alone cannot elevate a signed ordinary user.
  if (data.action === "saveQuizAudio") {
    const access = await validateSession();
    if (!isQuizBankAdmin(access)) throw quizBankAccessError("quizbank_admin_required", 403);
    return authorized(access);
  }
  if (proof.ok && isQuizBankAdmin({ role: proof.payload.role })) return authorized(await validateSession());

  const now = Date.now();
  for (const [key, expiry] of quizBankAllowedSessions) if (expiry <= now) quizBankAllowedSessions.delete(key);
  const key = quizBankSessionCacheKey(proof, data.accessToken);
  if (proof.ok && hasQuizBankCheck(req, data.accessToken, proof.payload.exp, SESSION_SECRET)) {
    return authorized({ ok: true, usedAccessToken: true, role: "user" });
  }
  if (proof.ok && quizBankAllowedSessions.has(key)) {
    const expiry = quizBankAllowedSessions.get(key);
    quizBankAllowedSessions.delete(key); quizBankAllowedSessions.set(key, expiry);
    // The current proof already authenticated this request. Do not renew in
    // this shortcut: every renewal must recheck entitlement using its GAS result.
    return authorized({ ok: true, usedAccessToken: true, role: proof.payload.role || "user" });
  }
  if (quizBankAccessPending.has(key)) return authorized(await waitForQuizBankAccess(req, quizBankAccessPending.get(key)));
  if (quizBankAccessPending.size >= QUIZ_BANK_ACCESS_MAX_PENDING) throw quizBankAccessError("quizbank_access_busy", 503);
  const entry = { controller: new AbortController(), waiters: 0, settled: false, promise: null };
  entry.promise = Promise.resolve().then(async () => {
    const signal = entry.controller.signal;
    signal.throwIfAborted();
    const access = await validateSession(signal);
    if (isQuizBankAdmin(access)) return access;
    // Renewal already performed the common GAS validation: reuse that exact
    // private response instead of spending a second request on entitlement.
    const authData = access.authData ?? await validateAccess(proof.payload.phone, proof.payload.deviceId, { bounded: true, signal });
    signal.throwIfAborted();
    if (!isAuthSuccess(authData)) {
      const error = getAuthError(authData);
      throw quizBankAccessError(error, getAuthStatusCode(error));
    }
    const token = access.accessToken || data.accessToken;
    const current = verifySignedToken(token, { phone: proof.payload.phone, deviceId: proof.payload.deviceId, purpose: "access" });
    if (!current.ok) throw quizBankAccessError(current.error || "unauthorized", 401);
    const currentKey = quizBankSessionCacheKey(current, token);
    // Start the revocation window BEFORE GAS, not when its response arrives.
    // Cache hits never extend it; it also cannot outlive the signed session.
    const expiry = Math.min(requestStartedAt + QUIZ_BANK_ALLOW_TTL_MS, Number(current.payload.exp));
    if (expiry > Date.now()) {
      quizBankAllowedSessions.delete(currentKey);
      while (quizBankAllowedSessions.size >= QUIZ_BANK_ALLOW_MAX_ENTRIES) quizBankAllowedSessions.delete(quizBankAllowedSessions.keys().next().value);
      quizBankAllowedSessions.set(currentKey, expiry);
      Object.defineProperty(access, "checkedUntil", { value: expiry });
    }
    return access;
  }).finally(() => {
    entry.settled = true;
    if (quizBankAccessPending.get(key) === entry) quizBankAccessPending.delete(key);
  });
  quizBankAccessPending.set(key, entry);
  return authorized(await waitForQuizBankAccess(req, entry));
}

export function quizBankSession({ phone, deviceId }, { role = "user" } = {}) {
  const session = createSignedToken({ phone, deviceId, purpose: "quizbank", role, claims: { aud: "quizbank" }, ttlMs: QUIZ_SESSION_TOKEN_TTL_MS });
  return { quizSessionToken: session.token, quizSessionTokenExpiresAt: session.expiresAt };
}

// Only the QuizBank handler calls this, after authorization, file validation,
// and resolving the trusted archive row. Never route through the replacement
// save/migration actions below: missing-only uploads do not modify aliases.
export async function saveQuizBankAudio({ data, identity, upload, req }, res) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  req.once?.("aborted", abort);
  res.once?.("close", abort);
  req.signal?.addEventListener("abort", abort, { once: true });
  if (req.aborted || req.signal?.aborted) abort();
  try {
    const result = await saveMissingQuizAudio({ identity, upload, createdBy: normalizePhoneNumber(data.phone),
      signal: controller.signal }, { sql: getQuizAudioDatabase(), storage: getQuizAudioStorage({ singleAttempt: true }), bucket: QUIZ_AUDIO_R2_BUCKET,
      isLegacyAmbiguous: isLegacyQuizAudioAmbiguous, invalidate: key => quizAudioObjectAvailabilityCache.delete(key) });
    return res.status(result.created ? 201 : 200).json(result);
  } finally {
    req.removeListener?.("aborted", abort);
    res.removeListener?.("close", abort);
    req.signal?.removeEventListener("abort", abort);
  }
}

// Use the SAME storage, MIME sniffing, cache, lookup order and TTS service as
// Magic Book. The caller supplies only a server-validated archive row/identity.
export async function serveQuizBankMedia({ action, row, identity, text }, res) {
  if (["getItalianAudio", "getBengaliAudio", "getTTS"].includes(action)) {
    if (action === "getTTS" && (!BENGALI_TEXT_PATTERN.test(String(text || "")) || text.length > 500)) {
      return res.status(400).json({ error: "invalid_bengali_text" });
    }
    const curated = action === "getBengaliAudio" ? getCuratedQuizTranslation({ question: row.question }) : "";
    const result = curated ? await speakCatalog({action: "getTTS", text: curated})
      : await readQuestionSpeech(action, action === "getTTS" ? text : row.question, row);
    return res.status(200).json(action === "getBengaliAudio" ? { ...result,
      ...(curated ? { translation: curated } : {}), translationSource: curated ? "curated" : "automatic" } : result);
  }
  if (!identity) return action === "getQuizAudioStatus"
    ? res.status(200).json({ ok: true, available: false })
    : res.status(404).json({ error: "quiz_audio_not_found" });
  const result = await withOperationalTimeout(findQuizAudioRow(identity), { service: "quizbank_audio", timeoutMs: 8_000 });
  if (action === "getQuizAudioStatus") {
    const available = Boolean(result.row) && !result.requiresReview && await withOperationalTimeout(
      hasQuizAudioObject(result.row), { service: "quizbank_audio_object", timeoutMs: 4_000 });
    return res.status(200).json({ ok: true, available, durationMs: result.row?.audio_duration_ms || null });
  }
  if (result.requiresReview || !result.row) return res.status(404).json({ error: "quiz_audio_not_found" });
  if (action === "getQuizAudioPlayback") {
    const audioUrl = await getSignedUrl(getQuizAudioStorage(),
      new GetObjectCommand({ Bucket: QUIZ_AUDIO_R2_BUCKET, Key: result.row.audio_key }), { expiresIn: 10 * 60 });
    return res.status(200).json({ ok: true, audioUrl, mimeType: result.row.audio_mime_type || "audio/webm", durationMs: result.row.audio_duration_ms || null });
  }
  const bytes = await readQuizAudioObject(result.row);
  res.setHeader("Content-Type", detectQuizAudioMimeType(bytes, result.row.audio_mime_type));
  res.setHeader("Content-Length", String(bytes.byteLength));
  res.setHeader("X-Audio-Duration-Ms", String(result.row.audio_duration_ms || 0));
  return res.status(200).end(Buffer.from(bytes));
}

// Internal reuse by QuizBank only, after its entitlement and current-row gates.
export async function serveQuizTheory(data, row, req, res) {
  const deadline = Date.now() + 20_000;
  let cancelled = false;
  const cancel = () => { cancelled = true; };
  req.once?.("aborted", cancel);
  res.once?.("close", cancel);
  try {
    return await withOperationalTimeout(quizTheoryResponse({ row, data, speak: speakCatalog,
      isCancelled: () => Boolean(cancelled || req.aborted || req.signal?.aborted || Date.now() >= deadline) }),
      { service: "quiz_theory", timeoutMs: 20_000 });
  } finally {
    // An existing shared GAS call may finish for other consumers; this closed
    // response must never start another chunk or deliver late content.
    cancelled = true;
    req.removeListener?.("aborted", cancel);
    res.removeListener?.("close", cancel);
  }
}

export default async function handler(req, res) {
  // Authenticated content and signed audio URLs must never enter shared caches.
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "method_not_allowed" });
  }

  if (!isConfigured()) {
    return res.status(500).json({ error: "missing_server_config" });
  }

  try {
    const {
      action,
      phone,
      deviceId,
      accessToken,
      quizSessionToken,
      chapters,
      mode,
      text,
      entryId,
      language,
      part,
      question,
      questionId,
      figure,
      quizAudioIdentityVersion,
      audioIdentityToken,
      audioDurationMs,
      audioBase64,
      audioMimeType,
      video: requestVideo,
      vocabulary = {},
      answers
    } = getRequestData(req);

    if (!action) {
      return res.status(400).json({ error: "missing_action" });
    }

    if (req.method === 'POST' && action === 'verifyClassroomRequest') {
      return res.status(200).json({verified:classroom.verify(entryId, questionId)});
    }
    if (req.method === 'POST' && action === 'verifyVocabularyRequest') {
      const bridge = require('../lib/classroom-bridge.cjs');
      return res.status(200).json({verified: bridge.verify(bridge.vocabulary, entryId, questionId)});
    }
    const booksProof = req.headers?.['x-tmm-theory-video-proof'];
    if (req.method==='POST' && action==='playFigureCut' && booksProof !== undefined) {
      const bridge = require('../lib/classroom-bridge.cjs');
      const video = requestVideo;
      const fields = {action,figure,video};
      if (!await bridge.verifyAtIssuer(bridge.video,booksProof,fields)) {
        return res.status(403).json({error:'unauthorized'});
      }
      return await playFigureCut(figure,video,req,res);
    }
    if (booksProof !== undefined) {
      if (req.method !== 'POST' || String(questionId).startsWith('topic_') || !classroom.isTheoryVideo(action,questionId)) {
        return res.status(403).json({error:'master_admin_required'});
      }
      res.setHeader('Cache-Control','private, no-store');
      return res.status(200).json(await classroom.request(action,
        {questionId,question,owner:phone,video:requestVideo},req,res,classroomTopics,booksProof));
    }
    if (!hasValidRequestShape({
      phone,
      deviceId,
      text,
      chapters,
      question,
      figure,
      questionId,
      accessToken,
      quizSessionToken,
      audioIdentityToken
    })) {
      return res.status(400).json({ error: "invalid_request" });
    }


    if (action === "getRoad3D") {
      if (req.method !== "POST") return res.status(405).json({error: "method_not_allowed"});
      const proof = verifySignedToken(accessToken, {phone, deviceId, purpose: "access"});
      if (!proof.ok) return res.status(401).json({error: "unauthorized"});
      const admin = proof.payload.role === "admin" && isAdminPhone(phone);
      if (proof.payload.role !== "user" && !admin) {
        return res.status(403).json({error: "forbidden"});
      }
      if (mode !== "studio" && mode !== "preview") return res.status(400).json({error: "invalid_request"});
      try {
        const { roadDocument } = await import("../lib/road-3d.mjs");
        const scene = await roadDocument(mode === "studio");
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("X-Content-Type-Options", "nosniff");
        return res.status(200).end(scene);
      } catch {
        return res.status(503).json({error: "road_unavailable"});
      }
    }

    if (req.method === "POST" && (action === "quizPhotoIndex" || action === "quizPhoto")) {
      const session = verifySignedToken(quizSessionToken, {phone, deviceId, purpose:"quiz"});
      if (!session.ok && !verifySignedToken(quizSessionToken, {phone, deviceId, purpose:"quizbank"}).ok)
        return res.status(401).json({error:"quiz_session_expired"});
      res.setHeader("Cache-Control", "private, no-store");
      const photos = await quizDictionaryPhotos();
      if (action === "quizPhotoIndex") {
        return res.status(200).json({images:photos.map(({id,italian,bangla}) => ({id,italian,bangla}))});
      }
      const photo = photos.find(item => item.id === questionId);
      if (!photo) return res.status(404).json({error:"photo_unavailable"});
      return await serveTopicPhoto(photo,res);
    }

    if (action === "getStudyTopicImages" || action === "getStudyTopicPhoto") {
      if (req.method !== "POST") return res.status(405).json({error: "method_not_allowed"});
      const proof = verifySignedToken(accessToken, {phone, deviceId, purpose: "access"});
      if (!proof.ok) return res.status(401).json({error: "unauthorized"});
      if (!entryId) return res.status(400).json({error: "invalid_study_selection"});
      const photos = await topicImages(studySelection(chapters, entryId));
      if (action === "getStudyTopicImages") {
        return res.status(200).json({images: photos.map(({id, italian, bangla, alt}) => ({id, italian, bangla, alt}))});
      }
      const photo = photos.find(image => image.id === questionId);
      if (!photo) return res.status(404).json({error: "photo_not_found"});
      return await serveTopicPhoto(photo, res);
    }

    if (action === 'getStudyWords' || action === 'getStudyWordAudio') {
      if (req.method !== 'POST') return res.status(405).json({error: 'method_not_allowed'});
      res.setHeader("Cache-Control", "private, no-store");
      const proof = verifySignedToken(accessToken, {phone, deviceId, purpose:'access'});
      if (!proof.ok) return res.status(401).json({error:'unauthorized'});
      // Only lesson reads and device-bound pronunciations are shared with students.
      if (proof.payload.role !== "user" && !(proof.payload.role === "admin" && isAdminPhone(phone))) {
        return res.status(403).json({error:'study_access_denied'});
      }
      if (!vocabulary || typeof vocabulary !== 'object' || Array.isArray(vocabulary)) {
        return res.status(400).json({error:'invalid_lesson'});
      }
      const {section, page = 1, query = '', illustrated = false, speechToken, sheet} = vocabulary;
      if (action === 'getStudyWordAudio') {
        if (typeof speechToken !== 'string') return res.status(400).json({error:'invalid_study_word'});
        // The catalogue can open before any quiz is issued. Authorize only a
        // word returned to this device by the protected lesson, never free text.
        const word = verifySignedToken(speechToken, {phone, deviceId, purpose:'study-word-it'});
        if (!word.ok || !word.payload.spokenIt) return res.status(400).json({error:'invalid_study_word'});
        const data = await speakCatalog({action:'getItalianAudio',text:word.payload.spokenIt});
        if (typeof data?.audio !== 'string' || !data.audio || data.audio.length > 1024 * 1024) {
          return res.status(503).json({error:'word_audio_unavailable'});
        }
        const bytes = Buffer.from(data.audio.replace(/^data:[^,]+,/u, ''), 'base64');
        return res.status(200).json({audio:data.audio,mimeType:detectQuizAudioMimeType(bytes,'audio/mpeg')});
      }
      if ((section !== undefined && (typeof section !== 'string' || !/^(?:ch(?:0[1-9]|1\d|2[0-5])|indizi|simili|illustrate|schede|falso|confronto)$/.test(section))) ||
          !Number.isSafeInteger(page) || page < 1 || typeof query !== 'string' || query.length > 100 || typeof illustrated !== 'boolean') {
        return res.status(400).json({error:'invalid_lesson'});
      }
      if (sheet !== undefined && (section !== 'schede' ||
          (sheet !== 'book' && (!Number.isSafeInteger(sheet) || sheet < 1 || sheet > 38)))) {
        return res.status(400).json({error:'invalid_lesson'});
      }
      const bridge = require('../lib/classroom-bridge.cjs');
      const cancel = new AbortController();
      const close = () => { if (!res.writableEnded) cancel.abort(); };
      res.once?.('close', close);
      try {
        const words = await bridge.forward(bridge.vocabulary, {action:'wordLessons', section, page, query, illustrated, sheet},
          AbortSignal.any([cancel.signal, AbortSignal.timeout(18000)]));
        if (section && Array.isArray(words.items)) {
          for (const item of words.items.flatMap(row => row?.clues || [row])) {
            const phrase = item?.word || item?.it;
            if (typeof phrase !== 'string') continue;
            const spokenIt = phrase.normalize('NFC').trim()
              .replace(/\b(velocit|priorit|citt|visibilit|possibilit|necessit|stabilit|capacit|propriet|validit|unit|localit|facolt)a\b/giu, '$1à')
              .replace(/\bpiu\b/giu,'più').replace(/\bkm\s*\/\s*h\b/giu,'chilometri orari');
            if (!spokenIt || spokenIt.length > 180) continue;
            item.spokenIt = spokenIt;
            item.speechToken = createSignedToken({phone,deviceId,purpose:'study-word-it',
              ttlMs:60*60*1000,claims:{spokenIt}}).token;
          }
        }
        return res.status(200).json(words);
      } catch (error) {
        // The member was already verified above. A refused service request must
        // not invalidate that member's Magic Book session or disclose any data.
        if (error.statusCode === 401 || error.statusCode === 403) {
          return res.status(503).json({error:'service_unavailable'});
        }
        throw error;
      } finally { res.removeListener?.('close', close); }
    }

    const studyMedia = mode === "allstudy" && ["getQuizAudioStatus", "getQuizAudioBlob", "getQuizAudioPlayback"].includes(action);
    const studyRequest = studyMedia || ["getAllStudyCatalog", "getAllStudyPage", "getAllStudyWords", "getStudyChapterVideos"].includes(action) ||
      (action === "getQuiz" && mode === "allstudy") ||
      (action === "saveQuizAudio" && String(questionId).startsWith("all_"));
    if (studyRequest) {
      res.setHeader("Cache-Control", "private, no-store");
      const expectedMethod = studyMedia || action === "getStudyChapterVideos" || action === "saveQuizAudio" ? "POST" : "GET";
      if (req.method !== expectedMethod) return res.status(405).json({error: "method_not_allowed"});
      const proof = verifySignedToken(accessToken, {phone, deviceId, purpose: "access"});
      if (!proof.ok && !(proof.signatureValid && proof.error === "token_expired")) {
        return res.status(401).json({error: "unauthorized"});
      }
      const uploading = action === "saveQuizAudio";
      if (action === "getStudyChapterVideos" && (proof.payload?.role !== "admin" || !isAdminPhone(phone))) {
        return res.status(403).json({error:"admin_forbidden"});
      }
      if (uploading && (!isAdminPhone(phone) || !masterAdmin.isMaster(proof.payload))) {
        return res.status(403).json({error: "master_admin_required"});
      }
      const access = await ensureAccess({phone, deviceId, accessToken});
      if (!access.ok) return res.status(access.statusCode || 401).json({error: access.error || "unauthorized"});
      const canUploadAudio = isQuizVideoMaster({phone, deviceId, accessToken: access.accessToken || accessToken});
      if (uploading && !canUploadAudio) return res.status(403).json({error: "master_admin_required"});
      const renewal = access.accessToken ? {accessToken: access.accessToken, accessTokenExpiresAt: access.accessTokenExpiresAt} : {};
      if (access.accessToken) {
        res.setHeader("X-Access-Token", access.accessToken);
        res.setHeader("X-Access-Token-Expires", String(access.accessTokenExpiresAt));
      }
      if (studyMedia) return await serveQuizBankMedia({action, identity: allAudioIdentity(questionId, question, figure)}, res);
      if (action === "getStudyChapterVideos") {
        if (access.role !== "admin") return res.status(403).json({error:"admin_forbidden"});
        const controller = new AbortController();
        const close = () => controller.abort();
        res.once?.("close", close);
        try {
          const videos = await studyVideoIndex(chapters, controller.signal);
          return res.status(200).json({videos, ...renewal});
        } finally {
          close();
          res.removeListener?.("close", close);
        }
      }
      if (action === "getAllStudyCatalog") {
        return res.status(200).json({ chapters: studyChapters(), canViewChapterVideos: access.role === "admin", canManageTopicVideos: canUploadAudio, ...renewal });
      }
      if (req.method === "POST" && action === "saveQuizAudio") {
        const identity = allAudioIdentity(questionId, question, figure);
        const upload = decodeQuizAudioUpload({ audioBase64, audioMimeType, audioDurationMs });
        return await saveQuizBankAudio({ data: { phone }, identity, upload, req }, res);
      }
      const topic = req.query?.topic || "";
      const topics = req.query?.topics;
      const selection = studySelection(chapters, topic);
      if (action === "getAllStudyWords") {
        const counts = studyWordCounts(selection.rows);
        const {general, specific} = require("./_study-labels.json");
        const local = specific[chapters], part = specific[chapters + "/" + topic];
        const meanings = Object.fromEntries(counts.words.map(({word}) =>
          [word, part?.[word] || local?.[word] || general[word] || ""]));
        return res.status(200).json({...counts, meanings});
      }
      let draw;
      if (topics !== undefined) {
        if (action !== "getQuiz" || topic || typeof topics !== "string" || !topics || topics.length > 6000) {
          return res.status(400).json({error: "invalid_study_selection"});
        }
        const ids = [...new Set(topics.split(","))];
        if (ids.some(id => !selection.topics.has(id))) {
          return res.status(400).json({error: "invalid_study_selection"});
        }
        // Give each chosen subject a place before filling the rest of the sheet.
        const first = [], remaining = [];
        for (const id of ids) {
          const [one, ...rest] = shuffleQuestions(selection.topics.get(id).rows);
          first.push(one);
          remaining.push(...rest);
        }
        draw = shuffleQuestions([...shuffleQuestions(first), ...shuffleQuestions(remaining)].slice(0, 30));
      }
      const result = action === "getAllStudyPage" ? studyPage(chapters, topic, req.query?.page, req.query?.layout) : {
        title: selection.title,
        quiz: (draw || shuffleQuestions(selection.rows).slice(0, 30))
          .map(({id, question, figure, chapter}) => ({id, question, figure, chapter, hasSharedAudioSource: true}))
      };
      const claims = allQuizClaims(result.quiz);
      const session = createSignedToken({phone, deviceId, purpose:"quiz", ttlMs: QUIZ_SESSION_TOKEN_TTL_MS, claims});
      const visibleQuiz = englishRows(result.quiz, access.role, req.query?.quizLanguage);
      return res.status(200).json({...result, ...(action === "getQuiz" ? allQuizWithHints(visibleQuiz, access.role) : {quiz:visibleQuiz}),
        // A grouped reader only needs an audio check when the learner opens
        // the translation. Preserve that lazy path instead of querying on entry.
        ...await (result.sharedTopic
          ? learnerVideoIndex(req, access, result.quiz, claims)
          : learnerMediaIndex(req, res, access, result.quiz, claims)),
        canUploadAudio, ...quizDisplayAccess(access.role, canUploadAudio, visibleQuiz),
        ...renewal, quizSessionToken: session.token, quizSessionTokenExpiresAt: session.expiresAt});
    }
    if (req.method === 'POST' && (classroom.actions.has(action) || classroom.isTheoryVideo(action,questionId))) {
      if (!isQuizVideoMaster({phone, deviceId, accessToken})) return res.status(403).json({error:'master_admin_required'});
      const {isAdmin, access} = await requireQuizAudioAccess({phone, deviceId, accessToken, adminOnly:true});
      if (!isAdmin || !isQuizVideoMaster({phone, deviceId, accessToken:access.accessToken || accessToken})) return res.status(403).json({error:'master_admin_required'});
      res.setHeader('Cache-Control','private, no-store');
      if (action === 'getStudyTopicVideoSources' && !figureVideos.resolveFigureVideoRow(questionId) && !studyTopicVideoRow(questionId)) return res.status(404).json({error:'invalid_study_selection'});
      return res.status(200).json(await classroom.request(action, {entryId,questionId,video:requestVideo,owner:normalizePhoneNumber(phone)}, req, res,classroomTopics));
    }
    if(req.method==='POST' && (action==='getFigureVideo' || action==='playFigureCut')){
      const proof=verifySignedToken(accessToken,{phone,deviceId,purpose:'access'});
      if(!proof.ok&&!(proof.signatureValid&&proof.error==='token_expired'))return res.status(401).json({error:'unauthorized'});
      const {access}=await requireQuizAudioAccess({phone,deviceId,accessToken});
      res.setHeader('Cache-Control','private, no-store');
      if (action==='playFigureCut') return await playFigureCut(figure,requestVideo,req,res);
      return res.status(200).json({...await serveFigureVideo(figure,req,res,access.role,requestVideo?.partId),...(access.accessToken?{accessToken:access.accessToken,accessTokenExpiresAt:access.accessTokenExpiresAt}:{})});
    }
    if (req.method === 'POST' && ['getMagicReels','getReelTheoryVideo','getReelTheoryPart'].includes(action)) {
      res.setHeader('Cache-Control','private, no-store');
      const proof = verifySignedToken(accessToken, {phone, deviceId, purpose:'access'});
      if (!proof.ok || proof.payload.role !== 'admin' || !isAdminPhone(phone)) {
        return res.status(403).json({error:'admin_forbidden'});
      }
      const controller = new AbortController();
      const abort = () => controller.abort();
      req.once?.('aborted',abort);
      res.once?.('close',abort);
      try {
        const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(24000)]);
        if (action === 'getMagicReels') return res.status(200).json(await reelCatalogue(signal));
        // A Reel can read one current theory lesson. No classroom, source browser or editor access.
        if (typeof questionId !== 'string' || !questionId.startsWith('tv_')) {
          return res.status(400).json({error:'invalid_lesson'});
        }
        const data = await quizVideo.runRequest({
          action:action === 'getReelTheoryVideo' ? 'getQuizVideo' : 'getTheoryVideoPart',
          row:{id:questionId,mediaType:'theory'}, allowTheoryRead:true,
          data:requestVideo, signal
        });
        return res.status(200).json(data);
      } finally {
        req.removeListener?.('aborted',abort);
        res.removeListener?.('close',abort);
      }
    }
    if (req.method === 'POST' && ['getVideoGallery','getFigureVideoGallery'].includes(action)) {
      if (!isQuizVideoMaster({ phone, deviceId, accessToken })) return res.status(403).json({ error: 'master_admin_required' });
      const { isAdmin, access } = await requireQuizAudioAccess({ phone, deviceId, accessToken, adminOnly: true });
      if (!isAdmin || !isQuizVideoMaster({ phone, deviceId, accessToken: access.accessToken || accessToken })) return res.status(403).json({ error: 'master_admin_required' });
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(200).json({ ...(await (action==='getFigureVideoGallery'?figureVideos.figureVideoGallery():gallerySnapshot())), ...(access.accessToken ? { accessToken: access.accessToken, accessTokenExpiresAt: access.accessTokenExpiresAt } : {}) });
    }
    if (req.method === 'POST' && action === 'playStudyTopicCut') {
      const proof = verifySignedToken(accessToken,{phone,deviceId,purpose:'access'});
      if (!proof.ok) return res.status(401).json({error:'unauthorized'});
      const row = studyTopicVideoRow(questionId);
      if (!row) return res.status(404).json({error:'invalid_study_selection'});
      try {
        return await serveQuizVideo({action,row,video:requestVideo},req,res);
      } catch (error) {
        if (res.destroyed || res.headersSent) { if (!res.writableEnded) res.destroy(); return; }
        throw error;
      }
    }
    if (req.method === 'POST' && (quizVideo.ACTIONS.has(action) || action === 'saveStudyTopicCut' || action === 'saveFigureCut')) {
      if (action === 'saveFigureCut' && !figureVideos.resolveFigureVideoRow(questionId)) return res.status(400).json({error:'invalid_figure'});
      const topicVideo = typeof questionId === 'string' && questionId.startsWith('topic_');
      if (action === 'saveStudyTopicCut' && !topicVideo) return res.status(400).json({error:'invalid_study_selection'});
      if (topicVideo) {
        res.setHeader('Cache-Control', 'private, no-store');
        const proof = verifySignedToken(accessToken, {phone, deviceId, purpose:'access'});
        if (!proof.ok && !(proof.signatureValid && proof.error === 'token_expired')) return res.status(401).json({error:'unauthorized'});
        if (action !== 'getQuizVideo' && !(isAdminPhone(phone) && masterAdmin.isMaster(proof.payload))) return res.status(403).json({error:'master_admin_required'});
      }
      const { isAdmin, access } = await requireQuizAudioAccess({ phone, deviceId, accessToken, adminOnly: action !== 'getQuizVideo' });
      const master = isAdmin && isQuizVideoMaster({ phone, deviceId, accessToken: access.accessToken || accessToken });
      if (action !== 'getQuizVideo' && !master) return res.status(403).json({ error: 'master_admin_required' });
      if (topicVideo) {
        const row = studyTopicVideoRow(questionId);
        if (!row) return res.status(404).json({error:'invalid_study_selection'});
        const result = await serveQuizVideo({action, row, master, owner:normalizePhoneNumber(phone), video:requestVideo}, req, res);
        if (result.saved || result.removed) require('../lib/video-archive.cjs').invalidate('studyTopic');
        return res.status(200).json({...result, ...(access.accessToken ? {accessToken:access.accessToken, accessTokenExpiresAt:access.accessTokenExpiresAt} : {})});
      }
      const figureRow=String(questionId).startsWith('fv_');
      const galleryRow = figureRow || String(questionId).startsWith('vg_');
      if (galleryRow && !master) return res.status(403).json({ error: 'master_admin_required' });
      const allRead = action === "getQuizVideo" && String(questionId).startsWith("all_");
      const allSession = allRead && verifySignedToken(quizSessionToken, { phone, deviceId, purpose: "quiz" });
      const sourceRow = allRead ? (allSession.ok && issuedAllQuizRow(allSession.payload, questionId)) : figureRow ? figureVideos.resolveFigureVideoRow(questionId) : galleryRow ? await resolveGalleryRow(questionId) : LOCAL_MAGIC_BOOK_ROWS.find(item => String(item.id) === String(questionId)) || LOCAL_EXAM_ROWS.find(item => String(item.id) === String(questionId));
      if (!sourceRow) return res.status(404).json({ error: 'video_question_unavailable' });
      const row = galleryRow || allRead ? sourceRow : normalizeQuestionRow(sourceRow);
      if (getQuizAudioIdentity(row.question, row.figure).quizKey !== getQuizAudioIdentity(question, figure).quizKey) return res.status(409).json({ error: 'video_question_changed' });
      const result = await serveQuizVideo({ action, row, master, owner: normalizePhoneNumber(phone), video: requestVideo }, req, res);
      if (action !== 'getQuizVideo') {if(figureRow)figureVideos.invalidateFigureVideos();else invalidateGallery();}
      return res.status(200).json({ ...result, ...(access.accessToken ? { accessToken: access.accessToken, accessTokenExpiresAt: access.accessTokenExpiresAt } : {}) });
    }

    if (req.method === "POST" && isQuizTheoryAction(action)) {
      // The same signed quiz-session boundary as question TTS. Access/QuizBank/
      // trial tokens cannot substitute; only a server-owned canonical row resolves.
      const quizSession = verifySignedToken(quizSessionToken, { phone, deviceId, purpose: "quiz" });
      if (!quizSession.ok) return res.status(401).json({ error: quizSession.error });
      const row = quizSession.payload.catalog === "all" ? issuedAllQuizRow(quizSession.payload, questionId) : LOCAL_MAGIC_BOOK_ROWS.find(item => String(item.id) === questionId)
        || LOCAL_EXAM_ROWS.find(item => String(item.id) === questionId);
      const result = await serveQuizTheory({ action, questionId, question, figure, language }, row, req, res);
      return res.status(200).json(result);
    }

    if (req.method === "POST" && action === "getDictionaryAudio") {
      res.setHeader("Cache-Control", "no-store");
      const access = await ensureAccess({ phone, deviceId, accessToken });
      if (!access.ok) return res.status(access.statusCode || 401).json({ error: access.error || "unauthorized" });
      const canonicalText = await resolveDictionaryAudio({ entryId, language, text, part });
      if (!canonicalText) return res.status(400).json({ error: "dictionary_content_invalid" });
      const clips = [];
      for (const chunk of dictionarySpeechChunks(canonicalText, language)) {
        const data = await speakCatalog({
          action: language === "bn" ? "getTTS" : "getItalianAudio",
          text: chunk
        });
        if (typeof data?.audio !== "string" || !data.audio || data.audio.length > 4 * 1024 * 1024) {
          return res.status(503).json({ error: "dictionary_audio_unavailable" });
        }
        clips.push({ audio: data.audio,
          mimeType: detectQuizAudioMimeType(Buffer.from(data.audio.replace(/^data:[^,]+,/u, ""), "base64"), "audio/mpeg") });
      }
      return res.status(200).json({
        ...clips[0],
        clips,
        language,
        ...(access.accessToken ? { accessToken: access.accessToken, accessTokenExpiresAt: access.accessTokenExpiresAt } : {})
      });
    }

    if (req.method === "POST" && action === "refreshQuizSession") {
      res.setHeader("Cache-Control", "no-store");
      const previous = verifySignedToken(quizSessionToken, { phone, deviceId, purpose: "quiz" });
      const allQuiz = mode === "allquiz" || previous.payload?.catalog === "all";
      if (allQuiz && (previous.payload?.catalog !== "all" || !(previous.ok || previous.signatureValid))) {
        return res.status(401).json({ error: "quiz_session_expired" });
      }
      const access = allQuiz ? await authorizeAllQuiz(phone, deviceId, accessToken) : await ensureAccess({ phone, deviceId, accessToken });
      if (!access.ok) {
        return res.status(access.statusCode || 401).json({ error: access.error || "unauthorized" });
      }

      const modeConfig = getExamModeConfig(mode);
      const quizSession = createSignedToken({
        phone,
        deviceId,
        purpose: "quiz",
        claims: allQuiz ? { catalog: "all", drawIds: previous.payload.drawIds, revision: previous.payload.revision } :
          ((previous.ok || previous.signatureValid) && previous.payload?.drawIds ? {drawIds: previous.payload.drawIds} : {}),
        ttlMs: modeConfig?.sessionTtlMs || QUIZ_SESSION_TOKEN_TTL_MS,
        role: access.role === "admin" ? "admin" : "user"
      });

      return res.status(200).json({
        ok: true,
        quizSessionToken: quizSession.token,
        quizSessionTokenExpiresAt: quizSession.expiresAt,
        ...(access.accessToken ? {
          accessToken: access.accessToken,
          accessTokenExpiresAt: access.accessTokenExpiresAt
        } : {})
      });
    }

    if (req.method === "GET" && action === "getExplanationFigures") {
      const access = await ensureAccess({ phone, deviceId, accessToken });
      if (!access.ok) {
        return res.status(access.statusCode || 401).json({ error: access.error || "unauthorized" });
      }
      const figures = await listExplanationFigures();
      const complete = useBookListing || explanationListingMatchesAssets();
      res.setHeader("Cache-Control", "private, no-store");
      return res.status(200).json({
        ok: true,
        count: figures.length,
        maxAgeMs: Math.max(0, explanationFiguresCache.expiresAt - Date.now()),
        figures,
        complete,
        files: complete ? explanationFiguresCache.files : {},
        ...(access.accessToken ? {
          accessToken: access.accessToken,
          accessTokenExpiresAt: access.accessTokenExpiresAt
        } : {})
      });
    }

    if (req.method === "GET" && action === "getQuiz") {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("CDN-Cache-Control", "no-store");
      res.setHeader("Vercel-CDN-Cache-Control", "no-store");

      // A valid short-lived signed access token is sufficient here. This keeps
      // quiz loading independent of a fresh Google Apps Script round trip.
      const allQuiz = mode === "allquiz";
      const access = allQuiz ? await authorizeAllQuiz(phone, deviceId, accessToken) : await ensureAccess({ phone, deviceId, accessToken });
      if (!access.ok) {
        return res.status(access.statusCode || 401).json({ error: access.error || "unauthorized" });
      }

      if (allQuiz) {
        const quiz = drawAllQuiz(chapters, shuffleQuestions);
        const claims = allQuizClaims(quiz);
        const session = createSignedToken({ phone, deviceId, purpose: "quiz", ttlMs: QUIZ_SESSION_TOKEN_TTL_MS, claims });
        const title = !chapters ? "All Quiz · Mix" : String(chapters).includes(",") ? "All Quiz · Multi" : "All Quiz · Cap. " + chapters;
        const visibleQuiz = englishRows(quiz, access.role, req.query?.quizLanguage);
        return res.status(200).json({ ...allQuizWithHints(visibleQuiz, access.role), title, timerMinutes: 20, quizSessionToken: session.token, quizSessionTokenExpiresAt: session.expiresAt,
          ...await learnerMediaIndex(req, res, access, quiz, claims),
          ...quizDisplayForSession(access,phone,deviceId,accessToken,visibleQuiz),
          ...(access.accessToken ? { accessToken: access.accessToken, accessTokenExpiresAt: access.accessTokenExpiresAt } : {}) });
      }
      const modeConfig = getExamModeConfig(mode);
      // Admin authority comes only from a valid signed admin token.
      const admin = access.role === "admin";
      let rows = (modeConfig ? LOCAL_EXAM_ROWS : selectLocalQuizRows(chapters)).map(normalizeQuestionRow);
      if (!modeConfig) {
        rows = shuffleQuestions(rows).slice(0, 30);
        rows = await attachCanonicalAudioSources(rows);
      }
      const quiz = modeConfig ? buildExamQuiz(rows, modeConfig) : rows;
      const quizWithAdminAnswers = admin ? await addAdminCorrectAnswers(quiz) : quiz;
      // Correct answers remain server-side and are never serialized for normal users.
      const quizForClient = hideLocalCorrectAnswers(quizWithAdminAnswers);
      const sessionTtlMs = modeConfig?.sessionTtlMs || QUIZ_SESSION_TOKEN_TTL_MS;
      const quizWithAudioTokens = modeConfig
        ? quizForClient
        : attachQuizAudioIdentityTokens(quizForClient, { phone, deviceId, ttlMs: sessionTtlMs });
      const quizSession = createSignedToken({
        phone,
        deviceId,
        purpose: "quiz",
        claims: {drawIds: quizForClient.map(row => String(row.id))},
        ttlMs: sessionTtlMs,
        role: admin ? "admin" : "user"
      });

      return res.status(200).json({
        quiz: englishRows(quizWithAudioTokens, access.role, req.query?.quizLanguage),
        ...await learnerMediaIndex(req, res, access, quiz),
        isAdmin: admin,
        ...quizDisplayForSession(access,phone,deviceId,accessToken,quizWithAudioTokens),
        mode: modeConfig?.mode || "default",
        title: modeConfig?.title || "Quiz",
        timerMinutes: modeConfig?.timerMinutes || 20,
        quizSessionToken: quizSession.token,
        quizSessionTokenExpiresAt: quizSession.expiresAt,
        ...(access.accessToken ? {
          accessToken: access.accessToken,
          accessTokenExpiresAt: access.accessTokenExpiresAt
        } : {})
      });
    }

    if (req.method === "GET" && action === "getVideoClasses") {
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("CDN-Cache-Control", "no-store");
      res.setHeader("Vercel-CDN-Cache-Control", "no-store");
      const access = await ensureAccess({ phone, deviceId, accessToken });
      if (!access.ok) return res.status(access.statusCode || 401).json({ error: access.error || "unauthorized" });
      return res.status(200).json({ ok: true, catalog: getVideoClassCatalog(),
        ...(access.accessToken ? { accessToken: access.accessToken, accessTokenExpiresAt: access.accessTokenExpiresAt } : {}) });
    }

    if (req.method === "GET" && action === "getFigureStudy") {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("CDN-Cache-Control", "no-store");
      res.setHeader("Vercel-CDN-Cache-Control", "no-store");
      const access = await ensureAccess({ phone, deviceId, accessToken });
      if (!access.ok) return res.status(access.statusCode || 401).json({ error: access.error || "unauthorized" });
      const examples = selectFigureStudyExamples(LOCAL_MAGIC_BOOK_ROWS.map(normalizeQuestionRow), figure);
      if (!examples) return res.status(400).json({ error: "invalid_study_figure" });
      return res.status(200).json({ ok: true, examples,
        ...(access.accessToken ? { accessToken: access.accessToken, accessTokenExpiresAt: access.accessTokenExpiresAt } : {}) });
    }

    if (req.method === "GET" && action === "getStudyQuiz") {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("CDN-Cache-Control", "no-store");
      res.setHeader("Vercel-CDN-Cache-Control", "no-store");

      const chapter = normalizeStudyChapter(chapters);
      if (!chapter) return res.status(400).json({ error: "invalid_study_chapter" });

      const access = await ensureAccess({ phone, deviceId, accessToken });
      if (!access.ok) {
        return res.status(access.statusCode || 401).json({ error: access.error || "unauthorized" });
      }

      const catalogRows = LOCAL_MAGIC_BOOK_ROWS.map(normalizeQuestionRow);
      const chapterRows = selectStudyChapterRows(catalogRows, chapter);
      if (!chapterRows.length) return res.status(404).json({ error: "study_chapter_empty" });
      const quiz = chapterRows.map(row => ({
        id: row.id,
        chapter: row.chapter,
        question: row.question,
        figure: row.figure,
        correct: row.correct,
        question_bd: row.question_bd,
        questionTranslationSource: row.questionTranslationSource || "",
        audioQuestion: row.audioQuestion,
        audioFigure: row.audioFigure
      }));

      const quizSession = createSignedToken({
        phone,
        deviceId,
        purpose: "quiz",
        ttlMs: QUIZ_SESSION_TOKEN_TTL_MS,
        role: access.role === "admin" ? "admin" : "user"
      });
      const quizWithAudioTokens = attachQuizAudioIdentityTokens(quiz, {
        phone,
        deviceId,
        ttlMs: QUIZ_SESSION_TOKEN_TTL_MS
      });

      return res.status(200).json({
        ok: true,
        chapter,
        count: quiz.length,
        quiz: englishRows(quizWithAudioTokens, access.role, req.query?.quizLanguage),
        ...await learnerMediaIndex(req, res, access, quiz),
        canPracticeStudyChapter: true,
        ...quizDisplayForSession(access,phone,deviceId,accessToken,quizWithAudioTokens),
        quizSessionToken: quizSession.token,
        quizSessionTokenExpiresAt: quizSession.expiresAt,
        ...(access.accessToken ? {
          accessToken: access.accessToken,
          accessTokenExpiresAt: access.accessTokenExpiresAt
        } : {})
      });
    }

    if (req.method === "POST" && (action === "getMagicBookCatalog" || action === "getAdminAudioCatalog")) {
      await requireQuizAudioAccess({ phone, deviceId, accessToken, adminOnly: true });
      const data = getLocalCatalog();
      const fullAudioCatalog = action === "getAdminAudioCatalog";
      const rows = (fullAudioCatalog ? quizAudioCatalog.rows : data.quiz).map(normalizeQuestionRow).filter(row => row.id && row.question);
      const expectedCount = fullAudioCatalog ? 868 : 788;
      if (rows.length !== expectedCount) {
        const error = new Error("magic_catalog_count_mismatch");
        error.statusCode = 409;
        error.details = { expected: expectedCount, received: rows.length };
        throw error;
      }
      return res.status(200).json({
        ok: true,
        source: data?.source || "local-quiz-bank",
        count: rows.length,
        quiz: rows.map(row => ({
          id: row.id,
          chapter: row.chapter,
          question: row.question,
          figure: row.figure,
          correct: row.correct,
          ...(fullAudioCatalog ? { audioIdentity: adminAudioIdentity(row) } : {})
        }))
      });
    }

    if (req.method === "POST" && action === "getAdminItalianQuestionAudio") {
      await requireQuizAudioAccess({ phone, deviceId, accessToken, adminOnly: true });
      const canonicalQuestion = getAdminItalianQuestionText(questionId);
      if (!canonicalQuestion) {
        return res.status(404).json({ error: "quiz_question_not_found" });
      }

      // The browser sends only the catalog id. The server chooses the text so
      // this admin-only route cannot be turned into an arbitrary TTS proxy.
      const data = await forwardGetAction({ action: "getItalianAudio", text: canonicalQuestion });
      if (!data?.audio || typeof data.audio !== "string") {
        const error = new Error("italian_audio_unavailable");
        error.statusCode = 502;
        throw error;
      }
      return res.status(200).json({ ok: true, audio: data.audio });
    }

    if (req.method === "POST" && action === "getQuizAudioStatus") {
      const { isAdmin } = await requireQuizAudioAccess({ phone, deviceId, accessToken }, res);
      assertQuizAudioIdentityVersion(quizAudioIdentityVersion);
      try {
        const { identity, result } = await withOperationalTimeout(
          resolveQuizAudioRequest({
            question,
            figure,
            questionId,
            audioIdentityToken,
            phone,
            deviceId
          }),
          { service: "audio_status", timeoutMs: 8_000 }
        );
        const available = Boolean(result.row) && !result.requiresReview && await withOperationalTimeout(
          hasQuizAudioObject(result.row),
          { service: "audio_object_status", timeoutMs: 4_000 }
        );
        return res.status(200).json({
          ok: true,
          available,
          requiresReview: result.requiresReview,
          isAdmin,
          quizKey: identity.quizKey,
          durationMs: result.row?.audio_duration_ms || null
        });
      } catch (error) {
        // Audio is optional: a temporary Neon/R2/catalog issue must not turn
        // every question navigation into a 500 or interrupt the quiz.
        console.warn("[api/quiz] audio_status_unavailable", {statusCode:publicApiError(error).statusCode});
        return res.status(200).json({
          ok: true,
          available: false,
          requiresReview: false,
          temporaryUnavailable: true,
          isAdmin
        });
      }
    }

    if (req.method === "POST" && action === "getQuizAudioAdminOverview") {
      await requireQuizAudioAccess({ phone, deviceId, accessToken, adminOnly: true });
      const sql = getQuizAudioDatabase();
      const rows = await sql`SELECT quiz_key FROM quiz_audio_explanations`;
      const quizKeys = rows.map(row => String(row.quiz_key));
      return res.status(200).json({
        ok: true,
        quizKeys,
        legacyReviewKeys: quizKeys.filter(key => isLegacyQuizAudioAmbiguous(key))
      });
    }

    if (req.method === "POST" && action === "getQuizAudioPlayback") {
      await requireQuizAudioAccess({ phone, deviceId, accessToken }, res);
      assertQuizAudioIdentityVersion(quizAudioIdentityVersion);
      const { result } = await resolveQuizAudioRequest({
        question,
        figure,
        questionId,
        audioIdentityToken,
        phone,
        deviceId
      });
      if (result.requiresReview) return res.status(409).json({ error: "quiz_audio_requires_review" });
      if (!result.row) return res.status(404).json({ error: "quiz_audio_not_found" });

      const audioUrl = await getSignedUrl(
        getQuizAudioStorage(),
        new GetObjectCommand({ Bucket: QUIZ_AUDIO_R2_BUCKET, Key: result.row.audio_key }),
        { expiresIn: 10 * 60 }
      );
      return res.status(200).json({
        ok: true,
        audioUrl,
        mimeType: result.row.audio_mime_type || "audio/webm",
        durationMs: result.row.audio_duration_ms || null
      });
    }

    if (req.method === "POST" && action === "getQuizAudioBlob") {
      await requireQuizAudioAccess({ phone, deviceId, accessToken }, res);
      assertQuizAudioIdentityVersion(quizAudioIdentityVersion);
      const { result } = await resolveQuizAudioRequest({
        question,
        figure,
        questionId,
        audioIdentityToken,
        phone,
        deviceId
      });
      if (result.requiresReview) return res.status(409).json({ error: "quiz_audio_requires_review" });
      if (!result.row) return res.status(404).json({ error: "quiz_audio_not_found" });

      const bytes = await readQuizAudioObject(result.row);
      const mimeType = detectQuizAudioMimeType(bytes, result.row.audio_mime_type);
      res.statusCode = 200;
      res.setHeader("Content-Type", mimeType);
      res.setHeader("Content-Length", String(bytes.byteLength));
      res.setHeader("X-Audio-Duration-Ms", String(result.row.audio_duration_ms || 0));
      res.setHeader("Access-Control-Expose-Headers", "X-Audio-Duration-Ms");
      return res.end(Buffer.from(bytes));
    }

    if (req.method === "POST" && action === "getLegacyQuizAudioBlob") {
      await requireQuizAudioAccess({ phone, deviceId, accessToken, adminOnly: true });
      assertQuizAudioIdentityVersion(quizAudioIdentityVersion);
      const identity = getQuizAudioIdentity(question, figure);
      if (!isLegacyQuizAudioAmbiguous(identity.legacyQuizKey)) {
        return res.status(409).json({ error: "quiz_audio_legacy_not_ambiguous" });
      }
      const row = await getQuizAudioRow(identity.legacyQuizKey);
      if (!row) return res.status(404).json({ error: "quiz_audio_legacy_not_found" });
      const bytes = await readQuizAudioObject(row);
      const mimeType = detectQuizAudioMimeType(bytes, row.audio_mime_type);
      res.statusCode = 200;
      res.setHeader("Content-Type", mimeType);
      res.setHeader("Content-Length", String(bytes.byteLength));
      res.setHeader("X-Audio-Duration-Ms", String(row.audio_duration_ms || 0));
      res.setHeader("Access-Control-Expose-Headers", "X-Audio-Duration-Ms");
      return res.end(Buffer.from(bytes));
    }

    if (req.method === "POST" && (action === "assignLegacyQuizAudio" || action === "migrateLegacyQuizAudio")) {
      await requireQuizAudioAccess({ phone, deviceId, accessToken, adminOnly: true });
      assertQuizAudioIdentityVersion(quizAudioIdentityVersion);
      const identity = action === "assignLegacyQuizAudio"
        ? getQuizAudioIdentity(question, figure)
        : quizAudioCatalog.resolve({ questionId, question, figure });
      const row = await moveLegacyQuizAudio(identity, { requireAmbiguous: action === "assignLegacyQuizAudio" });
      return res.status(200).json({ ok: true, quizKey: identity.quizKey, migrated: Boolean(row) });
    }

    if (req.method === "POST" && action === "saveQuizAudio") {
      const { access } = await requireQuizAudioAccess({ phone, deviceId, accessToken, adminOnly: true });
      assertQuizAudioIdentityVersion(quizAudioIdentityVersion);
      const encodedAudio = String(audioBase64 || "").replace(/^data:[^,]+,/, "");
      if (!encodedAudio || encodedAudio.length > 4 * 1024 * 1024 || !/^[a-z0-9+/=]+$/i.test(encodedAudio)) {
        const error = new Error("invalid_audio_payload");
        error.statusCode = 400;
        throw error;
      }
      const audioBuffer = Buffer.from(encodedAudio, "base64");
      if (!audioBuffer.length || audioBuffer.length > 3 * 1024 * 1024) {
        const error = new Error("audio_too_large_max_3mb");
        error.statusCode = 413;
        throw error;
      }

      const identity = quizAudioCatalog.resolve({ questionId, question, figure });
      const { quizKey, audioKey } = identity;
      const mimeType = normalizeQuizAudioMimeType(audioMimeType);
      await getQuizAudioStorage().send(new PutObjectCommand({
        Bucket: QUIZ_AUDIO_R2_BUCKET,
        Key: audioKey,
        Body: audioBuffer,
        ContentType: mimeType
      }));
      quizAudioObjectAvailabilityCache.delete(audioKey);

      const durationMs = Math.max(0, Math.min(60 * 60 * 1000, Math.round(Number(audioDurationMs) || 0))) || null;
      const sql = getQuizAudioDatabase();
      await sql`
        INSERT INTO quiz_audio_explanations (
          quiz_key, audio_key, audio_mime_type, audio_duration_ms, created_by, created_at, updated_at
        ) VALUES (
          ${quizKey}, ${audioKey}, ${mimeType}, ${durationMs}, ${String(phone || access.role || "")}, NOW(), NOW()
        )
        ON CONFLICT (quiz_key) DO UPDATE SET
          audio_key = EXCLUDED.audio_key,
          audio_mime_type = EXCLUDED.audio_mime_type,
          audio_duration_ms = EXCLUDED.audio_duration_ms,
          created_by = EXCLUDED.created_by,
          updated_at = NOW()
      `;
      await syncPreviousQuizAudioAssociations(identity);
      await retireSafeLegacyAssociation(identity);
      return res.status(200).json({ ok: true, quizKey });
    }

    if (req.method === "POST" && action === "createQuizAudioUpload") {
      await requireQuizAudioAccess({ phone, deviceId, accessToken, adminOnly: true });
      assertQuizAudioIdentityVersion(quizAudioIdentityVersion);
      const { quizKey, audioKey } = quizAudioCatalog.resolve({ questionId, question, figure });
      const uploadContentType = normalizeQuizAudioMimeType(audioMimeType);
      const uploadUrl = await getSignedUrl(
        getQuizAudioStorage(),
        new PutObjectCommand({
          Bucket: QUIZ_AUDIO_R2_BUCKET,
          Key: audioKey,
          ContentType: uploadContentType
        }),
        { expiresIn: 5 * 60 }
      );
      return res.status(200).json({ ok: true, quizKey, audioKey, uploadUrl, uploadContentType });
    }

    if (req.method === "POST" && action === "confirmQuizAudioUpload") {
      await requireQuizAudioAccess({ phone, deviceId, accessToken, adminOnly: true });
      assertQuizAudioIdentityVersion(quizAudioIdentityVersion);
      const identity = quizAudioCatalog.resolve({ questionId, question, figure });
      const { quizKey, audioKey } = identity;
      const uploadedObject = await getQuizAudioStorage().send(new HeadObjectCommand({
        Bucket: QUIZ_AUDIO_R2_BUCKET,
        Key: audioKey
      }));
      quizAudioObjectAvailabilityCache.delete(audioKey);
      const uploadedBytes = Number(uploadedObject.ContentLength || 0);
      if (!uploadedBytes || uploadedBytes > 20 * 1024 * 1024 || !String(uploadedObject.ContentType || "").startsWith("audio/")) {
        const error = new Error("invalid_uploaded_audio");
        error.statusCode = 400;
        throw error;
      }

      const durationMs = Math.max(0, Math.min(60 * 60 * 1000, Math.round(Number(audioDurationMs) || 0))) || null;
      const sql = getQuizAudioDatabase();
      await sql`
        INSERT INTO quiz_audio_explanations (
          quiz_key, audio_key, audio_mime_type, audio_duration_ms, created_by, created_at, updated_at
        ) VALUES (
          ${quizKey}, ${audioKey}, ${normalizeQuizAudioMimeType(uploadedObject.ContentType)}, ${durationMs}, ${String(phone || "")}, NOW(), NOW()
        )
        ON CONFLICT (quiz_key) DO UPDATE SET
          audio_key = EXCLUDED.audio_key,
          audio_mime_type = EXCLUDED.audio_mime_type,
          audio_duration_ms = EXCLUDED.audio_duration_ms,
          created_by = EXCLUDED.created_by,
          updated_at = NOW()
      `;
      await syncPreviousQuizAudioAssociations(identity);
      await retireSafeLegacyAssociation(identity);
      return res.status(200).json({ ok: true, quizKey });
    }

    if (req.method === "POST" && action === "deleteQuizAudio") {
      await requireQuizAudioAccess({ phone, deviceId, accessToken, adminOnly: true });
      assertQuizAudioIdentityVersion(quizAudioIdentityVersion);
      const identity = quizAudioCatalog.resolve({ questionId, question, figure });
      const result = await findQuizAudioRow(identity);
      if (result.requiresReview) return res.status(409).json({ error: "quiz_audio_requires_review" });
      const deleted = result.row
        ? await deleteQuizAudioAssociation(result.matchedQuizKey, result.row)
        : false;
      if (deleted) {
        const sql = getQuizAudioDatabase();
        for (const key of identity.previousQuizKeys || []) {
          await sql`DELETE FROM quiz_audio_explanations WHERE quiz_key = ${key}`;
        }
        await retireSafeLegacyAssociation(identity);
      }
      return res.status(200).json({ ok: true, deleted, quizKey: identity.quizKey });
    }

    if (req.method === "GET" && GET_ACTIONS.has(action)) {
      const quizSession = verifySignedToken(quizSessionToken, { phone, deviceId, purpose: "quiz" });
      if (!quizSession.ok) {
        return res.status(401).json({ error: quizSession.error });
      }

      if (action === "getBengaliAudio" && !isExactCatalogQuestion(questionId, text)) {
        return res.status(403).json({ error: "translation_content_forbidden" });
      }
      if (action === "getTTS" && !BENGALI_TEXT_PATTERN.test(String(text || ""))) {
        return res.status(400).json({ error: "invalid_bengali_text" });
      }

      const curatedTranslation = action === "getBengaliAudio"
        ? getCuratedQuizTranslation({ id: questionId, question: text })
        : "";
      const currentRow = !questionId ? null : quizSession.payload.catalog === "all"
        ? issuedAllQuizRow(quizSession.payload, questionId)
        : LOCAL_MAGIC_BOOK_ROWS.find(item => String(item.id) === questionId)
          || LOCAL_EXAM_ROWS.find(item => String(item.id) === questionId);
      const data = curatedTranslation
        ? await speakCatalog({action: "getTTS", text: curatedTranslation})
        : await readQuestionSpeech(action, text, currentRow, chapters);
      if (curatedTranslation) {
        return res.status(200).json({
          ...data,
          translation: curatedTranslation,
          translationSource: "curated"
        });
      }
      return res.status(200).json(action === "getBengaliAudio" ? {
        ...data,
        translationSource: "automatic"
      } : data);
    }

    if (req.method === "POST" && action === "checkQuizAnswer") {
      const session = verifySignedToken(quizSessionToken, { phone, deviceId, purpose:"quiz" });
      if (!session.ok) return res.status(401).json({error:"quiz_session_expired"});
      res.setHeader("Cache-Control", "private, no-store");
      const item = Array.isArray(answers) && answers.length === 1 && answers[0];
      if (!item || ![0,1].includes(item.answer) || !["number","string"].includes(typeof item.id) ||
        !session.payload.drawIds?.some(id => String(id) === String(item.id))) {
        return res.status(400).json({error:"invalid_draw_answers"});
      }
      const row = session.payload.catalog === "all" ? issuedAllQuizRow(session.payload,item.id) :
        LOCAL_MAGIC_BOOK_ROWS.find(q => String(q.id) === String(item.id)) ||
        LOCAL_EXAM_ROWS.find(q => String(q.id) === String(item.id));
      if (!row) return res.status(409).json({error:"all_quiz_updated"});
      const correct = session.payload.catalog === "all" ? Number(row.correct) === item.answer :
        gradeLocalQuiz(answers).results[0].correct;
      return res.status(200).json({correct});
    }

    if (req.method === "POST" && action === "checkQuiz") {

      const quizSession = verifySignedToken(quizSessionToken, { phone, deviceId, purpose: "quiz" });
      if (!quizSession.ok) {
        return res.status(401).json({ error: quizSession.error });
      }

      if (!Array.isArray(answers) || answers.length < 1 || answers.length > 100) {
        return res.status(400).json({ error: "missing_answers" });
      }

      const data = quizSession.payload.catalog === "all" ? gradeAllQuiz(quizSession.payload, answers) : gradeLocalQuiz(answers);
      const normalizedResult = normalizeQuizResult(data, answers.length);
      return res.status(200).json(normalizedResult);
    }

    return res.status(400).json({ error: "invalid_action" });
  } catch (err) {
    const { statusCode, error: publicError } = publicApiError(err);
    if (statusCode >= 500) console.error("[api/quiz] request_failed", {statusCode,code:publicError,
      source: err.speechUnavailable ? "speech" : err.details?.service === "access_service" ? "validation" : "other"});
    if (statusCode === 503) res.setHeader("Retry-After", "5");
    return res.status(statusCode).json({
      error: publicError, ...(err.speechUnavailable ? {speechUnavailable:true} : {})
    });
  }
}
