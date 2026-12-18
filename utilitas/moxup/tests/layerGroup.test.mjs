import assert from 'node:assert/strict';
import {
  makeGroupId,
  expandGroupSelection,
  groupLayersOrder,
  ungroupLayersList,
  remapGroupIds,
  serializeGroupComponent,
  instantiateGroupComponent,
  groupBoxOf,
} from '../layout.js';
import { createMemoryDriver, createProjectRepo } from '../projectStore.js';
import { buildBlueprintSvg, collectExportAssetUnits, assetUnitBounds, remapLayersToBounds, buildStandaloneAssetSvg } from '../printExport.js';

const approx = (a, b, tol = 1e-3, msg = '') => {
  assert.ok(Math.abs(a - b) <= tol, `${msg}: expected ${a} ~= ${b} (tol ${tol})`);
};

// 1. makeGroupId + groupLayersOrder + expandGroupSelection + ungroupLayersList
const layers = [
  { id: 'L1', type: 'shape', shape: 'rect', visible: true, x: 0.5, y: 0.2, size: 0.1, aspect: 4 },
  { id: 'L2', type: 'text', visible: true, x: 0.5, y: 0.5, size: 0.15, aspect: 2 },
  { id: 'L3', type: 'shape', shape: 'ornament', ornament: 'batik-kawung', visible: true, x: 0.5, y: 0.2, size: 0.08, aspect: 1, tileMode: 'grid', cols: 2, rows: 6 },
];

const gid = makeGroupId(layers);
assert.equal(gid, 'G1');

const grouped = groupLayersOrder(layers, ['L1', 'L3'], gid, 'Border Batik');
assert.ok(grouped);
assert.deepEqual(grouped.layers.map((l) => l.id), ['L2', 'L1', 'L3']);
assert.equal(grouped.layers[1].groupId, 'G1');
assert.equal(grouped.layers[2].groupId, 'G1');
assert.equal(grouped.layers[0].groupId, undefined);

// Clicking one grouped layer expands selection to the full group
assert.deepEqual(expandGroupSelection(grouped.layers, ['L1']), ['L1', 'L3']);
assert.deepEqual(expandGroupSelection(grouped.layers, ['L2']), ['L2']);

// Ungroup removes group metadata cleanly
const ungrouped = ungroupLayersList(grouped.layers, ['L3']);
assert.equal(ungrouped.changed, true);
assert.equal(ungrouped.layers[1].groupId, undefined);
assert.equal(ungrouped.layers[2].groupId, undefined);

// 2. remapGroupIds creates independent copies on duplicate / paste
const cloned = [
  { id: 'L4', groupId: 'G1', groupName: 'Border Batik' },
  { id: 'L5', groupId: 'G1', groupName: 'Border Batik' },
  { id: 'L6' },
];
const remapped = remapGroupIds(cloned, grouped.layers);
assert.equal(remapped[0].groupId, 'G2');
assert.equal(remapped[1].groupId, 'G2');
assert.equal(remapped[2].groupId, undefined);

// 3. SVG Export wraps contiguous grouped layers inside <g id="grup-G1" data-name="...">
const svgArea = { w: 800, h: 3000, unit: 800, wrap: false, midX: 0.5, midY: 0.5, bandY0: 0, bandY1: 1 };
const svg = buildBlueprintSvg({
  model: { id: 'umbul_btr', name: 'Umbul-umbul', realCm: 300, parts: {} },
  area: svgArea,
  layers: grouped.layers.map((l) => (
    l.type === 'shape'
      ? { fillMode: 'solid', fillColor: '#019B4C', stroke: 0, strokeColor: '#14171F', rot: 0, ...l }
      : l
  )),
  dielineMode: 'none',
});
assert.ok(svg.includes('<g id="grup-G1" data-name="Border Batik">'), 'Grouped layers should wrap in <g id="grup-G1">');
const gStart = svg.indexOf('<g id="grup-G1"');
const gEnd = svg.indexOf('</g>', gStart);
assert.ok(gEnd > gStart);

// 4. Component serialization & cross-product instantiation preserves proportions
const umbulArea = { w: 800, h: 3000, unit: 800, wrap: false, midX: 0.5, midY: 0.5, bandY0: 0, bandY1: 1 };
const tentArea = { w: 2048, h: 2048, unit: 2048, wrap: false, midX: 0.5, midY: 0.5, bandY0: 0, bandY1: 1 };
const srcGroup = [
  { id: 'L1', type: 'shape', shape: 'rect', fillMode: 'solid', fillColor: '#019B4C', visible: true, x: 0.5, y: 0.25, size: 0.1, aspect: 4 },
  { id: 'L3', type: 'shape', shape: 'ornament', ornament: 'batik-kawung', fillMode: 'solid', fillColor: '#FEEF02', visible: true, x: 0.5, y: 0.25, size: 0.06, aspect: 2 },
];
const comp = serializeGroupComponent(srcGroup, umbulArea, { name: 'Sabuk BTR' });
assert.ok(comp);
assert.equal(comp.name, 'Sabuk BTR');
assert.equal(comp.itemCount, 2);

const srcBox = groupBoxOf(srcGroup, umbulArea);
const srcRatioH = (srcGroup[1].size * umbulArea.h) / (srcGroup[0].size * umbulArea.h);

