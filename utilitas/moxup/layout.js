// Placement maths for design layers on the print area. Pure: no DOM, no three.js.
import { bannerPanelMetrics } from './bannerShapes.js';
//
// A layer sits on the print area in relative units:
//   x, y   centre (0..1, y up; x = 0.5 is the front of the product)
//   size   its height as a fraction of the area height
//   rot    degrees, clockwise      aspect   width / height
// area = { w, h, unit, wrap, safeW, safeH, midY } in print-canvas pixels.
//   unit   canvas pixels per unit of the 3D scene (every product is about 2 units tall or wide)
//   wrap   the area closes around the body (mug, tumbler)
//   safe   the box a design fits in while staying fully visible from the front
//   midY   height of the middle of the printable band (0..1)

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const mod1 = (v) => ((v % 1) + 1) % 1;

export function boxOf(L, area) {
  const h = L.size * area.h;
  return { cx: L.x * area.w, cy: (1 - L.y) * area.h, w: h * (L.aspect || 1), h, rot: ((L.rot || 0) * Math.PI) / 180 };
}

export function repeatModeOf(L) {
  if (!L) return 'none';
  if (L.tileMode && L.tileMode !== 'none') return L.tileMode;
  return L.tile ? 'full' : 'none';
}

function repeatLocalOffsets(L, b) {
  const mode = repeatModeOf(L);
  if (mode !== 'grid' && mode !== 'step') return [{ rx: 0, ry: 0 }];
  const cols = clamp(Math.round(Number(L.cols ?? 2)), 1, 16);
  const rows = clamp(Math.round(Number(L.rows ?? 6)), 1, 16);
  const gap = clamp(Number(L.gap ?? 0.08), -0.35, 2);
  const stepX = Math.max(4, b.w * (1 + gap));
  const stepY = Math.max(4, b.h * (1 + gap));
  const stepShift = mode === 'step' ? clamp(Number(L.stepShift ?? 0.5), -1.5, 1.5) : 0;
  const brick = mode === 'grid' && !!L.brick;
  const out = [];
  for (let r = 0; r < rows; r++) {
    const ry = (r - (rows - 1) / 2) * stepY;
    const brickOff = brick && (r % 2) ? 0.5 : 0;
    const stepOff = mode === 'step' ? (r - (rows - 1) / 2) * stepShift : 0;
    for (let c = 0; c < cols; c++) {
      const rx = (c - (cols - 1) / 2 + brickOff + stepOff) * stepX;
      out.push({ rx, ry });
    }
  }
  return out;
}

export function repeatSpots(L, b, area) {
  const reach = Math.hypot(b.w, b.h) / 2, out = [];
  const push = (x, y) => {
    out.push([x, y]);
    if (!area?.wrap) return;
    if (x - reach < 0) out.push([x + area.w, y]);
    if (x + reach > area.w) out.push([x - area.w, y]);
  };
  const mode = repeatModeOf(L);
  if (mode === 'none') { push(b.cx, b.cy); return out; }

  if (mode === 'grid' || mode === 'step') {
    const cos = Math.cos(b.rot), sin = Math.sin(b.rot);
    for (const { rx, ry } of repeatLocalOffsets(L, b)) {
      push(b.cx + rx * cos - ry * sin, b.cy + rx * sin + ry * cos);
    }
    return out;
  }

  // mode === 'full': repeat seamlessly across the entire surface
  const least = area.h / 40;
  const gap = clamp(Number(L.gap ?? 0.3), -0.25, 2);
  const stepY = Math.max(least, b.h * (1 + gap));
  const wantX = Math.max(least, b.w * (1 + gap));
  const n = Math.max(1, Math.round(area.w / wantX));
  const stepX = area.wrap ? area.w / n : wantX;
  const j0 = Math.ceil((-reach - b.cy) / stepY), j1 = Math.floor((area.h + reach - b.cy) / stepY);
  for (let j = j0; j <= j1; j++) {
    const x0 = b.cx + (L.brick && j % 2 ? stepX / 2 : 0), y = b.cy + j * stepY;
    if (area.wrap) {
      for (let i = 0; i < n; i++) push((((x0 + i * stepX) % area.w) + area.w) % area.w, y);
    } else {
      const i0 = Math.ceil((-reach - x0) / stepX), i1 = Math.floor((area.w + reach - x0) / stepX);
      for (let i = i0; i <= i1; i++) push(x0 + i * stepX, y);
    }
  }
  return out;
}

export function selectionBoxOf(L, area) {
  const b = boxOf(L, area);
  const mode = repeatModeOf(L);
  if (mode !== 'grid' && mode !== 'step') return b;
  const offs = repeatLocalOffsets(L, b);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const { rx, ry } of offs) {
    minX = Math.min(minX, rx - b.w / 2);
    maxX = Math.max(maxX, rx + b.w / 2);
    minY = Math.min(minY, ry - b.h / 2);
    maxY = Math.max(maxY, ry + b.h / 2);
  }
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const cos = Math.cos(b.rot), sin = Math.sin(b.rot);
  return {
    cx: b.cx + midX * cos - midY * sin,
    cy: b.cy + midX * sin + midY * cos,
    w: Math.max(1, maxX - minX),
    h: Math.max(1, maxY - minY),
    rot: b.rot,
  };
}

// shortest horizontal distance, going around the body when the area wraps
export function wrapDx(dx, area) {
  if (!area.wrap) return dx;
  return ((((dx + area.w / 2) % area.w) + area.w) % area.w) - area.w / 2;
}

