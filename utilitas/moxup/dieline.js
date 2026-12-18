// Pure 2D Dieline / Blueprint geometry & dimensions for every MOXUP product.
// Coordinates are normalized (0..1) in top-left Canvas/SVG space (y = 0 at top, y = 1 at bottom).
// Pure ES module: no DOM, no three.js — usable in both browser and Node tests.
import { getGarmentPattern } from './uvPattern.js';
import { BANNER_SHAPES, bannerOutlinePolygons, bannerPanelMetrics } from './bannerShapes.js';
import { k3Dimensions, k3OutlinePolygon, k3OutlinePolygons, spandukEyelets } from './k3Shapes.js';

function round1(v) {
  return Math.round(v * 10) / 10;
}

function fmtCm(v) {
  const r = round1(v);
  return Number.isInteger(r) ? `${r} cm` : `${r.toFixed(1)} cm`;
}

function boxSpec(model) {
  const b = model.box;
  // Shoe box lid uses expanded effective size for places; use actual box dimensions here
  const { w, h, d } = b;
  const k = 0.90 / Math.max(w + 2 * h, d + 2 * h);
  const W = w * k, H = h * k, D = d * k;
  const maxDim = Math.max(w, h, d) || 1;
  const cmPerRaw = (model.realCm || 20) / maxDim;
  const wCm = w * cmPerRaw, hCm = h * cmPerRaw, dCm = d * cmPerRaw;
  const totalCm = (wCm + 2 * hCm) > (dCm + 2 * hCm) ? (wCm + 2 * hCm) / 0.90 : (dCm + 2 * hCm) / 0.90;

  // Canvas Y is inverted from Three.js UV V: front sits BELOW top (y = 0.5 + D/2), back ABOVE top (y = 0.5 - D/2 - H)
  const top   = { x: 0.5 - W / 2,     y: 0.5 - D / 2,     w: W, h: D };
  const front = { x: 0.5 - W / 2,     y: 0.5 + D / 2,     w: W, h: H };
  const back  = { x: 0.5 - W / 2,     y: 0.5 - D / 2 - H, w: W, h: H };
  const left  = { x: 0.5 - W / 2 - H, y: 0.5 - D / 2,     w: H, h: D };
  const right = { x: 0.5 + W / 2,     y: 0.5 - D / 2,     w: H, h: D };

  const cutLines = [{
    type: 'poly',
    closed: true,
    pts: [
      [back.x, back.y],
      [back.x + back.w, back.y],
      [top.x + top.w, top.y],
      [right.x + right.w, right.y],
      [right.x + right.w, right.y + right.h],
      [top.x + top.w, top.y + top.h],
      [front.x + front.w, front.y + front.h],
      [front.x, front.y + front.h],
      [top.x, top.y + top.h],
      [left.x, left.y + left.h],
      [left.x, left.y],
      [top.x, top.y],
    ],
  }];

  const foldLines = [
    { x1: top.x, y1: top.y, x2: top.x + top.w, y2: top.y },
    { x1: top.x, y1: top.y + top.h, x2: top.x + top.w, y2: top.y + top.h },
    { x1: top.x, y1: top.y, x2: top.x, y2: top.y + top.h },
    { x1: top.x + top.w, y1: top.y, x2: top.x + top.w, y2: top.y + top.h },
  ];

  const labels = [
    { x: top.x + top.w / 2,   y: top.y + top.h / 2,     text: 'ATAS',     sub: `${round1(wCm)} × ${round1(dCm)} cm`, arrow: 'up' },
    { x: front.x + front.w / 2, y: front.y + front.h / 2, text: 'DEPAN',    sub: `${round1(wCm)} × ${round1(hCm)} cm`, arrow: 'up' },
    { x: back.x + back.w / 2,  y: back.y + back.h / 2,  text: 'BELAKANG', sub: `${round1(wCm)} × ${round1(hCm)} cm`, arrow: 'down' },
    { x: left.x + left.w / 2,  y: left.y + left.h / 2,  text: 'KIRI',     sub: `${round1(dCm)} × ${round1(hCm)} cm`, rot: -90 },
    { x: right.x + right.w / 2, y: right.y + right.h / 2, text: 'KANAN',  sub: `${round1(dCm)} × ${round1(hCm)} cm`, rot: 90 },
  ];

  const dimensions = [
    { x1: front.x, y1: front.y + front.h + 0.032, x2: front.x + front.w, y2: front.y + front.h + 0.032, text: fmtCm(wCm) },
    { x1: right.x + right.w + 0.032, y1: right.y, x2: right.x + right.w + 0.032, y2: right.y + right.h, text: fmtCm(dCm) },
  ];

  return {
    kind: 'box',
    title: `TEMPLATE KEMASAN: ${model.name.toUpperCase()}`,
    subtitle: `Jaring Datar 5 Sisi (${round1(wCm)} × ${round1(hCm)} × ${round1(dCm)} cm) · Siap Cetak`,
    widthCm: round1(totalCm),
    heightCm: round1(totalCm),
    cutLines,
    foldLines,
    guides: [],
    labels,
    dimensions,
    metaSpecs: [
      `Produk: ${model.name}`,
      `Dimensi Jadi (P×T×L): ${round1(wCm)} × ${round1(hCm)} × ${round1(dCm)} cm`,
      `Bentang Lembar UV: ${round1(totalCm)} × ${round1(totalCm)} cm`,
    ],
    _boxCm: { wCm, hCm, dCm, modelName: model.name },
  };
}

