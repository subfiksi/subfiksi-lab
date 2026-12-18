// Pure 2D/3D parametric geometry & regulation sizing for MOXUP K3 Signage, A-Frame, Flag, and Spanduk Ring.
// Pure ES module (no DOM, no three.js) so both browser and Node tests share the exact specs.
import { bannerPanelMetrics } from './bannerShapes.js';

export const K3_PLANG_PRESETS = {
  '40x50':   { label: '40 × 50 cm (Titik Kumpul Indoor)', w: 40, h: 50 },
  '40x60':   { label: '40 × 60 cm (Rambu Standar)',       w: 40, h: 60 },
  '60x90':   { label: '60 × 90 cm (Titik Kumpul Outdoor)', w: 60, h: 90 },
  '80x120':  { label: '80 × 120 cm (Papan K3 Sedang)',     w: 80, h: 120 },
  '120x240': { label: '120 × 240 cm (Papan Proyek / HSE)', w: 120, h: 240 },
};

export const SPANDUK_PRESETS = {
  '100x200': { label: '100 × 200 cm (1×2 m)',   w: 200, h: 100 },
  '100x300': { label: '100 × 300 cm (1×3 m)',   w: 300, h: 100 },
  '150x300': { label: '150 × 300 cm (1,5×3 m)', w: 300, h: 150 },
  '200x400': { label: '200 × 400 cm (2×4 m)',   w: 400, h: 200 },
};

export const AFRAME_PRESETS = {
  '30x60': { label: '30 × 60 cm (Standar Lipat)', w: 30, h: 60 },
  '45x75': { label: '45 × 75 cm (Besar)',         w: 45, h: 75 },
};

export const FLAG_PRESETS = {
  '60x90':   { label: '60 × 90 cm',                        w: 90,  h: 60 },
  '90x135':  { label: '90 × 135 cm (Baku SK Menaker 1135)', w: 135, h: 90 },
  '120x180': { label: '120 × 180 cm (Ekstra Besar)',       w: 180, h: 120 },
};

export const K3_GEO_SIZES = [30, 40, 60, 75, 90];
export const K3_POLE_HEIGHTS = [150, 180, 200];

const round1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function spandukEyelets(widthCm = 300, heightCm = 100, mode = 'auto') {
  if (mode === 'none') return [];
  const ix = clamp(3.5 / Math.max(40, widthCm), 0.015, 0.055);
  const iy = clamp(3.5 / Math.max(40, heightCm), 0.022, 0.075);
  if (mode === 'corners') {
    return [[ix, iy], [1 - ix, iy], [1 - ix, 1 - iy], [ix, 1 - iy]];
  }
  const cols = Math.max(2, Math.min(12, Math.round(widthCm / 50) + 1));
  const pts = [];
  for (let i = 0; i < cols; i++) {
    const x = ix + (1 - ix * 2) * (i / (cols - 1));
    pts.push([x, iy]);
    pts.push([x, 1 - iy]);
  }
  if (heightCm >= 120) {
    pts.push([ix, 0.5], [1 - ix, 0.5]);
  }
  return pts;
}

