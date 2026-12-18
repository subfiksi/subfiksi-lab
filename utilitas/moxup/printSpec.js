// Print production specification extractor (HEX, RGB, estimated CMYK, brand names, fonts, assets)
// and A4 summary sheet canvas renderer for Multi-Page PDF & Print ZIP packages.

export function normHex6(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) return '#' + [...s].map((c) => c + c).join('').toUpperCase();
  if (/^[0-9a-f]{6}$/i.test(s)) return '#' + s.toUpperCase();
  return null;
}

export function hexToRgb(hex) {
  const h = normHex6(hex) || '#000000';
  return {
    r: parseInt(h.slice(1, 3), 16),
    g: parseInt(h.slice(3, 5), 16),
    b: parseInt(h.slice(5, 7), 16),
  };
}

export function rgbToCmyk(r, g, b) {
  const rp = r / 255, gp = g / 255, bp = b / 255;
  const k = 1 - Math.max(rp, gp, bp);
  if (k >= 0.9999) return { c: 0, m: 0, y: 0, k: 100 };
  const denom = 1 - k;
  return {
    c: Math.round(((1 - rp - k) / denom) * 100),
    m: Math.round(((1 - gp - k) / denom) * 100),
    y: Math.round(((1 - bp - k) / denom) * 100),
    k: Math.round(k * 100),
  };
}

function findBrandColor(hex, brandPalettes = []) {
  const target = normHex6(hex);
  if (!target) return null;
  for (const brand of brandPalettes) {
    for (const c of brand.colors || []) {
      if (normHex6(c.hex) === target) return `${c.name} (${brand.name})`;
    }
  }
  return null;
}

