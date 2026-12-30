import masterAdmin from '../lib/master-admin.cjs';
import { readRequestObject } from "../lib/request-json.mjs";
import crypto from "crypto";
import { fetchUpstreamJson, publicApiError } from "./upstream-fetch.mjs";
import { writeQuizBankCheck, QUIZ_BANK_ALLOW_TTL_MS } from "../lib/quizbank-validation.mjs";
import { createWorkCache } from "../lib/bounded-work-cache.mjs";
import {
  isMagicBookStorageConfigured,
  isMissingMagicBookObject,
  readMagicBookObject,
  setPrivateBookResponseHeaders
} from "./magicbook-storage.mjs";
import { watermarkMagicBookPage } from "./book-watermark.mjs";

const GOOGLE_SCRIPT_URL = process.env.GAS_ACCESS_URL;
const TOKEN = process.env.GAS_SECRET;
const SESSION_SECRET = process.env.SESSION_SECRET;
const ADMIN_PHONE_NUMBERS = (process.env.ADMIN_PHONE_NUMBERS || "")
  .split(/[\s,;]+/)
  .map(normalizePhone)
  .filter(Boolean);
const SUPPORTED_BOOKS = new Set(["magic", "successbook"]);
// Match the existing private All Books objects. The client supplies only the
// ordinal. Folder names and the historical spelling of chapter 10 stay here.
const SUCCESS_CHAPTERS = [
  "strada",
  "segnali_di_pericolo",
  "segnali_di_divieto",
  "segnali_di_obbligo",
  "segnali_di_precedenza",
  "segnaletica_orizzontale",
  "semafori_e_agenti",
  "segnali_di_indicazione",
  "segnali_complementari_e_delineatore",
  "pannelli_integrativi",
  "word_meaning",
  "word_meaning_with_photos",
  "quiz_sugli_errori_commessi_più_frequentemente",
  "dhada_bangla",
  "trucchi_velocita",
  "trucchi_vero_falso",
  "scheda_esame",
  "tipi_di_veicoli"
];
const SUCCESS_PAGE_COUNTS = [23, 7, 7, 5, 3, 5, 3, 8, 4, 10, 20, 23, 19, 8, 1, 5, 9, 4];
const MAX_MAGIC_BOOK_CHAPTER = 25;
const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000;
const MAX_REQUEST_BODY_BYTES = 16 * 1024;

function normalizePhone(input) {
  let phone = String(input || "").trim();
  phone = phone.replace(/\s+/g, "").replace(/^\+/, "").replace(/\D+/g, "");
  if (!phone) return "";
  if (phone.startsWith("00")) phone = phone.slice(2);
  if (!phone.startsWith("39")) phone = "39" + phone;
  return phone;
}

export function getSessionRole(phone, tokenStatus, adminPhoneNumbers = ADMIN_PHONE_NUMBERS) {
  const normalizedPhone = normalizePhone(phone);
  const adminIsStillAllowed = adminPhoneNumbers
    .map(normalizePhone)
    .includes(normalizedPhone);
  const signedAdminProofMatchesPhone = tokenStatus?.signatureValid === true
    && tokenStatus?.payload?.role === "admin"
    && normalizePhone(tokenStatus?.payload?.phone) === normalizedPhone;

  // The access backend has just revalidated this phone and device before this
  // function is called. An expired token may therefore renew its admin role,
  // but only when its server signature is valid, it is bound to this phone,
  // and the phone remains in the server-side allow-list. Missing, forged and
  // user tokens always fail closed.
  return normalizedPhone && adminIsStillAllowed && signedAdminProofMatchesPhone
    ? "admin"
    : "user";
}

