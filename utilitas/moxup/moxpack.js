// MOXPACK codec & validator (.moxpack = ZIP: manifest.json + models/*.glb + previews + LICENSE)
// Pure ES module, zero dependencies, works in browser (modern) and Node.js.
//
// Spec: MOXPACK_SPEC.md

import { crc32, buildZip } from './zipBuilder.js';

export const MOXPACK_FORMAT = 'moxpack';
export const MOXPACK_FORMAT_VERSION = 1;

export const MOXPACK_LIMITS = Object.freeze({
  totalBytes: 250 * 1024 * 1024,
  glbBytes: 200 * 1024 * 1024,
  previewBytes: 8 * 1024 * 1024,
  manifestBytes: 512 * 1024,
  textBytes: 1024 * 1024,
  models: 100,
  previews: 200,
});

const ALLOWED_CATS = new Set(['drink', 'box', 'booth', 'k3', 'apparel', 'custom']);
const ALLOWED_MODES = new Set(['cyl', 'top', 'uv']);
const ALLOWED_TOP_FILES = new Set(['manifest.json', 'LICENSE.txt', 'README.txt']);
const ROOT_FILE_MAX = {
  'manifest.json': MOXPACK_LIMITS.manifestBytes,
  'LICENSE.txt': MOXPACK_LIMITS.textBytes,
  'README.txt': MOXPACK_LIMITS.textBytes,
};

const ID_RE = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const MODEL_FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.glb$/;
const PREVIEW_FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.(?:png|jpe?g|webp)$/i;
const SHA256_RE = /^[a-f0-9]{64}$/i;

export class MoxpackError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'MoxpackError';
    this.code = code;
    this.details = details || null;
  }
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

