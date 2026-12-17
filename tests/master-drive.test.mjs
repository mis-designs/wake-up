import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const file = name => readFileSync(new URL('../' + name, import.meta.url));
test('Master preview uses the approved left-hand-drive cabin and green-car panorama', () => {
  const css = file('master-drive.css').toString();
  for (const [image, digest] of [
    ['driver-interior-v2.webp', '6fd16e6c2f54198807bad7f5f7fb3c97b2b2d9856d65c92a85fb1925282e9f24'],
    ['driver-landscape-v2.webp', '2d275f3f31f4a298ac8fc3d11816eee2bcfbd89056f2cf8d4404bc0f0d0607ec']
  ]) {
    assert.ok(css.includes('/assets/' + image));
    assert.equal(createHash('sha256').update(file('assets/' + image)).digest('hex'), digest);
  }
  assert.match(css, /#home .driver-photo\s*\{[^}]*var\(--drive-sky\)/);
  assert.match(css, /background-image:var\(--light\),var\(--landscape\)/);
});

test('Ordinary page loads and offline setup never preload the preview', () => {
  for (const path of ['index.html', 'quiz.html', 'quizbank.html', 'study-quiz.html', 'service-worker.js']) {
    assert.doesNotMatch(file(path).toString(), /master-drive\.|driver-(?:interior|landscape)-v2\.webp/);
  }
});