function buildMagicBookPath({ book, type, chapter, page }) {
  if (book === "successbook") {
    const folder = SUCCESS_CHAPTERS[chapter - 1];
    if (type !== "chapter" || !folder) return null;
    const prefix = chapter === 10 ? "pnanelli_integrativi" : folder;
    return "books/success_book/" + folder + "/" + prefix + "-page-" + String(page).padStart(3, "0") + ".jpg";
  }
  const pageNumber = String(page).padStart(4, "0");

  if (type === "exam") {
    return `books/magic-book/exam/exam_page-${pageNumber}.jpg`;
  }

  if (type === "chapter") {
    return `books/magic-book/cap${chapter}/magic book-${chapter}_page-${pageNumber}.jpg`;
  }

  return null;
}

const pendingChecks = createWorkCache({ ttlMs: 0, maxPending: 64 });
async function validateAccess(phone, deviceId, options = {}) {
  if (!phone || !deviceId) return null;

  const { response: authResponse, data: authData } = await fetchUpstreamJson(GOOGLE_SCRIPT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      token: TOKEN,
      phone,
      deviceId,
      action: "validate",
      registerDevice: options.registerDevice === true
    })
  }, { service: "access_service", timeoutMs: 10_000 });

  if (authResponse.status === 401 || authResponse.status === 403) return { success: false, error: "unauthorized" };
  if (!authResponse.ok || !authData || typeof authData !== "object" || Array.isArray(authData)) {
    throw Object.assign(new Error("access_service_unavailable"), { statusCode: 503 });
  }

  const authStatus = authData?.status || authData?.error;

  if (authData?.success !== true && authStatus !== "success") {
    return {
      success: false,
      error: authStatus || "unauthorized"
    };
  }

  return authData;
}