let cSeq = 10;
const pasted = instantiateGroupComponent(comp, tentArea, { nextId: () => `L${++cSeq}`, groupId: 'G9' });
assert.equal(pasted.length, 2);
assert.equal(pasted[0].groupId, 'G9');
assert.equal(pasted[1].groupId, 'G9');
const dstRatioH = (pasted[1].size * tentArea.h) / (pasted[0].size * tentArea.h);
approx(dstRatioH, srcRatioH, 1e-4, 'Sub-layer relative height ratio stays identical across products');
approx(srcBox.w / srcBox.h, comp.aspect, 1e-4, 'Component preserves bounding aspect');

// 5. IndexedDB / memory repo components store CRUD
const repo = createProjectRepo(createMemoryDriver());
const savedComp = await repo.saveComponent({ ...comp, thumbDataUrl: 'data:image/png;base64,AAAA' });
assert.ok(savedComp.id.startsWith('cmp_'));
const listed = await repo.listComponents();
assert.equal(listed.length, 1);
assert.equal(listed[0].name, 'Sabuk BTR');
await repo.deleteComponent(savedComp.id);
assert.equal((await repo.listComponents()).length, 0);

// 6. Export Asset Units: grouped layers combine into 1 unit, ungrouped ornaments & images stay separate
const mixLayers = [
  { id: 'L1', visible: true, type: 'image', asset: 'img1', name: 'Logo BTR.png', tintMode: 'none', x: 0.5, y: 0.6, size: 0.2, aspect: 1.5, rot: 0 },
  { id: 'L2', visible: true, type: 'shape', shape: 'rect', name: 'Kotak', groupId: 'G1', groupName: 'Grup', fillMode: 'solid', fillColor: '#019B4C', stroke: 0, x: 0.5, y: 0.2, size: 0.08, aspect: 4, rot: 0 },
  { id: 'L3', visible: true, type: 'shape', shape: 'ornament', ornament: 'batik-kawung', name: 'Batik Kawung', groupId: 'G1', groupName: 'Grup', tileMode: 'grid', cols: 2, rows: 6, gap: 0.06, fillMode: 'solid', fillColor: '#FEEF02', stroke: 0, x: 0.5, y: 0.2, size: 0.04, aspect: 1, rot: 0 },
  { id: 'L4', visible: true, type: 'shape', shape: 'ornament', ornament: 'batik-parang', name: 'Batik Parang', tileMode: 'grid', cols: 2, rows: 3, gap: 0.06, fillMode: 'solid', fillColor: '#003380', stroke: 0, x: 0.5, y: 0.85, size: 0.05, aspect: 1, rot: 0 },
  { id: 'L5', visible: false, type: 'shape', shape: 'rect', name: 'Tersembunyi', x: 0.5, y: 0.5, size: 0.1, aspect: 1, rot: 0 },
];
const units = collectExportAssetUnits(mixLayers);
assert.equal(units.length, 3, 'Should produce 1 raw image, 1 combined group, and 1 standalone ornament');
assert.equal(units[0].isRawImage, true);
assert.equal(units[1].kind, 'group');
assert.equal(units[1].layers.length, 2);
assert.equal(units[2].kind, 'ornament');
assert.ok(units[2].label.includes('2x3'), 'Standalone repeated ornament label includes grid dimensions');

// Standalone SVG for group wraps in <g id="grup-G1"> and expands viewBox across all 2x6 tiles
const grpSvg = buildStandaloneAssetSvg(units[1], { area: umbulArea });
assert.ok(grpSvg.includes('<g id="grup-G1"'));
assert.ok(grpSvg.includes('<rect') && grpSvg.includes('<path'), 'Group SVG includes both rect and ornament vector paths');
const ornVbSingle = assetUnitBounds([{ ...mixLayers[3], tileMode: 'none' }], { ...umbulArea, w: 1000, h: 3750, unit: 1000 });
const ornVbGrid = assetUnitBounds([mixLayers[3]], { ...umbulArea, w: 1000, h: 3750, unit: 1000 });
assert.ok(ornVbGrid.w > ornVbSingle.w && ornVbGrid.h > ornVbSingle.h, 'Repeated 2x3 ornament bounds cover full tile grid');

// 7. Wide ornament overhanging left & right beyond mal boundaries is mapped unclipped
const wideStrip = [
  { id: 'W1', visible: true, type: 'shape', shape: 'ornament', ornament: 'batik-kawung', name: 'Batik Kawung', groupId: 'G7', tileMode: 'grid', cols: 10, rows: 1, gap: 0.05, fillMode: 'solid', fillColor: '#FEEF02', stroke: 0, x: 0.5, y: 0.25, size: 0.08, aspect: 1, rot: 0 },
];
const wideRef = { ...umbulArea, w: 1000, h: 3750, unit: 1000, wrap: false };
const wideVb = assetUnitBounds(wideStrip, wideRef);
assert.ok(wideVb.x < 0 && wideVb.w > 2500, 'Wide strip bounds extend past left and right mal edges without truncation');
const mappedWide = remapLayersToBounds(wideStrip, wideRef, wideVb);
approx(mappedWide[0].x, 0.5, 1e-4, 'Centered wide layer stays centered in its unclipped canvas');
const wideSvg = buildStandaloneAssetSvg({ kind: 'group', layers: wideStrip }, { area: umbulArea });
assert.ok(wideSvg.includes('viewBox="0 0 '), 'Standalone SVG normalizes viewBox origin cleanly to (0, 0)');

console.log('layerGroup.test.mjs OK');
