// Pure vector ornaments & Indonesian ethnic/batik motifs (normalized 0..100 coordinates).
// Uses only M, L, C, Q, Z commands so both Canvas 2D and pure SVG vector export share one source.

const n = (v) => Number(v.toFixed(2));

function starPath(cx, cy, points, rOuter, rInner, rotDeg = -90) {
  const cmds = [];
  const step = Math.PI / points;
  const rot = (rotDeg * Math.PI) / 180;
  for (let i = 0; i < points * 2; i++) {
    const a = rot + i * step;
    const r = i % 2 === 0 ? rOuter : rInner;
    const x = n(cx + Math.cos(a) * r);
    const y = n(cy + Math.sin(a) * r);
    cmds.push(`${i === 0 ? 'M' : 'L'} ${x} ${y}`);
  }
  cmds.push('Z');
  return cmds.join(' ');
}

function circlePath(cx, cy, r) {
  const k = 0.55228475 * r;
  return [
    `M ${n(cx)} ${n(cy - r)}`,
    `C ${n(cx + k)} ${n(cy - r)} ${n(cx + r)} ${n(cy - k)} ${n(cx + r)} ${n(cy)}`,
    `C ${n(cx + r)} ${n(cy + k)} ${n(cx + k)} ${n(cy + r)} ${n(cx)} ${n(cy + r)}`,
    `C ${n(cx - k)} ${n(cy + r)} ${n(cx - r)} ${n(cy + k)} ${n(cx - r)} ${n(cy)}`,
    `C ${n(cx - r)} ${n(cy - k)} ${n(cx - k)} ${n(cy - r)} ${n(cx)} ${n(cy - r)} Z`,
  ].join(' ');
}

function diamondPath(cx, cy, rx, ry) {
  return `M ${n(cx)} ${n(cy - ry)} L ${n(cx + rx)} ${n(cy)} L ${n(cx)} ${n(cy + ry)} L ${n(cx - rx)} ${n(cy)} Z`;
}

function petalPath(cx, cy, angleDeg, r0, r1, spread) {
  const rad = (angleDeg * Math.PI) / 180;
  const px = -Math.sin(rad), py = Math.cos(rad);
  const dx = Math.cos(rad), dy = Math.sin(rad);
  const x0 = cx + dx * r0, y0 = cy + dy * r0;
  const x1 = cx + dx * r1, y1 = cy + dy * r1;
  const midR = r0 + (r1 - r0) * 0.54;
  const mx = cx + dx * midR, my = cy + dy * midR;
  const c1x = mx + px * spread, c1y = my + py * spread;
  const c2x = mx - px * spread, c2y = my - py * spread;
  return `M ${n(x0)} ${n(y0)} Q ${n(c1x)} ${n(c1y)} ${n(x1)} ${n(y1)} Q ${n(c2x)} ${n(c2y)} ${n(x0)} ${n(y0)} Z`;
}

function sparklePath(cx, cy, r) {
  const c = r * 0.22;
  return [
    `M ${n(cx)} ${n(cy - r)}`,
    `Q ${n(cx + c)} ${n(cy - c)} ${n(cx + r)} ${n(cy)}`,
    `Q ${n(cx + c)} ${n(cy + c)} ${n(cx)} ${n(cy + r)}`,
    `Q ${n(cx - c)} ${n(cy + c)} ${n(cx - r)} ${n(cy)}`,
    `Q ${n(cx - c)} ${n(cy - c)} ${n(cx)} ${n(cy - r)} Z`,
  ].join(' ');
}

function kawungPaths() {
  const out = [];
  for (const deg of [45, 135, 225, 315]) {
    out.push(petalPath(50, 50, deg, 6, 47, 17));
  }
  out.push(diamondPath(50, 50, 12, 12));
  for (const [bx, by] of [[50, 11], [89, 50], [50, 89], [11, 50]]) {
    out.push(circlePath(bx, by, 5.2));
  }
  return out;
}