function getAuthError(authData) {
  const error = authData?.error || authData?.status;
  const knownErrors = new Set([
    "expired",
    "not_found",
    "device_replaced",
    "device_mismatch",
    "device_limit",
    "busy",
    "temporary_error",
    "server_error"
  ]);

  return knownErrors.has(error) ? error : "unauthorized";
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

function createAccessToken(phone, deviceId, role = "user", masterClaims = {}) {
  const accessTokenExpiresAt = Date.now() + ACCESS_TOKEN_TTL_MS;
  const payload = {
    phone,
    deviceId,
    role: role === "admin" ? "admin" : "user",
    purpose: "access",
    ...(role === "admin" ? masterClaims : {}),
    exp: accessTokenExpiresAt
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signTokenPayload(encodedPayload);

  return {
    accessToken: `${encodedPayload}.${signature}`,
    accessTokenExpiresAt
  };
}

function verifyAccessToken(token, phone, deviceId) {
  if (!token || !phone || !deviceId) return { ok: false, error: "unauthorized" };

  const serializedToken = String(token);
  if (serializedToken.length > 4096) return { ok: false, error: "unauthorized" };
  const parts = serializedToken.split(".");
  if (parts.length !== 2) return { ok: false, error: "unauthorized" };

  const [encodedPayload, signature] = parts;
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

  if (!payload || typeof payload !== "object" || Array.isArray(payload) || payload.purpose !== "access" || payload.phone !== phone || payload.deviceId !== deviceId) {
    return { ok: false, error: "unauthorized" };
  }

  if (!Number.isFinite(payload.exp)) return { ok: false, error: "unauthorized" };

  if (payload.exp <= Date.now()) {
    return { ok: false, error: "token_expired", signatureValid: true, payload };
  }

  return { ok: true, signatureValid: true, payload };
}

function getBearerToken(req) {
  const authorization = String(req.headers?.authorization || "").trim();
  const match = authorization.match(/^Bearer\s+([^\s]+)$/i);
  return match ? match[1] : "";
}

export function masterPreviewStatus(req, phone, deviceId) {
  if (!SESSION_SECRET) return 503;
  phone = normalizePhone(phone);
  deviceId = String(deviceId || '').trim();
  const proof = verifyAccessToken(getBearerToken(req), phone, deviceId);
  if (!proof.ok) return 401;
  return getSessionRole(phone, proof) === "admin" && masterAdmin.isMaster(proof.payload) ? 200 : 403;
}

export default async function handler(req, res) {
  setPrivateBookResponseHeaders(res);
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method_not_allowed" });
  }

  if (!isMagicBookStorageConfigured() || !GOOGLE_SCRIPT_URL || !TOKEN || !SESSION_SECRET) {
    return res.status(500).json({ error: "missing_server_config" });
  }

  try {
    const body = readRequestObject(req, MAX_REQUEST_BODY_BYTES);
    const { action, book, type, chapter, page, registerDevice } = body;
    const accessToken = getBearerToken(req);
    const phone = normalizePhone(body.phone);
    const deviceId = String(body.deviceId || "").trim();
    const pageNumber = Number(page);
    const chapterNumber = chapter === undefined ? undefined : Number(chapter);

    if (action === "desktopLibraryPreview" || action === "driverPreview") {
      const status = masterPreviewStatus(req, phone, deviceId);
      if (status !== 200) return res.status(status).json({ error: status === 401 ? "unauthorized" : "master_admin_required" });
      if (action === "driverPreview") return res.status(200).json({
        masterDrive: true, ...(body.installPreview === true || body.installPreview === 'desktop'
          ? { installDialog: installerDialog(body.installPreview === 'desktop') } : {})
      });
      return res.status(200).json({ markup: DESKTOP_LIBRARY_MARKUP, masterDrive: true });
    }

    if (action === "validate") {
      if (!/^[0-9]{6,15}$/.test(phone) || !/^[A-Za-z0-9_-]{8,128}$/.test(deviceId)) {
        return res.status(400).json({ error: "invalid_request" });
      }
      // Share only identical in-flight reads. Registrations can change devices.
      const validate = async () => ({ checkedAt: Date.now(), authData: await validateAccess(phone, deviceId, {
        registerDevice: registerDevice === true
      }) });
      const { checkedAt, authData } = registerDevice === true ? await validate()
        : await pendingChecks.run(JSON.stringify([phone, deviceId]), validate);
      if (!isAuthSuccess(authData)) {
        const error = getAuthError(authData);
        return res.status(getAuthStatusCode(error)).json({ error });
      }

      const previousTokenStatus = verifyAccessToken(accessToken, phone, deviceId);
      const role = getSessionRole(phone, previousTokenStatus);
      const tokenData = createAccessToken(phone, deviceId, role, role === "admin" && previousTokenStatus.signatureValid ? masterAdmin.preserveClaims(previousTokenStatus.payload) : {});
      if (role === "user") writeQuizBankCheck(res, tokenData.accessToken,
        Math.min(checkedAt + QUIZ_BANK_ALLOW_TTL_MS, tokenData.accessTokenExpiresAt), SESSION_SECRET);

      return res.status(200).json({
        success: true,
        phone,
        deviceId,
        role,
        expiry: authData.expiry,
        accessToken: tokenData.accessToken,
        accessTokenExpiresAt: tokenData.accessTokenExpiresAt,
        ...(authData.rotated ? { rotated: true } : {}),
        ...(authData.replacedDevice ? { replacedDevice: authData.replacedDevice } : {})
      });
    }

    if (!SUPPORTED_BOOKS.has(book)) {
      return res.status(400).json({ error: "invalid_book" });
    }

    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 10000) {
      return res.status(400).json({ error: "invalid_page" });
    }

    const maxChapter = book === "successbook" ? SUCCESS_CHAPTERS.length : MAX_MAGIC_BOOK_CHAPTER;
    if (type === "chapter" && (!Number.isInteger(chapterNumber) || chapterNumber < 1 || chapterNumber > maxChapter)) {
      return res.status(400).json({ error: "invalid_chapter" });
    }

    if (!/^[0-9]{6,15}$/.test(phone) || !/^[A-Za-z0-9_-]{8,128}$/.test(deviceId)) {
      return res.status(401).json({ error: "unauthorized" });
    }

    const tokenStatus = verifyAccessToken(accessToken, phone, deviceId);
    if (!tokenStatus.ok) {
      return res.status(401).json({ error: tokenStatus.error });
    }

    const path = buildMagicBookPath({
      book, type,
      chapter: chapterNumber,
      page: pageNumber
    });

    if (!path) {
      return res.status(400).json({ error: "invalid_type" });
    }

    if (book === "successbook" && pageNumber > SUCCESS_PAGE_COUNTS[chapterNumber - 1]) {
      return res.status(404).json({ error: "not_found" });
    }

    let object;
    try {
      object = await readMagicBookObject(path);
    } catch (error) {
      if (isMissingMagicBookObject(error)) return res.status(404).json({ error: "not_found" });
      throw error;
    }

    if (book === "successbook" && pageNumber === SUCCESS_PAGE_COUNTS[chapterNumber - 1]) {
      res.setHeader("X-Book-Last-Page", "1");
    }
    res.setHeader("Content-Type", "image/jpeg");
    return res.send(await watermarkMagicBookPage(object.buffer));
  } catch (err) {
    const { statusCode, error: publicError } = publicApiError(err);
    if (statusCode === 503) res.setHeader("Retry-After", "5");
    return res.status(statusCode).json({ error: publicError });
  }
}