// canvas point -> the layer's own axes (origin at its centre, rotation undone)
export function toLocal(L, area, X, Y) {
  const b = selectionBoxOf(L, area);
  const dx = wrapDx(X - b.cx, area), dy = Y - b.cy;
  const c = Math.cos(-b.rot), s = Math.sin(-b.rot);
  return { x: dx * c - dy * s, y: dx * s + dy * c, b };
}

// Sized in scene units, so handles look the same on every product.
export const handleSize = (area) => area.unit * 0.038; // radius of a drawn handle
export const knobOffset = (area) => area.unit * 0.17; // rotate knob sits this far above the box

// What a pointer at (X, Y) grabs on layer L: 'rotate', 'scale', 'side-*', 'move' or null.
export function grab(L, area, X, Y, withHandles, touch = false) {
  const { x, y, b } = toLocal(L, area, X, Y);
  const mode = repeatModeOf(L);
  if (withHandles) {
    const reach = handleSize(area) * (touch ? 3.2 : 2);
    if (Math.hypot(x, y + b.h / 2 + knobOffset(area)) <= reach) return 'rotate';
    if (Math.hypot(Math.abs(x) - b.w / 2, Math.abs(y) - b.h / 2) <= reach) return 'scale';
    if (L.type === 'shape' && mode === 'none') {
      if (Math.hypot(x + b.w / 2, y) <= reach) return 'side-l';
      if (Math.hypot(x - b.w / 2, y) <= reach) return 'side-r';
      if (Math.hypot(x, y + b.h / 2) <= reach) return 'side-t';
      if (Math.hypot(x, y - b.h / 2) <= reach) return 'side-b';
    }
  }
  const pad = L.type === 'shape' && L.shape === 'line' ? handleSize(area) * 1.4 : 0;
  const hitW = Math.max(b.w / 2, pad), hitH = Math.max(b.h / 2, pad);
  return Math.abs(x) <= hitW && Math.abs(y) <= hitH ? 'move' : null;
}

// Largest size that keeps the whole design visible from the front.
export function fitSize(aspect, area) {
  return Math.min(area.safeH, area.safeW / aspect) / area.h;
}

// Carry all layers over to another product. The composition keeps its shape around the front
// centre and fills the same share of the new safe box, so switching back restores the old sizes.
export function remapAll(layers, from, to) {
  const fromX = from.midX ?? 0.5, toX = to.midX ?? 0.5;
  let bw = 1, bh = 1; // extent of the whole composition, symmetric around the centre
  for (const L of layers) {
    const b = boxOf(L, from), c = Math.abs(Math.cos(b.rot)), s = Math.abs(Math.sin(b.rot));
    bw = Math.max(bw, 2 * Math.abs((L.x - fromX) * from.w) + b.w * c + b.h * s);
    bh = Math.max(bh, 2 * Math.abs((L.y - from.midY) * from.h) + b.w * s + b.h * c);
  }
  const share = Math.max(bw / from.safeW, bh / from.safeH); // 1 = exactly fills the safe box
  const k = share / Math.max(bw / to.safeW, bh / to.safeH);
  return layers.map((L) => {
    const x = toX + ((L.x - fromX) * from.w * k) / to.w;
    const y = to.midY + ((L.y - from.midY) * from.h * k) / to.h;
    return { ...L, x: to.wrap ? mod1(x) : clamp(x, 0, 1), y: clamp(y, 0, 1), size: (L.size * from.h * k) / to.h };
  });
}

// --- dragging & alignment ---

function layerAabb(L, area) {
  const b = selectionBoxOf(L, area);
  const c = Math.abs(Math.cos(b.rot)), s = Math.abs(Math.sin(b.rot));
  return { cx: b.cx, cy: b.cy, hw: (b.w * c + b.h * s) / 2, hh: (b.w * s + b.h * c) / 2 };
}

// Aligns a layer to the print sheet edges or front centre (accounting for rotation).
export function alignLayer(L, area, how) {
  const sb = selectionBoxOf(L, area);
  const b = boxOf(L, area);
  const { hw, hh } = layerAabb(L, area);
  const dxCenter = (sb.cx - b.cx) / area.w;
  const dyCenter = -(sb.cy - b.cy) / area.h;
  const midX = area.midX ?? 0.5;
  if (how === 'left') return { x: clamp(hw / area.w - dxCenter, -1, 2) };
  if (how === 'right') return { x: clamp(1 - hw / area.w - dxCenter, -1, 2) };
  if (how === 'center-x') return { x: midX - dxCenter };
  if (how === 'top') return { y: clamp(1 - hh / area.h - dyCenter, -1, 2) };
  if (how === 'bottom') return { y: clamp(hh / area.h - dyCenter, -1, 2) };
  if (how === 'center-y') return { y: area.midY - dyCenter };
  return {};
}

