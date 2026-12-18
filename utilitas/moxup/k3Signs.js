// Procedural 3D K3 / Safety Signage builder (Rectangular Plang, ISO Triangle, ISO Circle)
// with ACP plate thickness, configurable mounting (Plang saja / 1 Tiang / 2 Tiang),
// round galvanis or square hollow pole, and undistorted orthographic front print UVs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { k3Dimensions, k3OutlinePolygon, spandukEyelets } from './k3Shapes.js';
import { bannerPanelMetrics } from './bannerShapes.js';

function mergeList(geos) {
  const clean = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = mergeGeometries(clean, false);
  for (const g of clean) if (g !== out) g.dispose();
  return out;
}

function makePlateShape(shapeKind, w, h) {
  const pts = k3OutlinePolygon(shapeKind);
  const sh = new THREE.Shape();
  pts.forEach(([xn, yn], idx) => {
    const px = (xn - 0.5) * w;
    // y=0 top in normalized Canvas space maps to +h/2 in 3D world space
    const py = (0.5 - yn) * h;
    if (idx === 0) sh.moveTo(px, py);
    else sh.lineTo(px, py);
  });
  sh.closePath();
  return sh;
}

function buildPrintFrontFace(plateShape, w, h, plateCenterY, frontZ) {
  const g = new THREE.ShapeGeometry(plateShape, 12);
  const pos = g.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uvs[i * 2] = x / w + 0.5;
    uvs[i * 2 + 1] = y / h + 0.5;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.translate(0, plateCenterY, frontZ);
  g.computeVertexNormals();
  return g;
}

function buildPlateBacking(plateShape, depth, plateCenterY) {
  const g = new THREE.ExtrudeGeometry(plateShape, {
    depth,
    bevelEnabled: true,
    bevelThickness: Math.min(0.004, depth * 0.22),
    bevelSize: Math.min(0.004, depth * 0.22),
    bevelSegments: 2,
    curveSegments: 16,
  });
  g.translate(0, plateCenterY, -depth / 2);
  g.computeVertexNormals();
  return g;
}

function makePoleMesh({ x, yFloor, yTop, radius, square, bracketY1, bracketY2, backZ, w, shapeKind }) {
  const parts = [];
  const poleLen = yTop - yFloor;
  const zPole = backZ - radius * 1.45;

  if (square) {
    const side = radius * 1.85;
    const shaft = new THREE.BoxGeometry(side, poleLen, side);
    shaft.translate(x, (yFloor + yTop) / 2, zPole);
    parts.push(shaft);

    const cap = new THREE.BoxGeometry(side * 1.12, side * 0.25, side * 1.12);
    cap.translate(x, yTop + side * 0.1, zPole);
    parts.push(cap);

    const foot = new THREE.BoxGeometry(side * 3.4, side * 0.36, side * 3.4);
    foot.translate(x, yFloor + side * 0.18, zPole);
    parts.push(foot);
  } else {
    const shaft = new THREE.CylinderGeometry(radius, radius, poleLen, 18);
    shaft.translate(x, (yFloor + yTop) / 2, zPole);
    parts.push(shaft);

    const cap = new THREE.CylinderGeometry(radius * 1.14, radius * 1.14, radius * 0.36, 18);
    cap.translate(x, yTop + radius * 0.16, zPole);
    parts.push(cap);

    const foot = new THREE.CylinderGeometry(radius * 2.2, radius * 2.5, radius * 0.48, 20);
    foot.translate(x, yFloor + radius * 0.24, zPole);
    parts.push(foot);
  }

  // Rear mounting brackets bridging plate back and pole
  const barW = Math.max(radius * 2.4, shapeKind === 'segitiga' ? w * 0.18 : w * 0.22);
  const barH = Math.max(0.018, radius * 1.4);
  const bridgeDepth = Math.abs(backZ - zPole) + radius * 0.5;
  for (const by of [bracketY1, bracketY2]) {
    const br = new THREE.BoxGeometry(barW, barH, bridgeDepth);
    br.translate(x, by, (backZ + zPole) / 2);
    parts.push(br);
  }
  return parts;
}

