import mediaCheck from "../lib/media-check.cjs";
import mediaAccess from "../lib/media-access.cjs";
import masterAdmin from '../lib/master-admin.cjs';
import { readRequestObject } from "../lib/request-json.mjs";
import crypto from "crypto";
import { fetchUpstreamJson, publicApiError } from "./upstream-fetch.mjs";
import { writeQuizBankCheck, QUIZ_BANK_ALLOW_TTL_MS } from "../lib/quizbank-validation.mjs";
import {
  createPromoCodeId,
  createPromoRedeemProof,
  isAllowedPromoHost,
  normalizePromoCode,
  PROMO_GRANT_DAYS,
  validatePromoCode
} from "./promo-code.js";

const GAS_ACCESS_URL = process.env.GAS_ACCESS_URL;
const GAS_SECRET = process.env.GAS_SECRET;
const SESSION_SECRET = process.env.SESSION_SECRET;
const ADMIN_LOGIN_PASSWORD = process.env.ADMIN_LOGIN_PASSWORD || "";
const PROMO_CODE_5_DAYS = process.env.PROMO_CODE_5_DAYS || "";
const PROMO_CODE_5_DAYS_EXPIRES_AT = process.env.PROMO_CODE_5_DAYS_EXPIRES_AT || "";
const PROMO_ALLOWED_HOSTS = process.env.PROMO_ALLOWED_HOSTS || "";

const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000;
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_LOGIN_MAX_FAILURES = 5;
const adminLoginFailures = new Map();
const USER_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const USER_LOGIN_MAX_FAILURES_PER_IP = 10;
const USER_LOGIN_MAX_FAILURES_PER_PHONE = 5;
const userLoginIpFailures = new Map();
const userLoginPhoneFailures = new Map();
const PROMO_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const PROMO_MAX_FAILURES_PER_IP = 10;
const PROMO_MAX_FAILURES_PER_PHONE = 5;
const promoIpFailures = new Map();
const promoPhoneFailures = new Map();

const PUBLIC_PROMO_REDEMPTION_ERRORS = new Set([
  "active_access",
  "busy",
  "device_reset_required",
  "promo_already_used",
  "promo_code_reused",
  "promo_expired",
  "promo_campaign_full",
  "promo_limit_reached",
  "request_expired",
  "request_replayed"
]);

const PROMO_BACKEND_SETUP_ERRORS = new Set([
  "auth_backend_error",
  "bad_action",
  "invalid_action",
  "invalid_request",
  "promo_user_columns_missing",
  "promo_users_sheet_missing",
  "sheet_missing",
  "unauthorized",
  "unknown_action",
  "unknown_admin_action"
]);

function getPublicPromoRedemptionError(error) {
  const normalized = String(error || "").trim().toLowerCase();
  if (PROMO_BACKEND_SETUP_ERRORS.has(normalized)) return "promo_backend_not_ready";
  if (PUBLIC_PROMO_REDEMPTION_ERRORS.has(normalized)) return normalized;
  return "temporary_error";
}

function getClientIp(req) {
  return String(req.headers?.["x-forwarded-for"] || req.socket?.remoteAddress || "unknown")
    .split(",")[0]
    .trim()
    .slice(0, 64);
}

function getAdminRateLimitKey(req, phone) {
  return `${getClientIp(req)}:${phone}`;
}

function getAdminLoginLimit(key) {
  const now = Date.now();
  const state = adminLoginFailures.get(key);
  if (!state || state.resetAt <= now) {
    adminLoginFailures.delete(key);
    return { blocked: false, retryAfter: 0 };
  }
  return {
    blocked: state.count >= ADMIN_LOGIN_MAX_FAILURES,
    retryAfter: Math.max(1, Math.ceil((state.resetAt - now) / 1000))
  };
}

function recordAdminLoginFailure(key) {
  const now = Date.now();
  const state = adminLoginFailures.get(key);
  if (!state || state.resetAt <= now) {
    if (adminLoginFailures.size >= 1000) {
      for (const [storedKey, storedState] of adminLoginFailures) {
        if (storedState.resetAt <= now) adminLoginFailures.delete(storedKey);
      }
      if (adminLoginFailures.size >= 1000) {
        adminLoginFailures.delete(adminLoginFailures.keys().next().value);
      }
    }
    adminLoginFailures.set(key, { count: 1, resetAt: now + ADMIN_LOGIN_WINDOW_MS });
    return;
  }
  state.count += 1;
}

function readFailureLimit(store, key, maxFailures) {
  const now = Date.now();
  const state = store.get(key);
  if (!state || state.resetAt <= now) {
    store.delete(key);
    return { blocked: false, retryAfter: 0 };
  }
  return {
    blocked: state.count >= maxFailures,
    retryAfter: Math.max(1, Math.ceil((state.resetAt - now) / 1000))
  };
}