// Returns the new centre, plus which centre/peer guide lines it snapped to.
export function dragMove(start, area, X, Y, peers = []) {
  const tol = area.unit * 0.025, midX = area.midX ?? 0.5;
  let x = start.L.x + wrapDx(X - start.X, area) / area.w;
  x = area.wrap ? mod1(x) : clamp(x, -1.5, 2.5);
  let y = clamp(start.L.y - (Y - start.Y) / area.h, -1.5, 2.5);
  let snapX = Math.abs(wrapDx((x - midX) * area.w, area)) < tol;
  let snapY = Math.abs(y - area.midY) * area.h < tol;
  let snapLineX = snapX ? midX : null;
  let snapLineY = snapY ? area.midY : null;
  if (snapX) x = midX;
  if (snapY) y = area.midY;

  if ((!snapX || !snapY) && peers.length) {
    const peerTol = area.unit * 0.015;
    const me = layerAabb({ ...start.L, x, y }, area);
    let bestDx = peerTol, bestX = null, bestLx = null;
    let bestDy = peerTol, bestY = null, bestLy = null;

    for (const p of peers) {
      if (!p || p.id === start.L.id || p.visible === false) continue;
      const pb = layerAabb(p, area);
      if (!snapX) {
        const pXs = [pb.cx, pb.cx - pb.hw, pb.cx + pb.hw];
        const mOffs = [0, -me.hw, me.hw];
        for (const px of pXs) {
          for (const off of mOffs) {
            const diff = wrapDx(px - (me.cx + off), area);
            if (Math.abs(diff) < Math.abs(bestDx)) {
              bestDx = diff;
              bestX = (me.cx + diff) / area.w;
              bestLx = (((px % area.w) + area.w) % area.w) / area.w;
            }
          }
        }
      }
      if (!snapY) {
        const pYs = [pb.cy, pb.cy - pb.hh, pb.cy + pb.hh];
        const mOffs = [0, -me.hh, me.hh];
        for (const py of pYs) {
          for (const off of mOffs) {
            const diff = py - (me.cy + off);
            if (Math.abs(diff) < Math.abs(bestDy)) {
              bestDy = diff;
              bestY = 1 - (me.cy + diff) / area.h;
              bestLy = 1 - py / area.h;
            }
          }
        }
      }
    }
    if (bestX !== null) {
      x = area.wrap ? mod1(bestX) : clamp(bestX, -1.5, 2.5);
      snapX = true;
      snapLineX = bestLx;
    }
    if (bestY !== null) {
      y = clamp(bestY, -1.5, 2.5);
      snapY = true;
      snapLineY = bestLy;
    }
  }

  return { x, y, snapX, snapY, snapLineX, snapLineY };
}

// Corner drag: grow or shrink around the centre.
export function dragScale(start, area, X, Y) {
  const a = toLocal(start.L, area, start.X, start.Y), b = toLocal(start.L, area, X, Y);
  return clamp((start.L.size * Math.hypot(b.x, b.y)) / Math.max(1, Math.hypot(a.x, a.y)), 0.02, 4);
}

// Side-handle drag for shapes: stretches width or height freely while keeping the opposite edge anchored.
export function dragSide(start, area, X, Y, side) {
  const { x: lx, y: ly, b } = toLocal(start.L, area, X, Y);
  const minPx = Math.max(6, (area.unit || area.h * 0.5) * 0.025);
  const maxPx = Math.max(area.w, area.h) * 3;
  let nw = b.w, nh = b.h, dxLocal = 0, dyLocal = 0;

  if (side === 'side-r') {
    nw = clamp(b.w / 2 + lx, minPx, maxPx);
    dxLocal = (nw - b.w) / 2;
  } else if (side === 'side-l') {
    nw = clamp(b.w / 2 - lx, minPx, maxPx);
    dxLocal = -(nw - b.w) / 2;
  } else if (side === 'side-b') {
    nh = clamp(b.h / 2 + ly, minPx, maxPx);
    dyLocal = (nh - b.h) / 2;
  } else if (side === 'side-t') {
    nh = clamp(b.h / 2 - ly, minPx, maxPx);
    dyLocal = -(nh - b.h) / 2;
  }

  const cos = Math.cos(b.rot), sin = Math.sin(b.rot);
  const wx = b.cx + (dxLocal * cos - dyLocal * sin);
  const wy = b.cy + (dxLocal * sin + dyLocal * cos);
  let x = wx / area.w;
  x = area.wrap ? mod1(x) : clamp(x, -1.5, 2.5);
  const y = clamp(1 - wy / area.h, -1.5, 2.5);
  return { x, y, size: nh / area.h, aspect: clamp(nw / nh, 0.04, 40) };
}

// Knob drag: the knob follows the pointer; straight angles are sticky.
export function dragRotate(start, area, X, Y) {
  const p = toLocal({ ...start.L, rot: 0 }, area, X, Y);
  let deg = (Math.atan2(p.x, -p.y) * 180) / Math.PI;
  const near = Math.round(deg / 90) * 90;
  if (Math.abs(deg - near) < 4) deg = near;
  return deg === -180 ? 180 : Math.round(deg);
}

// ---------- multi-layer pattern & randomizer ----------

