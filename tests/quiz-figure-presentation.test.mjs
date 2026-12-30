import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import sharp from "sharp";
import { QUIZ_FIGURE_PRESENTATION_VERSION, QUIZ_FIT_PRESENTATION, renderNumberlessQuizFigure } from "../api/quiz-figure-image.mjs";

const source = path => readFileSync(new URL(path, import.meta.url), "utf8");
const pixels = input => sharp(input).flatten({ background: "white" }).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
const fixtures = [
  { id: 40, label: [48, 40, 106, 84] },
  { id: 698, label: [10, 12, 100, 59] },
  { id: 552, label: [48, 40, 131, 84] },
  { id: 704, label: [50, 60, 395, 225] }
];

test("identical concurrent and repeated figure transforms reuse bytes; source or figure changes do not", async () => {
  const original = readFileSync(new URL("fixtures/quiz-figures/fig40.jpg", import.meta.url));
  const [first, concurrent] = await Promise.all([
    renderNumberlessQuizFigure(original, { figure: "fig40" }),
    renderNumberlessQuizFigure(Buffer.from(original), { figure: "fig40" })
  ]);
  assert.equal(first, concurrent, "single-flight shares the actual rendered buffer");
  assert.equal(await renderNumberlessQuizFigure(original, { figure: "fig40" }), first);
  const changedSource = await sharp(original).resize({ width: 321 }).png().toBuffer();
  const changed = await renderNumberlessQuizFigure(changedSource, { figure: "fig40" });
  assert.notEqual(changed, first);
  assert.equal((await sharp(changed).metadata()).width, 321);
  assert.notEqual(await renderNumberlessQuizFigure(original, { figure: "fig698" }), first);
});

for (const { id, label } of fixtures) {
  test(`real figure ${id}: remove the number and preserve every pixel of the drawing`, async () => {
    const original = readFileSync(new URL(`fixtures/quiz-figures/fig${id}.jpg`, import.meta.url));
    const input = await pixels(original);
    const output = await renderNumberlessQuizFigure(original, { figure: `fig${id}` });
    const result = await pixels(output);
    assert.equal((await sharp(output).metadata()).format, "png");
    assert.equal(result.info.width, input.info.width);
    assert.equal(result.info.height, input.info.height);
    let removedInk = 0;
    for (let y = 0; y < input.info.height; y += 1) {
      for (let x = 0; x < input.info.width; x += 1) {
        const offset = (y * input.info.width + x) * 3;
        const inside = x >= label[0] && y >= label[1] && x <= label[2] && y <= label[3];
        for (let c = 0; c < 3; c += 1) {
          if (inside) {
            assert.ok(result.data[offset + c] >= 200, `number remains at ${x},${y}`);
            if (input.data[offset + c] < 100) removedInk += 1;
          } else if (result.data[offset + c] !== input.data[offset + c]) {
            assert.fail(`drawing changed at ${x},${y}`);
          }
        }
      }
    }
    assert.ok(removedInk > 100);
  });
}

test("desktop signs match the All Books bounds without changing drawing pixels or the normal image", async () => {
  for (const [id, left, top, width, height] of [
    [40,127,61,546,478], [698,177,106,446,388], [552,100,118,595,364], [704,859,586,1484,1228]
  ]) {
    const raw = readFileSync(new URL(`fixtures/quiz-figures/fig${id}.jpg`, import.meta.url));
    const figure = 'fig' + id;
    const normal = await renderNumberlessQuizFigure(raw, { figure });
    const options = { figure, presentation: QUIZ_FIT_PRESENTATION };
    const fit = await renderNumberlessQuizFigure(raw, options);
    const expected = await sharp(normal).extract({left, top, width, height}).raw().toBuffer();
    assert.ok(expected.equals((await pixels(fit)).data), figure);
    assert.equal(await renderNumberlessQuizFigure(raw, options), fit);
    assert.equal(await renderNumberlessQuizFigure(raw, { figure }), normal);
  }
});

test("all_12_143 labels H and S on the reviewed 602 only, before fitting or cutting out", async () => {
  const original = readFileSync(new URL("fixtures/quiz-figures/fig602.jpg", import.meta.url));
  const render = (figure, presentation, input = original) => renderNumberlessQuizFigure(input, { figure, presentation });
  // Coordinates in each output, including the thumbnail's resampling fringe.
  for (const [presentation, boxes] of [
    [QUIZ_FIGURE_PRESENTATION_VERSION, [[632,296,668,340], [400,467,436,513]]],
    [QUIZ_FIT_PRESENTATION, [[618,234,654,278], [386,405,422,451]]],
    ["topic-cutout-v1", [[280,93,304,122], [168,176,193,205]]]
  ]) {
    // Same drawing with an unrelated key gives a control with only the catalogue number removed.
    const before = await pixels(await render("fig603", presentation));
    const { data, info } = await pixels(await render("fig602", presentation));
    assert.deepEqual(info, before.info);
    const { width } = info;
    const ink = [0, 0];
    for (let i = 0; i < data.length; i += 3) {
      if (data[i] === before.data[i] && data[i+1] === before.data[i+1] && data[i+2] === before.data[i+2]) continue;
      const x = (i / 3) % width, y = Math.floor(i / 3 / width);
      const label = boxes.findIndex(([l,t,r,b]) => x >= l && x < r && y >= t && y < b);
      assert.ok(label >= 0, "roads, vehicles, arrows and signs must not change in " + presentation);
      if (data[i] < 80) ink[label]++;
    }
    assert.ok(ink.every(count => count > 110), "both letters remain visible in " + presentation);
  }
  const replacement = await sharp(original).png().toBuffer();
  assert.deepEqual(await render("fig602", undefined, replacement), await render("fig603", undefined, replacement));
});