function toUint8(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (typeof data === 'string') return textEncoder.encode(data);
  throw new MoxpackError('INVALID_DATA', 'Data harus berupa Uint8Array/ArrayBuffer/string.');
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

// ---------------------------------------------------------------------------
// Path & format rules
// ---------------------------------------------------------------------------

export function isValidPackPath(path) {
  if (typeof path !== 'string' || !path || path.length > 120) return false;
  if (path.includes('\\') || path.startsWith('/') || path.includes('//')) return false;
  if (/[\u0000-\u001f]/.test(path)) return false;

  const parts = path.split('/');
  if (parts.some((p) => !p || p === '.' || p === '..')) return false;

  if (parts.length === 1) return ALLOWED_TOP_FILES.has(parts[0]);
  if (parts.length === 2) {
    if (parts[0] === 'models') return MODEL_FILE_RE.test(parts[1]);
    if (parts[0] === 'previews') return PREVIEW_FILE_RE.test(parts[1]);
  }
  return false;
}

function entryLimitForPath(path) {
  if (path === 'manifest.json') return MOXPACK_LIMITS.manifestBytes;
  if (path === 'LICENSE.txt' || path === 'README.txt') return MOXPACK_LIMITS.textBytes;
  if (path.startsWith('models/')) return MOXPACK_LIMITS.glbBytes;
  if (path.startsWith('previews/')) return MOXPACK_LIMITS.previewBytes;
  return 0;
}

function validateGlbBytes(bytes) {
  if (!bytes || bytes.length < 12) return 'File GLB terlalu kecil/kosong.';
  if (bytes[0] !== 0x67 || bytes[1] !== 0x6c || bytes[2] !== 0x54 || bytes[3] !== 0x46) {
    return 'Bukan file GLB yang valid (magic "glTF" tidak ditemukan).';
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = dv.getUint32(4, true);
  if (version !== 2) return `Versi glTF tidak didukung (${version}); gunakan glTF 2.0 (.glb).`;
  const declaredLength = dv.getUint32(8, true);
  if (declaredLength !== bytes.length) {
    return `Panjang GLB tidak cocok dengan header (${declaredLength} vs ${bytes.length}).`;
  }
  return null;
}

function validateImageBytes(path, bytes) {
  if (!bytes || bytes.length < 12) return `Preview "${path}" kosong/terlalu kecil.`;
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  const lower = path.toLowerCase();
  if (lower.endsWith('.png') && !isPng) return `Preview "${path}" bukan PNG yang valid.`;
  if ((lower.endsWith('.jpg') || lower.endsWith('.jpeg')) && !isJpg) return `Preview "${path}" bukan JPEG yang valid.`;
  if (lower.endsWith('.webp') && !isWebp) return `Preview "${path}" bukan WebP yang valid.`;
  return null;
}

export async function sha256Hex(bytes) {
  const data = toUint8(bytes);
  if (globalThis.crypto && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return null;
}

// ---------------------------------------------------------------------------
// Manifest validation
// ---------------------------------------------------------------------------

export function validateManifest(manifest) {
  const errors = [];
  const warnings = [];
  const fail = (msg) => errors.push(msg);

  if (!isPlainObject(manifest)) {
    return { ok: false, errors: ['manifest.json harus berupa objek JSON.'], warnings };
  }

  if (manifest.format !== MOXPACK_FORMAT) fail(`manifest.format harus "${MOXPACK_FORMAT}".`);
  if (manifest.formatVersion !== MOXPACK_FORMAT_VERSION) {
    fail(`manifest.formatVersion harus ${MOXPACK_FORMAT_VERSION} (diterima: ${JSON.stringify(manifest.formatVersion)}).`);
  }

  if (typeof manifest.id !== 'string' || !ID_RE.test(manifest.id)) {
    fail('manifest.id tidak valid (3–64 karakter: a-z, 0-9, titik, garis bawah, strip).');
  }
  if (typeof manifest.name !== 'string' || !manifest.name.trim() || manifest.name.length > 80) {
    fail('manifest.name wajib diisi (maks. 80 karakter).');
  }
  if (typeof manifest.version !== 'string' || !SEMVER_RE.test(manifest.version)) {
    fail('manifest.version harus semver (contoh: 1.0.0).');
  }
  if (typeof manifest.publisher !== 'string' || !manifest.publisher.trim()) {
    fail('manifest.publisher wajib diisi.');
  }
  if (manifest.author !== undefined && typeof manifest.author !== 'string') {
    fail('manifest.author harus berupa string.');
  }
  if (manifest.description !== undefined && typeof manifest.description !== 'string') {
    fail('manifest.description harus berupa string.');
  }
  if (manifest.createdAt !== undefined && (typeof manifest.createdAt !== 'string' || isNaN(Date.parse(manifest.createdAt)))) {
    fail('manifest.createdAt harus tanggal ISO-8601 yang valid.');
  }
  if (manifest.minAppVersion !== undefined && (typeof manifest.minAppVersion !== 'string' || !SEMVER_RE.test(manifest.minAppVersion))) {
    fail('manifest.minAppVersion harus semver (contoh: 1.0.0).');
  }

  if (manifest.cover !== undefined) {
    if (typeof manifest.cover !== 'string' || !/^previews\/[^/]+$/.test(manifest.cover) || !isValidPackPath(manifest.cover)) {
      fail('manifest.cover harus path previews/<file> yang valid.');
    }
  }

  // License
  if (!isPlainObject(manifest.license)) {
    fail('manifest.license wajib berupa objek.');
  } else {
    if (typeof manifest.license.type !== 'string' || !manifest.license.type.trim()) {
      fail('manifest.license.type wajib diisi.');
    }
    if (typeof manifest.license.summary !== 'string' || !manifest.license.summary.trim()) {
      fail('manifest.license.summary wajib diisi.');
    }
    if (manifest.license.file !== undefined && manifest.license.file !== 'LICENSE.txt') {
      fail('manifest.license.file saat ini hanya boleh "LICENSE.txt".');
    }
  }

  // Models
  if (!Array.isArray(manifest.models) || manifest.models.length === 0) {
    fail('manifest.models wajib berupa array dan minimal berisi 1 model.');
  } else if (manifest.models.length > MOXPACK_LIMITS.models) {
    fail(`Jumlah model melebihi batas (${MOXPACK_LIMITS.models}).`);
  } else {
    const seenIds = new Set();
    const seenFiles = new Set();
    const knownFields = new Set([
      'id', 'name', 'cat', 'file', 'preview', 'mode', 'realCm', 'widthCm', 'finish', 'texture',
      'twoTone', 'keepUvY', 'parts', 'zones', 'shape', 'box', 'container', 'banner', 'k3',
      'safe', 'places', 'view', 'credit', 'sha256', 'tags',
    ]);

    manifest.models.forEach((m, i) => {
      const tag = `models[${i}]${m && m.id ? ` (${m.id})` : ''}`;
      if (!isPlainObject(m)) {
        fail(`${tag}: harus berupa objek.`);
        return;
      }
      if (typeof m.id !== 'string' || !ID_RE.test(m.id)) {
        fail(`${tag}: id tidak valid (3–64 karakter: a-z, 0-9, titik, garis bawah, strip).`);
      } else if (seenIds.has(m.id)) {
        fail(`${tag}: id duplikat.`);
      } else {
        seenIds.add(m.id);
      }

      if (typeof m.name !== 'string' || !m.name.trim() || m.name.length > 60) {
        fail(`${tag}: name wajib diisi (maks. 60 karakter).`);
      }
      if (typeof m.cat !== 'string' || !ALLOWED_CATS.has(m.cat)) {
        fail(`${tag}: cat harus salah satu dari: ${[...ALLOWED_CATS].join(', ')}.`);
      }
      if (typeof m.file !== 'string' || !/^models\/[^/]+\.glb$/.test(m.file) || !isValidPackPath(m.file)) {
        fail(`${tag}: file harus "models/<nama>.glb" yang valid (tanpa subfolder, a-z/A-Z/0-9/._-).`);
      } else if (seenFiles.has(m.file.toLowerCase())) {
        fail(`${tag}: file "${m.file}" sudah dipakai model lain.`);
      } else {
        seenFiles.add(m.file.toLowerCase());
      }

      if (m.preview !== undefined) {
        if (typeof m.preview !== 'string' || !/^previews\/[^/]+$/.test(m.preview) || !isValidPackPath(m.preview)) {
          fail(`${tag}: preview harus path previews/<file> (png/jpg/jpeg/webp).`);
        }
      }

      if (typeof m.mode !== 'string' || !ALLOWED_MODES.has(m.mode)) {
        fail(`${tag}: mode harus "cyl", "top", atau "uv".`);
      }
      if (!isFiniteNumber(m.realCm) || m.realCm <= 0 || m.realCm > 500) {
        fail(`${tag}: realCm harus angka > 0 dan ≤ 500.`);
      }
      if (m.widthCm !== undefined && (!isFiniteNumber(m.widthCm) || m.widthCm <= 0 || m.widthCm > 2000)) {
        fail(`${tag}: widthCm harus angka > 0 dan ≤ 2000.`);
      }
      if (typeof m.credit !== 'string' || !m.credit.trim()) {
        fail(`${tag}: credit wajib diisi.`);
      }
      if (m.finish !== undefined && typeof m.finish !== 'string') fail(`${tag}: finish harus string.`);
      if (m.texture !== undefined && typeof m.texture !== 'string') fail(`${tag}: texture harus string.`);
      if (m.twoTone !== undefined && typeof m.twoTone !== 'boolean') fail(`${tag}: twoTone harus boolean.`);
      if (m.keepUvY !== undefined && typeof m.keepUvY !== 'boolean') fail(`${tag}: keepUvY harus boolean.`);
      if (m.custom !== undefined) fail(`${tag}: field "custom" tidak boleh ada di pack.`);
      if (m.packId !== undefined) fail(`${tag}: field "packId" dicadangkan untuk aplikasi.`);
      if (m.sha256 !== undefined && (typeof m.sha256 !== 'string' || !SHA256_RE.test(m.sha256))) {
        fail(`${tag}: sha256 harus 64 karakter heksadesimal.`);
      }
      if (m.tags !== undefined && (!Array.isArray(m.tags) || m.tags.some((x) => typeof x !== 'string'))) {
        fail(`${tag}: tags harus array string.`);
      }

      // Optional structured fields (shallow sanity check; Moxup handles deeper validation at runtime)
      ['parts', 'zones', 'shape', 'box', 'container', 'banner', 'k3'].forEach((field) => {
        if (m[field] !== undefined && !isPlainObject(m[field])) {
          fail(`${tag}: ${field} harus berupa objek.`);
        }
      });

      if (m.safe !== undefined) {
        if (!isPlainObject(m.safe)) {
          fail(`${tag}: safe harus berupa objek.`);
        } else {
          ['x', 'y', 'w', 'h'].forEach((k) => {
            if (!isFiniteNumber(m.safe[k]) || m.safe[k] < 0 || m.safe[k] > 1) {
              fail(`${tag}: safe.${k} harus angka 0–1.`);
            }
          });
          ['y0', 'y1'].forEach((k) => {
            if (m.safe[k] !== undefined && (!isFiniteNumber(m.safe[k]) || m.safe[k] < 0 || m.safe[k] > 1)) {
              fail(`${tag}: safe.${k} harus angka 0–1.`);
            }
          });
        }
      }

      if (m.places !== undefined) {
        if (!Array.isArray(m.places)) {
          fail(`${tag}: places harus array.`);
        } else {
          m.places.forEach((p, pi) => {
            if (!isPlainObject(p)) {
              fail(`${tag}: places[${pi}] harus objek.`);
              return;
            }
            if (typeof p.label !== 'string' || !p.label.trim()) fail(`${tag}: places[${pi}].label wajib string.`);
            ['x', 'y', 'az', 'el'].forEach((k) => {
              if (!isFiniteNumber(p[k])) fail(`${tag}: places[${pi}].${k} harus angka.`);
            });
          });
        }
      }

      if (m.view !== undefined) {
        if (!Array.isArray(m.view) || m.view.length !== 2 || !m.view.every(isFiniteNumber)) {
          fail(`${tag}: view harus array dua angka [az, el].`);
        }
      }

      Object.keys(m).forEach((k) => {
        if (!knownFields.has(k)) warnings.push(`${tag}: field tidak dikenal "${k}" diabaikan.`);
      });
    });
  }

  return { ok: errors.length === 0, errors, warnings };
}

// ---------------------------------------------------------------------------
// File map validation
// ---------------------------------------------------------------------------

function normalizeFileMap(files) {
  const map = new Map();
  if (files instanceof Map) {
    files.forEach((v, k) => map.set(String(k), toUint8(v)));
  } else if (isPlainObject(files)) {
    Object.keys(files).forEach((k) => map.set(String(k), toUint8(files[k])));
  } else {
    throw new MoxpackError('INVALID_FILES', 'Daftar file pack tidak valid.');
  }
  return map;
}

function validateFileSet(manifest, fileMap, options = {}) {
  const errors = [];
  const warnings = [];
  const fail = (msg) => errors.push(msg);

  if (!fileMap.has('LICENSE.txt')) fail('File LICENSE.txt wajib ada di dalam pack.');
  if (fileMap.has('manifest.json')) fail('manifest.json tidak boleh disertakan di daftar aset.');

  const seenLower = new Map();
  let totalBytes = 0;
  let previewCount = 0;

  for (const [path, bytes] of fileMap.entries()) {
    if (!isValidPackPath(path) || path === 'manifest.json') {
      fail(`Path tidak diizinkan: "${path}".`);
      continue;
    }
    const lower = path.toLowerCase();
    if (seenLower.has(lower)) {
      fail(`Path duplikat (case-insensitive): "${path}" dan "${seenLower.get(lower)}".`);
    } else {
      seenLower.set(lower, path);
    }

    if (!bytes || bytes.length === 0) {
      fail(`File "${path}" kosong.`);
      continue;
    }
    const limit = entryLimitForPath(path);
    if (bytes.length > limit) {
      fail(`File "${path}" melebihi batas ukuran (${bytes.length} > ${limit} byte).`);
    }
    totalBytes += bytes.length;
    if (path.startsWith('previews/')) previewCount++;

    if (path.startsWith('models/')) {
      const glbErr = validateGlbBytes(bytes);
      if (glbErr) fail(`"${path}": ${glbErr}`);
    } else if (path.startsWith('previews/')) {
      const imgErr = validateImageBytes(path, bytes);
      if (imgErr) fail(imgErr);
    }
  }

  if (previewCount > MOXPACK_LIMITS.previews) {
    fail(`Jumlah preview melebihi batas (${MOXPACK_LIMITS.previews}).`);
  }
  if (totalBytes > MOXPACK_LIMITS.totalBytes) {
    fail(`Total ukuran aset melebihi batas (${totalBytes} > ${MOXPACK_LIMITS.totalBytes} byte).`);
  }

  if (isPlainObject(manifest) && Array.isArray(manifest.models)) {
    manifest.models.forEach((m, i) => {
      if (!isPlainObject(m) || typeof m.file !== 'string') return;
      if (!fileMap.has(m.file)) {
        fail(`models[${i}] (${m.id || '?'}): file "${m.file}" tidak ditemukan di pack.`);
      } else {
        const bytes = fileMap.get(m.file);
        if (m.sha256) {
          // SHA-256 verification is async; handled separately in readMoxpack().
        } else if (bytes && !validateGlbBytes(bytes)) {
          // magic already checked above
        }
      }
      if (typeof m.preview === 'string' && !fileMap.has(m.preview)) {
        fail(`models[${i}] (${m.id || '?'}): preview "${m.preview}" tidak ditemukan di pack.`);
      }
    });
    if (typeof manifest.cover === 'string' && !fileMap.has(manifest.cover)) {
      fail(`manifest.cover "${manifest.cover}" tidak ditemukan di pack.`);
    }

    // Warn unreferenced assets
    const referenced = new Set(['LICENSE.txt', 'README.txt']);
    manifest.models.forEach((m) => {
      if (isPlainObject(m)) {
        if (typeof m.file === 'string') referenced.add(m.file);
        if (typeof m.preview === 'string') referenced.add(m.preview);
      }
    });
    if (typeof manifest.cover === 'string') referenced.add(manifest.cover);
    for (const path of fileMap.keys()) {
      if (isValidPackPath(path) && !referenced.has(path)) {
        warnings.push(`Aset tidak dirujuk manifest: "${path}".`);
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings, totalBytes };
}

// ---------------------------------------------------------------------------
// ZIP reader (STORE + DEFLATE) with CRC-32 verification
// ---------------------------------------------------------------------------

async function inflateRaw(compressed) {
  if (typeof DecompressionStream !== 'function') {
    throw new MoxpackError('ZIP_DEFLATE_UNSUPPORTED', 'ZIP terkompresi (DEFLATE) tidak didukung di lingkungan ini. Gunakan ZIP STORE.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([compressed]).stream().pipeThrough(ds);
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

function readZipDirectory(bytes) {
  const u8 = toUint8(bytes);
  if (u8.length < 22) throw new MoxpackError('ZIP_INVALID', 'Arsip terlalu kecil untuk menjadi ZIP.');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

  let eocd = -1;
  const minPos = Math.max(0, u8.length - 65557);
  for (let i = u8.length - 22; i >= minPos; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new MoxpackError('ZIP_INVALID', 'Struktur ZIP tidak valid (EOCD tidak ditemukan).');

  const diskNo = dv.getUint16(eocd + 4, true);
  const cdDisk = dv.getUint16(eocd + 6, true);
  const entryCount = dv.getUint16(eocd + 10, true);
  const cdSize = dv.getUint32(eocd + 12, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  if (diskNo !== 0 || cdDisk !== 0) throw new MoxpackError('ZIP_UNSUPPORTED', 'ZIP multi-disk tidak didukung.');
  if (entryCount === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    throw new MoxpackError('ZIP_UNSUPPORTED', 'ZIP64 tidak didukung.');
  }
  if (cdOffset + cdSize > u8.length) throw new MoxpackError('ZIP_INVALID', 'Central directory berada di luar arsip.');

  const entries = [];
  let pos = cdOffset;
  for (let i = 0; i < entryCount; i++) {
    if (pos + 46 > u8.length || dv.getUint32(pos, true) !== 0x02014b50) {
      throw new MoxpackError('ZIP_INVALID', 'Central directory rusak.');
    }
    const flags = dv.getUint16(pos + 8, true);
    const method = dv.getUint16(pos + 10, true);
    const crc = dv.getUint32(pos + 16, true);
    const compressedSize = dv.getUint32(pos + 20, true);
    const size = dv.getUint32(pos + 24, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commentLen = dv.getUint16(pos + 32, true);
    const localOffset = dv.getUint32(pos + 42, true);
    if (pos + 46 + nameLen > u8.length) throw new MoxpackError('ZIP_INVALID', 'Nama entri ZIP rusak.');
    const name = textDecoder.decode(u8.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (flags & 0x0001) throw new MoxpackError('ZIP_ENCRYPTED', `Entri "${name}" terenkripsi; tidak didukung.`);
    if (name.endsWith('/')) continue; // folder entry
    if (method !== 0 && method !== 8) throw new MoxpackError('ZIP_METHOD', `Metode kompresi tidak didukung untuk "${name}" (${method}).`);
    entries.push({ name, method, crc, compressedSize, size, localOffset });
  }
  return { u8, entries };
}

async function extractZipEntry(zip, entry) {
  const { u8 } = zip;
  const off = entry.localOffset;
  if (off + 30 > u8.length) throw new MoxpackError('ZIP_INVALID', `Local header rusak untuk "${entry.name}".`);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(off, true) !== 0x04034b50) {
    throw new MoxpackError('ZIP_INVALID', `Local header tidak valid untuk "${entry.name}".`);
  }
  const nameLen = dv.getUint16(off + 26, true);
  const extraLen = dv.getUint16(off + 28, true);
  const start = off + 30 + nameLen + extraLen;
  const end = start + entry.compressedSize;
  if (end > u8.length) throw new MoxpackError('ZIP_INVALID', `Data terpotong untuk "${entry.name}".`);

  const compressed = u8.subarray(start, end);
  let data;
  if (entry.method === 0) {
    data = new Uint8Array(compressed);
  } else {
    data = await inflateRaw(compressed);
  }
  if (data.length !== entry.size) {
    throw new MoxpackError('ZIP_INVALID', `Ukuran hasil dekompresi tidak cocok untuk "${entry.name}" (${data.length} vs ${entry.size}).`);
  }
  if (crc32(data) !== entry.crc) {
    throw new MoxpackError('ZIP_CRC', `CRC-32 tidak cocok untuk "${entry.name}" (file rusak/dimanipulasi).`);
  }
  return data;
}

// ---------------------------------------------------------------------------
// MOXPACK reading / validation
// ---------------------------------------------------------------------------

async function inspectMoxpack(bytes, options = {}) {
  const errors = [];
  const warnings = [];
  let zip;
  try {
    zip = readZipDirectory(bytes);
  } catch (err) {
    return { ok: false, errors: [err.message], warnings, manifest: null, files: null };
  }

  const files = new Map();
  const seenLower = new Set();
  let manifestRaw = null;
  let totalDeclared = 0;

  for (const entry of zip.entries) {
    // Kompatibilitas arsip Windows: normalisasi pemisah path '\' menjadi '/'
    const entryName = entry.name.replace(/\\/g, '/');
    if (!isValidPackPath(entryName)) {
      errors.push(`Path tidak diizinkan di dalam pack: "${entry.name}".`);
      continue;
    }
    const lower = entryName.toLowerCase();
    if (seenLower.has(lower)) {
      errors.push(`Path duplikat (case-insensitive) di dalam ZIP: "${entry.name}".`);
      continue;
    }
    seenLower.add(lower);

    const limit = entryLimitForPath(entryName);
    if (entry.size > limit) {
      errors.push(`File "${entryName}" melebihi batas ukuran (${entry.size} > ${limit} byte).`);
      continue;
    }
    totalDeclared += entry.size;
    if (totalDeclared > MOXPACK_LIMITS.totalBytes) {
      errors.push('Total ukuran deklarasi file melebihi batas pack.');
      break;
    }

    let data;
    try {
      data = await extractZipEntry(zip, entry);
    } catch (err) {
      errors.push(err.message);
      continue;
    }
    if (entryName === 'manifest.json') manifestRaw = data;
    else files.set(entryName, data);
  }

  if (errors.length) {
    return { ok: false, errors, warnings, manifest: null, files: null };
  }

  if (!manifestRaw) {
    errors.push('manifest.json tidak ditemukan di dalam pack.');
    return { ok: false, errors, warnings, manifest: null, files: null };
  }

  let manifest;
  try {
    manifest = JSON.parse(textDecoder.decode(manifestRaw).replace(/^\uFEFF/, ''));
  } catch (err) {
    errors.push('manifest.json bukan JSON yang valid.');
    return { ok: false, errors, warnings, manifest: null, files: null };
  }

  const mRes = validateManifest(manifest);
  errors.push(...mRes.errors);
  warnings.push(...mRes.warnings);

  const fRes = validateFileSet(manifest, files);
  errors.push(...fRes.errors);
  warnings.push(...fRes.warnings);

  // SHA-256 verification (optional but enforced when provided)
  if (errors.length === 0 && isPlainObject(manifest) && Array.isArray(manifest.models)) {
    for (const m of manifest.models) {
      if (!m || typeof m.sha256 !== 'string') continue;
      const bytesForHash = files.get(m.file);
      if (!bytesForHash) continue;
      const actual = await sha256Hex(bytesForHash);
      if (actual === null) {
        warnings.push(`Verifikasi sha256 untuk "${m.file}" dilewati (Web Crypto tidak tersedia).`);
      } else if (actual.toLowerCase() !== m.sha256.toLowerCase()) {
        errors.push(`sha256 tidak cocok untuk "${m.file}".`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    manifest,
    files,
    stats: {
      totalBytes: Array.from(files.values()).reduce((sum, b) => sum + b.length, 0) + manifestRaw.length,
      modelCount: Array.isArray(manifest && manifest.models) ? manifest.models.length : 0,
      assetCount: files.size,
    },
  };
}

// Validasi tanpa melempar error (mengembalikan daftar error).
export async function validateMoxpack(bytes, options = {}) {
  const res = await inspectMoxpack(bytes, options);
  return {
    ok: res.ok,
    errors: res.errors,
    warnings: res.warnings,
    manifest: res.manifest || null,
    stats: res.stats || null,
  };
}

// Baca + validasi; melempar MoxpackError bila tidak valid.
export async function parseMoxpack(bytes, options = {}) {
  const res = await inspectMoxpack(bytes, options);
  if (!res.ok) {
    throw new MoxpackError('PACK_INVALID', res.errors.join(' '), {
      errors: res.errors,
      warnings: res.warnings,
    });
  }
  return {
    manifest: res.manifest,
    files: res.files,
    warnings: res.warnings,
    stats: res.stats,
  };
}

// ---------------------------------------------------------------------------
// MOXPACK writer (ZIP STORE deterministik)
// ---------------------------------------------------------------------------

export function buildMoxpackBytes(manifest, files) {
  const fileMap = normalizeFileMap(files);
  if (fileMap.has('manifest.json')) {
    throw new MoxpackError('RESERVED_PATH', 'manifest.json dibuat otomatis; jangan masukkan ke daftar file.');
  }

  const mRes = validateManifest(manifest);
  if (!mRes.ok) {
    throw new MoxpackError('MANIFEST_INVALID', mRes.errors.join(' '), { errors: mRes.errors, warnings: mRes.warnings });
  }
  const fRes = validateFileSet(manifest, fileMap);
  if (!fRes.ok) {
    throw new MoxpackError('FILES_INVALID', fRes.errors.join(' '), { errors: fRes.errors, warnings: fRes.warnings });
  }

  const manifestBytes = textEncoder.encode(JSON.stringify(manifest, null, 2) + '\n');
  if (manifestBytes.length > MOXPACK_LIMITS.manifestBytes) {
    throw new MoxpackError('MANIFEST_TOO_LARGE', 'manifest.json melebihi batas ukuran.');
  }
  if (fRes.totalBytes + manifestBytes.length > MOXPACK_LIMITS.totalBytes) {
    throw new MoxpackError('PACK_TOO_LARGE', 'Total ukuran pack melebihi batas.');
  }

  const order = (name) => {
    if (name === 'manifest.json') return [0, name];
    if (name === 'LICENSE.txt') return [1, name];
    if (name === 'README.txt') return [2, name];
    if (name.startsWith('models/')) return [3, name];
    return [4, name];
  };
  const names = [...fileMap.keys()].sort((a, b) => {
    const oa = order(a), ob = order(b);
    return oa[0] - ob[0] || oa[1].localeCompare(ob[1]);
  });

  const entries = [{ name: 'manifest.json', data: manifestBytes }];
  for (const name of names) {
    entries.push({ name, data: fileMap.get(name) });
  }
  return buildZip(entries);
}

export function buildMoxpackBlob(manifest, files, blobOptions = {}) {
  const bytes = buildMoxpackBytes(manifest, files);
  if (typeof Blob === 'undefined') return bytes;
  return new Blob([bytes], { type: blobOptions.type || 'application/zip' });
}

// Helper utilitas untuk penulis pack
export function collectUnreferencedFiles(manifest, files) {
  const map = normalizeFileMap(files);
  const referenced = new Set(['LICENSE.txt', 'README.txt']);
  if (isPlainObject(manifest) && Array.isArray(manifest.models)) {
    manifest.models.forEach((m) => {
      if (isPlainObject(m)) {
        if (typeof m.file === 'string') referenced.add(m.file);
        if (typeof m.preview === 'string') referenced.add(m.preview);
      }
    });
  }
  if (isPlainObject(manifest) && typeof manifest.cover === 'string') referenced.add(manifest.cover);
  return [...map.keys()].filter((p) => !referenced.has(p));
}

export { readZipDirectory as _readZipDirectory, extractZipEntry as _extractZipEntry };