function mulberry32(seed) {
  let t = (seed >>> 0) || 1;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffledOrder(n, seed, rng) {
  const order = Array.from({ length: n }, (_, i) => i);
  if (seed <= 1) return order;
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// Pack items sequentially across width W into rows with even spacing.
function packRows(order, dims, W, gapPx, fill, maxRows) {
  const rows = [];
  let cursor = 0;
  const limit = fill ? maxRows : Math.ceil(order.length / 1);
  for (let r = 0; r < limit; r++) {
    if (!fill && cursor >= order.length) break;
    const row = [];
    let used = 0;
    const rowStart = fill ? (cursor + r) % order.length : cursor;
    let c = 0;
    while (fill || cursor < order.length) {
      const idx = order[(fill ? rowStart + c : cursor) % order.length];
      const d = dims[idx];
      const next = row.length ? used + gapPx + d.bw : d.bw;
      if (row.length && next > W) break;
      row.push({ idx, d });
      used = next;
      c++;
      if (!fill) cursor++;
      if (fill && c > 64) break;
    }
    if (fill) cursor += c;
    if (row.length) rows.push(row);
  }
  return rows;
}

/**
 * Arrange all visible layers into a multi-logo pattern or organic scatter.
 * Pure & deterministic for a given `pat.seed`.
 * Returns spots: [{ index, cx, cy, w, h, rotDeg }].
 */
export function arrangePattern(items, area, pat) {
  const n = items.length;
  if (!n || !area) return [];

  const mode = pat.mode || 'brick';
  const fill = pat.fill !== false;
  const gap = Math.max(0.02, pat.gap ?? 0.35);
  const baseRot = pat.rot || 0;
  const jitter = pat.jitter || 0;
  const balance = pat.balance !== false;
  const seed = pat.seed || 1;
  const rng = mulberry32(seed);

  const padBand = area.wrap ? 0.03 : 0.08;
  const b0 = (area.bandY0 ?? 0) + padBand;
  const b1 = (area.bandY1 ?? 1) - padBand;
  const topY = (1 - b1) * area.h;
  const botY = (1 - b0) * area.h;
  const bandH = Math.max(1, botY - topY);
  const midCy = (topY + botY) / 2;
  const plateR = 0.42 * Math.min(area.w, area.h);
  const maxAllowedW = area.wrap ? area.w * 0.45 : plateR * 1.5;

  const baseH = clamp(pat.size ?? 0.14, 0.03, 0.6) * bandH;
  const gapPx = baseH * gap;
  const cos = Math.abs(Math.cos((baseRot * Math.PI) / 180));
  const sin = Math.abs(Math.sin((baseRot * Math.PI) / 180));

  const dims = items.map((it) => {
    const asp = clamp(it.aspect || 1, 0.15, 8);
    const k = balance ? clamp(1 / Math.sqrt(asp), 0.52, 1.55) : 1;
    let h = baseH * k;
    let w = h * asp;
    if (w > maxAllowedW) {
      const s = maxAllowedW / w;
      w *= s;
      h *= s;
    }
    const bw = w * cos + h * sin;
    const bh = w * sin + h * cos;
    return { w, h, bw, bh, r: Math.hypot(w, h) / 2 };
  });

  const maxBw = Math.max(...dims.map((d) => d.bw));
  const maxBh = Math.max(...dims.map((d) => d.bh));
  const avgBw = dims.reduce((s, d) => s + d.bw, 0) / n;
  const avgBh = dims.reduce((s, d) => s + d.bh, 0) / n;
  const order = shuffledOrder(n, seed, rng);
  const nextAngle = () => baseRot + (jitter ? (rng() - 0.5) * 2 * jitter * 45 : 0);
  const inPlate = (cx, cy, r) => area.wrap || Math.hypot(cx - area.w / 2, cy - area.h / 2) <= plateR - r * 0.35;

  const spots = [];

  if (mode === 'grid') {
    const cellW = maxBw + gapPx;
    const cellH = maxBh + gapPx;
    const wrapFill = area.wrap && fill;
    let cols = wrapFill
      ? Math.max(1, Math.round(area.w / cellW))
      : fill
        ? Math.max(1, Math.floor((2 * plateR) / cellW))
        : Math.min(n, Math.max(1, Math.ceil(Math.sqrt(n * 1.4))));
    if (wrapFill && cols * maxBw > area.w * 0.96) cols = Math.max(1, Math.floor(area.w / cellW));
    const stepX = wrapFill ? area.w / cols : cellW;
    const maxRows = Math.max(1, Math.floor((bandH + gapPx * 0.4) / cellH));
    const rows = fill ? maxRows : Math.ceil(n / cols);
    const startCy = midCy - ((rows - 1) * cellH) / 2;

    let k = 0;
    for (let r = 0; r < rows; r++) {
      const cy = startCy + r * cellH;
      const inThisRow = fill ? cols : Math.min(cols, n - k);
      const startCx = wrapFill ? stepX / 2 : area.w / 2 - ((inThisRow - 1) * stepX) / 2;
      for (let c = 0; c < inThisRow; c++) {
        const idx = order[k % n];
        const d = dims[idx];
        k++;
        const cx = startCx + c * stepX;
        if (!inPlate(cx, cy, d.r)) continue;
        spots.push({ index: idx, cx, cy, w: d.w, h: d.h, rotDeg: nextAngle() });
      }
    }
    return spots;
  }

  if (mode === 'brick') {
    const rowStep = maxBh + gapPx;
    const maxRows = Math.max(1, Math.floor((bandH + gapPx * 0.45) / rowStep));
    const spanW = area.wrap ? (fill ? area.w : Math.min(area.w * 0.9, Math.max(area.safeW, n * (avgBw + gapPx) * 0.6))) : 2 * plateR;
    const rows = packRows(order, dims, spanW, gapPx, fill, maxRows);
    const startCy = midCy - ((rows.length - 1) * rowStep) / 2;

    rows.forEach((row, r) => {
      const cy = startCy + r * rowStep;
      const sumBw = row.reduce((s, it) => s + it.d.bw, 0);
      if (area.wrap && fill) {
        const gapEach = Math.max(0, area.w - sumBw) / row.length;
        const shift = (r % 2) * (area.w / (row.length * 2));
        let x = shift;
        for (const it of row) {
          const cx = ((x + it.d.bw / 2) % area.w + area.w) % area.w;
          spots.push({ index: it.idx, cx, cy, w: it.d.w, h: it.d.h, rotDeg: nextAngle() });
          x += it.d.bw + gapEach;
        }
      } else {
        const totalW = sumBw + Math.max(0, row.length - 1) * gapPx;
        const stagger = rows.length > 1 ? ((r % 2) - 0.5) * (avgBw * 0.35) : 0;
        let x = area.w / 2 - totalW / 2 + stagger;
        for (const it of row) {
          const cx = x + it.d.bw / 2;
          if (inPlate(cx, cy, it.d.r)) spots.push({ index: it.idx, cx, cy, w: it.d.w, h: it.d.h, rotDeg: nextAngle() });
          x += it.d.bw + gapPx;
        }
      }
    });
    return spots;
  }

  if (mode === 'ring') {
    if (!area.wrap) {
      const centerX = area.w / 2;
      const centerY = area.h / 2;
      const ringStep = maxBh + gapPx;
      let R = plateR - Math.max(maxBw, maxBh) * 0.55;
      let cursor = 0;
      const maxRings = fill ? 6 : 1;
      for (let ring = 0; ring < maxRings && R > maxBh * 0.55; ring++) {
        const circ = 2 * Math.PI * R;
        const step = avgBw + gapPx;
        const count = fill ? Math.max(3, Math.floor(circ / step)) : n;
        for (let i = 0; i < count; i++) {
          const idx = order[cursor % n];
          const d = dims[idx];
          cursor++;
          const theta = (i / count) * Math.PI * 2 - Math.PI / 2 + (ring % 2) * (Math.PI / count);
          const cx = centerX + Math.cos(theta) * R;
          const cy = centerY + Math.sin(theta) * R;
          const rotDeg = (theta * 180) / Math.PI + 90 + nextAngle();
          spots.push({ index: idx, cx, cy, w: d.w, h: d.h, rotDeg });
        }
        R -= ringStep;
      }
      if (fill && R <= maxBh * 0.55 && R >= -maxBh * 0.1) {
        const idx = order[cursor % n];
        const d = dims[idx];
        spots.push({ index: idx, cx: centerX, cy: centerY, w: d.w, h: d.h, rotDeg: nextAngle() });
      }
      return spots;
    }

    const rowStep = maxBh + gapPx;
    const maxBelts = fill ? Math.max(1, Math.floor((bandH + gapPx * 0.4) / rowStep)) : 1;
    const belts = packRows(order, dims, area.w, gapPx, fill, maxBelts);
    const startCy = midCy - ((belts.length - 1) * rowStep) / 2;
    belts.forEach((row, r) => {
      const cy = startCy + r * rowStep;
      const sumBw = row.reduce((s, it) => s + it.d.bw, 0);
      if (fill || sumBw + (row.length - 1) * gapPx > area.safeW) {
        const gapEach = Math.max(0, area.w - sumBw) / row.length;
        let x = (r % 2) * (area.w / (row.length * 2));
        for (const it of row) {
          const cx = ((x + it.d.bw / 2) % area.w + area.w) % area.w;
          spots.push({ index: it.idx, cx, cy, w: it.d.w, h: it.d.h, rotDeg: nextAngle() });
          x += it.d.bw + gapEach;
        }
      } else {
        const totalW = sumBw + Math.max(0, row.length - 1) * gapPx;
        let x = area.w / 2 - totalW / 2;
        for (const it of row) {
          spots.push({ index: it.idx, cx: x + it.d.bw / 2, cy, w: it.d.w, h: it.d.h, rotDeg: nextAngle() });
          x += it.d.bw + gapPx;
        }
      }
    });
    return spots;
  }

  // 'scatter' — organic anti-overlap best-candidate + gentle relaxation
  const avgCellArea = (avgBw + gapPx) * (avgBh + gapPx);
  const usableArea = area.wrap ? area.w * bandH : Math.PI * plateR * plateR;
  const target = fill ? Math.round(clamp((usableArea / Math.max(1, avgCellArea)) * 0.72, n, 72)) : n;
  const focusFront = area.wrap && !fill && n * avgCellArea < area.safeW * bandH * 0.8;
  const xMin = focusFront ? area.w * 0.22 : 0;
  const xSpan = focusFront ? area.w * 0.56 : area.w;

  const sampleSpot = (d) => {
    const minY = Math.min(midCy, topY + d.bh * 0.52);
    const maxY = Math.max(midCy, botY - d.bh * 0.52);
    if (!area.wrap) {
      const lim = Math.max(4, plateR - d.r * 0.75);
      const a = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * lim;
      return { cx: area.w / 2 + Math.cos(a) * rad, cy: area.h / 2 + Math.sin(a) * rad };
    }
    return { cx: xMin + rng() * xSpan, cy: minY + rng() * (maxY - minY) };
  };

  for (let k = 0; k < target; k++) {
    const idx = order[k % n];
    const d = dims[idx];
    let best = sampleSpot(d);
    let bestScore = -1;
    const tries = spots.length ? 36 : 1;
    for (let t = 0; t < tries; t++) {
      const cand = t === 0 ? best : sampleSpot(d);
      let minClear = Infinity;
      for (const s of spots) {
        const dx = Math.abs(wrapDx(cand.cx - s.cx, area));
        const dy = Math.abs(cand.cy - s.cy);
        const reqX = (d.bw + s.bw) / 2 + gapPx * 0.55;
        const reqY = (d.bh + s.bh) / 2 + gapPx * 0.55;
        minClear = Math.min(minClear, Math.max(dx / reqX, dy / reqY));
      }
      if (minClear > bestScore) {
        bestScore = minClear;
        best = cand;
        if (bestScore >= 1.25) break;
      }
    }
    spots.push({ index: idx, cx: best.cx, cy: best.cy, w: d.w, h: d.h, bw: d.bw, bh: d.bh, r: d.r, rotDeg: nextAngle() });
  }

  // Light repulsion pass so tight gaps separate cleanly
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 0; i < spots.length; i++) {
      const a = spots[i];
      for (let j = i + 1; j < spots.length; j++) {
        const b = spots[j];
        const dx = wrapDx(b.cx - a.cx, area);
        const dy = b.cy - a.cy;
        const reqX = (a.bw + b.bw) / 2 + gapPx * 0.45;
        const reqY = (a.bh + b.bh) / 2 + gapPx * 0.45;
        if (Math.abs(dx) >= reqX || Math.abs(dy) >= reqY) continue;
        const ox = reqX - Math.abs(dx);
        const oy = reqY - Math.abs(dy);
        if (ox < oy) {
          const push = (dx >= 0 ? 1 : -1) * ox * 0.25;
          a.cx -= push;
          b.cx += push;
        } else {
          const push = (dy >= 0 ? 1 : -1) * oy * 0.25;
          a.cy -= push;
          b.cy += push;
        }
      }
      if (area.wrap) {
        a.cx = ((a.cx % area.w) + area.w) % area.w;
        const minY = Math.min(midCy, topY + a.bh * 0.5);
        const maxY = Math.max(midCy, botY - a.bh * 0.5);
        a.cy = clamp(a.cy, minY, maxY);
      } else {
        const vx = a.cx - area.w / 2, vy = a.cy - area.h / 2;
        const dist = Math.hypot(vx, vy), lim = Math.max(4, plateR - a.r * 0.65);
        if (dist > lim) {
          a.cx = area.w / 2 + (vx / dist) * lim;
          a.cy = area.h / 2 + (vy / dist) * lim;
        }
      }
    }
  }

  return spots.map(({ index, cx, cy, w, h, rotDeg }) => ({ index, cx, cy, w, h, rotDeg }));
}