function recordFailure(store, key, windowMs) {
  const now = Date.now();
  const state = store.get(key);
  if (state && state.resetAt > now) {
    state.count += 1;
    return;
  }

  if (store.size >= 5000) {
    for (const [storedKey, storedState] of store) {
      if (storedState.resetAt <= now) store.delete(storedKey);
    }
    if (store.size >= 5000) store.delete(store.keys().next().value);
  }
  store.set(key, { count: 1, resetAt: now + windowMs });
}

function getUserLoginLimit(req, phone) {
  const ipKey = getClientIp(req);
  const ipLimit = readFailureLimit(userLoginIpFailures, ipKey, USER_LOGIN_MAX_FAILURES_PER_IP);
  const phoneLimit = readFailureLimit(userLoginPhoneFailures, phone, USER_LOGIN_MAX_FAILURES_PER_PHONE);
  return {
    blocked: ipLimit.blocked || phoneLimit.blocked,
    retryAfter: Math.max(ipLimit.retryAfter, phoneLimit.retryAfter),
    ipKey
  };
}

function recordUserLoginFailure(ipKey, phone) {
  recordFailure(userLoginIpFailures, ipKey, USER_LOGIN_WINDOW_MS);
  recordFailure(userLoginPhoneFailures, phone, USER_LOGIN_WINDOW_MS);
}

function getPromoAttemptLimit(req, phone) {
  const ipKey = getClientIp(req);
  const ipLimit = readFailureLimit(promoIpFailures, ipKey, PROMO_MAX_FAILURES_PER_IP);
  const phoneLimit = readFailureLimit(promoPhoneFailures, phone, PROMO_MAX_FAILURES_PER_PHONE);
  return {
    blocked: ipLimit.blocked || phoneLimit.blocked,
    retryAfter: Math.max(ipLimit.retryAfter, phoneLimit.retryAfter),
    ipKey
  };
}

function recordPromoFailure(ipKey, phone) {
  recordFailure(promoIpFailures, ipKey, PROMO_ATTEMPT_WINDOW_MS);
  recordFailure(promoPhoneFailures, phone, PROMO_ATTEMPT_WINDOW_MS);
}

function shouldCountUserLoginFailure(error) {
  return !["busy", "temporary_error", "server_error", "service_unavailable", "auth_backend_error"].includes(error);
}

function hasCoreConfig() {
  return Boolean(GAS_ACCESS_URL && GAS_SECRET && SESSION_SECRET);
}

function normalizePhone(input) {
  let phone = String(input || "").trim();
  phone = phone.replace(/\s+/g, "").replace(/^\+/, "").replace(/\D+/g, "");
  if (!phone) return "";
  if (phone.startsWith("00")) phone = phone.slice(2);
  if (!phone.startsWith("39")) phone = "39" + phone;
  return phone;
}

const ADMIN_PHONE_NUMBERS = (process.env.ADMIN_PHONE_NUMBERS || "")
  .split(/[\s,;]+/)
  .map(normalizePhone)
  .filter(Boolean);

function isValidPhone(phone) {
  return /^[0-9]{6,15}$/.test(phone);
}

function isAdminPhone(phone) {
  return ADMIN_PHONE_NUMBERS.includes(normalizePhone(phone));
}

function safeCompare(value, expected) {
  const provided = Buffer.from(String(value || ""));
  const target = Buffer.from(String(expected || ""));

  if (!provided.length || !target.length || provided.length !== target.length) {
    return false;
  }

  return crypto.timingSafeEqual(provided, target);
}

function validateAdminLoginPassword(phone, password) {
  if (!isAdminPhone(phone)) return { ok: true, admin: false };

  if (!ADMIN_LOGIN_PASSWORD) {
    return { ok: false, admin: true, error: "missing_admin_password_config", statusCode: 500 };
  }

  if (!password) {
    return { ok: false, admin: true, error: "admin_password_required", statusCode: 200 };
  }

  if (!safeCompare(password, ADMIN_LOGIN_PASSWORD)) {
    return { ok: false, admin: true, error: "admin_password_invalid", statusCode: 200 };
  }

  return { ok: true, admin: true };
}

function base64UrlEncode(value) {
  return Buffer.from(value).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function signTokenPayload(encodedPayload) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(encodedPayload).digest("base64url");
}