export function buildK3Sign(rawCfg = {}) {
  const cfg = k3Dimensions(rawCfg);
  if (cfg.shape === 'spanduk') return buildSpandukRing(cfg);
  if (cfg.shape === 'aframe') return buildK3AFrame(cfg);
  if (cfg.shape === 'bendera') return buildK3Flag(cfg);
  const hasPole = cfg.mount !== 'none';
  const totalHeightCm = hasPole ? (cfg.poleCm + cfg.heightCm) : cfg.heightCm;
  const maxExtentCm = Math.max(totalHeightCm, cfg.widthCm * 1.15);
  const cmScale = (hasPole ? 2.55 : 1.95) / Math.max(20, maxExtentCm);

  const w = cfg.widthCm * cmScale;
  const h = cfg.heightCm * cmScale;
  const poleH = hasPole ? cfg.poleCm * cmScale : 0;
  const plateDepth = Math.max(0.016, Math.min(0.036, Math.max(w, h) * 0.022));

  const yFloor = hasPole ? -(poleH + h) / 2 : -(h / 2 + 0.08);
  const plateCenterY = hasPole ? (yFloor + poleH + h / 2) : 0;

  const plateShape = makePlateShape(cfg.shape, w, h);
  const printGeo = buildPrintFrontFace(plateShape, w, h, plateCenterY, plateDepth / 2 + 0.0042);
  const platGeo = buildPlateBacking(plateShape, plateDepth, plateCenterY);

  const out = [
    { name: 'body', g: printGeo },
    { name: 'plat', g: platGeo },
  ];

  if (hasPole) {
    const r = Math.max(0.016, Math.min(0.032, (poleH + h) * 0.0115));
    const isSq = cfg.poleStyle === 'square';
    const backZ = -plateDepth / 2 - 0.003;
    const yTop = plateCenterY + (cfg.shape === 'segitiga' ? h * 0.14 : h * 0.42);
    const brY1 = plateCenterY + (cfg.shape === 'segitiga' ? -h * 0.24 : h * 0.22);
    const brY2 = plateCenterY + (cfg.shape === 'segitiga' ? -h * 0.38 : -h * 0.22);
    const poleXs = cfg.mount === 'double' ? [-w * 0.34, w * 0.34] : [0];

    const poleGeos = [];
    for (const px of poleXs) {
      poleGeos.push(...makePoleMesh({
        x: px,
        yFloor,
        yTop,
        radius: r,
        square: isSq,
        bracketY1: brY1,
        bracketY2: brY2,
        backZ,
        w,
        shapeKind: cfg.shape,
      }));
    }
    if (cfg.mount === 'double') {
      for (const by of [brY1, brY2]) {
        const beam = new THREE.BoxGeometry(w * 0.72, Math.max(0.018, r * 1.4), r * 1.4);
        beam.translate(0, by, backZ - r * 1.45);
        poleGeos.push(beam);
      }
    }
    out.push({ name: 'tiang', g: mergeList(poleGeos) });
  }

  return out;
}

function spandukWaveZ(xn, tn, w) {
  const pin = Math.sin(tn * Math.PI);
  return Math.sin(xn * Math.PI * 3) * w * 0.0085 * pin + (1 - pin) * -0.002;
}