const normRot = (deg) => {
  const d = ((((Number(deg || 0) + 180) % 360) + 360) % 360) - 180;
  return d === -180 ? 180 : d;
};

// Rotational symmetry around tent apex center (0.5, 0.5) on the unfolded 2D tent canvas.
// 2way = 0 deg + 180 deg (opposite faces); 4way = 0, -90, 180, +90 deg (all four faces).
export function tentMirrorCopies(L, mode = L?.mirror) {
  if (!L) return [];
  if (mode !== '2way' && mode !== '4way') return [L];
  const x = Number(L.x) || 0;
  const y = Number(L.y) || 0;
  const rot = Number(L.rot) || 0;
  const opp = { ...L, x: 1 - x, y: 1 - y, rot: normRot(rot + 180) };
  if (mode === '2way') return [L, opp];
  const right = { ...L, x: 1 - y, y: x, rot: normRot(rot - 90) };
  const left = { ...L, x: y, y: 1 - x, rot: normRot(rot + 90) };
  return [L, right, opp, left];
}

// ---------- multi-select group geometry & transforms ----------

export function groupBoxOf(groupLayers, area) {
  if (!groupLayers?.length || !area) return null;
  const first = layerAabb(groupLayers[0], area);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const L of groupLayers) {
    const a = layerAabb(L, area);
    const cx = area.wrap ? first.cx + wrapDx(a.cx - first.cx, area) : a.cx;
    minX = Math.min(minX, cx - a.hw);
    maxX = Math.max(maxX, cx + a.hw);
    minY = Math.min(minY, a.cy - a.hh);
    maxY = Math.max(maxY, a.cy + a.hh);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return {
    cx,
    cy,
    w: Math.max(1, maxX - minX),
    h: Math.max(1, maxY - minY),
    x: area.wrap ? mod1(cx / area.w) : cx / area.w,
    y: 1 - cy / area.h,
    minX,
    maxX,
    minY,
    maxY,
  };
}

