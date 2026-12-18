// Pilihan siap pakai yang tampil di panel. Mengubah daftar di sini langsung mengubah pilihannya.

// gloss = kilap (0 doff .. 1 mengilap), metal = efek logam, coat = lapisan glasir bening
export const FINISHES = {
  glossy: { label: 'Keramik kilap', v: { gloss: 0.8, metal: 0, coat: 0.7 } },
  matte: { label: 'Doff', v: { gloss: 0.32, metal: 0, coat: 0 } },
  steel: { label: 'Stainless', v: { gloss: 0.74, metal: 1, coat: 0 } },
  chrome: { label: 'Krom cermin', v: { gloss: 0.96, metal: 1, coat: 0.45 } },
  pearl: { label: 'Mutiara satin', v: { gloss: 0.68, metal: 0.28, coat: 0.52 } },
  satin: { label: 'Plastik', v: { gloss: 0.6, metal: 0, coat: 0.25 } },
  carton: { label: 'Karton', v: { gloss: 0.22, metal: 0, coat: 0.06 } },
  fabric: { label: 'Kain', v: { gloss: 0.14, metal: 0, coat: 0 } },
  terpal: { label: 'Terpal PVC', v: { gloss: 0.48, metal: 0, coat: 0.18 } },
  wood: { label: 'Kayu', v: { gloss: 0.28, metal: 0, coat: 0.12 } },
};

export const TEXTURES = {
  none: { label: 'Polos', v: { strength: 0, scale: 6 } },
  carton: { label: 'Karton', v: { strength: 0.45, scale: 6 } },
  cardboard: { label: 'Kardus', v: { strength: 0.65, scale: 5 } },
  linen: { label: 'Kertas Linen', v: { strength: 0.48, scale: 11 } },
  sandstone: { label: 'Keramik Batu', v: { strength: 0.52, scale: 8 } },
  fabric: { label: 'Kain', v: { strength: 0.55, scale: 8 } },
  canvas: { label: 'Kanvas Tebal', v: { strength: 0.68, scale: 7 } },
  ribbed: { label: 'Rajut Rib', v: { strength: 0.58, scale: 9 } },
  tarpaulin: { label: 'Terpal PVC', v: { strength: 0.45, scale: 7 } },
  plastic: { label: 'Plastik', v: { strength: 0.35, scale: 8 } },
  wood: { label: 'Kayu', v: { strength: 0.60, scale: 5 } },
  metal: { label: 'Logam', v: { strength: 0.40, scale: 7 } },
  hammered: { label: 'Logam Ketok', v: { strength: 0.56, scale: 7 } },
  carbon: { label: 'Serat Karbon', v: { strength: 0.62, scale: 10 } },
  leather: { label: 'Kulit', v: { strength: 0.55, scale: 7 } },
};

// file = peta cahaya 360 derajat (.hdr) di folder env/; null = cahaya ruangan bawaan three.js
// Dipilih yang netral: produk putih tetap putih (tanpa semburat biru atau kuning).
export const ENVS = {
  studio: { label: 'Studio terang', file: 'env/photo_studio_01.hdr' },
  soft: { label: 'Studio lembut', file: 'env/studio_small_08.hdr' },
  cloudy: { label: 'Siang mendung', file: 'env/overcast_soil_puresky.hdr' },
  warm: { label: 'Ruangan hangat', file: 'env/brown_photostudio_02.hdr' },
  basic: { label: 'Sederhana', file: null },
};

// name harus sama dengan @font-face di index.html
export const FONTS = [
  { name: 'Plus Jakarta Sans', label: 'Modern' },
  { name: 'Playfair Display', label: 'Elegan' },
  { name: 'Bebas Neue', label: 'Tegas' },
  { name: 'Fredoka', label: 'Ceria' },
  { name: 'Pacifico', label: 'Santai' },
  { name: 'Great Vibes', label: 'Kaligrafi' },
  { name: 'Caveat', label: 'Tulisan tangan' },
];

