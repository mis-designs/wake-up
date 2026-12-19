(function initializeMagicBookLearningSync(root) {
  "use strict";

  // Device-only. Leave previous IndexedDB data untouched and never start its uploader.
  if (root.MagicBookLearningSync?.deviceOnly) return;
  root.MagicBookLearningSync?.dispose?.();

  const LEARNING_SYNC_CONFIG = Object.freeze({
    localReviewPrefix: "magicbook.learning.review.v1.",
    maxLocalReviewEntries: 250,
    maxLocalReviewBytes: 512_000,
    syncedRetentionMs: 24 * 60 * 60_000
  });

  function normalizedUserId(value) {
    let userId = String(value || "").replace(/\D/g, "");
    if (userId.startsWith("39") && userId.length === 12) userId = userId.slice(2);
    return userId;
  }

  function randomIdPart() {
    if (root.crypto?.randomUUID) return root.crypto.randomUUID().replace(/-/g, "");
    if (root.crypto?.getRandomValues) {
      const bytes = new Uint8Array(16);
      root.crypto.getRandomValues(bytes);
      return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
    }
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 18)}`;
  }

  function generateLearningEventId(prefix) {
    return `${String(prefix || "evt").replace(/[^a-z0-9]/gi, "").toLowerCase()}_${randomIdPart()}`;
  }

  function defaultAuthContext() {
    try {
      const candidates = ["user_session", "session"]
        .map(key => {
          try { return JSON.parse(root.localStorage?.getItem(key) || "null"); } catch { return null; }
        })
        .filter(Boolean);
      const session = candidates.find(value => value?.phone && value?.deviceId) || {};
      const userId = normalizedUserId(session.phone || root.localStorage?.getItem("phone"));
      const deviceId = String(session.deviceId || root.localStorage?.getItem("deviceId") || "");
      const accessToken = String(
        root.localStorage?.getItem("accessToken") || session.accessToken || ""
      );
      if (!userId || !deviceId || !accessToken) return null;
      return { userId, deviceId, accessToken };
    } catch {
      return null;
    }
  }

  // Only corrected questions are kept. This snapshot cannot authorize or grade a quiz.
  const localReviewMemory = new Map();
  function readLocalReview(auth = defaultAuthContext()) {
    if (!auth) return { entries: [], storage: "unavailable" };
    const key = `${auth.userId}:${auth.deviceId}`;
    let record = localReviewMemory.get(key);
    let storage = record?.storage || "memory";
    try {
      const raw = root.localStorage?.getItem(LEARNING_SYNC_CONFIG.localReviewPrefix + key);
      if (raw && raw.length * 2 <= LEARNING_SYNC_CONFIG.maxLocalReviewBytes) {
        const saved = JSON.parse(raw);
        if (saved.userId === auth.userId && saved.deviceId === auth.deviceId && Array.isArray(saved.entries)) {
          if (!record || saved.savedAt > record.savedAt || (saved.savedAt === record.savedAt && record.storage === "localStorage")) {
            record = saved; storage = "localStorage";
          }
        }
      }
    } catch { /* Storage may be disabled; the current session remains usable. */ }
    const now = Date.now();
    const entries = (record?.entries || []).filter(item =>
      item && typeof item.key === "string" && typeof item.quizId === "string"
      && typeof item.question === "string" && typeof item.correct === "boolean"
      && Number.isFinite(item.at) && item.at <= now && now - item.at < LEARNING_SYNC_CONFIG.syncedRetentionMs
    ).slice(-LEARNING_SYNC_CONFIG.maxLocalReviewEntries);
    return { entries, storage };
  }

  function saveLocalReview({ userId, deviceId, sessionId, items } = {}) {
    const auth = defaultAuthContext();
    if (!auth || normalizedUserId(userId) !== auth.userId || deviceId !== auth.deviceId
      || !sessionId || !Array.isArray(items)) return false;
    const now = Date.now();
    const byKey = new Map(readLocalReview(auth).entries.map(item => [item.key, item]));
    for (const item of items.slice(0, 80)) {
      if (!item || typeof item.correct !== "boolean" || !item.quizId || !item.question) continue;
      const quizId = String(item.quizId).slice(0, 255);
      const key = `${String(sessionId).slice(0, 120)}:${quizId}`;
      const figureId = root.QuizAudioIdentity?.normalizeFigure(item.figureId);
      const entry = { key, quizId, question: String(item.question).slice(0, 1600), correct: item.correct, at: now };
      if (/^fig[1-9]\d*$/.test(figureId)) entry.figureId = figureId;
      if (!item.correct && typeof item.solution === "boolean") entry.solution = item.solution;
      if (!item.correct && typeof item.translation === "string" && /[\u0980-\u09ff]/.test(item.translation)) {
        entry.translation = item.translation.trim().slice(0, 1600);
      }
      byKey.set(key, entry);
    }
    const record = { userId: auth.userId, deviceId: auth.deviceId, savedAt: now,
      entries: [...byKey.values()].sort((a, b) => a.at - b.at).slice(-LEARNING_SYNC_CONFIG.maxLocalReviewEntries) };
    while (JSON.stringify(record).length * 2 > LEARNING_SYNC_CONFIG.maxLocalReviewBytes) record.entries.shift();
    const key = `${auth.userId}:${auth.deviceId}`;
    localReviewMemory.clear(); // Never retain a second account's review in memory.
    localReviewMemory.set(key, { ...record, storage: "memory" });
    try {
      if (!root.localStorage) return false;
      root.localStorage.setItem(LEARNING_SYNC_CONFIG.localReviewPrefix + key, JSON.stringify(record));
      localReviewMemory.set(key, { ...record, storage: "localStorage" });
      return true;
    } catch { return false; }
  }

  root.MagicBookLearningSync = Object.freeze({
    deviceOnly: true,
    config: LEARNING_SYNC_CONFIG,
    getLocalReview: () => readLocalReview(),
    saveLocalReview,
    generateEventId: generateLearningEventId,
    // Older cached pages may still call these. Never queue data, schedule or send.
    enqueueAnswer: async () => false,
    enqueueStudyActivity: async () => false,
    flush: async () => false
  });
})(typeof window !== "undefined" ? window : globalThis);