export function collectPrintSpec({
  model,
  dieline,
  layers = [],
  bodyColor = '#ffffff',
  colors = null,
  shirt = null,
  tentColors = null,
  brandPalettes = [],
  dpi = 150,
  printSize = null,
}) {
  const colorMap = new Map();
  const addColor = (rawHex, role) => {
    const hex = normHex6(rawHex);
    if (!hex) return;
    if (!colorMap.has(hex)) {
      const rgb = hexToRgb(hex);
      colorMap.set(hex, {
        hex,
        rgb,
        cmyk: rgbToCmyk(rgb.r, rgb.g, rgb.b),
        brandName: findBrandColor(hex, brandPalettes),
        roles: [],
      });
    }
    const entry = colorMap.get(hex);
    if (role && !entry.roles.includes(role)) entry.roles.push(role);
  };

  // 1. Base product & parts colors
  addColor(bodyColor, model?.cat === 'apparel' ? 'Kain Utama' : model?.banner ? 'Kain Dasar' : 'Warna Dasar Produk');
  if (colors?.two && model?.twoTone) {
    addColor(colors.inner, 'Bagian Dalam');
    addColor(colors.handle, 'Gagang');
  }
  const partVals = colors?.parts?.[model?.id] || {};
  for (const [key, p] of Object.entries(model?.parts || {})) {
    const hex = tentColors?.[key] || partVals[key] || p.color;
    addColor(hex, p.label || key);
  }
  for (const [key, z] of Object.entries(model?.zones || {})) {
    addColor(partVals[key] || z.color, z.label || key);
  }
  if (model?.cat === 'apparel' && shirt) {
    const bodyHex = normHex6(bodyColor);
    const shirtPairs = [
      ['Belakang', shirt.splitBack ? shirt.back : null],
      ['Kerah', shirt.collar],
      ['Lengan Kiri', shirt.splitSides ? shirt.sleeveL : shirt.sleeve],
      ['Lengan Kanan', shirt.splitSides ? shirt.sleeveR : null],
      ['Manset / List Lengan', shirt.splitSides ? shirt.cuffL : shirt.cuff],
      ['List Bawah', shirt.hem],
      ['Plaket', shirt.placket],
      ['Saku', shirt.pocket],
    ];
    for (const [label, hex] of shirtPairs) {
      if (hex && normHex6(hex) !== bodyHex) addColor(hex, label);
    }
  }

  // 2. Visible design layers: colors, fonts, and uploaded image references
  const fontMap = new Map();
  const assetRefs = [];
  const seenAssets = new Set();

  for (const L of layers) {
    if (!L || !L.visible) continue;
    const tag = L.name || (L.type === 'text' ? 'Teks' : 'Elemen');
    if (L.type === 'shape') {
      if (L.shape !== 'line' && (L.fillMode || 'solid') !== 'none') {
        addColor(L.fillColor || '#003380', `Isi ${tag}`);
        if (L.fillMode === 'gradient') addColor(L.fillColor2 || '#FF6600', `Gradien 2 ${tag}`);
      }
      if (L.shape === 'line' || (L.stroke ?? 0) > 0.001) {
        addColor(L.strokeColor || '#14171F', `Garis ${tag}`);
      }
    } else if (L.type === 'text') {
      addColor(L.color || '#14171F', `Teks "${(L.text || '').trim().slice(0, 18) || 'Teks'}"`);
      if ((L.stroke ?? 0) > 0.001) addColor(L.strokeColor || '#FFFFFF', `Tepi Teks`);
      const fontKey = `${L.font}|${L.bold ? 1 : 0}|${L.italic ? 1 : 0}`;
      if (!fontMap.has(fontKey)) {
        fontMap.set(fontKey, {
          font: L.font || 'Plus Jakarta Sans',
          bold: !!L.bold,
          italic: !!L.italic,
          sample: (L.text || '').replace(/\s+/g, ' ').trim().slice(0, 32),
        });
      }
    } else if (L.type === 'image') {
      if (L.tintMode === 'custom') addColor(L.tintColor || '#FF6600', `Tint Logo ${tag}`);
      else if (L.tintMode === 'white') addColor('#FFFFFF', `Tint Putih ${tag}`);
      else if (L.tintMode === 'black') addColor('#000000', `Tint Hitam ${tag}`);
      if (L.asset && !seenAssets.has(L.asset)) {
        seenAssets.add(L.asset);
        assetRefs.push({ assetId: L.asset, name: L.name || `Logo_${assetRefs.length + 1}` });
      }
    }
  }

  return {
    productName: model?.name || 'Produk',
    productId: model?.id || 'product',
    widthCm: dieline?.widthCm || model?.widthCm || model?.realCm || 20,
    heightCm: dieline?.heightCm || model?.realCm || 20,
    dpi,
    printSize,
    metaSpecs: dieline?.metaSpecs || [],
    colors: [...colorMap.values()],
    fonts: [...fontMap.values()],
    assetRefs,
  };
}