// Legacy response for pre-459 master clients. New clients mount the shelf locally.
const DESKTOP_LIBRARY_MARKUP = `      <section class="member-library" aria-label="Libri">
        <button class="member-quiz-open" type="button" aria-label="Apri Quiz Book 2027, tutti i quiz">
          <img class="member-quiz-book" src="/icons/new_quiz_book_cover_2027.webp?v=49d80029c5b1" width="624" height="840" alt="Quiz Book 2027" decoding="async" loading="lazy">
          <span class="book-caption"><strong>Tutti i quiz</strong><small lang="bn">৭০০০+ কুইজ</small></span>
          <span class="member-tap-cue" aria-hidden="true"><img src="/icons/clich_here.svg" width="36" height="36" alt="" draggable="false"></span>
        </button>
        <button class="book-cover-magic" type="button" aria-label="Magic Book · ম্যাজিক বুক: apri il libro">
          <img class="member-book" src="/icons/mg_book.svg" width="280" height="390" alt="" decoding="async">
          <span class="member-book-fallback" hidden>Apri Magic Book</span>
          <span class="book-caption"><strong>786 quiz</strong><small lang="bn">বাছাই করা ৭৮৬টি কুইজ</small></span>
          <span class="member-tap-cue" aria-hidden="true"><img src="/icons/clich_here.svg" width="36" height="36" alt="" draggable="false"></span>
        </button>
      </section>
    <section class="book-detail" aria-labelledby="bookDetailTitle" hidden>
      <div class="book-spread">
        <div class="book-plate"><img class="book-portrait" alt=""></div>
        <div class="book-information">
          <button class="book-back" type="button"><img src="/icons/go-back.png" alt=""> Libreria</button>
          <h1 id="bookDetailTitle" tabindex="-1"></h1>
          <div class="book-paths" data-collection="magic">
            <div class="book-introduction">
              <p class="book-description" lang="bn"><span>পরীক্ষার জন্য <strong>সবচেয়ে গুরুত্বপূর্ণ</strong></span> <span>আর যেসব প্রশ্নে <strong>বেশি ভুল হয়</strong>,</span> <span>সেগুলো থেকে বাছাই করা <strong>৭৮৬টি কুইজ</strong>।</span></p>
              <button type="button" class="book-choice book-reading" lang="bn" onclick="showChapters()">
                <span class="book-reading-pages" aria-hidden="true"></span>
                <span class="book-reading-label">বই পড়ুন</span>
              </button>
            </div>
            <div class="book-quiz-actions">
              <button type="button" class="lesson-tool lesson-tool-quiz" onclick="openQuiz()"><img src="/icons/do_quiz.svg" width="28" height="28" alt=""><strong><span>Fai il quiz</span> <span lang="bn">কুইজ করুন</span></strong></button>
              <a class="lesson-tool lesson-tool-study" href="/magic-book/studia"><img src="/icons/study_quiz.svg" width="28" height="28" alt=""><strong><span>Studia i quiz</span> <span lang="bn">কুইজ শিখুন</span></strong></a>
            </div>
          </div>
          <div class="book-paths" data-collection="all">
            <a class="book-study-all" href="/quiz-book/studia" aria-label="Quiz Book · Novità · Studia i quiz">
              <span class="study-scene book-road-scene" aria-hidden="true">
                <img class="study-road-art" src="/assets/video-class/study-road-book.webp?v=2" width="1200" height="800" loading="lazy" alt="">
                <canvas class="study-wind" data-tree="large"></canvas><canvas class="study-wind" data-tree="small"></canvas>
                <i class="study-indicator study-near"></i><i class="study-indicator study-far"></i><i class="study-indicator study-side"></i>
                <span class="study-tail"><i></i><i></i><i></i></span>
              </span>
              <div class="book-study-copy">
                <span class="book-new-tag" lang="en">NEW</span>
                <p class="book-description" lang="bn">অধ্যায় ও বিষয় অনুযায়ী সাজানো ৭,০০০টিরও বেশি কুইজ।</p>
              </div>
            </a>
            <div class="book-study-actions">
              <button class="book-choice" type="button" onclick="openQuiz()"><img src="/icons/do_quiz.svg" alt=""><span><strong>Fai il quiz</strong><small lang="bn">কুইজ করুন</small></span></button>
              <a class="book-choice" href="/quiz-book/studia"><img src="/icons/study_quiz.svg" alt=""><span><strong>Studia i quiz</strong><small lang="bn">কুইজ শিখুন</small></span></a>
              <a class="book-choice book-video" href="/video" aria-label="Pial Sir · Videolezioni in bangla" title="Pial Sir · Videolezioni in bangla">
                <span class="book-video-icon" aria-hidden="true"><img src="/assets/video-class/study-pial.webp" width="38" height="38" alt="" loading="lazy"></span>
                <strong>Pial Sir</strong>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
`;


