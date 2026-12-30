// Extra restriction for the two private media checks. Never grants a session.
// Keep this independent of the upstream student credentials and production keys.
const { createHmac, timingSafeEqual } = require("node:crypto");

function restricted() {
  return process.env.VERCEL_TARGET_ENV === "media-check" ||
    (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "fix/book-media-privacy");
}

function permits(phone) {
  if (!restricted()) return true;
  const { VERCEL_TARGET_ENV, VERCEL_ENV, VERCEL_GIT_COMMIT_REF, SESSION_SECRET, MEDIA_CHECK_STUDENT_TAG } = process.env;
  if (VERCEL_TARGET_ENV !== "media-check" || VERCEL_ENV !== "preview" ||
      VERCEL_GIT_COMMIT_REF !== "fix/book-media-privacy" || !SESSION_SECRET || SESSION_SECRET.length < 32 ||
      !/^[a-f0-9]{64}$/.test(MEDIA_CHECK_STUDENT_TAG || "")) return false;
  const match = /^(?:(?:\+|00)?39)?(3\d{9})$/.exec(String(phone || "").trim());
  if (!match) return false;
  const tag = createHmac("sha256", SESSION_SECRET).update("media-check-student-v1:39" + match[1]).digest();
  return timingSafeEqual(tag, Buffer.from(MEDIA_CHECK_STUDENT_TAG, "hex"));
}

module.exports = { restricted, permits };
