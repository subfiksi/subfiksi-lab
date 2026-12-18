import assert from 'node:assert/strict';
import {
  getBrandPalettes,
  getBrandPrefs,
  togglePinBrand,
  toggleHideBrand,
  restoreAllHiddenBrands,
  resolveBrandPalettesForExport,
  addCustomBrand,
  removeCustomBrand,
  addColorToBrand,
  removeCustomColor,
} from '../brandPalettes.js';

const mem = new Map();
const mockStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
};

// 1. Built-in brands & exact hex codes
const base = getBrandPalettes(mockStorage);
assert.equal(base.length, 19);
const sub = base.find((b) => b.id === 'subfiksi');
const alf = base.find((b) => b.id === 'alfath');
const btr = base.find((b) => b.id === 'btr');
const k3p = base.find((b) => b.id === 'safety-k3');
const tiff = base.find((b) => b.id === 'tiffany');
assert.deepEqual(sub.colors.map((c) => c.hex), ['#1B1C1D', '#FEFEFE', '#FF6600', '#003380']);
assert.deepEqual(alf.colors.map((c) => c.hex), ['#FFFFFF', '#2F318B', '#E62129']);
assert.deepEqual(btr.colors.map((c) => c.hex), ['#019B4C', '#FEEF02']);
assert.deepEqual(k3p.colors.map((c) => c.hex), ['#008B45', '#F7D117', '#005DAA', '#D91E2A', '#FF6A00']);
assert.deepEqual(tiff.colors.map((c) => c.hex), ['#0ABAB5', '#00827E', '#F5F5F0']);

// 2. Pin (max 3 FIFO) & hide/restore preferences
assert.deepEqual(getBrandPrefs(mockStorage).pinned, ['subfiksi', 'alfath', 'btr']);
togglePinBrand('spotify', mockStorage);
assert.deepEqual(getBrandPrefs(mockStorage).pinned, ['alfath', 'btr', 'spotify']);
assert.equal(toggleHideBrand('netflix', mockStorage), true);
assert.ok(getBrandPrefs(mockStorage).hidden.includes('netflix'));
restoreAllHiddenBrands(mockStorage);
assert.equal(getBrandPrefs(mockStorage).hidden.length, 0);

// 3. Export brand context resolution
const btrOnly = resolveBrandPalettesForExport({ brandPalettes: base, contextBrandId: 'btr', whiteLabel: false });
assert.deepEqual(btrOnly.map((b) => b.id), ['btr']);
assert.deepEqual(resolveBrandPalettesForExport({ brandPalettes: base, contextBrandId: 'none' }), []);
const autoSpotify = resolveBrandPalettesForExport({ brandPalettes: base, contextBrandId: 'auto', activeBrandId: 'spotify', whiteLabel: true });
assert.equal(autoSpotify[0].id, 'spotify');
assert.ok(!autoSpotify.some((b) => b.id === 'subfiksi'));

// 4. Add custom color to built-in brand & custom brand
assert.equal(addColorToBrand('subfiksi', 'Abu Muda', '#d1d5db', mockStorage), true);
const bid = addCustomBrand('Kreasitendaqu', { name: 'Merah KSO', hex: '#d92626' }, mockStorage);
assert.ok(bid);
assert.equal(addColorToBrand(bid, 'Kuning', 'facc15', mockStorage), true);

const after = getBrandPalettes(mockStorage);
assert.equal(after.length, 20);
assert.equal(after.find((b) => b.id === 'subfiksi').colors.length, 5);
const kso = after.find((b) => b.id === bid);
assert.equal(kso.name, 'Kreasitendaqu');
assert.deepEqual(kso.colors.map((c) => c.hex), ['#D92626', '#FACC15']);

// 5. Remove custom color & custom brand
removeCustomColor('subfiksi', '#d1d5db', 'Abu Muda', mockStorage);
removeCustomBrand(bid, mockStorage);
const reset = getBrandPalettes(mockStorage);
assert.equal(reset.length, 19);
assert.equal(reset.find((b) => b.id === 'subfiksi').colors.length, 4);

console.log('brandPalettes: OK');
