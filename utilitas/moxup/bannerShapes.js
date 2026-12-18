// Pure 2D/3D parametric silhouette math for MOXUP Umbul-umbul variants.
// Pure ES module: no DOM, no three.js — shared identically by 3D mesh, 2D Blueprint, and SVG export.

export const BANNER_SHAPES = {
  lengkung:  { label: 'Lengkung Atas', desc: 'Sisi tegak lurus dengan puncak melengkung' },
  kotak:     { label: 'Kotak',         desc: 'Persegi panjang standar' },
  layur:     { label: 'Layur',         desc: 'Sayap melengkung meramping ke bawah' },
  trapesium: { label: 'Trapesium',     desc: 'Pucuk rata menyempit, melebar ke bawah' },
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Normalized height of top edge (0 = bottom, 1 = top) at horizontal u in [0, 1]
export function bannerTopAt(shape, u, widthCm = 80, lengthCm = 300) {
  const ratio = widthCm / Math.max(40, lengthCm);
  if (shape === 'lengkung') {
    const drop = clamp(ratio * 0.54, 0.08, 0.22);
    return 1 - drop * (1 - Math.sqrt(Math.max(0, 1 - u * u)));
  }
  if (shape === 'layur') {
    const drop = clamp(ratio * 0.68, 0.11, 0.26);
    return 1 - drop * (1 - Math.sqrt(Math.max(0, 1 - u * u)));
  }
  return 1;
}

// Normalized right-edge width (0..1) at height t in [0, 1] (0 = bottom, 1 = top)
export function bannerRightAt(shape, t) {
  if (shape === 'layur') {
    return 0.82 + 0.18 * Math.sin((0.12 + 0.88 * t) * Math.PI * 0.56);
  }
  if (shape === 'trapesium') {
    return 1 - 0.36 * t;
  }
  return 1;
}

// Maps parameter grid (u in [0..1], t in [0..1]) -> normalized orthographic coordinates [xNorm, tNorm]
export function bannerPointNorm(shape, u, t, widthCm = 80, lengthCm = 300) {
  const rx = bannerRightAt(shape, t);
  const ty = bannerTopAt(shape, u, widthCm, lengthCm);
  return [u * rx, t * ty];
}

// Closed polygon outline in top-left Canvas/SVG 0..1 coordinates (y = 0 top, y = 1 bottom)
export function bannerOutlinePts(shape = 'lengkung', widthCm = 80, lengthCm = 300, steps = 18) {
  const pts = [];
  if (shape === 'kotak') {
    return [[0.002, 0.002], [0.998, 0.002], [0.998, 0.998], [0.002, 0.998]];
  }
  if (shape === 'trapesium') {
    const topRight = bannerRightAt('trapesium', 1);
    return [[0.002, 0.002], [topRight, 0.002], [0.998, 0.998], [0.002, 0.998]];
  }
  // Left edge: top-left -> bottom-left
  pts.push([0.002, 0.002], [0.002, 0.998]);
  // Right edge: bottom -> top-shoulder (t: 0 -> 1)
  const rightTopT = bannerTopAt(shape, 1, widthCm, lengthCm);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = clamp(bannerRightAt(shape, t), 0.002, 0.998);
    const y = clamp(1 - t * rightTopT, 0.002, 0.998);
    pts.push([x, y]);
  }
  // Top curved edge: right-shoulder -> top-left (u: 1 -> 0)
  const topRightX = bannerRightAt(shape, 1);
  for (let i = 1; i < steps; i++) {
    const u = 1 - i / steps;
    const x = clamp(u * topRightX, 0.002, 0.998);
    const y = clamp(1 - bannerTopAt(shape, u, widthCm, lengthCm), 0.002, 0.998);
    pts.push([x, y]);
  }
  return pts;
}

export const BANNER_PANEL_GAP_CM = 12;

export function bannerPanelMetrics(widthCm = 80, doubleSide = 'same') {
  const panelWcm = Math.max(20, Number(widthCm) || 80);
  const isDiff = doubleSide === 'diff';
  const gapCm = isDiff ? BANNER_PANEL_GAP_CM : 0;
  const totalWcm = isDiff ? panelWcm * 2 + gapCm : panelWcm;
  const pSpan = panelWcm / totalWcm;
  const gapSpan = gapCm / totalWcm;
  return {
    isDiff,
    panelWcm,
    gapCm,
    totalWcm,
    pSpan,
    gapSpan,
    backStart: isDiff ? 1 - pSpan : 0,
  };
}

// Returns 1 polygon [front] for single/same mode, or 2 polygons [frontLeft, backRight] for diff mode
export function bannerOutlinePolygons(shape = 'lengkung', widthCm = 80, lengthCm = 300, doubleSide = 'same', steps = 18) {
  const base = bannerOutlinePts(shape, widthCm, lengthCm, steps);
  const m = bannerPanelMetrics(widthCm, doubleSide);
  if (!m.isDiff) return [base];
  const frontPts = base.map(([x, y]) => [x * m.pSpan, y]);
  // Back panel is mirrored horizontally so the pole edge sits on the right (matches physical back-to-back sewing)
  const backPts = base.map(([x, y]) => [m.backStart + (1 - x) * m.pSpan, y]);
  return [frontPts, backPts];
}