export function grabGroup(groupBox, area, X, Y, touch = false) {
  if (!groupBox || !area) return null;
  const reach = handleSize(area) * (touch ? 3.2 : 2);
  for (const cx of [groupBox.minX, groupBox.maxX]) {
    for (const cy of [groupBox.minY, groupBox.maxY]) {
      if (Math.hypot(wrapDx(X - cx, area), Y - cy) <= reach) return 'scale-group';
    }
  }
  const dx = wrapDx(X - groupBox.cx, area);
  const dy = Y - groupBox.cy;
  if (Math.abs(dx) <= groupBox.w / 2 && Math.abs(dy) <= groupBox.h / 2) return 'move-group';
  return null;
}

export function layersInMarquee(layers, area, x0, y0, x1, y1) {
  if (!layers?.length || !area) return [];
  const left = Math.min(x0, x1), right = Math.max(x0, x1);
  const top = Math.min(y0, y1), bottom = Math.max(y0, y1);
  const hit = [];
  for (const L of layers) {
    if (!L.visible || L.locked) continue;
    const a = layerAabb(L, area);
    const xs = area.wrap ? [a.cx - area.w, a.cx, a.cx + area.w] : [a.cx];
    if (xs.some((cx) => cx + a.hw >= left && cx - a.hw <= right) && a.cy + a.hh >= top && a.cy - a.hh <= bottom) {
      hit.push(L.id);
    }
  }
  return hit;
}