function createAccessToken(phone, deviceId, role = "user", masterClaims = {}, checkedAt, expiry) {
  const deadline = Date.parse(expiry);
  const accessTokenExpiresAt = Math.min(Date.now() + ACCESS_TOKEN_TTL_MS, Number.isFinite(deadline) ? deadline : Infinity);
  const payload = {
    phone,
    deviceId,
    role: role === "admin" ? "admin" : "user",
    purpose: "access",
    ...(role === "user" && Number.isFinite(checkedAt) ? { checkedAt } : {}),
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

function isAuthSuccess(data) {
  return data?.success === true || data?.status === "success";
}

function getAuthError(data) {
  return data?.error || data?.status || "unauthorized";
}

async function callAccessBackend(action, phone, deviceId, extra = {}) {
  const { response, data } = await fetchUpstreamJson(GAS_ACCESS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: GAS_SECRET,
      action,
      phone,
      deviceId,
      ...extra
    })
  }, { service: "access_service", timeoutMs: 10_000 });

  if (!response.ok || !data || typeof data !== "object" || Array.isArray(data)) {
    throw Object.assign(new Error("access_service_unavailable"), { statusCode: 503 });
  }
  return data;
}

async function callPromoAccessBackend(action, phone, deviceId, extra = {}) {
  try {
    return await callAccessBackend(action, phone, deviceId, extra);
  } catch (error) {
    const { statusCode } = publicApiError(error);
    if (statusCode === 503) {
      return {
        success: false,
        error: "service_unavailable",
        retryable: true,
        retryAfterMs: 900
      };
    }
    throw error;
  }
}

