// Manual vector sewing-pattern polygons for MOXUP apparel models.
// Zero 3D mesh scanning: instant 60fps Canvas rendering & crisp vector SVG cut-lines.

export function zoneColorOf(zid, bodyColor = '#ffffff', shirt = null) {
  if (!shirt) return bodyColor;
  const slL = shirt.splitSides ? shirt.sleeveL : shirt.sleeve;
  const slR = shirt.splitSides ? shirt.sleeveR : shirt.sleeve;
  const cfL = shirt.splitSides ? shirt.cuffL : shirt.cuff;
  const cfR = shirt.splitSides ? shirt.cuffR : shirt.cuff;
  const backCol = shirt.splitBack ? (shirt.back || bodyColor) : bodyColor;
  if (zid === 13) return shirt.yoke || backCol;
  if (zid === 12) return shirt.epaulet || bodyColor;
  if (zid === 11 || zid === 10) return (zid === 11 ? cfR : cfL) || (zid === 11 ? slR : slL) || bodyColor;
  if (zid === 9) return shirt.collarIn || shirt.collar || bodyColor;
  if (zid === 8) return shirt.pocket || bodyColor;
  if (zid === 7) return shirt.placket || shirt.collar || bodyColor;
  if (zid === 6 || zid === 5) return (zid === 6 ? slR : slL) || bodyColor;
  if (zid === 4) return shirt.collar || bodyColor;
  if (zid === 3) return slR || bodyColor;
  if (zid === 2) return slL || bodyColor;
  if (zid === 1) return backCol;
  return bodyColor;
}

function makeTorsoFront(cx, topY, botY, halfW, neckW, neckDrop, hemCurve = 0.015) {
  const shY = topY + 0.055;
  const armBotY = topY + 0.255;
  const armIn = halfW * 0.16;
  return [
    [cx - neckW, topY],
    [cx - neckW * 0.55, topY + neckDrop * 0.72],
    [cx, topY + neckDrop],
    [cx + neckW * 0.55, topY + neckDrop * 0.72],
    [cx + neckW, topY],
    [cx + halfW - armIn * 0.6, shY],
    [cx + halfW - armIn, topY + 0.16],
    [cx + halfW, armBotY],
    [cx + halfW * 0.94, botY - hemCurve],
    [cx, botY],
    [cx - halfW * 0.94, botY - hemCurve],
    [cx - halfW, armBotY],
    [cx - halfW + armIn, topY + 0.16],
    [cx - halfW + armIn * 0.6, shY],
  ];
}

function makeTorsoBack(cx, topY, botY, halfW, neckW, neckDrop = 0.028, hemCurve = 0.015) {
  return makeTorsoFront(cx, topY, botY, halfW, neckW, neckDrop, hemCurve);
}

function makeSleeve(cx, topY, botY, topHW, botHW) {
  const midY = topY + (botY - topY) * 0.28;
  return [
    [cx - topHW * 0.55, topY + 0.014],
    [cx, topY],
    [cx + topHW * 0.55, topY + 0.014],
    [cx + topHW, midY],
    [cx + botHW, botY],
    [cx - botHW, botY],
    [cx - topHW, midY],
  ];
}