export function dragMoveGroup(start, area, X, Y, allLayers = []) {
  const gb = start.groupBox;
  const selSet = new Set(start.items.map((it) => it.id));
  const proxy = { id: '__group__', x: gb.x, y: gb.y, size: gb.h / area.h, aspect: gb.w / gb.h, rot: 0 };
  const peers = allLayers.filter((l) => !selSet.has(l.id));
  const snapped = dragMove({ L: proxy, X: start.X, Y: start.Y }, area, X, Y, peers);
  const dxNorm = area.wrap ? wrapDx((snapped.x - gb.x) * area.w, area) / area.w : snapped.x - gb.x;
  const dyNorm = snapped.y - gb.y;
  const positions = start.items.map((it) => ({
    id: it.id,
    x: area.wrap ? mod1(it.x + dxNorm) : clamp(it.x + dxNorm, -1.5, 2.5),
    y: clamp(it.y + dyNorm, -1.5, 2.5),
  }));
  return { positions, ...snapped };
}

export function dragScaleGroup(start, area, X, Y) {
  const gb = start.groupBox;
  const da = Math.hypot(wrapDx(start.X - gb.cx, area), start.Y - gb.cy);
  const db = Math.hypot(wrapDx(X - gb.cx, area), Y - gb.cy);
  let k = clamp(db / Math.max(1, da), 0.1, 6);
  // Keep every item inside valid size bounds so relative proportions never distort
  for (const it of start.items) {
    if (it.size * k < 0.02) k = Math.max(k, 0.02 / Math.max(0.001, it.size));
    if (it.size * k > 4) k = Math.min(k, 4 / Math.max(0.001, it.size));
  }
  return start.items.map((it) => {
    const dx = area.wrap ? wrapDx((it.x - gb.x) * area.w, area) / area.w : it.x - gb.x;
    const dy = it.y - gb.y;
    return {
      id: it.id,
      size: clamp(it.size * k, 0.02, 4),
      x: area.wrap ? mod1(gb.x + dx * k) : clamp(gb.x + dx * k, -1.5, 2.5),
      y: clamp(gb.y + dy * k, -1.5, 2.5),
    };
  });
}

export function alignGroup(groupLayers, area, how) {
  const gb = groupBoxOf(groupLayers, area);
  if (!gb) return [];
  const midX = area.midX ?? 0.5;
  const hw = (gb.w / 2) / area.w;
  const hh = (gb.h / 2) / area.h;
  let targetX = gb.x, targetY = gb.y;
  if (how === 'left') targetX = clamp(hw, 0, 1);
  else if (how === 'right') targetX = clamp(1 - hw, 0, 1);
  else if (how === 'center-x') targetX = midX;
  else if (how === 'top') targetY = clamp(1 - hh, 0, 1);
  else if (how === 'bottom') targetY = clamp(hh, 0, 1);
  else if (how === 'center-y') targetY = area.midY;
  const dx = targetX - gb.x;
  const dy = targetY - gb.y;
  return groupLayers.map((L) => ({
    id: L.id,
    x: area.wrap ? mod1(L.x + dx) : clamp(L.x + dx, -1.5, 2.5),
    y: clamp(L.y + dy, -1.5, 2.5),
  }));
}

export function scaleGroupStep(groupLayers, area, factor) {
  const gb = groupBoxOf(groupLayers, area);
  if (!gb) return [];
  let k = clamp(factor, 0.1, 6);
  for (const L of groupLayers) {
    if (L.size * k < 0.02) k = Math.max(k, 0.02 / Math.max(0.001, L.size));
    if (L.size * k > 4) k = Math.min(k, 4 / Math.max(0.001, L.size));
  }
  return groupLayers.map((L) => {
    const dx = area.wrap ? wrapDx((L.x - gb.x) * area.w, area) / area.w : L.x - gb.x;
    const dy = L.y - gb.y;
    return {
      id: L.id,
      size: clamp(L.size * k, 0.02, 4),
      x: area.wrap ? mod1(gb.x + dx * k) : clamp(gb.x + dx * k, -1.5, 2.5),
      y: clamp(gb.y + dy * k, -1.5, 2.5),
    };
  });
}

// ---------- Persistent layer groups & reusable components ----------

