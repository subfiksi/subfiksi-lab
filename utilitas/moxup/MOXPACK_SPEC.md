# Spesifikasi Format `.moxpack` (MOXPACK v1)

Dokumen ini mendefinisikan format paket mockup 3D premium untuk **MOXUP**.
Implementasi acuan ada di `moxpack.js`; alat authoring ada di `tools/moxpack-build.mjs`; tes di `tests/moxpack.test.mjs`.

- **MOXPACK_FORMAT**: `moxpack`
- **MOXPACK_FORMAT_VERSION**: `1`
- **Kontainer**: ZIP (metode `STORE` atau `DEFLATE`)
- **Tujuan**: distribusi paket model 3D premium terpisah dari repo publik MOXUP. Kode MOXUP tetap open source; isi paket tidak masuk repositori publik.

> Catatan keamanan: `.moxpack` **tidak dienkripsi/di-obfuscate**. Karena MOXUP sepenuhnya berjalan di browser (client-side), perlindungan utama adalah lisensi, pengiriman file lewat Subfikstore, dan watermark pada preview etalase. Format ini hanya menolak file yang berbahaya/tidak diizinkan, bukan mencegah pembeli menyalin file yang sudah diunduh.

---

## 1. Struktur Arsip

```
<nama-pack>.moxpack          (ZIP)
├─ manifest.json             (wajib)
├─ LICENSE.txt               (wajib, teks bebas, tidak kosong)
├─ README.txt                (opsional)
├─ models/
│  └─ <nama-file>.glb        (minimal 1 model, maks. 100)
└─ previews/
   └─ <nama-file>.png|jpg|jpeg|webp   (opsional, maks. 200)
```

Aturan path (berlaku untuk nama entri ZIP maupun field `file`/`preview`/`cover`):