function truntumPaths() {
  const out = [];
  for (let i = 0; i < 8; i++) {
    out.push(petalPath(50, 50, i * 45, 11, 47, 11.5));
  }
  out.push(circlePath(50, 50, 11));
  out.push(circlePath(50, 50, 4.5));
  return out;
}

function sunburstPaths(count = 12) {
  const out = [];
  const step = (Math.PI * 2) / count;
  const half = step * 0.24;
  for (let i = 0; i < count; i++) {
    const a = -Math.PI / 2 + i * step;
    const x0 = 50 + Math.cos(a) * 14, y0 = 50 + Math.sin(a) * 14;
    const x1 = 50 + Math.cos(a - half) * 48, y1 = 50 + Math.sin(a - half) * 48;
    const x2 = 50 + Math.cos(a + half) * 48, y2 = 50 + Math.sin(a + half) * 48;
    out.push(`M ${n(x0)} ${n(y0)} L ${n(x1)} ${n(y1)} L ${n(x2)} ${n(y2)} Z`);
  }
  return out;
}

function halftonePaths() {
  const out = [];
  const radii = [8.2, 6.6, 5.0, 3.6, 2.4];
  for (let row = 0; row < 3; row++) {
    const y = 20 + row * 30;
    const shift = row === 1 ? 8 : 0;
    for (let col = 0; col < 5; col++) {
      const x = 12 + col * 19 + shift * (col < 4 ? 0.5 : -0.3);
      out.push(circlePath(Math.min(92, x), y, radii[col]));
    }
  }
  return out;
}

function flower8Paths() {
  const out = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * 45 * Math.PI) / 180;
    out.push(circlePath(50 + Math.cos(a) * 24, 50 + Math.sin(a) * 24, 19));
  }
  out.push(circlePath(50, 50, 14));
  return out;
}

function k3GearPaths() {
  // 11-tooth outer safety gear ring (evenodd hole) + bold center K3 cross
  const teeth = 11;
  const rOut = 47;
  const rBase = 37;
  const rIn = 27;
  const cmds = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = -Math.PI / 2 + i * step;
    const pts = [
      [a0 - step * 0.24, rBase],
      [a0 - step * 0.14, rOut],
      [a0 + step * 0.14, rOut],
      [a0 + step * 0.24, rBase],
      [a0 + step * 0.50, rBase],
    ];
    for (const [a, r] of pts) {
      const x = n(50 + Math.cos(a) * r);
      const y = n(50 + Math.sin(a) * r);
      cmds.push(`${cmds.length === 0 ? 'M' : 'L'} ${x} ${y}`);
    }
  }
  cmds.push('Z');
  const cross = 'M 43 29 L 57 29 L 57 43 L 71 43 L 71 57 L 57 57 L 57 71 L 43 71 L 43 57 L 29 57 L 29 43 L 43 43 Z';
  return [cmds.join(' '), circlePath(50, 50, rIn), cross];
}

export const ORNAMENT_CATS = [
  { id: 'all', label: 'Semua' },
  { id: 'modern', label: 'Modern & Kisi' },
  { id: 'ethnic', label: 'Batik & Etnik' },
  { id: 'k3', label: 'Simbol K3' },
  { id: 'wave', label: 'Gelombang' },
  { id: 'badge', label: 'Lencana' },
  { id: 'islamic', label: 'Islami' },
  { id: 'accent', label: 'Aksen' },
];

