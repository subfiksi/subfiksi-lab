import * as THREE from 'three';

// Deterministic hash for seamless toroidal texture generation (0..1)
function hash2(x, y, seed = 1) {
  let n = Math.imul(x + seed * 374761393, 668265263) ^ Math.imul(y + seed * 1274126177, 2246822519);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x, y, period, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period, x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period, y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

// Generates a seamless 256x256 texture encoding:
// R = surface bump height, G = micro-albedo grain, B = roughness variation
function makeTexture(kind) {
  const S = 256;
  const data = new Uint8Array(S * S * 4);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      let h = 0.5, grain = 0.5, rough = 0.5;

      if (kind === 'carton') {
        // Fine uncoated cardstock pulp & subtle matte speckle
        const f1 = smoothNoise(u * 32, v * 32, 32, 11);
        const f2 = smoothNoise(u * 96, v * 96, 96, 23);
        const f3 = hash2(x, y, 37);
        h = 0.35 + f1 * 0.25 + f2 * 0.22 + f3 * 0.18;
        grain = 0.40 + f1 * 0.22 + f2 * 0.20 + f3 * 0.18;
        rough = 0.35 + f2 * 0.4 + f3 * 0.25;
      } else if (kind === 'cardboard') {
        // Corrugated kraft flutes + organic paper pulp fibers
        const flute = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 10 + smoothNoise(u * 16, v * 16, 16, 41) * 0.35);
        const pulp = smoothNoise(u * 24, v * 24, 24, 53);
        const fiber = smoothNoise(u * 64, v * 16, 64, 71); // horizontal pulp streaks
        const speck = hash2(x, y, 89);
        h = flute * 0.56 + pulp * 0.22 + fiber * 0.14 + speck * 0.08;
        grain = 0.25 + flute * 0.24 + pulp * 0.25 + fiber * 0.16 + (speck > 0.94 ? -0.18 : speck * 0.10);
        rough = 0.4 + pulp * 0.35 + speck * 0.25;
      } else if (kind === 'fabric') {
        // Woven cotton/jersey cross-hatch weave (warp & weft)
        const freq = 28;
        const cellX = Math.floor(u * freq), cellY = Math.floor(v * freq);
        const lx = (u * freq) % 1, ly = (v * freq) % 1;
        const checker = (cellX + cellY) % 2 === 0;
        const warp = Math.sin(lx * Math.PI);
        const weft = Math.sin(ly * Math.PI);
        const weave = checker ? (warp * 0.72 + weft * 0.28) : (weft * 0.72 + warp * 0.28);
        const slub = smoothNoise(u * 14, v * 14, 14, 103);
        const lint = hash2(x, y, 127);
        h = weave * 0.72 + slub * 0.18 + lint * 0.10;
        grain = 0.35 + weave * 0.35 + slub * 0.18 + lint * 0.12;
        rough = 0.45 + (1 - weave) * 0.35 + lint * 0.20;
      } else if (kind === 'tarpaulin') {
        // PVC coated ripstop tarpaulin: subtle scrim grid + polymer sheen
        const freq = 18;
        const lx = Math.abs(((u * freq) % 1) - 0.5) * 2;
        const ly = Math.abs(((v * freq) % 1) - 0.5) * 2;
        const scrim = Math.max(Math.pow(lx, 6), Math.pow(ly, 6));
        const wave = smoothNoise(u * 12, v * 12, 12, 149);
        const micro = smoothNoise(u * 48, v * 48, 48, 163);
        h = 0.42 + scrim * 0.28 + wave * 0.18 + micro * 0.12;
        grain = 0.46 + scrim * 0.14 + wave * 0.22 + micro * 0.18;
        rough = 0.30 + scrim * 0.25 + micro * 0.20;
      } else if (kind === 'plastic') {
        // Fine matte-pebbled ABS/polypropylene micro-grain
        const p1 = smoothNoise(u * 40, v * 40, 40, 173);
        const p2 = smoothNoise(u * 96, v * 96, 96, 181);
        const speck = hash2(x, y, 191);
        h = 0.40 + p1 * 0.28 + p2 * 0.24 + speck * 0.08;
        grain = 0.45 + p1 * 0.20 + p2 * 0.22 + speck * 0.13;
        rough = 0.32 + p1 * 0.24 + p2 * 0.22;
      } else if (kind === 'wood') {
        // Organic flowing wood grain rings + fine longitudinal pores
        const warp = smoothNoise(u * 6, v * 3, 6, 211) * 1.6 + smoothNoise(u * 18, v * 6, 18, 223) * 0.35;
        const rings = 0.5 + 0.5 * Math.sin((u * 14 + warp) * Math.PI * 2);
        const pore = smoothNoise(u * 48, v * 10, 48, 229);
        h = 0.35 + rings * 0.42 + pore * 0.23;
        grain = 0.28 + rings * 0.44 + pore * 0.28;
        rough = 0.38 + (1 - rings) * 0.32 + pore * 0.20;
      } else if (kind === 'metal') {
        // Brushed aluminum / stainless hairline streaks
        const streak = smoothNoise(u * 8, v * 96, 96, 241);
        const fine = smoothNoise(u * 16, v * 128, 128, 251);
        h = 0.40 + streak * 0.35 + fine * 0.25;
        grain = 0.42 + streak * 0.32 + fine * 0.26;
        rough = 0.25 + streak * 0.35 + fine * 0.20;
      } else if (kind === 'leather') {
        // Pebbled leather cells & organic creases
        const n1 = smoothNoise(u * 26, v * 26, 26, 263);
        const n2 = smoothNoise(u * 52, v * 52, 52, 271);
        const cell = Math.pow(n1, 0.75) * 0.7 + n2 * 0.3;
        h = 0.28 + cell * 0.62;
        grain = 0.34 + cell * 0.52;
        rough = 0.35 + (1 - cell) * 0.45;
      } else if (kind === 'canvas') {
        // Coarse heavy duck canvas basketweave
        const freq = 14;
        const cellX = Math.floor(u * freq), cellY = Math.floor(v * freq);
        const lx = (u * freq) % 1, ly = (v * freq) % 1;
        const checker = (cellX + cellY) % 2 === 0;
        const warp = Math.sin(lx * Math.PI), weft = Math.sin(ly * Math.PI);
        const weave = checker ? (warp * 0.8 + weft * 0.2) : (weft * 0.8 + warp * 0.2);
        const fuzz = smoothNoise(u * 36, v * 36, 36, 281);
        h = weave * 0.78 + fuzz * 0.22;
        grain = 0.30 + weave * 0.44 + fuzz * 0.20;
        rough = 0.52 + (1 - weave) * 0.32 + fuzz * 0.14;
      } else if (kind === 'ribbed') {
        // Vertical ribbed knit / pique ridges
        const rib = 0.5 + 0.5 * Math.cos(u * Math.PI * 2 * 22);
        const stitch = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 36 + (rib - 0.5) * 1.1);
        const slub = smoothNoise(u * 20, v * 20, 20, 293);
        h = rib * 0.62 + stitch * 0.26 + slub * 0.12;
        grain = 0.34 + rib * 0.34 + stitch * 0.22 + slub * 0.10;
        rough = 0.48 + (1 - rib) * 0.32 + slub * 0.16;
      } else if (kind === 'sandstone') {
        // Mineral ceramic & matte speckled stoneware
        const n1 = smoothNoise(u * 18, v * 18, 18, 307);
        const n2 = smoothNoise(u * 48, v * 48, 48, 313);
        const grit = hash2(x, y, 331);
        const speck = grit > 0.955 ? 0.12 : (grit < 0.03 ? 0.88 : 0.5);
        h = 0.32 + n1 * 0.28 + n2 * 0.22 + (grit - 0.5) * 0.18;
        grain = 0.36 + n1 * 0.24 + n2 * 0.18 + (speck - 0.5) * 0.36;
        rough = 0.50 + n2 * 0.30 + grit * 0.18;
      } else if (kind === 'carbon') {
        // 2x2 diagonal twill carbon-fiber weave
        const freq = 20;
        const gx = Math.floor(u * freq), gy = Math.floor(v * freq);
        const phase = (gx + gy) % 4;
        const isWarp = phase < 2;
        const lx = (u * freq) % 1, ly = (v * freq) % 1;
        const strand = isWarp ? Math.sin(lx * Math.PI) : Math.sin(ly * Math.PI);
        const micro = smoothNoise(u * 64, v * 64, 64, 347);
        h = 0.30 + strand * 0.58 + micro * 0.12;
        grain = 0.26 + (isWarp ? 0.22 : 0.08) + strand * 0.34 + micro * 0.08;
        rough = 0.22 + (isWarp ? 0.10 : 0.28) + (1 - strand) * 0.24;
      } else if (kind === 'linen') {
        // Crisp bookbinding / rigid-box linen emboss crosshatch
        const f = 32;
        const wx = Math.pow(Math.sin(u * Math.PI * 2 * f) * 0.5 + 0.5, 0.7);
        const wy = Math.pow(Math.sin(v * Math.PI * 2 * f) * 0.5 + 0.5, 0.7);
        const cross = 0.5 * (wx + wy);
        const pulp = smoothNoise(u * 28, v * 28, 28, 359);
        h = cross * 0.72 + pulp * 0.28;
        grain = 0.38 + cross * 0.38 + pulp * 0.24;
        rough = 0.42 + (1 - cross) * 0.34 + pulp * 0.20;
      } else if (kind === 'hammered') {
        // Hand-hammered metal dimples using periodic low-frequency interference + cellular ridge
        const d1 = smoothNoise(u * 10, v * 10, 10, 373);
        const d2 = smoothNoise(u * 10 + 0.5, v * 10 + 0.5, 10, 383);
        const ridge = Math.abs(d1 - 0.5) * 2 * 0.65 + Math.abs(d2 - 0.5) * 2 * 0.35;
        const micro = smoothNoise(u * 40, v * 40, 40, 397);
        h = 0.25 + ridge * 0.62 + micro * 0.13;
        grain = 0.36 + ridge * 0.42 + micro * 0.22;
        rough = 0.20 + (1 - ridge) * 0.32 + micro * 0.18;
      }

      const idx = (y * S + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(h * 255)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(grain * 255)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(rough * 255)));
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const cache = new Map();
export function getSurfaceTexture(kind) {
  if (!kind || kind === 'none') return null;
  if (!cache.has(kind)) cache.set(kind, makeTexture(kind));
  return cache.get(kind);
}