// Sent only in the authenticated browser preview, never in the public shell.
function installerDialog(desktop) {
  return `<dialog id="masterInstaller" aria-labelledby="installTitle">
  <div class="install-body">
    <div class="install-head">
      <h2 id="installTitle" tabindex="-1">Installa l’app</h2>
      <button id="installClose" aria-label="Chiudi" type="button"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg></button>
    </div>
    ${desktop ? INSTALL_COMPUTER : INSTALL_MOBILE}
  </div>
</dialog>`;
}

const INSTALL_COMPUTER = `<div id="installComputer">
  <div class="install-summary">
    <svg aria-hidden="true" viewBox="0 0 32 32"><rect x="2" y="4" width="28" height="19" rx="3"/><path d="M12 28h8m-4-5v5M10 10q3-1 6 1 3-2 6-1v7q-3-1-6 1-3-2-6-1zM16 11v7"/></svg>
    <div><strong>Magic Book</strong><span>Aprila dalla sua icona, in una finestra dedicata.</span>
      <span lang="bn">আইকনে ক্লিক করলেই আলাদা উইন্ডোতে খুলবে।</span>
    </div>
  </div>
  <button type="button" id="installDesktop" hidden>
    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 15v3a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-3"/></svg>
    Installa Magic Book
  </button>
  <div id="installInstructions" hidden>
    <strong id="installBrowser"></strong>
    <ol id="installSteps"></ol>
  </div>
  <div id="installStatus" role="status" hidden></div>
</div>`;