export function formatPrintSpecText(spec, { whiteLabel = !!spec?.whiteLabel } = {}) {
  const lines = [];
  lines.push('===================================================');
  lines.push(whiteLabel ? 'SPESIFIKASI PRODUKSI & CETAK' : 'SPESIFIKASI PRODUKSI & CETAK — MOXUP STUDIO');
  lines.push('===================================================');
  lines.push(`Produk          : ${spec.productName}`);
  lines.push(`Ukuran Jadi     : ${spec.widthCm} x ${spec.heightCm} cm`);
  if (spec.printSize) {
    lines.push(`Resolusi Render : ${spec.printSize.w} x ${spec.printSize.h} px (~${spec.printSize.effectiveDpi} DPI)`);
  }
  for (const m of spec.metaSpecs || []) lines.push(`Catatan Pola    : ${m}`);
  lines.push('');

  lines.push('--- DAFTAR WARNA (HEX / RGB / ESTIMASI CMYK) ---');
  spec.colors.forEach((c, i) => {
    const brand = c.brandName ? ` [${c.brandName}]` : '';
    const rgbStr = `rgb(${c.rgb.r}, ${c.rgb.g}, ${c.rgb.b})`;
    const cmykStr = `C:${c.cmyk.c}% M:${c.cmyk.m}% Y:${c.cmyk.y}% K:${c.cmyk.k}%`;
    lines.push(`${i + 1}. ${c.hex}${brand} — ${c.roles.join(', ')}`);
    lines.push(`   RGB: ${rgbStr} | CMYK (est.): ${cmykStr}`);
  });
  lines.push('');

  if (spec.fonts.length) {
    lines.push('--- FONT YANG DIGUNAKAN ---');
    spec.fonts.forEach((f, i) => {
      const style = [f.bold ? 'Bold' : 'Regular', f.italic ? 'Italic' : ''].filter(Boolean).join(' ');
      lines.push(`${i + 1}. ${f.font} (${style}) — "${f.sample}"`);
    });
    lines.push('');
  }

  if (spec.assetFiles?.length) {
    lines.push('--- LAMPIRAN ASET LOGO, GRUP & ORNAMEN (folder assets/) ---');
    spec.assetFiles.forEach((a, i) => {
      const kind = a.kind ? ` [${a.kind}]` : '';
      const dims = a.w && a.h ? ` (${a.w} x ${a.h} px)` : '';
      lines.push(`${i + 1}. ${a.path}${kind}${dims}`);
    });
    lines.push('');
  }

  lines.push('Catatan: Nilai CMYK di atas adalah konversi standar dari RGB/HEX.');
  lines.push('Untuk warna brand presisi, mohon cocokkan dengan panduan HEX / Pantone.');
  if (!whiteLabel) {
    lines.push('');
    lines.push('---------------------------------------------------');
    lines.push(`${SUBFIKSI_COPYRIGHT} (${SUBFIKSI_WEBSITE})`);
    lines.push('Dibuat dengan MOXUP 3D Studio');
  }
  return lines.join('\n');
}

export const SUBFIKSI_COPYRIGHT = '© 2026 Subfiksi · subfiksi.com';
export const SUBFIKSI_WEBSITE = 'https://subfiksi.com';

export const PREVIEW_POSES = [
  { label: '1 · Depan', az: 0, el: 10, dist: 0.82 },
  { label: '2 · Serong Kanan', az: 38, el: 16, dist: 0.82 },
  { label: '3 · Serong Kiri', az: -38, el: 16, dist: 0.82 },
  { label: '4 · Belakang / Atas', az: 150, el: 22, dist: 0.82 },
];

export function buildPreviewCollageCanvas(shots = []) {
  const valid = (shots || []).filter((s) => s?.canvas && s.canvas.width > 0 && s.canvas.height > 0);
  if (!valid.length) return null;
  if (valid.length === 1) return valid[0].canvas;

  const cols = 2;
  const rows = Math.ceil(valid.length / cols);
  const tileW = 900;
  const tileH = 675;
  const gap = 24;
  const pad = 24;
  const W = pad * 2 + cols * tileW + (cols - 1) * gap;
  const H = pad * 2 + rows * tileH + (rows - 1) * gap;

  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#f1f5f9';
  g.fillRect(0, 0, W, H);

  valid.forEach((shot, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = pad + col * (tileW + gap);
    const y = pad + row * (tileH + gap);

    g.fillStyle = '#ffffff';
    g.strokeStyle = '#cbd5e1';
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(x, y, tileW, tileH, 18);
    g.fill();
    g.stroke();

    const innerPad = 14;
    const aw = tileW - innerPad * 2;
    const ah = tileH - innerPad * 2;
    const sc = Math.min(aw / shot.canvas.width, ah / shot.canvas.height);
    const dw = shot.canvas.width * sc;
    const dh = shot.canvas.height * sc;
    g.save();
    g.beginPath();
    g.roundRect(x + 2, y + 2, tileW - 4, tileH - 4, 16);
    g.clip();
    g.drawImage(shot.canvas, x + (tileW - dw) / 2, y + (tileH - dh) / 2, dw, dh);
    g.restore();

    if (shot.label) {
      g.font = '700 20px "Plus Jakarta Sans", Arial, sans-serif';
      const tw = g.measureText(shot.label).width;
      const pw = tw + 24;
      const ph = 34;
      g.fillStyle = 'rgba(22, 23, 26, 0.84)';
      g.beginPath();
      g.roundRect(x + 16, y + 16, pw, ph, 10);
      g.fill();
      g.fillStyle = '#ffffff';
      g.textBaseline = 'middle';
      g.fillText(shot.label, x + 28, y + 16 + ph / 2);
    }
  });

  return cv;
}

