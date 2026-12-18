// Pure 2D Print / Blueprint Exporter for MOXUP (PNG, Vector SVG, and PDF 1.4)
// Generates print-ready clean artwork, full dieline blueprints, or blank dieline templates
// 100% locally in the browser with no external dependencies.
import { buildDieline, drawDielineCanvas } from './dieline.js';
import { getGarmentPattern, drawGarmentPatternFill, zoneColorOf } from './uvPattern.js';
import { bannerOutlinePolygons } from './bannerShapes.js';
import { k3OutlinePolygons } from './k3Shapes.js';
import { collectPrintSpec, formatPrintSpecText, renderSpecSummaryCanvas, sanitizeAssetName } from './printSpec.js';
import { buildZip } from './zipBuilder.js';
import { scaleOrnamentSvgPaths } from './ornaments.js';
import { boxOf, repeatModeOf, repeatSpots } from './layout.js';
import * as design from './design.js';

const PT_PER_CM = 72 / 2.54; // 28.3464567 pt/cm

function escXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function encodeAscii(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 0x7f;
  return bytes;
}

function svgShapeNode(L, w, h, unit, opts = {}, defs = null, uid = '0') {
  const hw = w / 2, hh = h / 2;
  const op = (L.opacity ?? 1) < 0.999 && !opts.inClip ? ` opacity="${(L.opacity ?? 1).toFixed(3)}"` : '';
  if (L.shape === 'line') {
    if (opts.fillOnly) return '';
    const lw = Math.max(2, (L.stroke || 0.08) * unit * 0.16);
    const dash = L.dashed ? ` stroke-dasharray="${(lw * 2.2).toFixed(2)} ${(lw * 1.6).toFixed(2)}"` : '';
    const sc = escXml(L.strokeColor || L.fillColor || '#14171F');
    return `<line x1="${(-hw).toFixed(2)}" y1="0" x2="${hw.toFixed(2)}" y2="0" fill="none" stroke="${sc}" stroke-width="${lw.toFixed(2)}" stroke-linecap="round"${dash}${op}/>`;
  }

  let fillAttr = ' fill="none"';
  if (!opts.strokeOnly && (L.fillMode || 'solid') !== 'none') {
    if (L.fillMode === 'gradient' && defs) {
      const gid = `grad_${uid}`;
      const rad = ((L.gradAngle ?? 180) * Math.PI) / 180;
      const dx = Math.sin(rad) * hw;
      const dy = -Math.cos(rad) * hh;
      defs.push(
        `<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${(-dx).toFixed(2)}" y1="${(-dy).toFixed(2)}" x2="${dx.toFixed(2)}" y2="${dy.toFixed(2)}">`
        + `<stop offset="0%" stop-color="${escXml(L.fillColor || '#003380')}"/>`
        + `<stop offset="100%" stop-color="${escXml(L.fillColor2 || '#FF6600')}"/>`
        + `</linearGradient>`,
      );
      fillAttr = ` fill="url(#${gid})"`;
    } else {
      fillAttr = ` fill="${escXml(L.fillColor || '#003380')}"`;
    }
  }

  let strokeAttr = '';
  const strokeAmt = L.stroke ?? 0;
  if (!opts.fillOnly && strokeAmt > 0.001) {
    const lw = Math.max(1.5, strokeAmt * unit * 0.14);
    const dash = L.dashed ? ` stroke-dasharray="${(lw * 2.2).toFixed(2)} ${(lw * 1.6).toFixed(2)}"` : '';
    strokeAttr = ` stroke="${escXml(L.strokeColor || '#14171F')}" stroke-width="${lw.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"${dash}`;
  }

  const attrs = opts.geomOnly ? '' : `${fillAttr}${strokeAttr}${op}`;

  if (L.shape === 'ellipse') {
    return `<ellipse cx="0" cy="0" rx="${Math.max(0.5, hw).toFixed(2)}" ry="${Math.max(0.5, hh).toFixed(2)}"${attrs}/>`;
  }
  if (L.shape === 'triangle') {
    const pts = `0,${(-hh).toFixed(2)} ${hw.toFixed(2)},${hh.toFixed(2)} ${(-hw).toFixed(2)},${hh.toFixed(2)}`;
    return `<polygon points="${pts}"${attrs}/>`;
  }
  if (L.shape === 'star') {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const k = i % 2 === 0 ? 1 : 0.44;
      pts.push(`${(Math.cos(a) * hw * k).toFixed(2)},${(Math.sin(a) * hh * k).toFixed(2)}`);
    }
    return `<polygon points="${pts.join(' ')}"${attrs}/>`;
  }
  if (L.shape === 'ornament' && L.ornament) {
    const ds = scaleOrnamentSvgPaths(L.ornament, w, h);
    if (!ds.length) return '';
    return `<path d="${ds.join(' ')}" fill-rule="evenodd" clip-rule="evenodd"${attrs}/>`;
  }
  const rx = Math.min(hw, hh) * Math.max(0, Math.min(1, L.radius ?? 0));
  const rxAttr = rx > 0.5 ? ` rx="${rx.toFixed(2)}" ry="${rx.toFixed(2)}"` : '';
  return `<rect x="${(-hw).toFixed(2)}" y="${(-hh).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}"${rxAttr}${attrs}/>`;
}

function svgLayerTransform(L, cx, cy) {
  const rot = L.rot ? ` rotate(${L.rot})` : '';
  const sc = L.flipX || L.flipY ? ` scale(${L.flipX ? -1 : 1},${L.flipY ? -1 : 1})` : '';
  return `translate(${cx.toFixed(2)},${cy.toFixed(2)})${rot}${sc}`;
}

function svgSpots(L, cx, ox, W, bw, bh, wrap) {
  const out = [cx];
  if (!wrap) return out;
  const reach = Math.hypot(bw, bh) / 2;
  if (cx - ox - reach < 0) out.push(cx + W);
  if (cx - ox + reach > W) out.push(cx - W);
  return out;
}

