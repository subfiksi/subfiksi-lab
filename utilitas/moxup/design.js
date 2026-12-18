// Paints the design layers onto the print canvas, which stage.js wraps around the product.
import { boxOf, selectionBoxOf, repeatModeOf, repeatSpots, handleSize, knobOffset, arrangePattern, tentMirrorCopies, groupBoxOf } from './layout.js';
import { traceOrnamentCanvas } from './ornaments.js';

// ---------- uploaded images ----------
export const assets = new Map(); // id -> { src: canvas, w, h: original pixels, cut, thumb }
let serial = 0;
// Keep high-res print uploads up to 6144 px on the long side so large banners & tents stay sharp
const WORK = 6144;

function buildAssetEntry(image, file = null) {
  const w = image.naturalWidth || image.width, h = image.naturalHeight || image.height;
  const k = Math.min(1, WORK / Math.max(w, h));
  const src = document.createElement('canvas');
  src.width = Math.max(1, Math.round(w * k));
  src.height = Math.max(1, Math.round(h * k));
  const g = src.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, 0, 0, src.width, src.height);
  return { src, w, h, cut: null, fx: null, thumb: null, fileName: file?.name || '', rawFile: file || null };
}

export function addAsset(image, file = null) {
  const id = 'img' + ++serial;
  assets.set(id, buildAssetEntry(image, file));
  return id;
}

export function putAsset(id, image, file = null) {
  const m = String(id).match(/^img(\d+)$/);
  if (m) serial = Math.max(serial, Number(m[1]));
  assets.set(id, buildAssetEntry(image, file));
  return id;
}

export function clearAssets() {
  assets.clear();
}

export function thumbUrl(id) {
  const a = assets.get(id);
  if (!a.thumb) {
    const c = document.createElement('canvas');
    c.width = c.height = 72;
    const k = Math.min(72 / a.src.width, 72 / a.src.height);
    c.getContext('2d').drawImage(a.src, 36 - (a.src.width * k) / 2, 36 - (a.src.height * k) / 2, a.src.width * k, a.src.height * k);
    a.thumb = c.toDataURL();
  }
  return a.thumb;
}

// White (and nearly white) becomes see-through, so a logo on a white page sits cleanly on a coloured product.
function whiteToClear(src, tol) {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0);
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
  const t = tol * 255, soft = 24; // fade over the next 24 levels so edges stay smooth
  for (let i = 0; i < d.length; i += 4) {
    const far = 255 - Math.min(d[i], d[i + 1], d[i + 2]); // distance from pure white
    if (far <= t) d[i + 3] = 0;
    else if (far < t + soft) d[i + 3] = (d[i + 3] * (far - t)) / soft;
  }
  g.putImageData(im, 0, 0);
  return c;
}

