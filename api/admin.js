import mediaCheck from "../lib/media-check.cjs";
import { readRequestObject } from "../lib/request-json.mjs";
import crypto from "crypto";
import { fetchUpstreamJson, publicApiError } from "./upstream-fetch.mjs";

const GAS_ACCESS_URL = process.env.GAS_ACCESS_URL;
const GAS_SECRET = process.env.GAS_SECRET;
const GAS_ADMIN_KEY = process.env.GAS_ADMIN_KEY || process.env.ADMIN_KEY || "";
const SESSION_SECRET = process.env.SESSION_SECRET;
const ADMIN_RECENT_LIMIT = 10;
const ADMIN_PHONES = new Set((process.env.ADMIN_PHONE_NUMBERS || "").split(/[\s,;]+/).map(normalizePhone).filter(Boolean));

const ADMIN_ACTIONS = new Set([
  "recent",
  "list",
  "promo_users",
  "create",
  "update",
  "renew",
  "delete",
  "reset_devices",
  "search"
]);

function normalizePhone(input) {
  let phone = String(input || "").trim();
  phone = phone.replace(/\s+/g, "").replace(/^\+/, "").replace(/\D+/g, "");
  if (!phone) return "";
  if (phone.startsWith("00")) phone = phone.slice(2);
  if (!phone.startsWith("39")) phone = "39" + phone;
  return phone;
}

function isValidPhone(phone) {
  return /^[0-9]{6,15}$/.test(phone);
}

function base64UrlDecode(value) {
  const padded = value + "=".repeat((4 - value.length % 4) % 4);
  return Buffer.from(padded.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}

function signTokenPayload(encodedPayload) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(encodedPayload).digest("base64url");
}

export function verifyAdminToken(token, phone, deviceId, secret = SESSION_SECRET) {
  if (!token || !phone || !deviceId) return { ok: false, error: "unauthorized" };

  const parts = String(token).split(".");
  if (parts.length !== 2) return { ok: false, error: "unauthorized" };

  const [encodedPayload, signature] = parts;
  if (!secret || encodedPayload.length > 2048 || signature.length > 128) {
    return { ok: false, error: "unauthorized" };
  }
  const expectedSignature = crypto.createHmac("sha256", secret).update(encodedPayload).digest("base64url");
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
    return { ok: false, error: "token_expired" };
  }

  if (payload.role !== "admin") {
    return { ok: false, error: "admin_required" };
  }

  return { ok: true, payload };
}

function readAdminError(data) {
  return data?.error || data?.message || data?.status || "admin_backend_error";
}

async function callGasAdmin(action, fields = {}, timeoutMs = 12_000) {
  const { response, data } = await fetchUpstreamJson(GAS_ACCESS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: GAS_SECRET,
      adminKey: GAS_ADMIN_KEY,
      action,
      ...fields
    })
  }, { service: "admin_service", timeoutMs });

  if (!response.ok && !data) return { success: false, error: "admin_backend_error" };
  return data || { success: false, error: "admin_backend_error" };
}

function getGasAction(action) {
  if (action === "recent") return "admin_list";
  if (action === "list") return "admin_list";
  if (action === "promo_users") return "admin_promo_users";
  if (action === "create") return "admin_add";
  if (action === "update") return "admin_update";
  if (action === "renew") return "admin_renew";
  if (action === "delete") return "admin_remove";
  if (action === "reset_devices") return "admin_reset_devices";
  if (action === "search") return "admin_search";
  return "";
}

function sanitizeAdminFields(action, body) {
  const fields = {};
  const phone = normalizePhone(body.phone);
  const newPhone = normalizePhone(body.newPhone);
  const days = Number(body.days);
  const expiry = String(body.expiry || "").trim();
  const mode = String(body.mode || "").trim();
  const accessSource = String(body.accessSource || "").trim().toLowerCase();
  const isValidExpiry = value => !value || /^\d{4}-\d{2}-\d{2}$/.test(value);

  if (!isValidExpiry(expiry)) return { error: "bad_expiry" };
  if ((action === "create" || action === "update") && Object.hasOwn(body, "Quiz_bank")) {
    if (body.Quiz_bank !== 0 && body.Quiz_bank !== 1) return { error: "bad_quizbank" };
    fields.Quiz_bank = body.Quiz_bank;
  }

  if (action === "update" && Object.hasOwn(body, "All_quiz")) {
    if (body.All_quiz !== 0 && body.All_quiz !== 1) return { error: "bad_all_quiz" };
    fields.All_quiz = body.All_quiz;
  }

  if (action === "recent") {
    fields.order = "registration_desc";
  }

  if (["create", "update", "renew", "delete", "reset_devices", "search"].includes(action)) {
    if (!isValidPhone(phone)) return { error: "bad_phone" };
    fields.phone = phone;
  }

  if (action === "create" || action === "renew") {
    if (Number.isFinite(days) && days > 0) fields.days = Math.min(Math.floor(days), 3650);
    if (expiry) fields.expiry = expiry;
    if (mode === "add") fields.mode = "add";
    if (action === "renew" && accessSource === "paid") fields.accessSource = "paid";
  }

  if (action === "update") {
    if (newPhone) {
      if (!isValidPhone(newPhone)) return { error: "bad_new_phone" };
      fields.newPhone = newPhone;
    }
    if (expiry) fields.expiry = expiry;
  }

  return { fields };
}

function getAdminRegistrationTime(user) {
  const value = user?.registration_date
    ?? user?.registrationDate
    ?? user?.created_at
    ?? user?.createdAt;
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.getTime() : 0;
}