function buildSvgVectorLayers({ layers, layerHrefs = {}, area, W, H, ox, oy, defs }) {
  const active = layers.filter((l) => l.visible);
  const svgUnit = area?.unit && area?.w ? (area.unit * W) / area.w : W * 0.5;
  const wrap = !!area?.wrap;
  const nodes = [];
  let seq = 0;

  const emitSingle = (L, opts = {}) => {
    const id = ++seq;
    const rMode = repeatModeOf(L);
    if (L.type === 'shape' && rMode !== 'full') {
      const svgArea = { w: W, h: H, unit: svgUnit, wrap };
      const b = boxOf(L, svgArea);
      const pts = repeatSpots(L, b, svgArea);
      return pts.map(([px, py], k) => {
        const inner = svgShapeNode(L, b.w, b.h, svgUnit, opts, defs, `${id}_${k}`);
        if (!inner) return '';
        return `<g transform="${svgLayerTransform(L, ox + px, oy + py)}">${inner}</g>`;
      }).join('');
    }
    const href = layerHrefs[L.id];
    if (!href) return '';
    return `<image href="${escXml(href)}" x="${ox}" y="${oy}" width="${W}" height="${H}" preserveAspectRatio="none"/>`;
  };

  const chunks = [];
  for (let i = 0; i < active.length; i++) {
    const L = active[i];
    if (L.type === 'shape' && L.shape !== 'line' && !L.clipBelow && repeatModeOf(L) !== 'full') {
      const children = [];
      while (i + 1 < active.length && active[i + 1].clipBelow) {
        children.push(active[++i]);
      }
      if (children.length) {
        const svgArea = { w: W, h: H, unit: svgUnit, wrap };
        const b = boxOf(L, svgArea);
        const pts = repeatSpots(L, b, svgArea);
        const parts = [];
        const baseFill = emitSingle(L, { fillOnly: true });
        if (baseFill) parts.push(baseFill);
        for (let k = 0; k < pts.length; k++) {
          const cid = `maskClip_${++seq}`;
          const geom = svgShapeNode(L, b.w, b.h, svgUnit, { geomOnly: true });
          defs.push(`<clipPath id="${cid}"><g transform="${svgLayerTransform(L, ox + pts[k][0], oy + pts[k][1])}">${geom}</g></clipPath>`);
          const childMarkup = children.map((c) => emitSingle(c)).join('');
          if (childMarkup) parts.push(`<g clip-path="url(#${cid})">${childMarkup}</g>`);
        }
        const baseStroke = emitSingle(L, { strokeOnly: true });
        if (baseStroke) parts.push(baseStroke);
        const markup = parts.join('');
        if (markup) chunks.push({ groupId: L.groupId || null, groupName: L.groupName || '', markup });
        continue;
      }
    }
    const one = emitSingle(L);
    if (one) chunks.push({ groupId: L.groupId || null, groupName: L.groupName || '', markup: one });
  }

  for (let i = 0; i < chunks.length; i++) {
    const cur = chunks[i];
    if (!cur.groupId) {
      nodes.push(cur.markup);
      continue;
    }
    const gid = cur.groupId;
    const gname = cur.groupName || 'Grup';
    const body = [cur.markup];
    while (i + 1 < chunks.length && chunks[i + 1].groupId === gid) {
      body.push(chunks[++i].markup);
    }
    nodes.push(`<g id="grup-${escXml(gid)}" data-name="${escXml(gname)}">${body.join('')}</g>`);
  }
  return nodes;
}

function assetUnitLabel(L) {
  if (!L) return 'Elemen';
  if (L.type === 'text') {
    const clean = String(L.text || '').replace(/\s+/g, ' ').trim().slice(0, 24);
    return clean ? `teks-${clean}` : 'teks';
  }
  const base = L.name || L.ornament || L.shape || 'elemen';
  if (L.type === 'shape') {
    const rMode = repeatModeOf(L);
    if (rMode === 'grid') return `${base} ${L.cols ?? 2}x${L.rows ?? 6}`;
    if (rMode === 'step') return `${base} tangga ${L.cols ?? 2}x${L.rows ?? 6}`;
    if (rMode === 'full') return `${base} penuh`;
  }
  return base;
}

/**
 * Partition visible layers into print-ready asset units:
 * - Grouped layers (`groupId`) become 1 combined unit.
 * - Ungrouped mask shape + clipBelow children stay together as 1 unit.
 * - Ungrouped ornaments, shapes, texts, and images become individual units.
 */
export function collectExportAssetUnits(layers = []) {
  const active = (layers || []).filter((l) => l && l.visible);
  const units = [];
  const seenGroups = new Set();

  for (let i = 0; i < active.length; i++) {
    const L = active[i];
    if (L.groupId) {
      if (seenGroups.has(L.groupId)) continue;
      seenGroups.add(L.groupId);
      const members = active.filter((m) => m.groupId === L.groupId);
      const customName = L.groupName && L.groupName.trim().toLowerCase() !== 'grup' ? L.groupName.trim() : '';
      const partNames = [...new Set(members.map((m) => m.name || (m.type === 'text' ? 'Teks' : 'Elemen')).filter(Boolean))].slice(0, 2);
      const label = customName || partNames.join(' ') || `grup-${L.groupId}`;
      units.push({ kind: 'group', groupId: L.groupId, layers: members, label, isRawImage: false });
      continue;
    }

    if (L.type === 'shape' && L.shape !== 'line' && !L.clipBelow && repeatModeOf(L) !== 'full') {
      const children = [];
      while (i + 1 < active.length && active[i + 1].clipBelow && !active[i + 1].groupId) {
        children.push(active[++i]);
      }
      if (children.length) {
        const label = `${assetUnitLabel(L)} ${assetUnitLabel(children[0])}`;
        units.push({ kind: 'masked', layers: [L, ...children], label, isRawImage: false });
        continue;
      }
    }

    const isRawImage = L.type === 'image' && (L.tintMode || 'none') === 'none' && repeatModeOf(L) === 'none';
    const kind = L.type === 'image' ? 'image' : (L.shape === 'ornament' ? 'ornament' : (L.type === 'text' ? 'text' : 'shape'));
    units.push({ kind, layers: [L], label: assetUnitLabel(L), isRawImage });
  }
  return units;
}

export function assetUnitBounds(unitLayers, area) {
  if (!unitLayers?.length || !area?.w || !area?.h) return { x: 0, y: 0, w: 100, h: 100 };
  const refUnit = area.unit || area.w * 0.5;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

  for (const L of unitLayers) {
    const rMode = repeatModeOf(L);
    if (rMode === 'full') {
      minX = Math.min(minX, 0);
      minY = Math.min(minY, 0);
      maxX = Math.max(maxX, area.w);
      maxY = Math.max(maxY, area.h);
      continue;
    }
    const b = boxOf(L, area);
    const pts = (rMode === 'grid' || rMode === 'step')
      ? repeatSpots(L, b, { ...area, wrap: false })
      : [[b.cx, b.cy]];
    const cos = Math.abs(Math.cos(b.rot));
    const sin = Math.abs(Math.sin(b.rot));
    const strokePad = L.type === 'shape'
      ? Math.max(4, (L.stroke || 0) * refUnit * 0.16)
      : (L.type === 'text' ? Math.max(8, (L.stroke || 0) * refUnit * 0.14) : 2);
    const hw = (b.w * cos + b.h * sin) * 0.5 + strokePad;
    const hh = (b.w * sin + b.h * cos) * 0.5 + strokePad;
    for (const [px, py] of pts) {
      minX = Math.min(minX, px - hw);
      maxX = Math.max(maxX, px + hw);
      minY = Math.min(minY, py - hh);
      maxY = Math.max(maxY, py + hh);
    }
  }

  if (!Number.isFinite(minX)) return { x: 0, y: 0, w: area.w, h: area.h };
  const pad = Math.max(6, Math.min(20, Math.min(area.w, area.h) * 0.012));
  return {
    x: minX - pad,
    y: minY - pad,
    w: Math.max(8, maxX - minX + pad * 2),
    h: Math.max(8, maxY - minY + pad * 2),
  };
}