const INSTALL_MOBILE = `<div id="installOptions">
      <p lang="bn">আপনার ডিভাইস বেছে নিন</p>
      <button class="install-device" id="installAndroid" type="button">
        <svg class="install-logo" aria-hidden="true" viewBox="0 0 32 32">
          <path d="M9.6 12.2 6.7 7.1m15.7 5.1 2.9-5.1" stroke-width="1.7"/>
          <path fill="currentColor" stroke="none" fill-rule="evenodd" d="M2 23a14 13 0 0 1 28 0H2zm8-4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 1 0 0 3zm12 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 1 0 0 3z"/>
        </svg>
        <span><strong>Android</strong>Scarica APK · 8,38 MB<span lang="bn">অ্যাপ ডাউনলোড করুন</span></span>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 15v3a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-3"/></svg>
      </button>
      <button class="install-device" id="installApple" type="button" aria-controls="installGuide">
        <svg class="install-logo" aria-hidden="true" viewBox="0 0 32 32">
          <path fill="currentColor" stroke="none" d="M16.4 8.5c0-3.7 3.2-6.3 6.2-6.5 0 3.5-2.8 6.6-6.2 6.5ZM26.6 11.6c-4.9 3.2-4.1 9.2 1.1 11.1-1 2.8-3.4 7.1-6.2 7.1-1.9 0-2.9-1.2-5.4-1.2-2.2 0-3.4 1.2-5.1 1.2-3.3 0-7.5-7.5-7.5-13C3.5 12 6.7 9 10.6 9c2.1 0 3.8 1.3 5.3 1.3 1.2 0 3.2-1.5 5.8-1.5 1.9 0 3.8.9 4.9 2.8Z"/>
        </svg>
        <span><strong>Apple</strong>iPhone e iPad · App web<span lang="bn">হোম স্ক্রিনে যোগ করুন</span></span>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>
      </button>
      <div role="status">
        <p id="installOffline" hidden>Sei offline. Riconnettiti e tocca Android per riprovare.<span lang="bn">ইন্টারনেট সংযোগ ফিরলে আবার Android চাপুন।</span></p>
        <p id="installNext" hidden>Dopo il download, apri <strong>Magic-Book-1.5.apk</strong> e tocca <strong>Installa</strong>.<span lang="bn">ডাউনলোড হলে ফাইলটি খুলে ইনস্টল করুন।</span></p>
      </div>
      <p id="installNotice" role="status" hidden></p>
      <label id="installSetup" hidden>Carica l’APK firmato 1.5 per questa anteprima<input type="file" accept=".apk" id="installFile"></label>
    </div>
    <div id="installGuide" hidden>
      <p lang="bn">হোম স্ক্রিনে অ্যাপ যোগ করুন</p>
      <ol>
        <li><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="m17 7-3 7-7 3 3-7Z"/></svg>
          <span>Apri <strong>tmmmagic.eu</strong> in Safari.<span lang="bn">Safari দিয়ে tmmmagic.eu খুলুন।</span></span></li>
        <li><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M8 9H5a1 1 0 0 0-1 1v11h16V10a1 1 0 0 0-1-1h-3M12 15V2m-4 4 4-4 4 4"/></svg>
          <span>Tocca <strong>Condividi</strong>. Se non lo vedi, apri il menu <strong>Altro (…)</strong>.<span lang="bn">শেয়ার চাপুন। না দেখলে তিনটি ডট (…) চাপুন।</span></span></li>
        <li><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 7v10M7 12h10"/></svg>
          <span>Scorri e scegli <strong>Aggiungi alla schermata Home</strong>.<span lang="bn">নিচে গিয়ে হোম স্ক্রিনে যোগ করার অপশনটি বেছে নিন।</span></span></li>
        <li><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 12 5 5L20 6"/></svg>
          <span>Attiva <strong>Apri come app web</strong> se presente. Tocca <strong>Aggiungi</strong>.<span lang="bn">ওয়েব অ্যাপ হিসেবে খোলার অপশন থাকলে চালু করুন। তারপর যোগ করুন।</span></span></li>
      </ol>
      <button id="installBack" type="button"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>Cambia dispositivo</button>
    </div>`;