- Gunakan pemisah `/` (maju). Di dalam field manifest (`file`, `preview`, `cover`) backslash `\` ditolak; pada nama entri ZIP, pemisah `\` (mis. dari arsip Windows) dinormalkan menjadi `/` sebelum validasi.
- Harus relatif; path absolut (`/...`), `..`, `.`, segmen kosong, dan karakter kontrol ditolak.
- Hanya path berikut yang diizinkan:
  - root: `manifest.json`, `LICENSE.txt`, `README.txt`
  - `models/<nama>.glb` — hanya 1 level folder; `<nama>`: `A-Z a-z 0-9 . _ -`, maks. 80 karakter, harus berakhiran `.glb`
  - `previews/<nama>.(png|jpg|jpeg|webp)` — hanya 1 level folder, nama sama seperti aturan di atas
- Nama path duplikat (case-insensitive) ditolak.
- **Tidak boleh ada** file lain (JS, HTML, SVG, executable, subfolder tambahan, `.DS_Store`, dll).
- Entri ZIP terenkripsi, ZIP multi-disk, dan ZIP64 ditolak.

---

## 2. Batas Ukuran

| Item | Batas |
|---|---|
| Total ukuran file pack (tidak terkompresi) | 250 MB |
| Satu file `.glb` | 200 MB |
| Satu preview gambar | 8 MB |
| `manifest.json` | 512 KB |
| `LICENSE.txt` / `README.txt` | 1 MB |
| Jumlah model | 100 |
| Jumlah preview | 200 |

Batas ini berbeda dari batas upload GLB sementara di UI MOXUP (`MAX_GLB` 200 MB); samakan bila nanti UI pack ditambahkan.

---

## 3. `manifest.json`

Contoh lengkap:

```json
{
  "format": "moxpack",
  "formatVersion": 1,
  "id": "subfiksi-packaging-vol1",
  "name": "Subfiksi Premium Packaging Vol. 1",
  "version": "1.0.0",
  "publisher": "Subfiksi Studio",
  "author": "St. Bendratius",
  "description": "Koleksi mockup 3D kemasan premium untuk MOXUP.",
  "createdAt": "2026-12-19",
  "minAppVersion": "1.0.0",
  "cover": "previews/pack-cover.webp",
  "license": {
    "type": "commercial-license",
    "summary": "Lisensi komersial satu pengguna. Dilarang menjual ulang/mendistribusikan file pack.",
    "file": "LICENSE.txt"
  },
  "models": [
    {
      "id": "spx-pkg-standup-pouch-100g",
      "name": "Stand-up Pouch 100g",
      "cat": "box",
      "file": "models/pouch-standup-100g.glb",
      "preview": "previews/pouch-standup-100g.webp",
      "mode": "uv",
      "realCm": 18,
      "widthCm": 12,
      "finish": "matte",
      "texture": "none",
      "safe": { "x": 0.5, "y": 0.5, "w": 0.78, "h": 0.72, "y0": 0.1, "y1": 0.92 },
      "places": [
        { "label": "Depan", "x": 0.5, "y": 0.5, "az": 0, "el": 8 },
        { "label": "Belakang", "x": 0.5, "y": 0.5, "az": 180, "el": 8 }
      ],
      "credit": "Model kemasan oleh St. Bendratius / Subfiksi Studio",
      "sha256": "64-karakter-hex-opsional"
    }
  ]
}
```

### 3.1 Field tingkat pack

| Field | Tipe | Wajib | Aturan |
|---|---|---|---|
| `format` | string | ya | Harus `"moxpack"` |
| `formatVersion` | number | ya | Harus `1` |
| `id` | string | ya | 3–64 karakter: `a-z 0-9 . _ -`, diawali `a-z0-9`; **immutable** antar versi |
| `name` | string | ya | Non-kosong, maks. 80 karakter |
| `version` | string | ya | Semver (`1.0.0`, `1.2.0-beta.1`) |
| `publisher` | string | ya | Non-kosong |
| `author` | string | tidak | — |
| `description` | string | tidak | — |
| `createdAt` | string | tidak | Tanggal ISO-8601 yang valid |
| `minAppVersion` | string | tidak | Semver |
| `cover` | string | tidak | Path `previews/<file>` yang ada di dalam pack |
| `license` | object | ya | Lihat 3.2 |
| `models` | array | ya | 1–100 objek model, lihat 3.3 |

Field tak dikenal di tingkat pack saat ini diabaikan (tidak error) agar kompatibel maju, tetapi author sebaiknya tidak menambah field liar.

### 3.2 `license`

| Field | Tipe | Wajib | Aturan |
|---|---|---|---|
| `type` | string | ya | Non-kosong (mis. `commercial-license`, `personal-license`) |
| `summary` | string | ya | Non-kosong |
| `file` | string | tidak | Jika ada, saat ini hanya `"LICENSE.txt"`; file `LICENSE.txt` tetap wajib ada di pack |

### 3.3 Objek model

Skema field mengikuti entri `MODELS` di `models.js` agar kompatibel dengan engine MOXUP.

**Wajib:**

| Field | Tipe | Aturan |
|---|---|---|
| `id` | string | 3–64 karakter `a-z 0-9 . _ -`; unik di seluruh pack; immutable; disarankan ber-namespace `spx-pkg-*` |
| `name` | string | Non-kosong, maks. 60 karakter |
| `cat` | string | Salah satu: `drink`, `box`, `booth`, `k3`, `apparel`, `custom` |
| `file` | string | `models/<nama>.glb`; file harus ada di pack; unik (case-insensitive) |
| `mode` | string | `cyl`, `top`, atau `uv` |
| `realCm` | number | > 0 dan ≤ 500 |
| `credit` | string | Non-kosong (kredit model/lisensi) |

**Opsional (mengikuti `models.js`):**

| Field | Tipe | Keterangan |
|---|---|---|
| `preview` | string | `previews/<file>`; harus ada di pack |
| `widthCm` | number | > 0 dan ≤ 2000 |
| `finish`, `texture` | string | Nama preset bahan/tekstur MOXUP |
| `twoTone`, `keepUvY` | boolean | — |
| `parts`, `zones` | object | Definisi bagian/zona material (mengikuti engine MOXUP) |
| `shape`, `box`, `container`, `banner`, `k3` | object | Definisi prosedural opsional |
| `safe` | object | `x,y,w,h` wajib angka 0–1; `y0,y1` opsional 0–1 |
| `places` | array | Setiap item `{ label: string, x, y, az, el: number }` |
| `view` | number[2] | `[az, el]` |
| `sha256` | string | 64 hex; diverifikasi terhadap file GLB saat pack dibaca |
| `tags` | string[] | Opsional |

**Dilarang:** field `custom` dan `packId` (dicadangkan untuk aplikasi).
Field tak dikenal pada model diabaikan dengan peringatan.

### 3.4 Aturan GLB

- File harus **glTF 2.0 binary (`.glb`)**.
- 4 byte pertama: `glTF` (`67 6C 54 46`).
- `version` di header = `2`.
- `length` di header harus sama dengan ukuran file sebenarnya.
- Disarankan: sumbu tegak **Y**, tekstur tertanam di dalam GLB (hindari `.bin`/`.png` terpisah), ukuran nyata dicatat di `realCm`.
- Model `cyl` harus tabung/piring sesuai ekspektasi `analyze.js`; gunakan mode `uv` untuk kemasan non-tabung (pouch, box custom, dll).
- Verifikasi `sha256` dilakukan bila Web Crypto tersedia; jika tidak tersedia, validasi melewatinya dengan peringatan.

### 3.5 Aturan preview

- Ekstensi: `.png`, `.jpg`, `.jpeg`, `.webp`.
- Header file harus cocok dengan ekstensinya (magic bytes PNG/JPEG/WebP diperiksa).
- Opsional; bila tidak ada, MOXUP dapat membuat thumbnail otomatis seperti model bawaan.

---

## 4. Validasi ZIP & Integritas

Saat pack dibaca (`parseMoxpack` / `validateMoxpack`):

1. Struktur ZIP diperiksa (EOCD, central directory, tidak terenkripsi, tidak ZIP64).
2. Setiap entri: path diwhitelist, ukuran ≤ batas, metode `STORE`/`DEFLATE` saja.
3. Ekstraksi: ukuran hasil harus sama dengan deklarasi; **CRC-32** harus cocok.
4. `manifest.json` di-parse dan divalidasi.
5. Semua `file`, `preview`, `cover` yang dirujuk harus ada di arsip.
6. File GLB divalidasi header-nya; preview divalidasi magic bytes-nya.
7. `sha256` diverifikasi bila disertakan.

API modul `moxpack.js`:

```js
import {
  parseMoxpack, validateMoxpack, validateManifest,
  buildMoxpackBytes, buildMoxpackBlob, isValidPackPath,
  sha256Hex, MOXPACK_LIMITS, MoxpackError
} from './moxpack.js';

