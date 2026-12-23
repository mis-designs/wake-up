// Usage: node scripts/build-quiz-feedback.mjs <folder with corretto.gif and sbagliato.gif>
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

const folder = process.argv[2];
if (!folder) throw new Error('Specify the folder containing the two original GIFs.');
for (const name of ['corretto', 'sbagliato']) {
  const gif = sharp(join(folder, name + '.gif'), {animated:true});
  const info = await gif.metadata();
  if (!info.delay?.length || info.width !== info.pageHeight) throw new Error('Expected a square animated GIF');
  // The white field protects the white artwork. The round matte is applied in CSS.
  const bytes = await gif.resize({width:108}).webp({quality:86,loop:1,effort:5}).toBuffer();
  const encoded = await sharp(bytes, {animated:true}).metadata();
  const duration = meta => meta.delay.reduce((sum, ms) => sum + ms, 0);
  if (encoded.loop !== 1 || duration(encoded) !== duration(info)) throw new Error('Unexpected playback timing');
  const revision = createHash('sha256').update(bytes).digest('hex').slice(0,12);
  await writeFile(new URL('../icons/' + name + '.webp', import.meta.url), bytes);
  console.log('/icons/' + name + '.webp?v=' + revision, bytes.length, encoded.pages, duration(encoded));
}