function buildSpandukRing(cfg) {
  const cmScale = 2.45 / Math.max(100, cfg.widthCm, cfg.heightCm);
  const w = cfg.widthCm * cmScale;
  const h = cfg.heightCm * cmScale;
  const nu = 36, nv = 16;

  const buildSheet = (zOff, flip) => {
    const pos = [], uvs = [], idx = [];
    for (let j = 0; j <= nv; j++) {
      const tn = j / nv;
      const py = (tn - 0.5) * h;
      for (let i = 0; i <= nu; i++) {
        const xn = i / nu;
        const px = (xn - 0.5) * w;
        const pz = spandukWaveZ(xn, tn, w) + zOff;
        pos.push(px, py, pz);
        uvs.push(flip ? 1 - xn : xn, tn);
      }
    }
    const st = nu + 1;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * st + i, b = a + 1, c = a + st, d = c + 1;
        if (flip) idx.push(a, d, b, a, c, d);
        else idx.push(a, b, d, a, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  const out = [
    { name: 'body', g: buildSheet(0.0018, false) },
    { name: 'belakang', g: buildSheet(-0.0018, true) },
  ];

  const eyePts = spandukEyelets(cfg.widthCm, cfg.heightCm, cfg.eyelets);
  if (eyePts.length) {
    const ringR = Math.max(0.015, Math.min(0.028, h * 0.022));
    const tubeR = ringR * 0.36;
    const ringGeos = [];
    for (const [xn, yn] of eyePts) {
      const tn = 1 - yn; // convert top-left yn to bottom-up tn
      const px = (xn - 0.5) * w;
      const py = (tn - 0.5) * h;
      const pz = spandukWaveZ(xn, tn, w);
      for (const side of [0.0028, -0.0028]) {
        const t = new THREE.TorusGeometry(ringR, tubeR, 8, 18);
        t.translate(px, py, pz + side);
        ringGeos.push(t);
      }
    }
    out.push({ name: 'ring', g: mergeList(ringGeos) });
  }
  return out;
}

function buildAFramePrintFace(panelW, panelH, topOffset, zOff, tiltRad, yPivot, uFn) {
  const g = new THREE.PlaneGeometry(panelW, panelH, 1, 1);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, uFn(uv.getX(i)));
  }
  g.translate(0, -(topOffset + panelH * 0.5), zOff);
  g.rotateX(tiltRad);
  g.translate(0, yPivot, 0);
  g.computeVertexNormals();
  return g;
}

function buildK3AFrame(cfg) {
  const totalLegH = cfg.heightCm * 1.18;
  const cmScale = 1.85 / Math.max(40, totalLegH);
  const panelW = cfg.panelWcm * cmScale;
  const panelH = cfg.heightCm * cmScale;
  const frameW = panelW * 1.16;
  const legH = panelH * 1.18;
  const legThick = Math.max(0.032, panelW * 0.045);
  const borderSide = (frameW - panelW) * 0.5;
  const topCrown = panelH * 0.10;
  const tilt = 0.28; // ~16 deg half-splay
  const yPivot = (legH * Math.cos(tilt)) * 0.5;

  const pm = bannerPanelMetrics(cfg.panelWcm, cfg.doubleSide);
  const frontU = pm.isDiff ? (xn) => xn * pm.pSpan : (xn) => xn;
  const backU = pm.isDiff ? (xn) => pm.backStart + xn * pm.pSpan : (xn) => xn;

  // Front & back print panels coplanar with tilted legs around top hinge
  const frontGeo = buildAFramePrintFace(panelW, panelH, topCrown * 0.6, legThick * 0.5 + 0.003, -tilt, yPivot, frontU);
  const backGeo = buildAFramePrintFace(panelW, panelH, topCrown * 0.6, legThick * 0.5 + 0.003, -tilt, yPivot, backU);
  backGeo.rotateY(Math.PI);

  // Molded plastic / metal A-frame body with handle top + side rails + foot pads
  const frameGeos = [];
  for (const sgn of [-1, 1]) {
    const rotA = sgn * tilt;
    const addLegPart = (bw, bh, bd, px, py, pz) => {
      const box = new THREE.BoxGeometry(bw, bh, bd);
      box.translate(px, py, pz);
      box.rotateX(rotA);
      box.translate(0, yPivot, 0);
      frameGeos.push(box);
    };
    addLegPart(frameW, panelH + topCrown * 0.6, legThick, 0, -(topCrown * 0.6 + panelH * 0.5), 0);
    const railX = panelW * 0.5 + borderSide * 0.5;
    addLegPart(borderSide, legH, legThick * 1.15, -railX, -legH * 0.5, 0);
    addLegPart(borderSide, legH, legThick * 1.15, railX, -legH * 0.5, 0);
    addLegPart(frameW, topCrown * 0.35, legThick * 1.15, 0, -topCrown * 0.175, 0);
    addLegPart(frameW, legThick * 1.1, legThick * 1.1, 0, -(topCrown * 0.8 + panelH), 0);
  }

  // Hinge cap across apex
  const hinge = new THREE.CylinderGeometry(legThick * 0.65, legThick * 0.65, frameW * 0.94, 14);
  hinge.rotateZ(Math.PI / 2);
  hinge.translate(0, yPivot, 0);
  frameGeos.push(hinge);

  return [
    { name: 'body', g: mergeList([frontGeo, backGeo]) },
    { name: 'rangka', g: mergeList(frameGeos) },
  ];
}

