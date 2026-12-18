import assert from 'node:assert/strict';
import { MODELS } from '../models.js';
import { buildBlueprintSvg, buildPdfFromJpeg, computePrintSize } from '../printExport.js';

const tent = MODELS.find((m) => m.id === 'tenda-piramid-3x3');
const box = MODELS.find((m) => m.id === 'box-sepatu');
const mug = MODELS.find((m) => m.id === 'mug');

const svgTentBp = buildBlueprintSvg({
  model: tent,
  area: { w: 2048, h: 2048 },
  mode: 'blueprint',
  artworkHref: 'data:image/png;base64,AAA',
});
assert.ok(svgTentBp.includes('<svg ') && svgTentBp.includes('cm"'));
assert.ok(svgTentBp.includes('id="cut-lines"') && svgTentBp.includes('id="fold-lines"'));
assert.ok(svgTentBp.includes('id="annotations"') && svgTentBp.includes('id="artwork"'));
assert.ok(svgTentBp.includes('PONI 1 (DEPAN)'));

const svgTentBlank = buildBlueprintSvg({ model: tent, area: { w: 2048, h: 2048 }, mode: 'blank' });
assert.ok(!svgTentBlank.includes('id="artwork"'), 'Blank template must omit artwork raster');
assert.ok(svgTentBlank.includes('id="cut-lines"'));

const svgTentArt = buildBlueprintSvg({
  model: tent,
  area: { w: 2048, h: 2048 },
  mode: 'artwork',
  artworkHref: 'data:image/png;base64,AAA',
});
assert.ok(svgTentArt.includes('width="360cm" height="360cm"'), 'Clean artwork SVG must match exact 360x360cm');
assert.ok(!svgTentArt.includes('id="cut-lines"'), 'Clean artwork must omit cut lines');

const svgTentCustom = buildBlueprintSvg({
  model: tent,
  area: { w: 2048, h: 2048 },
  customDims: { w: 480, h: 480 },
  mode: 'artwork',
  artworkHref: 'data:image/png;base64,AAA',
});
assert.ok(svgTentCustom.includes('width="480cm" height="480cm"'), 'Custom-scaled artwork SVG must use 480x480cm');

const svgTentLinesOnly = buildBlueprintSvg({
  model: tent,
  area: { w: 2048, h: 2048 },
  mode: 'blueprint',
  dielineMode: 'lines',
  artworkHref: 'data:image/png;base64,AAA',
});
assert.ok(svgTentLinesOnly.includes('id="cut-lines"') && svgTentLinesOnly.includes('id="fold-lines"'));
assert.ok(!svgTentLinesOnly.includes('id="annotations"'), 'Lines-only mode must omit labels and dimensions');
assert.ok(svgTentLinesOnly.includes('width="360cm" height="360cm"'), 'Lines-only mode keeps exact 360x360cm sheet size');

const svgBox = buildBlueprintSvg({ model: box, area: { w: 2048, h: 2048 }, mode: 'blueprint' });
assert.ok(svgBox.includes('ATAS') && svgBox.includes('DEPAN') && svgBox.includes('BELAKANG'));

const svgMug = buildBlueprintSvg({
  model: mug,
  area: { w: 2048, h: 900, bandY0: 0, bandY1: 1 },
  mode: 'blueprint',
});
assert.ok(svgMug.includes('TEMPLATE LABEL MELINGKAR'));

const dummyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
const pdf = buildPdfFromJpeg(dummyJpeg, 2000, 2000, 360, 360);
const text = Buffer.from(pdf).toString('latin1');
assert.ok(text.startsWith('%PDF-1.4\n'), 'PDF must start with %PDF-1.4 header');
assert.ok(text.includes('/Type /Catalog') && text.includes('/Type /Page'));
assert.ok(text.includes('/Subtype /Image') && text.includes('/Filter /DCTDecode'));
assert.ok(text.includes('/MediaBox [0 0 10204.72 10204.72]'), 'PDF MediaBox must reflect 360x360cm physical scale in pt');
assert.ok(text.includes('xref\n') && text.trimEnd().endsWith('%%EOF'), 'PDF must end cleanly with xref and %%EOF');

