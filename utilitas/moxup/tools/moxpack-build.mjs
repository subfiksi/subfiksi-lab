#!/usr/bin/env node
// moxpack-build.mjs — Authoring tool: bungkus folder pack menjadi file .moxpack
//
// Pemakaian:
//   node tools/moxpack-build.mjs <folder-pack> [--out <file.moxpack>] [--hash] [--check]
//
// Struktur folder sumber:
//   manifest.json, LICENSE.txt, (opsional README.txt),
//   models/*.glb, previews/*.png|jpg|jpeg|webp
//
// --hash   menghitung & mengisi sha256 tiap model GLB (di memori; manifest sumber tidak diubah)
// --check  hanya validasi, tidak menulis file .moxpack
// --out    path file keluaran (default: <id>-v<version>.moxpack di folder kerja)

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createHash } from 'node:crypto';
import {
  buildMoxpackBytes,
  validateMoxpack,
  validateManifest,
  MoxpackError,
  MOXPACK_LIMITS,
} from '../moxpack.js';

const USAGE = `MOXPACK builder

Pemakaian:
  node tools/moxpack-build.mjs <folder-pack> [--out <file.moxpack>] [--hash] [--check]

Opsi:
  --out <file>   Nama file .moxpack keluaran
  --hash         Isi otomatis sha256 setiap file models/*.glb di manifest
  --check        Validasi saja tanpa menulis file
  --help         Tampilkan bantuan ini
`;

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

async function fileExists(p) {
  try {
    const st = await fs.stat(p);
    return st.isFile();
  } catch {
    return false;
  }
}