function tentSpec(model) {
  const m = 1 / 12;
  const hi = 1 - m;
  const cutLines = [
    {
      type: 'poly',
      closed: true,
      pts: [
        [m, 0], [hi, 0], [hi, m],
        [1, m], [1, hi], [hi, hi],
        [hi, 1], [m, 1], [m, hi],
        [0, hi], [0, m], [m, m],
      ],
    },
    { type: 'line', x1: m, y1: m, x2: hi, y2: hi },
    { type: 'line', x1: hi, y1: m, x2: m, y2: hi },
  ];

  const foldLines = [
    { x1: m, y1: m, x2: hi, y2: m },
    { x1: hi, y1: m, x2: hi, y2: hi },
    { x1: hi, y1: hi, x2: m, y2: hi },
    { x1: m, y1: hi, x2: m, y2: m },
  ];

  const labels = [
    { x: 0.5,   y: 0.74,  text: 'ATAP 1 (DEPAN)',    sub: '[300 × ~150 cm]', arrow: 'up' },
    { x: 0.5,   y: 0.958, text: 'PONI 1 (DEPAN)',    sub: '[300 × 30 cm]',   size: 0.58 },
    { x: 0.74,  y: 0.5,   text: 'ATAP 2 (KANAN)',    sub: '[300 × ~150 cm]', rot: 90, arrow: 'left' },
    { x: 0.958, y: 0.5,   text: 'PONI 2 (KANAN)',    sub: '[300 × 30 cm]',   rot: 90, size: 0.58 },
    { x: 0.5,   y: 0.26,  text: 'ATAP 3 (BELAKANG)', sub: '[300 × ~150 cm]', arrow: 'down' },
    { x: 0.5,   y: 0.042, text: 'PONI 3 (BELAKANG)', sub: '[300 × 30 cm]',   size: 0.58 },
    { x: 0.26,  y: 0.5,   text: 'ATAP 4 (KIRI)',     sub: '[300 × ~150 cm]', rot: -90, arrow: 'right' },
    { x: 0.042, y: 0.5,   text: 'PONI 4 (KIRI)',     sub: '[300 × 30 cm]',   rot: -90, size: 0.58 },
    { x: 0.5,   y: 0.528, text: 'TITIK PUNCAK',      sub: '(CENTER APEX)',   size: 0.68 },
  ];

  const dimensions = [
    { x1: m, y1: -0.024, x2: hi, y2: -0.024, text: 'Rangka: 300 cm (3 m)' },
    { x1: -0.024, y1: m, x2: -0.024, y2: hi, text: 'Rangka: 300 cm (3 m)' },
    { x1: 0, y1: 1.028, x2: 1, y2: 1.028, text: 'Bentang Total: 360 cm' },
    { x1: 1.028, y1: 0, x2: 1.028, y2: 1, text: 'Bentang Total: 360 cm' },
  ];

  return {
    kind: 'tent',
    title: 'TEMPLATE DESAIN TENDA PIRAMID 3×3 METER',
    subtitle: 'Pola Datar 2D (Unfolded Flat Pattern Layout) · Bentang 360 × 360 cm',
    widthCm: 360,
    heightCm: 360,
    cutLines,
    foldLines,
    guides: [
      { x1: 0.5, y1: 0.48, x2: 0.5, y2: 0.52 },
      { x1: 0.48, y1: 0.5, x2: 0.52, y2: 0.5 },
    ],
    labels,
    dimensions,
    metaSpecs: [
      'Tipe: Tenda Lipat Piramid 3×3 m',
      'Ukuran Rangka: 300 × 300 cm · Tinggi Poni: 30 cm',
      'Bentang Total Kanvas: 360 × 360 cm',
    ],
  };
}

function cylSpec(model, area) {
  const heightCm = model.realCm || 12;
  let widthCm;
  if (area && area.w && area.h) {
    widthCm = heightCm * (area.w / area.h);
  } else if (model.container?.r && model.container?.h) {
    widthCm = 2 * Math.PI * model.container.r * (heightCm / model.container.h);
  } else {
    widthCm = heightCm * 2.5;
  }

  const b0 = area?.bandY0 ?? model.cylBand?.[0] ?? (model.zones?.base?.v ?? 0);
  const b1 = area?.bandY1 ?? model.cylBand?.[1] ?? (model.zones?.cap?.v ?? 1);
  const yTop = 1 - Math.min(1, b1);
  const yBot = 1 - Math.max(0, b0);

  const cutLines = [{ type: 'rect', x: 0.004, y: 0.004, w: 0.992, h: 0.992 }];
  const foldLines = [];
  if (yTop > 0.01 && yTop < 0.99) foldLines.push({ x1: 0.004, y1: yTop, x2: 0.996, y2: yTop });
  if (yBot > 0.01 && yBot < 0.99) foldLines.push({ x1: 0.004, y1: yBot, x2: 0.996, y2: yBot });

  const guides = [
    { x1: 0.5, y1: 0.02, x2: 0.5, y2: 0.98 },
    { x1: 0.25, y1: 0.04, x2: 0.25, y2: 0.96 },
    { x1: 0.75, y1: 0.04, x2: 0.75, y2: 0.96 },
  ];

  const midY = (yTop + yBot) / 2;
  const labels = [
    { x: 0.5,  y: midY, text: 'DEPAN', sub: `${round1(widthCm / 2)} cm` },
    { x: 0.25, y: midY, text: 'KIRI' },
    { x: 0.75, y: midY, text: 'KANAN' },
    { x: 0.06, y: midY, text: 'BELAKANG', size: 0.8 },
    { x: 0.94, y: midY, text: 'BELAKANG', size: 0.8 },
  ];

  return {
    kind: 'cyl',
    title: `TEMPLATE LABEL MELINGKAR: ${model.name.toUpperCase()}`,
    subtitle: `Bentangan Label (${round1(widthCm)} × ${round1(heightCm)} cm) · Siap Cetak`,
    widthCm: round1(widthCm),
    heightCm: round1(heightCm),
    cutLines,
    foldLines,
    guides,
    labels,
    dimensions: [
      { x1: 0, y1: 1.032, x2: 1, y2: 1.032, text: fmtCm(widthCm) },
      { x1: 1.024, y1: 0, x2: 1.024, y2: 1, text: fmtCm(heightCm) },
    ],
    metaSpecs: [
      `Produk: ${model.name} (Melingkar / Wrap)`,
      `Keliling Cetak: ${round1(widthCm)} cm · Tinggi: ${round1(heightCm)} cm`,
    ],
  };
}