// The picture a layer draws: the upload, with white removed and colours adjusted when asked.
// Adjusting happens here on a canvas of its own, never with ctx.filter on the print canvas:
// in Chrome a filter there made later drawing land in the wrong order (old pictures reappeared).
function source(L) {
  const a = assets.get(L.asset);
  let pic = a.src;
  if (L.cut) {
    if (!a.cut || a.cut.tol !== L.cutTol) a.cut = { tol: L.cutTol, canvas: whiteToClear(a.src, L.cutTol) };
    pic = a.cut.canvas;
  }
  const tint = L.tintMode === 'white' ? '#FFFFFF'
    : L.tintMode === 'black' ? '#000000'
    : L.tintMode === 'custom' ? (L.tintColor || '#FF6600')
    : '';
  if (!tint && L.bright === 1 && L.contrast === 1 && L.sat === 1) return pic;
  const key = [L.cut && L.cutTol, L.bright, L.contrast, L.sat, tint].join();
  if (!a.fx || a.fx.key !== key) {
    const c = document.createElement('canvas');
    c.width = pic.width;
    c.height = pic.height;
    const g = c.getContext('2d');
    if (tint) {
      g.drawImage(pic, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = tint;
      g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'source-over';
    } else {
      g.filter = `brightness(${L.bright}) contrast(${L.contrast}) saturate(${L.sat})`;
      g.drawImage(pic, 0, 0);
    }
    a.fx = { key, canvas: c };
  }
  return a.fx.canvas;
}

const mipCache = new WeakMap();
function mipSource(pic, targetW, targetH) {
  if (!pic || !pic.width || !pic.height || typeof document === 'undefined') return pic;
  const need = Math.max(targetW, targetH);
  const srcLong = Math.max(pic.width, pic.height);
  if (srcLong <= need * 1.9 || srcLong <= 512) return pic;
  let tiers = mipCache.get(pic);
  if (!tiers) {
    tiers = new Map();
    mipCache.set(pic, tiers);
  }
  const idealTier = need <= 384 ? 512 : need <= 768 ? 1024 : need <= 1536 ? 2048 : 0;
  if (!idealTier || srcLong <= idealTier * 1.15) return pic;
  if (!tiers.has(idealTier)) {
    const k = idealTier / srcLong;
    const cw = Math.max(1, Math.round(pic.width * k));
    const ch = Math.max(1, Math.round(pic.height * k));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const cg = c.getContext('2d');
    cg.imageSmoothingEnabled = true;
    cg.imageSmoothingQuality = 'high';
    cg.drawImage(pic, 0, 0, cw, ch);
    tiers.set(idealTier, c);
  }
  return tiers.get(idealTier);
}

// ---------- text ----------
const LINE = 1.15;
const meter = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;

export const fontCss = (L, px) => `${L.italic ? 'italic ' : ''}${L.bold ? 700 : 400} ${px}px "${L.font}", sans-serif`;

function prep(g, L) {
  g.font = fontCss(L, 100);
  if ('letterSpacing' in g) g.letterSpacing = (L.spacing || 0) * 100 + 'px';
}

// Text laid out at font size 100: the box that holds it, and paint(g, put) which calls
// put(string, x, y) for every piece with g's origin at the box centre.
function textLayout(L) {
  prep(meter, L);
  const pad = 6 + L.stroke * 50; // room for the outline
  const text = L.text || ' ';

  if (!L.curve) {
    const lines = text.split('\n');
    const w = Math.max(1, ...lines.map((t) => meter.measureText(t).width)) + pad * 2;
    const h = lines.length * 100 * LINE + pad * 2;
    return {
      w, h,
      paint(g, put) {
        g.textAlign = L.align;
        g.textBaseline = 'middle';
        const x = L.align === 'left' ? -w / 2 + pad : L.align === 'right' ? w / 2 - pad : 0;
        lines.forEach((t, i) => put(t, x, -h / 2 + pad + (i + 0.5) * 100 * LINE));
      },
    };
  }

  // Curved: one line bent along a circle. Positive = arch (bulges up), negative = smile.
  const chars = [...text.replace(/\n/g, ' ')];
  const adv = chars.map((c) => meter.measureText(c).width);
  const total = adv.reduce((p, q) => p + q, 0) || 1;
  const up = L.curve > 0;
  const theta = Math.min((Math.abs(L.curve) * Math.PI) / 180, total / 70); // keep the circle wider than a glyph
  const r = total / theta, half = theta / 2;
  const m = meter.measureText('Hg');
  const asc = m.fontBoundingBoxAscent || 80, desc = m.fontBoundingBoxDescent || 22;
  const ro = r + (up ? asc : desc), ri = Math.max(0, r - (up ? desc : asc));
  // extents with the circle centre at 0,0 and the arch pointing up; a smile is the same shape upside down
  const xmax = half >= Math.PI / 2 ? ro : ro * Math.sin(half);
  const bottom = half >= Math.PI ? ro : half <= Math.PI / 2 ? -ri * Math.cos(half) : -ro * Math.cos(half);
  const mid = (bottom - ro) / 2;
  return {
    w: 2 * xmax + pad * 2,
    h: bottom + ro + pad * 2,
    paint(g, put) {
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      let run = -total / 2;
      chars.forEach((c, i) => {
        const phi = (run + adv[i] / 2) / r;
        run += adv[i];
        g.save();
        if (up) { g.translate(0, -mid); g.rotate(phi); g.translate(0, -r); }
        else { g.translate(0, mid); g.rotate(-phi); g.translate(0, r); }
        put(c, 0, 0);
        g.restore();
      });
    },
  };
}

// Size of a text layer's box at font size 100.
export function textBox(L) {
  const { w, h } = textLayout(L);
  return { w, h };
}

function drawText(g, L, h) {
  const t = textLayout(L), k = h / t.h;
  g.scale(k, k);
  prep(g, L);
  if (L.stroke > 0) { // all outlines first, so no outline covers a neighbouring letter
    g.lineWidth = L.stroke * 100;
    g.lineJoin = 'round';
    g.strokeStyle = L.strokeColor;
    t.paint(g, (s, x, y) => g.strokeText(s, x, y));
  }
  g.fillStyle = L.color;
  t.paint(g, (s, x, y) => g.fillText(s, x, y));
}

// ---------- layers ----------
function traceShapePath(g, L, w, h) {
  const hw = w / 2, hh = h / 2;
  g.beginPath();
  if (L.shape === 'ellipse') {
    g.ellipse(0, 0, Math.max(0.5, hw), Math.max(0.5, hh), 0, 0, Math.PI * 2);
  } else if (L.shape === 'triangle') {
    g.moveTo(0, -hh);
    g.lineTo(hw, hh);
    g.lineTo(-hw, hh);
    g.closePath();
  } else if (L.shape === 'star') {
    const spikes = 5;
    for (let i = 0; i < spikes * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / spikes;
      const k = i % 2 === 0 ? 1 : 0.44;
      const px = Math.cos(a) * hw * k;
      const py = Math.sin(a) * hh * k;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
  } else if (L.shape === 'line') {
    g.moveTo(-hw, 0);
    g.lineTo(hw, 0);
  } else if (L.shape === 'ornament' && L.ornament) {
    traceOrnamentCanvas(g, L.ornament, w, h);
  } else {
    const r = Math.min(hw, hh) * Math.max(0, Math.min(1, L.radius ?? 0));
    if (r > 0.5 && g.roundRect) g.roundRect(-hw, -hh, w, h, r);
    else g.rect(-hw, -hh, w, h);
  }
}

function drawShape(g, L, w, h, unit, opts = {}) {
  const u = unit || Math.max(w, h) * 0.5;
  if (L.shape === 'line') {
    if (opts.fillOnly) return;
    const lw = Math.max(2, (L.stroke || 0.08) * u * 0.16);
    g.save();
    traceShapePath(g, L, w, h);
    g.strokeStyle = L.strokeColor || L.fillColor || '#14171F';
    g.lineWidth = lw;
    g.lineCap = 'round';
    if (L.dashed) g.setLineDash([lw * 2.2, lw * 1.6]);
    g.stroke();
    g.restore();
    return;
  }

  g.save();
  traceShapePath(g, L, w, h);
  if (!opts.strokeOnly && (L.fillMode || 'solid') !== 'none') {
    if (L.fillMode === 'gradient') {
      const rad = ((L.gradAngle ?? 180) * Math.PI) / 180;
      const dx = Math.sin(rad) * (w / 2);
      const dy = -Math.cos(rad) * (h / 2);
      const grad = g.createLinearGradient(-dx, -dy, dx, dy);
      grad.addColorStop(0, L.fillColor || '#003380');
      grad.addColorStop(1, L.fillColor2 || '#FF6600');
      g.fillStyle = grad;
    } else {
      g.fillStyle = L.fillColor || '#003380';
    }
    g.fill(L.shape === 'ornament' ? 'evenodd' : 'nonzero');
  }
  const strokeAmt = L.stroke ?? 0;
  if (!opts.fillOnly && strokeAmt > 0.001) {
    const lw = Math.max(1.5, strokeAmt * u * 0.14);
    g.strokeStyle = L.strokeColor || '#14171F';
    g.lineWidth = lw;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    if (L.dashed) g.setLineDash([lw * 2.2, lw * 1.6]);
    g.stroke();
  }
  g.restore();
}

function paintItem(c, L, w, h, rotRad, unit, opts = {}) {
  c.rotate(rotRad);
  c.scale(L.flipX ? -1 : 1, L.flipY ? -1 : 1);
  if (L.type === 'image') c.drawImage(mipSource(source(L), w, h), -w / 2, -h / 2, w, h);
  else if (L.type === 'shape') drawShape(c, L, w, h, unit, opts);
  else drawText(c, L, h);
}

function drawLayer(g, area, L, opts = {}) {
  const b = boxOf(L, area);
  const paint = (c) => paintItem(c, L, b.w, b.h, b.rot, area.unit, opts);

  let stamp = null;
  if (repeatModeOf(L) !== 'none' && !opts.fillOnly && !opts.strokeOnly) { // paint one tile, then stamp it cleanly
    const c = Math.abs(Math.cos(b.rot)), s = Math.abs(Math.sin(b.rot));
    stamp = document.createElement('canvas');
    stamp.width = Math.max(2, Math.ceil(b.w * c + b.h * s) + 2);
    stamp.height = Math.max(2, Math.ceil(b.w * s + b.h * c) + 2);
    const sg = stamp.getContext('2d');
    sg.imageSmoothingQuality = 'high';
    sg.translate(stamp.width / 2, stamp.height / 2);
    paint(sg);
  }

  g.save();
  g.globalAlpha = L.opacity;
  for (const [x, y] of repeatSpots(L, b, area)) {
    g.save();
    g.translate(x, y);
    if (stamp) g.drawImage(stamp, -stamp.width / 2, -stamp.height / 2);
    else paint(g);
    g.restore();
  }
  g.restore();
}

function drawPattern(g, area, layers, pattern) {
  const active = layers.filter((l) => l.visible);
  if (!active.length) return;
  const placed = arrangePattern(active, area, pattern);
  for (const spot of placed) {
    const L = active[spot.index];
    const rotRad = (spot.rotDeg * Math.PI) / 180;
    const reach = Math.hypot(spot.w, spot.h) / 2;
    const xs = [spot.cx];
    if (area.wrap) {
      if (spot.cx - reach < 0) xs.push(spot.cx + area.w);
      if (spot.cx + reach > area.w) xs.push(spot.cx - area.w);
    }
    g.save();
    g.globalAlpha = L.opacity;
    for (const x of xs) {
      g.save();
      g.translate(x, spot.cy);
      paintItem(g, L, spot.w, spot.h, rotRad, area.unit);
      g.restore();
    }
    g.restore();
  }
}

// Frame, corner handles and rotate knob of the selected layer(s). Editing aid only: never exported.
export function drawSelection(g, area, target) {
  if (!target) return;
  if (Array.isArray(target)) {
    const vis = target.filter((l) => l?.visible);
    if (!vis.length) return;
    if (vis.length === 1) {
      drawSingleSelection(g, area, vis[0]);
      return;
    }
    drawMultiSelection(g, area, vis);
    return;
  }
  if (target.visible) drawSingleSelection(g, area, target);
}

function drawMultiSelection(g, area, selLayers) {
  const hs = handleSize(area), lw = area.unit * 0.008;
  for (const ox of area.wrap ? [-area.w, 0, area.w] : [0]) {
    for (const L of selLayers) {
      const b = selectionBoxOf(L, area);
      g.save();
      g.translate(b.cx + ox, b.cy);
      g.rotate(b.rot);
      g.lineWidth = lw * 1.8;
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
      g.lineWidth = lw * 0.85;
      g.strokeStyle = '#003380';
      g.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
      g.restore();
    }
  }
  const gb = groupBoxOf(selLayers, area);
  if (!gb) return;
  const anyUnlocked = selLayers.some((l) => !l.locked);
  const dot = (x, y) => {
    g.beginPath();
    g.arc(x, y, hs, 0, Math.PI * 2);
    g.fillStyle = '#ffffff';
    g.fill();
    g.lineWidth = lw * 1.5;
    g.strokeStyle = '#003380';
    g.stroke();
  };
  for (const ox of area.wrap ? [-area.w, 0, area.w] : [0]) {
    g.save();
    g.translate(ox, 0);
    g.setLineDash([lw * 4, lw * 2.5]);
    g.lineWidth = lw * 2.2;
    g.strokeStyle = '#ffffff';
    g.strokeRect(gb.minX, gb.minY, gb.w, gb.h);
    g.lineWidth = lw * 1.1;
    g.strokeStyle = '#FF6600';
    g.strokeRect(gb.minX, gb.minY, gb.w, gb.h);
    g.setLineDash([]);
    if (anyUnlocked) {
      for (const cx of [gb.minX, gb.maxX]) {
        for (const cy of [gb.minY, gb.maxY]) dot(cx, cy);
      }
    }
    g.restore();
  }
}

function drawSingleSelection(g, area, L) {
  const b = selectionBoxOf(L, area), hs = handleSize(area), lw = area.unit * 0.008, knob = -b.h / 2 - knobOffset(area);
  const isSingleShape = L.type === 'shape' && repeatModeOf(L) === 'none';
  const dot = (x, y) => {
    g.beginPath();
    g.arc(x, y, hs, 0, Math.PI * 2);
    g.fillStyle = '#ffffff';
    g.fill();
    g.lineWidth = lw * 1.5;
    g.strokeStyle = '#003380';
    g.stroke();
  };
  for (const ox of area.wrap ? [-area.w, 0, area.w] : [0]) {
    g.save();
    g.translate(b.cx + ox, b.cy);
    g.rotate(b.rot);
    g.lineWidth = lw * 2.5;
    g.strokeStyle = '#ffffff';
    g.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
    g.lineWidth = lw;
    g.strokeStyle = '#003380';
    g.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
    if (L.locked) { g.restore(); continue; } // nothing to grab: frame only
    g.beginPath();
    g.moveTo(0, -b.h / 2);
    g.lineTo(0, knob);
    g.stroke();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) dot((sx * b.w) / 2, (sy * b.h) / 2);
    if (isSingleShape) {
      const pill = (px, py, pw, ph) => {
        g.beginPath();
        if (g.roundRect) g.roundRect(px - pw / 2, py - ph / 2, pw, ph, Math.min(pw, ph) / 2);
        else g.rect(px - pw / 2, py - ph / 2, pw, ph);
        g.fillStyle = '#ffffff';
        g.fill();
        g.lineWidth = lw * 1.4;
        g.strokeStyle = '#003380';
        g.stroke();
      };
      const sl = hs * 2.2, st = hs * 0.95;
      pill(-b.w / 2, 0, st, sl);
      pill(b.w / 2, 0, st, sl);
      pill(0, -b.h / 2, sl, st);
      pill(0, b.h / 2, sl, st);
    }
    dot(0, knob);
    g.restore();
  }
}

// Snap guide lines shown while a dragged layer aligns to canvas centre or another layer.
export function drawSnap(g, area, snap) {
  const cx = (snap.lineX ?? area.midX ?? 0.5) * area.w;
  const cy = (1 - (snap.lineY ?? area.midY)) * area.h;
  g.save();
  g.lineWidth = area.unit * 0.008;
  g.strokeStyle = '#FF6600';
  g.beginPath();
  if (snap.x) { g.moveTo(cx, 0); g.lineTo(cx, area.h); }
  if (snap.y) { g.moveTo(0, cy); g.lineTo(area.w, cy); }
  g.stroke();
  g.restore();
}

function paintTentPanels(g, cv, tc) {
  const W = cv.width, H = cv.height;
  const m = 1 / 12, hi = 1 - m;
  const tri = (col, x1, y1, x2, y2, x3, y3) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(x1 * W, y1 * H);
    g.lineTo(x2 * W, y2 * H);
    g.lineTo(x3 * W, y3 * H);
    g.closePath();
    g.fill();
  };
  const rect = (col, x, y, w, h) => {
    g.fillStyle = col;
    g.fillRect(x * W, y * H, w * W, h * H);
  };
  // Subtle +1px bleed at seams so mipmapping never shows hairline gaps
  tri(tc.atap_depan,    0.5, 0.5, m, hi, hi, hi);
  tri(tc.atap_kanan,    0.5, 0.5, hi, m, hi, hi);
  tri(tc.atap_belakang, 0.5, 0.5, m, m, hi, m);
  tri(tc.atap_kiri,     0.5, 0.5, m, m, m, hi);
  rect(tc.poni_depan,    m, hi, hi - m, m);
  rect(tc.poni_kanan,    hi, m, m, hi - m);
  rect(tc.poni_belakang, m, 0, hi - m, m);
  rect(tc.poni_kiri,     0, m, m, hi - m);
}