export function k3Dimensions(cfg = {}) {
  const shape = ['segitiga', 'bulat', 'spanduk', 'aframe', 'bendera'].includes(cfg.shape) ? cfg.shape : 'plang';

  if (shape === 'spanduk') {
    const sk = SPANDUK_PRESETS[cfg.spandukKey] ? cfg.spandukKey : '100x300';
    const p = SPANDUK_PRESETS[sk];
    const eyelets = ['auto', 'corners', 'none'].includes(cfg.eyelets) ? cfg.eyelets : 'auto';
    return {
      shape,
      spandukKey: sk,
      eyelets,
      widthCm: p.w,
      heightCm: p.h,
      panelWcm: p.w,
      doubleSide: 'mirror',
      mount: 'none',
    };
  }

  if (shape === 'aframe') {
    const ak = AFRAME_PRESETS[cfg.aframeKey] ? cfg.aframeKey : '30x60';
    const p = AFRAME_PRESETS[ak];
    const doubleSide = cfg.doubleSide === 'diff' ? 'diff' : 'same';
    const pm = bannerPanelMetrics(p.w, doubleSide);
    return {
      shape,
      aframeKey: ak,
      doubleSide,
      panelWcm: p.w,
      widthCm: pm.totalWcm,
      heightCm: p.h,
      mount: 'none',
    };
  }

  if (shape === 'bendera') {
    const fk = FLAG_PRESETS[cfg.flagKey] ? cfg.flagKey : '90x135';
    const p = FLAG_PRESETS[fk];
    const doubleSide = ['same', 'diff', 'mirror'].includes(cfg.doubleSide) ? cfg.doubleSide : 'same';
    const mount = cfg.mount === 'none' ? 'none' : 'single';
    const wind = cfg.wind !== false;
    const pm = bannerPanelMetrics(p.w, doubleSide);
    return {
      shape,
      flagKey: fk,
      doubleSide,
      mount,
      wind,
      panelWcm: p.w,
      widthCm: pm.totalWcm,
      heightCm: p.h,
      poleCm: 280,
      poleStyle: 'round',
    };
  }

  const mount = (cfg.mount === 'none' || cfg.mount === 'double' || cfg.mount === 'single')
    ? (shape === 'plang' ? cfg.mount : (cfg.mount === 'double' ? 'single' : cfg.mount))
    : 'single';
  const poleStyle = cfg.poleStyle === 'square' ? 'square' : 'round';
  const poleCm = [150, 180, 200].includes(Number(cfg.poleCm)) ? Number(cfg.poleCm) : 180;
  const orient = cfg.orient === 'landscape' ? 'landscape' : 'portrait';
  const sizeKey = K3_PLANG_PRESETS[cfg.sizeKey] ? cfg.sizeKey : '60x90';
  const sizeCm = K3_GEO_SIZES.includes(Number(cfg.sizeCm)) ? Number(cfg.sizeCm) : 60;

  let widthCm = 60;
  let heightCm = 90;
  if (shape === 'plang') {
    const p = K3_PLANG_PRESETS[sizeKey];
    widthCm = orient === 'landscape' ? Math.max(p.w, p.h) : Math.min(p.w, p.h);
    heightCm = orient === 'landscape' ? Math.min(p.w, p.h) : Math.max(p.w, p.h);
  } else if (shape === 'segitiga') {
    widthCm = sizeCm;
    heightCm = round1((sizeCm * Math.sqrt(3)) / 2);
  } else {
    widthCm = sizeCm;
    heightCm = sizeCm;
  }

  return { shape, widthCm, heightCm, panelWcm: widthCm, mount, poleCm, poleStyle, orient, sizeKey, sizeCm };
}

function roundedCornerPoly(corners, radiusFrac = 0.08, arcSteps = 7) {
  const pts = [];
  const n = corners.length;
  for (let i = 0; i < n; i++) {
    const prev = corners[(i - 1 + n) % n];
    const curr = corners[i];
    const next = corners[(i + 1) % n];
    const p0x = curr[0] + (prev[0] - curr[0]) * radiusFrac;
    const p0y = curr[1] + (prev[1] - curr[1]) * radiusFrac;
    const p1x = curr[0] + (next[0] - curr[0]) * radiusFrac;
    const p1y = curr[1] + (next[1] - curr[1]) * radiusFrac;
    for (let s = 0; s <= arcSteps; s++) {
      const t = s / arcSteps;
      const omt = 1 - t;
      pts.push([
        omt * omt * p0x + 2 * omt * t * curr[0] + t * t * p1x,
        omt * omt * p0y + 2 * omt * t * curr[1] + t * t * p1y,
      ]);
    }
  }
  return pts;
}

/**
 * Returns normalized (0..1, y=0 top) closed cutout polygon(s) for the signage face.
 * Always returns 1 array of [x, y] points for single-panel shapes; use k3OutlinePolygons for 2-sided split layouts.
 */
export function k3OutlinePolygon(shape = 'plang') {
  if (shape === 'bulat') {
    const pts = [];
    const steps = 56;
    const r = 0.494;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      pts.push([0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r]);
    }
    return pts;
  }
  if (shape === 'segitiga') {
    return roundedCornerPoly([
      [0.5, 0.015],
      [0.985, 0.982],
      [0.015, 0.982],
    ], 0.11, 8);
  }
  if (shape === 'spanduk' || shape === 'bendera') {
    return [[0.002, 0.002], [0.998, 0.002], [0.998, 0.998], [0.002, 0.998]];
  }
  if (shape === 'aframe') {
    return roundedCornerPoly([
      [0.01, 0.01],
      [0.99, 0.01],
      [0.99, 0.99],
      [0.01, 0.99],
    ], 0.028, 4);
  }
  return roundedCornerPoly([
    [0.008, 0.008],
    [0.992, 0.008],
    [0.992, 0.992],
    [0.008, 0.992],
  ], 0.036, 5);
}

export function k3OutlinePolygons(cfg = {}) {
  const d = k3Dimensions(cfg);
  const base = k3OutlinePolygon(d.shape);
  if ((d.shape === 'aframe' || d.shape === 'bendera') && d.doubleSide === 'diff') {
    const pm = bannerPanelMetrics(d.panelWcm, 'diff');
    const frontPts = base.map(([x, y]) => [x * pm.pSpan, y]);
    const backPts = base.map(([x, y]) => [
      d.shape === 'bendera' ? (pm.backStart + (1 - x) * pm.pSpan) : (pm.backStart + x * pm.pSpan),
      y,
    ]);
    return [frontPts, backPts];
  }
  return [base];
}
