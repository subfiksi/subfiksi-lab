import assert from 'node:assert/strict';
import { buildMultiPagePdf, buildMultiProjectLogisticsPdf, renderBlueprintCanvasForExport } from '../printExport.js';
import { rgbToCmyk, collectPrintSpec, formatPrintSpecText, sanitizeAssetName, PREVIEW_POSES, SUBFIKSI_COPYRIGHT, renderLogisticsPageCanvas } from '../printSpec.js';
import { BRAND_PALETTES } from '../presets.js';

// CMYK conversion checks
assert.deepEqual(rgbToCmyk(0, 0, 0), { c: 0, m: 0, y: 0, k: 100 });
assert.deepEqual(rgbToCmyk(255, 255, 255), { c: 0, m: 0, y: 0, k: 0 });
assert.deepEqual(rgbToCmyk(255, 0, 0), { c: 0, m: 100, y: 100, k: 0 });

// Color, font, and asset collection
const spec = collectPrintSpec({
  model: {
    id: 'umbul-umbul', name: 'Umbul-umbul', cat: 'booth',
    parts: { tiang: { label: 'Tiang', color: '#cbd5e1' } },
  },
  dieline: { widthCm: 80, heightCm: 300, metaSpecs: ['Potongan Lengkung Atas'] },
  bodyColor: '#003380',
  colors: { parts: { 'umbul-umbul': { tiang: '#1B1C1D' } } },
  brandPalettes: BRAND_PALETTES,
  dpi: 150,
  printSize: { w: 2987, h: 11200, effectiveDpi: 95 },
  layers: [
    {
      id: 'L1', visible: true, type: 'shape', shape: 'rect', name: 'Latar',
      fillMode: 'gradient', fillColor: '#FF6600', fillColor2: '#FFFFFF', stroke: 0.05, strokeColor: '#019B4C',
    },
    {
      id: 'L2', visible: true, type: 'text', text: 'PROMO AKHIR TAHUN', font: 'Bebas Neue', bold: true, italic: false, color: '#FEFEFE', stroke: 0,
    },
    {
      id: 'L3', visible: true, type: 'image', asset: 'img1', name: 'Logo_Subfiksi.png', tintMode: 'none',
    },
  ],
});

assert.ok(spec.colors.some((c) => c.hex === '#003380' && c.brandName === 'Fiksiblu (Subfiksi)'));
assert.ok(spec.colors.some((c) => c.hex === '#FF6600' && c.brandName === 'Suboren (Subfiksi)'));
assert.ok(spec.colors.some((c) => c.hex === '#019B4C' && c.brandName === 'BTR Green (BTR)'));
assert.equal(spec.fonts.length, 1);
assert.equal(spec.fonts[0].font, 'Bebas Neue');
assert.equal(spec.assetRefs.length, 1);
assert.equal(sanitizeAssetName('Logo Subfiksi!.png', 0), '01-logo-subfiksi');

spec.assetFiles = [{ path: 'assets/01-logo-subfiksi.png', w: 1200, h: 400 }];
const txt = formatPrintSpecText(spec);
assert.ok(txt.includes('Fiksiblu (Subfiksi)') && txt.includes('Bebas Neue') && txt.includes('assets/01-logo-subfiksi.png'));
assert.ok(txt.includes(SUBFIKSI_COPYRIGHT) && txt.includes('https://subfiksi.com'));
assert.equal(PREVIEW_POSES.length, 4);

// White-label / non-Subfiksi output strips all Subfiksi & MOXUP Studio branding
const wlSpec = collectPrintSpec({
  model: {
    id: 'umbul-umbul', name: 'Umbul-umbul', cat: 'booth',
    parts: { tiang: { label: 'Tiang', color: '#cbd5e1' } },
  },
  dieline: { widthCm: 80, heightCm: 300, metaSpecs: ['Potongan Lengkung Atas'] },
  bodyColor: '#FFFFFF',
  colors: { parts: { 'umbul-umbul': { tiang: '#1B1C1D' } } },
  brandPalettes: BRAND_PALETTES.filter((b) => b.id !== 'subfiksi'),
  dpi: 150,
  layers: [{ id: 'L1', visible: true, type: 'shape', shape: 'rect', name: 'Aksen', fillColor: '#019B4C' }],
});
assert.ok(!wlSpec.colors.some((c) => /subfiksi/i.test(c.brandName || '')), 'Subfiksi color tags excluded in white-label mode');
assert.ok(wlSpec.colors.some((c) => c.hex === '#019B4C' && c.brandName === 'BTR Green (BTR)'));
const wlTxt = formatPrintSpecText(wlSpec, { whiteLabel: true });
assert.ok(!/subfiksi|moxup/i.test(wlTxt), 'White-label spec text must contain no Subfiksi or MOXUP branding');
assert.ok(wlTxt.includes('SPESIFIKASI PRODUKSI & CETAK'));

// Multi-page PDF writer check (3 pages with distinct MediaBox sizes)
const dummyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
const pdf3 = buildMultiPagePdf([
  { jpegBytes: dummyJpeg, imgW: 1654, imgH: 2339, pageWcm: 21, pageHcm: 29.7 },
  { jpegBytes: dummyJpeg, imgW: 1140, imgH: 3975, pageWcm: 91.2, pageHcm: 318 },
  { jpegBytes: dummyJpeg, imgW: 2987, imgH: 11200, pageWcm: 80, pageHcm: 300 },
]);
const pdfStr = Buffer.from(pdf3).toString('latin1');
assert.ok(pdfStr.startsWith('%PDF-1.4\n'));
assert.ok(pdfStr.includes('/Kids [3 0 R 6 0 R 9 0 R] /Count 3'), 'Must list 3 pages in Pages tree');
assert.ok(pdfStr.includes('xref\n0 12\n') && pdfStr.trimEnd().endsWith('%%EOF'));

// Multi-project logistics PDF (A4 Landscape 29.7 x 21 cm per selected saved item)
assert.equal(typeof renderLogisticsPageCanvas, 'function');
assert.equal(typeof renderBlueprintCanvasForExport, 'function');
assert.equal(buildMultiProjectLogisticsPdf([]), null);
const logPdf = buildMultiProjectLogisticsPdf([
  { width: 2339, height: 1654, toDataURL: () => 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2w==' },
  { width: 2339, height: 1654, toDataURL: () => 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2w==' },
]);
assert.ok(logPdf instanceof Blob && logPdf.type === 'application/pdf');
const logPdfText = Buffer.from(await logPdf.arrayBuffer()).toString('latin1');
assert.ok(logPdfText.includes('/Count 2') && logPdfText.includes('841.89 595.28'), 'A4 Landscape MediaBox (29.7 x 21 cm) expected');

console.log('printPackage (multi-page PDF + specs + CMYK): OK');