async function readAllowedDir(dir, expectedExts, warnings, label) {
  const out = [];
  try {
    const st = await fs.stat(dir);
    if (!st.isDirectory()) {
      warnings.push(`${label}: "${dir}" bukan folder; diabaikan.`);
      return out;
    }
  } catch {
    return out;
  }
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.name.startsWith('.')) continue;
    if (!ent.isFile()) {
      warnings.push(`${label}: abaikan "${ent.name}" (bukan file; subfolder tidak didukung).`);
      continue;
    }
    const ext = path.extname(ent.name).toLowerCase();
    if (expectedExts.length && !expectedExts.includes(ext)) {
      warnings.push(`${label}: abaikan "${ent.name}" (ekstensi ${ext || 'tanpa ekstensi'} tidak diizinkan).`);
      continue;
    }
    out.push(ent.name);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    console.log(USAGE);
    return;
  }

  let srcDir = null;
  let outFile = null;
  let doHash = false;
  let checkOnly = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--hash') doHash = true;
    else if (a === '--check') checkOnly = true;
    else if (a === '--out') {
      i++;
      if (i >= args.length) throw new Error('--out membutuhkan path file.');
      outFile = args[i];
    } else if (a.startsWith('--')) {
      throw new Error(`Opsi tidak dikenal: ${a}`);
    } else if (!srcDir) {
      srcDir = a;
    } else {
      throw new Error(`Argumen berlebih: ${a}`);
    }
  }

  if (!srcDir) throw new Error('Folder pack belum diberikan.');

  const warnings = [];
  const manifestPath = path.join(srcDir, 'manifest.json');
  if (!(await fileExists(manifestPath))) {
    throw new Error(`manifest.json tidak ditemukan di: ${srcDir}`);
  }

  let manifest;
  try {
    const manifestText = (await fs.readFile(manifestPath, 'utf8')).replace(/^\uFEFF/, '');
    manifest = JSON.parse(manifestText);
  } catch (err) {
    throw new Error(`manifest.json bukan JSON yang valid: ${err.message}`);
  }

  const files = {};

  // Root files wajib/opsional
  const licensePath = path.join(srcDir, 'LICENSE.txt');
  if (await fileExists(licensePath)) files['LICENSE.txt'] = new Uint8Array(await fs.readFile(licensePath));
  const readmePath = path.join(srcDir, 'README.txt');
  if (await fileExists(readmePath)) files['README.txt'] = new Uint8Array(await fs.readFile(readmePath));

  // Daftar file root lain yang diabaikan (kecuali manifest)
  try {
    const rootEntries = await fs.readdir(srcDir, { withFileTypes: true });
    for (const ent of rootEntries) {
      if (ent.name.startsWith('.')) continue;
      if (['manifest.json', 'LICENSE.txt', 'README.txt', 'models', 'previews', 'tools'].includes(ent.name)) continue;
      warnings.push(`Root: abaikan "${ent.name}" (tidak termasuk format .moxpack v1).`);
    }
  } catch { /* ignore */ }

  // models/*.glb
  const modelNames = await readAllowedDir(path.join(srcDir, 'models'), ['.glb'], warnings, 'models');
  for (const name of modelNames) {
    files[`models/${name}`] = new Uint8Array(await fs.readFile(path.join(srcDir, 'models', name)));
  }

  // previews/*.png|jpg|jpeg|webp
  const previewNames = await readAllowedDir(path.join(srcDir, 'previews'), ['.png', '.jpg', '.jpeg', '.webp'], warnings, 'previews');
  for (const name of previewNames) {
    files[`previews/${name}`] = new Uint8Array(await fs.readFile(path.join(srcDir, 'previews', name)));
  }

  // Optional: hitung sha256 tiap model
  if (doHash && Array.isArray(manifest.models)) {
    manifest.models = manifest.models.map((m) => {
      if (!m || typeof m !== 'object' || typeof m.file !== 'string') return m;
      const data = files[m.file];
      if (!data) return m;
      const digest = createHash('sha256').update(data).digest('hex');
      return { ...m, sha256: digest };
    });
  }

  // Validasi manifest lebih awal untuk pesan yang jelas
  const manifestCheck = validateManifest(manifest);
  if (!manifestCheck.ok) {
    console.error('Manifest tidak valid:');
    manifestCheck.errors.forEach((e) => console.error(' - ' + e));
    process.exitCode = 1;
    return;
  }
  manifestCheck.warnings.forEach((w) => warnings.push(w));

  let bytes;
  try {
    bytes = buildMoxpackBytes(manifest, files);
  } catch (err) {
    if (err instanceof MoxpackError) {
      console.error(`Gagal membangun pack (${err.code}):`);
      const list = err.details && Array.isArray(err.details.errors) ? err.details.errors : [err.message];
      list.forEach((e) => console.error(' - ' + e));
    } else {
      console.error('Gagal membangun pack:', err.message);
    }
    process.exitCode = 1;
    return;
  }

  // Pemeriksaan balik (roundtrip)
  const back = await validateMoxpack(bytes);
  if (!back.ok) {
    console.error('Hasil pack gagal validasi balik:');
    back.errors.forEach((e) => console.error(' - ' + e));
    process.exitCode = 1;
    return;
  }
  back.warnings.forEach((w) => warnings.push(w));

  console.log(`Pack     : ${manifest.name} (${manifest.id})`);
  console.log(`Versi    : ${manifest.version}`);
  console.log(`Model    : ${manifest.models.length}`);
  console.log(`File     : ${Object.keys(files).length} aset`);
  console.log(`Ukuran   : ${formatBytes(bytes.length)} (batas ${formatBytes(MOXPACK_LIMITS.totalBytes)})`);
  if (warnings.length) {
    console.log('Peringatan:');
    [...new Set(warnings)].forEach((w) => console.log(' - ' + w));
  }

  if (checkOnly) {
    console.log('— Mode --check: valid, tidak menulis file. —');
    return;
  }

  if (!outFile) {
    const safeId = String(manifest.id).replace(/[^a-z0-9._-]+/gi, '_');
    const safeVer = String(manifest.version).replace(/[^0-9A-Za-z.+-]+/g, '_');
    outFile = `${safeId}-v${safeVer}.moxpack`;
  }
  const outAbs = path.resolve(outFile);
  await fs.mkdir(path.dirname(outAbs), { recursive: true });
  await fs.writeFile(outAbs, bytes);
  console.log(`Ditulis  : ${outAbs}`);
}

main().catch((err) => {
  console.error(err && err.message ? err.message : String(err));
  process.exitCode = 1;
});
