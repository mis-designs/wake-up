import sharp from "sharp";
import { createHash } from "node:crypto";
import { createWorkCache } from "../lib/bounded-work-cache.mjs";

const MAX_INPUT_PIXELS = 50_000_000;
export const QUIZ_FIGURE_PRESENTATION_VERSION = "numberless-v2";
// Cache only the identical public image transform, never book pages or access data.
// Byte-based keys also invalidate immediately when an uploaded source changes.
const figureRenderCache = createWorkCache({
  maxEntries: 16, maxBytes: 8 * 1024 * 1024, ttlMs: 5 * 60_000,
  maxPending: 16, sizeOf: value => value.byteLength
});

// This is a search window, never a painted rectangle. Only isolated, neutral
// digit-sized components on the top label line can be removed. A component
// touching the search boundary or containing sign colours is preserved.
function numberRegions(data, width, height, expectedDigits) {
  const scanWidth = Math.ceil(width * 0.24);
  const scanHeight = Math.ceil(height * 0.20);
  const labels = new Int32Array(scanWidth * scanHeight);
  const queue = new Int32Array(labels.length);
  const candidates = [];
  const isInk = index => {
    const offset = (Math.floor(index / scanWidth) * width + index % scanWidth) * 3;
    return Math.min(data[offset], data[offset + 1], data[offset + 2]) < 245;
  };
  let label = 0;
  for (let seed = 0; seed < labels.length; seed += 1) {
    if (labels[seed] || !isInk(seed)) continue;
    label += 1;
    labels[seed] = label;
    let head = 0, tail = 1;
    queue[0] = seed;
    let left = scanWidth, right = 0, top = scanHeight, bottom = 0;
    let neutral = true, dark = false;
    while (head < tail) {
      const index = queue[head++];
      const x = index % scanWidth, y = Math.floor(index / scanWidth);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      const offset = (y * width + x) * 3;
      const min = Math.min(data[offset], data[offset + 1], data[offset + 2]);
      const max = Math.max(data[offset], data[offset + 1], data[offset + 2]);
      if (max - min > 24) neutral = false;
      if (max < 100) dark = true;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= scanWidth || ny >= scanHeight) continue;
          const next = ny * scanWidth + nx;
          if (labels[next] || !isInk(next)) continue;
          labels[next] = label;
          queue[tail++] = next;
        }
      }
    }
    const w = right - left + 1, h = bottom - top + 1;
    if (neutral && dark && right < scanWidth - 1 && bottom < scanHeight - 1
      && top <= height * 0.10 && left <= width * 0.18
      && h >= height * 0.025 && h <= height * 0.12
      && w >= width * 0.005 && w <= width * 0.08 * (expectedDigits || 1)
      && w / h >= 0.12 && w / h <= (expectedDigits || 1) * 1.1) {
      // At small source resolutions, antialiasing may join adjacent digits.
      const digits = Math.max(1, Math.round(w / h / 0.7));
      candidates.push({ label, left, right, top, bottom, digits });
    }
  }
  if (!candidates.length) return [];
  candidates.sort((a, b) => a.top - b.top || a.left - b.left);
  const first = candidates[0];
  const lineHeight = first.bottom - first.top + 1;
  const line = candidates.filter(item => Math.abs(item.top - first.top) <= lineHeight * 0.2
    && Math.abs(item.bottom - first.bottom) <= lineHeight * 0.2).sort((a, b) => a.left - b.left);
  const detectedDigits = line.reduce((sum, item) => sum + item.digits, 0);
  if (detectedDigits > 3 || (expectedDigits && detectedDigits !== expectedDigits)) return [];
  for (let i = 1; i < line.length; i += 1) {
    if (line[i].left - line[i - 1].right > lineHeight * 0.6) return [];
  }
  const padding = Math.max(1, Math.round(height / 600));
  const selected = new Set(line.map(item => item.label));
  const regions = line.map(item => ({
    left: Math.max(0, item.left - padding), right: Math.min(scanWidth - 1, item.right + padding),
    top: Math.max(0, item.top - padding), bottom: Math.min(scanHeight - 1, item.bottom + padding)
  }));
  for (const region of regions) {
    for (let y = region.top; y <= region.bottom; y += 1) {
      for (let x = region.left; x <= region.right; x += 1) {
        const other = labels[y * scanWidth + x];
        if (other && !selected.has(other)) {
          const offset = (y * width + x) * 3;
          const min = Math.min(data[offset], data[offset + 1], data[offset + 2]);
          const max = Math.max(data[offset], data[offset + 1], data[offset + 2]);
          // Light neutral JPEG ringing inside a digit box is not another
          // drawing. Dark or coloured neighbouring ink still blocks removal.
          if (min < 200 || max - min > 24) return [];
        }
      }
    }
  }
  return regions;
}

