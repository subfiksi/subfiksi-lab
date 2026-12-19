import assert from 'node:assert/strict';
import {
  buildMoxpackBytes,
  parseMoxpack,
  validateMoxpack,
  validateManifest,
  isValidPackPath,
  sha256Hex,
  MoxpackError,
} from '../moxpack.js';

const enc = new TextEncoder();

function makeGlb(extraBytes = 12) {
  const bytes = new Uint8Array(extraBytes);
  bytes.set([0x67, 0x6c, 0x54, 0x46]); // "glTF"
  const dv = new DataView(bytes.buffer);
  dv.setUint32(4, 2, true); // version 2
  dv.setUint32(8, bytes.length, true);
  return bytes;
}

function makePng() {
  const bytes = new Uint8Array(16);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return bytes;
}

function makeManifest() {
  return {
    format: 'moxpack',
    formatVersion: 1,
    id: 'subfiksi-packaging-test',
    name: 'Subfiksi Packaging Test',
    version: '1.0.0',
    publisher: 'Subfiksi Studio',
    license: {
      type: 'commercial-license',
      summary: 'Lisensi uji.',
      file: 'LICENSE.txt',
    },
    cover: 'previews/cover.png',
    models: [
      {
        id: 'spx-pkg-pouch-100g',
        name: 'Stand-up Pouch 100g',
        cat: 'box',
        file: 'models/pouch-100g.glb',
        preview: 'previews/pouch-100g.png',
        mode: 'uv',
        realCm: 18,
        finish: 'matte',
        credit: 'Model uji oleh Subfiksi Studio',
        safe: { x: 0.5, y: 0.5, w: 0.8, h: 0.7, y0: 0.1, y1: 0.9 },
        places: [{ label: 'Depan', x: 0.5, y: 0.5, az: 0, el: 8 }],
      },
    ],
  };
}

function makeFiles() {
  return {
    'LICENSE.txt': enc.encode('Lisensi uji MOXPACK.'),
    'models/pouch-100g.glb': makeGlb(),
    'previews/cover.png': makePng(),
    'previews/pouch-100g.png': makePng(),
  };
}

// 1. Manifest validation (happy path)
const manifest = makeManifest();
const ok = validateManifest(manifest);
assert.equal(ok.ok, true, ok.errors.join('; '));

// 2. Manifest validation (error path)
const bad = makeManifest();
bad.formatVersion = 2;
bad.id = 'X';
bad.models.push({ ...bad.models[0] }); // duplicate id/file
const badRes = validateManifest(bad);
assert.equal(badRes.ok, false);
assert.ok(badRes.errors.some((e) => e.includes('formatVersion')));
assert.ok(badRes.errors.some((e) => e.includes('duplikat')));
assert.ok(badRes.errors.some((e) => e.includes('id tidak valid')));

// 3. Path safety
assert.equal(isValidPackPath('manifest.json'), true);
assert.equal(isValidPackPath('models/pouch.glb'), true);
assert.equal(isValidPackPath('previews/cover.webp'), true);
assert.equal(isValidPackPath('../evil.glb'), false);
assert.equal(isValidPackPath('models/../evil.glb'), false);
assert.equal(isValidPackPath('models/sub/evil.glb'), false);
assert.equal(isValidPackPath('evil.js'), false);
assert.equal(isValidPackPath('previews/evil.svg'), false);

// 4. Build + parse roundtrip
const bytes = buildMoxpackBytes(manifest, makeFiles());
assert.equal(bytes[0], 0x50); // PK
assert.equal(bytes[1], 0x4b);

const parsed = await parseMoxpack(bytes);
assert.equal(parsed.manifest.id, manifest.id);
assert.equal(parsed.manifest.models.length, 1);
assert.equal(parsed.files.has('LICENSE.txt'), true);
assert.equal(parsed.files.has('models/pouch-100g.glb'), true);
assert.equal(parsed.files.has('previews/cover.png'), true);
assert.equal(parsed.files.has('manifest.json'), false);

const okRes = await validateMoxpack(bytes);
assert.equal(okRes.ok, true, okRes.errors.join('; '));
assert.equal(okRes.stats.modelCount, 1);

// 5. Missing LICENSE & disallowed file are rejected
const noLicense = makeFiles();
delete noLicense['LICENSE.txt'];
assert.throws(
  () => buildMoxpackBytes(manifest, noLicense),
  (err) => err instanceof MoxpackError && err.code === 'FILES_INVALID'
);

const evilFile = makeFiles();
evilFile['evil.js'] = enc.encode('alert(1)');
assert.throws(
  () => buildMoxpackBytes(manifest, evilFile),
  (err) => err instanceof MoxpackError && err.code === 'FILES_INVALID'
);

// 6. Invalid GLB header rejected
const badGlb = makeFiles();
badGlb['models/pouch-100g.glb'] = enc.encode('not a glb file at all');
assert.throws(
  () => buildMoxpackBytes(manifest, badGlb),
  (err) => err instanceof MoxpackError && err.code === 'FILES_INVALID'
);

// 7. SHA-256 verification
const hash = await sha256Hex(makeGlb());
if (hash) {
  const hashedManifest = makeManifest();
  hashedManifest.models[0].sha256 = hash;
  const hashedBytes = buildMoxpackBytes(hashedManifest, makeFiles());
  const verified = await validateMoxpack(hashedBytes);
  assert.equal(verified.ok, true, verified.errors.join('; '));

  const wrong = makeManifest();
  wrong.models[0].sha256 = '0'.repeat(64);
  const wrongBytes = buildMoxpackBytes(wrong, makeFiles());
  const wrongRes = await validateMoxpack(wrongBytes);
  assert.equal(wrongRes.ok, false);
  assert.ok(wrongRes.errors.some((e) => e.includes('sha256')));
}

// 8. Tampered ZIP byte fails CRC / parse
const tampered = new Uint8Array(bytes);
tampered[tampered.length - 10] = tampered[tampered.length - 10] ^ 0xff;
const tamperRes = await validateMoxpack(tampered);
assert.equal(tamperRes.ok, false);

console.log('moxpack: OK');