export const ORNAMENTS = [
  // --- Modern, Bauhaus & Kisi Geometris ---
  {
    id: 'modern-bauhaus',
    cat: 'modern',
    name: 'Blok Bauhaus',
    aspect: 1.0,
    paths: [
      // Top-left quarter disc
      'M 4 4 L 46 4 C 46 27 27 46 4 46 Z',
      // Top-right target ring
      circlePath(75, 25, 21),
      circlePath(75, 25, 9),
      // Bottom-left geometric bowtie / hourglass
      'M 4 54 L 46 54 L 25 75 L 46 96 L 4 96 L 25 75 Z',
      // Bottom-right arch with eye cutout
      'M 54 96 L 54 75 C 54 63 63 54 75 54 C 87 54 96 63 96 75 L 96 96 Z',
      circlePath(75, 76, 7),
    ],
  },
  {
    id: 'modern-arch-duo',
    cat: 'modern',
    name: 'Lengkung Modern',
    aspect: 1.0,
    paths: [
      'M 6 94 L 6 50 C 6 25 25 6 50 6 C 75 6 94 25 94 50 L 94 94 L 74 94 L 74 50 C 74 36 64 26 50 26 C 36 26 26 36 26 50 L 26 94 Z',
      circlePath(50, 52, 13),
    ],
  },
  {
    id: 'modern-leaf-pair',
    cat: 'modern',
    name: 'Daun Geometris',
    aspect: 1.35,
    paths: [
      'M 50 88 C 22 88 6 64 6 32 C 34 32 50 56 50 88 Z',
      'M 50 88 C 78 88 94 64 94 32 C 66 32 50 56 50 88 Z',
      'M 50 10 C 60 24 62 42 50 58 C 38 42 40 24 50 10 Z',
    ],
  },
  {
    id: 'kisi-anyaman',
    cat: 'modern',
    name: 'Kisi Anyaman',
    aspect: 1.0,
    paths: [
      'M 4 14 L 58 14 L 58 30 L 4 30 Z',
      'M 70 4 L 86 4 L 86 58 L 70 58 Z',
      'M 42 70 L 96 70 L 96 86 L 42 86 Z',
      'M 14 42 L 30 42 L 30 96 L 14 96 Z',
      'M 42 42 L 58 42 L 58 58 L 42 58 Z',
    ],
  },
  {
    id: 'kisi-heksagon',
    cat: 'modern',
    name: 'Sarang Lebah',
    aspect: 1.0,
    paths: [
      'M 50 4 L 90 27 L 90 73 L 50 96 L 10 73 L 10 27 Z',
      'M 50 20 L 76 35 L 76 65 L 50 80 L 24 65 L 24 35 Z',
    ],
  },
  {
    id: 'kisi-herringbone',
    cat: 'modern',
    name: 'Tulang Ikan',
    aspect: 1.0,
    paths: [
      'M 8 28 L 50 6 L 92 28 L 92 42 L 50 20 L 8 42 Z',
      'M 8 54 L 50 32 L 92 54 L 92 68 L 50 46 L 8 68 Z',
      'M 8 80 L 50 58 L 92 80 L 92 94 L 50 72 L 8 94 Z',
    ],
  },
  {
    id: 'kisi-kuatrefoil',
    cat: 'modern',
    name: 'Kisi Kuatrefoil',
    aspect: 1.0,
    paths: [
      'M 6 6 L 94 6 L 94 94 L 6 94 Z',
      'M 50 18 C 62 18 66 34 82 50 C 66 66 62 82 50 82 C 38 82 34 66 18 50 C 34 34 38 18 50 18 Z',
    ],
  },
  {
    id: 'kisi-ogee',
    cat: 'modern',
    name: 'Kurva Ogee',
    aspect: 0.9,
    paths: [
      'M 50 4 C 66 26 88 34 88 50 C 88 66 66 74 50 96 C 34 74 12 66 12 50 C 12 34 34 26 50 4 Z',
      'M 50 20 C 60 36 74 42 74 50 C 74 58 60 64 50 80 C 40 64 26 58 26 50 C 26 42 40 36 50 20 Z',
    ],
  },
  {
    id: 'umbul-corner-top',
    cat: 'modern',
    name: 'Segitiga Puncak',
    aspect: 1.6,
    paths: ['M 0 0 L 100 50 L 0 100 Z'],
  },
  {
    id: 'umbul-chevron',
    cat: 'modern',
    name: 'Pita Chevron',
    aspect: 2.6,
    paths: ['M 0 42 L 50 8 L 100 42 L 100 92 L 50 58 L 0 92 Z'],
  },
  // --- Gelombang & Pita ---
  {
    id: 'wave-bottom',
    cat: 'wave',
    name: 'Gelombang Bawah',
    aspect: 2.2,
    paths: ['M 0 38 C 28 10 64 72 100 28 L 100 100 L 0 100 Z'],
  },
  {
    id: 'wave-top',
    cat: 'wave',
    name: 'Gelombang Atas',
    aspect: 2.2,
    paths: ['M 0 0 L 100 0 L 100 62 C 72 90 36 28 0 72 Z'],
  },
  {
    id: 'swoosh-diag',
    cat: 'wave',
    name: 'Pita Lengkung',
    aspect: 2.4,
    paths: ['M 0 78 C 30 56 64 20 100 8 L 100 32 C 66 48 34 80 0 94 Z'],
  },
  {
    id: 'wave-double',
    cat: 'wave',
    name: 'Gelombang Ganda',
    aspect: 2.2,
    paths: [
      'M 0 30 C 30 6 68 56 100 20 L 100 42 C 68 76 30 28 0 50 Z',
      'M 0 64 C 30 40 68 86 100 54 L 100 76 C 68 100 30 62 0 86 Z',
    ],
  },
  {
    id: 'slant-cut',
    cat: 'wave',
    name: 'Potong Serong',
    aspect: 2.0,
    paths: ['M 0 30 L 100 6 L 100 94 L 0 94 Z'],
  },

  // --- Batik & Etnik Nusantara ---
  {
    id: 'batik-kawung',
    cat: 'ethnic',
    name: 'Batik Kawung',
    aspect: 1.0,
    paths: kawungPaths(),
  },
  {
    id: 'batik-truntum',
    cat: 'ethnic',
    name: 'Batik Truntum',
    aspect: 1.0,
    paths: truntumPaths(),
  },
  {
    id: 'batik-mega',
    cat: 'ethnic',
    name: 'Mega Mendung',
    aspect: 1.75,
    paths: [
      'M 8 76 C 2 58 14 40 30 42 C 34 22 66 22 70 42 C 86 40 98 58 92 76 C 84 88 68 86 60 80 L 40 80 C 32 86 16 88 8 76 Z',
      'M 22 68 C 18 58 26 50 36 52 C 40 38 60 38 64 52 C 74 50 82 58 78 68 C 72 74 62 72 56 68 L 44 68 C 38 72 28 74 22 68 Z',
    ],
  },
  {
    id: 'tumpal-rebung',
    cat: 'ethnic',
    name: 'Pucuk Rebung',
    aspect: 0.95,
    paths: [
      'M 50 4 C 58 34 74 68 94 94 L 6 94 C 26 68 42 34 50 4 Z',
      'M 50 32 L 70 80 L 50 72 L 30 80 Z',
      'M 50 48 L 58 68 L 50 64 L 42 68 Z',
    ],
  },
  {
    id: 'gunungan',
    cat: 'ethnic',
    name: 'Gunungan Wayang',
    aspect: 0.78,
    paths: [
      'M 50 4 C 60 22 78 44 88 68 C 92 78 86 86 76 86 L 76 96 L 24 96 L 24 86 C 14 86 8 78 12 68 C 22 44 40 22 50 4 Z',
      'M 38 96 L 38 68 L 50 58 L 62 68 L 62 96 Z',
      diamondPath(50, 38, 9, 12),
    ],
  },
  {
    id: 'kalimantan-sulur',
    cat: 'ethnic',
    name: 'Sulur Dayak / Paser',
    aspect: 1.45,
    paths: [
      // Central spire + symmetrical curling pakis horns
      'M 50 12 C 55 28 58 46 58 68 C 66 54 78 48 86 56 C 92 62 88 74 78 72 C 74 71 74 64 80 64 C 76 58 66 64 62 82 L 62 92 L 38 92 L 38 82 C 34 64 24 58 20 64 C 26 64 26 71 22 72 C 12 74 8 62 14 56 C 22 48 34 54 42 68 C 42 46 45 28 50 12 Z',
      'M 26 42 C 14 34 10 18 22 14 C 30 11 34 22 26 24 C 22 25 22 20 25 19 C 19 20 22 30 34 36 C 32 40 29 42 26 42 Z',
      'M 74 42 C 86 34 90 18 78 14 C 70 11 66 22 74 24 C 78 25 78 20 75 19 C 81 20 78 30 66 36 C 68 40 71 42 74 42 Z',
    ],
  },

  // --- Lencana & Pita ---
  {
    id: 'ribbon-scroll',
    cat: 'badge',
    name: 'Pita Judul',
    aspect: 3.0,
    paths: ['M 4 18 L 96 18 L 87 50 L 96 82 L 4 82 L 13 50 Z'],
  },
  {
    id: 'badge-burst',
    cat: 'badge',
    name: 'Segel Promo',
    aspect: 1.0,
    paths: [starPath(50, 50, 16, 47, 38)],
  },
  {
    id: 'badge-shield',
    cat: 'badge',
    name: 'Perisai Emblem',
    aspect: 0.86,
    paths: ['M 50 5 L 92 18 L 92 48 C 92 74 70 89 50 96 C 30 89 8 74 8 48 L 8 18 Z'],
  },
  {
    id: 'pill-chamfer',
    cat: 'badge',
    name: 'Kapsul Segi',
    aspect: 2.5,
    paths: ['M 14 14 L 86 14 L 96 32 L 96 68 L 86 86 L 14 86 L 4 68 L 4 32 Z'],
  },
  {
    id: 'corner-frame',
    cat: 'badge',
    name: 'Bingkai Sudut',
    aspect: 1.0,
    paths: [
      'M 6 6 L 94 6 L 94 20 L 20 20 L 20 94 L 6 94 Z',
      'M 28 28 L 62 28 L 62 36 L 36 36 L 36 62 L 28 62 Z',
    ],
  },

  // --- Islami & Geometris ---
  {
    id: 'rub-el-hizb',
    cat: 'islamic',
    name: 'Bintang 8 Sudut',
    aspect: 1.0,
    paths: [
      'M 16 16 L 84 16 L 84 84 L 16 84 Z',
      'M 50 2 L 98 50 L 50 98 L 2 50 Z',
      starPath(50, 50, 8, 22, 11, -90),
    ],
  },
  {
    id: 'arch-mihrab',
    cat: 'islamic',
    name: 'Kubah Mihrab',
    aspect: 0.82,
    paths: [
      'M 50 4 C 74 20 90 36 90 54 L 90 96 L 10 96 L 10 54 C 10 36 26 20 50 4 Z',
      'M 50 18 C 68 30 78 42 78 56 L 78 86 L 22 86 L 22 56 C 22 42 32 30 50 18 Z',
    ],
  },
  {
    id: 'crescent-star',
    cat: 'islamic',
    name: 'Bulan & Bintang',
    aspect: 1.0,
    paths: [
      'M 64 12 C 40 12 22 30 22 52 C 22 74 40 90 64 90 C 50 86 42 70 42 52 C 42 34 50 16 64 12 Z',
      starPath(68, 44, 5, 16, 6.8, -90),
    ],
  },
  {
    id: 'flower-8',
    cat: 'islamic',
    name: 'Roset Mandala',
    aspect: 1.0,
    paths: flower8Paths(),
  },
  {
    id: 'arabesque-corner',
    cat: 'islamic',
    name: 'Sudut Klasik',
    aspect: 1.0,
    paths: [
      'M 6 6 L 86 6 C 72 18 54 18 42 18 L 18 18 L 18 42 C 18 54 18 72 6 86 Z',
      'M 26 26 C 46 24 62 32 62 44 C 50 44 42 38 40 40 C 38 42 44 50 44 62 C 32 62 24 46 26 26 Z',
    ],
  },

  // --- Aksen & Dinamis ---
  {
    id: 'sunburst-12',
    cat: 'accent',
    name: 'Pancaran Sinar',
    aspect: 1.0,
    paths: sunburstPaths(12),
  },
  {
    id: 'speed-stripes',
    cat: 'accent',
    name: 'Garis Dinamis',
    aspect: 1.85,
    paths: [
      'M 12 12 L 26 12 L 14 88 L 0 88 Z',
      'M 32 12 L 46 12 L 34 88 L 20 88 Z',
      'M 52 12 L 66 12 L 54 88 L 40 88 Z',
      'M 72 12 L 86 12 L 74 88 L 60 88 Z',
      'M 90 12 L 100 12 L 88 88 L 78 88 Z',
    ],
  },
  {
    id: 'halftone-dots',
    cat: 'accent',
    name: 'Titik Halftone',
    aspect: 1.7,
    paths: halftonePaths(),
  },
  {
    id: 'sparkle-4',
    cat: 'accent',
    name: 'Kilau Bintang',
    aspect: 1.0,
    paths: [
      sparklePath(42, 54, 34),
      sparklePath(78, 24, 16),
      sparklePath(78, 76, 11),
    ],
  },

  // --- Simbol Keselamatan Kerja (K3 / ISO 7010) ---
  {
    id: 'k3-gear-logo',
    cat: 'k3',
    name: 'Logo K3 (Gigi 11)',
    aspect: 1.0,
    paths: k3GearPaths(),
  },
  {
    id: 'k3-assembly',
    cat: 'k3',
    name: 'Ikon Titik Kumpul',
    aspect: 1.0,
    paths: [
      // 4 inward corner arrows (ISO E007 Assembly Point)
      'M 8 15 L 15 8 L 28 21 L 33 16 L 34 34 L 16 33 L 21 28 Z',
      'M 92 15 L 85 8 L 72 21 L 67 16 L 66 34 L 84 33 L 79 28 Z',
      'M 8 85 L 15 92 L 28 79 L 33 84 L 34 66 L 16 67 L 21 72 Z',
      'M 92 85 L 85 92 L 72 79 L 67 84 L 66 66 L 84 67 L 79 72 Z',
      // Center group of 3 people silhouettes
      circlePath(50, 38, 5.2),
      'M 42 46 L 58 46 L 58 63 L 54 63 L 54 74 L 46 74 L 46 63 L 42 63 Z',
      circlePath(36, 42, 4.2),
      'M 30 49 L 40 49 L 40 71 L 31 71 Z',
      circlePath(64, 42, 4.2),
      'M 60 49 L 70 49 L 69 71 L 60 71 Z',
    ],
  },
  {
    id: 'k3-exit-arrow',
    cat: 'k3',
    name: 'Panah Evakuasi',
    aspect: 1.2,
    paths: [
      'M 8 38 L 54 38 L 40 20 L 58 20 L 92 50 L 58 80 L 40 80 L 54 62 L 8 62 Z',
    ],
  },
  {
    id: 'k3-warning-exclam',
    cat: 'k3',
    name: 'Segitiga Peringatan',
    aspect: 1.15,
    paths: [
      'M 50 6 L 95 90 L 5 90 Z',
      'M 50 22 L 80 80 L 20 80 Z',
      'M 45 38 L 55 38 L 53 62 L 47 62 Z',
      circlePath(50, 71, 4.6),
    ],
  },
  {
    id: 'k3-electric-bolt',
    cat: 'k3',
    name: 'Bahaya Listrik',
    aspect: 0.72,
    paths: [
      'M 58 6 L 20 54 L 46 54 L 36 94 L 80 42 L 52 42 Z',
    ],
  },
  {
    id: 'k3-helmet-apd',
    cat: 'k3',
    name: 'Wajib Helm APD',
    aspect: 1.0,
    paths: [
      'M 18 62 C 18 34 32 22 50 22 C 68 22 82 34 82 62 L 90 66 L 90 73 L 10 73 L 10 66 Z',
      'M 45 14 L 55 14 L 57 42 L 43 42 Z',
    ],
  },
  {
    id: 'k3-fire-flame',
    cat: 'k3',
    name: 'Api / Zona APAR',
    aspect: 0.85,
    paths: [
      'M 52 8 C 66 26 78 40 78 60 C 78 78 66 92 50 92 C 32 92 20 78 20 60 C 20 46 28 34 36 26 C 35 38 40 44 44 46 C 42 32 45 18 52 8 Z',
      'M 52 48 C 60 56 64 64 64 72 C 64 80 58 86 50 86 C 42 86 36 80 36 72 C 36 62 44 54 52 48 Z',
    ],
  },
  {
    id: 'k3-hazard-stripe',
    cat: 'k3',
    name: 'Strip Hazard K3',
    aspect: 2.0,
    paths: [
      'M 16 0 L 34 0 L 18 100 L 0 100 Z',
      'M 50 0 L 68 0 L 52 100 L 34 100 Z',
      'M 84 0 L 100 0 L 86 100 L 68 100 Z',
    ],
  },
];

