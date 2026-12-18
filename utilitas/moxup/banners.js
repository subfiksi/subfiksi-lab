// Procedural 3D Umbul-umbul (standing flag banner) builder with pole, tie cords,
// optional gentle wind ripple, and undistorted orthographic print UVs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bannerPointNorm, bannerPanelMetrics } from './bannerShapes.js';

function mergeList(geos) {
  const clean = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = mergeGeometries(clean, false);
  for (const g of clean) if (g !== out) g.dispose();
  return out;
}

// Gentle natural cloth wave anchored at the pole edge (u = 0)
function windOffset(u, t, w, windOn) {
  if (!windOn) return Math.sin(u * Math.PI) * w * 0.015;
  const amp = w * 0.14 * Math.pow(u, 1.18);
  const w1 = Math.sin(t * Math.PI * 2.6 - u * 1.45);
  const w2 = 0.38 * Math.sin(t * Math.PI * 5.2 + u * 2.1 + 0.7);
  const drape = Math.sin(u * Math.PI * 0.85) * w * 0.03;
  return amp * (w1 + w2) + drape;
}

function buildClothFace({ shape, w, h, widthCm, lengthCm, windOn, zOffset = 0, flipWinding = false, uFn = (xn) => xn }) {
  const nu = 22;
  const nv = 54;
  const pos = [];
  const uvs = [];
  const idx = [];
  const xStart = -w / 2;
  const yBot = -h / 2;

  for (let j = 0; j <= nv; j++) {
    const t = j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const [xn, tn] = bannerPointNorm(shape, u, t, widthCm, lengthCm);
      const px = xStart + xn * w;
      const py = yBot + tn * h;
      const pz = windOffset(u, t, w, windOn) + zOffset;
      pos.push(px, py, pz);
      uvs.push(uFn(xn), tn);
    }
  }

  const stride = nu + 1;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = (j + 1) * stride + i;
      const d = c + 1;
      if (flipWinding) idx.push(a, d, b, a, c, d);
      else idx.push(a, b, d, a, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildCloth(shape, w, h, widthCm, lengthCm, windOn, doubleSide = 'same') {
  if (doubleSide === 'mirror') {
    return buildClothFace({ shape, w, h, widthCm, lengthCm, windOn });
  }
  const m = bannerPanelMetrics(widthCm, doubleSide);
  const frontU = m.isDiff ? (xn) => xn * m.pSpan : (xn) => xn;
  const backU = m.isDiff ? (xn) => m.backStart + (1 - xn) * m.pSpan : (xn) => 1 - xn;
  const eps = 0.0014;
  const front = buildClothFace({ shape, w, h, widthCm, lengthCm, windOn, zOffset: eps, flipWinding: false, uFn: frontU });
  const back = buildClothFace({ shape, w, h, widthCm, lengthCm, windOn, zOffset: -eps, flipWinding: true, uFn: backU });
  return mergeList([front, back]);
}

function buildPoleAndTies(w, h, lengthCm) {
  const gap = Math.max(0.014, w * 0.022);
  const poleR = Math.max(0.011, w * 0.016);
  const poleX = -w / 2 - gap - poleR * 0.4;
  const footDrop = Math.max(0.32, h * 0.14);
  const topRise = Math.max(0.04, h * 0.018);

  const yFloor = -h / 2 - footDrop;
  const yTop = h / 2 + topRise;
  const poleLen = yTop - yFloor;

  const poleParts = [];

  // Main pole shaft
  const shaft = new THREE.CylinderGeometry(poleR * 0.88, poleR * 1.12, poleLen, 16);
  shaft.translate(poleX, (yFloor + yTop) / 2, 0);
  poleParts.push(shaft);

  // Rounded top finial
  const finial = new THREE.SphereGeometry(poleR * 1.25, 16, 12);
  finial.translate(poleX, yTop + poleR * 0.35, 0);
  poleParts.push(finial);

  // Neat floor stand base collar (keeps long vertical pole grounded cleanly)
  const basePlate = new THREE.CylinderGeometry(poleR * 3.8, poleR * 4.4, Math.max(0.018, h * 0.008), 20);
  basePlate.translate(poleX, yFloor + Math.max(0.009, h * 0.004), 0);
  poleParts.push(basePlate);

  const baseNeck = new THREE.CylinderGeometry(poleR * 1.6, poleR * 2.3, Math.max(0.045, h * 0.018), 16);
  baseNeck.translate(poleX, yFloor + Math.max(0.028, h * 0.012), 0);
  poleParts.push(baseNeck);

  // Tie cords along the left pole edge (top, bottom, + intermediate evenly spaced)
  const tieCount = lengthCm >= 380 ? 5 : lengthCm >= 280 ? 4 : 3;
  const tieParts = [];
  const cordR = poleR * 0.34;
  const leftClothX = -w / 2;

  for (let k = 0; k < tieCount; k++) {
    const t = k / (tieCount - 1);
    const ty = -h / 2 + 0.018 + t * (h - 0.036);

    // Loop wrapping pole
    const ring = new THREE.TorusGeometry(poleR * 1.22, cordR, 8, 16);
    ring.rotateX(Math.PI / 2);
    ring.translate(poleX, ty, 0);
    tieParts.push(ring);

    // Horizontal bridge cord to cloth edge
    const bridgeLen = leftClothX - poleX + 0.008;
    const bridge = new THREE.CylinderGeometry(cordR * 0.9, cordR * 0.9, bridgeLen, 8);
    bridge.rotateZ(Math.PI / 2);
    bridge.translate(poleX + bridgeLen / 2, ty, 0);
    tieParts.push(bridge);

    // Small knot + twin trailing cord tails at top and bottom corners (matching reference photo)
    if (k === 0 || k === tieCount - 1) {
      const knot = new THREE.SphereGeometry(cordR * 1.6, 10, 8);
      knot.translate(poleX - poleR * 1.15, ty, cordR * 0.6);
      tieParts.push(knot);

      for (const dir of [-1, 1]) {
        const tailLen = poleR * 3.8;
        const tail = new THREE.CylinderGeometry(cordR * 0.55, cordR * 0.35, tailLen, 6);
        tail.rotateZ(0.55 * dir);
        tail.rotateX(0.25);
        tail.translate(poleX - poleR * 2.1, ty - tailLen * 0.42 + dir * 0.004, cordR * 0.8);
        tieParts.push(tail);
      }
    }
  }

  return {
    tiang: mergeList(poleParts),
    tali: mergeList(tieParts),
  };
}

export function buildBanner(cfg = {}) {
  const shape = cfg.shape || 'lengkung';
  const lengthCm = Number(cfg.lengthCm) || 300;
  const widthCm = Number(cfg.widthCm) || 80;
  const windOn = cfg.wind !== false;
  const doubleSide = cfg.doubleSide || 'same';

  // Work in meters so proportions feel real (300 cm = 3.0 m)
  const w = widthCm / 100;
  const h = lengthCm / 100;

  const cloth = buildCloth(shape, w, h, widthCm, lengthCm, windOn, doubleSide);
  const { tiang, tali } = buildPoleAndTies(w, h, lengthCm);

  return [
    { name: 'body', g: cloth },
    { name: 'tiang', g: tiang },
    { name: 'tali', g: tali },
  ];
}
