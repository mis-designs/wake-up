import lessons from "../lib/lesson-playback.cjs";
import media from "../lib/media-access.cjs";
import { normalizeExplanationFigureKey, explanationFilesFromObjects } from "./quiz-explanation-availability.mjs";
import { createWorkCache } from "../lib/bounded-work-cache.mjs";
import {
  QUIZ_FIGURE_PRESENTATION_VERSION,
  QUIZ_FIT_PRESENTATION,
  TOPIC_FIGURE_PRESENTATION,
  renderNumberlessQuizFigure
} from "./quiz-figure-image.mjs";
import {
  headMagicBookObject,
  listExplanationCandidates,
  isMagicBookStorageConfigured,
  isMissingMagicBookObject,
  readMagicBookObject
} from "./magicbook-storage.mjs";

const PUBLIC_ASSETS = {
  mg_logo: {
    path: "mg_logo.png",
    contentType: "image/png"
  },
  ourproduct: {
    path: "Figure/ourproduct.jpg",
    contentType: "image/jpeg"
  },
  quiz_opt_1: {
    path: "Figure/quiz_opt_1.jpg",
    contentType: "image/jpeg"
  },
  quiz_opt_2: {
    path: "Figure/quiz_opt_2.jpg",
    contentType: "image/jpeg"
  }
};

const IMAGE_CONTENT_TYPES = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp"
};

function isSafeFilePart(value) {
  return value.length <= 120 && /^[a-zA-Z0-9._ ()-]+$/.test(value) && !value.includes("..");
}

export function normalizeExplanationFigure(value) {
  const figureKey = normalizeExplanationFigureKey(value);
  return /^fig\d+$/.test(figureKey) ? figureKey : "";
}