function sendSuccessfulLogin(res, { phone, deviceId, authData, checkedAt, role = "user", masterClaims = {}, extra = {} }) {
  const safeRole = role === "admin" ? "admin" : "user";
  const tokenData = createAccessToken(phone, deviceId, safeRole, masterClaims, checkedAt, authData?.expiry);
  if (safeRole === "user") writeQuizBankCheck(res, tokenData.accessToken,
    Math.min(checkedAt + QUIZ_BANK_ALLOW_TTL_MS, tokenData.accessTokenExpiresAt), SESSION_SECRET);
  mediaAccess.issue(res, tokenData.accessToken);

  return res.status(200).json({
    success: true,
    phone,
    deviceId,
    role: safeRole,
    expiry: authData?.expiry,
    accessToken: tokenData.accessToken,
    accessTokenExpiresAt: tokenData.accessTokenExpiresAt,
    ...extra
  });
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method_not_allowed" });
  }

  if (!hasCoreConfig()) {
    return res.status(500).json({ error: "missing_server_config" });
  }

  try {
    const body = readRequestObject(req);
    const action = String(body.action || "").trim();
    const phone = normalizePhone(body.phone);
    const deviceId = String(body.deviceId || "").trim();

    if (mediaCheck.restricted() && (action !== "login" || !mediaCheck.permits(phone) ||
        body.promoCode || body.masterCode || body.adminPassword || isAdminPhone(phone))) {
      return res.status(403).json({ success: false, error: "unauthorized" });
    }
    if (!action) {
      return res.status(400).json({ success: false, error: "missing_action" });
    }

    if (!isValidPhone(phone)) {
      return res.status(400).json({ success: false, error: "bad_phone" });
    }

    if (!/^[A-Za-z0-9_-]{8,128}$/.test(deviceId)) {
      return res.status(400).json({ success: false, error: "bad_device" });
    }

    if (action === "login") {
      const userLimit = getUserLoginLimit(req, phone);
      if (userLimit.blocked) {
        res.setHeader("Retry-After", String(userLimit.retryAfter));
        return res.status(429).json({ success: false, error: "too_many_attempts" });
      }

      const adminRateLimitKey = getAdminRateLimitKey(req, phone);
      if (isAdminPhone(phone)) {
        const limit = getAdminLoginLimit(adminRateLimitKey);
        if (limit.blocked) {
          res.setHeader("Retry-After", String(limit.retryAfter));
          return res.status(429).json({ success: false, error: "too_many_attempts" });
        }
      }

      const adminPasswordCheck = validateAdminLoginPassword(phone, body.adminPassword);
      if (!adminPasswordCheck.ok) {
        if (adminPasswordCheck.admin && adminPasswordCheck.error === "admin_password_invalid") {
          recordAdminLoginFailure(adminRateLimitKey);
        }
        return res.status(adminPasswordCheck.statusCode || 200).json({
          success: false,
          error: adminPasswordCheck.error
        });
      }

      let masterClaims;
      try { masterClaims = masterAdmin.loginClaims({ code: body.masterCode, isAdmin: adminPasswordCheck.admin }); }
      catch (error) {
        if (adminPasswordCheck.admin) recordAdminLoginFailure(adminRateLimitKey);
        return res.status(error.statusCode || 401).json({ success: false, error: error.message });
      }
      const submittedPromoCode = normalizePromoCode(body.promoCode);
      const checkedAt = Date.now();
      let authData;
      let promoExtra = {};

      if (submittedPromoCode) {
        const promoLimit = getPromoAttemptLimit(req, phone);
        if (promoLimit.blocked) {
          res.setHeader("Retry-After", String(promoLimit.retryAfter));
          return res.status(429).json({ success: false, error: "too_many_attempts" });
        }

        const hostAllowed = isAllowedPromoHost(
          req.headers?.host,
          PROMO_ALLOWED_HOSTS,
          process.env.VERCEL_ENV === "production"
        );
        if (!hostAllowed) {
          return res.status(403).json({ success: false, error: "promo_host_forbidden" });
        }

        if (submittedPromoCode.length > 64) {
          recordPromoFailure(promoLimit.ipKey, phone);
          return res.status(200).json({ success: false, error: "promo_invalid" });
        }

        const promoValidation = validatePromoCode({
          submittedCode: submittedPromoCode,
          configuredCode: PROMO_CODE_5_DAYS,
          expiresAt: PROMO_CODE_5_DAYS_EXPIRES_AT
        });
        if (!promoValidation.ok) {
          if (promoValidation.error === "promo_invalid") recordPromoFailure(promoLimit.ipKey, phone);
          return res.status(200).json({
            success: false,
            error: promoValidation.error
          });
        }

        const promoCodeId = createPromoCodeId(PROMO_CODE_5_DAYS, SESSION_SECRET);
        const proof = createPromoRedeemProof({
          phone,
          deviceId,
          promoCodeId,
          promoValidUntil: promoValidation.expiresAt,
          secret: GAS_SECRET
        });
        const promoData = await callPromoAccessBackend("promo_redeem", phone, deviceId, {
          promoCodeId,
          promoValidUntil: promoValidation.expiresAt,
          ...proof
        });
        const promoError = getAuthError(promoData);

        if (isAuthSuccess(promoData)) {
          promoPhoneFailures.delete(phone);
          authData = promoData;
          promoExtra = {
            promoGranted: true,
            promoDaysUsed: Math.min(PROMO_GRANT_DAYS, Number(promoData.promoDaysUsed) || 0),
            promoRedemptions: Math.min(1, Number(promoData.promoRedemptions) || 0)
          };
        } else if (promoError === "active_access") {
          authData = await callPromoAccessBackend("login", phone, deviceId, { registerDevice: true });
          promoExtra = { promoNotice: "access_already_active" };
        } else {
          const publicPromoError = getPublicPromoRedemptionError(promoError);
          const retryable = ["temporary_error", "busy"].includes(publicPromoError);
          return res.status(200).json({
            success: false,
            error: publicPromoError,
            ...(retryable ? { retryable: true, retryAfterMs: Number(promoData?.retryAfterMs) || 900 } : {})
          });
        }
      } else {
        authData = await callAccessBackend("login", phone, deviceId, {
          registerDevice: true
        });
      }

      if (mediaCheck.restricted() && authData?.role === "admin") {
        return res.status(403).json({ success: false, error: "unauthorized" });
      }
      if (isAuthSuccess(authData)) {
        userLoginPhoneFailures.delete(phone);
        if (adminPasswordCheck.admin) adminLoginFailures.delete(adminRateLimitKey);
        return sendSuccessfulLogin(res, {
          checkedAt,
          phone,
          deviceId,
          authData,
          role: adminPasswordCheck.admin ? "admin" : "user",
          masterClaims,
          extra: {
            ...(authData.rotated ? { rotated: true } : {}),
            ...(authData.replacedDevice ? { replacedDevice: authData.replacedDevice } : {}),
            ...promoExtra
          }
        });
      }

      if (getAuthError(authData) === "otp_required") {
        // This installation has no OTP provider. Never rotate a registered
        // device automatically: an administrator must reset it explicitly.
        return res.status(403).json({ success: false, error: "device_reset_required" });
      }

      // Only learner-facing reason codes can leave the access service.
      const reason = getAuthError(authData);
      const authError = ["expired", "not_found", "device_replaced", "device_mismatch", "device_limit",
        "device_reset_required", "unauthorized", "busy", "temporary_error", "server_error",
        "service_unavailable", "auth_backend_error", "too_many_attempts"].includes(reason)
        ? reason : "unauthorized";
      if (shouldCountUserLoginFailure(authError)) {
        recordUserLoginFailure(userLimit.ipKey, phone);
      }
      return res.status(200).json({ success: false, error: authError });
    }

    if (action === "resendOtp") {
      return res.status(400).json({ success: false, error: "otp_disabled" });
    }

    if (action === "verifyOtp") {
      return res.status(400).json({ success: false, error: "otp_disabled" });
    }

    return res.status(400).json({ success: false, error: "invalid_action" });
  } catch (error) {
    const { statusCode, error: publicError } = publicApiError(error);
    if (statusCode === 503) res.setHeader("Retry-After", "5");
    return res.status(statusCode).json({ error: publicError });
  }
}