// Pure vector shapes, linearGradient, and clipping mask in SVG output
const svgVec = buildBlueprintSvg({
  model: box,
  area: { w: 2048, h: 2048, unit: 1024, wrap: false },
  mode: 'blueprint',
  layers: [
    {
      id: 's1', type: 'shape', shape: 'rect', visible: true,
      x: 0.5, y: 0.5, size: 0.3, aspect: 2, rot: 0, radius: 0.2,
      fillMode: 'gradient', fillColor: '#003380', fillColor2: '#FF6600', gradAngle: 135,
      stroke: 0.04, strokeColor: '#14171F', dashed: true,
    },
    {
      id: 'm1', type: 'shape', shape: 'ellipse', visible: true,
      x: 0.5, y: 0.5, size: 0.2, aspect: 1, rot: 0,
      fillMode: 'solid', fillColor: '#FFFFFF', stroke: 0.02, strokeColor: '#003380',
    },
    {
      id: 'img1', type: 'image', visible: true, clipBelow: true,
      x: 0.5, y: 0.5, size: 0.18, aspect: 1, rot: 0,
    },
    {
      id: 'ln1', type: 'shape', shape: 'line', visible: true,
      x: 0.5, y: 0.2, size: 0.05, aspect: 6, rot: 0,
      stroke: 0.08, strokeColor: '#14171F',
    },
  ],
  layerHrefs: { img1: 'data:image/png;base64,BBB' },
});
assert.ok(svgVec.includes('<linearGradient id="grad_'), 'SVG must emit linearGradient for gradient shape');
assert.ok(svgVec.includes('<rect ') && svgVec.includes('rx="'), 'SVG must emit rounded rect vector');
assert.ok(svgVec.includes('<clipPath id="maskClip_'), 'SVG must emit vector clipPath for Clipping Mask');
assert.ok(svgVec.includes('clip-path="url(#maskClip_'), 'SVG must wrap clipped child in clip-path group');
assert.ok(svgVec.includes('<ellipse '), 'SVG must emit ellipse vector');
assert.ok(svgVec.includes('<line '), 'SVG must emit line vector');

// HD DPI-based print sizing for large-format banners, tents, and packaging
const bannerSize72 = computePrintSize({ dieline: { widthCm: 80, heightCm: 300 }, area: { w: 1092, h: 4096 }, dpi: 72 });
assert.ok(bannerSize72.h >= 8400 && bannerSize72.w >= 2200, '72 DPI banner must be >= 2200x8400 px');
assert.equal(bannerSize72.effectiveDpi, 72);

const bannerSize150 = computePrintSize({ dieline: { widthCm: 80, heightCm: 300 }, area: { w: 1092, h: 4096 }, dpi: 150 });
assert.equal(bannerSize150.h, 11200, 'Banner respects safe 11200 px canvas max side');
assert.ok(bannerSize150.w * bannerSize150.h <= 68000000);

const tentSize150 = computePrintSize({ dieline: { widthCm: 360, heightCm: 360 }, area: { w: 4096, h: 4096 }, dpi: 150 });
assert.ok(tentSize150.w >= 8200 && tentSize150.h >= 8200, 'Tent HD render exceeds 8200x8200 px');
assert.ok(tentSize150.w * tentSize150.h <= 68000000, 'Tent stays within safe 68MP canvas pixel budget');

const mugSize300 = computePrintSize({ dieline: { widthCm: 24.4, heightCm: 9.5 }, area: { w: 2048, h: 800 }, dpi: 300 });
assert.ok(mugSize300.w >= 2850 && mugSize300.effectiveDpi >= 295, 'Small mug hits full 300 DPI');

// Narrow 60x400cm banner (aspect 0.15) preserves exact aspect without 400px clamp distortion
const narrow60x400 = computePrintSize({ dieline: { widthCm: 60, heightCm: 400 }, area: { w: 614, h: 4096 }, dpi: 30, minLong: 1500 });
assert.ok(Math.abs(narrow60x400.w / narrow60x400.h - 0.15) < 0.005, '60x400cm banner preserves 0.15 aspect ratio');

console.log('printExport: OK');