function topSpec(model) {
  const cm = model.realCm || 25;
  return {
    kind: 'top',
    title: `TEMPLATE CETAK BULAT: ${model.name.toUpperCase()}`,
    subtitle: `Diameter ${round1(cm)} cm · Area Cetak Atas`,
    widthCm: round1(cm),
    heightCm: round1(cm),
    cutLines: [{ type: 'circle', cx: 0.5, cy: 0.5, r: 0.48 }],
    foldLines: [{ type: 'circle', cx: 0.5, cy: 0.5, r: 0.34 }],
    guides: [
      { x1: 0.5, y1: 0.02, x2: 0.5, y2: 0.98 },
      { x1: 0.02, y1: 0.5, x2: 0.98, y2: 0.5 },
    ],
    labels: [{ x: 0.5, y: 0.5, text: 'AREA CETAK UTAMA', sub: `Ø ${round1(cm)} cm` }],
    dimensions: [{ x1: 0.02, y1: 0.96, x2: 0.98, y2: 0.96, text: `Ø ${fmtCm(cm)}` }],
    metaSpecs: [`Produk: ${model.name}`, `Diameter: ${round1(cm)} cm`],
  };
}

function apparelSpec(model) {
  const cm = model.realCm || 70;
  const places = model.places || [];
  const safe = model.safe || { w: 0.20, h: 0.24 };
  const foldLines = [];
  const guides = [];
  const labels = [];
  for (const p of places) {
    const cy = 1 - p.y;
    const isSleeve = /lengan/i.test(p.label);
    const isPocket = /kiri|kanan|saku/i.test(p.label) && !isSleeve;
    const bw = isPocket ? 0.068 : isSleeve ? 0.11 : Math.min(0.165, safe.w * 0.85);
    const bh = isPocket ? 0.082 : isSleeve ? 0.105 : Math.min(0.22, safe.h * 0.85);
    const x0 = p.x - bw / 2, x1 = p.x + bw / 2;
    const y0 = cy - bh / 2, y1 = cy + bh / 2;
    foldLines.push(
      { x1: x0, y1: y0, x2: x1, y2: y0 },
      { x1: x1, y1: y0, x2: x1, y2: y1 },
      { x1: x1, y1: y1, x2: x0, y2: y1 },
      { x1: x0, y1: y1, x2: x0, y2: y0 },
    );
    // Subtle center crosshair on pocket/chest zones without covering the center with text
    guides.push(
      { x1: p.x - 0.012, y1: cy, x2: p.x + 0.012, y2: cy },
      { x1: p.x, y1: cy - 0.012, x2: p.x, y2: cy + 0.012 },
    );
    // Place label neatly ABOVE the dashed box so it never covers the user's logo!
    labels.push({
      x: p.x,
      y: y0 - 0.012,
      text: p.label.toUpperCase(),
      size: isPocket || isSleeve ? 0.56 : 0.68,
      topTag: true,
    });
  }
  const gPat = getGarmentPattern(model);
  const cutLines = gPat
    ? gPat.pieces.map((pc) => ({ type: 'poly', closed: true, pts: pc.pts }))
    : [{ type: 'rect', x: 0.005, y: 0.005, w: 0.99, h: 0.99 }];
  if (gPat?.details?.length) {
    for (const poly of gPat.details) {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        guides.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
      }
    }
  }
  return {
    kind: 'apparel',
    title: `POLA SABLON & SUBLIMASI: ${model.name.toUpperCase()}`,
    subtitle: `Pola Potong Kain 2D (${round1(cm)} × ${round1(cm)} cm)`,
    widthCm: round1(cm),
    heightCm: round1(cm),
    cutLines,
    foldLines,
    guides,
    labels,
    dimensions: [{ x1: 0, y1: 1.028, x2: 1, y2: 1.028, text: `Bentang UV Pola: ${fmtCm(cm)}` }],
    metaSpecs: [`Produk: ${model.name}`, `Bentang UV Pola: ${round1(cm)} × ${round1(cm)} cm`],
  };
}