export function remapLayersToBounds(unitLayers = [], area, bounds) {
  if (!unitLayers?.length || !area?.w || !area?.h || !bounds?.w || !bounds?.h) return unitLayers || [];
  return unitLayers.map((L) => {
    if (!L || repeatModeOf(L) === 'full') return L;
    return {
      ...L,
      x: (L.x * area.w - bounds.x) / bounds.w,
      y: 1 - ((1 - L.y) * area.h - bounds.y) / bounds.h,
      size: (L.size * area.h) / bounds.h,
    };
  });
}

export function buildStandaloneAssetSvg(unit, { area, layerHrefs = {} }) {
  const aspect = area && area.h ? area.w / area.h : 1;
  const W = 1000;
  const H = Math.max(100, Math.round(W / aspect));
  const refArea = {
    ...area,
    w: W,
    h: H,
    unit: area?.unit && area?.w ? (area.unit * W) / area.w : W * 0.5,
    wrap: false,
  };
  const vb = assetUnitBounds(unit.layers, refArea);
  const mappedLayers = remapLayersToBounds(unit.layers, refArea, vb);
  const svgArea = { w: vb.w, h: vb.h, unit: refArea.unit, wrap: false };
  const defs = [];
  const nodes = buildSvgVectorLayers({
    layers: mappedLayers, layerHrefs, area: svgArea, W: vb.w, H: vb.h, ox: 0, oy: 0, defs,
  });
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${vb.w.toFixed(1)}" height="${vb.h.toFixed(1)}" viewBox="0 0 ${vb.w.toFixed(2)} ${vb.h.toFixed(2)}">`,
    defs.length ? `<defs>${defs.join('')}</defs>` : '',
    `<g id="aset-${escXml(unit.kind || 'elemen')}">${nodes.join('')}</g>`,
    `</svg>`,
  ].filter(Boolean).join('\n');
}

