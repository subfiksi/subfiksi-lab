import assert from 'node:assert/strict';
import { MODELS } from '../models.js';
import { BANNER_SHAPES, BANNER_PANEL_GAP_CM, bannerOutlinePts, bannerOutlinePolygons, bannerPanelMetrics, bannerPointNorm } from '../bannerShapes.js';
import { remapBannerSideLayers, cloneBannerFrontToBack } from '../layout.js';
import { buildDieline } from '../dieline.js';
import { buildBlueprintSvg } from '../printExport.js';

const baseModel = MODELS.find((m) => m.id === 'umbul-umbul');
assert.ok(baseModel && baseModel.cat === 'booth', 'umbul-umbul model must be registered in booth');

for (const shape of Object.keys(BANNER_SHAPES)) {
  const [x0, y0] = bannerPointNorm(shape, 0, 0, 80, 300);
  const [xTopL, yTopL] = bannerPointNorm(shape, 0, 1, 80, 300);
  assert.equal(x0, 0);
  assert.equal(y0, 0);
  assert.equal(xTopL, 0);
  assert.equal(yTopL, 1);

  const pts = bannerOutlinePts(shape, 80, 300);
  assert.ok(pts.length >= 4, `Outline points required for ${shape}`);
  for (const [px, py] of pts) {
    assert.ok(px >= 0 && px <= 1 && py >= 0 && py <= 1, `Point out of range for ${shape}: ${px},${py}`);
  }

  for (const [widthCm, lengthCm, expectedTies] of [[60, 200, 3], [80, 300, 4], [90, 400, 5]]) {
    const variantModel = {
      ...baseModel,
      widthCm,
      realCm: lengthCm,
      banner: { shape, widthCm, lengthCm, wind: true },
    };
    const d = buildDieline(variantModel, { w: Math.round(2048 * (widthCm / lengthCm)), h: 2048 });
    assert.equal(d.kind, 'banner');
    assert.equal(d.widthCm, widthCm);
    assert.equal(d.heightCm, lengthCm);
    assert.equal(d.cutLines.length, 1);
    assert.equal(d.cutLines[0].type, 'poly');
    assert.equal(d._tieCount, expectedTies);

    const svg = buildBlueprintSvg({
      model: variantModel,
      area: { w: Math.round(2048 * (widthCm / lengthCm)), h: 2048 },
      mode: 'blueprint',
      artworkHref: 'data:image/png;base64,iVBORw0KGgo=',
      bodyColor: '#003380',
    });
    assert.ok(svg.includes('<clipPath id="bannerClip">'), `SVG clipPath missing for ${shape}`);
    assert.ok(svg.includes('<polygon points="'), `SVG polygon missing for ${shape}`);
  }
}

// Shape distinctions
const [, trTop] = bannerPointNorm('trapesium', 1, 1, 80, 300);
const [txTop] = bannerPointNorm('trapesium', 1, 1, 80, 300);
assert.equal(trTop, 1);
assert.ok(txTop < 0.75, 'Trapesium top right must be narrower than bottom');

const [, lengkungTopR] = bannerPointNorm('lengkung', 1, 1, 80, 300);
assert.ok(lengkungTopR < 0.95 && lengkungTopR > 0.75, 'Lengkung top-right should curve down smoothly');

// Double-sided banner checks: 'same', 'mirror', and 'diff' (side-by-side 2 panels)
const pmSame = bannerPanelMetrics(80, 'same');
assert.equal(pmSame.isDiff, false);
assert.equal(pmSame.totalWcm, 80);

const pmDiff = bannerPanelMetrics(80, 'diff');
assert.equal(pmDiff.isDiff, true);
assert.equal(pmDiff.totalWcm, 160 + BANNER_PANEL_GAP_CM);
assert.equal(bannerOutlinePolygons('lengkung', 80, 300, 'same').length, 1);
const diffPolys = bannerOutlinePolygons('lengkung', 80, 300, 'diff');
assert.equal(diffPolys.length, 2, 'Diff mode creates 2 side-by-side banner polygons');
assert.ok(diffPolys[0].every(([x]) => x <= pmDiff.pSpan + 1e-4), 'Front polygon sits in left panel');
assert.ok(diffPolys[1].every(([x]) => x >= pmDiff.backStart - 1e-4), 'Back polygon sits in right panel');

const diffModel = {
  ...baseModel,
  widthCm: pmDiff.totalWcm,
  realCm: 300,
  banner: { shape: 'lengkung', widthCm: 80, lengthCm: 300, doubleSide: 'diff', wind: true },
};
const diffArea = { w: Math.round(2048 * (pmDiff.totalWcm / 300)), h: 2048 };
const dDiff = buildDieline(diffModel, diffArea);
assert.equal(dDiff.cutLines.length, 2);
assert.equal(dDiff.foldLines.length, 2);
assert.ok(dDiff.labels.some((l) => l.text === 'SISI DEPAN') && dDiff.labels.some((l) => l.text === 'SISI BELAKANG'));
const diffSvg = buildBlueprintSvg({ model: diffModel, area: diffArea, dieline: dDiff, mode: 'blueprint', artworkHref: 'data:image/png;base64,AAAA' });
const polyMatches = diffSvg.match(/<polygon points="/g) || [];
assert.ok(polyMatches.length >= 4, 'Diff SVG draws 2 background fills + 2 clip polygons');

// Layer transition same <-> diff + group cloning onto back panel
const origLayers = [
  { id: 'L1', type: 'shape', shape: 'rect', groupId: 'G1', x: 0.4, y: 0.5, size: 0.1, aspect: 1, rot: 0, visible: true },
  { id: 'L2', type: 'text', text: 'BTR', groupId: 'G1', x: 0.4, y: 0.5, size: 0.1, aspect: 2, rot: 0, visible: true },
];
let bSeq = 10;
const toDiff = remapBannerSideLayers(origLayers, 'same', 'diff', 80, () => `L${++bSeq}`);
assert.equal(toDiff.length, 4);
assert.ok(toDiff[0].x < 0.5 && toDiff[2].x > 0.5, 'Front maps left, mirrored copy maps right');
assert.notEqual(toDiff[0].groupId, toDiff[2].groupId, 'Back copy gets an independent groupId');
const frontOnly = cloneBannerFrontToBack([toDiff[0]], toDiff, () => `L${++bSeq}`);
assert.equal(frontOnly.length, 1);
assert.ok(frontOnly[0].x > 0.5);
const backToSame = remapBannerSideLayers(toDiff, 'diff', 'same', 80);
assert.equal(backToSame.length, 2);

console.log('banner (4 shapes × 2m/3m/4m + 2-sided diff/same + SVG): OK');