export function sanitizeAssetName(name, idx) {
  const base = String(name || `logo-${idx + 1}`)
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return `${String(idx + 1).padStart(2, '0')}-${base || 'logo'}`;
}

export function renderSpecSummaryCanvas({ spec, previewCanvas = null, brandLogo = null, whiteLabel = false, width = 1654, height = 2339 }) {
  const cv = document.createElement('canvas');
  cv.width = width;
  cv.height = height;
  const g = cv.getContext('2d');
  const s = width / 1654;

  // Clean white A4 background
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, width, height);

  const pad = Math.round(86 * s);
  const innerW = width - pad * 2;
  let y = Math.round(76 * s);

  if (!whiteLabel) {
    // Subfiksi brand logo at top-right header (official box+wordmark or crisp geometric fallback)
    const logoH = Math.round(46 * s);
    if (brandLogo && (brandLogo.naturalWidth || brandLogo.width) > 0) {
      const bw = brandLogo.naturalWidth || brandLogo.width;
      const bh = brandLogo.naturalHeight || brandLogo.height || 1;
      const logoW = logoH * (bw / bh);
      g.drawImage(brandLogo, width - pad - logoW, y + Math.round(4 * s), logoW, logoH);
    } else {
      const boxSz = Math.round(36 * s);
      g.font = `900 ${Math.round(30 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
      const wordW = g.measureText('SUBFIKSI').width;
      const startX = width - pad - boxSz - Math.round(12 * s) - wordW;
      g.fillStyle = '#FF6600';
      g.fillRect(startX, y + Math.round(6 * s), boxSz, boxSz);
      g.fillStyle = '#003380';
      g.textBaseline = 'top';
      g.fillText('SUBFIKSI', startX + boxSz + Math.round(12 * s), y + Math.round(9 * s));
    }
  }

  // Header
  g.fillStyle = '#0f172a';
  g.font = `800 ${Math.round(40 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
  g.textBaseline = 'top';
  g.fillText('LEMBAR SPESIFIKASI CETAK', pad, y);
  y += Math.round(52 * s);

  g.fillStyle = '#475569';
  g.font = `600 ${Math.round(23 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
  const dimLine = `${spec.productName} · Ukuran ${spec.widthCm} × ${spec.heightCm} cm`
    + (spec.printSize ? ` · ${spec.printSize.w} × ${spec.printSize.h} px (~${spec.printSize.effectiveDpi} DPI)` : '');
  g.fillText(dimLine, pad, y);
  y += Math.round(40 * s);

  g.strokeStyle = '#e2e8f0';
  g.lineWidth = Math.max(2, 2 * s);
  g.beginPath();
  g.moveTo(pad, y);
  g.lineTo(width - pad, y);
  g.stroke();
  y += Math.round(24 * s);

  // 3D Multi-Pose Preview Card
  const boxH = Math.round(860 * s);
  g.fillStyle = '#f8fafc';
  g.strokeStyle = '#cbd5e1';
  g.lineWidth = Math.max(1.5, 2 * s);
  g.beginPath();
  g.roundRect(pad, y, innerW, boxH, Math.round(22 * s));
  g.fill();
  g.stroke();

  if (previewCanvas && previewCanvas.width > 0 && previewCanvas.height > 0) {
    const padIn = Math.round(20 * s);
    const availW = innerW - padIn * 2;
    const availH = boxH - padIn * 2;
    const sc = Math.min(availW / previewCanvas.width, availH / previewCanvas.height);
    const dw = previewCanvas.width * sc;
    const dh = previewCanvas.height * sc;
    g.drawImage(previewCanvas, pad + (innerW - dw) / 2, y + (boxH - dh) / 2, dw, dh);
  }
  y += boxH + Math.round(32 * s);

  // Color Palette Table
  g.fillStyle = '#0f172a';
  g.font = `800 ${Math.round(26 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
  g.fillText(`RINCIAN WARNA (${spec.colors.length})`, pad, y);
  y += Math.round(40 * s);

  const cols = 2;
  const colGap = Math.round(24 * s);
  const cardW = (innerW - colGap) / cols;
  const cardH = Math.round(86 * s);
  const maxColors = Math.min(spec.colors.length, 10);

  for (let i = 0; i < maxColors; i++) {
    const c = spec.colors[i];
    const colIdx = i % cols;
    const rowIdx = Math.floor(i / cols);
    const cx = pad + colIdx * (cardW + colGap);
    const cy = y + rowIdx * (cardH + Math.round(14 * s));

    g.fillStyle = '#f8fafc';
    g.strokeStyle = '#e2e8f0';
    g.lineWidth = Math.max(1, 1.5 * s);
    g.beginPath();
    g.roundRect(cx, cy, cardW, cardH, Math.round(14 * s));
    g.fill();
    g.stroke();

    const swSize = Math.round(56 * s);
    const swX = cx + Math.round(15 * s);
    const swY = cy + (cardH - swSize) / 2;
    g.fillStyle = c.hex;
    g.strokeStyle = 'rgba(15, 23, 42, 0.16)';
    g.beginPath();
    g.roundRect(swX, swY, swSize, swSize, Math.round(10 * s));
    g.fill();
    g.stroke();

    const tx = swX + swSize + Math.round(16 * s);
    g.fillStyle = '#0f172a';
    g.font = `800 ${Math.round(20 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
    const head = c.brandName ? `${c.hex} · ${c.brandName}` : c.hex;
    g.fillText(head, tx, cy + Math.round(13 * s), cardW - swSize - Math.round(44 * s));

    g.fillStyle = '#475569';
    g.font = `600 ${Math.round(16.5 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
    g.fillText(`CMYK ${c.cmyk.c}/${c.cmyk.m}/${c.cmyk.y}/${c.cmyk.k} · ${c.roles.join(', ')}`, tx, cy + Math.round(44 * s), cardW - swSize - Math.round(44 * s));
  }

  const rows = Math.ceil(maxColors / cols);
  y += rows * (cardH + Math.round(14 * s)) + Math.round(22 * s);

  const footerTop = height - Math.round(78 * s);

  // Fonts & Assets Summary Box
  if (y + Math.round(150 * s) < footerTop) {
    const fh = Math.min(Math.round(215 * s), footerTop - y - Math.round(18 * s));
    g.fillStyle = '#f8fafc';
    g.strokeStyle = '#e2e8f0';
    g.beginPath();
    g.roundRect(pad, y, innerW, fh, Math.round(16 * s));
    g.fill();
    g.stroke();

    let fy = y + Math.round(20 * s);
    const fx = pad + Math.round(24 * s);
    g.fillStyle = '#0f172a';
    g.font = `800 ${Math.round(21 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
    g.fillText('FONT & ASET LOGO', fx, fy);
    fy += Math.round(32 * s);

    g.fillStyle = '#334155';
    g.font = `500 ${Math.round(18 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
    const fontList = spec.fonts.length
      ? spec.fonts.map((f) => `${f.font}${f.bold ? ' Bold' : ''}${f.italic ? ' Italic' : ''}`).join(', ')
      : 'Tidak ada teks';
    g.fillText(`Font: ${fontList}`, fx, fy, innerW - Math.round(48 * s));
    fy += Math.round(30 * s);

    const assetList = spec.assetRefs?.length
      ? spec.assetRefs.map((a) => a.name).join(', ')
      : 'Tidak ada gambar/logo eksternal';
    g.fillText(`Logo / Gambar: ${assetList}`, fx, fy, innerW - Math.round(48 * s));
    fy += Math.round(30 * s);

    for (const sp of (spec.metaSpecs || []).slice(0, 2)) {
      if (fy + Math.round(26 * s) < y + fh) {
        g.fillText(sp, fx, fy, innerW - Math.round(48 * s));
        fy += Math.round(26 * s);
      }
    }
  }

  // Footer
  g.strokeStyle = '#e2e8f0';
  g.lineWidth = Math.max(1.5, 1.5 * s);
  g.beginPath();
  g.moveTo(pad, footerTop);
  g.lineTo(width - pad, footerTop);
  g.stroke();

  g.fillStyle = '#334155';
  g.font = `700 ${Math.round(18 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
  g.textBaseline = 'top';
  g.fillText(whiteLabel ? `${spec.productName} · ${spec.widthCm} × ${spec.heightCm} cm` : SUBFIKSI_COPYRIGHT, pad, footerTop + Math.round(18 * s));

  g.fillStyle = '#64748b';
  g.font = `600 ${Math.round(17 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
  const rightTag = whiteLabel ? 'Dokumen Spesifikasi Cetak' : 'MOXUP 3D Studio · https://subfiksi.com';
  const rw = g.measureText(rightTag).width;
  g.fillText(rightTag, width - pad - rw, footerTop + Math.round(18 * s));

  return cv;
}

function drawContained(g, img, rx, ry, rw, rh, pad = 16) {
  if (!img || !img.width || !img.height) return;
  const aw = Math.max(8, rw - pad * 2);
  const ah = Math.max(8, rh - pad * 2);
  const sc = Math.min(aw / img.width, ah / img.height);
  const dw = img.width * sc;
  const dh = img.height * sc;
  g.drawImage(img, rx + (rw - dw) / 2, ry + (rh - dh) / 2, dw, dh);
}

/**
 * Renders one A4 Landscape proposal sheet combining 2D Blueprint (with dimensions)
 * and 4-pose 3D Mockup collage for office logistics / procurement review.
 */
export function renderLogisticsPageCanvas({
  spec,
  projectName = '',
  proposalTitle = '',
  blueprintCanvas = null,
  previewCanvas = null,
  brandLogo = null,
  whiteLabel = false,
  pageNum = 1,
  totalPages = 1,
  width = 2339,
  height = 1654,
}) {
  const cv = document.createElement('canvas');
  cv.width = width;
  cv.height = height;
  const g = cv.getContext('2d');
  const s = width / 2339;

  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, width, height);

  const pad = Math.round(80 * s);
  const innerW = width - pad * 2;
  const yTop = Math.round(62 * s);

  const logoH = Math.round(42 * s);
  const logoRightY = yTop;
  if (!whiteLabel) {
    // Top-right Subfiksi logo
    if (brandLogo && (brandLogo.naturalWidth || brandLogo.width) > 0) {
      const bw = brandLogo.naturalWidth || brandLogo.width;
      const bh = brandLogo.naturalHeight || brandLogo.height || 1;
      const logoW = logoH * (bw / bh);
      g.drawImage(brandLogo, width - pad - logoW, logoRightY, logoW, logoH);
    } else {
      const boxSz = Math.round(34 * s);
      g.font = `900 ${Math.round(28 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
      const wordW = g.measureText('SUBFIKSI').width;
      const startX = width - pad - boxSz - Math.round(10 * s) - wordW;
      g.fillStyle = '#FF6600';
      g.fillRect(startX, logoRightY + Math.round(4 * s), boxSz, boxSz);
      g.fillStyle = '#003380';
      g.textBaseline = 'top';
      g.fillText('SUBFIKSI', startX + boxSz + Math.round(10 * s), logoRightY + Math.round(7 * s));
    }
  }

  const pageLabel = `Item ${pageNum} dari ${totalPages}`;
  g.font = `700 ${Math.round(18 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
  const plW = g.measureText(pageLabel).width + Math.round(26 * s);
  const plH = Math.round(32 * s);
  const plX = width - pad - plW;
  const plY = whiteLabel ? (yTop + Math.round(8 * s)) : (logoRightY + logoH + Math.round(12 * s));
  g.fillStyle = '#16171a';
  g.beginPath();
  g.roundRect(plX, plY, plW, plH, Math.round(16 * s));
  g.fill();
  g.fillStyle = '#ffffff';
  g.textBaseline = 'middle';
  g.fillText(pageLabel, plX + Math.round(13 * s), plY + plH / 2);

  // Top-left header: Kicker + Project Name + Spec Summary
  const kicker = proposalTitle ? `PRATINJAU DESAIN · ${proposalTitle.toUpperCase()}` : 'PRATINJAU DESAIN & SPESIFIKASI PRODUK';
  g.fillStyle = whiteLabel ? '#475569' : '#FF6600';
  g.font = `800 ${Math.round(17 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
  g.textBaseline = 'top';
  g.fillText(kicker, pad, yTop);

  const mainTitle = projectName || spec?.productName || 'Desain Produk';
  g.fillStyle = '#0f172a';
  g.font = `800 ${Math.round(38 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
  g.fillText(mainTitle, pad, yTop + Math.round(26 * s), innerW - Math.round(360 * s));

  const subParts = [
    spec?.productName,
    spec ? `Ukuran Jadi: ${spec.widthCm} × ${spec.heightCm} cm` : '',
    ...(spec?.metaSpecs || []).filter((m) => /^Sisi Cetak:/i.test(m)),
  ].filter(Boolean);
  g.fillStyle = '#475569';
  g.font = `600 ${Math.round(20 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
  g.fillText(subParts.join('  ·  '), pad, yTop + Math.round(74 * s), innerW - Math.round(320 * s));

  const headerLineY = yTop + Math.round(114 * s);
  g.strokeStyle = '#e2e8f0';
  g.lineWidth = Math.max(2, 2 * s);
  g.beginPath();
  g.moveTo(pad, headerLineY);
  g.lineTo(width - pad, headerLineY);
  g.stroke();

  // Main 2-column grid: Left = 2D Pattern & Dimensions, Right = 3D Multi-Angle Mockup
  const stageY = headerLineY + Math.round(22 * s);
  const footerTop = height - Math.round(70 * s);
  const specStripH = Math.round(142 * s);
  const stageH = footerTop - specStripH - Math.round(20 * s) - stageY;
  const colGap = Math.round(26 * s);
  const leftW = Math.round(innerW * 0.44);
  const rightW = innerW - leftW - colGap;
  const leftX = pad;
  const rightX = pad + leftW + colGap;

  const drawPanel = (x, y, w, h, heading, contentCanvas) => {
    g.fillStyle = '#f8fafc';
    g.strokeStyle = '#cbd5e1';
    g.lineWidth = Math.max(1.5, 2 * s);
    g.beginPath();
    g.roundRect(x, y, w, h, Math.round(20 * s));
    g.fill();
    g.stroke();

    const headH = Math.round(46 * s);
    g.fillStyle = '#eef2f6';
    g.beginPath();
    g.roundRect(x + 1, y + 1, w - 2, headH, [Math.round(19 * s), Math.round(19 * s), 0, 0]);
    g.fill();

    g.fillStyle = '#1e293b';
    g.font = `800 ${Math.round(18 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
    g.textBaseline = 'middle';
    g.fillText(heading, x + Math.round(20 * s), y + headH / 2);

    drawContained(g, contentCanvas, x, y + headH, w, h - headH, Math.round(16 * s));
  };

  drawPanel(leftX, stageY, leftW, stageH, 'POLA DESAIN 2D & UKURAN', blueprintCanvas);
  drawPanel(rightX, stageY, rightW, stageH, 'PRATINJAU MOCKUP 3D (DEPAN, SAMPING & BELAKANG)', previewCanvas);

  // Bottom Spec & Color Palette Strip
  const specY = stageY + stageH + Math.round(18 * s);
  g.fillStyle = '#f8fafc';
  g.strokeStyle = '#e2e8f0';
  g.lineWidth = Math.max(1.5, 1.5 * s);
  g.beginPath();
  g.roundRect(pad, specY, innerW, specStripH, Math.round(16 * s));
  g.fill();
  g.stroke();

  g.fillStyle = '#0f172a';
  g.font = `800 ${Math.round(18 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
  g.textBaseline = 'top';
  g.fillText(`WARNA (${spec?.colors?.length || 0}) & CATATAN PRODUKSI`, pad + Math.round(22 * s), specY + Math.round(16 * s));

  const colors = (spec?.colors || []).slice(0, 6);
  const chipGap = Math.round(14 * s);
  const chipW = colors.length ? Math.min(Math.round(335 * s), Math.floor((innerW - Math.round(44 * s) - (colors.length - 1) * chipGap) / colors.length)) : 0;
  const chipH = Math.round(46 * s);
  const chipY = specY + Math.round(46 * s);

  colors.forEach((c, idx) => {
    const cx = pad + Math.round(22 * s) + idx * (chipW + chipGap);
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#e2e8f0';
    g.beginPath();
    g.roundRect(cx, chipY, chipW, chipH, Math.round(10 * s));
    g.fill();
    g.stroke();

    const sw = Math.round(28 * s);
    g.fillStyle = c.hex;
    g.strokeStyle = 'rgba(15,23,42,0.18)';
    g.beginPath();
    g.roundRect(cx + Math.round(9 * s), chipY + (chipH - sw) / 2, sw, sw, Math.round(6 * s));
    g.fill();
    g.stroke();

    g.fillStyle = '#0f172a';
    g.font = `800 ${Math.round(15 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
    g.textBaseline = 'top';
    const lbl = c.brandName ? `${c.hex} · ${c.brandName}` : c.hex;
    g.fillText(lbl, cx + Math.round(44 * s), chipY + Math.round(7 * s), chipW - Math.round(52 * s));
    g.fillStyle = '#64748b';
    g.font = `600 ${Math.round(13 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
    g.fillText(c.roles.join(', '), cx + Math.round(44 * s), chipY + Math.round(25 * s), chipW - Math.round(52 * s));
  });

  const noteY = specY + Math.round(104 * s);
  const notes = [
    ...(spec?.metaSpecs || []).slice(0, 3),
    spec?.fonts?.length ? `Font: ${spec.fonts.map((f) => f.font).join(', ')}` : null,
  ].filter(Boolean).join('   |   ');
  g.fillStyle = '#475569';
  g.font = `600 ${Math.round(15 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
  g.textBaseline = 'top';
  g.fillText(notes, pad + Math.round(22 * s), noteY, innerW - Math.round(44 * s));

  // Footer
  g.strokeStyle = '#e2e8f0';
  g.lineWidth = Math.max(1.5, 1.5 * s);
  g.beginPath();
  g.moveTo(pad, footerTop);
  g.lineTo(width - pad, footerTop);
  g.stroke();

  g.fillStyle = '#334155';
  g.font = `700 ${Math.round(17 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
  g.textBaseline = 'top';
  const leftFooter = whiteLabel ? (proposalTitle || mainTitle || 'Pratinjau Desain & Spesifikasi') : SUBFIKSI_COPYRIGHT;
  g.fillText(leftFooter, pad, footerTop + Math.round(18 * s));

  const rightFooter = whiteLabel
    ? `Pratinjau Desain & Spesifikasi · Hal. ${pageNum}/${totalPages}`
    : `Pratinjau Desain & Spesifikasi · MOXUP 3D Studio · Hal. ${pageNum}/${totalPages}`;
  g.fillStyle = '#64748b';
  g.font = `600 ${Math.round(16 * s)}px "Plus Jakarta Sans", Arial, sans-serif`;
  const rfw = g.measureText(rightFooter).width;
  g.fillText(rightFooter, width - pad - rfw, footerTop + Math.round(18 * s));

  return cv;
}
