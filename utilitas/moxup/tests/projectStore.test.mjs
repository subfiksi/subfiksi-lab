import assert from 'node:assert/strict';
import {
  createMemoryDriver,
  createProjectRepo,
  extractProductSnapshot,
  buildCleanProductState,
  hasMeaningfulWork,
  maxLayerSerial,
  collectReferencedAssetIds,
  encodeProjectFile,
  decodeProjectFile,
} from '../projectStore.js';

const DEFAULTS = {
  product: 'mug',
  colors: { body: '#ffffff', two: false, inner: '#FF6600', handle: '#FF6600', parts: {} },
  shirt: { preset: 'solid', band: 0.35, splitSides: false, splitBack: false, collar: '#ffffff' },
  banner: { shape: 'lengkung', lengthCm: 300, widthCm: 80, wind: true },
  finish: { preset: 'glossy', rough: 0.14 },
  texture: { preset: 'none', strength: 0, scale: 1 },
  print: { multiply: false },
  pattern: { on: false, mode: 'brick' },
  layers: [],
  selected: null,
  scene: { ratio: 'free', bg: 'solid', bg1: '#ECEFF3' },
  out: { format: 'png', size: 2000, quality: 0.92, transparent: false, name: 'moxup' },
  printOut: { mode: 'blueprint', dieline: 'full', format: 'pdf', dpi: 150 },
  bpDims: {},
};

// 1. Clean product state & meaningful work detection
const umbulModel = { id: 'umbul-umbul', name: 'Umbul-umbul', finish: 'fabric', texture: 'fabric', banner: {} };
const clean = buildCleanProductState('umbul-umbul', umbulModel, DEFAULTS);
assert.equal(clean.product, 'umbul-umbul');
assert.deepEqual(clean.layers, []);
assert.equal(clean.finish.preset, 'fabric');
assert.equal(hasMeaningfulWork(clean, umbulModel, DEFAULTS), false);

const sampleOnly = { ...clean, layers: [{ id: 'L1', type: 'image', asset: 'img1', sample: true }] };
assert.equal(hasMeaningfulWork(sampleOnly, umbulModel, DEFAULTS), false);

const editedLayer = { ...clean, layers: [{ id: 'L2', type: 'text', text: 'Alfath' }] };
assert.equal(hasMeaningfulWork(editedLayer, umbulModel, DEFAULTS), true);

const editedColor = { ...clean, colors: { ...clean.colors, body: '#2F318B' } };
assert.equal(hasMeaningfulWork(editedColor, umbulModel, DEFAULTS), true);

const editedBanner = { ...clean, banner: { ...clean.banner, lengthCm: 400 } };
assert.equal(hasMeaningfulWork(editedBanner, umbulModel, DEFAULTS), true);

// 2. Layer serial & referenced asset pruning
assert.equal(maxLayerSerial([{ id: 'L3' }, { id: 'L14' }, { id: 'L2' }]), 14);
assert.deepEqual(
  collectReferencedAssetIds([
    { id: 'L1', type: 'image', asset: 'img2' },
    { id: 'L2', type: 'text', text: 'Hi' },
    { id: 'L3', type: 'image', asset: 'img2' },
    { id: 'L4', type: 'image', asset: 'img5' },
  ]),
  ['img2', 'img5'],
);

// 3. Snapshot extraction strips selection
const snap = extractProductSnapshot({ ...editedLayer, selected: 'L2', unrelatedRuntimeKey: 123 });
assert.equal(snap.selected, null);
assert.equal(snap.unrelatedRuntimeKey, undefined);
assert.equal(snap.layers[0].text, 'Alfath');

// 4. Repository drafts & saved projects isolation + CRUD
const repo = createProjectRepo(createMemoryDriver());
const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
const logoBlob = new Blob([pngBytes], { type: 'image/png' });

await repo.saveDraft({
  productId: 'umbul-umbul',
  productName: 'Umbul-umbul',
  state: { ...editedLayer, layers: [{ id: 'L4', type: 'image', asset: 'img3' }] },
  assets: [{ id: 'img3', fileName: 'alfath.png', width: 500, height: 500, blob: logoBlob }],
  updatedAt: 1000,
});
await repo.saveDraft({
  productId: 'kaos-polo',
  productName: 'Kaos Polo',
  state: { ...clean, product: 'kaos-polo', layers: [{ id: 'L1', type: 'text', text: 'POLO' }] },
  assets: [],
  updatedAt: 2000,
});

const drafts = await repo.listDrafts();
assert.equal(drafts.length, 2);
assert.equal(drafts[0].productId, 'kaos-polo'); // newest first
const restoredUmbul = await repo.getDraft('umbul-umbul');
assert.equal(restoredUmbul.assets[0].fileName, 'alfath.png');

const projA = await repo.saveProject({
  name: 'Umbul Alfath Paser',
  productId: 'umbul-umbul',
  productName: 'Umbul-umbul',
  state: restoredUmbul.state,
  assets: restoredUmbul.assets,
});
assert.ok(projA.id.startsWith('proj-'));
assert.equal(projA.layerCount, 1);

const projCopy = await repo.duplicateProject(projA.id, 'Umbul Alfath v2');
assert.ok(projCopy && projCopy.id !== projA.id);
assert.equal(projCopy.name, 'Umbul Alfath v2');

const projects = await repo.listProjects();
assert.equal(projects.length, 2);

await repo.deleteProject(projA.id);
assert.equal((await repo.listProjects()).length, 1);

await repo.setSession({ lastProduct: 'umbul-umbul', activeProjectId: projCopy.id, activeProjectName: projCopy.name });
const session = await repo.getSession();
assert.equal(session.lastProduct, 'umbul-umbul');
assert.equal(session.activeProjectId, projCopy.id);

// 5. .moxup portable file encode / decode roundtrip & validation
const encoded = await encodeProjectFile({
  ...projCopy,
  scenePhotoBlob: new Blob([new Uint8Array([255, 216, 255, 224])], { type: 'image/jpeg' }),
});
assert.equal(encoded.format, 'moxup-project');
assert.equal(encoded.version, 1);
assert.ok(encoded.project.assets[0].dataUrl.startsWith('data:image/png;base64,'));

const decoded = decodeProjectFile(JSON.stringify(encoded));
assert.equal(decoded.name, 'Umbul Alfath v2');
assert.equal(decoded.productId, 'umbul-umbul');
assert.equal(decoded.assets.length, 1);
assert.equal(decoded.assets[0].fileName, 'alfath.png');
const roundtripBytes = new Uint8Array(await decoded.assets[0].blob.arrayBuffer());
assert.deepEqual([...roundtripBytes], [...pngBytes]);
assert.ok(decoded.scenePhotoBlob);

assert.throws(() => decodeProjectFile('{"format":"other"}'), /tidak valid/i);
assert.throws(() => decodeProjectFile('not json'), SyntaxError);

// 6. Paket mockup (.moxpack) repository
const packRec = await repo.savePack({
  id: 'subfiksi-pack-test',
  manifest: { id: 'subfiksi-pack-test', name: 'Uji' },
  files: { 'models/a.glb': new Blob([new Uint8Array([1, 2, 3])]) },
  sizeBytes: 3,
});
assert.equal(packRec.id, 'subfiksi-pack-test');
assert.ok(packRec.updatedAt);
assert.equal((await repo.listPacks()).length, 1);
assert.equal((await repo.getPack('subfiksi-pack-test')).manifest.name, 'Uji');
await repo.deletePack('subfiksi-pack-test');
assert.equal((await repo.listPacks()).length, 0);

console.log('projectStore: OK');