const PATTERNS = {
  tshirt: () => ({
    pieces: [
      { zid: 0, label: 'BADAN DEPAN', pts: makeTorsoFront(0.26, 0.08, 0.90, 0.205, 0.072, 0.085) },
      { zid: 1, label: 'PUNGGUNG',    pts: makeTorsoBack(0.74, 0.08, 0.90, 0.205, 0.072, 0.026) },
    ],
    details: [],
  }),
  polo: () => ({
    pieces: [
      { zid: 0, label: 'BADAN DEPAN', pts: makeTorsoFront(0.26, 0.08, 0.90, 0.205, 0.070, 0.075) },
      { zid: 1, label: 'PUNGGUNG',    pts: makeTorsoBack(0.74, 0.08, 0.90, 0.205, 0.070, 0.025) },
    ],
    details: [
      // Center polo placket seam guide
      [[0.252, 0.155], [0.268, 0.155], [0.268, 0.30], [0.252, 0.30]],
    ],
  }),
  hoodie: () => ({
    pieces: [
      { zid: 0, label: 'BADAN DEPAN', pts: makeTorsoFront(0.26, 0.08, 0.90, 0.215, 0.076, 0.078, 0.008) },
      { zid: 1, label: 'PUNGGUNG',    pts: makeTorsoBack(0.74, 0.08, 0.90, 0.215, 0.076, 0.028, 0.008) },
    ],
    details: [
      // Kangaroo pocket seam outline
      [[0.15, 0.64], [0.37, 0.64], [0.40, 0.83], [0.12, 0.83]],
    ],
  }),
  kemeja: () => ({
    pieces: [
      { zid: 0, label: 'BADAN DEPAN',  pts: makeTorsoFront(0.245, 0.06, 0.72, 0.205, 0.068, 0.068, 0.022) },
      { zid: 1, label: 'PUNGGUNG',     pts: makeTorsoBack(0.75,  0.06, 0.72, 0.205, 0.068, 0.024, 0.022) },
      { zid: 2, label: 'LENGAN KIRI',  pts: makeSleeve(0.17, 0.76, 0.97, 0.068, 0.048) },
      { zid: 3, label: 'LENGAN KANAN', pts: makeSleeve(0.67, 0.76, 0.97, 0.068, 0.048) },
    ],
    details: [
      // Button placket
      [[0.238, 0.128], [0.252, 0.128], [0.252, 0.71], [0.238, 0.71]],
    ],
  }),
  'kemeja-lapangan': () => ({
    pieces: [
      { zid: 0, label: 'BADAN DEPAN',  pts: makeTorsoFront(0.245, 0.06, 0.72, 0.205, 0.068, 0.068, 0.022) },
      { zid: 1, label: 'PUNGGUNG',     pts: makeTorsoBack(0.75,  0.06, 0.72, 0.205, 0.068, 0.024, 0.022) },
      { zid: 2, label: 'LENGAN KIRI',  pts: makeSleeve(0.17, 0.76, 0.97, 0.068, 0.048) },
      { zid: 3, label: 'LENGAN KANAN', pts: makeSleeve(0.67, 0.76, 0.97, 0.068, 0.048) },
    ],
    details: [
      [[0.238, 0.128], [0.252, 0.128], [0.252, 0.71], [0.238, 0.71]],
    ],
  }),
};

export function getGarmentPattern(modelOrId) {
  const id = typeof modelOrId === 'string' ? modelOrId : modelOrId?.id;
  if (!id || !PATTERNS[id]) return null;
  return PATTERNS[id]();
}

export function drawGarmentPatternFill(g, W, H, pattern, bodyColor = '#ffffff', shirt = null) {
  if (!pattern?.pieces?.length) return;
  g.save();
  for (const piece of pattern.pieces) {
    const col = zoneColorOf(piece.zid, bodyColor, shirt);
    g.fillStyle = col;
    g.beginPath();
    const pts = piece.pts;
    g.moveTo(pts[0][0] * W, pts[0][1] * H);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] * W, pts[i][1] * H);
    g.closePath();
    g.fill();
  }
  g.restore();
}

export function drawGarmentPatternLines(g, W, H, pattern, strokeColor = '#1e293b', detailColor = 'rgba(100, 116, 139, 0.55)') {
  if (!pattern?.pieces?.length) return;
  const u = Math.min(W, H);
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';

  // Crisp cut lines around each garment piece
  g.strokeStyle = strokeColor;
  g.lineWidth = Math.max(1.5, u * 0.0024);
  for (const piece of pattern.pieces) {
    const pts = piece.pts;
    g.beginPath();
    g.moveTo(pts[0][0] * W, pts[0][1] * H);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] * W, pts[i][1] * H);
    g.closePath();
    g.stroke();
  }

  // Subtle internal stitch / placket detail lines
  if (pattern.details?.length) {
    g.strokeStyle = detailColor;
    g.lineWidth = Math.max(1, u * 0.0014);
    g.setLineDash([u * 0.006, u * 0.006]);
    for (const poly of pattern.details) {
      g.beginPath();
      g.moveTo(poly[0][0] * W, poly[0][1] * H);
      for (let i = 1; i < poly.length; i++) g.lineTo(poly[i][0] * W, poly[i][1] * H);
      g.closePath();
      g.stroke();
    }
  }
  g.restore();
}
