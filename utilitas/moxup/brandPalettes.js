// Company / Brand Color Palette store (built-in Subfiksi, Alfath, BTR + localStorage custom brands/colors).
import { BRAND_PALETTES } from './presets.js';

const STORAGE_KEY = 'moxup.brandPalettes.v1';
const DEFAULT_PINNED = ['subfiksi', 'alfath', 'btr'];
const MAX_PINNED = 3;

function normHex(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) return '#' + [...s].map((c) => c + c).join('').toUpperCase();
  if (/^[0-9a-f]{6}$/i.test(s)) return '#' + s.toUpperCase();
  return null;
}

function readCustomData(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return { brands: [], extras: {}, pinned: [...DEFAULT_PINNED], hidden: [] };
    const parsed = JSON.parse(raw);
    return {
      brands: Array.isArray(parsed.brands) ? parsed.brands : [],
      extras: parsed.extras && typeof parsed.extras === 'object' ? parsed.extras : {},
      pinned: Array.isArray(parsed.pinned) ? parsed.pinned.filter((x) => typeof x === 'string').slice(0, MAX_PINNED) : [...DEFAULT_PINNED],
      hidden: Array.isArray(parsed.hidden) ? parsed.hidden.filter((x) => typeof x === 'string') : [],
    };
  } catch {
    return { brands: [], extras: {}, pinned: [...DEFAULT_PINNED], hidden: [] };
  }
}

function writeCustomData(data, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

export function getBrandPalettes(storage) {
  const custom = readCustomData(storage);
  const builtIn = BRAND_PALETTES.map((b) => {
    const extra = Array.isArray(custom.extras[b.id]) ? custom.extras[b.id] : [];
    return {
      ...b,
      colors: [
        ...b.colors.map((c) => ({ ...c, hex: normHex(c.hex) || '#FFFFFF', builtIn: true })),
        ...extra.map((c) => ({ name: String(c.name || c.hex), hex: normHex(c.hex) || '#FFFFFF', builtIn: false })),
      ],
    };
  });
  const userBrands = custom.brands.map((b) => ({
    id: String(b.id),
    name: String(b.name || 'Custom').slice(0, 24),
    builtIn: false,
    colors: (Array.isArray(b.colors) ? b.colors : []).map((c) => ({
      name: String(c.name || c.hex),
      hex: normHex(c.hex) || '#FFFFFF',
      builtIn: false,
    })),
  }));
  return [...builtIn, ...userBrands];
}

export function addCustomBrand(name, initialColor = null, storage) {
  const cleanName = String(name || '').trim().slice(0, 24);
  if (!cleanName) return null;
  const data = readCustomData(storage);
  const id = 'brand-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const colors = [];
  const hx = normHex(initialColor?.hex);
  if (hx) colors.push({ name: String(initialColor?.name || hx).trim().slice(0, 24), hex: hx });
  data.brands.push({ id, name: cleanName, colors });
  writeCustomData(data, storage);
  return id;
}

export function removeCustomBrand(brandId, storage) {
  const data = readCustomData(storage);
  data.brands = data.brands.filter((b) => b.id !== brandId);
  data.pinned = data.pinned.filter((id) => id !== brandId);
  data.hidden = data.hidden.filter((id) => id !== brandId);
  writeCustomData(data, storage);
}

export function getBrandPrefs(storage) {
  const data = readCustomData(storage);
  const allIds = new Set(getBrandPalettes(storage).map((b) => b.id));
  const hiddenSet = new Set(data.hidden.filter((id) => allIds.has(id)));
  const pinned = data.pinned.filter((id) => allIds.has(id) && !hiddenSet.has(id)).slice(0, MAX_PINNED);
  return { pinned, hidden: [...hiddenSet] };
}

export function togglePinBrand(brandId, storage) {
  const palettes = getBrandPalettes(storage);
  if (!palettes.some((b) => b.id === brandId)) return getBrandPrefs(storage);
  const data = readCustomData(storage);
  const idx = data.pinned.indexOf(brandId);
  if (idx >= 0) {
    data.pinned.splice(idx, 1);
  } else {
    data.hidden = data.hidden.filter((id) => id !== brandId);
    if (data.pinned.length >= MAX_PINNED) data.pinned.shift();
    data.pinned.push(brandId);
  }
  writeCustomData(data, storage);
  return getBrandPrefs(storage);
}

export function toggleHideBrand(brandId, storage) {
  const palettes = getBrandPalettes(storage);
  if (!palettes.some((b) => b.id === brandId)) return false;
  const data = readCustomData(storage);
  const idx = data.hidden.indexOf(brandId);
  if (idx >= 0) {
    data.hidden.splice(idx, 1);
    writeCustomData(data, storage);
    return true;
  }
  const visibleCount = palettes.filter((b) => !data.hidden.includes(b.id)).length;
  if (visibleCount <= 1) return false;
  data.hidden.push(brandId);
  data.pinned = data.pinned.filter((id) => id !== brandId);
  writeCustomData(data, storage);
  return true;
}

export function restoreAllHiddenBrands(storage) {
  const data = readCustomData(storage);
  data.hidden = [];
  writeCustomData(data, storage);
}

export function resolveBrandPalettesForExport({
  brandPalettes = [],
  contextBrandId = 'auto',
  activeBrandId = null,
  whiteLabel = false,
} = {}) {
  const base = whiteLabel ? brandPalettes.filter((b) => b?.id !== 'subfiksi') : [...brandPalettes];
  if (!contextBrandId || contextBrandId === 'none') {
    return contextBrandId === 'none' ? [] : base;
  }
  if (contextBrandId !== 'auto') {
    const picked = base.find((b) => b?.id === contextBrandId);
    return picked ? [picked] : [];
  }
  if (activeBrandId) {
    const idx = base.findIndex((b) => b?.id === activeBrandId);
    if (idx > 0) {
      const copy = [...base];
      const [first] = copy.splice(idx, 1);
      copy.unshift(first);
      return copy;
    }
  }
  return base;
}

export function addColorToBrand(brandId, colorName, rawHex, storage) {
  const hex = normHex(rawHex);
  if (!hex) return false;
  const label = String(colorName || hex).trim().slice(0, 24) || hex;
  const data = readCustomData(storage);
  const isBuiltIn = BRAND_PALETTES.some((b) => b.id === brandId);
  if (isBuiltIn) {
    data.extras[brandId] = Array.isArray(data.extras[brandId]) ? data.extras[brandId] : [];
    data.extras[brandId].push({ name: label, hex });
  } else {
    const b = data.brands.find((x) => x.id === brandId);
    if (!b) return false;
    b.colors = Array.isArray(b.colors) ? b.colors : [];
    b.colors.push({ name: label, hex });
  }
  writeCustomData(data, storage);
  return true;
}

export function removeCustomColor(brandId, hex, name, storage) {
  const targetHex = normHex(hex);
  const data = readCustomData(storage);
  const isBuiltIn = BRAND_PALETTES.some((b) => b.id === brandId);
  if (isBuiltIn) {
    if (!Array.isArray(data.extras[brandId])) return;
    const idx = data.extras[brandId].findIndex((c) => normHex(c.hex) === targetHex && c.name === name);
    if (idx >= 0) data.extras[brandId].splice(idx, 1);
  } else {
    const b = data.brands.find((x) => x.id === brandId);
    if (!b || !Array.isArray(b.colors)) return;
    const idx = b.colors.findIndex((c) => normHex(c.hex) === targetHex && c.name === name);
    if (idx >= 0) b.colors.splice(idx, 1);
  }
  writeCustomData(data, storage);
}
