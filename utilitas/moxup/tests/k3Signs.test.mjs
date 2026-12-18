import assert from 'node:assert/strict';
import {
  K3_PLANG_PRESETS,
  SPANDUK_PRESETS,
  AFRAME_PRESETS,
  FLAG_PRESETS,
  K3_GEO_SIZES,
  k3Dimensions,
  k3OutlinePolygon,
  k3OutlinePolygons,
  spandukEyelets,
} from '../k3Shapes.js';
import { buildDieline } from '../dieline.js';
import { buildBlueprintSvg } from '../printExport.js';
import { getOrnament, ORNAMENT_CATS } from '../ornaments.js';

// 1. Parametric K3 regulation sizes & mounting options
const plangPortrait = k3Dimensions({ shape: 'plang', sizeKey: '60x90', orient: 'portrait', mount: 'single', poleCm: 180, poleStyle: 'round' });
assert.equal(plangPortrait.widthCm, 60);
assert.equal(plangPortrait.heightCm, 90);
assert.equal(plangPortrait.mount, 'single');

const plangLand = k3Dimensions({ shape: 'plang', sizeKey: '120x240', orient: 'landscape', mount: 'double', poleCm: 200, poleStyle: 'square' });
assert.equal(plangLand.widthCm, 240);
assert.equal(plangLand.heightCm, 120);
assert.equal(plangLand.mount, 'double');
assert.equal(plangLand.poleStyle, 'square');

const plangNoPole = k3Dimensions({ shape: 'plang', sizeKey: '40x50', orient: 'portrait', mount: 'none' });
assert.equal(plangNoPole.widthCm, 40);
assert.equal(plangNoPole.heightCm, 50);
assert.equal(plangNoPole.mount, 'none');

const tri = k3Dimensions({ shape: 'segitiga', sizeCm: 60, mount: 'single' });
assert.equal(tri.widthCm, 60);
assert.equal(tri.heightCm, 52); // 60 * sqrt(3)/2

const roundSign = k3Dimensions({ shape: 'bulat', sizeCm: 40, mount: 'none' });
assert.equal(roundSign.widthCm, 40);
assert.equal(roundSign.heightCm, 40);

assert.equal(Object.keys(K3_PLANG_PRESETS).length, 5);
assert.equal(Object.keys(SPANDUK_PRESETS).length, 4);
assert.equal(Object.keys(AFRAME_PRESETS).length, 2);
assert.equal(Object.keys(FLAG_PRESETS).length, 3);
assert.deepEqual(K3_GEO_SIZES, [30, 40, 60, 75, 90]);

// Spanduk Ring, A-Frame, and Flag specs
const sp = k3Dimensions({ shape: 'spanduk', spandukKey: '100x300', eyelets: 'auto' });
assert.equal(sp.widthCm, 300);
assert.equal(sp.heightCm, 100);
assert.equal(spandukEyelets(300, 100, 'auto').length, 14);
assert.equal(spandukEyelets(300, 100, 'corners').length, 4);
assert.equal(spandukEyelets(300, 100, 'none').length, 0);

const spDl = buildDieline({ id: 'spanduk-ring', name: 'Spanduk Ring', cat: 'booth', mode: 'uv', k3: sp });
assert.equal(spDl.cutLines.filter((c) => c.type === 'circle').length, 14);
assert.equal(spDl.foldLines.length, 4);

const afDiff = k3Dimensions({ shape: 'aframe', aframeKey: '30x60', doubleSide: 'diff' });
assert.equal(afDiff.panelWcm, 30);
assert.equal(afDiff.widthCm, 72); // 30 + 12 gap + 30
assert.equal(k3OutlinePolygons(afDiff).length, 2);
const afDl = buildDieline({ id: 'k3-aframe', name: 'Papan Lipat A-Frame', cat: 'k3', mode: 'uv', k3: afDiff });
assert.equal(afDl.cutLines.length, 2);

const fl = k3Dimensions({ shape: 'bendera', flagKey: '90x135', doubleSide: 'same', mount: 'single' });
assert.equal(fl.widthCm, 135);
assert.equal(fl.heightCm, 90);
const flDiff = k3Dimensions({ shape: 'bendera', flagKey: '90x135', doubleSide: 'diff' });
assert.equal(k3OutlinePolygons(flDiff).length, 2);

// 2. Normalized cutout polygons stay strictly inside 0..1 bounds
for (const sh of ['plang', 'segitiga', 'bulat']) {
  const poly = k3OutlinePolygon(sh);
  assert.ok(poly.length >= 20);
  for (const [x, y] of poly) {
    assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1, `${sh} out of 0..1: ${x},${y}`);
  }
}

// 3. Dielines & SVG export for K3 models
const k3Model = { id: 'k3-plang', name: 'Papan K3 / Titik Kumpul', cat: 'k3', mode: 'uv', k3: plangPortrait };
const dl = buildDieline(k3Model);
assert.equal(dl.kind, 'k3');
assert.equal(dl.widthCm, 60);
assert.equal(dl.heightCm, 90);
assert.ok(dl.metaSpecs.some((s) => s.includes('1 Tiang')));

const svg = buildBlueprintSvg({
  model: { id: 'k3-segitiga', name: 'Rambu Segitiga K3', cat: 'k3', mode: 'uv', widthCm: 60, realCm: 52, k3: tri },
  area: { w: 1000, h: 866, unit: 500, wrap: false, midX: 0.5, midY: 0.62, bandY0: 0.2, bandY1: 0.92 },
  dieline: buildDieline({ id: 'k3-segitiga', name: 'Rambu Segitiga K3', cat: 'k3', mode: 'uv', k3: tri }),
  mode: 'blueprint',
  dielineMode: 'full',
  bodyColor: '#F7D117',
  layers: [],
});
assert.ok(svg.includes('<clipPath id="bannerClip">') && svg.includes('<polygon points='));

// 4. K3 ornament category & official vector pictograms
assert.ok(ORNAMENT_CATS.some((c) => c.id === 'k3'));
for (const id of ['k3-gear-logo', 'k3-assembly', 'k3-exit-arrow', 'k3-warning-exclam', 'k3-electric-bolt', 'k3-helmet-apd', 'k3-fire-flame', 'k3-hazard-stripe']) {
  const o = getOrnament(id);
  assert.ok(o && o.cat === 'k3', `Missing K3 ornament ${id}`);
}

console.log('k3Signs (plang/segitiga/bulat + dieline + SVG + symbols): OK');