test("the reviewed roundabout pair adds A and B in the right margin only", async () => {
  const original = readFileSync(new URL("fixtures/quiz-figures/fig971.jpg", import.meta.url));
  const plain = await renderNumberlessQuizFigure(original, { figure: "fig972" });
  const rendered = await renderNumberlessQuizFigure(original, { figure: "fig971" });
  const fitted = await renderNumberlessQuizFigure(original, { figure: "fig971", presentation: QUIZ_FIT_PRESENTATION });
  const fit = await pixels(fitted);
  assert.deepEqual([fit.info.width, fit.info.height], [406, 602]);
  const drawing = await sharp(rendered).removeAlpha().extract({ left:235, top:0, width:406, height:600 }).raw().toBuffer();
  assert.ok(drawing.equals(fit.data.subarray(406*3, 601*406*3)));
  assert.equal(await renderNumberlessQuizFigure(original, { figure: "fig971" }), rendered);
  const { data: before } = await pixels(plain);
  const { data: after, info } = await pixels(rendered);
  assert.deepEqual([info.width, info.height], [800, 600]);
  const ink = [0, 0];
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 3;
      if (before[i] === after[i] && before[i+1] === after[i+1] && before[i+2] === after[i+2]) continue;
      const label = y >= 140 && y < 186 ? 0 : y >= 431 && y < 477 ? 1 : -1;
      assert.ok(label >= 0 && x >= 570 && x < 625, "only lettering may change");
      assert.ok(before[i] > 245, "the letters must be on blank paper");
      if (after[i] < 80) ink[label]++;
    }
  }
  assert.ok(ink.every(count => count > 450));
  const red = (x, y) => after[(y * info.width + x) * 3];
  assert.ok(red(577, 182) < 80 && red(597, 182) > 245, "A has two feet");
  assert.ok(red(582, 453) < 80 && red(601, 453) < 80, "B has a stem and middle bar");
  const thumb = await renderNumberlessQuizFigure(original, { figure: "fig971", presentation: "topic-cutout-v1" });
  const {data, info: size} = await pixels(thumb);
  for (const y of [74, 213]) {
    const rightMargin = (y * size.width + size.width - 22) * 3;
    assert.ok(data.subarray(rightMargin, rightMargin + 66).some(c => c < 80));
  }
  // Even a same-size replacement carrying its own letters must stay untouched.
  const replacement = await sharp(plain).png().toBuffer();
  const result = await renderNumberlessQuizFigure(replacement, { figure: "fig971" });
  assert.deepEqual((await pixels(result)).data, before);
});

test("the reported yield sign keeps its upper-left corner at alternate source sizes", async () => {
  const original = readFileSync(new URL("fixtures/quiz-figures/fig40.jpg", import.meta.url));
  for (const width of [320, 375, 1600]) {
    const input = await sharp(original).resize({ width }).png().toBuffer();
    const output = await renderNumberlessQuizFigure(input, { figure: "fig40" });
    const before = await pixels(input), after = await pixels(output);
    const corner = { left: Math.round(width * 0.18), top: Math.round(before.info.height * 0.13), width: Math.round(width * 0.15), height: Math.round(before.info.height * 0.15) };
    assert.deepEqual(await sharp(output).extract(corner).raw().toBuffer(), await sharp(input).extract(corner).raw().toBuffer());
    const number = (Math.round(before.info.height * 0.10) * width + Math.round(width * 0.08)) * 3;
    assert.ok(after.data[number] >= 245);
  }
});

test("unlabelled coloured and black drawings in the old cover area are preserved", async () => {
  for (const fill of ["#ed1b2f", "#000000"]) {
    const input = await sharp(Buffer.from(`<svg width="800" height="600"><rect width="800" height="600" fill="white"/><path d="M20 20 H600 L310 500 Z" fill="none" stroke="${fill}" stroke-width="20"/></svg>`)).png().toBuffer();
    const output = await renderNumberlessQuizFigure(input, { figure: "fig40" });
    assert.deepEqual((await pixels(output)).data, (await pixels(input)).data);
  }
});

test("uncertain label detection preserves the figure instead of using a fallback rectangle", async () => {
  const input = readFileSync(new URL("fixtures/quiz-figures/fig40.jpg", import.meta.url));
  const output = await renderNumberlessQuizFigure(input, { figure: "fig698" });
  assert.deepEqual((await pixels(output)).data, (await pixels(input)).data);
});