export const TOPIC_FIGURE_PRESENTATION = "topic-cutout-v1";

// Remove only light paper connected to an outer edge. Enclosed white arrows, symbols
// and sign interiors retain their original colour. Bound the fill queue to thumbnail size.
async function topicCutout(rgb, info) {
  const {data, info: thumb} = await sharp(rgb, {raw: info})
    .resize({width: 384, height: 384, fit: "inside", withoutEnlargement: true})
    .ensureAlpha().raw().toBuffer({resolveWithObject: true});
  const {width, height} = thumb;
  const queue = new Uint32Array(width * height);
  let head = 0, tail = 0;
  function clearPaper(i) {
    const k = i * 4;
    if (data[k + 3] && Math.min(data[k], data[k + 1], data[k + 2]) >= 238) {
      data[k + 3] = 0;
      queue[tail++] = i;
    }
  }
  for (let x = 0; x < width; x++) {
    clearPaper(x);
    clearPaper((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    clearPaper(y * width);
    clearPaper(y * width + width - 1);
  }
  while (head < tail) {
    const i = queue[head++], x = i % width;
    if (x > 0) clearPaper(i - 1);
    if (x + 1 < width) clearPaper(i + 1);
    if (i >= width) clearPaper(i - width);
    if (i + width < queue.length) clearPaper(i + width);
  }
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!data[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  const image = sharp(data, {raw: thumb});
  if (right >= left) image.extract({left, top, width: right - left + 1, height: bottom - top + 1});
  return image.png().toBuffer();
}

export async function renderNumberlessQuizFigure(input, { figure = "", presentation = QUIZ_FIGURE_PRESENTATION_VERSION } = {}) {
  const digest = createHash("sha256").update(input).digest("hex");
  const key = JSON.stringify([presentation, String(figure), digest]);
  return figureRenderCache.run(key, () => transformNumberlessQuizFigure(input, figure, presentation));
}

async function transformNumberlessQuizFigure(input, figure, presentation) {
  const image = sharp(input, { failOn: "error", limitInputPixels: MAX_INPUT_PIXELS }).autoOrient();
  const metadata = await image.metadata();
  if (!metadata.width || !metadata.height || !["jpeg", "png"].includes(metadata.format)) {
    const error = new Error("invalid_quiz_figure_image");
    error.statusCode = 500;
    throw error;
  }
  const { data, info } = await image.flatten({ background: "#ffffff" }).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const digits = String(figure).match(/^fig(\d{1,3})$/)?.[1].length;
  const regions = numberRegions(data, info.width, info.height, digits);
  for (const region of regions) {
    for (let y = region.top; y <= region.bottom; y += 1) {
      data.fill(255, (y * info.width + region.left) * 3, (y * info.width + region.right + 1) * 3);
    }
  }
  if (presentation === TOPIC_FIGURE_PRESENTATION) return topicCutout(data, info);
  // Lossless output preserves every decoded source pixel outside the digits.
  // If the label cannot be separated confidently, preserve the whole figure.
  return sharp(data, { raw: info }).png().toBuffer();
}
