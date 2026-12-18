import assert from 'node:assert/strict';
import { getGarmentPattern, zoneColorOf } from '../uvPattern.js';
import { MODELS } from '../models.js';
import { buildDieline } from '../dieline.js';
import { buildBlueprintSvg } from '../printExport.js';

for (const id of ['tshirt', 'polo', 'kemeja', 'kemeja-lapangan', 'hoodie']) {
  const m = MODELS.find((x) => x.id === id);
  const pat = getGarmentPattern(m);
  assert.ok(pat && pat.pieces.length >= 2, `Garment pattern required for ${id}`);
  const d = buildDieline(m, { w: 2048, h: 2048 });
  assert.equal(d.cutLines.length, pat.pieces.length, `Dieline cutLines must match pattern pieces for ${id}`);
  const svg = buildBlueprintSvg({ model: m, area: { w: 2048, h: 2048 }, mode: 'blueprint' });
  assert.ok(svg.includes('<polygon points="'), `SVG cut-lines must contain crisp vector polygons for ${id}`);
}

const col = zoneColorOf(2, '#FFFFFF', { splitSides: true, sleeveL: '#FF6600', sleeveR: '#003380' });
assert.equal(col, '#FF6600');

console.log('uvPattern (manual vector patterns): OK');