function bannerSpec(model) {
  const b = model.banner || {};
  const shape = b.shape || 'lengkung';
  const shapeInfo = BANNER_SHAPES[shape] || BANNER_SHAPES.lengkung;
  const doubleSide = b.doubleSide || 'same';
  const panelWcm = round1(Number(b.widthCm || model.widthCm) || 80);
  const hCm = round1(Number(b.lengthCm || model.realCm) || 300);
  const pm = bannerPanelMetrics(panelWcm, doubleSide);
  const wCm = round1(pm.totalWcm);
  const polys = bannerOutlinePolygons(shape, panelWcm, hCm, doubleSide);
  const seamLocal = Math.min(0.06, 2.5 / Math.max(20, panelWcm));
  const seamSpan = seamLocal * pm.pSpan;
  const tieCount = hCm >= 380 ? 5 : hCm >= 280 ? 4 : 3;

  const foldLines = pm.isDiff
    ? [
        { x1: seamSpan, y1: 0.004, x2: seamSpan, y2: 0.996 },
        { x1: 1 - seamSpan, y1: 0.004, x2: 1 - seamSpan, y2: 0.996 },
      ]
    : [{ x1: seamLocal, y1: 0.004, x2: seamLocal, y2: 0.996 }];

  const guides = pm.isDiff
    ? [
        { x1: pm.pSpan * 0.5, y1: 0.09, x2: pm.pSpan * 0.5, y2: 0.94 },
        { x1: pm.backStart + pm.pSpan * 0.5, y1: 0.09, x2: pm.backStart + pm.pSpan * 0.5, y2: 0.94 },
      ]
    : [{ x1: 0.5, y1: 0.06, x2: 0.5, y2: 0.94 }];

  for (let k = 0; k < tieCount; k++) {
    const y = 0.015 + (k / (tieCount - 1)) * 0.97;
    const tick = Math.max(0.05 * pm.pSpan, seamSpan * 1.4);
    guides.push({ x1: 0, y1: y, x2: tick, y2: y });
    if (pm.isDiff) guides.push({ x1: 1 - tick, y1: y, x2: 1, y2: y });
  }

  const lenM = round1(hCm / 100);
  const sideDesc = doubleSide === 'diff'
    ? '2 Sisi Beda (Kiri: Depan / Tiang Kiri · Kanan: Belakang / Tiang Kanan)'
    : doubleSide === 'mirror'
      ? '1 Sisi (Tembus cermin di sisi belakang)'
      : '2 Sisi Sama (Depan & belakang terbaca normal)';

  const labels = pm.isDiff
    ? [
        { x: pm.pSpan * 0.5, y: 0.055, text: 'SISI DEPAN', sub: 'Tiang Kiri', size: 0.72 },
        { x: pm.backStart + pm.pSpan * 0.5, y: 0.055, text: 'SISI BELAKANG', sub: 'Tiang Kanan', size: 0.72 },
        { x: Math.min(pm.pSpan * 0.14, seamSpan + 0.022), y: 0.22, text: 'KELIM & TALI', rot: -90, size: 0.44 },
        { x: Math.max(1 - pm.pSpan * 0.14, 1 - seamSpan - 0.022), y: 0.22, text: 'KELIM & TALI', rot: 90, size: 0.44 },
      ]
    : [{ x: Math.min(0.068, seamLocal + 0.028), y: 0.18, text: 'KELIM & TALI TIANG', rot: -90, size: 0.52 }];

  const dimOffY = 1 + 0.014 * (wCm / hCm);
  const dimensions = pm.isDiff
    ? [
        { x1: 0, y1: dimOffY, x2: pm.pSpan, y2: dimOffY, text: `${fmtCm(panelWcm)} (Depan)` },
        { x1: pm.backStart, y1: dimOffY, x2: 1, y2: dimOffY, text: `${fmtCm(panelWcm)} (Belakang)` },
        { x1: 1.035, y1: 0, x2: 1.035, y2: 1, text: `${fmtCm(hCm)} (${lenM} m)` },
      ]
    : [
        { x1: 0, y1: dimOffY, x2: 1, y2: dimOffY, text: fmtCm(panelWcm) },
        { x1: 1.045, y1: 0, x2: 1.045, y2: 1, text: `${fmtCm(hCm)} (${lenM} m)` },
      ];

  return {
    kind: 'banner',
    title: `POLA CETAK UMBUL-UMBUL (${shapeInfo.label.toUpperCase()}${pm.isDiff ? ' · 2 SISI' : ''})`,
    subtitle: pm.isDiff
      ? `Potongan ${shapeInfo.label} · 2 × (${panelWcm} × ${hCm} cm) · Gabungan ${wCm} × ${hCm} cm`
      : `Potongan ${shapeInfo.label} · ${panelWcm} × ${hCm} cm (${lenM} m) · Siap Cetak`,
    widthCm: wCm,
    heightCm: hCm,
    cutLines: polys.map((pts) => ({ type: 'poly', closed: true, pts })),
    foldLines,
    guides,
    labels,
    dimensions,
    metaSpecs: [
      `Produk: Umbul-umbul ${shapeInfo.label}`,
      `Ukuran Jadi: ${pm.isDiff ? `2 × (${panelWcm} × ${hCm} cm) [Kanvas ${wCm} × ${hCm} cm]` : `${panelWcm} × ${hCm} cm`} (${lenM} m)`,
      `Sisi Cetak: ${sideDesc}`,
      `Finishing: Jahit kelim (~2,5 cm) + ${tieCount} titik tali tiang`,
    ],
    _bannerShape: shapeInfo.label,
    _tieCount: tieCount,
    _sideDesc: sideDesc,
    _isDiff: pm.isDiff,
  };
}

