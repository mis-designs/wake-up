import test from 'node:test';
import assert from 'node:assert/strict';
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
