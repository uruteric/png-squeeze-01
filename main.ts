// png-squeeze-01 entry. Beats the house baseline (fixed-paeth: RGBA only, fixed Paeth filter, zlib 9) by taking the
// kit screen's colour-type reduction (palette / grey / RGB / tRNS key) and per-row filter search, then writing the
// winning filtered data with zlib at level 9 (the scale screens at level 6), the smaller of two strategies kept.
// Pure Node: node:zlib's deflate, no install. Deterministic: no clock, no env read beyond the I/O dirs.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { constants, deflateSync } from 'node:zlib';
import { decodePng } from './png.mjs';
import { formsOf, filtered, pngOfForm } from './scale.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Two zlib settings to keep the smaller of; both level 9. Filtered data favours Z_FILTERED on many rows.
const SETTINGS = [
  { level: 9, memLevel: 9, strategy: constants.Z_DEFAULT_STRATEGY },
  { level: 9, memLevel: 9, strategy: constants.Z_FILTERED },
];

const chunkBytes = (form) => (form.plte === null ? 0 : 12 + form.plte.length) + (form.trns === null ? 0 : 12 + form.trns.length);

function squeeze(rgba, width, height) {
  let best = null;
  for (const form of formsOf(rgba)) {
    for (const choice of form.filters) {
      // Skip the per-row brute-force filter search: ~11 s more over the set for ~0.3% more score, too thin against
      // the 60 s one-CPU wall. The minimum-sum and fewest-pairs heuristics the kit screen offers stay.
      if (choice === 'brute') continue;
      const data = filtered(form.samples, width, height, form.bpp, choice);
      for (const opt of SETTINGS) {
        const zlib = deflateSync(data, opt);
        const bytes = zlib.length + chunkBytes(form);
        if (best === null || bytes < best.bytes) best = { form, idat: new Uint8Array(zlib.buffer, zlib.byteOffset, zlib.length), bytes };
      }
    }
  }
  return pngOfForm(width, height, best.form, best.idat);
}

for (const id of readdirSync(I).sort()) {
  const dec = decodePng(new Uint8Array(readFileSync(join(I, id, 'image.png'))));
  if (!dec.ok) throw new Error(`${id}/image.png: ${dec.why}`);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'image.png'), squeeze(dec.rgba, dec.width, dec.height));
}