function k3Spec(model) {
  const cfg = k3Dimensions(model.k3 || {});
  const wCm = cfg.widthCm;
  const hCm = cfg.heightCm;
  const polys = k3OutlinePolygons(cfg);

  if (cfg.shape === 'spanduk') {
    const eyePts = spandukEyelets(wCm, hCm, cfg.eyelets);
    const hx = Math.min(0.06, 3.2 / Math.max(40, wCm));
    const hy = Math.min(0.08, 3.2 / Math.max(40, hCm));
    const cutLines = [
      ...polys.map((pts) => ({ type: 'poly', closed: true, pts })),
      ...eyePts.map(([cx, cy]) => ({ type: 'circle', cx, cy, r: 0.009 })),
    ];
    const foldLines = [
      { x1: hx, y1: hy, x2: 1 - hx, y2: hy },
      { x1: 1 - hx, y1: hy, x2: 1 - hx, y2: 1 - hy },
      { x1: 1 - hx, y1: 1 - hy, x2: hx, y2: 1 - hy },
      { x1: hx, y1: 1 - hy, x2: hx, y2: hy },
    ];
    const finishDesc = eyePts.length
      ? `Lipat tepi (~3 cm) + ${eyePts.length} ring mata ayam (${cfg.eyelets === 'corners' ? '4 sudut' : 'keliling ~50 cm'})`
      : 'Lipat tepi polos / selongsong (tanpa ring)';
    return {
      kind: 'k3',
      title: `POLA CETAK SPANDUK: ${wCm} × ${hCm} CM`,
      subtitle: `Banner Vinyl / Terpal Flexi · ${wCm} × ${hCm} cm · ${eyePts.length ? `${eyePts.length} Ring Mata Ayam` : 'Tanpa Ring'}`,
      widthCm: wCm,
      heightCm: hCm,
      cutLines,
      foldLines,
      guides: [{ x1: 0.5, y1: 0.04, x2: 0.5, y2: 0.96 }, { x1: 0.04, y1: 0.5, x2: 0.96, y2: 0.5 }],
      labels: [
        { x: 0.5, y: 0.5, text: 'AREA CETAK SPANDUK', sub: `${fmtCm(wCm)} × ${fmtCm(hCm)}`, size: 0.85 },
      ],
      dimensions: [
        { x1: 0, y1: 1.038, x2: 1, y2: 1.038, text: `Lebar: ${fmtCm(wCm)}` },
        { x1: 1.035, y1: 0, x2: 1.035, y2: 1, text: `Tinggi: ${fmtCm(hCm)}` },
      ],
      metaSpecs: [
        'Produk: Spanduk / Banner Vinyl Flexi',
        `Ukuran Jadi: ${wCm} × ${hCm} cm`,
        `Finishing: ${finishDesc}`,
      ],
      _k3ShapeLabel: 'Spanduk Mata Ayam',
      _k3MountDesc: finishDesc,
    };
  }

  if (cfg.shape === 'aframe' || cfg.shape === 'bendera') {
    const isFlag = cfg.shape === 'bendera';
    const pm = bannerPanelMetrics(cfg.panelWcm, cfg.doubleSide);
    const panelW = cfg.panelWcm;
    const shapeLabel = isFlag ? 'Bendera K3 (SK Menaker 1135/1987)' : 'Papan Lantai Lipat A-Frame K3';
    const sideDesc = cfg.doubleSide === 'diff'
      ? (isFlag ? '2 Sisi Beda (Kiri: Depan · Kanan: Belakang)' : '2 Sisi Beda (Depan & Belakang Terpisah)')
      : cfg.doubleSide === 'mirror'
        ? '1 Sisi Tembus Kain (Sisi belakang cermin)'
        : '2 Sisi Sama (Depan & belakang terbaca normal)';
    const mountDesc = isFlag
      ? (cfg.mount === 'none' ? 'Kain Bendera Saja (Tanpa Tiang)' : `Dengan Tiang Bendera ${cfg.poleCm} cm + Ring Tali`)
      : 'Rangka Lipat A-Frame 2 Muka';

    const foldLines = [];
    if (isFlag) {
      const sleeve = Math.min(0.04, 3.5 / Math.max(40, panelW)) * pm.pSpan;
      foldLines.push({ x1: sleeve, y1: 0.01, x2: sleeve, y2: 0.99 });
      if (pm.isDiff) foldLines.push({ x1: 1 - sleeve, y1: 0.01, x2: 1 - sleeve, y2: 0.99 });
    }
    const labels = pm.isDiff
      ? [
          { x: pm.pSpan * 0.5, y: 0.5, text: 'SISI DEPAN', sub: `${fmtCm(panelW)} × ${fmtCm(hCm)}`, size: 0.85 },
          { x: pm.backStart + pm.pSpan * 0.5, y: 0.5, text: 'SISI BELAKANG', sub: `${fmtCm(panelW)} × ${fmtCm(hCm)}`, size: 0.85 },
        ]
      : [{ x: 0.5, y: 0.5, text: isFlag ? 'AREA BENDERA K3' : 'AREA PAPAN A-FRAME', sub: `${fmtCm(panelW)} × ${fmtCm(hCm)}`, size: 0.85 }];

    const dimensions = pm.isDiff
      ? [
          { x1: 0, y1: 1.036, x2: pm.pSpan, y2: 1.036, text: `Depan: ${fmtCm(panelW)}` },
          { x1: pm.backStart, y1: 1.036, x2: 1, y2: 1.036, text: `Belakang: ${fmtCm(panelW)}` },
          { x1: 1.04, y1: 0, x2: 1.04, y2: 1, text: `Tinggi: ${fmtCm(hCm)}` },
        ]
      : [
          { x1: 0, y1: 1.036, x2: 1, y2: 1.036, text: `Lebar: ${fmtCm(panelW)}` },
          { x1: 1.04, y1: 0, x2: 1.04, y2: 1, text: `Tinggi: ${fmtCm(hCm)}` },
        ];

    return {
      kind: 'k3',
      title: `POLA CETAK ${isFlag ? 'BENDERA K3' : 'PAPAN A-FRAME K3'}${pm.isDiff ? ' (2 SISI)' : ''}`,
      subtitle: pm.isDiff
        ? `${shapeLabel} · 2 × (${panelW} × ${hCm} cm) · Kanvas ${wCm} × ${hCm} cm`
        : `${shapeLabel} · ${panelW} × ${hCm} cm · Siap Cetak`,
      widthCm: wCm,
      heightCm: hCm,
      cutLines: polys.map((pts) => ({ type: 'poly', closed: true, pts })),
      foldLines,
      guides: pm.isDiff
        ? [{ x1: pm.pSpan * 0.5, y1: 0.03, x2: pm.pSpan * 0.5, y2: 0.97 }, { x1: pm.backStart + pm.pSpan * 0.5, y1: 0.03, x2: pm.backStart + pm.pSpan * 0.5, y2: 0.97 }]
        : [{ x1: 0.5, y1: 0.03, x2: 0.5, y2: 0.97 }, { x1: 0.03, y1: 0.5, x2: 0.97, y2: 0.5 }],
      labels,
      dimensions,
      metaSpecs: [
        `Produk: ${model.name} (${shapeLabel})`,
        `Ukuran Jadi: ${pm.isDiff ? `2 × (${panelW} × ${hCm} cm) [Kanvas ${wCm} × ${hCm} cm]` : `${panelW} × ${hCm} cm`}`,
        `Sisi Cetak: ${sideDesc}`,
        `Konstruksi: ${mountDesc}`,
      ],
      _k3ShapeLabel: shapeLabel,
      _k3MountDesc: mountDesc,
    };
  }

  const poly = k3OutlinePolygon(cfg.shape);
  const shapeLabel = cfg.shape === 'segitiga'
    ? 'Segitiga Peringatan (ISO 7010)'
    : cfg.shape === 'bulat'
      ? 'Bulat Wajib / Larangan (ISO 7010)'
      : 'Papan Persegi / Titik Kumpul';
  const mountDesc = cfg.mount === 'none'
    ? 'Plang Saja (Tanpa Tiang / Tempel Dinding)'
    : `${cfg.mount === 'double' ? '2 Tiang' : '1 Tiang'} ${cfg.poleStyle === 'square' ? 'Hollow Kotak' : 'Pipa Galvanis'} · Tinggi ${cfg.poleCm} cm`;

  const guides = [
    { x1: 0.5, y1: 0.03, x2: 0.5, y2: 0.97 },
    { x1: 0.03, y1: cfg.shape === 'segitiga' ? 0.65 : 0.5, x2: 0.97, y2: cfg.shape === 'segitiga' ? 0.65 : 0.5 },
  ];
  const labels = [
    {
      x: 0.5,
      y: cfg.shape === 'segitiga' ? 0.66 : 0.5,
      text: cfg.shape === 'segitiga' ? 'AREA RAMBU SEGITIGA' : cfg.shape === 'bulat' ? 'AREA RAMBU BULAT' : 'AREA PAPAN K3',
      sub: cfg.shape === 'bulat' ? `Ø ${fmtCm(wCm)}` : `${fmtCm(wCm)} × ${fmtCm(hCm)}`,
      size: 0.85,
    },
  ];
  const dimensions = [
    { x1: 0, y1: 1.036, x2: 1, y2: 1.036, text: cfg.shape === 'bulat' ? `Ø ${fmtCm(wCm)}` : `Lebar: ${fmtCm(wCm)}` },
    ...(cfg.shape === 'bulat' ? [] : [{ x1: 1.042, y1: 0, x2: 1.042, y2: 1, text: `Tinggi: ${fmtCm(hCm)}` }]),
  ];

  return {
    kind: 'k3',
    title: `POLA CETAK RAMBU K3: ${model.name.toUpperCase()}`,
    subtitle: `${shapeLabel} · ${wCm} × ${hCm} cm · ${cfg.mount === 'none' ? 'Plang Saja' : `${mountDesc}`}`,
    widthCm: wCm,
    heightCm: hCm,
    cutLines: [{ type: 'poly', closed: true, pts: poly }],
    foldLines: [],
    guides,
    labels,
    dimensions,
    metaSpecs: [
      `Produk: ${model.name} (${shapeLabel})`,
      `Ukuran Daun Rambu: ${wCm} × ${hCm} cm`,
      `Konstruksi: ${mountDesc}`,
      'Rekomendasi Bahan: Stiker Reflektif / Vinyl Ritrama pada Pelat ACP 3 mm',
    ],
    _k3ShapeLabel: shapeLabel,
    _k3MountDesc: mountDesc,
  };
}