export function normalizeFigureAssetName(value) {
  const raw = String(value ?? "").normalize("NFKC").trim();
  if (!raw) return "";
  const clean = raw.split(/[?#]/, 1)[0].replace(/\\/g, "/");
  const basename = clean.split("/").pop() || clean;
  const match = basename.match(/^(?:fig[\s_-]*)?0*(\d+)(?:\.[a-z0-9]+)?$/i);
  return match ? `fig${Number(match[1])}` : "";
}

export function getExplanationAssetCandidates(figure, value, ext) {
  const normalizedFigure = normalizeExplanationFigure(figure);
  const normalizedValue = String(value ?? "").trim();
  const normalizedExt = String(ext || "").trim().toLowerCase();

  if (!normalizedFigure || normalizedValue !== "0" || !IMAGE_CONTENT_TYPES[normalizedExt]) return [];

  return [
    {
      path: `explanations/${normalizedFigure}.${normalizedExt}`,
      contentType: IMAGE_CONTENT_TYPES[normalizedExt]
    },
    {
      path: `explanations/${normalizedFigure}_0.${normalizedExt}`,
      contentType: IMAGE_CONTENT_TYPES[normalizedExt]
    },
    {
      path: `explanations/${normalizedFigure}_1.${normalizedExt}`,
      contentType: IMAGE_CONTENT_TYPES[normalizedExt]
    }
  ];
}

// Trial and offline-manifest fallback: one lookup per distinct, visible figure.
// The signed-in quiz normally uses its complete inventory and skips this call.
const lookups = createWorkCache({ ttlMs: 60_000, maxEntries: 512, maxPending: 32 });
async function lookupExplanation(figure) {
  const signal = AbortSignal.timeout(6500);
  try {
    const objects = await listExplanationCandidates(figure, signal);
    return explanationFilesFromObjects(objects)[figure] || null;
  } catch (error) {
    // Older read-only keys can get objects but lack ListBucket. Only a
    // confirmed permission error justifies checking individual legacy names.
    if (error?.$metadata?.httpStatusCode !== 403 && error?.message !== "incomplete_explanation_listing") throw error;
    for (const ext of ["webp", "png", "jpg", "jpeg"]) {
      for (const { path } of getExplanationAssetCandidates(figure, "0", ext)) {
        signal.throwIfAborted();
        try {
          const object = await headMagicBookObject(path, signal);
          return explanationFilesFromObjects([{ Key: path, LastModified: object.LastModified }])[figure];
        } catch (err) {
          if (!isMissingMagicBookObject(err)) throw err;
        }
      }
    }
    return null;
  }
}

function getDynamicAsset(query = {}) {
  const kind = String(query.kind || "").trim();

  if (kind === "figure") {
    const figure = normalizeFigureAssetName(query.figure);
    if (!figure || !isSafeFilePart(figure)) return null;

    return {
      // The owner maintains the numbered R2 archive, including corrected 565.
      path: `Figure/${figure}.jpg`,
      contentType: "image/png",
      figure,
      figurePresentation: query.presentation === QUIZ_FIT_PRESENTATION ? QUIZ_FIT_PRESENTATION
        : query.presentation === TOPIC_FIGURE_PRESENTATION ? TOPIC_FIGURE_PRESENTATION : QUIZ_FIGURE_PRESENTATION_VERSION
    };
  }

  if (kind === "explanation") {
    const figure = String(query.figure || "").trim();
    const value = String(query.value || "").trim();
    const ext = String(query.ext || "").trim().toLowerCase();

    if (!figure || !IMAGE_CONTENT_TYPES[ext]) return null;
    if (!isSafeFilePart(value)) return null;

    if (query.file) {
      const file = String(query.file);
      const canonical = normalizeExplanationFigure(figure);
      if (!canonical || value !== "0" || !new RegExp(`^${canonical}(?:_[01])?\\.(webp|png|jpg|jpeg)$`).test(file)) return null;
      return { path: `explanations/${file}`, contentType: IMAGE_CONTENT_TYPES[file.split('.').pop()] };
    }

    const candidates = getExplanationAssetCandidates(figure, value, ext);
    return candidates.length ? candidates : null;
  }

  return null;
}

export default async function handler(req, res) {
  media.protect(res);
  if (!media.sameApp(req)) return res.status(403).end();
  if (req.method === "POST" && req.query?.kind === "session") {
    return res.status(media.issue(res, req.headers?.authorization) ? 204 : 401).end();
  }
  const query = req.query || {};
  if (query.kind === "lesson") return lessons.stream(req, res);
  const chrome = Object.hasOwn(PUBLIC_ASSETS, query.name) && !query.kind;
  // Three illustrations used by the sign-in screen have no paid material.
  const login = query.kind === "figure" && query.login === "1" &&
    query.presentation === "numberless-v2" && ["fig40", "fig41", "fig218"].includes(query.figure) &&
    req.headers?.["sec-fetch-site"] === "same-origin" && req.headers?.["sec-fetch-dest"] === "image";
  const grant = media.allowed(req);
  if (!chrome && !login && !grant) return res.status(401).end();
  const imageCache = `private, max-age=${grant?.maxAge ?? 60}, must-revalidate`;

  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ error: "method_not_allowed" });
  }

  if (!isMagicBookStorageConfigured()) {
    return res.status(500).json({ error: "missing_server_config" });
  }

  if (req.query?.kind === "explanationLookup") {
    const figure = req.query.figure;
    if (req.method !== "GET" || typeof figure !== "string" || !/^fig[1-9]\d{0,8}$/.test(figure)) {
      return res.status(400).json({ error: "invalid_figure" });
    }
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    try {
      const file = await lookups.run(figure, () => lookupExplanation(figure));
      res.setHeader("Cache-Control", "private, no-store");
      return res.status(200).json({ figure, file });
    } catch {
      res.setHeader("Cache-Control", "no-store");
      return res.status(503).json({ error: "service_unavailable" });
    }
  }

  const name = String(req.query?.name || "").trim();
  const asset = chrome ? PUBLIC_ASSETS[name] : getDynamicAsset(req.query);

  if (!asset) {
    return res.status(404).json({ error: "not_found" });
  }

  try {
    const candidates = Array.isArray(asset) ? asset : [asset];
    let selectedAsset = null;
    let selectedObject = null;

    for (const candidate of candidates) {
      try {
        selectedObject = req.method === "HEAD"
          ? await headMagicBookObject(candidate.path)
          : await readMagicBookObject(candidate.path);
        selectedAsset = candidate;
        break;
      } catch (error) {
        if (!isMissingMagicBookObject(error)) throw error;
      }
    }

    if (!selectedObject || !selectedAsset) {
      res.setHeader("Cache-Control", "private, no-store");
      return res.status(404).json({ error: "not_found" });
    }

    if (req.method === "HEAD") {
      res.setHeader("Cache-Control", imageCache);
      return res.status(204).end();
    }

    const responseBuffer = selectedAsset.figurePresentation
      ? await renderNumberlessQuizFigure(selectedObject.buffer, { figure: selectedAsset.figure, presentation: selectedAsset.figurePresentation })
      : selectedObject.buffer;

    res.setHeader("Content-Type", selectedAsset.contentType);
    res.setHeader("Cache-Control", imageCache);
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Robots-Tag", "noindex, noimageindex");
    return res.send(responseBuffer);
  } catch (err) {
    return res.status(500).json({ error: "server_error" });
  }
}