test("figure delivery stays in the shared API and returns the correct lossless media type", async () => {
  assert.equal(QUIZ_FIGURE_PRESENTATION_VERSION, "numberless-v2");
  await assert.rejects(renderNumberlessQuizFigure(Buffer.from("not-an-image")));
  const api = source("../api/asset.js");
  assert.ok(api.includes("query.presentation === QUIZ_FIT_PRESENTATION ? QUIZ_FIT_PRESENTATION"));
  assert.ok(api.includes("query.presentation === TOPIC_FIGURE_PRESENTATION ? TOPIC_FIGURE_PRESENTATION : QUIZ_FIGURE_PRESENTATION_VERSION"));
  assert.ok(api.includes("renderNumberlessQuizFigure(selectedObject.buffer, { figure: selectedAsset.figure, presentation: selectedAsset.figurePresentation })"));
  assert.match(api, /`Figure\/\$\{figure\}\.jpg`,\s*contentType: "image\/png"/u);
});

test("the live reader fits single figures on phones and desktop while review keeps the full frame", () => {
  const quiz = source("../quiz.js");
  const helpers = quiz.slice(quiz.indexOf("function buildAssetUrl("), quiz.indexOf("function loadQuizBankFigure("));
  for (const desktop of [true, false]) {
    const window = { matchMedia: query => {
      assert.equal(query, "(min-width: 768px) and (min-height: 481px)");
      return { matches: desktop };
    }};
    const build = runInNewContext(helpers + "\nbuildFigureImageUrl", {
      ASSET_API: "/api/asset", QUIZ_FIGURE_PRESENTATION: QUIZ_FIGURE_PRESENTATION_VERSION,
      getNormalizedFigureKey: ({figure}) => "fig" + figure, window, URLSearchParams
    });
    const full = "/api/asset?kind=figure&figure=40&presentation=numberless-v2";
    assert.equal(build("40"), full.replace("numberless-v2", "quiz-fit-v1"));
    assert.equal(build("40", QUIZ_FIGURE_PRESENTATION_VERSION), full);
    assert.equal(new URLSearchParams(build("602").split("?")[1]).get("labels"), "hs1");
    assert.equal(new URLSearchParams(build("971").split("?")[1]).get("labels"), "ab1");
  }
  const live = source("../quiz-live.css");
  assert.match(live, /height: clamp\(114px, 25dvh - 34px, 170px\)/);
  assert.match(live, /#figure-wrap:not\(\.hidden, \.figure-pair\)\) \{[^}]*clamp\(96px, 29vw, 128px\)/);
  assert.match(quiz, /img\.id === "figure" \? LIVE_FIGURE_PRESENTATION : QUIZ_FIGURE_PRESENTATION/);
});

test("the chapter list and study cards refresh the reviewed 602 in all stored formats", () => {
  const study = source("../study-quiz.js");
  const scope = {window:{}, URLSearchParams};
  runInNewContext(source("../quiz-audio-identity.js"), scope);
  const assetUrl = runInNewContext(study.slice(study.indexOf("function assetUrl("), study.indexOf("function actionButton(")) + "\nassetUrl", scope);
  for (const id of ["fig602", "602", "/img_sign/602.png"]) {
    for (const presentation of [QUIZ_FIGURE_PRESENTATION_VERSION, "topic-cutout-v1"]) {
      const url = new URL(assetUrl(id, presentation), "https://study.local");
      assert.equal(url.searchParams.get("labels"), "hs1");
      assert.equal(url.searchParams.get("presentation"), presentation);
      assert.equal(url.searchParams.get("figure"), id);
    }
  }
  assert.ok(!assetUrl("fig601").includes("labels="));
});

test("every figure consumer bypasses cached rectangular covers", () => {
  assert.ok(source("../study-quiz.js").includes('function assetUrl(figure, presentation = "numberless-v2")'));
  for (const path of ["../quiz.js", "../src/learning-insights.js", "../aggiungi-spiegazioni.js"]) {
    if (path !== "../quiz.js") assert.match(source(path), /kind:\s*"figure"[\s\S]{0,180}presentation:\s*"numberless-v2"/u, path);
    assert.doesNotMatch(source(path), /numberless-v1/u);
  }
  assert.doesNotMatch(source("../study-quiz.css"), /\.study-figure-frame::after/u);
});

test("topic thumbnails remove exterior paper and preserve the enclosed white inside a sign", async () => {
  const original = readFileSync(new URL("fixtures/quiz-figures/fig40.jpg", import.meta.url));
  const options = {figure: "fig40", presentation: "topic-cutout-v1"};
  const rendered = await renderNumberlessQuizFigure(original, options);
  assert.equal(await renderNumberlessQuizFigure(original, options), rendered);
  const {data, info} = await sharp(rendered).raw().toBuffer({resolveWithObject: true});
  assert.equal(info.channels, 4);
  assert.ok(info.width <= 384 && info.height <= 384);
  assert.equal(data.at(-1), 0);
  const center = 4 * (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2));
  assert.equal(data[center + 3], 255);
  assert.ok(Math.min(...data.subarray(center, center + 3)) >= 250);
});