function applyCustomDims(d, customDims) {
  const baseW = d.widthCm;
  const baseH = d.heightCm;
  d.defaultWidthCm = baseW;
  d.defaultHeightCm = baseH;
  if (!customDims) return d;
  const tw = Number(customDims.w) > 0 ? round1(Number(customDims.w)) : baseW;
  const th = Number(customDims.h) > 0 ? round1(Number(customDims.h)) : baseH;
  if (tw === baseW && th === baseH) return d;

  const sx = tw / baseW;
  const sy = th / baseH;
  const avg = (sx + sy) / 2;
  d.widthCm = tw;
  d.heightCm = th;

  if (d.kind === 'tent') {
    const fw = round1(300 * sx);
    const fd = round1(300 * sy);
    const poni = round1(30 * avg);
    const slopeX = round1(150 * sx);
    const slopeY = round1(150 * sy);
    const wm = round1(fw / 100);
    const dm = round1(fd / 100);
    const sizeStr = wm === dm ? `${wm}×${dm} METER` : `${wm}×${dm} METER`;
    d.title = `TEMPLATE DESAIN TENDA PIRAMID ${sizeStr}`;
    d.subtitle = `Pola Datar 2D (Unfolded Flat Pattern Layout) · Bentang ${tw} × ${th} cm`;
    d.labels = d.labels.map((lb) => {
      if (lb.text.includes('PONI 1') || lb.text.includes('PONI 3')) return { ...lb, sub: `[${fw} × ${poni} cm]` };
      if (lb.text.includes('PONI 2') || lb.text.includes('PONI 4')) return { ...lb, sub: `[${fd} × ${poni} cm]` };
      if (lb.text.includes('ATAP 1') || lb.text.includes('ATAP 3')) return { ...lb, sub: `[${fw} × ~${slopeY} cm]` };
      if (lb.text.includes('ATAP 2') || lb.text.includes('ATAP 4')) return { ...lb, sub: `[${fd} × ~${slopeX} cm]` };
      return lb;
    });
    d.dimensions = [
      { x1: 1 / 12, y1: -0.024, x2: 11 / 12, y2: -0.024, text: `Rangka: ${fw} cm (${wm} m)` },
      { x1: -0.024, y1: 1 / 12, x2: -0.024, y2: 11 / 12, text: `Rangka: ${fd} cm (${dm} m)` },
      { x1: 0, y1: 1.028, x2: 1, y2: 1.028, text: `Bentang Total: ${tw} cm` },
      { x1: 1.028, y1: 0, x2: 1.028, y2: 1, text: `Bentang Total: ${th} cm` },
    ];
    d.metaSpecs = [
      `Tipe: Tenda Lipat Piramid ${wm}×${dm} m`,
      `Ukuran Rangka: ${fw} × ${fd} cm · Tinggi Poni: ${poni} cm`,
      `Bentang Total Kanvas: ${tw} × ${th} cm`,
    ];
    return d;
  }

  if (d.kind === 'box' && d._boxCm) {
    const nw = round1(d._boxCm.wCm * sx);
    const nd = round1(d._boxCm.dCm * sy);
    const nh = round1(d._boxCm.hCm * avg);
    const name = d._boxCm.modelName;
    d.subtitle = `Jaring Datar 5 Sisi (${nw} × ${nh} × ${nd} cm) · Siap Cetak`;
    d.labels = d.labels.map((lb) => {
      if (lb.text === 'ATAS') return { ...lb, sub: `${nw} × ${nd} cm` };
      if (lb.text === 'DEPAN' || lb.text === 'BELAKANG') return { ...lb, sub: `${nw} × ${nh} cm` };
      if (lb.text === 'KIRI' || lb.text === 'KANAN') return { ...lb, sub: `${nd} × ${nh} cm` };
      return lb;
    });
    if (d.dimensions.length >= 2) {
      d.dimensions[0].text = fmtCm(nw);
      d.dimensions[1].text = fmtCm(nd);
    }
    d.metaSpecs = [
      `Produk: ${name}`,
      `Dimensi Jadi (P×T×L): ${nw} × ${nh} × ${nd} cm`,
      `Bentang Lembar UV: ${tw} × ${th} cm`,
    ];
    return d;
  }

  if (d.kind === 'cyl') {
    d.subtitle = `Bentangan Label (${tw} × ${th} cm) · Siap Cetak`;
    d.labels = d.labels.map((lb) => (lb.text === 'DEPAN' ? { ...lb, sub: `${round1(tw / 2)} cm` } : lb));
    if (d.dimensions.length >= 2) {
      d.dimensions[0].text = fmtCm(tw);
      d.dimensions[1].text = fmtCm(th);
    }
    d.metaSpecs = [
      d.metaSpecs[0] || 'Produk Melingkar',
      `Keliling Cetak: ${tw} cm · Tinggi: ${th} cm`,
    ];
    return d;
  }

  if (d.kind === 'top') {
    d.subtitle = tw === th ? `Diameter ${tw} cm · Area Cetak Atas` : `Area Cetak ${tw} × ${th} cm`;
    const dimTxt = tw === th ? `Ø ${fmtCm(tw)}` : `${tw} × ${th} cm`;
    d.labels = d.labels.map((lb) => (lb.text === 'AREA CETAK UTAMA' ? { ...lb, sub: dimTxt } : lb));
    if (d.dimensions[0]) d.dimensions[0].text = dimTxt;
    d.metaSpecs = [d.metaSpecs[0] || 'Piring', `Ukuran Cetak: ${dimTxt}`];
    return d;
  }

  if (d.kind === 'banner') {
    const lenM = round1(th / 100);
    const shapeLabel = d._bannerShape || 'Lengkung Atas';
    d.subtitle = `Potongan ${shapeLabel} · ${tw} × ${th} cm (${lenM} m) · Siap Cetak`;
    if (!d._isDiff && d.dimensions.length >= 2) {
      d.dimensions[0].text = fmtCm(tw);
      d.dimensions[1].text = `${fmtCm(th)} (${lenM} m)`;
    } else if (d._isDiff && d.dimensions.length >= 3) {
      d.dimensions[2].text = `${fmtCm(th)} (${lenM} m)`;
    }
    d.metaSpecs = [
      `Produk: Umbul-umbul ${shapeLabel}`,
      `Ukuran Jadi: ${tw} × ${th} cm (${lenM} m)`,
      `Sisi Cetak: ${d._sideDesc || '2 Sisi Sama'}`,
      `Finishing: Jahit kelim (~2,5 cm) + ${d._tieCount || 4} titik tali tiang`,
    ];
    return d;
  }

  if (d.kind === 'k3') {
    d.subtitle = `${d._k3ShapeLabel || 'Rambu K3'} · ${tw} × ${th} cm`;
    if (d.dimensions[0]) d.dimensions[0].text = tw === th && d._k3ShapeLabel?.includes('Bulat') ? `Ø ${fmtCm(tw)}` : `Lebar: ${fmtCm(tw)}`;
    if (d.dimensions[1]) d.dimensions[1].text = `Tinggi: ${fmtCm(th)}`;
    d.metaSpecs = [
      d.metaSpecs[0] || 'Rambu K3',
      `Ukuran Daun Rambu: ${tw} × ${th} cm`,
      `Konstruksi: ${d._k3MountDesc || 'Sesuai standar K3'}`,
      'Rekomendasi Bahan: Stiker Reflektif / Vinyl Ritrama pada Pelat ACP 3 mm',
    ];
    return d;
  }

  d.subtitle = `Area Cetak 2D (${tw} × ${th} cm)`;
  if (d.dimensions[0]) d.dimensions[0].text = `${tw} × ${th} cm`;
  d.metaSpecs = [d.metaSpecs[0] || 'Produk', `Ukuran Cetak 2D: ${tw} × ${th} cm`];
  return d;
}

