import { createHmac, timingSafeEqual } from "node:crypto";

// A recent positive validation can follow the same signed access token to
// another worker. This receipt never authenticates the user or confers a role.
export const QUIZ_BANK_ALLOW_TTL_MS = 60_000;
const name = "__Secure-mb_qb_check";

function tag(token, until, secret) {
  return createHmac("sha256", secret)
    .update("magicbook/quizbank/validated/v1\0").update(String(until)).update("\0").update(token)
    .digest("base64url");
}

export function writeQuizBankCheck(res, token, until, secret) {
  const remaining = until - Date.now();
  if (!res || !token || !secret || !Number.isSafeInteger(until) || remaining < 1000 || remaining > QUIZ_BANK_ALLOW_TTL_MS) return;
  res.setHeader("Set-Cookie", `${name}=${until}.${tag(token, until, secret)}; Max-Age=${Math.floor(remaining / 1000)}; Path=/api/quizbank; Secure; HttpOnly; SameSite=Strict`);
}

export function hasQuizBankCheck(req, token, tokenExpiry, secret) {
  const header = req.headers?.cookie;
  if (!secret || !token || typeof header !== "string" || header.length > 16384) return false;
  const item = header.split(";").map(value => value.trim()).find(value => value.startsWith(name + "="));
  const match = item?.slice(name.length + 1).match(/^(\d{1,15})\.([A-Za-z0-9_-]{43})$/);
  if (!match) return false;
  const until = Number(match[1]), now = Date.now();
  if (until <= now || until > now + QUIZ_BANK_ALLOW_TTL_MS || until > tokenExpiry) return false;
  return timingSafeEqual(Buffer.from(match[2]), Buffer.from(tag(token, until, secret)));
}
