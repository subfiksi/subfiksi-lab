import assert from 'node:assert/strict';

const ops = [];
const mockGrad = { addColorStop: (pos, col) => ops.push(['stop', pos, col]) };
const ctx = {
  fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, imageSmoothingQuality: '',
  font: '', textAlign: '', textBaseline: '', lineJoin: '', lineCap: '',
  setTransform: () => {},
  clearRect: () => {},
  save: () => ops.push(['save']),
  restore: () => ops.push(['restore']),
  translate: () => {},
  rotate: () => {},
  scale: () => {},
  beginPath: () => ops.push(['beginPath']),
  closePath: () => {},
  moveTo: () => {},
  lineTo: () => {},
  rect: () => ops.push(['rect']),
  roundRect: () => ops.push(['roundRect']),
  ellipse: () => ops.push(['ellipse']),
  fill: () => ops.push(['fill', ctx.fillStyle]),
  stroke: () => ops.push(['stroke', ctx.strokeStyle]),
  clip: () => ops.push(['clip']),
  setLineDash: () => {},
  createLinearGradient: () => mockGrad,
  measureText: () => ({ width: 50, fontBoundingBoxAscent: 40, fontBoundingBoxDescent: 10 }),
  fillText: (t) => ops.push(['fillText', t]),
  strokeText: () => {},
};
globalThis.document = { createElement: () => ({ width: 100, height: 100, getContext: () => ctx }) };

const { compose } = await import('../design.js');
const cv = { width: 1000, height: 1000, getContext: () => ctx };
const area = { w: 1000, h: 1000, unit: 500, wrap: false, safeW: 600, safeH: 600, midX: 0.5, midY: 0.5 };

const mask = {
  id: 'L1', type: 'shape', shape: 'ellipse', visible: true,
  x: 0.5, y: 0.5, size: 0.4, aspect: 1, rot: 0, opacity: 1, flipX: false, flipY: false,
  fillMode: 'gradient', fillColor: '#003380', fillColor2: '#FF6600', gradAngle: 90,
  stroke: 0.05, strokeColor: '#14171F',
};
const child = {
  id: 'L2', type: 'text', text: 'CLIPPED', font: 'Plus Jakarta Sans', color: '#FFFFFF',
  bold: true, italic: false, align: 'center', spacing: 0, stroke: 0, strokeColor: '#000', curve: 0,
  visible: true, clipBelow: true, x: 0.5, y: 0.5, size: 0.2, aspect: 2, rot: 0, opacity: 1, flipX: false, flipY: false,
};

compose(cv, area, [mask, child], null, { x: true, y: false, lineX: 0.25, lineY: 0.5 });

assert.ok(ops.some((o) => o[0] === 'stop' && o[2] === '#003380'), 'gradient stop 1 rendered');
assert.ok(ops.some((o) => o[0] === 'stop' && o[2] === '#FF6600'), 'gradient stop 2 rendered');
const clipIdx = ops.findIndex((o) => o[0] === 'clip');
const textIdx = ops.findIndex((o) => o[0] === 'fillText' && o[1] === 'CLIPPED');
const strokeIdx = ops.findLastIndex((o) => o[0] === 'stroke' && o[1] === '#14171F');
assert.ok(clipIdx >= 0 && textIdx > clipIdx, 'child layer drawn inside clipping mask');
assert.ok(strokeIdx > textIdx, 'mask stroke drawn cleanly on top of clipped content');

console.log('designMask (gradient + clipping mask): OK');