export function buildDieline(model, area = null, customDims = null) {
  if (!model) return null;
  let d;
  if (model.id === 'tenda-piramid-3x3') d = tentSpec(model);
  else if (model.box) d = boxSpec(model);
  else if (model.mode === 'cyl') d = cylSpec(model, area);
  else if (model.mode === 'top') d = topSpec(model);
  else if (model.banner) d = bannerSpec(model);
  else if (model.k3) d = k3Spec(model);
  else if (model.cat === 'apparel') d = apparelSpec(model);
  else {
    const cm = model.realCm || 20;
    d = {
      kind: 'uv',
      title: `TEMPLATE UV 2D: ${model.name.toUpperCase()}`,
      subtitle: `Peta Tekstur (${round1(cm)} × ${round1(cm)} cm)`,
      widthCm: round1(cm),
      heightCm: round1(cm),
      cutLines: [{ type: 'rect', x: 0.005, y: 0.005, w: 0.99, h: 0.99 }],
      foldLines: [],
      guides: [{ x1: 0.5, y1: 0.02, x2: 0.5, y2: 0.98 }, { x1: 0.02, y1: 0.5, x2: 0.98, y2: 0.5 }],
      labels: [{ x: 0.5, y: 0.5, text: model.name.toUpperCase() }],
      dimensions: [],
      metaSpecs: [`Produk: ${model.name}`, `Skala Referensi: ${round1(cm)} cm`],
    };
  }
  return applyCustomDims(d, customDims);
}

