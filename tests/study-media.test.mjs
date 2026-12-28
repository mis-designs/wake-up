import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { formatFilmTime, jumpSeconds } from '../study-media.mjs';

test('Il timer usa solo minuti e secondi anche per gli spezzoni brevi', () => {
  for (const [seconds, label] of [
    [NaN, '0:00'], [0, '0:00'], [3.5, '0:03'], [7, '0:07'], [9.99, '0:09'],
    [59.99, '0:59'], [60, '1:00'], [153.17, '2:33'], [3601.4, '60:01']
  ]) assert.equal(formatFilmTime(seconds), label);
});

test('Un estratto breve o di durata ignota non mostra i salti', () => {
  for (const duration of [NaN, Infinity, 0, 1.466, 7, 9.999]) {
    assert.equal(jumpSeconds(duration), 0);
  }
});

test('I salti si adattano alla durata dello spezzone riprodotto', () => {
  for (const [duration, step] of [[10, 5], [19.9, 5], [20, 10], [38.1, 10], [153, 10]]) {
    assert.equal(jumpSeconds(duration), step);
    assert.ok(step <= duration / 2);
  }
});

test('Lo stesso lettore si apre sui quiz e sui cartelli anche senza il ruolo admin', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const figures = read('figure-video-player.js');
  const quizzes = read('quiz-video.js');
  assert.match(figures, /const enhanced = !options\.allBooks;/);
  assert.match(quizzes, /const enhancedPlayer = !binding\.options\.theoryVideo;/);
  for (const code of [figures, quizzes, read('magic-reels.mjs')]) {
    assert.ok(code.includes('study-media.mjs?v=3'));
  }
  const worker = read('service-worker.js');
  for (const file of ['index.html', 'quiz.html', 'quizbank.html', 'study-quiz.html']) {
    const page = read(file);
    for (const src of ['figure-video-player.js?v=11-jumps', 'quiz-video.js?v=26-jumps']) {
      assert.ok(page.includes(src) && worker.includes(src), file + ' ' + src);
    }
  }
});

test('Le due frecce da 10 secondi conservano direzione e trasparenza delle PNG originali', async () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url));
  const code = read('study-media.mjs').toString('utf8');
  for (const [key, direction] of [['back', 'back'], ['skip', 'forward']]) {
    const path = 'icons/10_second_' + direction;
    const png = read(path + '.png');
    const version = createHash('sha256').update(png).digest('hex').slice(0, 12);
    assert.ok(code.includes(`${key}: '/${path}.webp?v=${version}'`));
    const alpha = await sharp(png).resize(108, 108).extractChannel('alpha').raw().toBuffer();
    const actual = await sharp(read(path + '.webp')).extractChannel('alpha').raw().toBuffer();
    assert.ok(actual.equals(alpha), 'Rigenera le icone con node scripts/build-study-jumps.mjs');
  }
});