// ---------- Vector SVG Builder (pure string, testable in Node) ----------
export function buildBlueprintSvg({
  model,
  area,
  dieline = null,
  customDims = null,
  mode = 'blueprint', // 'artwork' | 'blueprint' | 'blank'
  dielineMode = 'full', // 'full' | 'lines' | 'none'
  artworkHref = null,
  layers = null,
  layerHrefs = null,
  pattern = null,
  shirt = null,
  bodyColor = '#ffffff',
}) {
  const d = dieline || buildDieline(model, area, customDims);
  const wCm = d?.widthCm || 20;
  const hCm = d?.heightCm || 20;

  // Logical coordinate space: 1000 units across widthCm
  const W = 1000;
  const H = Math.round(W * (hCm / wCm));
  const showLines = mode !== 'artwork' && dielineMode !== 'none';
  const showSheet = showLines && dielineMode === 'full';
  const padX = showSheet ? 70 : 0;
  const headH = showSheet ? 110 : 0;
  const footH = showSheet ? 115 : 0;
  const totalW = W + padX * 2;
  const totalH = H + headH + footH;
  const totalWCm = Math.round(((wCm * totalW) / W) * 100) / 100;
  const totalHCm = Math.round(((hCm * totalH) / H) * 100) / 100;

  const u = Math.min(W, H);
  const out = [];
  out.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWCm}cm" height="${totalHCm}cm" viewBox="0 0 ${totalW} ${totalH}">`,
  );

  // Background
  const defs = [];
  const garmentPat = getGarmentPattern(model);
  out.push(`<g id="background">`);
  if (showSheet || mode === 'blank') {
    out.push(`<rect x="0" y="0" width="${totalW}" height="${totalH}" fill="#ffffff"/>`);
  }
  if (mode !== 'blank' && garmentPat) {
    out.push(`<rect x="${padX}" y="${headH}" width="${W}" height="${H}" fill="#e5eaf0"/>`);
    for (const pc of garmentPat.pieces) {
      const col = zoneColorOf(pc.zid, bodyColor, shirt);
      const pts = pc.pts.map(([px, py]) => `${(padX + px * W).toFixed(2)},${(headH + py * H).toFixed(2)}`).join(' ');
      out.push(`<polygon points="${pts}" fill="${escXml(col)}"/>`);
    }
  } else if (mode !== 'blank' && (model?.banner || model?.k3)) {
    const polys = model?.banner
      ? bannerOutlinePolygons(model.banner.shape, model.banner.widthCm || model.widthCm, model.banner.lengthCm || model.realCm, model.banner.doubleSide || 'same')
      : k3OutlinePolygons(model.k3);
    for (const poly of polys) {
      const bPts = poly.map(([px, py]) => `${(padX + px * W).toFixed(2)},${(headH + py * H).toFixed(2)}`).join(' ');
      out.push(`<polygon points="${bPts}" fill="${escXml(bodyColor || '#ffffff')}"/>`);
    }
  } else if (mode !== 'blank' && !model?.parts?.atap_depan) {
    out.push(`<rect x="${padX}" y="${headH}" width="${W}" height="${H}" fill="${escXml(bodyColor || '#ffffff')}"/>`);
  }
  out.push(`</g>`);

  // Artwork layer (pure SVG vectors for 2D shapes/masks/gradients, raster fallback for pattern/images/text)
  const useVectorLayers = mode !== 'blank' && !pattern?.on && Array.isArray(layers) && !model?.parts?.atap_depan;
  if (mode !== 'blank' && (useVectorLayers || artworkHref)) {
    let artClipAttr = '';
    if (model?.banner || model?.k3) {
      const polys = model?.banner
        ? bannerOutlinePolygons(model.banner.shape, model.banner.widthCm || model.widthCm, model.banner.lengthCm || model.realCm, model.banner.doubleSide || 'same')
        : k3OutlinePolygons(model.k3);
      const polyTags = polys.map((poly) => {
        const bPts = poly.map(([px, py]) => `${(padX + px * W).toFixed(2)},${(headH + py * H).toFixed(2)}`).join(' ');
        return `<polygon points="${bPts}"/>`;
      }).join('');
      defs.push(`<clipPath id="bannerClip">${polyTags}</clipPath>`);
      artClipAttr = ` clip-path="url(#bannerClip)"`;
    } else if (useVectorLayers) {
      defs.push(`<clipPath id="sheetClip"><rect x="${padX}" y="${headH}" width="${W}" height="${H}"/></clipPath>`);
      artClipAttr = ` clip-path="url(#sheetClip)"`;
    }

    const artBody = [];
    if (useVectorLayers) {
      artBody.push(...buildSvgVectorLayers({ layers, layerHrefs: layerHrefs || {}, area, W, H, ox: padX, oy: headH, defs }));
    } else if (artworkHref) {
      artBody.push(`<image href="${escXml(artworkHref)}" x="${padX}" y="${headH}" width="${W}" height="${H}" preserveAspectRatio="none"/>`);
    }

    if (defs.length) out.push(`<defs>${defs.join('')}</defs>`);
    if (artBody.length) {
      out.push(`<g id="artwork"${artClipAttr}>`);
      out.push(...artBody);
      out.push(`</g>`);
    }
  }

  if (showLines && d) {
    const ox = padX;
    const oy = headH;

    // Guides
    out.push(`<g id="guides" stroke="#94a3b8" stroke-width="${(u * 0.0014).toFixed(2)}" stroke-dasharray="6 6" fill="none">`);
    for (const ln of d.guides || []) {
      out.push(`<line x1="${(ox + ln.x1 * W).toFixed(2)}" y1="${(oy + ln.y1 * H).toFixed(2)}" x2="${(ox + ln.x2 * W).toFixed(2)}" y2="${(oy + ln.y2 * H).toFixed(2)}"/>`);
    }
    out.push(`</g>`);

    // Fold lines
    out.push(`<g id="fold-lines" stroke="#64748b" stroke-width="${(u * 0.002).toFixed(2)}" stroke-dasharray="10 7" fill="none" stroke-linecap="round">`);
    for (const f of d.foldLines || []) {
      if (f.type === 'circle') {
        out.push(`<circle cx="${(ox + f.cx * W).toFixed(2)}" cy="${(oy + f.cy * H).toFixed(2)}" r="${(f.r * u).toFixed(2)}"/>`);
      } else {
        out.push(`<line x1="${(ox + f.x1 * W).toFixed(2)}" y1="${(oy + f.y1 * H).toFixed(2)}" x2="${(ox + f.x2 * W).toFixed(2)}" y2="${(oy + f.y2 * H).toFixed(2)}"/>`);
      }
    }
    out.push(`</g>`);

    // Cut lines
    out.push(`<g id="cut-lines" stroke="#0f172a" stroke-width="${(u * 0.0028).toFixed(2)}" fill="none" stroke-linejoin="round" stroke-linecap="round">`);
    for (const c of d.cutLines || []) {
      if (c.type === 'poly' && c.pts?.length) {
        const pts = c.pts.map(([px, py]) => `${(ox + px * W).toFixed(2)},${(oy + py * H).toFixed(2)}`).join(' ');
        out.push(c.closed ? `<polygon points="${pts}"/>` : `<polyline points="${pts}"/>`);
      } else if (c.type === 'rect') {
        out.push(`<rect x="${(ox + c.x * W).toFixed(2)}" y="${(oy + c.y * H).toFixed(2)}" width="${(c.w * W).toFixed(2)}" height="${(c.h * H).toFixed(2)}"/>`);
      } else if (c.type === 'circle') {
        out.push(`<circle cx="${(ox + c.cx * W).toFixed(2)}" cy="${(oy + c.cy * H).toFixed(2)}" r="${(c.r * u).toFixed(2)}"/>`);
      } else if (c.type === 'line') {
        out.push(`<line x1="${(ox + c.x1 * W).toFixed(2)}" y1="${(oy + c.y1 * H).toFixed(2)}" x2="${(ox + c.x2 * W).toFixed(2)}" y2="${(oy + c.y2 * H).toFixed(2)}"/>`);
      }
    }
    out.push(`</g>`);

    // Annotations (labels, dimensions, header & footer legend) — omitted in 'lines' mode
    if (showSheet) {
    out.push(`<g id="annotations" font-family="Plus Jakarta Sans, Arial, sans-serif">`);
    out.push(`<text x="${totalW / 2}" y="44" text-anchor="middle" font-size="28" font-weight="800" fill="#0f172a">${escXml(d.title)}</text>`);
    out.push(`<text x="${totalW / 2}" y="76" text-anchor="middle" font-size="16" font-weight="500" fill="#475569">${escXml(d.subtitle)}</text>`);

    const baseFs = Math.max(11, Math.round(u * 0.02));
    for (const lb of d.labels || []) {
      const lx = (ox + lb.x * W).toFixed(2);
      const ly = (oy + lb.y * H).toFixed(2);
      const fs = Math.round(baseFs * (lb.size || 1));
      const tr = lb.rot ? ` transform="translate(${lx},${ly}) rotate(${lb.rot})"` : ` transform="translate(${lx},${ly})"`;
      out.push(`<g${tr} text-anchor="middle" dominant-baseline="central">`);
      out.push(`<text y="${lb.sub ? -fs * 0.55 : 0}" font-size="${fs}" font-weight="700" fill="#0f172a" stroke="#ffffff" stroke-width="3" paint-order="stroke">${escXml(lb.text)}</text>`);
      if (lb.sub) {
        out.push(`<text y="${fs * 0.55}" font-size="${Math.round(fs * 0.78)}" font-weight="500" fill="#475569" stroke="#ffffff" stroke-width="2.5" paint-order="stroke">${escXml(lb.sub)}</text>`);
      }
      out.push(`</g>`);
    }

    for (const dm of d.dimensions || []) {
      const x1 = ox + dm.x1 * W, y1 = oy + dm.y1 * H;
      const x2 = ox + dm.x2 * W, y2 = oy + dm.y2 * H;
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const isVert = Math.abs(y2 - y1) > Math.abs(x2 - x1);
      out.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="#64748b" stroke-width="1.5"/>`);
      const tr = isVert ? ` transform="translate(${mx.toFixed(2)},${my.toFixed(2)}) rotate(-90)"` : ` transform="translate(${mx.toFixed(2)},${my.toFixed(2)})"`;
      out.push(`<text${tr} text-anchor="middle" dominant-baseline="central" font-size="13" font-weight="700" fill="#0f172a" stroke="#ffffff" stroke-width="3" paint-order="stroke">${escXml(dm.text)}</text>`);
    }

    // Footer Legend
    const fy = headH + H + 18;
    out.push(`<rect x="${padX}" y="${fy}" width="${W}" height="80" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5"/>`);
    out.push(`<text x="${padX + 20}" y="${fy + 25}" font-size="13" font-weight="700" fill="#0f172a">KETERANGAN / LEGEND</text>`);
    out.push(`<line x1="${padX + 20}" y1="${fy + 46}" x2="${padX + 54}" y2="${fy + 46}" stroke="#0f172a" stroke-width="2.5"/>`);
    out.push(`<text x="${padX + 64}" y="${fy + 50}" font-size="12" fill="#334155">Garis Potong (Cut Line)</text>`);
    out.push(`<line x1="${padX + 20}" y1="${fy + 66}" x2="${padX + 54}" y2="${fy + 66}" stroke="#64748b" stroke-width="2" stroke-dasharray="6 4"/>`);
    out.push(`<text x="${padX + 64}" y="${fy + 70}" font-size="12" fill="#334155">Garis Lipat / Jahit (Fold Line)</text>`);
    const specs = (d.metaSpecs || []).slice(0, 3);
    specs.forEach((sp, i) => {
      out.push(`<text x="${padX + W * 0.48}" y="${fy + 28 + i * 20}" font-size="12" fill="#334155">${escXml(sp)}</text>`);
    });
    out.push(`</g>`);
    }
  }

  out.push(`</svg>`);
  return out.join('\n');
}

// ---------- Minimal Pure-JS PDF 1.4 Writer (Single & Multi-Page JPEG XObjects at physical cm scale) ----------
function fitPdfPoints(pageWcm, pageHcm) {
  let ptW = pageWcm * PT_PER_CM;
  let ptH = pageHcm * PT_PER_CM;
  const maxPt = 14000;
  if (ptW > maxPt || ptH > maxPt) {
    const s = maxPt / Math.max(ptW, ptH);
    ptW *= s;
    ptH *= s;
  }
  return [
    Math.max(72, Math.round(ptW * 100) / 100),
    Math.max(72, Math.round(ptH * 100) / 100),
  ];
}