const BY_ID = new Map(ORNAMENTS.map((o) => [o.id, o]));
export const getOrnament = (id) => BY_ID.get(id) || null;

// Tokenizer & tracer for M, L, C, Q, Z SVG commands in normalized 0..100 space
const TOKEN_RE = /[MLCQZ]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

export function parseSvgSubpaths(d) {
  const tokens = String(d || '').match(TOKEN_RE) || [];
  const ops = [];
  let cmd = '';
  let i = 0;
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    const t = tokens[i];
    if (/^[MLCQZ]$/i.test(t)) {
      cmd = t.toUpperCase();
      i++;
      if (cmd === 'Z') { ops.push({ cmd: 'Z' }); continue; }
    }
    if (cmd === 'M' || cmd === 'L') {
      ops.push({ cmd, x: num(), y: num() });
      if (cmd === 'M') cmd = 'L';
    } else if (cmd === 'Q') {
      ops.push({ cmd, x1: num(), y1: num(), x: num(), y: num() });
    } else if (cmd === 'C') {
      ops.push({ cmd, x1: num(), y1: num(), x2: num(), y2: num(), x: num(), y: num() });
    } else {
      i++;
    }
  }
  return ops;
}

export function traceOrnamentCanvas(g, id, w, h) {
  const orn = getOrnament(id);
  if (!orn) return false;
  const sx = w / 100, sy = h / 100;
  const ox = -w / 2, oy = -h / 2;
  g.beginPath();
  for (const d of orn.paths) {
    for (const op of parseSvgSubpaths(d)) {
      if (op.cmd === 'M') g.moveTo(ox + op.x * sx, oy + op.y * sy);
      else if (op.cmd === 'L') g.lineTo(ox + op.x * sx, oy + op.y * sy);
      else if (op.cmd === 'Q') g.quadraticCurveTo(ox + op.x1 * sx, oy + op.y1 * sy, ox + op.x * sx, oy + op.y * sy);
      else if (op.cmd === 'C') g.bezierCurveTo(ox + op.x1 * sx, oy + op.y1 * sy, ox + op.x2 * sx, oy + op.y2 * sy, ox + op.x * sx, oy + op.y * sy);
      else if (op.cmd === 'Z') g.closePath();
    }
  }
  return true;
}

export function scaleOrnamentSvgPaths(id, w, h) {
  const orn = getOrnament(id);
  if (!orn) return [];
  const sx = w / 100, sy = h / 100;
  const ox = -w / 2, oy = -h / 2;
  const px = (v) => (ox + v * sx).toFixed(2);
  const py = (v) => (oy + v * sy).toFixed(2);
  return orn.paths.map((d) => {
    const out = [];
    for (const op of parseSvgSubpaths(d)) {
      if (op.cmd === 'M') out.push(`M ${px(op.x)} ${py(op.y)}`);
      else if (op.cmd === 'L') out.push(`L ${px(op.x)} ${py(op.y)}`);
      else if (op.cmd === 'Q') out.push(`Q ${px(op.x1)} ${py(op.y1)} ${px(op.x)} ${py(op.y)}`);
      else if (op.cmd === 'C') out.push(`C ${px(op.x1)} ${py(op.y1)} ${px(op.x2)} ${py(op.y2)} ${px(op.x)} ${py(op.y)}`);
      else if (op.cmd === 'Z') out.push('Z');
    }
    return out.join(' ');
  });
}