export function makeGroupId(layers = []) {
  let max = 0;
  for (const l of layers) {
    const m = String(l?.groupId || '').match(/^G(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return 'G' + (max + 1);
}

export function expandGroupSelection(layers = [], ids = []) {
  const byId = new Map(layers.map((l) => [l.id, l]));
  const want = new Set();
  const groupIds = new Set();
  for (const id of ids || []) {
    const L = byId.get(id);
    if (!L) continue;
    want.add(id);
    if (L.groupId) groupIds.add(L.groupId);
  }
  if (groupIds.size) {
    for (const l of layers) {
      if (l.groupId && groupIds.has(l.groupId)) want.add(l.id);
    }
  }
  return layers.filter((l) => want.has(l.id)).map((l) => l.id);
}

export function groupLayersOrder(layers = [], ids = [], groupId, groupName = '') {
  const selSet = new Set(ids || []);
  if (selSet.size < 2) return null;
  const gid = groupId || makeGroupId(layers);
  const gname = String(groupName || '').trim() || 'Grup';
  const picked = [];
  const rest = [];
  let insertAt = -1;
  layers.forEach((l, i) => {
    if (selSet.has(l.id)) {
      picked.push({ ...l, groupId: gid, groupName: gname });
      insertAt = rest.length;
    } else {
      rest.push(l);
    }
  });
  if (picked.length < 2) return null;
  if (insertAt < 0) insertAt = rest.length;
  const next = [...rest.slice(0, insertAt), ...picked, ...rest.slice(insertAt)];
  return { layers: next, groupId: gid, selectedIds: picked.map((l) => l.id) };
}

export function ungroupLayersList(layers = [], ids = []) {
  const expanded = new Set(expandGroupSelection(layers, ids));
  let changed = false;
  const next = layers.map((l) => {
    if (!expanded.has(l.id) || !l.groupId) return l;
    changed = true;
    const copy = { ...l };
    delete copy.groupId;
    delete copy.groupName;
    return copy;
  });
  return { layers: next, changed };
}

export function remapGroupIds(copiedLayers = [], existingLayers = []) {
  const map = new Map();
  let nextNum = 0;
  for (const l of existingLayers) {
    const m = String(l?.groupId || '').match(/^G(\d+)$/);
    if (m) nextNum = Math.max(nextNum, Number(m[1]));
  }
  return copiedLayers.map((l) => {
    if (!l?.groupId) return l;
    let gid = map.get(l.groupId);
    if (!gid) {
      nextNum += 1;
      gid = 'G' + nextNum;
      map.set(l.groupId, gid);
    }
    return { ...l, groupId: gid };
  });
}

export function serializeGroupComponent(groupLayers = [], area, opts = {}) {
  const list = groupLayers.filter(Boolean);
  if (!list.length || !area) return null;
  const gb = groupBoxOf(list, area);
  if (!gb || !gb.h || !gb.w) return null;
  const safeH = Math.max(1e-4, gb.h);
  const items = list.map((L) => {
    const clean = JSON.parse(JSON.stringify(L));
    delete clean.id;
    delete clean.groupId;
    delete clean.groupName;
    const relDx = area.wrap ? wrapDx((L.x - gb.x) * area.w, area) / safeH : ((L.x - gb.x) * area.w) / safeH;
    const relDy = ((L.y - gb.y) * area.h) / safeH;
    const relSize = ((L.size || 0.2) * area.h) / safeH;
    return { layer: clean, relDx, relDy, relSize };
  });
  return {
    name: String(opts.name || list[0]?.groupName || 'Ornamen Grup').trim().slice(0, 48) || 'Ornamen Grup',
    aspect: clamp(gb.w / safeH, 0.1, 12),
    itemCount: items.length,
    items,
  };
}

export function instantiateGroupComponent(comp, targetArea, opts = {}) {
  if (!comp?.items?.length || !targetArea) return [];
  const nextId = opts.nextId;
  const groupId = comp.items.length > 1 ? (opts.groupId || null) : null;
  const groupName = comp.name || 'Ornamen Grup';
  const aspect = clamp(comp.aspect || 1, 0.1, 12);
  const pad = targetArea.wrap ? 0.55 : 0.45;
  const maxH = targetArea.h * clamp(opts.fillRatio ?? 0.42, 0.1, 0.85);
  const maxW = targetArea.w * pad;
  const targetH = Math.min(maxH, maxW / aspect);
  const cxNorm = opts.x ?? (targetArea.midX ?? 0.5);
  const cyNorm = opts.y ?? (targetArea.midY ?? 0.5);
  const assetRemap = opts.assetRemap || {};

  return comp.items.map((it, idx) => {
    const L = JSON.parse(JSON.stringify(it.layer));
    L.id = typeof nextId === 'function' ? nextId(idx) : `C${idx + 1}`;
    if (groupId) {
      L.groupId = groupId;
      L.groupName = groupName;
    }
    if (L.type === 'image' && L.asset && assetRemap[L.asset]) {
      L.asset = assetRemap[L.asset];
    }
    L.size = clamp((it.relSize * targetH) / targetArea.h, 0.02, 4);
    const rawX = cxNorm + (it.relDx * targetH) / targetArea.w;
    L.x = targetArea.wrap ? mod1(rawX) : clamp(rawX, -1.5, 2.5);
    L.y = clamp(cyNorm + (it.relDy * targetH) / targetArea.h, -1.5, 2.5);
    return L;
  });
}

// ---------- Two-sided Umbul-umbul side layout transitions ----------

export function cloneBannerFrontToBack(frontLayers = [], existingLayers = [], nextId) {
  const raw = [];
  for (let i = 0; i < frontLayers.length; i++) {
    const L = frontLayers[i];
    const c = JSON.parse(JSON.stringify(L));
    c.id = typeof nextId === 'function' ? nextId(i) : `${L.id}_b`;
    c.x = clamp(1 - L.x, -0.5, 1.5);
    delete c.sample;
    raw.push(c);
  }
  return remapGroupIds(raw, existingLayers);
}

export function remapBannerSideLayers(layers = [], fromSide, toSide, widthCm = 80, nextId) {
  const wasDiff = fromSide === 'diff';
  const isDiff = toSide === 'diff';
  if (wasDiff === isDiff) return null;
  const pm = bannerPanelMetrics(widthCm, 'diff');

  if (!wasDiff && isDiff) {
    const front = layers.map((L) => ({
      ...JSON.parse(JSON.stringify(L)),
      x: clamp(L.x * pm.pSpan, -0.5, 0.5),
    }));
    const back = cloneBannerFrontToBack(front, front, nextId);
    return [...front, ...back];
  }

  // diff -> same/mirror: keep front side layers; if empty, mirror back layers onto front
  const frontHalf = layers.filter((l) => l.x <= 0.505);
  const src = frontHalf.length ? frontHalf : layers.map((l) => ({ ...l, x: 1 - l.x }));
  return src.map((L) => ({
    ...JSON.parse(JSON.stringify(L)),
    x: clamp(L.x / pm.pSpan, -0.5, 1.5),
  }));
}