// Draws the blueprint overlay (cut lines, fold lines, labels, arrows, dimensions) onto any Canvas2D
export function drawDielineCanvas(g, W, H, dieline, opts = {}) {
  if (!dieline) return;
  const {
    cutColor = '#1e293b',
    foldColor = '#64748b',
    guideColor = 'rgba(100, 116, 139, 0.45)',
    labelColor = '#1e293b',
    showLabels = true,
    showDimensions = true,
  } = opts;

  const u = Math.min(W, H);
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // 1. Guides
  if (dieline.guides?.length) {
    g.strokeStyle = guideColor;
    g.lineWidth = Math.max(1, u * 0.0014);
    g.setLineDash([u * 0.006, u * 0.006]);
    for (const ln of dieline.guides) {
      g.beginPath();
      g.moveTo(ln.x1 * W, ln.y1 * H);
      g.lineTo(ln.x2 * W, ln.y2 * H);
      g.stroke();
    }
  }

  // 2. Fold / stitch lines (dashed)
  if (dieline.foldLines?.length) {
    g.strokeStyle = foldColor;
    g.lineWidth = Math.max(1.2, u * 0.002);
    g.setLineDash([u * 0.010, u * 0.007]);
    for (const f of dieline.foldLines) {
      g.beginPath();
      if (f.type === 'circle') {
        g.arc(f.cx * W, f.cy * H, f.r * u, 0, Math.PI * 2);
      } else {
        g.moveTo(f.x1 * W, f.y1 * H);
        g.lineTo(f.x2 * W, f.y2 * H);
      }
      g.stroke();
    }
  }

  // 3. Cut lines (solid crisp line)
  if (dieline.cutLines?.length) {
    g.strokeStyle = cutColor;
    g.lineWidth = Math.max(1.6, u * 0.0028);
    g.setLineDash([]);
    for (const c of dieline.cutLines) {
      g.beginPath();
      if (c.type === 'poly' && c.pts?.length) {
        g.moveTo(c.pts[0][0] * W, c.pts[0][1] * H);
        for (let i = 1; i < c.pts.length; i++) g.lineTo(c.pts[i][0] * W, c.pts[i][1] * H);
        if (c.closed) g.closePath();
      } else if (c.type === 'rect') {
        g.rect(c.x * W, c.y * H, c.w * W, c.h * H);
      } else if (c.type === 'circle') {
        g.arc(c.cx * W, c.cy * H, c.r * u, 0, Math.PI * 2);
      } else if (c.type === 'line') {
        g.moveTo(c.x1 * W, c.y1 * H);
        g.lineTo(c.x2 * W, c.y2 * H);
      }
      g.stroke();
    }
  }

  // 4. Labels & orientation arrows
  if (showLabels && dieline.labels?.length) {
    g.setLineDash([]);
    const baseFont = Math.max(10, Math.round(Math.max(u, Math.max(W, H) * 0.35) * 0.020));
    for (const lb of dieline.labels) {
      g.save();
      g.translate(lb.x * W, lb.y * H);
      if (lb.rot) g.rotate((lb.rot * Math.PI) / 180);
      const fs = Math.round(baseFont * (lb.size || 1));
      g.font = `700 ${fs}px "Plus Jakarta Sans", system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = lb.topTag ? 'bottom' : 'middle';
      // Halo so text stays legible over dark or vivid colors without bloating
      g.lineWidth = Math.max(1.5, fs * 0.18);
      g.strokeStyle = 'rgba(255, 255, 255, 0.90)';
      g.strokeText(lb.text, 0, lb.sub ? -fs * 0.55 : 0);
      g.fillStyle = labelColor;
      g.fillText(lb.text, 0, lb.sub ? -fs * 0.55 : 0);

      if (lb.sub) {
        const subFs = Math.max(8, Math.round(fs * 0.78));
        g.font = `500 ${subFs}px "Plus Jakarta Sans", system-ui, sans-serif`;
        g.lineWidth = Math.max(1.2, subFs * 0.16);
        g.strokeText(lb.sub, 0, fs * 0.55);
        g.fillStyle = foldColor;
        g.fillText(lb.sub, 0, fs * 0.55);
      }
      g.restore();

      if (lb.arrow) {
        const ax = lb.x * W, ay = lb.y * H;
        const off = fs * 1.45;
        const len = Math.max(10, u * 0.022);
        const dir = lb.arrow === 'up' ? [0, -1] : lb.arrow === 'down' ? [0, 1] : lb.arrow === 'left' ? [-1, 0] : [1, 0];
        const sx = ax + dir[0] * off, sy = ay + dir[1] * off;
        const ex = sx + dir[0] * len, ey = sy + dir[1] * len;
        g.strokeStyle = labelColor;
        g.lineWidth = Math.max(1.5, u * 0.0022);
        g.beginPath();
        g.moveTo(sx, sy);
        g.lineTo(ex, ey);
        const px = -dir[1] * len * 0.28, py = dir[0] * len * 0.28;
        const bx = ex - dir[0] * len * 0.32, by = ey - dir[1] * len * 0.32;
        g.moveTo(bx + px, by + py);
        g.lineTo(ex, ey);
        g.lineTo(bx - px, by - py);
        g.stroke();
      }
    }
  }

  // 5. Dimension callouts (with end ticks & automatic vertical rotation)
  if (showDimensions && dieline.dimensions?.length) {
    const fs = Math.max(9, Math.round(u * 0.013));
    const tick = Math.max(4, u * 0.006);
    g.font = `700 ${fs}px "Plus Jakarta Sans", system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.setLineDash([]);
    for (const dm of dieline.dimensions) {
      const x1 = dm.x1 * W, y1 = dm.y1 * H, x2 = dm.x2 * W, y2 = dm.y2 * H;
      const isVert = Math.abs(y2 - y1) > Math.abs(x2 - x1);
      g.strokeStyle = foldColor;
      g.lineWidth = Math.max(1, u * 0.0014);
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      if (isVert) {
        g.moveTo(x1 - tick, y1); g.lineTo(x1 + tick, y1);
        g.moveTo(x2 - tick, y2); g.lineTo(x2 + tick, y2);
      } else {
        g.moveTo(x1, y1 - tick); g.lineTo(x1, y1 + tick);
        g.moveTo(x2, y2 - tick); g.lineTo(x2, y2 + tick);
      }
      g.stroke();

      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      g.save();
      g.translate(mx, my);
      if (isVert) g.rotate(-Math.PI * 0.5);
      g.lineWidth = Math.max(2, fs * 0.28);
      g.strokeStyle = 'rgba(255, 255, 255, 0.94)';
      g.strokeText(dm.text, 0, 0);
      g.fillStyle = labelColor;
      g.fillText(dm.text, 0, 0);
      g.restore();
    }
  }

  g.restore();
}
