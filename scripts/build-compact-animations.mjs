// Re-encode the supplied animations once, offline. Keep the masters for future
// exports. A new export needs its own directory version for immutable caching.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const icons = new URL("../icons/", import.meta.url);
const output = new URL("compact-v1/", icons);
await mkdir(output, { recursive: true });
for (const [name, size] of Object.entries({
  loading_backup: 136, loading_headlight: 224, "no-internet": 276,
  mix_quiz: 160, quiz_capitolo: 160, multi_quiz: 160
})) {
  const source = await readFile(new URL(name + ".gif", icons));
  const image = sharp(source, { animated: true });
  const original = await image.metadata();
  // Pair adjacent 20 ms frames. Keep pauses and the exact loop duration.
  const rgba = await image.resize(size).ensureAlpha().raw().toBuffer();
  const stride = size * size * 4, frames = [], delay = [];
  for (let i = 0; i < original.pages; i++) {
    frames.push(rgba.subarray(i * stride, (i + 1) * stride));
    const pair = original.delay[i] === 20 && original.delay[i + 1] === 20;
    delay.push(pair ? 40 : original.delay[i]);
    if (pair) i++;
  }
  const raw = { width: size, pageHeight: size, height: size * frames.length, channels: 4 };
  const bytes = await sharp(Buffer.concat(frames), { raw })
    .webp({ quality: 82, effort: 5, alphaQuality: 90, loop: original.loop, delay })
    .toBuffer();
  const result = await sharp(bytes, { animated: true }).metadata();
  const duration = m => m.delay.reduce((a, b) => a + b, 0);
  if (result.loop !== original.loop || duration(result) !== duration(original) ||
      result.width !== size || result.pageHeight !== size || bytes.length >= source.length)
    throw new Error("Check animation before shipping: " + name);
  await writeFile(new URL(name + ".webp", output), bytes);
  console.log(name, source.length, "->", bytes.length, "bytes", result.pages, "frames");
}
