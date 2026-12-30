// Short-lived and media-only. No account data or credentials in image URLs.
// The JS-visible random marker is required as well so logout can revoke the
// local cookie pair immediately, including when the device is offline.
const { createHmac, timingSafeEqual, randomBytes } = require("node:crypto");
const path = "/api/asset";
const marker = "__Host-magic-media";
const cookie = "__Secure-magic-media";
const ttl = 15 * 60 * 1000;

function sameApp(req) {
  const h = req.headers || {};
  if (h["sec-fetch-site"] && h["sec-fetch-site"] !== "same-origin") return false;
  if (h["sec-fetch-mode"] === "navigate" || ["document", "iframe", "embed", "object"].includes(h["sec-fetch-dest"])) return false;
  for (const address of [h.origin, h.referer]) {
    if (!address) continue;
    try {
      if (new URL(address).host !== h.host) return false;
    } catch { return false; }
  }
  return true;
}

function signature(value) {
  return createHmac("sha256", process.env.SESSION_SECRET)
    .update("magic/private-media/v1\0" + value).digest("base64url");
}

function safeEqual(a, b) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function permission(token) {
  if (!process.env.SESSION_SECRET || !token || typeof token !== "string" || token.length > 4200) return null;
  try {
    const raw = token.replace(/^Bearer\s+/i, "");
    const parts = raw.split(".");
    if (parts.length !== 2 || raw.length > 4096) return null;
    const expected = createHmac("sha256", process.env.SESSION_SECRET).update(parts[0]).digest("base64url");
    if (!safeEqual(expected, parts[1])) return null;
    const p = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (p.purpose !== "access" || !p.phone || !p.deviceId || !["user", "admin"].includes(p.role) ||
        !Number.isSafeInteger(p.exp) || p.exp <= Date.now()) return null;
    return { scope: "magic", until: p.exp };
  } catch { return null; }
}

function issue(res, token) {
  const auth = permission(token);
  if (!auth) return false;
  const now = Date.now();
  const expires = Math.min(auth.until, now + ttl);
  const age = Math.floor((expires - now) / 1000);
  if (age < 1) return false;
  const id = randomBytes(12).toString("base64url");
  const value = `${id}.${expires}.${auth.scope}`;
  const flags = `Secure; SameSite=Strict; Max-Age=${age}`;
  const prior = res.getHeader?.("Set-Cookie") || [];
  res.setHeader("Set-Cookie", [].concat(prior, [
    `${marker}=${id}; Path=/; ${flags}`,
    `${cookie}=${expires}.${auth.scope}.${signature(value)}; Path=${path}; HttpOnly; ${flags}`
  ]));
  return true;
}

function allowed(req) {
  if (!sameApp(req) || !process.env.SESSION_SECRET) return null;
  const raw = req.headers?.cookie;
  if (typeof raw !== "string" || raw.length > 16384) return null;
  const fields = raw.split(/;\s*/);
  function get(name) {
    const matches = fields.filter(x => x.startsWith(name + "="));
    return matches.length === 1 ? matches[0].slice(name.length + 1) : "";
  }
  const id = get(marker);
  const proof = /^(\d{13})\.(basic|quiz|magic)\.([a-zA-Z0-9_-]{43})$/.exec(get(cookie));
  if (!proof || !/^[a-zA-Z0-9_-]{16}$/.test(id)) return null;
  const [, exp, scope, mac] = proof;
  const left = Number(exp) - Date.now();
  if (left <= 0 || left > ttl || !safeEqual(mac, signature(`${id}.${exp}.${scope}`))) return null;
  return { scope, maxAge: Math.min(120, Math.floor(left / 1000)) };
}

function protect(res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Vary", "Cookie, Sec-Fetch-Site, Sec-Fetch-Mode, Sec-Fetch-Dest, Origin, Referer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Robots-Tag", "noindex, noimageindex");
}

module.exports = { protect, sameApp, allowed, issue, permission };
