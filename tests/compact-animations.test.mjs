import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import sharp from "sharp";

const read = name => readFile(new URL("../" + name, import.meta.url));
test("compact artwork preserves animation duration, transparency, looping and the transfer budget", async () => {
  const config = JSON.parse(await read("vercel.json"));
  const route = config.headers.find(r => r.source === "/icons/compact-v1/:file*");
  assert.match(route.headers.find(h => h.key === "Cache-Control").value, /immutable/);
  for (const name of ["loading_headlight","loading_backup","no-internet","mix_quiz","multi_quiz","quiz_capitolo"]) {
    const source = await read("icons/" + name + ".gif");
    const lite = await read("icons/compact-v1/" + name + ".webp");
    const [original, result] = await Promise.all([source, lite].map(buf => sharp(buf, {animated:true}).metadata()));
    assert.equal(result.format, "webp");
    assert.equal(result.width, result.pageHeight);
    assert.ok(result.pages >= 50 && result.hasAlpha);
    assert.equal(result.loop, original.loop);
    const duration = m => m.delay.reduce((a,b) => a+b, 0);
    assert.equal(duration(result), duration(original), name);
    assert.ok(lite.length < source.length * 0.21, name);
  }
});

test("quiz results use small H.264 clips on demand with their audio and a fast start", async () => {
  const script = String(await read("quiz.js"));
  const worker = String(await read("service-worker.js"));
  for (const [file,original] of [["pass","pial_vhai applauso"],["fail","delusione"]]) {
    const url = "assets/videos/results-v1/" + file + ".mp4";
    assert.ok(script.includes(url) && !worker.includes(url));
    const clip = await read(url);
    assert.ok(clip.length < (await read("assets/videos/" + original + ".mp4")).length * 0.1);
    assert.ok(clip.includes("avc1") && clip.includes("mp4a"));
    assert.ok(clip.indexOf("moov") > 0 && clip.indexOf("moov") < clip.indexOf("mdat"));
  }
});
