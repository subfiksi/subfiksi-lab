import assert from 'node:assert/strict';
import { MODELS } from '../models.js';
import { buildDieline, drawDielineCanvas } from '../dieline.js';

const noop = () => {};
const mockCtx = {
  fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '',
  lineCap: '', lineJoin: '',
  save: noop, restore: noop, translate: noop, rotate: noop,
  beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
  rect: noop, arc: noop, stroke: noop, fill: noop,
  fillText: noop, strokeText: noop, setLineDash: noop,
};

for (const m of MODELS) {
  const area = m.mode === 'cyl' ? { w: 2048, h: 900, bandY0: m.cylBand?.[0] ?? 0, bandY1: m.cylBand?.[1] ?? 1 } : { w: 2048, h: 2048 };
  const d = buildDieline(m, area);
  assert.ok(d, `Dieline missing for ${m.id}`);
  assert.ok(d.widthCm > 0 && d.heightCm > 0, `Positive cm dimensions required for ${m.id}`);
  if (d.kind === 'apparel') {
    assert.ok(d.foldLines.length > 0 && d.labels.every((l) => l.topTag), `Print zones & top tags required for ${m.id}`);
  } else {
    assert.ok(d.cutLines.length > 0, `Cut lines required for ${m.id}`);
  }
  assert.ok(d.title.length > 0, `Title required for ${m.id}`);

  if (m.id === 'tenda-piramid-3x3') {
    assert.equal(d.widthCm, 360);
    assert.equal(d.heightCm, 360);
    assert.equal(d.foldLines.length, 4);
    assert.ok(d.labels.some((l) => l.text.includes('PONI 1')));
    assert.ok(d.labels.some((l) => l.text.includes('ATAP 1')));
  }
  if (m.box) {
    assert.equal(d.kind, 'box');
    assert.equal(d.foldLines.length, 4);
    assert.equal(d.labels.length, 5);
  }

// Render smoke test
  drawDielineCanvas(mockCtx, 1000, Math.round(1000 * (d.heightCm / d.widthCm)), d);
}

// Custom dimension scaling (numbers only, preserving normalized geometry)
const tentModel = MODELS.find((m) => m.id === 'tenda-piramid-3x3');
const tent4x4 = buildDieline(tentModel, { w: 2048, h: 2048 }, { w: 480, h: 480 });
assert.equal(tent4x4.widthCm, 480);
assert.equal(tent4x4.heightCm, 480);
assert.ok(tent4x4.title.includes('4×4 METER'), `Expected 4x4 title, got ${tent4x4.title}`);
assert.ok(tent4x4.labels.some((l) => l.sub === '[400 × 40 cm]'), 'Poni dimensions must scale proportionally to [400 x 40 cm]');

const boxModel = MODELS.find((m) => m.id === 'box-sepatu');
const boxScaled = buildDieline(boxModel, { w: 2048, h: 2048 }, { w: 120, h: 90 });
assert.equal(boxScaled.widthCm, 120);
assert.equal(boxScaled.heightCm, 90);

console.log(`dieline: OK (${MODELS.length} models + custom dimensions verified)`);