function flagWaveZ(u, t, w, windOn) {
  if (!windOn) return Math.sin(u * Math.PI) * w * 0.015;
  const amp = w * 0.085 * Math.pow(u, 1.16);
  const w1 = Math.sin(u * Math.PI * 2.5 - t * 1.1);
  const w2 = 0.36 * Math.sin(u * Math.PI * 5.0 + t * 2.4);
  return amp * (w1 + w2) - Math.pow(u, 1.4) * w * 0.014;
}

function buildK3Flag(cfg) {
  const hasPole = cfg.mount !== 'none';
  const totalHcm = hasPole ? cfg.poleCm : cfg.heightCm;
  const cmScale = (hasPole ? 2.5 : 1.75) / Math.max(90, totalHcm, cfg.panelWcm * 1.25);
  const w = cfg.panelWcm * cmScale;
  const h = cfg.heightCm * cmScale;
  const poleH = hasPole ? cfg.poleCm * cmScale : h * 1.3;

  const yFloor = hasPole ? -poleH * 0.5 : -h * 0.5;
  const yTop = hasPole ? poleH * 0.5 : h * 0.5;
  const flagTopY = hasPole ? (yTop - h * 0.08) : h * 0.5;
  const flagCenterY = flagTopY - h * 0.5;

  const buildFace = (zOff, flip, uFn) => {
    const nu = 28, nv = 16;
    const pos = [], uvs = [], idx = [];
    for (let j = 0; j <= nv; j++) {
      const tn = j / nv;
      const py = flagCenterY + (tn - 0.5) * h;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const px = -w * 0.5 + u * w;
        const pz = flagWaveZ(u, tn, w, cfg.wind) + zOff;
        pos.push(px, py, pz);
        uvs.push(uFn(u), tn);
      }
    }
    const st = nu + 1;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * st + i, b = a + 1, c = a + st, d = c + 1;
        if (flip) idx.push(a, d, b, a, c, d);
        else idx.push(a, b, d, a, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  const pm = bannerPanelMetrics(cfg.panelWcm, cfg.doubleSide);
  const frontU = pm.isDiff ? (xn) => xn * pm.pSpan : (xn) => xn;
  const backU = pm.isDiff ? (xn) => pm.backStart + (1 - xn) * pm.pSpan : (xn) => 1 - xn;

  const clothGeo = cfg.doubleSide === 'mirror'
    ? buildFace(0, false, (xn) => xn)
    : mergeList([
        buildFace(0.0014, false, frontU),
        buildFace(-0.0014, true, backU),
      ]);

  const out = [{ name: 'body', g: clothGeo }];

  if (hasPole) {
    const r = Math.max(0.015, Math.min(0.026, poleH * 0.011));
    const px = -w * 0.5 - r * 1.45;
    const poleParts = [];
    const shaft = new THREE.CylinderGeometry(r * 0.88, r * 1.12, poleH, 16);
    shaft.translate(px, (yFloor + yTop) * 0.5, 0);
    poleParts.push(shaft);

    const finial = new THREE.SphereGeometry(r * 1.9, 14, 12);
    finial.translate(px, yTop + r * 1.1, 0);
    poleParts.push(finial);

    const base = new THREE.CylinderGeometry(r * 3.6, r * 4.2, r * 1.2, 22);
    base.translate(px, yFloor + r * 0.6, 0);
    poleParts.push(base);

    const tieParts = [];
    for (const ty of [flagCenterY + h * 0.36, flagCenterY, flagCenterY - h * 0.36]) {
      const ring = new THREE.TorusGeometry(r * 1.25, r * 0.24, 8, 16);
      ring.rotateX(Math.PI / 2);
      ring.translate(px + r * 0.45, ty, 0);
      tieParts.push(ring);
    }
    out.push(
      { name: 'tiang', g: mergeList(poleParts) },
      { name: 'tali', g: mergeList(tieParts) },
    );
  }

  return out;
}