export function buildMultiPagePdf(pages) {
  const parts = [];
  const offsets = [0];
  let len = 0;

  const pushBytes = (u8) => { parts.push(u8); len += u8.length; };
  const pushText = (s) => pushBytes(encodeAscii(s));

  pushText('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  const obj = (id, bodyText, rawStream = null, endStreamText = '') => {
    offsets[id] = len;
    pushText(`${id} 0 obj\n${bodyText}`);
    if (rawStream) {
      pushBytes(rawStream);
      pushText(endStreamText);
    }
    pushText('\nendobj\n');
  };

  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);

  pages.forEach((p, i) => {
    const pageId = 3 + i * 3;
    const imgId = pageId + 1;
    const streamId = pageId + 2;
    const [ptW, ptH] = fitPdfPoints(p.pageWcm, p.pageHcm);
    const streamBytes = encodeAscii(`q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`);
    obj(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${streamId} 0 R >>`);
    obj(
      imgId,
      `<< /Type /XObject /Subtype /Image /Width ${p.imgW} /Height ${p.imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`,
      p.jpegBytes,
      '\nendstream',
    );
    obj(
      streamId,
      `<< /Length ${streamBytes.length} >>\nstream\n`,
      streamBytes,
      '\nendstream',
    );
  });

  const xrefPos = len;
  pushText(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < offsets.length; i++) {
    pushText(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushText(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  const out = new Uint8Array(len);
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}

export function buildPdfFromJpeg(jpegBytes, imgW, imgH, pageWcm, pageHcm) {
  return buildMultiPagePdf([{ jpegBytes, imgW, imgH, pageWcm, pageHcm }]);
}

// ---------- High-Resolution Sheet Renderer (Browser Canvas) ----------
function renderArtworkCanvas({ model, area, layers, pattern, tentColors, bodyColor, shirt, targetLong = 2400 }) {
  const aspect = area && area.h ? area.w / area.h : 1;
  const W = aspect >= 1 ? targetLong : Math.max(64, Math.round(targetLong * aspect));
  const H = aspect >= 1 ? Math.max(64, Math.round(targetLong / aspect)) : targetLong;

  const workArea = {
    ...area,
    w: W,
    h: H,
    unit: area.unit ? (area.unit * W) / area.w : W * 0.5,
    safeW: area.safeW ? (area.safeW * W) / area.w : W * 0.5,
    safeH: area.safeH ? (area.safeH * H) / area.h : H * 0.5,
  };

  const artCv = document.createElement('canvas');
  artCv.width = W;
  artCv.height = H;
  design.compose(artCv, workArea, layers, null, null, pattern, tentColors);

  const outCv = document.createElement('canvas');
  outCv.width = W;
  outCv.height = H;
  const g = outCv.getContext('2d');
  const garmentPat = getGarmentPattern(model);
  if (garmentPat) {
    g.fillStyle = '#e5eaf0';
    g.fillRect(0, 0, W, H);
    drawGarmentPatternFill(g, W, H, garmentPat, bodyColor, shirt);
    g.drawImage(artCv, 0, 0);
  } else if (model?.banner || model?.k3) {
    const polys = model?.banner
      ? bannerOutlinePolygons(model.banner.shape, model.banner.widthCm || model.widthCm, model.banner.lengthCm || model.realCm, model.banner.doubleSide || 'same')
      : k3OutlinePolygons(model.k3);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, W, H);
    g.save();
    g.beginPath();
    for (const pts of polys) {
      g.moveTo(pts[0][0] * W, pts[0][1] * H);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] * W, pts[i][1] * H);
      g.closePath();
    }
    g.fillStyle = bodyColor || '#ffffff';
    g.fill();
    g.clip();
    g.drawImage(artCv, 0, 0);
    g.restore();
  } else {
    if (!model?.parts?.atap_depan) {
      g.fillStyle = bodyColor || '#ffffff';
      g.fillRect(0, 0, W, H);
    }
    g.drawImage(artCv, 0, 0);
  }
  return outCv;
}

function renderBlueprintSheetCanvas({ model, area, dieline, mode, dielineMode = 'full', artCanvas }) {
  const W = artCanvas.width;
  const H = artCanvas.height;
  const showLines = mode !== 'artwork' && dielineMode !== 'none';
  if (!showLines) return artCanvas;

  if (dielineMode === 'lines') {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d');
    if (mode === 'blank') {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, W, H);
    } else {
      g.drawImage(artCanvas, 0, 0);
    }
    drawDielineCanvas(g, W, H, dieline, {
      cutColor: '#0f172a',
      foldColor: '#475569',
      showLabels: false,
      showDimensions: false,
    });
    return cv;
  }

  const scale = Math.max(0.75, Math.min(3.5, Math.max(W, H * 0.5) / 1000));
  const padX = Math.round(Math.max(82, 74 * scale));
  const headH = Math.round(110 * scale);
  const footH = Math.round(115 * scale);

  const cv = document.createElement('canvas');
  cv.width = W + padX * 2;
  cv.height = H + headH + footH;
  const g = cv.getContext('2d');

  // Sheet background
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, cv.width, cv.height);

  // Header
  const maxHeadW = Math.max(120, cv.width - 32);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#0f172a';
  g.font = `800 ${Math.round(26 * scale)}px "Plus Jakarta Sans", Arial, sans-serif`;
  g.fillText(dieline.title, cv.width / 2, Math.round(40 * scale), maxHeadW);
  g.fillStyle = '#475569';
  g.font = `500 ${Math.round(15 * scale)}px "Plus Jakarta Sans", Arial, sans-serif`;
  g.fillText(dieline.subtitle, cv.width / 2, Math.round(74 * scale), maxHeadW);

  // Artwork area (skip for 'blank' template)
  if (mode !== 'blank') {
    g.drawImage(artCanvas, padX, headH);
  }

  // Dieline overlay
  g.save();
  g.translate(padX, headH);
  drawDielineCanvas(g, W, H, dieline, {
    cutColor: '#0f172a',
    foldColor: '#64748b',
    labelColor: '#0f172a',
  });
  g.restore();

  // Footer Legend
  const fy = headH + H + Math.round(18 * scale);
  const fh = Math.round(80 * scale);
  g.fillStyle = '#f8fafc';
  g.strokeStyle = '#cbd5e1';
  g.lineWidth = Math.max(1, 1.5 * scale);
  g.beginPath();
  g.roundRect(padX, fy, W, fh, Math.round(10 * scale));
  g.fill();
  g.stroke();

  g.textAlign = 'left';
  g.fillStyle = '#0f172a';
  g.font = `700 ${Math.round(13 * scale)}px "Plus Jakarta Sans", Arial, sans-serif`;
  g.fillText('KETERANGAN / LEGEND', padX + Math.round(20 * scale), fy + Math.round(22 * scale));

  g.strokeStyle = '#0f172a';
  g.lineWidth = Math.max(1.5, 2.5 * scale);
  g.setLineDash([]);
  g.beginPath();
  g.moveTo(padX + 20 * scale, fy + 44 * scale);
  g.lineTo(padX + 54 * scale, fy + 44 * scale);
  g.stroke();

  g.strokeStyle = '#64748b';
  g.lineWidth = Math.max(1.2, 2 * scale);
  g.setLineDash([6 * scale, 4 * scale]);
  g.beginPath();
  g.moveTo(padX + 20 * scale, fy + 64 * scale);
  g.lineTo(padX + 54 * scale, fy + 64 * scale);
  g.stroke();
  g.setLineDash([]);

  g.fillStyle = '#334155';
  g.font = `500 ${Math.round(12 * scale)}px "Plus Jakarta Sans", Arial, sans-serif`;
  const leftMaxW = Math.max(60, W * 0.45 - 66 * scale);
  const rightMaxW = Math.max(60, W * 0.5 - 12 * scale);
  g.fillText('Garis Potong (Cut Line)', padX + Math.round(64 * scale), fy + Math.round(44 * scale), leftMaxW);
  g.fillText('Garis Lipat / Jahit (Fold Line)', padX + Math.round(64 * scale), fy + Math.round(64 * scale), leftMaxW);

  (dieline.metaSpecs || []).slice(0, 3).forEach((sp, i) => {
    g.fillText(sp, padX + Math.round(W * 0.48), fy + Math.round((24 + i * 20) * scale), rightMaxW);
  });

  return cv;
}

export function computePrintSize({
  dieline,
  area = null,
  dpi = 150,
  minLong = 2400,
  maxSide = 11200,
  maxPixels = 68000000,
}) {
  const wCm = Math.max(1, dieline?.widthCm || 20);
  const hCm = Math.max(1, dieline?.heightCm || 20);
  const aspect = area && area.h ? area.w / area.h : wCm / hCm;
  const wantW = (wCm / 2.54) * dpi;
  const wantH = (hCm / 2.54) * dpi;
  let targetLong = Math.max(minLong, Math.round(Math.max(wantW, wantH)));
  let w = aspect >= 1 ? targetLong : Math.max(64, Math.round(targetLong * aspect));
  let h = aspect >= 1 ? Math.max(64, Math.round(targetLong / aspect)) : targetLong;
  const cap = Math.min(1, maxSide / Math.max(w, h), Math.sqrt(maxPixels / Math.max(1, w * h)));
  if (cap < 1) {
    w = Math.max(64, Math.round(w * cap));
    h = Math.max(64, Math.round(h * cap));
    targetLong = Math.max(w, h);
  }
  const effectiveDpi = Math.max(1, Math.round((targetLong * 2.54) / Math.max(wCm, hCm)));
  return { w, h, targetLong, effectiveDpi };
}

function canvasToJpegBytes(cv, quality = 0.97) {
  let url = cv.toDataURL('image/jpeg', quality);
  if (!url || url.length < 32) url = cv.toDataURL('image/jpeg', 0.9);
  const b64 = url?.split(',')[1];
  if (!b64) throw new Error('Kanvas ekspor terlalu besar atau kosong di browser.');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function canvasWithWhiteBg(cv) {
  const backed = document.createElement('canvas');
  backed.width = cv.width;
  backed.height = cv.height;
  const bg = backed.getContext('2d');
  bg.fillStyle = '#ffffff';
  bg.fillRect(0, 0, backed.width, backed.height);
  bg.drawImage(cv, 0, 0);
  return backed;
}

function canvasToBlob(cv, mime = 'image/png', quality = 0.96) {
  return new Promise((resolve) => cv.toBlob(resolve, mime, quality));
}

function renderSvgStringForExport({
  model, area, dieline, layers, pattern, tentColors, bodyColor, customDims, shirt, mode, dielineMode, svgLong,
}) {
  if (mode !== 'blank' && !pattern?.on && Array.isArray(layers) && !model?.parts?.atap_depan) {
    const aspect = area && area.h ? area.w / area.h : 1;
    const W = aspect >= 1 ? svgLong : Math.max(64, Math.round(svgLong * aspect));
    const H = aspect >= 1 ? Math.max(64, Math.round(svgLong / aspect)) : svgLong;
    const workArea = {
      ...area,
      w: W,
      h: H,
      unit: area?.unit && area?.w ? (area.unit * W) / area.w : W * 0.5,
      safeW: area?.safeW && area?.w ? (area.safeW * W) / area.w : W * 0.5,
      safeH: area?.safeH && area?.h ? (area.safeH * H) / area.h : H * 0.5,
    };
    const layerHrefs = {};
    const tmp = document.createElement('canvas');
    tmp.width = W;
    tmp.height = H;
    for (const L of layers) {
      if (!L.visible || (L.type === 'shape' && repeatModeOf(L) !== 'full')) continue;
      design.compose(tmp, workArea, [L], null, null, null, null);
      layerHrefs[L.id] = tmp.toDataURL('image/png');
    }
    return buildBlueprintSvg({
      model, area, dieline, customDims, mode, dielineMode, layers, layerHrefs, pattern, shirt, bodyColor,
    });
  }
  const artworkHref = mode === 'blank' ? null : renderArtworkCanvas({ model, area, layers, pattern, tentColors, bodyColor, shirt, targetLong: svgLong }).toDataURL('image/png');
  return buildBlueprintSvg({ model, area, dieline, customDims, mode, dielineMode, artworkHref, pattern, shirt, bodyColor });
}

function filterPalettesForExport(brandPalettes, whiteLabel) {
  return whiteLabel ? (brandPalettes || []).filter((b) => b?.id !== 'subfiksi') : (brandPalettes || []);
}

function buildMultiPageSpecPdfBytes({
  model, area, dieline, artCanvas, spec, previewCanvas = null, brandLogo = null, dielineMode = 'full', whiteLabel = false,
}) {
  // Page 1: Spec Summary + Multi-Pose 3D Mockup Preview + Color Swatches (A4 Portrait)
  const specCv = renderSpecSummaryCanvas({ spec, previewCanvas, brandLogo: whiteLabel ? null : brandLogo, whiteLabel });
  const p1Bytes = canvasToJpegBytes(specCv, 0.96);

  // Page 2: Full Blueprint Guide (Cut/Fold/Dimension lines)
  const bpLineMode = dielineMode === 'none' ? 'full' : dielineMode;
  const bpCv = renderBlueprintSheetCanvas({ model, area, dieline, mode: 'blueprint', dielineMode: bpLineMode, artCanvas });
  const bpBacked = bpLineMode === 'lines' && model?.parts?.atap_depan ? canvasWithWhiteBg(bpCv) : bpCv;
  const p2Bytes = canvasToJpegBytes(bpBacked, 0.96);
  const isFullSheet = bpLineMode === 'full';
  const bpWcm = !isFullSheet ? dieline.widthCm : dieline.widthCm * (bpCv.width / artCanvas.width);
  const bpHcm = !isFullSheet ? dieline.heightCm : dieline.heightCm * (bpCv.height / artCanvas.height);

  // Page 3: Clean 1:1 Physical cm Artwork Ready for Print
  const artBacked = model?.parts?.atap_depan ? canvasWithWhiteBg(artCanvas) : artCanvas;
  const p3Bytes = canvasToJpegBytes(artBacked, 0.97);

  return buildMultiPagePdf([
    { jpegBytes: p1Bytes, imgW: specCv.width, imgH: specCv.height, pageWcm: 21, pageHcm: 29.7 },
    { jpegBytes: p2Bytes, imgW: bpBacked.width, imgH: bpBacked.height, pageWcm: bpWcm, pageHcm: bpHcm },
    { jpegBytes: p3Bytes, imgW: artBacked.width, imgH: artBacked.height, pageWcm: dieline.widthCm, pageHcm: dieline.heightCm },
  ]);
}

export async function exportPrintPackage({
  model,
  area,
  layers,
  pattern,
  tentColors,
  bodyColor,
  colors = null,
  brandPalettes = [],
  previewCanvas = null,
  brandLogo = null,
  customDims = null,
  shirt = null,
  mode = 'blueprint',     // 'artwork' | 'blueprint' | 'blank'
  dielineMode = 'full',   // 'full' | 'lines' | 'none'
  format = 'pdf',         // 'png' | 'svg' | 'pdf' | 'pdf-multi'
  dpi = 150,
  sizePx = null,
  whiteLabel = false,
}) {
  const dieline = buildDieline(model, area, customDims);
  const calc = computePrintSize({ dieline, area, dpi });
  const targetLong = sizePx || calc.targetLong;

  if (format === 'svg') {
    const svg = renderSvgStringForExport({
      model, area, dieline, layers, pattern, tentColors, bodyColor, customDims, shirt, mode, dielineMode,
      svgLong: Math.min(6000, targetLong),
    });
    return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  }

  const artCanvas = mode === 'blank'
    ? Object.assign(document.createElement('canvas'), {
        width: sizePx ? sizePx : calc.w,
        height: sizePx ? Math.max(64, Math.round(sizePx * (dieline.heightCm / dieline.widthCm))) : calc.h,
      })
    : renderArtworkCanvas({ model, area, layers, pattern, tentColors, bodyColor, shirt, targetLong });

  if (format === 'pdf-multi') {
    const spec = collectPrintSpec({
      model, dieline, layers, bodyColor, colors, shirt, tentColors,
      brandPalettes: filterPalettesForExport(brandPalettes, whiteLabel), dpi,
      printSize: { w: artCanvas.width, h: artCanvas.height, effectiveDpi: calc.effectiveDpi },
    });
    const pdfBytes = buildMultiPageSpecPdfBytes({
      model, area, dieline, artCanvas, spec, previewCanvas, brandLogo, dielineMode, whiteLabel,
    });
    return new Blob([pdfBytes], { type: 'application/pdf' });
  }

  const sheetCanvas = renderBlueprintSheetCanvas({ model, area, dieline, mode, dielineMode, artCanvas });

  if (format === 'png') {
    return canvasToBlob(sheetCanvas, 'image/png');
  }

  // PDF: encode sheet as ultra-high-quality JPEG (RGB on white sheet)
  if (mode === 'artwork' && model?.parts?.atap_depan) {
    const backed = canvasWithWhiteBg(sheetCanvas);
    const bin = canvasToJpegBytes(backed, 0.97);
    const pdfBytes = buildPdfFromJpeg(bin, backed.width, backed.height, dieline.widthCm, dieline.heightCm);
    return new Blob([pdfBytes], { type: 'application/pdf' });
  }

  const bin = canvasToJpegBytes(sheetCanvas, 0.97);
  const isFullSheet = mode !== 'artwork' && dielineMode === 'full';
  const wCm = !isFullSheet ? dieline.widthCm : dieline.widthCm * (sheetCanvas.width / artCanvas.width);
  const hCm = !isFullSheet ? dieline.heightCm : dieline.heightCm * (sheetCanvas.height / artCanvas.height);
  const pdfBytes = buildPdfFromJpeg(bin, sheetCanvas.width, sheetCanvas.height, wCm, hCm);
  return new Blob([pdfBytes], { type: 'application/pdf' });
}

export async function exportFullPrintZip({
  model,
  area,
  layers,
  pattern,
  tentColors,
  bodyColor,
  colors = null,
  brandPalettes = [],
  previewCanvas = null,
  brandLogo = null,
  customDims = null,
  shirt = null,
  dielineMode = 'full',
  dpi = 150,
  whiteLabel = false,
}) {
  const dieline = buildDieline(model, area, customDims);
  const calc = computePrintSize({ dieline, area, dpi });
  const artCanvas = renderArtworkCanvas({ model, area, layers, pattern, tentColors, bodyColor, shirt, targetLong: calc.targetLong });
  const spec = collectPrintSpec({
    model, dieline, layers, bodyColor, colors, shirt, tentColors,
    brandPalettes: filterPalettesForExport(brandPalettes, whiteLabel), dpi,
    printSize: { w: artCanvas.width, h: artCanvas.height, effectiveDpi: calc.effectiveDpi },
  });

  const entries = [];

  // 1. Clean HD Artwork (PNG + 1:1 cm PDF)
  const artPng = await canvasToBlob(artCanvas, 'image/png');
  if (artPng) entries.push({ name: '01-artwork-siap-cetak.png', data: new Uint8Array(await artPng.arrayBuffer()) });

  const artBacked = model?.parts?.atap_depan ? canvasWithWhiteBg(artCanvas) : artCanvas;
  const artPdfBytes = buildPdfFromJpeg(canvasToJpegBytes(artBacked, 0.97), artBacked.width, artBacked.height, dieline.widthCm, dieline.heightCm);
  entries.push({ name: '02-artwork-siap-cetak.pdf', data: artPdfBytes });

  // 2. Blueprint Guide PDF
  const bpLineMode = dielineMode === 'none' ? 'full' : dielineMode;
  const bpCv = renderBlueprintSheetCanvas({ model, area, dieline, mode: 'blueprint', dielineMode: bpLineMode, artCanvas });
  const bpBacked = bpLineMode === 'lines' && model?.parts?.atap_depan ? canvasWithWhiteBg(bpCv) : bpCv;
  const isFullSheet = bpLineMode === 'full';
  const bpWcm = !isFullSheet ? dieline.widthCm : dieline.widthCm * (bpCv.width / artCanvas.width);
  const bpHcm = !isFullSheet ? dieline.heightCm : dieline.heightCm * (bpCv.height / artCanvas.height);
  const bpPdfBytes = buildPdfFromJpeg(canvasToJpegBytes(bpBacked, 0.96), bpBacked.width, bpBacked.height, bpWcm, bpHcm);
  entries.push({ name: '03-blueprint-panduan.pdf', data: bpPdfBytes });

  // 3. Complete Multi-Page PDF (Specs & 3D + Blueprint + 1:1 Artwork)
  const multiPdfBytes = buildMultiPageSpecPdfBytes({
    model, area, dieline, artCanvas, spec, previewCanvas, brandLogo, dielineMode: bpLineMode, whiteLabel,
  });
  entries.push({ name: '04-paket-lengkap-multihalaman.pdf', data: multiPdfBytes });

  // 4. Editable Pure Vector SVG
  const svgStr = renderSvgStringForExport({
    model, area, dieline, layers, pattern, tentColors, bodyColor, customDims, shirt,
    mode: 'blueprint', dielineMode: bpLineMode, svgLong: Math.min(6000, calc.targetLong),
  });
  entries.push({ name: '05-pola-vektor.svg', data: svgStr });

  // 5. 3D Mockup Preview PNG
  if (previewCanvas && previewCanvas.width > 0 && previewCanvas.height > 0) {
    const pvBlob = await canvasToBlob(previewCanvas, 'image/png');
    if (pvBlob) entries.push({ name: '06-pratinjau-3d.png', data: new Uint8Array(await pvBlob.arrayBuffer()) });
  }

  // 6. Export Assets Folder: Raw Images + Grouped Units + Standalone Ornaments/Shapes/Texts
  // Render each asset in its own full unclipped bounding box so wide/long ornaments are never cropped by mal edges.
  spec.assetFiles = [];
  const units = collectExportAssetUnits(layers);
  const hasArea = !!(area?.w && area?.h);
  const refAspect = hasArea ? area.w / area.h : 1;
  const refW = 1000;
  const refH = Math.max(100, Math.round(refW / refAspect));
  const refArea = hasArea
    ? { ...area, w: refW, h: refH, unit: area.unit ? (area.unit * refW) / area.w : refW * 0.5, wrap: false }
    : null;
  const sheetScale = hasArea ? Math.min(3200, Math.max(1600, calc.targetLong || 2400)) / Math.max(refW, refH) : 1;

  const usedSlugs = new Set();
  const nextSlug = (rawLabel, idx, prefix = '') => {
    const base = prefix + sanitizeAssetName(rawLabel, idx);
    let cand = base;
    let n = 2;
    while (usedSlugs.has(cand)) cand = `${base}-${n++}`;
    usedSlugs.add(cand);
    return cand;
  };

  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.isRawImage) {
      const L = u.layers[0];
      const asset = L.asset ? design.assets.get(L.asset) : null;
      if (!asset?.src) continue;
      const slug = nextSlug(asset.fileName || u.label, i);
      const pngBlob = await canvasToBlob(asset.src, 'image/png');
      if (pngBlob) {
        const path = `assets/${slug}.png`;
        entries.push({ name: path, data: new Uint8Array(await pngBlob.arrayBuffer()) });
        spec.assetFiles.push({ path, kind: 'PNG Asli', w: asset.src.width, h: asset.src.height });
      }
      if (asset.rawFile && /\.svg$/i.test(asset.fileName || '')) {
        const svgPath = `assets/${slug}-asli.svg`;
        entries.push({ name: svgPath, data: new Uint8Array(await asset.rawFile.arrayBuffer()) });
        spec.assetFiles.push({ path: svgPath, kind: 'SVG Asli', w: asset.w || asset.src.width, h: asset.h || asset.src.height });
      }
      continue;
    }

    const prefix = u.kind === 'group' ? 'grup-' : '';
    const slug = nextSlug(u.label, i, prefix);
    const kindLabel = u.kind === 'group' ? 'Grup' : (u.kind === 'ornament' ? 'Ornamen' : (u.kind === 'text' ? 'Teks' : 'Bentuk'));
    if (!refArea) continue;

    const vb = assetUnitBounds(u.layers, refArea);
    const mappedLayers = remapLayersToBounds(u.layers, refArea, vb);

    // Compute output pixel dimensions fitting the full unclipped unit cleanly (1024..2600px on long side)
    const rawLong = Math.max(vb.w, vb.h) * sheetScale;
    const targetAssetLong = Math.max(1024, Math.min(2600, Math.round(rawLong)));
    const assetScale = targetAssetLong / Math.max(1, Math.max(vb.w, vb.h));
    const cw = Math.max(8, Math.round(vb.w * assetScale));
    const ch = Math.max(8, Math.round(vb.h * assetScale));
    const targetArea = {
      w: cw,
      h: ch,
      unit: refArea.unit * assetScale,
      wrap: false,
      midX: 0.5,
      midY: 0.5,
      bandY0: 0,
      bandY1: 1,
    };

    // Pre-render any non-vector layers (text/image/full-tile) inside the unclipped asset box for SVG embedding
    const unitHrefs = {};
    const rasterNeeds = mappedLayers.filter((L) => L.type !== 'shape' || repeatModeOf(L) === 'full');
    if (rasterNeeds.length) {
      const tmp = document.createElement('canvas');
      tmp.width = cw;
      tmp.height = ch;
      for (const L of rasterNeeds) {
        design.compose(tmp, targetArea, [L], null, null, null, null);
        unitHrefs[L.id] = tmp.toDataURL('image/png');
      }
    }

    // 1. Standalone unclipped vector SVG
    const svgAsset = buildStandaloneAssetSvg(u, { area, layerHrefs: unitHrefs });
    const svgPath = `assets/${slug}.svg`;
    entries.push({ name: svgPath, data: svgAsset });
    spec.assetFiles.push({ path: svgPath, kind: `SVG ${kindLabel}`, w: null, h: null });

    // 2. Standalone unclipped transparent HD PNG
    const assetCv = document.createElement('canvas');
    assetCv.width = cw;
    assetCv.height = ch;
    design.compose(assetCv, targetArea, mappedLayers, null, null, null, null);
    const pngBlob = await canvasToBlob(assetCv, 'image/png');
    if (pngBlob) {
      const pngPath = `assets/${slug}.png`;
      entries.push({ name: pngPath, data: new Uint8Array(await pngBlob.arrayBuffer()) });
      spec.assetFiles.push({ path: pngPath, kind: `PNG ${kindLabel}`, w: cw, h: ch });
    }
  }

  // 7. Full Production Info & Color Palette Sheet (.txt)
  entries.push({ name: 'INFO-CETAK-DAN-WARNA.txt', data: formatPrintSpecText(spec, { whiteLabel }) });

  const zipBytes = buildZip(entries);
  return new Blob([zipBytes], { type: 'application/zip' });
}

export function renderBlueprintCanvasForExport({
  model,
  area,
  layers,
  pattern,
  tentColors,
  bodyColor,
  customDims = null,
  shirt = null,
  dielineMode = 'full',
  targetLong = 1500,
}) {
  const dieline = buildDieline(model, area, customDims);
  const artCanvas = renderArtworkCanvas({ model, area, layers, pattern, tentColors, bodyColor, shirt, targetLong });
  return {
    dieline,
    blueprintCanvas: renderBlueprintSheetCanvas({ model, area, dieline, mode: 'blueprint', dielineMode, artCanvas }),
  };
}

export function buildMultiProjectLogisticsPdf(pageCanvases = []) {
  const pages = (pageCanvases || []).filter(Boolean).map((cv) => ({
    jpegBytes: canvasToJpegBytes(cv, 0.96),
    imgW: cv.width,
    imgH: cv.height,
    pageWcm: 29.7,
    pageHcm: 21,
  }));
  if (!pages.length) return null;
  const pdfBytes = buildMultiPagePdf(pages);
  return new Blob([pdfBytes], { type: 'application/pdf' });
}