function drawClippedGroup(g, area, mask, children) {
  drawLayer(g, area, mask, { fillOnly: true });
  const b = boxOf(mask, area);
  for (const [sx, sy] of repeatSpots(mask, b, area)) {
    g.save();
    g.save();
    g.translate(sx, sy);
    g.rotate(b.rot);
    g.scale(mask.flipX ? -1 : 1, mask.flipY ? -1 : 1);
    traceShapePath(g, mask, b.w, b.h);
    g.restore();
    g.clip(mask.shape === 'ornament' ? 'evenodd' : 'nonzero');
    for (const child of children) drawLayer(g, area, child);
    g.restore();
  }
  drawLayer(g, area, mask, { strokeOnly: true });
}

// selected / snap are editing aids; pass null for a clean print (exports).
export function compose(cv, area, layers, selected, snap, pattern = null, tentColors = null, { interactive = false } = {}) {
  const g = cv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cv.width, cv.height);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = interactive ? 'medium' : 'high';
  if (tentColors) paintTentPanels(g, cv, tentColors);
  if (pattern?.on) {
    drawPattern(g, area, layers, pattern);
  } else {
    const active = layers.filter((l) => l.visible);
    for (let i = 0; i < active.length; i++) {
      const L = active[i];
      if (L.type === 'shape' && L.shape !== 'line' && !L.clipBelow) {
        const children = [];
        while (i + 1 < active.length && active[i + 1].clipBelow) {
          children.push(active[++i]);
        }
        if (children.length) {
          if (tentColors && (L.mirror === '2way' || L.mirror === '4way')) {
            const maskCopies = tentMirrorCopies(L, L.mirror);
            for (let k = 0; k < maskCopies.length; k++) {
              const childCopies = children.map((ch) => tentMirrorCopies(ch, L.mirror)[k]);
              drawClippedGroup(g, area, maskCopies[k], childCopies);
            }
          } else {
            drawClippedGroup(g, area, L, children);
          }
          continue;
        }
      }
      const copies = tentColors ? tentMirrorCopies(L) : [L];
      for (const copy of copies) drawLayer(g, area, copy);
    }
    if (snap) drawSnap(g, area, snap);
    if (selected) drawSelection(g, area, selected);
  }
}
