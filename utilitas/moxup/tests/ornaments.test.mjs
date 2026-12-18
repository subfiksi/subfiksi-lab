import assert from 'node:assert/strict';
import {
  ORNAMENT_CATS,
  ORNAMENTS,
  getOrnament,
  parseSvgSubpaths,
  traceOrnamentCanvas,
  scaleOrnamentSvgPaths,
} from '../ornaments.js';
import { buildBlueprintSvg } from '../printExport.js';

// 1. Validate catalog completeness, categories & ethnic/batik motifs
assert.ok(ORNAMENTS.length >= 25);
const catIds = new Set(ORNAMENT_CATS.map((c) => c.id));
assert.ok(catIds.has('ethnic') && catIds.has('wave') && catIds.has('badge') && catIds.has('islamic') && catIds.has('accent'));

const seenIds = new Set();
for (const o of ORNAMENTS) {
  assert.ok(!seenIds.has(o.id), `Duplicate ornament id: ${o.id}`);
  seenIds.add(o.id);
  assert.ok(catIds.has(o.cat), `Invalid cat for ${o.id}: ${o.cat}`);
  assert.ok(o.aspect > 0, `Invalid aspect for ${o.id}`);
  assert.ok(Array.isArray(o.paths) && o.paths.length > 0, `Missing paths for ${o.id}`);
  for (const d of o.paths) {
    const ops = parseSvgSubpaths(d);
    assert.ok(ops.length >= 3, `Too few ops in ${o.id}`);
    for (const op of ops) {
      for (const k of ['x', 'y', 'x1', 'y1', 'x2', 'y2']) {
        if (op[k] !== undefined) assert.ok(Number.isFinite(op[k]), `NaN coord in ${o.id}`);
      }
    }
  }
}

for (const id of ['batik-kawung', 'batik-truntum', 'batik-mega', 'tumpal-rebung', 'gunungan', 'kalimantan-sulur']) {
  const o = getOrnament(id);
  assert.ok(o && o.cat === 'ethnic', `Expected ethnic ornament ${id}`);
}

// 2. Canvas2D tracing scales around origin cleanly
const recorded = [];
const mockCtx = {
  beginPath: () => recorded.push('begin'),
  moveTo: (x, y) => recorded.push(['M', x, y]),
  lineTo: (x, y) => recorded.push(['L', x, y]),
  quadraticCurveTo: (x1, y1, x, y) => recorded.push(['Q', x1, y1, x, y]),
  bezierCurveTo: (x1, y1, x2, y2, x, y) => recorded.push(['C', x1, y1, x2, y2, x, y]),
  closePath: () => recorded.push('Z'),
};
assert.equal(traceOrnamentCanvas(mockCtx, 'batik-kawung', 200, 100), true);
assert.equal(recorded[0], 'begin');
assert.ok(recorded.includes('Z'));
for (const entry of recorded) {
  if (Array.isArray(entry)) {
    const xs = entry.filter((_, idx) => idx > 0 && idx % 2 === 1);
    const ys = entry.filter((_, idx) => idx > 0 && idx % 2 === 0);
    for (const x of xs) assert.ok(x >= -101 && x <= 101, `x out of bounds: ${x}`);
    for (const y of ys) assert.ok(y >= -51 && y <= 51, `y out of bounds: ${y}`);
  }
}

// 3. SVG scaling + pure vector blueprint export for ornament + gradient
const scaled = scaleOrnamentSvgPaths('wave-bottom', 400, 200);
assert.equal(scaled.length, 1);
assert.ok(scaled[0].includes('M -200.00'));

const model = { id: 'umbul-umbul', name: 'Umbul-umbul', mode: 'uv', realCm: 300, widthCm: 80, banner: { shape: 'lengkung', lengthCm: 300, widthCm: 80 } };
const area = { w: 1000, h: 3750, unit: 500, wrap: false, midX: 0.5, midY: 0.5 };
const svg = buildBlueprintSvg({
  model,
  area,
  mode: 'artwork',
  dielineMode: 'none',
  layers: [
    {
      id: 'L1',
      type: 'shape',
      shape: 'ornament',
      ornament: 'batik-kawung',
      x: 0.5,
      y: 0.3,
      size: 0.15,
      aspect: 1,
      rot: 0,
      opacity: 1,
      visible: true,
      fillMode: 'gradient',
      fillColor: '#019B4C',
      fillColor2: '#FEEF02',
      gradAngle: 90,
      stroke: 0,
    },
  ],
});
assert.ok(svg.includes('<path '));
assert.ok(svg.includes('fill-rule="evenodd"'));
assert.ok(svg.includes('linearGradient'));

console.log('ornaments: OK');
