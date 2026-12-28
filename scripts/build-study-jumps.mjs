// Keep the owner's PNGs intact. Only the alpha channel defines the artwork.
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import sharp from 'sharp';

const root = new URL('../', import.meta.url);
const player = new URL('study-media.mjs', root);
let code = await readFile(player, 'utf8');
for (const name of ['10_second_back', '10_second_forward']) {
  const png = await readFile(new URL('icons/' + name + '.png', root));
  const version = createHash('sha256').update(png).digest('hex').slice(0, 12);
  const size = 108; // 36 CSS pixels at 3x
  const alpha = await sharp(png).resize(size, size).extractChannel('alpha').raw().toBuffer();
  const icon = await sharp({create:{width:size, height:size, channels:3, background:'#103e36'}})
    .joinChannel(alpha, {raw:{width:size, height:size, channels:1}})
    .webp({lossless:true}).toBuffer();
  await writeFile(new URL('icons/' + name + '.webp', root), icon);
  code = code.replace(new RegExp(name + '\\.webp\\?v=[a-f0-9]+'), name + '.webp?v=' + version);
}
await writeFile(player, code);