export const SWATCHES = ['#ffffff', '#0d1b54', '#c8102e', '#d4af37', '#f5efe0', '#111827', '#6b7280', '#f97316', '#facc15', '#16a34a', '#0ea5e9', '#1d4ed8', '#7c3aed', '#f9a8d4'];
export const BG_SWATCHES = ['#ECEFF3', '#ffffff', '#16171A', '#003380', '#FF6600', '#f6efe6', '#e0f2fe', '#0f172a'];

export const BRAND_PALETTES = [
  {
    id: 'subfiksi',
    name: 'Subfiksi',
    builtIn: true,
    colors: [
      { name: 'Hitam Arang', hex: '#1B1C1D', builtIn: true },
      { name: 'Putih Maut', hex: '#FEFEFE', builtIn: true },
      { name: 'Suboren', hex: '#FF6600', builtIn: true },
      { name: 'Fiksiblu', hex: '#003380', builtIn: true },
    ],
  },
  {
    id: 'alfath',
    name: 'Alfath',
    builtIn: true,
    colors: [
      { name: 'Lethal White', hex: '#FFFFFF', builtIn: true },
      { name: 'Alfath Blue', hex: '#2F318B', builtIn: true },
      { name: 'Alfath Red', hex: '#E62129', builtIn: true },
    ],
  },
  {
    id: 'btr',
    name: 'BTR',
    builtIn: true,
    colors: [
      { name: 'BTR Green', hex: '#019B4C', builtIn: true },
      { name: 'BTR Yellow', hex: '#FEEF02', builtIn: true },
    ],
  },
  {
    id: 'safety-k3',
    name: 'Safety K3 (ISO)',
    builtIn: true,
    colors: [
      { name: 'Safety Green', hex: '#008B45', builtIn: true },
      { name: 'Safety Yellow', hex: '#F7D117', builtIn: true },
      { name: 'Safety Blue', hex: '#005DAA', builtIn: true },
      { name: 'Safety Red', hex: '#D91E2A', builtIn: true },
      { name: 'Safety Orange', hex: '#FF6A00', builtIn: true },
    ],
  },
  {
    id: 'spotify',
    name: 'Spotify',
    builtIn: true,
    colors: [
      { name: 'Spotify Green', hex: '#1DB954', builtIn: true },
      { name: 'Deep Black', hex: '#191414', builtIn: true },
      { name: 'Neon Mint', hex: '#1ED760', builtIn: true },
    ],
  },
  {
    id: 'tiffany',
    name: 'Tiffany & Co.',
    builtIn: true,
    colors: [
      { name: 'Tiffany Blue', hex: '#0ABAB5', builtIn: true },
      { name: 'Deep Robin', hex: '#00827E', builtIn: true },
      { name: 'Ivory Box', hex: '#F5F5F0', builtIn: true },
    ],
  },
  {
    id: 'figma',
    name: 'Figma',
    builtIn: true,
    colors: [
      { name: 'Figma Red', hex: '#F24E1E', builtIn: true },
      { name: 'Figma Purple', hex: '#A259FF', builtIn: true },
      { name: 'Figma Cyan', hex: '#1ABCFE', builtIn: true },
      { name: 'Figma Green', hex: '#0ACF83', builtIn: true },
    ],
  },
  {
    id: 'gojek',
    name: 'Gojek',
    builtIn: true,
    colors: [
      { name: 'Gojek Green', hex: '#00AA13', builtIn: true },
      { name: 'GoPay Blue', hex: '#00AED6', builtIn: true },
      { name: 'Alert Red', hex: '#EE2737', builtIn: true },
      { name: 'Carbon Dark', hex: '#101820', builtIn: true },
    ],
  },
  {
    id: 'shopee',
    name: 'Shopee',
    builtIn: true,
    colors: [
      { name: 'Shopee Orange', hex: '#EE4D2D', builtIn: true },
      { name: 'Coral Burst', hex: '#FF7337', builtIn: true },
      { name: 'Warm Cream', hex: '#FFF6F3', builtIn: true },
    ],
  },
  {
    id: 'tokopedia',
    name: 'Tokopedia',
    builtIn: true,
    colors: [
      { name: 'Tokped Green', hex: '#42B549', builtIn: true },
      { name: 'Leaf Green', hex: '#03AC0E', builtIn: true },
      { name: 'Tokped Red', hex: '#FA591D', builtIn: true },
    ],
  },
  {
    id: 'grab',
    name: 'Grab',
    builtIn: true,
    colors: [
      { name: 'Grab Green', hex: '#00B14F', builtIn: true },
      { name: 'Deep Forest', hex: '#005339', builtIn: true },
      { name: 'Mint Mist', hex: '#E6F7EE', builtIn: true },
    ],
  },
  {
    id: 'bca',
    name: 'BCA',
    builtIn: true,
    colors: [
      { name: 'BCA Blue', hex: '#005DAA', builtIn: true },
      { name: 'Navy Trust', hex: '#003B73', builtIn: true },
      { name: 'BCA Gold', hex: '#F7941D', builtIn: true },
    ],
  },
  {
    id: 'mandiri',
    name: 'Mandiri',
    builtIn: true,
    colors: [
      { name: 'Mandiri Blue', hex: '#003D79', builtIn: true },
      { name: 'Mandiri Gold', hex: '#FFB81C', builtIn: true },
      { name: 'Cool Ice', hex: '#E6ECF5', builtIn: true },
    ],
  },
  {
    id: 'bni',
    name: 'BNI',
    builtIn: true,
    colors: [
      { name: 'BNI Orange', hex: '#F15A22', builtIn: true },
      { name: 'BNI Teal', hex: '#006677', builtIn: true },
      { name: 'Amber Gold', hex: '#FDB913', builtIn: true },
    ],
  },
  {
    id: 'pertamina',
    name: 'Pertamina',
    builtIn: true,
    colors: [
      { name: 'Pertamax Blue', hex: '#006CB8', builtIn: true },
      { name: 'Pertamina Red', hex: '#ED1C24', builtIn: true },
      { name: 'Energy Green', hex: '#00A650', builtIn: true },
    ],
  },
  {
    id: 'starbucks',
    name: 'Starbucks',
    builtIn: true,
    colors: [
      { name: 'Siren Green', hex: '#00704A', builtIn: true },
      { name: 'House Green', hex: '#1E3932', builtIn: true },
      { name: 'Mint Foam', hex: '#D4E9E2', builtIn: true },
      { name: 'Warm Gold', hex: '#CBA258', builtIn: true },
    ],
  },
  {
    id: 'netflix',
    name: 'Netflix',
    builtIn: true,
    colors: [
      { name: 'Netflix Red', hex: '#E50914', builtIn: true },
      { name: 'Cinema Black', hex: '#141414', builtIn: true },
      { name: 'Crimson Dark', hex: '#B81D24', builtIn: true },
    ],
  },
  {
    id: 'airbnb',
    name: 'Airbnb',
    builtIn: true,
    colors: [
      { name: 'Rausch Coral', hex: '#FF5A5F', builtIn: true },
      { name: 'Babu Teal', hex: '#00A699', builtIn: true },
      { name: 'Arches Orange', hex: '#FC642D', builtIn: true },
      { name: 'Hof Gray', hex: '#484848', builtIn: true },
    ],
  },
  {
    id: 'nike',
    name: 'Nike',
    builtIn: true,
    colors: [
      { name: 'Volt Black', hex: '#111111', builtIn: true },
      { name: 'Cyber Volt', hex: '#CEFF00', builtIn: true },
      { name: 'Track Orange', hex: '#FF5000', builtIn: true },
      { name: 'Pure Platinum', hex: '#F5F5F5', builtIn: true },
    ],
  },
];

// lebar : tinggi; null = mengikuti ukuran jendela
export const RATIOS = { free: null, '1:1': 1, '4:5': 4 / 5, '9:16': 9 / 16, '16:9': 16 / 9, '4:3': 4 / 3 };

export const FORMATS = {
  png: { mime: 'image/png', alpha: true },
  jpg: { mime: 'image/jpeg', alpha: false },
  webp: { mime: 'image/webp', alpha: true },
};