export function selectRecentAdminUsers(users, limit = ADMIN_RECENT_LIMIT) {
  const list = Array.isArray(users) ? users : [];
  const safeLimit = Math.max(1, Math.min(Number(limit) || ADMIN_RECENT_LIMIT, ADMIN_RECENT_LIMIT));
  const indexed = list.map((user, index) => ({ user, index, time: getAdminRegistrationTime(user) }));
  const hasRegistrationDates = indexed.some(item => item.time > 0);

  if (!hasRegistrationDates) {
    return indexed
      .slice(-safeLimit)
      .reverse()
      .map(item => item.user);
  }

  return indexed
    .sort((left, right) => right.time - left.time || right.index - left.index)
    .slice(0, safeLimit)
    .map(item => item.user);
}

// Keep the account-validity boundary identical to GAS: expiry < now.
export function isAdminUserExpired(user, now = Date.now()) {
  const expiry = user?.expiry ? new Date(user.expiry).getTime() : NaN;
  return Number.isFinite(expiry) ? expiry < now : user?.status === "expired";
}

export function prepareAdminReadResponse(data, action, scope = "active", now = Date.now()) {
  const source = Array.isArray(data?.list) ? data.list
    : data?.user ? [data.user] : data?.result ? [data.result] : [];
  const users = source.filter(user => isAdminUserExpired(user, now) === (scope === "expired"));
  // Do not leave unfiltered records or totals in alternate response fields.
  const { list, user, result, stats, total, ...metadata } = data;
  return {
    ...metadata, list: action === "recent" ? selectRecentAdminUsers(users) : users,
    total: users.length, scope,
    ...(action === "search" && !users.length && source.length
      ? { foundInScope: scope === "expired" ? "active" : "expired" } : {}),
    ...(action === "search" ? { user: users[0] || null } : {}),
    ...(action === "recent" ? { limit: ADMIN_RECENT_LIMIT } : {})
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (mediaCheck.restricted()) return res.status(403).json({ success: false, error: "unauthorized" });
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ success: false, error: "method_not_allowed" });
  }

  if (!GAS_ACCESS_URL || !GAS_SECRET || !GAS_ADMIN_KEY || !SESSION_SECRET) {
    return res.status(500).json({ success: false, error: "missing_server_config" });
  }

  try {
    const body = readRequestObject(req);
    const action = String(body.action || "").trim();
    const sessionPhone = normalizePhone(body.sessionPhone || body.phone);
    const deviceId = String(body.deviceId || "").trim();
    const tokenStatus = verifyAdminToken(body.accessToken, sessionPhone, deviceId);

    if (!tokenStatus.ok) {
      return res.status(tokenStatus.error === "token_expired" ? 401 : 403).json({
        success: false,
        error: tokenStatus.error
      });
    }

    if (!ADMIN_PHONES.has(sessionPhone)) {
      return res.status(403).json({ success: false, error: "admin_required" });
    }

    if (!ADMIN_ACTIONS.has(action)) {
      return res.status(400).json({ success: false, error: "bad_action" });
    }

    const sanitized = sanitizeAdminFields(action, body);
    if (sanitized.error) return res.status(400).json({ success: false, error: sanitized.error });

    const timeoutMs = action === "promo_users" ? 20_000 : 12_000;
    const createDeadline = Date.now() + 20_000;
    let data = await callGasAdmin(getGasAction(action), sanitized.fields, timeoutMs);
    let renewedExisting = false;
    // Owner-approved upsert: renew only after an explicit duplicate rejection.
    // A timeout/uncertain create must never trigger another write. Renewal sets
    // the selected duration from today; it preserves devices and QuizBank.
    if (action === "create" && data?.success === false && data?.error === "duplicate") {
      renewedExisting = true;
      const remainingMs = createDeadline - Date.now();
      if (remainingMs <= 0) throw Object.assign(new Error("service_unavailable"), { statusCode: 503 });
      data = await callGasAdmin("admin_renew", {
        phone: sanitized.fields.phone,
        ...(sanitized.fields.days ? { days: sanitized.fields.days } : {}),
        ...(sanitized.fields.expiry ? { expiry: sanitized.fields.expiry } : {}),
        mode: "set"
      }, Math.min(timeoutMs, remainingMs));
    }
    if (data?.success !== true) {
      return res.status(200).json({ success: false, error: readAdminError(data) });
    }
    if (Object.hasOwn(sanitized.fields, "All_quiz") && data.All_quiz !== sanitized.fields.All_quiz) {
      return res.status(200).json({ success: false, error: "all_quiz_not_confirmed" });
    }
    if (!renewedExisting && Object.hasOwn(sanitized.fields, "Quiz_bank") && data.Quiz_bank !== sanitized.fields.Quiz_bank) {
      // Older GAS deployments can save the phone while ignoring the new flag.
      // Never present that partial/uncertain result as a confirmed grant.
      return res.status(200).json({ success: false, error: "quizbank_not_confirmed" });
    }

    if (["recent", "list", "search", "promo_users"].includes(action)) {
      const scope = body.scope === "expired" ? "expired" : "active";
      data = prepareAdminReadResponse(data, action, scope);
    }
    if (action === "create") data = { ...data, outcome: renewedExisting ? "renewed" : "created" };

    if (action === "renew" && sanitized.fields.accessSource === "paid") {
      try {
        const paidData = await callGasAdmin("admin_mark_paid", { phone: sanitized.fields.phone });
        data.promoSourceUpdated = paidData?.success === true;
      } catch {
        data.promoSourceUpdated = false;
      }
    }

    return res.status(200).json(data);
  } catch (error) {
    const { statusCode, error: publicError } = publicApiError(error);
    if (statusCode === 503) res.setHeader("Retry-After", "5");
    return res.status(statusCode).json({ success: false, error: publicError });
  }
}
