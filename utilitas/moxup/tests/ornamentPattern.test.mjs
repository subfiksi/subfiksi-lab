import assert from 'node:assert/strict';
import {
  boxOf,
  repeatModeOf,
  repeatSpots,
  selectionBoxOf,
  grab,
  alignLayer,
} from '../layout.js';
import { ORNAMENTS, getOrnament } from '../ornaments.js';
import { buildBlueprintSvg } from '../printExport.js';

const approx = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: expected ${b}, got ${a}`);
const area = { w: 1000, h: 1000, unit: 500, wrap: false, safeW: 800, safeH: 800, midX: 0.5, midY: 0.5 };

// 1. Backward compatibility & modes
assert.equal(repeatModeOf({ tile: false }), 'none');
assert.equal(repeatModeOf({ tile: true }), 'full');
assert.equal(repeatModeOf({ tile: true, tileMode: 'grid' }), 'grid');
assert.equal(repeatModeOf({ tileMode: 'step' }), 'step');

// 2. Grid 2x6 Batik Kawung produces exactly 12 spots & accurate combined bounding box
const kawungGrid = {
  id: 'L1',
  type: 'shape',
  shape: 'ornament',
  ornament: 'batik-kawung',
  x: 0.5,
  y: 0.5,
  size: 0.1,
  aspect: 1,
  rot: 0,
  tileMode: 'grid',
  cols: 2,
  rows: 6,
  gap: 0,
  visible: true,
};
const b = boxOf(kawungGrid, area);
const spots = repeatSpots(kawungGrid, b, area);
assert.equal(spots.length, 12);

const sb = selectionBoxOf(kawungGrid, area);
approx(sb.w, 200, '2 cols x 100px width');
approx(sb.h, 600, '6 rows x 100px height');
// Clicking top-most tile in the 2x6 grid still hits 'move'
assert.equal(grab(kawungGrid, area, 450, 250, true), 'move');
// Corner scale handle sits at outer edge of 2x6 grid
assert.equal(grab(kawungGrid, area, sb.cx + sb.w / 2, sb.cy + sb.h / 2, true), 'scale');

// Aligning left places left edge of 2x6 grid cleanly at x = 0 (center x = 0.1)
const leftPos = alignLayer(kawungGrid, area, 'left');
approx(leftPos.x, 0.1, '2x6 left aligned');

// 3. Staircase (Tangga) shifts progressively row by row
const stepLayer = { ...kawungGrid, tileMode: 'step', cols: 2, rows: 4, stepShift: 0.5, gap: 0 };
const stepSpots = repeatSpots(stepLayer, boxOf(stepLayer, area), area);
assert.equal(stepSpots.length, 8);
// Row 1 first col is shifted +0.5 * 100 = +50px right vs Row 0 first col
approx(stepSpots[2][0] - stepSpots[0][0], 50, 'staircase step delta x');

// 4. Modern & lattice motifs exist and export pure SVG vector paths (all 12 instances!)
for (const id of ['modern-bauhaus', 'modern-arch-duo', 'modern-leaf-pair', 'kisi-anyaman', 'kisi-heksagon', 'kisi-herringbone', 'kisi-kuatrefoil', 'kisi-ogee', 'umbul-corner-top', 'umbul-chevron']) {
  const o = getOrnament(id);
  assert.ok(o && o.cat === 'modern', `Expected modern ornament ${id}`);
}
assert.ok(ORNAMENTS.length >= 35);

const model = { id: 'umbul-umbul', name: 'Umbul-umbul', mode: 'uv', realCm: 300, widthCm: 80, banner: { shape: 'lengkung', lengthCm: 300, widthCm: 80 } };
const svg = buildBlueprintSvg({
  model,
  area,
  mode: 'artwork',
  dielineMode: 'none',
  layers: [kawungGrid],
});
const pathMatches = svg.match(/<path /g) || [];
assert.equal(pathMatches.length, 12, 'All 12 Kawung grid copies exported as pure SVG vectors');

console.log('ornamentPattern: OK');