const result = await validateMoxpack(bytes); // { ok, errors, warnings, manifest, stats }
const pack = await parseMoxpack(bytes);      // { manifest, files: Map<path, Uint8Array>, warnings, stats } — throws MoxpackError
const bytes = buildMoxpackBytes(manifest, { 'LICENSE.txt': bytes, 'models/a.glb': glbBytes });
```

Catatan: `buildMoxpackBytes` menulis ZIP metode `STORE` (tanpa kompresi) dan deterministik. `parseMoxpack` dapat membaca ZIP `STORE` maupun `DEFLATE` (via `DecompressionStream`).

---

## 5. Aturan Versi & ID

- `manifest.id` adalah identitas paket; update rilis memakai `id` yang sama dan `version` lebih tinggi.
- `models[].id` **tidak boleh berubah** antar versi karena proyek/draf pengguna di MOXUP merujuk `productId`.
- Model yang dihapus di versi baru sebaiknya diumumkan; proyek lama yang merujuk model hilang harus menampilkan pesan bahwa model tidak tersedia/pack perlu diinstal ulang.
- Disarankan memberi prefix namespace pada ID model (mis. `spx-pkg-*`) agar tidak bentrok dengan model bawaan.

---

## 6. Perilaku Instalasi di MOXUP

1. Pengguna mengimpor `.moxpack` dari dialog **Paket Mockup** (tombol di bilah Katalog Produk 3D).
2. MOXUP menjalankan validasi yang sama seperti `parseMoxpack`.
3. Metadata + Blob aset disimpan di **IndexedDB** (object store `packs`, DB version 3).
4. Saat startup, model dari pack yang terpasang didaftarkan ke `MODELS` (dengan `packId`, `file` berupa object URL dari Blob) dan muncul di katalog grup **“Paket: <nama pack>”** sekaligus di kategori aslinya (`box`, `drink`, dll).
5. Model pack **persisten setelah reload** (berbeda dari upload GLB manual yang hilang).
6. Memperbarui paket dengan `id` sama mengganti versi lama (konfirmasi dulu); menghapus/meng-uninstall pack melepas model dan object URL-nya.
7. Proyek `.moxup` yang merujuk model pack memerlukan pack terkait terpasang; jika belum, tampilkan pesan jelas.
8. Preview pack dipakai sebagai thumbnail katalog; fallback ke thumbnail 3D otomatis bila tidak ada preview.

---

## 7. Authoring Pack

Struktur folder sumber:

```
my-pack/
├─ manifest.json
├─ LICENSE.txt
├─ README.txt            (opsional)
├─ models/
│  └─ pouch-100g.glb
└─ previews/
   ├─ pack-cover.webp
   └─ pouch-100g.webp
```

Bangun paket dengan alat bawaan (tanpa dependensi npm):

```bash
# validasi saja
node tools/moxpack-build.mjs ./my-pack --check

# hitung sha256 tiap GLB lalu bangun .moxpack
node tools/moxpack-build.mjs ./my-pack --hash --out subfiksi-packaging-vol1.moxpack
```

Alat akan memvalidasi manifest + file, membangun ZIP `STORE`, lalu memvalidasi ulang hasilnya (roundtrip). File di luar daftar path yang diizinkan diabaikan dengan peringatan.

---

## 8. Keamanan & Lisensi

- Format ini **bukan DRM**: tidak ada enkripsi, kunci rahasia, atau aktivasi.
- Jangan pernah menaruh script, HTML, atau kunci rahasia di dalam pack.
- Jangan menjual model berlisensi pihak ketiga (CC-BY/CC0 dari `CREDITS.md`) sebagai paket premium eksklusif; gunakan model buatan sendiri atau yang lisensinya mengizinkan.
- Cantumkan lisensi penggunaan di `LICENSE.txt` dan `license.summary`; `credit` tiap model wajib diisi dan akan ditampilkan di MOXUP.
- Watermark preview di etalase Subfikstore dan pengiriman file via order (link unduhan) tetap menjadi lapisan perlindungan utama.
