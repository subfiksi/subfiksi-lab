// The app: one settings object (state), controls bound to it by data-k / data-chips attributes,
// undo history, dragging the design on the product, and export.
import { MODELS } from './models.js';
import { FINISHES, TEXTURES, ENVS, FONTS, SWATCHES, BG_SWATCHES, RATIOS, FORMATS } from './presets.js';
import * as stage from './stage.js';
import * as design from './design.js';
import * as lay from './layout.js';
import { initColorPicker, syncColorButtons } from './color-picker.js';
import { createBlueprint2D } from './blueprint2d.js';
import { buildDieline } from './dieline.js';
import { exportPrintPackage, exportFullPrintZip, computePrintSize, renderBlueprintCanvasForExport, buildMultiProjectLogisticsPdf } from './printExport.js';
import { PREVIEW_POSES, buildPreviewCollageCanvas, collectPrintSpec, renderLogisticsPageCanvas } from './printSpec.js';
import { bannerPanelMetrics } from './bannerShapes.js';
import { k3Dimensions } from './k3Shapes.js';
import {
  getBrandPalettes,
  getBrandPrefs,
  togglePinBrand,
  toggleHideBrand,
  restoreAllHiddenBrands,
  resolveBrandPalettesForExport,
} from './brandPalettes.js';
import { ORNAMENT_CATS, ORNAMENTS, getOrnament } from './ornaments.js';
import {
  createProjectRepo,
  extractProductSnapshot,
  buildCleanProductState,
  hasMeaningfulWork,
  maxLayerSerial,
  collectReferencedAssetIds,
  defaultProjectName,
  formatShortDate,
  encodeProjectFile,
  decodeProjectFile,
  blobToDataUrl,
} from './projectStore.js';
import { parseMoxpack, validateManifest, MOXPACK_LIMITS } from './moxpack.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clone = (o) => JSON.parse(JSON.stringify(o));
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (name, cls = 'sbt-icon--sm') => `<span class="sbt-icon ${cls}">${window.SubtilsIcons?.svg(name) || ''}</span>`;

const DEFAULTS = {
  product: 'mug',
  colors: { body: '#ffffff', two: false, inner: '#FF6600', handle: '#FF6600', parts: {} },
  shirt: {
    preset: 'solid', band: 0.35, splitSides: false, splitBack: false, rollL: false, rollR: false,
    collar: '#ffffff', collarIn: '#ffffff', placket: '#ffffff', pocket: '#ffffff',
    epaulet: '#ffffff', yoke: '#ffffff',
    sleeve: '#ffffff', sleeveL: '#ffffff', sleeveR: '#ffffff',
    cuff: '#ffffff', cuffL: '#ffffff', cuffR: '#ffffff', hem: '#ffffff', back: '#ffffff',
  },
  banner: {
    shape: 'lengkung',
    lengthCm: 300,
    widthCm: 80,
    doubleSide: 'same',
    wind: true,
  },
  k3: {
    shape: 'plang',
    sizeKey: '60x90',
    orient: 'portrait',
    sizeCm: 60,
    mount: 'single',
    poleCm: 180,
    poleStyle: 'round',
    spandukKey: '100x300',
    eyelets: 'auto',
    aframeKey: '30x60',
    flagKey: '90x135',
    doubleSide: 'same',
    wind: true,
  },
  finish: { preset: 'glossy', ...FINISHES.glossy.v },
  texture: { preset: 'none', ...TEXTURES.none.v },
  print: { multiply: false },
  pattern: { on: false, mode: 'brick', fill: true, balance: true, size: 0.14, gap: 0.35, rot: 0, jitter: 0, seed: 1 },
  layers: [],
  selected: null,
  selectedIds: [],
  scene: {
    ratio: 'free',
    bg: 'solid', bg1: '#ECEFF3', bg2: '#C5CFDB', bgStyle: 'linear', bgBlur: 0.6,
    env: 'studio', exposure: 1, envRot: 0, envInt: 1, keyInt: 0.8, keyHeight: 55,
    shadow: 0.55, shadowSoft: 0.5, castShadow: 0.18,
    fov: 30, panX: 0, panY: 0, spin: false, spinSpeed: 1,
  },
  out: { format: 'png', size: 2000, quality: 0.92, transparent: false, name: 'moxup' },
  printOut: { mode: 'blueprint', dieline: 'full', format: 'pdf', dpi: 150, whiteLabel: false, brandContext: 'auto' },
  bpDims: {},
};

export const state = clone(DEFAULTS);
let model = null;      // entry of MODELS on stage
let artDirty = true;   // print canvas must be repainted before the next frame
let snap = null;       // centre lines shown while a dragged layer is snapped
let clean = false;     // true while exporting: no selection frame, no guides

const selectedLayers = () => {
  const ids = state.selectedIds?.length ? state.selectedIds : (state.selected ? [state.selected] : []);
  return state.layers.filter((l) => ids.includes(l.id));
};
const sel = () => {
  const list = selectedLayers();
  return list.length === 1 ? list[0] : null;
};

let savedComponents = [];
let refreshOrnamentGallery = () => {};
let setOrnamentCategory = () => {};

function setSelection(ids, { raw = false } = {}) {
  const expanded = raw ? (ids || []) : lay.expandGroupSelection(state.layers, ids || []);
  const cleanIds = [];
  for (const id of expanded) {
    if (id && state.layers.some((l) => l.id === id) && !cleanIds.includes(id)) cleanIds.push(id);
  }
  state.selectedIds = cleanIds;
  state.selected = cleanIds[0] || null;
}

function selectOne(id, { toggle = false, raw = false } = {}) {
  if (!id) { setSelection([], { raw: true }); return; }
  if (!toggle) { setSelection([id], { raw }); return; }
  const cur = new Set(selectedLayers().map((l) => l.id));
  const groupIds = raw ? [id] : lay.expandGroupSelection(state.layers, [id]);
  const allIn = groupIds.every((gid) => cur.has(gid));
  for (const gid of groupIds) {
    if (allIn) cur.delete(gid);
    else cur.add(gid);
  }
  setSelection([...cur], { raw: true });
}

function getTentColors() {
  if (!model?.parts?.atap_depan) return null;
  const mine = state.colors.parts[model.id] || {};
  const p = model.parts || {};
  const out = {};
  for (const k of ['atap_depan', 'atap_kanan', 'atap_belakang', 'atap_kiri', 'poni_depan', 'poni_kanan', 'poni_belakang', 'poni_kiri']) {
    out[k] = mine[k] || p[k]?.color || '#ffffff';
  }
  return out;
}

function getCustomDims() {
  return model ? (state.bpDims?.[model.id] || null) : null;
}

let viewMode = '3d';
const bpArtCanvas = document.createElement('canvas');
let bpHasCleanArt = false;

const bp2d = createBlueprint2D({
  canvas: $('#bpCanvas'),
  getCtx: () => ({
    printCanvas: bpHasCleanArt ? bpArtCanvas : stage.printCanvas,
    area: stage.area,
    model,
    layers: state.layers,
    selectedId: state.selected,
    selectedIds: state.selectedIds,
    snap,
    patternOn: state.pattern.on,
    bodyColor: state.colors.body,
    customDims: getCustomDims(),
    shirt: state.shirt,
  }),
  onSelect: (id, opts) => {
    const prevIds = selectedLayers().map((l) => l.id).join(',');
    selectOne(id, opts);
    const nextIds = selectedLayers().map((l) => l.id).join(',');
    if (prevIds === nextIds) return;
    if (selectedLayers().length) showTab('desain');
    changed('selected');
  },
  onSelectMany: (ids, { additive = false } = {}) => {
    if (additive) {
      const merged = [...selectedLayers().map((l) => l.id)];
      for (const id of ids || []) if (!merged.includes(id)) merged.push(id);
      setSelection(merged);
    } else {
      setSelection(ids);
    }
    if (selectedLayers().length) showTab('desain');
    changed('selected');
  },
  onDirty: (nextSnap, { interactive = true } = {}) => {
    for (const L of selectedLayers()) if (L.sample) delete L.sample;
    snap = nextSnap;
    artDirty = true;
    stage.requestRender();
  },
  onCommit: () => {
    for (const L of selectedLayers()) if (L.sample) delete L.sample;
    snap = null;
    artDirty = true;
    syncUI();
    stage.requestRender();
    commit();
  },
  onCreateShape: ({ shape, x, y, size, aspect }) => {
    createShapeLayer(shape, { x, y, size, aspect });
    showTab('desain');
    changed('layers');
    commit();
  },
  onToolChange: (tool) => {
    for (const btn of $$('[data-act="bp-tool"]')) {
      btn.classList.toggle('is-active', (btn.dataset.v || '') === (tool || ''));
    }
  },
  onDblClickText: () => {
    showTab('desain');
    $('#textBox').focus();
  },
  onZoomChange: (z) => {
    $('#bpZoomPct').textContent = `${Math.round(z * 100)}%`;
  },
});

let bpDimsLock = true;

function refreshBlueprintMeta() {
  if (!model) return;
  const d = buildDieline(model, stage.area, getCustomDims());
  if (!d) return;
  const el = $('#bpDims');
  if (el) el.textContent = `${d.widthCm} × ${d.heightCm} cm`;
  for (const id of ['#bpW', '#bpW2']) {
    const inp = $(id);
    if (inp && document.activeElement !== inp) inp.value = d.widthCm;
  }
  for (const id of ['#bpH', '#bpH2']) {
    const inp = $(id);
    if (inp && document.activeElement !== inp) inp.value = d.heightCm;
  }
  for (const id of ['#bpLock', '#bpLock2']) {
    $(id)?.classList.toggle('is-active', bpDimsLock);
  }
}

function setBpDimension(axis, rawVal) {
  if (!model) return;
  const val = Math.round(Number(rawVal) * 10) / 10;
  if (!(val > 0)) return;
  const base = buildDieline(model, stage.area, null);
  const cur = buildDieline(model, stage.area, getCustomDims());
  const ratio = (base.defaultHeightCm || base.heightCm) / (base.defaultWidthCm || base.widthCm || 1);
  let w = cur.widthCm;
  let h = cur.heightCm;
  if (axis === 'w') {
    w = val;
    if (bpDimsLock) h = Math.max(0.5, Math.round(w * ratio * 10) / 10);
  } else {
    h = val;
    if (bpDimsLock) w = Math.max(0.5, Math.round((h / ratio) * 10) / 10);
  }
  state.bpDims ??= {};
  state.bpDims[model.id] = { w, h };
  refreshBlueprintMeta();
  bp2d.render();
}

const mobileMq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(max-width: 680px)') : null;
if (mobileMq) {
  mobileMq.addEventListener?.('change', (e) => {
    if (e.matches && viewMode === 'split') setViewMode('2d');
    else if (viewMode !== '3d') requestAnimationFrame(() => bp2d.render());
  });
}

function setViewMode(mode) {
  if (mobileMq?.matches && mode === 'split') mode = '2d';
  viewMode = mode;
  $('#workspace').dataset.viewMode = mode;
  for (const b of $$('#viewModeSwitch [data-mode]')) {
    b.classList.toggle('is-active', b.dataset.mode === mode);
  }
  const show3d = mode !== '2d';
  if (mode === '3d') bp2d.setTool(null);
  $('#views3d').hidden = !show3d;
  $('#zoom3d').hidden = !show3d;
  requestAnimationFrame(() => {
    layoutFrame();
    if (show3d) stage.refit?.();
    artDirty = true;
    stage.requestRender();
    bp2d.render();
  });
}

stage.hooks.beforeRender = () => {
  if (!artDirty || !stage.area) return;
  artDirty = false;
  const hideAid = clean || state.pattern.on;
  const selList = selectedLayers();
  const hasAid = !hideAid && (selList.length > 0 || snap);
  const interactive = !!(drag || bp2d.isInteracting?.());
  if (viewMode === 'split' && hasAid) {
    if (bpArtCanvas.width !== stage.printCanvas.width || bpArtCanvas.height !== stage.printCanvas.height) {
      bpArtCanvas.width = stage.printCanvas.width;
      bpArtCanvas.height = stage.printCanvas.height;
    }
    design.compose(bpArtCanvas, stage.area, state.layers, null, null, state.pattern, getTentColors(), { interactive });
    bpHasCleanArt = true;
    const pg = stage.printCanvas.getContext('2d');
    pg.setTransform(1, 0, 0, 1, 0, 0);
    pg.clearRect(0, 0, stage.printCanvas.width, stage.printCanvas.height);
    pg.drawImage(bpArtCanvas, 0, 0);
    if (snap) design.drawSnap(pg, stage.area, snap);
    if (selList.length) design.drawSelection(pg, stage.area, selList);
  } else {
    bpHasCleanArt = false;
    design.compose(
      stage.printCanvas,
      stage.area,
      state.layers,
      (viewMode === '2d' || hideAid) ? null : selList,
      (viewMode === '2d' || hideAid) ? null : snap,
      state.pattern,
      getTentColors(),
      { interactive },
    );
  }
  stage.artChanged();
  if (viewMode !== '3d') bp2d.render();
};
stage.hooks.envFailed = () => {
  toast('Cahaya ini gagal dimuat. Dipakai cahaya sederhana.', true);
  state.scene.env = 'basic';
  changed('scene.env');
};

// ---------- reading and writing settings by path ----------
// 'scene.fov' is state.scene.fov, 'layer.size' is the selected layer, 'model.mode' is the product on stage.
const TENT_ROOF_KEYS = ['atap_depan', 'atap_kanan', 'atap_belakang', 'atap_kiri'];
const TENT_VALANCE_KEYS = ['poni_depan', 'poni_kanan', 'poni_belakang', 'poni_kiri'];

function at(path) {
  const [head, ...rest] = path.split('.');
  return { base: head === 'layer' ? sel() : head === 'model' ? model : state[head], rest, head };
}
function get(path) {
  if (path === 'multiSel') return selectedLayers().length > 1;
  if (path === 'anySel') return selectedLayers().length > 0;
  if (path === 'colors.tentRoofAll' && model?.id) {
    return state.colors.parts[model.id]?.atap_depan || model.parts?.atap_depan?.color || '#ffffff';
  }
  if (path === 'colors.tentValanceAll' && model?.id) {
    return state.colors.parts[model.id]?.poni_depan || model.parts?.poni_depan?.color || '#d92626';
  }
  const { base, rest } = at(path);
  return rest.reduce((o, k) => (o == null ? undefined : o[k]), base);
}
function set(path, v) {
  if ((path === 'colors.tentRoofAll' || path === 'colors.tentValanceAll') && model?.id) {
    const keys = path === 'colors.tentRoofAll' ? TENT_ROOF_KEYS : TENT_VALANCE_KEYS;
    state.colors.parts[model.id] ??= {};
    for (const k of keys) state.colors.parts[model.id][k] = v;
    return;
  }
  const { base, rest, head } = at(path);
  if (!rest.length) { state[head] = v; return; }
  if (!base) return;
  const last = rest.pop();
  rest.reduce((o, k) => (o[k] ??= {}), base)[last] = v;
}
// data-if="path", "!path", "path=a|b" or "path!=a"
function test(expr) {
  const [, not, path, op, want] = expr.match(/^(!?)([\w.]+)(?:(!?=)(.*))?$/);
  const v = get(path);
  if (!op) return not ? !v : !!v;
  return want.split('|').includes(String(v)) === (op === '=');
}

const FMT = {
  pct: (v) => Math.round(v * 100) + '%',
  deg: (v) => Math.round(v) + '°',
  turn: (v) => Math.round((v - 0.5) * 360) + '°', // position around the body, 0 = front
  mul: (v) => Number(v).toFixed(1).replace(/\.0$/, '') + '×',
};

// ---------- settings -> stage ----------
function applyLook() {
  const c = state.colors, mine = c.parts[model.id] || {}, z = model.zones || {};
  const parts = {};
  for (const [name, p] of Object.entries(model.parts || {})) parts[name] = mine[name] || p.color;
  stage.setLook({
    body: c.body, two: c.two && !!model.twoTone, inner: c.inner, handle: c.handle,
    cap: mine.cap || z.cap?.color || c.body, base: mine.base || z.base?.color || c.body,
    parts, ...state.finish, multiply: state.print.multiply,
    tex: state.texture.preset, texStr: state.texture.strength, texScale: state.texture.scale,
    shirt: model.cat === 'apparel' ? state.shirt : null,
  });
}

function shirtContrast(hex) {
  const s = (hex || '#ffffff').replace('#', '');
  const r = parseInt(s.slice(0, 2), 16) || 0, g = parseInt(s.slice(2, 4), 16) || 0, b = parseInt(s.slice(4, 6), 16) || 0;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55 ? '#0D1B54' : '#FFFFFF';
}

function syncJerseyTextColors() {
  const col = shirtContrast(state.shirt.splitBack ? state.shirt.back : state.colors.body);
  for (const L of state.layers) if (L.template === 'jersey' && L.color !== col) {
    L.color = col;
    artDirty = true;
  }
}

function clearJerseyTemplate() {
  const before = state.layers.length;
  state.layers = state.layers.filter((l) => l.template !== 'jersey');
  if (state.layers.length !== before) {
    setSelection(state.selectedIds);
    artDirty = true;
  }
}

function addJerseyTemplate() {
  if (model?.cat !== 'apparel' || state.shirt.preset !== 'jersey') return;
  if (state.layers.some((l) => l.type === 'text' && l.x > 0.55)) return;
  const back = model.places?.find((p) => p.label === 'Punggung');
  const backX = back?.x ?? 0.745, backY = back?.y ?? 0.72;
  const col = shirtContrast(state.shirt.splitBack ? state.shirt.back : state.colors.body);
  const base = { type: 'text', font: 'Bebas Neue', color: col, bold: false, italic: false, align: 'center', stroke: 0, strokeColor: '#ffffff', curve: 0, template: 'jersey' };
  addLayer({ ...base, text: 'BENDRAT', x: backX, y: backY + 0.105, size: 0.052, spacing: 0.06 });
  addLayer({ ...base, text: '12', x: backX, y: backY - 0.045, size: 0.19, spacing: 0.02 });
  setSelection([]);
  artDirty = true;
}

function applyShirtPreset(preset) {
  const sh = state.shirt, body = state.colors.body, accent = shirtContrast(body);
  sh.preset = preset;
  if (preset === 'solid') {
    sh.splitSides = sh.splitBack = false;
    sh.collar = sh.collarIn = sh.placket = sh.pocket = sh.epaulet = sh.yoke = sh.sleeve = sh.sleeveL = sh.sleeveR = sh.cuff = sh.cuffL = sh.cuffR = sh.hem = sh.back = body;
    clearJerseyTemplate();
  } else if (preset === 'ringer') {
    sh.collar = sh.collarIn = sh.placket = sh.pocket = sh.epaulet = sh.cuff = sh.cuffL = sh.cuffR = sh.hem = accent;
    sh.yoke = body;
    sh.sleeve = sh.sleeveL = sh.sleeveR = body;
    if (!sh.splitBack) sh.back = body;
    if (sh.band < 0.1) sh.band = 0.35;
    clearJerseyTemplate();
  } else if (preset === 'raglan') {
    sh.collar = sh.collarIn = sh.placket = sh.epaulet = sh.yoke = sh.sleeve = sh.sleeveL = sh.sleeveR = sh.cuff = sh.cuffL = sh.cuffR = accent;
    sh.pocket = sh.hem = body;
    if (!sh.splitBack) sh.back = body;
    clearJerseyTemplate();
  } else if (preset === 'jersey') {
    sh.splitSides = false;
    sh.splitBack = true;
    sh.collar = sh.collarIn = sh.placket = sh.pocket = sh.yoke = sh.sleeve = sh.sleeveL = sh.sleeveR = sh.hem = sh.back = accent;
    sh.cuff = sh.cuffL = sh.cuffR = sh.epaulet = '#FF6600';
    if (sh.band < 0.1) sh.band = 0.35;
    addJerseyTemplate();
  }
  syncJerseyTextColors();
}

const ENV_FILES = Object.fromEntries(Object.entries(ENVS).map(([id, e]) => [id, e.file]));
const applyScene = () => stage.setScene(state.scene, ENV_FILES);

const stageEl = $('#stage'), frame = $('#frame');
function layoutFrame() { // size the picture inside the free space, in the chosen shape
  const r = RATIOS[state.scene.ratio];
  stageEl.classList.toggle('boxed', !!r); // boxed: padding keeps the floating buttons off the picture
  const cs = getComputedStyle(stageEl);
  const availW = stageEl.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const availH = stageEl.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  let w = availW, h = availH;
  if (r) {
    w = Math.min(availW, availH * r);
    h = w / r;
  }
  if (w < 2 || h < 2) return;
  frame.classList.toggle('boxed', !!r);
  frame.style.width = w + 'px';
  frame.style.height = h + 'px';
  stage.resize(Math.round(w), Math.round(h));
  updateOutInfo();
}
new ResizeObserver(layoutFrame).observe(stageEl);

// ---------- settings -> controls ----------
const SHAPE_NAMES = { rect: 'Kotak', ellipse: 'Bulat', triangle: 'Segitiga', star: 'Bintang', line: 'Garis' };
function shapeThumbSvg(L) {
  const fill = L.shape === 'line' || L.fillMode === 'none' ? 'none' : (L.fillColor || '#003380');
  const stroke = L.shape === 'line' || L.stroke > 0.001 || L.fillMode === 'none' ? (L.strokeColor || '#14171F') : 'none';
  const sw = L.shape === 'line' ? '3' : '2';
  if (L.shape === 'ornament' && L.ornament) {
    const orn = getOrnament(L.ornament);
    if (orn) {
      const ds = orn.paths.join(' ');
      return `<svg viewBox="0 0 100 100" width="16" height="16"><path d="${ds}" fill="${fill}" fill-rule="evenodd" stroke="${stroke}" stroke-width="6" stroke-linejoin="round"/></svg>`;
    }
  }
  let el = '<rect x="4" y="5" width="16" height="14" rx="2"/>';
  if (L.shape === 'ellipse') el = '<circle cx="12" cy="12" r="8"/>';
  else if (L.shape === 'triangle') el = '<polygon points="12,4 21,20 3,20"/>';
  else if (L.shape === 'star') el = '<polygon points="12,3 14.8,9 21,9.6 16.2,14 17.6,20.5 12,17 6.4,20.5 7.8,14 3,9.6 9.2,9"/>';
  else if (L.shape === 'line') el = '<line x1="3" y1="12" x2="21" y2="12"/>';
  return `<svg viewBox="0 0 24 24" width="16" height="16" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round">${el}</svg>`;
}

let layersKey = '';
function renderLayers() {
  const selList = selectedLayers();
  const selIds = selList.map((l) => l.id);
  const key = JSON.stringify(state.layers.map((l) => [l.id, l.name, l.visible, l.locked, l.text, l.asset, l.shape, l.fillMode, l.fillColor, l.fillColor2, l.strokeColor, l.clipBelow, l.mirror, l.tileMode, l.cols, l.rows, l.groupId])) + selIds.join(',') + (model?.id || '');
  if (key === layersKey) return;
  layersKey = key;
  const list = $('#layers');
  list.replaceChildren();
  for (let i = state.layers.length - 1; i >= 0; i--) { // top-most first, as in the picture
    const L = state.layers[i];
    const isTop = i === state.layers.length - 1;
    const isBot = i === 0;
    const li = document.createElement('li');
    li.dataset.id = L.id;
    li.draggable = true;
    li.className = (selIds.includes(L.id) ? 'on ' : '') + (L.visible ? '' : 'off') + (L.clipBelow ? ' is-clipped' : '');
    const thumb = L.type === 'text' ? icon('text-h-two') : L.type === 'shape' ? shapeThumbSvg(L) : '';
    li.innerHTML = `<button type="button" class="pick" data-act="layer-select"><span class="th">${thumb}</span><span class="nm"></span></button>
      <span class="mox-order-col">
        <button type="button" data-act="layer-up" ${isTop ? 'disabled' : ''} title="Majukan (Ctrl+])" aria-label="Majukan layer">${icon('caret-up')}</button>
        <button type="button" data-act="layer-down" ${isBot ? 'disabled' : ''} title="Mundurkan (Ctrl+[)" aria-label="Mundurkan layer">${icon('caret-down')}</button>
      </span>
      <button type="button" class="sbt-icon-key" data-act="layer-eye" title="${L.visible ? 'Sembunyikan' : 'Tampilkan'}" aria-label="${L.visible ? 'Sembunyikan' : 'Tampilkan'}">${icon(L.visible ? 'eye' : 'eye-slash')}</button>
      <button type="button" class="sbt-icon-key" data-act="layer-lock" title="${L.locked ? 'Buka kunci posisi' : 'Kunci posisi'}" aria-label="${L.locked ? 'Buka kunci posisi' : 'Kunci posisi'}">${icon(L.locked ? 'lock' : 'lock-open')}</button>
      <button type="button" class="sbt-icon-key" data-act="layer-del" title="Hapus" aria-label="Hapus">${icon('trash')}</button>`;
    const nm = $('.nm', li);
    nm.textContent = L.type === 'text' ? L.text.replace(/\s+/g, ' ').trim() || 'Teks kosong' : L.name;
    if (L.groupId) nm.insertAdjacentHTML('beforeend', '<span class="mox-layer-group">Grup</span>');
    if (L.clipBelow) nm.insertAdjacentHTML('beforeend', '<span class="mox-mask-tag">Mask</span>');
    const rMode = lay.repeatModeOf(L);
    if (rMode === 'grid') nm.insertAdjacentHTML('beforeend', `<span class="mox-mask-tag">${L.cols ?? 2}×${L.rows ?? 6}</span>`);
    else if (rMode === 'step') nm.insertAdjacentHTML('beforeend', `<span class="mox-mask-tag">Tangga ${L.cols ?? 2}×${L.rows ?? 6}</span>`);
    else if (rMode === 'full') nm.insertAdjacentHTML('beforeend', '<span class="mox-mask-tag">Penuh</span>');
    if (model?.parts?.atap_depan && (L.mirror === '4way' || L.mirror === '2way')) {
      nm.insertAdjacentHTML('beforeend', `<span class="mox-mask-tag">${L.mirror === '4way' ? '4 Sisi' : '2 Sisi'}</span>`);
    }
    if (L.type === 'image') $('.th', li).style.backgroundImage = `url(${design.thumbUrl(L.asset)})`;
    list.append(li);
  }
  $('#noLayers').hidden = state.layers.length > 0;
  $('#pickHint').hidden = state.layers.length === 0 || selectedLayers().length > 0;
  const selAllBtn = $('#btnSelectAll');
  if (selAllBtn) selAllBtn.hidden = state.layers.length < 2;
  const mLbl = $('#multiCountLabel');
  const activeGroupIds = new Set(selList.map((l) => l.groupId).filter(Boolean));
  const isSingleGroup = selList.length > 1 && activeGroupIds.size === 1 && selList.every((l) => l.groupId);
  if (mLbl) mLbl.textContent = isSingleGroup ? `Grup • ${selList.length} Elemen` : `${selList.length} Elemen Dipilih`;
  const btnMake = $('#btnGroupMake');
  const btnUngroup = $('#btnGroupUngroup');
  if (btnMake) btnMake.disabled = selList.length < 2 || isSingleGroup;
  if (btnUngroup) btnUngroup.disabled = activeGroupIds.size === 0;
  const oName = $('#ornamentActiveName');
  const curS = sel();
  if (oName && curS?.shape === 'ornament') {
    oName.textContent = `Motif: ${getOrnament(curS.ornament)?.name || curS.name || 'Ornamen'}`;
  }
}

// "about 8 x 4 cm on the product", and a warning when the picture is too coarse for that size
function updateSizeInfo() {
  const L = sel(), info = $('#sizeInfo'), warn = $('#sizeWarn');
  warn.hidden = true;
  if (!L || !model.realCm) { info.textContent = ''; return; }
  const h = L.size * model.realCm, w = h * L.aspect;
  const cm = (v) => v.toFixed(1).replace('.', ',');
  info.textContent = `Perkiraan ukuran di produk: ${cm(w)} × ${cm(h)} cm`;
  if (L.type !== 'image') return;
  const dpi = design.assets.get(L.asset).h / (h / 2.54);
  if (dpi < 110) {
    warn.hidden = false;
    warn.textContent = `Gambar ini kecil untuk ukuran tersebut (sekitar ${Math.round(dpi)} dpi), hasil cetak bisa buram. Kecilkan desain atau pakai gambar yang lebih besar.`;
  }
}

function outSize() { // exported picture has the shape of the frame, long side = chosen size
  // the chosen ratio itself, not the on-screen frame: that one is rounded to whole pixels
  const r = RATIOS[state.scene.ratio] || stage.canvas.clientWidth / Math.max(1, stage.canvas.clientHeight);
  const long = Math.min(state.out.size, stage.maxSize);
  return r >= 1 ? [long, Math.round(long / r)] : [Math.round(long * r), long];
}
function updateOutInfo() {
  const [w, h] = outSize();
  $('#outInfo').textContent = `Hasil: ${w} × ${h} piksel`;
  const poEl = $('#printOutInfo');
  if (poEl && model && stage.area) {
    const d = buildDieline(model, stage.area, getCustomDims());
    const fmt = state.printOut?.format || 'pdf';
    const dpi = Number(state.printOut?.dpi) || 150;
    const p = computePrintSize({ dieline: d, area: stage.area, dpi });
    if (fmt === 'svg') {
      poEl.textContent = `Vektor SVG tajam tak terbatas · aset ${Math.min(6000, p.w)} × ${Math.min(6000, p.h)} px`;
    } else if (fmt === 'pdf-multi') {
      poEl.textContent = `PDF 3 halaman (Info & 3D + Blueprint + Artwork ${p.w.toLocaleString('id-ID')}×${p.h.toLocaleString('id-ID')} px)`;
    } else {
      poEl.textContent = `Hasil cetak: ${p.w.toLocaleString('id-ID')} × ${p.h.toLocaleString('id-ID')} px (~${p.effectiveDpi} DPI aktual)`;
    }
  }
}

function syncUI() {
  for (const el of $$('[data-k]')) {
    const v = get(el.dataset.k) ?? el.dataset.def;
    if (el.type === 'checkbox') el.checked = !!v;
    else if (v !== undefined && el.value !== String(v)) el.value = v;
    if (el.type === 'range') syncSliderVisual(el);
    const out = el.closest('label')?.querySelector('output');
    if (out && v !== undefined) out.textContent = (FMT[el.dataset.fmt] || String)(v);
  }
  for (const g of $$('[data-chips]')) {
    const v = String(get(g.dataset.chips) ?? g.dataset.def ?? '');
    for (const b of g.children) b.setAttribute('aria-pressed', String(b.dataset.v === v));
  }
  for (const b of $$('[data-swatch]')) {
    const swPath = (b.dataset.swatch === 'colors.body' && model?.parts?.atap_depan) ? 'colors.tentRoofAll' : b.dataset.swatch;
    b.setAttribute('aria-pressed', String(get(swPath)?.toLowerCase() === b.dataset.v.toLowerCase()));
  }
  syncColorButtons(get, (btn) => btn.dataset.def);
  for (const el of $$('[data-if]')) el.hidden = !test(el.dataset.if);
  for (const b of $('#products').children) b.setAttribute('aria-pressed', String(b.dataset.id === state.product));
  for (const b of $$('#prodQuickStrip button')) b.setAttribute('aria-pressed', String(b.dataset.id === state.product));
  const finCap = $('#finishCap');
  if (finCap) {
    const fPreset = state.finish?.preset;
    const fLabel = fPreset === 'custom' ? 'Atur sendiri' : (FINISHES[fPreset]?.label || 'Bahan');
    finCap.innerHTML = `<strong>${escHtml(fLabel)}</strong><span>Kilap ${Math.round((state.finish?.gloss || 0) * 100)}%</span>`;
  }
  const texCap = $('#textureCap');
  if (texCap) {
    const tPreset = state.texture?.preset || 'none';
    const tLabel = TEXTURES[tPreset]?.label || 'Polos';
    texCap.innerHTML = tPreset === 'none'
      ? `<strong>${escHtml(tLabel)}</strong><span>Tanpa tekstur</span>`
      : `<strong>${escHtml(tLabel)}</strong><span>Serat ${Math.round((state.texture?.strength || 0) * 100)}%</span>`;
  }
  renderLayers();
  updateSizeInfo();
  updateOutInfo();
  refreshBlueprintMeta();
  $('#undo').disabled = hist.i === 0;
  $('#redo').disabled = hist.i === hist.list.length - 1;
}

// A setting changed: pass it on to the stage and refresh the controls.
function changed(path) {
  const top = path.split('.')[0];
  if (top === 'layer') {
    const L = sel();
    if (L?.template) delete L.template;
    if (L?.sample) delete L.sample;
    if (L?.type === 'text') measureText(L);
    if (L?.type === 'shape') {
      L.name = L.shape === 'ornament' ? (getOrnament(L.ornament)?.name || 'Ornamen') : (SHAPE_NAMES[L.shape] || 'Bentuk');
      if (path === 'layer.shape' && L.shape === 'line' && !(L.stroke > 0)) L.stroke = 0.08;
    }
    if (path === 'layer.tileMode' && L) {
      L.tile = L.tileMode !== 'none';
      L.cols ??= 2;
      L.rows ??= 6;
      L.stepShift ??= 0.5;
      if ((L.tileMode === 'grid' || L.tileMode === 'step') && L.size * L.rows > 1.25) {
        L.size = Math.max(0.05, Number((0.72 / L.rows).toFixed(3)));
        if (L.gap == null || L.gap > 0.25) L.gap = 0.06;
      }
    }
    if ((path === 'layer.cols' || path === 'layer.rows') && L) {
      const prop = path.slice(6);
      const val = Math.round(Number(L[prop]) || 1);
      L[prop] = Math.min(16, Math.max(1, val));
    }
    if (path === 'layer.clipBelow' && L?.clipBelow) ensureClipMaskShape(L);
    artDirty = true;
  }
  if (top === 'layers' || top === 'selected' || top === 'pattern') artDirty = true;
  if (path === 'finish.preset' && FINISHES[state.finish.preset]) Object.assign(state.finish, FINISHES[state.finish.preset].v);
  else if (top === 'finish' && path !== 'finish.preset') state.finish.preset = 'custom';
  if (path === 'texture.preset' && TEXTURES[state.texture.preset]) Object.assign(state.texture, TEXTURES[state.texture.preset].v);
  if (path === 'colors.body' && state.shirt.preset !== 'custom') applyShirtPreset(state.shirt.preset);
  if (path === 'shirt.preset') applyShirtPreset(state.shirt.preset);
  else if (path === 'shirt.splitSides') {
    const sh = state.shirt;
    if (sh.splitSides) { sh.sleeveL = sh.sleeveR = sh.sleeve; sh.cuffL = sh.cuffR = sh.cuff; }
    else { sh.sleeve = sh.sleeveR = sh.sleeveL; sh.cuff = sh.cuffR = sh.cuffL; }
  } else if (path === 'shirt.splitBack') {
    if (state.shirt.splitBack) state.shirt.back = state.colors.body;
  } else if (top === 'shirt' && path !== 'shirt.band' && path !== 'shirt.rollL' && path !== 'shirt.rollR') {
    const sh = state.shirt;
    if (!sh.splitSides) { sh.sleeveL = sh.sleeveR = sh.sleeve; sh.cuffL = sh.cuffR = sh.cuff; }
    sh.preset = 'custom';
  }
  if (top === 'colors' || top === 'finish' || top === 'print' || top === 'texture' || top === 'shirt') {
    if (model?.cat === 'apparel') syncJerseyTextColors();
    if (model?.parts?.atap_depan && top === 'colors') artDirty = true;
    applyLook();
    if (viewMode !== '3d' && (top === 'colors' || top === 'shirt')) requestAnimationFrame(() => bp2d.render());
  }
  if (top === 'banner') {
    if (model?.id && (path === 'banner.lengthCm' || path === 'banner.widthCm' || path === 'banner.doubleSide')) {
      delete state.bpDims?.[model.id];
    }
    rebuildBanner();
  }
  if (top === 'k3') {
    if (model?.id && path !== 'k3.mount' && path !== 'k3.poleCm' && path !== 'k3.poleStyle') {
      delete state.bpDims?.[model.id];
    }
    rebuildK3();
  }
  if (top === 'scene') applyScene();
  if (path === 'scene.ratio') { layoutFrame(); stage.refit(); }
  syncUI();
  stage.requestRender();
}

// ---------- undo / redo ----------
// Which element is selected is not a step: clicking around must not fill the history.
const snapshot = () => JSON.stringify({ ...state, selected: null, selectedIds: [] });
const hist = { list: [snapshot()], i: 0 };

function commit() {
  const now = snapshot();
  if (now === hist.list[hist.i]) return;
  hist.list.length = hist.i + 1;
  hist.list.push(now);
  if (hist.list.length > 80) hist.list.shift();
  hist.i = hist.list.length - 1;
  if (!suppressAutoSave) {
    saveDirty = true;
    scheduleAutoSave();
  }
  syncUI();
  syncSaveHeaderUI();
}

async function travel(step) {
  const j = hist.i + step;
  if (j < 0 || j >= hist.list.length) return;
  hist.i = j;
  const keepIds = [...selectedLayers().map((l) => l.id)];
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, JSON.parse(hist.list[j]));
  setSelection(keepIds);
  const m = MODELS.find((x) => x.id === state.product);
  if (!m) state.product = model.id; // that uploaded model was deleted: stay on the product on stage
  else if (m !== model || m.banner || m.k3) {
    const same = m === model;
    if (m.banner) {
      syncBannerModel(m);
      stage.forget(m.id);
    }
    if (m.k3) {
      syncK3Model(m);
      stage.forget(m.id);
    }
    await stage.preload(m);
    stage.showProduct(m, { keepView: same });
    model = m;
    renderCredit(m);
    buildParts();
    buildPlaces();
    refreshBlueprintMeta();
  }
  applyLook();
  applyScene();
  layoutFrame();
  artDirty = true;
  syncUI();
  stage.requestRender();
}

// ---------- products ----------
let loading = 0;
function syncBannerModel(m = model) {
  if (!m?.banner) return;
  const b = state.banner || DEFAULTS.banner;
  const side = b.doubleSide || 'same';
  const panelWcm = Number(b.widthCm) || 80;
  const pm = bannerPanelMetrics(panelWcm, side);
  m.banner = { ...b, widthCm: panelWcm, doubleSide: side };
  m.realCm = Number(b.lengthCm) || 300;
  m.widthCm = pm.totalWcm;
  m.safe = pm.isDiff
    ? { x: pm.pSpan * 0.48, y: 0.48, w: pm.pSpan * 0.72, h: 0.76, y0: 0.04, y1: 0.94 }
    : { x: 0.46, y: 0.48, w: 0.68, h: 0.76, y0: 0.04, y1: 0.94 };
}

async function rebuildBanner() {
  if (!model?.banner) return;
  const prevSide = model.banner.doubleSide || 'same';
  syncBannerModel(model);
  const nextSide = state.banner?.doubleSide || 'same';
  const from = stage.area;
  const switched = lay.remapBannerSideLayers(state.layers, prevSide, nextSide, state.banner?.widthCm || 80, () => 'L' + ++layerSerial);
  if (switched) {
    state.layers = switched;
    sanitizeClipMasks();
    setSelection([]);
  }
  stage.forget(model.id);
  const ticket = ++loading;
  try {
    await stage.preload(model);
  } catch {
    return;
  }
  if (ticket !== loading) return;
  stage.showProduct(model, { keepView: true });
  if (!switched && from) state.layers = lay.remapAll(state.layers, from, stage.area);
  applyLook();
  artDirty = true;
  refreshBlueprintMeta();
  bp2d.resetView();
  syncUI();
  stage.requestRender();
  if (viewMode !== '3d') requestAnimationFrame(() => bp2d.render());
}

const K3_ID_SHAPE = {
  'k3-segitiga': 'segitiga',
  'k3-bulat': 'bulat',
  'spanduk-ring': 'spanduk',
  'k3-aframe': 'aframe',
  'k3-bendera': 'bendera',
};

function syncK3Model(m = model) {
  if (!m?.k3) return;
  const baseShape = K3_ID_SHAPE[m.id] || 'plang';
  const cur = state.k3 || DEFAULTS.k3;
  const merged = { ...DEFAULTS.k3, ...cur, shape: baseShape };
  if (baseShape !== 'plang' && merged.mount === 'double') merged.mount = 'single';
  if (baseShape === 'aframe' && merged.doubleSide === 'mirror') merged.doubleSide = 'same';
  state.k3 = merged;
  const dims = k3Dimensions(merged);
  m.k3 = dims;
  m.widthCm = dims.widthCm;
  m.realCm = dims.heightCm;
  if (baseShape === 'segitiga') {
    m.safe = { x: 0.5, y: 0.62, w: 0.56, h: 0.48, y0: 0.20, y1: 0.92 };
  } else if (baseShape === 'bulat') {
    m.safe = { x: 0.5, y: 0.5, w: 0.68, h: 0.68, y0: 0.12, y1: 0.88 };
  } else if ((baseShape === 'aframe' || baseShape === 'bendera') && dims.doubleSide === 'diff') {
    const pm = bannerPanelMetrics(dims.panelWcm, 'diff');
    m.safe = { x: pm.pSpan * 0.5, y: 0.5, w: pm.pSpan * 0.80, h: 0.80, y0: 0.06, y1: 0.94 };
  } else {
    m.safe = { x: 0.5, y: 0.5, w: 0.84, h: 0.84, y0: 0.04, y1: 0.96 };
  }
}

async function rebuildK3() {
  if (!model?.k3) return;
  const prevShape = model.k3.shape;
  const prevSide = model.k3.doubleSide || 'same';
  const prevPanelW = model.k3.panelWcm || 60;
  syncK3Model(model);
  const nextSide = state.k3?.doubleSide || 'same';
  const from = stage.area;
  const switched = (prevShape === 'aframe' || prevShape === 'bendera')
    ? lay.remapBannerSideLayers(state.layers, prevSide, nextSide, prevPanelW, () => 'L' + ++layerSerial)
    : null;
  if (switched) {
    state.layers = switched;
    sanitizeClipMasks();
    setSelection([]);
  }
  stage.forget(model.id);
  const ticket = ++loading;
  try {
    await stage.preload(model);
  } catch {
    return;
  }
  if (ticket !== loading) return;
  stage.showProduct(model, { keepView: true });
  if (!switched && from) state.layers = lay.remapAll(state.layers, from, stage.area);
  buildParts();
  applyLook();
  artDirty = true;
  refreshBlueprintMeta();
  bp2d.resetView();
  syncUI();
  stage.requestRender();
  if (viewMode !== '3d') requestAnimationFrame(() => bp2d.render());
}

async function setProduct(id, { remap = true } = {}) {
  const m = MODELS.find((x) => x.id === id), from = remap ? stage.area : null, ticket = ++loading;
  if (m?.banner) {
    syncBannerModel(m);
    stage.forget(m.id);
  }
  if (m?.k3) {
    syncK3Model(m);
    stage.forget(m.id);
  }
  try {
    await stage.preload(m);
  } catch (e) {
    toast('Produk ini gagal dimuat. Muat ulang halaman lalu coba lagi.', true);
    return;
  }
  if (ticket !== loading) return; // another product was picked meanwhile
  stage.showProduct(m);
  model = m;
  state.product = id;
  state.finish = { preset: m.finish, ...FINISHES[m.finish].v };
  const tex = m.texture || 'none';
  state.texture = { preset: tex, ...TEXTURES[tex].v };
  if (m.cat !== 'apparel' || state.shirt.preset !== 'jersey') clearJerseyTemplate();
  if (from) state.layers = lay.remapAll(state.layers, from, stage.area);
  if (m.cat === 'apparel' && state.shirt.preset === 'jersey') addJerseyTemplate();
  buildParts();
  buildPlaces();
  renderCredit(m);
  recordRecentProduct(m.id);
  syncActiveProductUI();
  refreshBlueprintMeta();
  bp2d.resetView();
  applyLook();
  artDirty = true;
  syncUI();
  stage.requestRender();
  if (viewMode !== '3d') requestAnimationFrame(() => bp2d.render());
}

function renderCredit(m) {
  const c = m.credit || '';
  const hit = c.match(/^"([^"]+)"\s+oleh\s+([^,]+),\s+([^,]+),\s+via\s+(.+)$/);
  if (hit) {
    $('#creditTitle').textContent = hit[1];
    $('#creditLic').textContent = hit[3].replace(/\s+License$/i, '');
    $('#creditSub').textContent = `${hit[2]} · ${hit[4]}`;
  } else {
    const packEntry = (m && m.packId && typeof installedPacks !== 'undefined') ? installedPacks.get(m.packId) : null;
    $('#creditTitle').textContent = m.name;
    if (packEntry) {
      $('#creditLic').textContent = 'Paket';
      $('#creditSub').textContent = `${c || packEntry.manifest.publisher} · ${packEntry.manifest.name}`;
    } else {
      $('#creditLic').textContent = 'MOXUP';
      $('#creditSub').textContent = c.replace(/\s+dibuat oleh MOXUP$/i, '') || 'Model bawaan MOXUP';
    }
  }
}

function partRowHtml(key, label, defColor) {
  return `<label class="mox-line-row"><span>${label}</span><button type="button" class="mox-color-btn" data-color="colors.parts.${model.id}.${key}" data-title="${label}" data-def="${defColor}"></button></label>`;
}

// Colour pickers for the parts this product has (lid, saucer, cap, base).
function buildParts() {
  const rows = { ...(model.parts || {}), ...(model.zones || {}) };
  if (rows.atap_depan) {
    const roofDef = rows.atap_depan.color || '#ffffff';
    const valDef = rows.poni_depan?.color || '#d92626';
    const sideHtml = [...TENT_ROOF_KEYS, ...TENT_VALANCE_KEYS]
      .filter((k) => rows[k])
      .map((k) => partRowHtml(k, `Warna ${rows[k].label.toLowerCase()}`, rows[k].color))
      .join('');
    const otherHtml = Object.entries(rows)
      .filter(([k]) => !TENT_ROOF_KEYS.includes(k) && !TENT_VALANCE_KEYS.includes(k))
      .map(([k, p]) => partRowHtml(k, `Warna ${p.label.toLowerCase()}`, p.color))
      .join('');
    $('#parts').innerHTML =
      `<label class="mox-line-row"><span>Warna semua atap (4 sisi)</span><button type="button" class="mox-color-btn" data-color="colors.tentRoofAll" data-title="Semua Atap (4 Sisi)" data-def="${roofDef}"></button></label>` +
      `<label class="mox-line-row"><span>Warna semua poni (4 sisi)</span><button type="button" class="mox-color-btn" data-color="colors.tentValanceAll" data-title="Semua Poni (4 Sisi)" data-def="${valDef}"></button></label>` +
      otherHtml +
      `<details class="mox-details" id="tentSideDetails"><summary>Bedakan warna tiap sisi ${icon('caret-down')}</summary><div class="mox-details-body">${sideHtml}</div></details>`;
    return;
  }
  $('#parts').innerHTML = Object.entries(rows)
    .filter(([key]) => {
      if (model?.k3?.mount === 'none' && (key === 'tiang' || (model.k3.shape === 'bendera' && key === 'tali'))) return false;
      if (model?.k3?.shape === 'spanduk' && model.k3.eyelets === 'none' && key === 'ring') return false;
      return true;
    })
    .map(([key, p]) => partRowHtml(key, `Warna ${p.label.toLowerCase()}`, p.color))
    .join('');
}

function buildPlaces() {
  const el = $('#uvPlaces');
  if (!el) return;
  const list = model.places || [];
  el.classList.toggle('mox-places-grid', list.length > 5 || (list.length > 4 && list.some((p) => p.label.length > 8)));
  el.innerHTML = list.map((p, i) =>
    `<button type="button" class="sbt-seg-btn" data-act="place-uv" data-i="${i}">${p.label}</button>`).join('');
}

// ---------- layers ----------
let layerSerial = 0;
function addLayer(props) {
  const L = {
    id: 'L' + ++layerSerial, x: stage.area.wrap ? stage.facingX() : (stage.area.midX ?? 0.5), y: stage.area.midY, rot: 0, opacity: 1, flipX: false, flipY: false,
    visible: true, tile: false, tileMode: 'none', cols: 2, rows: 6, gap: 0.08, brick: false, stepShift: 0.5, mirror: 'none', ...props,
  };
  if (L.type === 'text') measureText(L);
  if (!L.size) L.size = lay.fitSize(L.aspect, stage.area) * (L.type === 'text' ? 0.6 : 1);
  state.layers.push(L);
  setSelection([L.id]);
  return L;
}

// A text layer's box follows its words, font and curve. The letters keep their size:
// when the box gets taller (a new line, more curve) the layer grows with it.
async function ensureLayerFonts(layers = []) {
  if (!document.fonts?.load) return;
  const jobs = [];
  const seen = new Set();
  for (const L of layers || []) {
    if (!L || L.type !== 'text' || !L.font) continue;
    const css = design.fontCss(L, 100);
    if (!seen.has(css)) {
      seen.add(css);
      jobs.push(document.fonts.load(css));
    }
    const base = `400 100px "${L.font}"`;
    if (!seen.has(base)) {
      seen.add(base);
      jobs.push(document.fonts.load(base));
    }
  }
  if (jobs.length) await Promise.allSettled(jobs);
}

function measureText(L) {
  const fitBox = () => {
    const t = design.textBox(L);
    if (L.boxH) L.size *= t.h / L.boxH;
    L.boxH = t.h;
    L.aspect = t.w / t.h;
  };
  fitBox();
  const font = design.fontCss(L, 100);
  if (document.fonts.check(font)) return;
  document.fonts.load(font).then(() => { // fonts load on first use
    fitBox();
    artDirty = true;
    syncUI();
    stage.requestRender();
  }, () => {});
}

const loadImg = (url) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => (img.naturalWidth ? resolve(img) : reject());
  img.onerror = reject;
  img.src = url;
});

async function readImage(file) {
  const url = URL.createObjectURL(file);
  try {
    return await loadImg(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function addImages(files) {
  const at = imageAt;
  imageAt = null;
  let added = 0;
  for (const file of files) {
    let img;
    try {
      img = await readImage(file);
    } catch (e) {
      toast(`"${file.name}" bukan gambar yang bisa dibuka. Pakai PNG, JPG, WebP, atau SVG.`, true);
      continue;
    }
    state.layers = state.layers.filter((l) => !l.sample); // the example makes way for real art
    addLayer({
      type: 'image', asset: design.addAsset(img, file), name: file.name || 'Gambar tempel', aspect: img.naturalWidth / img.naturalHeight,
      bright: 1, contrast: 1, sat: 1, cut: false, cutTol: 0.12, tintMode: 'none', tintColor: '#FF6600', ...at,
    });
    added++;
  }
  if (!added) return;
  showTab('desain');
  changed('layers');
  commit();
  toast(added > 1 ? `${added} gambar ditambahkan` : 'Gambar ditambahkan. Seret di produk untuk memindahkannya.');
}

async function addSample() { // default Subfiksi logo template on first load / reset
  try {
    const img = await loadImg('logos/Logo_Subfiksi_Warna_Panjang_png.png');
    addLayer({
      type: 'image', asset: design.addAsset(img), name: 'Logo Subfiksi',
      aspect: img.naturalWidth / img.naturalHeight, sample: true,
      bright: 1, contrast: 1, sat: 1, cut: false, cutTol: 0.12, tintMode: 'none', tintColor: '#FF6600',
    });
    setSelection([]);
    return;
  } catch {}
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 400;
  const g = c.getContext('2d');
  g.fillStyle = '#FF6600';
  g.fillRect(60, 100, 200, 200);
  g.fillStyle = '#003380';
  g.textBaseline = 'middle';
  g.font = '800 175px "Plus Jakarta Sans", system-ui, sans-serif';
  g.fillText('SUBFIKSI', 300, 205);
  addLayer({ type: 'image', asset: design.addAsset(c), name: 'Logo Subfiksi', aspect: 3, sample: true, bright: 1, contrast: 1, sat: 1, cut: false, cutTol: 0.12, tintMode: 'none', tintColor: '#FF6600' });
  setSelection([]);
}

const mod1 = (v) => ((v % 1) + 1) % 1;
function withLayer(fn) { // run fn on the selected layer, then record it
  const L = sel();
  if (!L) return;
  fn(L);
  changed('layer');
  commit();
}

function createShapeLayer(shape = 'rect', at = {}) {
  const isLine = shape === 'line';
  const aspect = at.aspect ?? (isLine ? 4 : 1);
  return addLayer({
    type: 'shape',
    shape,
    name: SHAPE_NAMES[shape] || 'Bentuk',
    aspect,
    fillMode: 'solid',
    fillColor: '#003380',
    fillColor2: '#FF6600',
    gradAngle: 180,
    stroke: isLine ? 0.08 : 0,
    strokeColor: '#14171F',
    radius: shape === 'rect' ? 0.08 : 0,
    dashed: false,
    size: at.size || (lay.fitSize(aspect, stage.area) * 0.68),
    ...at,
  });
}

function createOrnamentLayer(ornId, at = {}) {
  const orn = getOrnament(ornId);
  if (!orn) return null;
  const aspect = at.aspect ?? orn.aspect ?? 1;
  return addLayer({
    type: 'shape',
    shape: 'ornament',
    ornament: orn.id,
    name: orn.name,
    aspect,
    fillMode: 'solid',
    fillColor: '#003380',
    fillColor2: '#FF6600',
    gradAngle: 180,
    stroke: 0,
    strokeColor: '#14171F',
    radius: 0,
    dashed: false,
    size: at.size || (lay.fitSize(aspect, stage.area) * 0.72),
    ...at,
  });
}

function ensureClipMaskShape(L) {
  let idx = state.layers.indexOf(L) - 1;
  while (idx >= 0 && state.layers[idx].clipBelow) idx--;
  if (idx >= 0 && state.layers[idx].type === 'shape' && state.layers[idx].shape !== 'line') return;
  const sidePx = Math.max(L.size * stage.area.h, L.size * stage.area.h * (L.aspect || 1)) * 1.08;
  const maskSize = Math.min(1.5, sidePx / stage.area.h);
  const mask = {
    id: 'L' + ++layerSerial,
    type: 'shape',
    shape: 'ellipse',
    name: 'Bulat (Mask)',
    x: L.x,
    y: L.y,
    rot: 0,
    size: maskSize,
    aspect: 1,
    opacity: 1,
    flipX: false,
    flipY: false,
    visible: true,
    locked: false,
    tile: false,
    gap: 0.3,
    brick: false,
    fillMode: 'solid',
    fillColor: '#ffffff',
    fillColor2: '#FF6600',
    gradAngle: 180,
    stroke: 0,
    strokeColor: '#14171F',
    radius: 0,
    dashed: false,
  };
  const insertAt = Math.max(0, state.layers.indexOf(L));
  state.layers.splice(insertAt, 0, mask);
  toast('Bentuk bulat ditambahkan di bawahnya sebagai Clipping Mask.');
}

function syncDrawerButtons(open) {
  const tog = $('#toggleDrawer');
  if (tog) {
    tog.classList.toggle('is-active', open);
    tog.setAttribute('aria-pressed', String(open));
  }
  const mBtn = $('#mobileSheetBtn');
  if (mBtn) mBtn.setAttribute('aria-pressed', String(open));
  const mLbl = $('#mobileSheetLabel');
  if (mLbl) mLbl.textContent = open ? 'Sembunyikan Panel' : 'Buka Panel';
}

// ---------- local projects & per-product auto-save ----------
const repo = createProjectRepo();
let activeProjectId = null;
let activeProjectName = '';
let saveDirty = false;
let lastSavedAt = 0;
let lastThumbDataUrl = null;
let autoSaveTimer = null;
let suppressAutoSave = false;
let projDialogTab = 'saved';
let draftProductSet = new Set();
let bannerActionHandler = null;

function canvasToBlob(cv, type = 'image/png', quality = 0.92) {
  return new Promise((resolve) => {
    if (!cv?.toBlob) return resolve(null);
    cv.toBlob((blob) => resolve(blob || null), type, quality);
  });
}

async function imageToBlob(img) {
  if (!img) return null;
  const w = img.naturalWidth || img.width || 0;
  const h = img.naturalHeight || img.height || 0;
  if (!w || !h) return null;
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
  cv.getContext('2d').drawImage(img, 0, 0, w, h);
  return canvasToBlob(cv, 'image/jpeg', 0.9);
}

async function captureProjectThumb() {
  if (!model || !stage.canvas) return lastThumbDataUrl;
  try {
    clean = true;
    artDirty = true;
    const blob = await stage.snapshot(360, 225, 'image/jpeg', 0.82, false);
    clean = false;
    artDirty = true;
    stage.requestRender();
    if (!blob) return lastThumbDataUrl;
    lastThumbDataUrl = await blobToDataUrl(blob);
    return lastThumbDataUrl;
  } catch {
    clean = false;
    artDirty = true;
    stage.requestRender();
    return lastThumbDataUrl;
  }
}

function syncSaveHeaderUI() {
  const lbl = $('#activeProjectLabel');
  if (lbl) lbl.textContent = activeProjectName || model?.name || 'Proyek';
  const led = $('#saveStatusLed');
  if (led) {
    led.classList.toggle('is-dirty', !!saveDirty);
    led.classList.toggle('is-saved', !saveDirty && (!!activeProjectId || !!lastSavedAt));
  }
  const pill = $('#btnProjects');
  if (pill) {
    const statusText = saveDirty ? 'Perubahan tersimpan sebagai draf' : activeProjectName ? `Proyek aktif: ${activeProjectName}` : 'Proyek & Draf Tersimpan';
    pill.title = statusText;
  }
  const autoEl = $('#projAutoStatus');
  if (autoEl) {
    if (activeProjectName) {
      autoEl.textContent = saveDirty
        ? `Proyek "${activeProjectName}" punya perubahan baru (draf aman).`
        : `Proyek "${activeProjectName}" tersimpan${lastSavedAt ? ' · ' + formatShortDate(lastSavedAt) : ''}.`;
    } else if (lastSavedAt) {
      autoEl.textContent = `Draf ${model?.name || ''} tersimpan otomatis · ${formatShortDate(lastSavedAt)}.`;
    } else {
      autoEl.textContent = 'Draf desain otomatis tersimpan di browser ini.';
    }
  }
}

function syncDraftDots() {
  const products = $('#products');
  if (products) {
    for (const btn of products.children) {
      btn.dataset.draft = draftProductSet.has(btn.dataset.id) ? '1' : '0';
    }
  }
  for (const btn of $$('#prodQuickStrip button')) {
    btn.dataset.draft = draftProductSet.has(btn.dataset.id) ? '1' : '0';
  }
}

async function buildRecordPayload({ withThumb = false } = {}) {
  const snap = extractProductSnapshot(state);
  const refIds = collectReferencedAssetIds(snap.layers);
  const assetList = [];
  for (const id of refIds) {
    const a = design.assets.get(id);
    if (!a) continue;
    const blob = a.rawFile instanceof Blob ? a.rawFile : await canvasToBlob(a.src, 'image/png');
    if (!blob) continue;
    assetList.push({ id, fileName: a.fileName || a.rawFile?.name || '', width: a.w, height: a.h, blob });
  }
  let scenePhotoBlob = null;
  if (snap.scene?.bg === 'photo') {
    const img = stage.getPhotoImage?.();
    if (img) scenePhotoBlob = await imageToBlob(img);
  }
  const thumbDataUrl = withThumb ? await captureProjectThumb() : lastThumbDataUrl;
  return {
    productId: snap.product,
    productName: model?.name || snap.product,
    state: snap,
    assets: assetList,
    scenePhotoBlob,
    thumbDataUrl: thumbDataUrl || null,
    projectId: activeProjectId,
    projectName: activeProjectName,
  };
}

async function saveCurrentDraft({ withThumb = false } = {}) {
  if (!model || model.custom) return null;
  const meaningful = hasMeaningfulWork(state, model, DEFAULTS);
  if (!meaningful && !draftProductSet.has(model.id)) {
    saveDirty = false;
    syncSaveHeaderUI();
    return null;
  }
  const payload = await buildRecordPayload({ withThumb });
  if (!meaningful) {
    await repo.deleteDraft(model.id).catch(() => {});
    draftProductSet.delete(model.id);
    syncDraftDots();
    saveDirty = false;
    syncSaveHeaderUI();
    return null;
  }
  const rec = await repo.saveDraft(payload);
  lastSavedAt = rec?.updatedAt || Date.now();
  draftProductSet.add(model.id);
  syncDraftDots();
  await repo.setSession({ lastProduct: model.id, activeProjectId, activeProjectName }).catch(() => {});
  if (!activeProjectId) saveDirty = false;
  syncSaveHeaderUI();
  return rec;
}

function scheduleAutoSave() {
  if (suppressAutoSave) return;
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => {
    saveCurrentDraft({ withThumb: false }).catch(() => {});
  }, 850);
}

function mergeRestoredState(saved) {
  const base = clone(DEFAULTS);
  const s = saved || {};
  for (const k of ['product', 'selected', 'bpDims']) {
    if (s[k] !== undefined) base[k] = clone(s[k]);
  }
  for (const k of ['colors', 'shirt', 'banner', 'finish', 'texture', 'print', 'pattern', 'scene', 'out', 'printOut']) {
    if (s[k] && typeof s[k] === 'object') Object.assign(base[k], clone(s[k]));
  }
  if (Array.isArray(s.layers)) base.layers = clone(s.layers);
  base.selected = null;
  return base;
}

async function restoreRecord(rec, { isProject = false } = {}) {
  if (!rec?.state) return false;
  const targetId = rec.productId || rec.state.product || MODELS[0].id;
  const m = MODELS.find((x) => x.id === targetId);
  if (!m) {
    toast(`Produk "${rec.productName || targetId}" belum tersedia. Jika berasal dari paket, pasang dulu Paket Mockup (.moxpack) terkait; model GLB unggahan sendiri perlu diunggah ulang.`, true);
    return false;
  }
  suppressAutoSave = true;
  clearTimeout(autoSaveTimer);
  try {
    design.clearAssets();
    for (const a of rec.assets || []) {
      if (!a?.blob || !a.id) continue;
      let fileOrBlob = a.blob;
      try {
        fileOrBlob = new File([a.blob], a.fileName || `${a.id}.png`, { type: a.blob.type || 'image/png' });
      } catch {}
      try {
        const img = await readImage(fileOrBlob);
        design.putAsset(a.id, img, fileOrBlob);
      } catch {}
    }

    const next = mergeRestoredState(rec.state);
    next.product = m.id;
    for (const k of Object.keys(state)) delete state[k];
    Object.assign(state, next);
    layerSerial = Math.max(layerSerial, maxLayerSerial(state.layers));
    await ensureLayerFonts(state.layers);

    if (state.scene?.bg === 'photo' && rec.scenePhotoBlob) {
      try {
        stage.setPhoto(await readImage(rec.scenePhotoBlob));
      } catch {
        stage.clearPhoto();
        state.scene.bg = 'solid';
      }
    } else {
      stage.clearPhoto();
      if (state.scene?.bg === 'photo') state.scene.bg = 'solid';
    }

    const ticket = ++loading;
    if (m.banner) {
      syncBannerModel(m);
      stage.forget(m.id);
    }
    if (m.k3) {
      syncK3Model(m);
      stage.forget(m.id);
    }
    await stage.preload(m);
    if (ticket !== loading) return false;
    stage.showProduct(m);
    model = m;
    renderCredit(m);
    buildParts();
    buildPlaces();
    applyLook();
    applyScene();
    layoutFrame();
    refreshBlueprintMeta();
    bp2d.resetView();

    activeProjectId = isProject ? rec.id : (rec.projectId || null);
    activeProjectName = isProject ? (rec.name || '') : (rec.projectName || '');
    lastThumbDataUrl = rec.thumbDataUrl || null;
    lastSavedAt = rec.updatedAt || Date.now();
    saveDirty = false;
    hist.list = [snapshot()];
    hist.i = 0;
    artDirty = true;
    syncUI();
    syncSaveHeaderUI();
    stage.requestRender();
    if (viewMode !== '3d') requestAnimationFrame(() => bp2d.render());
    await repo.setSession({ lastProduct: m.id, activeProjectId, activeProjectName }).catch(() => {});
    return true;
  } finally {
    suppressAutoSave = false;
  }
}

async function applyCleanProduct(newId) {
  const m = MODELS.find((x) => x.id === newId);
  if (!m) return false;
  suppressAutoSave = true;
  clearTimeout(autoSaveTimer);
  try {
    design.clearAssets();
    stage.clearPhoto();
    const cleanState = buildCleanProductState(newId, m, DEFAULTS);
    for (const k of Object.keys(state)) delete state[k];
    Object.assign(state, cleanState);
    activeProjectId = null;
    activeProjectName = '';
    lastThumbDataUrl = null;
    lastSavedAt = 0;
    saveDirty = false;
    await setProduct(newId, { remap: false });
    applyScene();
    layoutFrame();
    hist.list = [snapshot()];
    hist.i = 0;
    syncUI();
    syncSaveHeaderUI();
    await repo.setSession({ lastProduct: newId, activeProjectId: null, activeProjectName: '' }).catch(() => {});
    return true;
  } finally {
    suppressAutoSave = false;
  }
}

async function switchProduct(newId) {
  if (!newId || newId === state.product) return;
  const oldId = state.product;
  const oldModel = model;
  const oldName = oldModel?.name || oldId;
  clearTimeout(autoSaveTimer);

  let savedOldDraft = false;
  if (oldModel && !oldModel.custom && hasMeaningfulWork(state, oldModel, DEFAULTS)) {
    const rec = await saveCurrentDraft({ withThumb: true }).catch(() => null);
    savedOldDraft = !!rec;
  }

  const existingDraft = await repo.getDraft(newId).catch(() => null);
  if (existingDraft) {
    const ok = await restoreRecord(existingDraft, { isProject: false });
    if (ok) {
      toast(`Draf ${model.name} dipulihkan.`, false, null, null, {
        label: 'Kanvas Bersih',
        onClick: () => clearCurrentCanvasToFresh(),
      });
    }
    return;
  }

  await applyCleanProduct(newId);
  if (savedOldDraft) {
    toast(`Draf ${oldName} tersimpan otomatis.`, false, null, null, {
      label: `Simpan ${oldName}`,
      onClick: () => promoteDraftToProject(oldId),
    });
  }
}

async function clearCurrentCanvasToFresh() {
  if (!model) return;
  const currentId = model.id;
  await repo.deleteDraft(currentId).catch(() => {});
  draftProductSet.delete(currentId);
  syncDraftDots();
  await applyCleanProduct(currentId);
  toast(`Kanvas ${model.name} dibersihkan.`);
}

async function promoteDraftToProject(productId) {
  const draft = await repo.getDraft(productId).catch(() => null);
  if (!draft) {
    openProjectsModal();
    return;
  }
  const saved = await repo.saveProject({
    name: defaultProjectName(draft.productName || draft.productId),
    productId: draft.productId,
    productName: draft.productName,
    state: draft.state,
    assets: draft.assets,
    scenePhotoBlob: draft.scenePhotoBlob || null,
    thumbDataUrl: draft.thumbDataUrl || null,
  });
  draft.projectId = saved.id;
  draft.projectName = saved.name;
  await repo.saveDraft(draft).catch(() => {});
  toast(`"${saved.name}" disimpan ke daftar Proyek.`);
  if ($('#projectsDialog')?.open) renderProjectsModal();
}

async function saveCurrentProject({ saveAs = false, explicitName = '' } = {}) {
  if (!model) return null;
  if (model.custom) {
    toast('Model GLB unggahan sendiri belum bisa disimpan ke daftar Proyek.', true);
    return null;
  }
  const typed = String(explicitName || '').trim();
  const name = typed || (!saveAs && activeProjectName) || defaultProjectName(model.name);
  const payload = await buildRecordPayload({ withThumb: true });
  const existing = (!saveAs && activeProjectId) ? await repo.getProject(activeProjectId).catch(() => null) : null;
  const saved = await repo.saveProject({
    ...(existing ? { id: existing.id, createdAt: existing.createdAt } : {}),
    name,
    productId: payload.productId,
    productName: payload.productName,
    state: payload.state,
    assets: payload.assets,
    scenePhotoBlob: payload.scenePhotoBlob,
    thumbDataUrl: payload.thumbDataUrl,
  });
  activeProjectId = saved.id;
  activeProjectName = saved.name;
  lastSavedAt = saved.updatedAt;
  saveDirty = false;
  await repo.saveDraft({
    ...payload,
    projectId: saved.id,
    projectName: saved.name,
    updatedAt: saved.updatedAt,
  }).catch(() => {});
  draftProductSet.add(model.id);
  syncDraftDots();
  await repo.setSession({ lastProduct: model.id, activeProjectId, activeProjectName }).catch(() => {});
  syncSaveHeaderUI();
  return saved;
}

function downloadBlobFile(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function exportProjectRecord(rec) {
  const encoded = await encodeProjectFile(rec);
  const safeName = (rec.name || rec.productName || 'moxup').trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-') || 'proyek-moxup';
  const blob = new Blob([JSON.stringify(encoded, null, 2)], { type: 'application/json' });
  downloadBlobFile(blob, `${safeName}.moxup`);
}

async function importProjectFromFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const decoded = decodeProjectFile(text);
    const saved = await repo.saveProject(decoded);
    const ok = await restoreRecord(saved, { isProject: true });
    if (ok) {
      await repo.saveDraft({ ...(await buildRecordPayload({ withThumb: false })), projectId: saved.id, projectName: saved.name }).catch(() => {});
      draftProductSet.add(model.id);
      syncDraftDots();
      $('#projectsDialog')?.close();
      toast(`Proyek "${saved.name}" dimuat.`);
    }
  } catch (err) {
    toast('File proyek tidak bisa dibaca. Pastikan memilih file .moxup yang valid.', true);
  }
}

const pdfOrder = [];
const pdfTitleMap = new Map();
const cardPickKey = (card) => `${card?.dataset?.kind === 'saved' ? 'proj' : 'draft'}:${card?.dataset?.id || ''}`;
const hasPdfKey = (key) => pdfOrder.includes(key);
const addPdfKey = (key) => { if (key && !pdfOrder.includes(key)) pdfOrder.push(key); };
const removePdfKey = (key) => {
  const idx = pdfOrder.indexOf(key);
  if (idx >= 0) pdfOrder.splice(idx, 1);
};
const movePdfKey = (key, delta) => {
  const idx = pdfOrder.indexOf(key);
  const to = idx + delta;
  if (idx < 0 || to < 0 || to >= pdfOrder.length) return;
  const [item] = pdfOrder.splice(idx, 1);
  pdfOrder.splice(to, 0, item);
};
const reorderPdfKeys = (fromKey, toKey) => {
  const fromIdx = pdfOrder.indexOf(fromKey);
  const toIdx = pdfOrder.indexOf(toKey);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
  const [item] = pdfOrder.splice(fromIdx, 1);
  pdfOrder.splice(toIdx, 0, item);
};

let dragPdfKey = null;
function renderProjOrderStrip() {
  const bar = $('#projOrderBar');
  const list = $('#projOrderList');
  const cnt = $('#projOrderCount');
  if (!bar || !list) return;
  bar.hidden = pdfOrder.length === 0;
  if (cnt) cnt.textContent = String(pdfOrder.length);
  if (!pdfOrder.length) {
    list.replaceChildren();
    return;
  }
  const frag = document.createDocumentFragment();
  pdfOrder.forEach((key, idx) => {
    const chip = document.createElement('div');
    chip.className = 'mox-proj-chip';
    chip.draggable = true;
    chip.dataset.pick = key;
    const title = pdfTitleMap.get(key) || key.split(':').slice(1).join(':') || `Item ${idx + 1}`;

    const num = document.createElement('span');
    num.className = 'mox-proj-chip-num';
    num.textContent = String(idx + 1);

    const nameEl = document.createElement('span');
    nameEl.className = 'mox-proj-chip-name';
    nameEl.textContent = title;
    nameEl.title = `Halaman ${idx + 1}: ${title}`;

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'mox-proj-chip-btn';
    prevBtn.dataset.act = 'proj-order-prev';
    prevBtn.dataset.pick = key;
    prevBtn.disabled = idx === 0;
    prevBtn.title = 'Geser ke halaman sebelumnya';
    prevBtn.textContent = '◀';

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'mox-proj-chip-btn';
    nextBtn.dataset.act = 'proj-order-next';
    nextBtn.dataset.pick = key;
    nextBtn.disabled = idx === pdfOrder.length - 1;
    nextBtn.title = 'Geser ke halaman berikutnya';
    nextBtn.textContent = '▶';

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'mox-proj-chip-btn is-rm';
    rmBtn.dataset.act = 'proj-order-remove';
    rmBtn.dataset.pick = key;
    rmBtn.title = 'Hapus dari urutan PDF';
    rmBtn.textContent = '×';

    chip.append(num, nameEl, prevBtn, nextBtn, rmBtn);
    frag.append(chip);
  });
  list.replaceChildren(frag);
  if (!list.dataset.dndBound) {
    list.dataset.dndBound = '1';
    list.addEventListener('dragstart', (e) => {
      const chip = e.target.closest('.mox-proj-chip');
      if (!chip) return;
      dragPdfKey = chip.dataset.pick || null;
      chip.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', dragPdfKey || '');
      }
    });
    list.addEventListener('dragover', (e) => {
      if (!dragPdfKey) return;
      const chip = e.target.closest('.mox-proj-chip');
      if (!chip || chip.dataset.pick === dragPdfKey) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      for (const el of $$('.mox-proj-chip.is-drop-target', list)) el.classList.remove('is-drop-target');
      chip.classList.add('is-drop-target');
    });
    list.addEventListener('dragleave', (e) => {
      const chip = e.target.closest('.mox-proj-chip');
      if (chip) chip.classList.remove('is-drop-target');
    });
    list.addEventListener('drop', (e) => {
      const chip = e.target.closest('.mox-proj-chip');
      for (const el of $$('.mox-proj-chip.is-drop-target', list)) el.classList.remove('is-drop-target');
      if (!chip || !dragPdfKey) return;
      e.preventDefault();
      const targetKey = chip.dataset.pick;
      if (targetKey && targetKey !== dragPdfKey) {
        reorderPdfKeys(dragPdfKey, targetKey);
        dragPdfKey = null;
        syncProjPdfBar();
      }
    });
    list.addEventListener('dragend', () => {
      dragPdfKey = null;
      for (const el of $$('.mox-proj-chip.is-dragging, .mox-proj-chip.is-drop-target', list)) {
        el.classList.remove('is-dragging', 'is-drop-target');
      }
    });
  }
}

function syncProjCardPickState() {
  for (const c of $$('#projList .mox-proj-card')) {
    const k = cardPickKey(c);
    const pageIdx = pdfOrder.indexOf(k);
    const on = pageIdx >= 0;
    c.classList.toggle('is-picked', on);
    const pb = $('.mox-proj-pick-btn', c);
    if (pb) {
      pb.setAttribute('aria-pressed', String(on));
      pb.textContent = on ? `✓ Hal. ${pageIdx + 1}` : '+ Pilih PDF';
    }
  }
}

function syncProjPdfBar() {
  const btn = $('#btnProjPdfExport');
  const lbl = $('#btnProjPdfLabel');
  const pickAllBtn = $('#btnProjPickAll');
  const n = pdfOrder.length;
  if (lbl && !btn?.dataset.busy) lbl.textContent = `Unduh Preview PDF (${n})`;
  if (btn && !btn.dataset.busy) btn.disabled = n === 0;
  if (pickAllBtn) {
    const cards = $$('#projList .mox-proj-card');
    const allPicked = cards.length > 0 && cards.every((c) => hasPdfKey(cardPickKey(c)));
    pickAllBtn.textContent = allPicked ? 'Batal Pilih' : 'Pilih Semua';
    pickAllBtn.hidden = cards.length === 0;
  }
  syncProjCardPickState();
  renderProjOrderStrip();
}

async function renderProjectsModal() {
  const [projects, drafts] = await Promise.all([repo.listProjects().catch(() => []), repo.listDrafts().catch(() => [])]);
  pdfTitleMap.clear();
  for (const p of projects) pdfTitleMap.set(`proj:${p.id}`, p.name || p.productName || 'Tanpa Nama');
  for (const d of drafts) pdfTitleMap.set(`draft:${d.productId}`, `Draf ${d.productName || d.productId}`);
  $('#projSavedCount').textContent = String(projects.length);
  $('#projDraftCount').textContent = String(drafts.length);
  for (const b of $$('.mox-proj-tabs [data-tab]')) {
    const on = b.dataset.tab === projDialogTab;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-selected', String(on));
  }
  const input = $('#projNameInput');
  if (input && document.activeElement !== input) {
    input.value = activeProjectName || '';
    input.placeholder = `Beri nama (mis. ${defaultProjectName(model?.name || 'Desain')})`;
  }
  $('#btnProjSaveLabel').textContent = activeProjectId ? 'Perbarui Proyek' : 'Simpan Proyek';
  $('#btnProjSaveAs').hidden = !activeProjectId;
  syncSaveHeaderUI();

  const items = projDialogTab === 'saved' ? projects : drafts;
  const grid = $('#projList');
  const empty = $('#projEmpty');
  grid.replaceChildren();
  if (!items.length) {
    empty.hidden = false;
    empty.textContent = projDialogTab === 'saved'
      ? 'Belum ada proyek tersimpan. Beri nama desain di atas lalu klik Simpan Proyek agar selalu aman dan mudah dibuka ulang.'
      : 'Belum ada draf per-produk. Desain yang Anda buat di tiap produk akan otomatis tercatat di sini saat Anda bekerja atau berganti produk.';
    syncProjPdfBar();
    return;
  }
  empty.hidden = true;
  for (const item of items) {
    const isSaved = projDialogTab === 'saved';
    const itemId = isSaved ? item.id : item.productId;
    const pickKey = `${isSaved ? 'proj' : 'draft'}:${itemId}`;
    const pageIdx = pdfOrder.indexOf(pickKey);
    const isPicked = pageIdx >= 0;
    const isCurrent = isSaved ? (item.id === activeProjectId) : (item.productId === state.product);
    const card = document.createElement('article');
    card.className = 'mox-proj-card' + (isCurrent ? ' is-current' : '') + (isPicked ? ' is-picked' : '');
    card.dataset.id = itemId;
    card.dataset.kind = isSaved ? 'saved' : 'draft';

    const thumb = document.createElement('div');
    thumb.className = 'mox-proj-thumb';
    if (item.thumbDataUrl) {
      const img = document.createElement('img');
      img.src = item.thumbDataUrl;
      img.alt = '';
      thumb.append(img);
    } else {
      const ph = document.createElement('span');
      ph.className = 'mox-proj-thumb-ph';
      ph.textContent = item.productName || item.productId || 'MOXUP';
      thumb.append(ph);
    }
    const badge = document.createElement('span');
    badge.className = 'mox-proj-badge';
    badge.textContent = item.productName || item.productId || 'Produk';
    thumb.append(badge);
    if (isCurrent) {
      const cur = document.createElement('span');
      cur.className = 'mox-proj-active-pill';
      cur.textContent = 'Terbuka';
      thumb.append(cur);
    }
    const pickBtn = document.createElement('button');
    pickBtn.type = 'button';
    pickBtn.className = 'mox-proj-pick-btn';
    pickBtn.dataset.act = 'proj-toggle-pick';
    pickBtn.dataset.pick = pickKey;
    pickBtn.setAttribute('aria-pressed', String(isPicked));
    pickBtn.title = 'Pilih item ini untuk digabung ke PDF Pratinjau Desain';
    pickBtn.textContent = isPicked ? `✓ Hal. ${pageIdx + 1}` : '+ Pilih PDF';
    thumb.append(pickBtn);

    const body = document.createElement('div');
    body.className = 'mox-proj-body';
    const title = document.createElement('div');
    title.className = 'mox-proj-title';
    title.textContent = isSaved ? (item.name || 'Tanpa Nama') : (`Draf ${item.productName || item.productId}`);
    const meta = document.createElement('div');
    meta.className = 'mox-proj-meta';
    const count = item.state?.layers?.filter((l) => !l.sample).length ?? (item.layerCount || 0);
    meta.textContent = `${count} elemen · ${formatShortDate(item.updatedAt)}`;
    body.append(title, meta);

    const actions = document.createElement('div');
    actions.className = 'mox-proj-actions';
    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'sbt-btn-ceramic sbt-btn--sm mox-proj-open';
    openBtn.dataset.act = 'proj-open';
    openBtn.textContent = isCurrent ? 'Sedang Dibuka' : 'Buka';
    actions.append(openBtn);

    const expBtn = document.createElement('button');
    expBtn.type = 'button';
    expBtn.className = 'sbt-icon-key';
    expBtn.dataset.act = 'proj-export-item';
    expBtn.title = 'Ekspor ke file .moxup';
    expBtn.setAttribute('aria-label', 'Ekspor ke file .moxup');
    expBtn.innerHTML = icon('floppy-disk');
    actions.append(expBtn);

    if (isSaved) {
      const dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.className = 'sbt-icon-key';
      dupBtn.dataset.act = 'proj-dup-item';
      dupBtn.title = 'Duplikat proyek';
      dupBtn.setAttribute('aria-label', 'Duplikat proyek');
      dupBtn.innerHTML = icon('copy');
      actions.append(dupBtn);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'sbt-icon-key';
    delBtn.dataset.act = 'proj-del-item';
    delBtn.title = isSaved ? 'Hapus proyek' : 'Hapus draf';
    delBtn.setAttribute('aria-label', isSaved ? 'Hapus proyek' : 'Hapus draf');
    delBtn.innerHTML = icon('trash');
    actions.append(delBtn);

    card.append(thumb, body, actions);
    grid.append(card);
  }
  syncProjPdfBar();
}

async function openProjectsModal({ focusInput = false } = {}) {
  const dlg = $('#projectsDialog');
  if (!dlg) return;
  if (!dlg.open) dlg.showModal();
  await renderProjectsModal();
  if (model && !model.custom && hasMeaningfulWork(state, model, DEFAULTS)) {
    saveCurrentDraft({ withThumb: true }).then(() => {
      if (dlg.open) renderProjectsModal();
    }).catch(() => {});
  }
  if (focusInput) {
    const inp = $('#projNameInput');
    inp?.focus();
    inp?.select();
  }
}

// ---------- buttons ----------
function showTab(name) {
  const side = $('#side');
  if (side?.classList.contains('is-collapsed')) {
    side.classList.remove('is-collapsed');
    syncDrawerButtons(true);
  }
  for (const b of $$('.tabs button[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
  for (const p of $$('.panel')) p.hidden = p.id !== 'tab-' + name;
}

function toast(msg, bad, btn, tempText, action = null) {
  if (btn && tempText) window.SubtilsUI?.flashButton(btn, tempText);
  if (bad && $('#side')?.classList.contains('is-collapsed')) {
    $('#side').classList.remove('is-collapsed');
    syncDrawerButtons(true);
  }
  const actBtn = $('#statusBannerAction');
  if (actBtn) {
    if (action?.label && typeof action.onClick === 'function') {
      bannerActionHandler = action.onClick;
      actBtn.textContent = action.label;
      actBtn.hidden = false;
    } else {
      bannerActionHandler = null;
      actBtn.hidden = true;
    }
  }
  window.SubtilsUI?.setBanner('#statusBanner', msg, bad ? 'editing' : 'info');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    bannerActionHandler = null;
    if (actBtn) actBtn.hidden = true;
    window.SubtilsUI?.setBanner('#statusBanner', '');
  }, action ? 6800 : bad ? 6500 : 3600);
}

// Renders the picture as it is on screen, without editing aids. Resolves to a Blob.
function renderPicture(format) {
  const f = FORMATS[format], [w, h] = outSize();
  clean = true;
  artDirty = true;
  const done = stage.snapshot(w, h, f.mime, state.out.quality, f.alpha && (state.out.transparent || state.scene.bg === 'transparent'));
  clean = false;
  artDirty = true;
  stage.requestRender();
  return done;
}

let subfiksiLogoPromise = null;
function loadSubfiksiLogo() {
  if (subfiksiLogoPromise) return subfiksiLogoPromise;
  subfiksiLogoPromise = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = './logos/Logo_Subfiksi_Warna_Panjang_png.png';
  });
  return subfiksiLogoPromise;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const host = $('#projectsDialog')?.open ? $('#projectsDialog') : document.body;
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  host.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 90000);
  return url;
}

async function captureClean3dCanvas() {
  try {
    clean = true;
    artDirty = true;
    const shots = [];
    for (const pose of PREVIEW_POSES) {
      const cv = stage.snapshotCanvas(840, 630, pose);
      if (cv && cv.width > 0 && cv.height > 0) shots.push({ label: pose.label, canvas: cv });
    }
    clean = false;
    artDirty = true;
    stage.requestRender();
    if (shots.length) return buildPreviewCollageCanvas(shots);
    return null;
  } catch {
    clean = false;
    artDirty = true;
    stage.requestRender();
    return null;
  }
}

const ACTIONS = {
  tab: (b) => showTab(b.dataset.tab),
  'toggle-drawer': () => {
    const side = $('#side');
    if (!side) return;
    const collapsing = !side.classList.contains('is-collapsed');
    side.classList.toggle('is-collapsed', collapsing);
    syncDrawerButtons(!collapsing);
    requestAnimationFrame(() => {
      layoutFrame();
      if (viewMode !== '2d') stage.refit?.();
      if (viewMode !== '3d') bp2d.render();
    });
  },
  'dismiss-banner': () => {
    clearTimeout(toast.timer);
    bannerActionHandler = null;
    const actBtn = $('#statusBannerAction');
    if (actBtn) actBtn.hidden = true;
    window.SubtilsUI?.setBanner('#statusBanner', '');
  },
  'banner-action': () => {
    const fn = bannerActionHandler;
    ACTIONS['dismiss-banner']();
    fn?.();
  },
  'open-projects': () => openProjectsModal(),
  'save-project': async (b) => {
    if (activeProjectId) {
      const saved = await saveCurrentProject({ saveAs: false });
      if (saved) toast(`Proyek "${saved.name}" diperbarui.`, false, b, 'Tersimpan');
    } else {
      await openProjectsModal({ focusInput: true });
    }
  },
  'proj-save-current': async (b) => {
    const name = $('#projNameInput')?.value?.trim();
    const saved = await saveCurrentProject({ saveAs: false, explicitName: name });
    if (!saved) return;
    await renderProjectsModal();
    toast(`Proyek "${saved.name}" tersimpan.`, false, b, 'Tersimpan');
  },
  'proj-save-as': async (b) => {
    const typed = $('#projNameInput')?.value?.trim();
    const name = (typed && typed !== activeProjectName) ? typed : `${activeProjectName || model?.name || 'Desain'} (Salinan)`;
    const saved = await saveCurrentProject({ saveAs: true, explicitName: name });
    if (!saved) return;
    await renderProjectsModal();
    toast(`Disimpan sebagai proyek baru "${saved.name}".`, false, b, 'Tersimpan');
  },
  'proj-new-clean': async () => {
    const dlg = $('#projectsDialog');
    const wasOpen = !!dlg?.open;
    if (wasOpen) dlg.close();
    if (hasMeaningfulWork(state, model, DEFAULTS)) {
      const ok = await window.SubtilsUI.confirm({
        title: 'Mulai kanvas bersih?',
        message: `Desain saat ini pada ${model?.name || 'produk ini'} akan dikosongkan. Proyek yang sudah Anda simpan di daftar Proyek tetap aman.`,
        confirmText: 'Bersihkan Kanvas',
        cancelText: 'Batal',
        tone: 'info',
      });
      if (!ok) {
        if (wasOpen) openProjectsModal();
        return;
      }
    }
    await clearCurrentCanvasToFresh();
  },
  'proj-export-file': async (b) => {
    if (!model) return;
    const payload = await buildRecordPayload({ withThumb: true });
    await exportProjectRecord({
      ...payload,
      name: $('#projNameInput')?.value?.trim() || activeProjectName || defaultProjectName(model.name),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    toast('File backup proyek (.moxup) diunduh.', false, b, 'Diunduh');
  },
  'proj-import-file': () => $('#projectFile')?.click(),
  'proj-tab': (b) => {
    projDialogTab = b.dataset.tab === 'drafts' ? 'drafts' : 'saved';
    renderProjectsModal();
  },
  'proj-open': async (b) => {
    const card = b.closest('.mox-proj-card');
    if (!card) return;
    if (card.dataset.kind === 'saved') {
      const rec = await repo.getProject(card.dataset.id).catch(() => null);
      if (rec && await restoreRecord(rec, { isProject: true })) {
        $('#projectsDialog')?.close();
        toast(`Proyek "${rec.name}" dibuka.`);
      }
    } else {
      const rec = await repo.getDraft(card.dataset.id).catch(() => null);
      if (rec && await restoreRecord(rec, { isProject: false })) {
        $('#projectsDialog')?.close();
        toast(`Draf ${rec.productName || rec.productId} dibuka.`);
      }
    }
  },
  'proj-export-item': async (b) => {
    const card = b.closest('.mox-proj-card');
    if (!card) return;
    const rec = card.dataset.kind === 'saved'
      ? await repo.getProject(card.dataset.id).catch(() => null)
      : await repo.getDraft(card.dataset.id).catch(() => null);
    if (!rec) return;
    await exportProjectRecord({ ...rec, name: rec.name || `Draf-${rec.productName || rec.productId}` });
    toast('File proyek (.moxup) diunduh.', false, b, 'OK');
  },
  'proj-dup-item': async (b) => {
    const card = b.closest('.mox-proj-card');
    if (!card || card.dataset.kind !== 'saved') return;
    const copy = await repo.duplicateProject(card.dataset.id).catch(() => null);
    if (copy) {
      await renderProjectsModal();
      toast(`Proyek digandakan menjadi "${copy.name}".`);
    }
  },
  'proj-del-item': async (b) => {
    const card = b.closest('.mox-proj-card');
    if (!card) return;
    const kind = card.dataset.kind;
    const id = card.dataset.id;
    const dlg = $('#projectsDialog');
    dlg?.close();
    const ok = await window.SubtilsUI.confirm({
      title: kind === 'saved' ? 'Hapus proyek tersimpan?' : 'Hapus draf produk?',
      message: kind === 'saved' ? 'Proyek yang dihapus dari daftar browser tidak bisa dikembalikan (kecuali Anda punya file .moxup).' : 'Draf otomatis untuk produk ini akan dihapus.',
      confirmText: 'Ya, hapus',
      cancelText: 'Batal',
      tone: 'warning',
    });
    if (ok) {
      removePdfKey(`${kind === 'saved' ? 'proj' : 'draft'}:${id}`);
      if (kind === 'saved') {
        await repo.deleteProject(id).catch(() => {});
        if (activeProjectId === id) {
          activeProjectId = null;
          activeProjectName = '';
          syncSaveHeaderUI();
        }
      } else {
        await repo.deleteDraft(id).catch(() => {});
        draftProductSet.delete(id);
        syncDraftDots();
      }
    }
    await openProjectsModal();
  },
  'proj-toggle-pick': (b) => {
    const key = b?.dataset?.pick;
    if (!key) return;
    if (hasPdfKey(key)) removePdfKey(key);
    else addPdfKey(key);
    syncProjPdfBar();
  },
  'proj-order-prev': (b) => {
    const key = b?.dataset?.pick;
    if (key) { movePdfKey(key, -1); syncProjPdfBar(); }
  },
  'proj-order-next': (b) => {
    const key = b?.dataset?.pick;
    if (key) { movePdfKey(key, 1); syncProjPdfBar(); }
  },
  'proj-order-remove': (b) => {
    const key = b?.dataset?.pick;
    if (key) { removePdfKey(key); syncProjPdfBar(); }
  },
  'proj-select-all': () => {
    const cards = $$('#projList .mox-proj-card');
    if (!cards.length) return;
    const keys = cards.map(cardPickKey);
    const allPicked = keys.every((k) => hasPdfKey(k));
    for (const k of keys) {
      if (allPicked) removePdfKey(k);
      else addPdfKey(k);
    }
    syncProjPdfBar();
  },
  'proj-export-pdf': async (b) => {
    if (!pdfOrder.length) { toast('Pilih minimal 1 proyek atau draf terlebih dahulu.', true); return; }
    const btn = $('#btnProjPdfExport') || b;
    const lbl = $('#btnProjPdfLabel');
    if (btn?.dataset.busy) return;

    const pickedRecs = [];
    for (const key of [...pdfOrder]) {
      const [kind, ...rest] = key.split(':');
      const id = rest.join(':');
      const isProj = kind === 'proj' || kind === 'saved';
      const rec = isProj
        ? await repo.getProject(id).catch(() => null)
        : await repo.getDraft(id).catch(() => null);
      if (rec) pickedRecs.push({ key, kind: isProj ? 'proj' : 'draft', rec });
      else removePdfKey(key);
    }
    if (!pickedRecs.length) { syncProjPdfBar(); toast('Item yang dipilih sudah tidak tersedia.', true); return; }

    if (btn) { btn.dataset.busy = '1'; btn.disabled = true; }
    const proposalTitle = $('#projPdfTitle')?.value?.trim() || '';
    const whiteLabel = !!($('#projPdfPlain')?.checked ?? state.printOut?.whiteLabel);
    const prevBackup = model ? await buildRecordPayload({ withThumb: false }).catch(() => null) : null;
    const prevMeta = {
      isProj: !!activeProjectId,
      id: activeProjectId,
      name: activeProjectName,
      dirty: saveDirty,
      histList: [...hist.list],
      histI: hist.i,
      selIds: [...selectedLayers().map((l) => l.id)],
    };

    try {
      const brandLogo = whiteLabel ? null : await loadSubfiksiLogo();
      const allPalettes = getBrandPalettes();
      const pageCanvases = [];
      for (let i = 0; i < pickedRecs.length; i++) {
        const { kind, rec } = pickedRecs[i];
        const isCurrentOpen = prevBackup && ((kind === 'proj' && rec.id === prevMeta.id) || (kind === 'draft' && !prevMeta.id && rec.productId === prevBackup.productId));
        const sourceRec = isCurrentOpen ? { ...rec, ...prevBackup, name: rec.name } : rec;
        const title = kind === 'proj' ? (sourceRec.name || sourceRec.productName || 'Desain') : `Draf ${sourceRec.productName || sourceRec.productId}`;
        if (lbl) lbl.textContent = `Menyiapkan ${i + 1}/${pickedRecs.length}...`;
        const ok = await restoreRecord(sourceRec, { isProject: kind === 'proj' });
        if (!ok || !model || !stage.area) continue;
        await ensureLayerFonts(state.layers);
        const bp = renderBlueprintCanvasForExport({
          model,
          area: stage.area,
          layers: state.layers,
          pattern: state.pattern,
          tentColors: getTentColors(),
          bodyColor: state.colors.body,
          customDims: getCustomDims(),
          shirt: state.shirt,
          dielineMode: 'full',
          targetLong: 1650,
        });
        const pv = await captureClean3dCanvas();
        const palettesForSpec = resolveBrandPalettesForExport({
          brandPalettes: allPalettes,
          contextBrandId: state.printOut?.brandContext || 'auto',
          activeBrandId: prodBrandId,
          whiteLabel,
        });
        const spec = collectPrintSpec({
          model,
          dieline: bp.dieline,
          layers: state.layers,
          bodyColor: state.colors.body,
          colors: state.colors,
          shirt: state.shirt,
          tentColors: getTentColors(),
          brandPalettes: palettesForSpec,
          dpi: 150,
        });
        pageCanvases.push(renderLogisticsPageCanvas({
          spec,
          projectName: title,
          proposalTitle,
          blueprintCanvas: bp.blueprintCanvas,
          previewCanvas: pv,
          brandLogo,
          whiteLabel,
          pageNum: i + 1,
          totalPages: pickedRecs.length,
        }));
      }

      if (!pageCanvases.length) {
        toast('Tidak ada halaman PDF yang berhasil dibuat.', true);
      } else {
        const pdfBlob = buildMultiProjectLogisticsPdf(pageCanvases);
        if (pdfBlob) {
          const defSlug = whiteLabel ? 'pratinjau-desain' : 'pratinjau-desain-moxup';
          const baseName = (proposalTitle || defSlug)
            .toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || defSlug;
          const fname = `${baseName}.pdf`;
          triggerBlobDownload(pdfBlob, fname);
          toast(`PDF Pratinjau Desain (${pageCanvases.length} halaman) diunduh.`, false, btn, 'Diunduh', {
            label: 'Simpan Lagi',
            onClick: () => triggerBlobDownload(pdfBlob, fname),
          });
        }
      }
    } catch (err) {
      console.error('MOXUP PDF Logistics error:', err);
      toast(`Gagal membuat PDF: ${err?.message || 'Terjadi kesalahan saat merender.'}`, true);
    } finally {
      if (prevBackup) {
        await restoreRecord(prevBackup, { isProject: prevMeta.isProj }).catch(() => {});
        activeProjectId = prevMeta.id;
        activeProjectName = prevMeta.name;
        saveDirty = prevMeta.dirty;
        hist.list = prevMeta.histList;
        hist.i = prevMeta.histI;
        setSelection(prevMeta.selIds);
        syncUI();
        syncSaveHeaderUI();
      }
      if (btn) delete btn.dataset.busy;
      syncProjPdfBar();
    }
  },
  help: () => $('#help').showModal(),
  credits: () => $('#credits').showModal(),
  undo: () => travel(-1),
  redo: () => travel(1),
  cat: (b) => {
    const cat = b.dataset.cat;
    for (const btn of $$('#productCats [data-cat]')) btn.classList.toggle('is-active', btn === b);
    filterCatalogProducts();
  },
  'open-catalog': (b) => {
    const dlg = $('#productCatalogDialog');
    if (!dlg) return;
    const reqCat = b?.dataset?.cat || null;
    if (reqCat) {
      for (const btn of $$('#productCats [data-cat]')) btn.classList.toggle('is-active', btn.dataset.cat === reqCat);
    }
    if ($('#catalogSearch')) $('#catalogSearch').value = '';
    filterCatalogProducts();
    if (!dlg.open) dlg.showModal();
  },
  product: (b) => {
    const dlg = $('#productCatalogDialog');
    if (dlg?.open) dlg.close();
    switchProduct(b.dataset.id);
  },
  'pick-image': () => $('#file').click(),
  'pick-photo': () => $('#photo').click(),
  'pick-glb': () => $('#glb').click(),
  'add-text': (b, at) => {
    addLayer({
      type: 'text', text: 'Teks Anda', font: FONTS[0].name, color: '#14171F', bold: true, italic: false,
      align: 'center', spacing: 0, stroke: 0, strokeColor: '#ffffff', curve: 0, ...at,
    });
    changed('layers');
    commit();
    $('#textBox').focus();
    $('#textBox').select();
  },
  'add-shape': (b, at) => {
    createShapeLayer(b?.dataset?.shape || 'rect', at);
    changed('layers');
    commit();
  },
  'add-ornament': (b, at) => {
    if (!createOrnamentLayer(b?.dataset?.ornament, at)) return;
    changed('layers');
    commit();
  },
  'browse-ornaments': () => {
    const dr = $('#ornamentDrawer');
    if (dr) {
      dr.open = true;
      dr.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  },
  'layer-select': (b, e) => {
    const id = b.closest('li').dataset.id;
    if (e?.ctrlKey || e?.metaKey) {
      selectOne(id, { toggle: true });
    } else if (e?.altKey) {
      selectOne(id, { raw: true });
    } else if (e?.shiftKey && state.selected) {
      const a = state.layers.findIndex((l) => l.id === state.selected);
      const z = state.layers.findIndex((l) => l.id === id);
      if (a >= 0 && z >= 0) {
        const lo = Math.min(a, z), hi = Math.max(a, z);
        setSelection(state.layers.slice(lo, hi + 1).map((l) => l.id));
      } else selectOne(id);
    } else {
      selectOne(id);
      if (stage.area.wrap && sel()) stage.faceAround(sel().x); // bring it into view
    }
    changed('selected');
  },
  'select-all': () => {
    const vis = state.layers.filter((l) => l.visible);
    setSelection((vis.length ? vis : state.layers).map((l) => l.id));
    changed('selected');
  },
  'clear-selection': () => {
    setSelection([]);
    changed('selected');
  },
  'group-align': (b) => {
    const list = selectedLayers().filter((l) => !l.locked);
    if (!list.length || !stage.area) return;
    for (const p of lay.alignGroup(list, stage.area, b.dataset.align)) {
      const L = state.layers.find((l) => l.id === p.id);
      if (L) { delete L.sample; L.x = p.x; L.y = p.y; }
    }
    changed('layers');
    commit();
  },
  'group-scale': (b) => {
    const list = selectedLayers().filter((l) => !l.locked);
    if (!list.length || !stage.area) return;
    for (const p of lay.scaleGroupStep(list, stage.area, Number(b.dataset.factor) || 1)) {
      const L = state.layers.find((l) => l.id === p.id);
      if (L) { delete L.sample; L.size = p.size; L.x = p.x; L.y = p.y; }
    }
    changed('layers');
    commit();
  },
  'group-make': () => {
    const list = selectedLayers();
    if (list.length < 2) { toast('Pilih minimal 2 elemen untuk dijadikan grup.', true); return; }
    const gid = lay.makeGroupId(state.layers);
    const res = lay.groupLayersOrder(state.layers, list.map((l) => l.id), gid, 'Grup');
    if (!res) return;
    state.layers = res.layers;
    sanitizeClipMasks();
    setSelection(res.selectedIds, { raw: true });
    changed('layers');
    commit();
    toast(`${res.selectedIds.length} elemen digabung menjadi 1 grup.`);
  },
  'group-ungroup': () => {
    const list = selectedLayers();
    if (!list.length) return;
    const res = lay.ungroupLayersList(state.layers, list.map((l) => l.id));
    if (!res.changed) return;
    state.layers = res.layers;
    setSelection(list.map((l) => l.id), { raw: true });
    changed('layers');
    commit();
    toast('Grup dipisah menjadi elemen terpisah.');
  },
  'save-group-ornament': async () => {
    const list = selectedLayers();
    if (!list.length || !stage.area) return;
    const names = [...new Set(list.map((l) => l.name || (l.type === 'text' ? 'Teks' : 'Elemen')).slice(0, 2))];
    const defaultName = names.join(' + ') || `Grup Ornamen ${savedComponents.length + 1}`;
    const comp = lay.serializeGroupComponent(list, stage.area, { name: defaultName });
    if (!comp) return;
    const refIds = collectReferencedAssetIds(list);
    const assetList = [];
    for (const id of refIds) {
      const a = design.assets.get(id);
      if (!a) continue;
      const blob = a.rawFile instanceof Blob ? a.rawFile : await canvasToBlob(a.src, 'image/png');
      if (!blob) continue;
      assetList.push({ id, fileName: a.fileName || a.rawFile?.name || '', width: a.w, height: a.h, blob });
    }
    const thumbDataUrl = renderComponentThumb(comp);
    try {
      await repo.saveComponent({ ...comp, assets: assetList, thumbDataUrl });
      savedComponents = await repo.listComponents();
      setOrnamentCategory('saved');
      const dr = $('#ornamentDrawer');
      if (dr) {
        dr.open = true;
        dr.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      toast(`"${comp.name}" disimpan ke Ornamen Saya.`);
    } catch {
      toast('Gagal menyimpan grup ke Ornamen Saya.', true);
    }
  },
  'insert-component': async (b, at) => {
    const comp = savedComponents.find((c) => c.id === b?.dataset?.comp);
    if (!comp || !stage.area) return;
    const assetRemap = {};
    for (const a of comp.assets || []) {
      if (!a?.blob || !a.id) continue;
      let fileOrBlob = a.blob;
      try { fileOrBlob = new File([a.blob], a.fileName || `${a.id}.png`, { type: a.blob.type || 'image/png' }); } catch {}
      try {
        const img = await readImage(fileOrBlob);
        assetRemap[a.id] = design.addAsset(img, fileOrBlob);
      } catch {}
    }
    const gid = lay.makeGroupId(state.layers);
    const created = lay.instantiateGroupComponent(comp, stage.area, {
      nextId: () => 'L' + ++layerSerial,
      groupId: gid,
      assetRemap,
      x: at?.x,
      y: at?.y,
    });
    if (!created.length) return;
    state.layers.push(...created);
    sanitizeClipMasks();
    setSelection(created.map((l) => l.id), { raw: true });
    changed('layers');
    commit();
    toast(`Ornamen "${comp.name}" ditambahkan.`);
  },
  'delete-component': async (b) => {
    const id = b?.dataset?.comp;
    if (!id) return;
    await repo.deleteComponent(id).catch(() => {});
    savedComponents = await repo.listComponents().catch(() => []);
    refreshOrnamentGallery();
    toast('Ornamen tersimpan dihapus.');
  },
  'group-dup': () => {
    const list = selectedLayers();
    if (!list.length) return;
    const rawCopies = list.map((L) => {
      const copy = {
        ...clone(L),
        id: 'L' + ++layerSerial,
        x: stage.area.wrap ? mod1(L.x + 0.04) : Math.min(2.5, L.x + 0.04),
        y: Math.max(-1.5, L.y - 0.04),
      };
      delete copy.sample;
      return copy;
    });
    const copies = lay.remapGroupIds(rawCopies, state.layers);
    state.layers.push(...copies);
    const newIds = copies.map((c) => c.id);
    sanitizeClipMasks();
    setSelection(newIds, { raw: true });
    changed('layers');
    commit();
    toast(newIds.length > 1 ? `${newIds.length} elemen digandakan.` : 'Elemen digandakan.');
  },
  'group-del': () => {
    const ids = new Set(selectedLayers().map((l) => l.id));
    if (!ids.size) return;
    state.layers = state.layers.filter((l) => !ids.has(l.id));
    sanitizeClipMasks();
    setSelection([]);
    changed('layers');
    commit();
  },
  'group-lock': () => {
    const list = selectedLayers();
    if (!list.length) return;
    const allLocked = list.every((l) => l.locked);
    for (const L of list) L.locked = !allLocked;
    changed('layers');
    commit();
  },
  'group-up': () => {
    const ids = new Set(selectedLayers().map((l) => l.id));
    if (!ids.size) return;
    for (let i = state.layers.length - 2; i >= 0; i--) {
      if (ids.has(state.layers[i].id) && !ids.has(state.layers[i + 1].id)) {
        [state.layers[i], state.layers[i + 1]] = [state.layers[i + 1], state.layers[i]];
      }
    }
    sanitizeClipMasks();
    changed('layers');
    commit();
  },
  'group-down': () => {
    const ids = new Set(selectedLayers().map((l) => l.id));
    if (!ids.size) return;
    for (let i = 1; i < state.layers.length; i++) {
      if (ids.has(state.layers[i].id) && !ids.has(state.layers[i - 1].id)) {
        [state.layers[i], state.layers[i - 1]] = [state.layers[i - 1], state.layers[i]];
      }
    }
    sanitizeClipMasks();
    changed('layers');
    commit();
  },
  'banner-copy-back': () => {
    const isBanner = !!model?.banner && state.banner?.doubleSide === 'diff';
    const isK3Diff = !!(model?.k3 && (model.k3.shape === 'aframe' || model.k3.shape === 'bendera') && state.k3?.doubleSide === 'diff');
    if (!isBanner && !isK3Diff) return;
    const front = state.layers.filter((l) => l.visible && l.x <= 0.5);
    if (!front.length) { toast('Tidak ada desain di sisi depan untuk disalin.', true); return; }
    const backKept = state.layers.filter((l) => l.x <= 0.5);
    const copies = lay.cloneBannerFrontToBack(front, backKept, () => 'L' + ++layerSerial);
    state.layers = [...backKept, ...copies];
    sanitizeClipMasks();
    setSelection(copies.map((l) => l.id), { raw: true });
    changed('layers');
    commit();
    toast(`${copies.length} elemen disalin ke sisi belakang.`);
  },
  'banner-flip-view': () => {
    if (!model?.banner && !(model?.k3 && (model.k3.shape === 'aframe' || model.k3.shape === 'bendera'))) return;
    const isFront = Math.abs(stage.facingX() - 0.5) < 0.25;
    stage.setView(isFront ? 180 : -16, model?.k3?.shape === 'aframe' ? 14 : 8);
  },
  'layer-eye': (b) => {
    const L = state.layers.find((l) => l.id === b.closest('li').dataset.id);
    L.visible = !L.visible;
    changed('layers');
    commit();
  },
  'copy-selected': () => {
    const n = copySelectedLayers();
    if (!n) return;
    try { navigator.clipboard?.writeText?.('moxup-layers').catch(() => {}); } catch {}
  },
  'ctx-paste': () => pasteCopiedLayers({ at: ctxAt }),
  // from the layer list (its row) or from the right-click menu (single or active multi-selection)
  'layer-lock': (b) => {
    if (!b?.closest?.('li') && selectedLayers().length > 1) return ACTIONS['group-lock']();
    const L = state.layers.find((l) => l.id === (b?.closest?.('li')?.dataset.id ?? state.selected));
    if (!L) return;
    L.locked = !L.locked;
    changed('layers');
    commit();
  },
  'layer-del': (b) => {
    if (!b?.closest?.('li') && selectedLayers().length > 1) return ACTIONS['group-del']();
    removeLayer(b?.closest?.('li')?.dataset.id ?? state.selected);
  },
  'ctx-image': () => {
    imageAt = ctxAt;
    $('#file').click();
  },
  'ctx-text': () => ACTIONS['add-text'](null, ctxAt),
  'layer-dup': (b) => {
    if (!b?.closest?.('li') && selectedLayers().length > 1) return ACTIONS['group-dup']();
    withLayer((L) => {
      const copy = { ...clone(L), id: 'L' + ++layerSerial, x: stage.area.wrap ? mod1(L.x + 0.04) : Math.min(2.5, L.x + 0.04), y: Math.max(-1.5, L.y - 0.04) };
      delete copy.sample;
      state.layers.push(copy);
      setSelection([copy.id]);
    });
  },
  'to-back': (b) => withLayer((L) => {
    const copy = { ...clone(L), id: 'L' + ++layerSerial, x: mod1(L.x + 0.5) };
    delete copy.sample;
    state.layers.push(copy);
    toast('Salinan dipasang di sisi seberangnya.', false, b, 'Disalin');
  }),
  'layer-up': (b) => (!b?.closest?.('li') && selectedLayers().length > 1) ? ACTIONS['group-up']() : reorderLayer(b, (L) => moveLayer(L, 1)),
  'layer-down': (b) => (!b?.closest?.('li') && selectedLayers().length > 1) ? ACTIONS['group-down']() : reorderLayer(b, (L) => moveLayer(L, -1)),
  'layer-top': (b) => {
    if (!b?.closest?.('li') && selectedLayers().length > 1) {
      const ids = new Set(selectedLayers().map((l) => l.id));
      state.layers = [...state.layers.filter((l) => !ids.has(l.id)), ...state.layers.filter((l) => ids.has(l.id))];
      sanitizeClipMasks();
      changed('layers');
      commit();
      return;
    }
    reorderLayer(b, (L) => {
      const i = state.layers.indexOf(L);
      if (i >= 0 && i < state.layers.length - 1) { state.layers.splice(i, 1); state.layers.push(L); }
    });
  },
  'layer-bottom': (b) => {
    if (!b?.closest?.('li') && selectedLayers().length > 1) {
      const ids = new Set(selectedLayers().map((l) => l.id));
      state.layers = [...state.layers.filter((l) => ids.has(l.id)), ...state.layers.filter((l) => !ids.has(l.id))];
      sanitizeClipMasks();
      changed('layers');
      commit();
      return;
    }
    reorderLayer(b, (L) => {
      const i = state.layers.indexOf(L);
      if (i > 0) { state.layers.splice(i, 1); state.layers.unshift(L); }
    });
  },
  align: (b) => withLayer((L) => {
    Object.assign(L, lay.alignLayer(L, stage.area, b.dataset.align));
  }),
  'flip-x': () => withLayer((L) => { L.flipX = !L.flipX; }),
  'flip-y': () => withLayer((L) => { L.flipY = !L.flipY; }),
  'split-mirror': () => {
    const L = sel();
    if (!L || (L.mirror !== '2way' && L.mirror !== '4way')) return;
    const idx = state.layers.indexOf(L);
    if (idx < 0) return;
    const mode = L.mirror;
    // Collect any immediately clipped child layers if splitting a mask shape
    const attached = [];
    if (L.type === 'shape' && !L.clipBelow) {
      let j = idx + 1;
      while (j < state.layers.length && state.layers[j].clipBelow) attached.push(state.layers[j++]);
    }
    const baseCopies = lay.tentMirrorCopies(L, mode);
    const out = [];
    for (let k = 0; k < baseCopies.length; k++) {
      const mCopy = {
        ...clone(baseCopies[k]),
        id: k === 0 ? L.id : 'L' + ++layerSerial,
        mirror: 'none',
        name: k === 0 ? L.name : `${L.name} (Sisi ${k + 1})`,
      };
      delete mCopy.sample;
      out.push(mCopy);
      for (const ch of attached) {
        const cCopy = {
          ...clone(lay.tentMirrorCopies(ch, mode)[k]),
          id: k === 0 ? ch.id : 'L' + ++layerSerial,
          mirror: 'none',
          name: k === 0 ? ch.name : `${ch.name} (Sisi ${k + 1})`,
        };
        delete cCopy.sample;
        out.push(cCopy);
      }
    }
    state.layers.splice(idx, 1 + attached.length, ...out);
    sanitizeClipMasks();
    changed('layers');
    commit();
    toast(`Elemen dipecah menjadi ${baseCopies.length} sisi terpisah.`);
  },
  'pattern-shuffle': (b) => {
    state.pattern.seed = (state.pattern.seed % 9999) + 1;
    changed('pattern.seed');
    commit();
    window.SubtilsUI?.flashButton(b, 'Diacak');
  },
  place: (b) => withLayer((L) => { L.x = Number(b.dataset.x); stage.faceAround(L.x); }),
  'place-uv': (b) => withLayer((L) => {
    const p = model.places?.[Number(b.dataset.i)];
    if (!p) return;
    L.x = p.x;
    L.y = p.y;
    if (p.az !== undefined) stage.setView(p.az, p.el);
  }),
  fit: () => withLayer((L) => {
    Object.assign(L, { x: stage.area.midX ?? 0.5, y: stage.area.midY, rot: 0, size: lay.fitSize(L.aspect, stage.area) });
    if (stage.area.wrap) stage.faceAround(0.5);
  }),
  wrap: () => withLayer((L) => {
    const a = stage.area; // around a body: as wide as the whole way round; on a plate/box: cover it
    Object.assign(L, { x: a.midX ?? 0.5, y: a.midY, rot: 0, size: a.wrap ? a.w / (L.aspect * a.h) : Math.max(1, 1 / L.aspect) });
  }),
  view: (b) => {
    stage.setView(Number(b.dataset.az), Number(b.dataset.el));
    for (const btn of $$('.mox-views .sbt-seg-btn')) btn.classList.toggle('is-active', btn === b);
  },
  'zoom-in': () => stage.zoom(0.85),
  'zoom-out': () => stage.zoom(1 / 0.85),
  'reset-scene': (b) => {
    state.scene = clone(DEFAULTS.scene);
    changed('scene.ratio');
    const [az, el] = model.view || (model.mode === 'cyl' ? [0, 12] : [0, 52]);
    stage.setView(az, el);
    commit();
    window.SubtilsUI?.flashButton(b, 'Direset');
  },
  'reset-all': async () => {
    const ok = await window.SubtilsUI.confirm({
      title: 'Mulai dari awal?',
      message: 'Semua desain dan pengaturan pada produk akan dihapus (proyek tersimpan Anda tetap aman).',
      confirmText: 'Ya, mulai ulang',
      cancelText: 'Batal',
      tone: 'warning',
    });
    if (!ok) return;
    clearTimeout(autoSaveTimer);
    suppressAutoSave = true;
    try {
      const curId = state.product;
      await repo.deleteDraft(curId).catch(() => {});
      draftProductSet.delete(curId);
      syncDraftDots();
      design.clearAssets();
      stage.clearPhoto();
      Object.assign(state, clone(DEFAULTS));
      activeProjectId = null;
      activeProjectName = '';
      lastThumbDataUrl = null;
      lastSavedAt = 0;
      saveDirty = false;
      await setProduct(state.product, { remap: false });
      await addSample();
      changed('scene.ratio');
      hist.list = [snapshot()];
      hist.i = 0;
      syncUI();
      syncSaveHeaderUI();
      await repo.setSession({ lastProduct: state.product, activeProjectId: null, activeProjectName: '' }).catch(() => {});
    } finally {
      suppressAutoSave = false;
    }
  },
  download: async (b) => {
    try {
      const blob = await renderPicture(state.out.format);
      if (!blob) return toast('Gambar gagal dibuat. Coba ukuran yang lebih kecil.', true);
      triggerBlobDownload(blob, `${state.out.name.trim() || 'moxup'}-${model.id}.${state.out.format}`);
      toast('Gambar diunduh ke folder Unduhan.', false, b, 'Diunduh');
    } catch (err) {
      console.error(err);
      toast(`Gagal mengunduh gambar: ${err?.message || 'coba ukuran lebih kecil.'}`, true);
    }
  },
  'download-blueprint': async (b) => {
    if (!model || !stage.area) return;
    try {
      await ensureLayerFonts(state.layers);
      const { mode, dieline, format, dpi, whiteLabel, brandContext } = state.printOut;
      const isWhiteLabel = !!whiteLabel;
      const [previewCanvas, brandLogo] = format === 'pdf-multi'
        ? await Promise.all([captureClean3dCanvas(), isWhiteLabel ? null : loadSubfiksiLogo()])
        : [null, null];
      const exportPalettes = resolveBrandPalettesForExport({
        brandPalettes: getBrandPalettes(),
        contextBrandId: brandContext || 'auto',
        activeBrandId: prodBrandId,
        whiteLabel: isWhiteLabel,
      });
      const blob = await exportPrintPackage({
        model,
        area: stage.area,
        layers: state.layers,
        pattern: state.pattern,
        tentColors: getTentColors(),
        bodyColor: state.colors.body,
        colors: state.colors,
        brandPalettes: exportPalettes,
        previewCanvas,
        brandLogo,
        customDims: getCustomDims(),
        shirt: state.shirt,
        mode,
        dielineMode: dieline || 'full',
        format,
        dpi: Number(dpi) || 150,
        whiteLabel: isWhiteLabel,
      });
      if (!blob) return toast('Pola cetak gagal dibuat.', true);
      const ext = format === 'pdf-multi' ? 'pdf' : format;
      const tag = format === 'pdf-multi' ? 'lengkap' : mode;
      triggerBlobDownload(blob, `${state.out.name.trim() || 'moxup'}-${model.id}-${tag}.${ext}`);
      toast(format === 'pdf-multi' ? 'PDF lengkap 3 halaman diunduh.' : `Pola ${format.toUpperCase()} diunduh ke folder Unduhan.`, false, b, 'Diunduh');
    } catch (err) {
      console.error(err);
      toast(`Gagal mengunduh pola: ${err?.message || 'terjadi kesalahan render.'}`, true);
    }
  },
  'download-print-zip': async (b) => {
    if (!model || !stage.area) return;
    try {
      await ensureLayerFonts(state.layers);
      const { dieline, dpi, whiteLabel, brandContext } = state.printOut;
      const isWhiteLabel = !!whiteLabel;
      const [previewCanvas, brandLogo] = await Promise.all([captureClean3dCanvas(), isWhiteLabel ? null : loadSubfiksiLogo()]);
      const exportPalettes = resolveBrandPalettesForExport({
        brandPalettes: getBrandPalettes(),
        contextBrandId: brandContext || 'auto',
        activeBrandId: prodBrandId,
        whiteLabel: isWhiteLabel,
      });
      const blob = await exportFullPrintZip({
        model,
        area: stage.area,
        layers: state.layers,
        pattern: state.pattern,
        tentColors: getTentColors(),
        bodyColor: state.colors.body,
        colors: state.colors,
        brandPalettes: exportPalettes,
        previewCanvas,
        brandLogo,
        customDims: getCustomDims(),
        shirt: state.shirt,
        dielineMode: dieline || 'full',
        dpi: Number(dpi) || 150,
        whiteLabel: isWhiteLabel,
      });
      if (!blob) return toast('Paket ZIP gagal dibuat.', true);
      triggerBlobDownload(blob, `${state.out.name.trim() || 'moxup'}-${model.id}-paket-cetak.zip`);
      toast('Paket percetakan (.ZIP) diunduh ke folder Unduhan.', false, b, 'Diunduh');
    } catch (err) {
      console.error(err);
      toast(`Gagal mengunduh paket ZIP: ${err?.message || 'terjadi kesalahan render.'}`, true);
    }
  },
  copy: async (b) => {
    try {
      const blob = await renderPicture('png');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      toast('Gambar disalin ke clipboard.', false, b, 'Disalin');
    } catch (e) {
      toast('Browser ini tidak mengizinkan salin gambar. Pakai Unduh.', true);
    }
  },
  'view-mode': (b) => setViewMode(b.dataset.mode),
  'bp-dieline-mode': (b) => {
    const v = b.dataset.v;
    bp2d.setDielineMode(v);
    for (const btn of $$('[data-act="bp-dieline-mode"]')) btn.classList.toggle('is-active', btn === b);
  },
  'bp-tool': (b) => {
    const tool = b.dataset.v || null;
    bp2d.setTool(tool && bp2d.getTool() === tool ? null : tool);
  },
  'bp-zoom-in': () => bp2d.stepZoom(1.22),
  'bp-zoom-out': () => bp2d.stepZoom(1 / 1.22),
  'bp-fit': () => bp2d.resetView(),
  'bp-toggle-size': (b) => {
    const pop = $('#bpSizePop');
    pop.hidden = !pop.hidden;
    b.classList.toggle('is-active', !pop.hidden);
  },
  'bp-lock-dims': () => {
    bpDimsLock = !bpDimsLock;
    refreshBlueprintMeta();
  },
  'bp-reset-dims': () => {
    if (!model) return;
    if (state.bpDims) delete state.bpDims[model.id];
    refreshBlueprintMeta();
    bp2d.render();
    commit();
  },
};

function sanitizeClipMasks() {
  for (let i = 0; i < state.layers.length; i++) {
    const l = state.layers[i];
    if (!l.clipBelow) continue;
    let p = i - 1;
    while (p >= 0 && state.layers[p].clipBelow) p--;
    if (p < 0 || state.layers[p].type !== 'shape' || state.layers[p].shape === 'line') l.clipBelow = false;
  }
}

function reorderLayer(b, fn) {
  const rowId = b?.closest?.('li')?.dataset?.id;
  const L = rowId ? state.layers.find((l) => l.id === rowId) : sel();
  if (!L) return;
  fn(L);
  sanitizeClipMasks();
  changed('layers');
  commit();
}

function moveLayer(L, step) {
  const i = state.layers.indexOf(L), j = i + step;
  if (j < 0 || j >= state.layers.length) return;
  state.layers.splice(i, 1);
  state.layers.splice(j, 0, L);
}

function removeLayer(id) {
  state.layers = state.layers.filter((l) => l.id !== id);
  sanitizeClipMasks();
  setSelection(selectedLayers().map((l) => l.id).filter((x) => x !== id));
  changed('layers');
  commit();
}

document.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-chips] > [data-v]');
  if (chip) {
    const g = chip.parentElement;
    set(g.dataset.chips, g.dataset.type === 'num' ? Number(chip.dataset.v) : chip.dataset.v);
    changed(g.dataset.chips);
    commit();
    return;
  }
  const sw = e.target.closest('[data-swatch]');
  if (sw) {
    const swPath = (sw.dataset.swatch === 'colors.body' && model?.parts?.atap_depan) ? 'colors.tentRoofAll' : sw.dataset.swatch;
    set(swPath, sw.dataset.v);
    changed(swPath);
    commit();
    return;
  }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (ctxMenu.contains(b)) ctxMenu.hidePopover();
  ACTIONS[b.dataset.act]?.(b, e);
});

document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-k]');
  if (!el) return;
  if (el.type === 'number' && el.value === '') return;
  set(el.dataset.k, el.type === 'checkbox' ? el.checked : (el.type === 'range' || el.type === 'number') ? Number(el.value) : el.value);
  changed(el.dataset.k);
});
document.addEventListener('change', (e) => {
  if (e.target.closest('[data-k]')) commit();
});
document.addEventListener('dblclick', (e) => {
  const el = e.target.closest('input[type=range][data-k]');
  if (!el) return;
  const k = el.dataset.k;
  let def;
  if (k.startsWith('layer.')) {
    const L = sel();
    if (!L) return;
    const prop = k.slice(6);
    if (prop === 'size') def = stage.area ? lay.fitSize(L.aspect, stage.area) * (L.type === 'text' ? 0.6 : 1) : undefined;
    else def = { x: stage.area?.midX ?? 0.5, y: stage.area?.midY ?? 0.5, rot: 0, opacity: 1, cutTol: 0.12, bright: 1, contrast: 1, sat: 1, curve: 0, spacing: 0, stroke: L.type === 'shape' && L.shape === 'line' ? 0.08 : 0, radius: 0.08, gap: 0.08, stepShift: 0.5 }[prop];
  } else if (k.startsWith('finish.')) {
    const prop = k.slice(7);
    def = (FINISHES[model?.finish]?.v || DEFAULTS.finish)[prop];
  } else if (k.startsWith('texture.')) {
    const prop = k.slice(8);
    def = (TEXTURES[state.texture.preset]?.v || DEFAULTS.texture)[prop];
  } else {
    def = k.split('.').reduce((o, p) => o?.[p], DEFAULTS);
  }
  if (def === undefined) return;
  set(k, def);
  changed(k);
  commit();
});

$('#file').addEventListener('change', (e) => {
  addImages([...e.target.files]);
  e.target.value = ''; // picking the same file again still fires change
});
$('#file').addEventListener('cancel', () => { imageAt = null; });
$('#photo').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    stage.setPhoto(await readImage(file));
    state.scene.bg = 'photo';
    changed('scene.bg');
    commit();
  } catch (err) {
    toast('Foto ini tidak bisa dibuka. Pakai PNG atau JPG.', true);
  }
});

// ---------- the user's own .glb models ----------
// The file never leaves the browser: it is read into a blob: URL that only this tab can open.
// Nothing is sent anywhere (serve.ps1 only serves the app's own files and accepts no uploads).
let customSerial = 0;
const MAX_GLB = 200 * 1024 * 1024;

async function isGlb(file) {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return String.fromCharCode(...head) === 'glTF'; // binary glTF magic
}

const hasUv = (p) => p.parts.some((x) => !x.part && x.g.attributes.uv);
const NO_UV = 'Model ini tidak punya peta UV. Pilih cara tempel "Melingkar badan" atau "Permukaan atas".';

async function refreshThumb(m) {
  try {
    const urls = await stage.thumbnails([m]);
    const url = urls[m.id];
    if (url) {
      thumbUrlMap[m.id] = url;
      const img = $('#thumb-' + m.id);
      if (img) img.src = url;
      syncActiveProductUI();
    }
  } catch (e) { /* the list keeps an empty picture */ }
}

async function addCustomGlb(file) {
  if (!file) return;
  if (file.size > MAX_GLB) { toast('File GLB terlalu besar (maksimal 200 MB).', true); return; }
  if (!/\.glb$/i.test(file.name) || !(await isGlb(file))) {
    toast('Pilih file .glb (glTF biner). File .gltf dengan file terpisah belum didukung.', true);
    return;
  }
  const url = URL.createObjectURL(file);
  const cm = Number($('#glbCm').value);
  const m = {
    id: 'custom-' + ++customSerial, cat: 'custom', custom: true,
    name: file.name.replace(/\.glb$/i, '').slice(0, 28) || 'Model saya',
    file: url, mode: $('#glbMode').value, realCm: cm > 0 ? cm : 10, finish: 'glossy',
    credit: `"${file.name}" oleh Anda, file lokal, via perangkat ini`,
  };
  let p;
  try {
    p = await stage.preload(m);
  } catch (e) {
    URL.revokeObjectURL(url);
    toast('Model GLB ini tidak bisa dibuka. Pastikan file tidak rusak.', true);
    return;
  }
  MODELS.push(m);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.act = 'product';
  btn.dataset.id = m.id;
  btn.dataset.cat = m.cat;
  btn.innerHTML = `<img alt="" id="thumb-${m.id}">`;
  btn.append(m.name);
  $('#products').append(btn);
  filterCatalogProducts();
  renderGlbList();
  await setProduct(m.id);
  const dlg = $('#productCatalogDialog');
  if (dlg?.open) dlg.close();
  commit();
  refreshThumb(m);
  if (m.mode === 'uv' && !hasUv(p)) toast(NO_UV, true);
  else toast(`Model "${m.name}" dimuat di browser Anda.`);
}

// One row per uploaded model: its name (editable) and a delete button. Names and the group name
// live only as long as the page, like the files themselves, and are not undo steps.
function renderGlbList() {
  const list = $('#glbList');
  list.replaceChildren();
  for (const m of MODELS.filter((x) => x.custom)) {
    const li = document.createElement('li');
    li.dataset.id = m.id;
    li.innerHTML = `<input type="text" class="sbt-input" maxlength="28" aria-label="Nama model">
      <button type="button" class="sbt-icon-key" data-act="glb-del" title="Hapus model">${icon('trash')}</button>`;
    $('input', li).value = m.name;
    $('button', li).setAttribute('aria-label', `Hapus model ${m.name}`);
    list.append(li);
  }
}

$('#glbList').addEventListener('change', (e) => {
  const m = MODELS.find((x) => x.id === e.target.closest('li').dataset.id);
  if (!m) return;
  const name = e.target.value.trim().slice(0, 28);
  if (name) { // an empty name is refused: the row goes back to the old one
    m.name = name;
    m.credit = `"${name}" oleh Anda, file lokal, via perangkat ini`;
    $(`#products button[data-id="${m.id}"]`).lastChild.textContent = name;
    if (model === m) renderCredit(m);
  }
  // not re-rendered: this fires on blur, and replacing the row would swallow a click on its delete button
  e.target.value = m.name;
  e.target.nextElementSibling.setAttribute('aria-label', `Hapus model ${m.name}`);
});

$('#glbGroup').addEventListener('input', (e) => {
  $('#productCats [data-cat="custom"]').textContent = e.target.value.trim() || 'Milik Saya';
});

ACTIONS['glb-del'] = async (b) => {
  const m = MODELS.find((x) => x.id === b.closest('li').dataset.id);
  if (!m) return;
  const ok = await window.SubtilsUI.confirm({
    title: 'Hapus model ini?',
    message: `"${m.name}" dihapus dari daftar produk. Desain Anda tetap ada.`,
    confirmText: 'Ya, hapus',
    cancelText: 'Batal',
    tone: 'warning',
  });
  if (!ok) return;
  if (model === m) {
    await setProduct(MODELS[0].id);
    if (model === m) return; // could not switch away: keep it rather than leave nothing on stage
    commit();
  }
  MODELS.splice(MODELS.indexOf(m), 1);
  $(`#products button[data-id="${m.id}"]`).remove();
  stage.forget(m.id);
  URL.revokeObjectURL(m.file);
  renderGlbList();
};

$('#glb').addEventListener('change', (e) => {
  const file = e.target.files[0];
  e.target.value = ''; // picking the same file again still fires change
  addCustomGlb(file);
});

// Changing the paste mode or size re-applies to the custom model on stage.
$('#glbMode').addEventListener('change', async (e) => {
  if (!model?.custom || model.mode === e.target.value) return;
  const m = model;
  m.mode = e.target.value;
  stage.forget(m.id);
  await setProduct(m.id);
  commit();
  refreshThumb(m);
  const p = await stage.preload(m);
  if (m.mode === 'uv' && !hasUv(p)) toast(NO_UV, true);
});
$('#glbCm').addEventListener('change', (e) => {
  const cm = Number(e.target.value);
  if (model?.custom && cm > 0) { model.realCm = cm; changed('layers'); }
});

// ---------- Paket Mockup (.moxpack) ----------
// Paket premium diimpor sebagai file .moxpack, disimpan di IndexedDB (metadata + Blob aset),
// lalu modelnya didaftarkan ke MODELS dan muncul di katalog grup "Paket: <nama>".
const installedPacks = new Map(); // id -> { record, manifest, modelIds, objectUrls, previewUrls, coverUrl }

function formatPackSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function mimeForPackPath(path) {
  if (path.endsWith('.glb')) return 'model/gltf-binary';
  if (/\.jpe?g$/i.test(path)) return 'image/jpeg';
  if (/\.webp$/i.test(path)) return 'image/webp';
  if (/\.png$/i.test(path)) return 'image/png';
  return 'text/plain;charset=utf-8';
}

function registerPackRecord(record) {
  const manifest = record && record.manifest;
  const res = validateManifest(manifest);
  if (!res.ok) throw new Error(res.errors[0] || 'Manifest paket tidak valid.');
  const files = (record && record.files) || {};
  const modelIds = [];
  const objectUrls = [];
  const previewUrls = {};
  const createdModels = [];
  let coverUrl = null;

  try {
    const seen = new Set();
    for (const mm of manifest.models) {
      if (seen.has(mm.id)) throw new Error(`ID model ganda di paket: ${mm.id}`);
      seen.add(mm.id);
      if (MODELS.some((x) => x.id === mm.id)) {
        throw new Error(`ID model "${mm.id}" bentrok dengan model yang sudah ada.`);
      }
    }

    if (manifest.cover && files[manifest.cover]) {
      coverUrl = URL.createObjectURL(files[manifest.cover]);
      objectUrls.push(coverUrl);
    }

    for (const mm of manifest.models) {
      const glbBlob = files[mm.file];
      if (!glbBlob) throw new Error(`File model "${mm.file}" tidak ditemukan di paket.`);
      const fileUrl = URL.createObjectURL(glbBlob);
      objectUrls.push(fileUrl);
      const m = {
        ...mm,
        file: fileUrl,
        packId: manifest.id,
        packName: manifest.name,
        packVersion: manifest.version,
      };
      delete m.preview;
      delete m.sha256;
      createdModels.push(m);
      modelIds.push(m.id);
      if (mm.preview && files[mm.preview]) {
        const prevUrl = URL.createObjectURL(files[mm.preview]);
        objectUrls.push(prevUrl);
        previewUrls[m.id] = prevUrl;
      }
    }

    for (const m of createdModels) {
      MODELS.push(m);
      if (previewUrls[m.id]) thumbUrlMap[m.id] = previewUrls[m.id];
    }

    installedPacks.set(manifest.id, {
      record,
      manifest,
      modelIds,
      objectUrls,
      previewUrls,
      coverUrl,
    });
    return modelIds;
  } catch (err) {
    for (const u of objectUrls) { try { URL.revokeObjectURL(u); } catch {} }
    throw err;
  }
}

async function loadInstalledPacks() {
  let records = [];
  try {
    records = await repo.listPacks();
  } catch {
    records = [];
  }
  for (const rec of records) {
    try {
      registerPackRecord(rec);
    } catch (err) {
      console.warn('MOXPACK: gagal memuat paket', rec && rec.id, err);
    }
  }
}

function renderPackCategoryButtons() {
  const cats = $('#productCats');
  if (!cats) return;
  const activeCat = cats.querySelector('.is-active')?.dataset.cat || 'all';
  for (const btn of cats.querySelectorAll('.pack-cat-btn')) btn.remove();
  for (const [id, entry] of installedPacks) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sbt-seg-btn pack-cat-btn';
    btn.dataset.act = 'cat';
    btn.dataset.cat = `pack:${id}`;
    btn.title = `${entry.manifest.name} — ${entry.manifest.publisher}`;
    btn.textContent = `Paket: ${entry.manifest.name}`;
    cats.appendChild(btn);
  }
  const stillExists = Array.from(cats.querySelectorAll('[data-cat]')).some((b) => b.dataset.cat === activeCat);
  const target = stillExists ? activeCat : 'all';
  for (const btn of cats.querySelectorAll('[data-cat]')) {
    btn.classList.toggle('is-active', btn.dataset.cat === target);
  }
  const countEl = $('#packOpenCount');
  if (countEl) {
    countEl.hidden = installedPacks.size === 0;
    countEl.textContent = String(installedPacks.size);
  }
}

function renderProductCatalog() {
  const el = $('#products');
  if (!el) return;
  el.innerHTML = MODELS.map((m) => {
    const id = escHtml(m.id);
    const src = thumbUrlMap[m.id] ? ` src="${escHtml(thumbUrlMap[m.id])}"` : '';
    return `<button type="button" data-act="product" data-id="${id}" data-cat="${escHtml(m.cat)}" data-pack="${escHtml(m.packId || '')}"><img alt="" id="thumb-${id}"${src}>${escHtml(m.name)}</button>`;
  }).join('');
  renderPackCategoryButtons();
  syncActiveProductUI();
  filterCatalogProducts();
}

function renderPackList() {
  const list = $('#packList');
  const empty = $('#packEmpty');
  if (!list) return;
  list.replaceChildren();
  const entries = [...installedPacks.values()].sort((a, b) => (b.record.updatedAt || 0) - (a.record.updatedAt || 0));
  if (empty) empty.hidden = entries.length > 0;

  for (const entry of entries) {
    const m = entry.manifest;
    const item = document.createElement('div');
    item.className = 'mox-pack-item';

    const cover = document.createElement('div');
    cover.className = 'mox-pack-cover';
    if (entry.coverUrl) {
      const img = document.createElement('img');
      img.alt = '';
      img.src = entry.coverUrl;
      cover.appendChild(img);
    } else {
      cover.textContent = 'MOXUP';
    }

    const info = document.createElement('div');
    info.className = 'mox-pack-info';
    const name = document.createElement('div');
    name.className = 'mox-pack-name';
    name.textContent = m.name;
    name.title = m.name;
    const meta = document.createElement('div');
    meta.className = 'mox-pack-meta';
    meta.textContent = `v${m.version} · ${m.publisher} · ${entry.modelIds.length} model · ${formatPackSize(entry.record.sizeBytes || 0)}`;
    const lic = document.createElement('div');
    lic.className = 'mox-pack-lic';
    lic.textContent = (m.license && (m.license.summary || m.license.type)) || '';
    info.append(name, meta, lic);

    const actions = document.createElement('div');
    actions.className = 'mox-pack-actions';
    const showBtn = document.createElement('button');
    showBtn.type = 'button';
    showBtn.className = 'sbt-btn-ceramic sbt-btn--sm';
    showBtn.dataset.act = 'pack-show';
    showBtn.dataset.packId = m.id;
    showBtn.textContent = 'Lihat';
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'sbt-btn-ceramic sbt-btn--sm';
    delBtn.dataset.act = 'pack-del';
    delBtn.dataset.packId = m.id;
    delBtn.title = `Hapus paket ${m.name}`;
    delBtn.setAttribute('aria-label', `Hapus paket ${m.name}`);
    delBtn.innerHTML = `${icon('trash')}<span>Hapus</span>`;
    actions.append(showBtn, delBtn);

    item.append(cover, info, actions);
    list.appendChild(item);
  }
}

async function unregisterPack(packId, { deleteStorage = true, silent = false } = {}) {
  const entry = installedPacks.get(packId);
  if (!entry) return;
  const currentWasPack = Boolean(model && model.packId === packId);
  const ids = new Set(entry.modelIds);
  for (const id of entry.modelIds) {
    delete thumbUrlMap[id];
    stage.forget(id);
  }
  for (let i = MODELS.length - 1; i >= 0; i--) {
    if (ids.has(MODELS[i].id)) MODELS.splice(i, 1);
  }
  for (const u of entry.objectUrls) { try { URL.revokeObjectURL(u); } catch {} }
  installedPacks.delete(packId);
  if (deleteStorage) {
    await repo.deletePack(packId).catch(() => {});
  }
  if (currentWasPack) {
    const fallback = MODELS.find((x) => !x.packId && !x.custom) || MODELS[0];
    if (fallback) await setProduct(fallback.id, { remap: false }).catch(() => {});
  }
  renderProductCatalog();
  if ($('#packDialog')?.open) renderPackList();
  if (!silent) toast(`Paket "${entry.manifest.name}" dihapus.`);
}

async function importPackFile(file) {
  if (!file) return;
  let parsed;
  try {
    const buf = await file.arrayBuffer();
    parsed = await parseMoxpack(new Uint8Array(buf));
  } catch (err) {
    const list = (err && err.details && Array.isArray(err.details.errors)) ? err.details.errors : [err?.message || 'Format tidak valid'];
    toast(`Paket tidak valid: ${list.slice(0, 2).join(' ')}`, true);
    return;
  }

  const manifest = parsed.manifest;
  const oldEntry = installedPacks.get(manifest.id) || null;
  const dbExisting = oldEntry ? oldEntry.record : await repo.getPack(manifest.id).catch(() => null);
  if (dbExisting) {
    const ok = await window.SubtilsUI.confirm({
      title: 'Perbarui paket ini?',
      message: `Paket "${manifest.name}" sudah terpasang. Ganti dengan versi ${manifest.version}?`,
      confirmText: 'Perbarui',
      cancelText: 'Batal',
    });
    if (!ok) return;
  }

  const oldModelIds = new Set(oldEntry ? oldEntry.modelIds : []);
  const collisions = manifest.models.filter((m) => MODELS.some((x) => x.id === m.id && !oldModelIds.has(x.id)));
  if (collisions.length) {
    toast(`Gagal: ID model bentrok dengan model lain (${collisions[0].id}).`, true);
    return;
  }

  const filesBlob = {};
  let sizeBytes = 0;
  for (const [path, bytes] of parsed.files.entries()) {
    filesBlob[path] = new Blob([bytes], { type: mimeForPackPath(path) });
    sizeBytes += bytes.length;
  }
  const record = {
    id: manifest.id,
    manifest,
    files: filesBlob,
    sizeBytes,
    installedAt: (oldEntry && oldEntry.record.installedAt) || Date.now(),
  };

  let savedRecord;
  try {
    savedRecord = (await repo.savePack(record)) || record;
  } catch (err) {
    toast('Gagal menyimpan paket di browser (penyimpanan penuh/tidak tersedia).', true);
    return;
  }

  if (oldEntry) {
    await unregisterPack(manifest.id, { deleteStorage: false, silent: true });
  }

  try {
    registerPackRecord(savedRecord);
  } catch (err) {
    if (oldEntry) {
      await repo.savePack(oldEntry.record).catch(() => {});
      try { registerPackRecord(oldEntry.record); } catch {}
    } else {
      await repo.deletePack(manifest.id).catch(() => {});
    }
    renderProductCatalog();
    toast(`Gagal mengaktifkan paket: ${err.message}`, true);
    return;
  }

  renderProductCatalog();
  if ($('#packDialog')?.open) renderPackList();

  // Arahkan katalog ke grup paket baru & siapkan thumbnail model
  const targetCat = `pack:${manifest.id}`;
  const cats = $('#productCats');
  if (cats) {
    for (const btn of $$('#productCats [data-cat]')) btn.classList.toggle('is-active', btn.dataset.cat === targetCat);
  }
  filterCatalogProducts();
  const packModels = MODELS.filter((m) => m.packId === manifest.id);
  for (const m of packModels) {
    if (!thumbUrlMap[m.id]) refreshThumb(m);
  }
  syncActiveProductUI();
  toast(`Paket "${manifest.name}" v${manifest.version} terpasang: ${packModels.length} model ditambahkan.`);
}

$('#packFileInput')?.addEventListener('change', (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) importPackFile(file);
});

Object.assign(ACTIONS, {
  'pack-open': () => {
    renderPackList();
    const dlg = $('#packDialog');
    if (dlg && !dlg.open) dlg.showModal();
  },
  'pick-pack': () => $('#packFileInput')?.click(),
  'pack-show': (b) => {
    const id = b.dataset.packId;
    const dlg = $('#packDialog');
    if (dlg?.open) dlg.close();
    const cats = $('#productCats');
    if (cats) {
      for (const btn of $$('#productCats [data-cat]')) btn.classList.toggle('is-active', btn.dataset.cat === `pack:${id}`);
    }
    filterCatalogProducts();
    const catDlg = $('#productCatalogDialog');
    if (catDlg && !catDlg.open) catDlg.showModal();
  },
  'pack-del': async (b) => {
    const id = b.dataset.packId;
    const entry = installedPacks.get(id);
    if (!entry) return;
    const recordBackup = entry.record;
    const packName = entry.manifest.name;
    await unregisterPack(id, { deleteStorage: true, silent: true });
    toast(`Paket "${packName}" dihapus.`, false, null, null, {
      label: 'Urungkan',
      onClick: async () => {
        if (installedPacks.has(id)) return;
        const collisions = (recordBackup.manifest.models || []).filter((m) => MODELS.some((x) => x.id === m.id));
        if (collisions.length) {
          toast(`Tidak bisa mengurungkan: ID model bentrok (${collisions[0].id}).`, true);
          return;
        }
        try {
          const saved = (await repo.savePack(recordBackup)) || recordBackup;
          registerPackRecord(saved);
          renderProductCatalog();
          if ($('#packDialog')?.open) renderPackList();
          const restored = MODELS.filter((m) => m.packId === id);
          for (const m of restored) {
            if (!thumbUrlMap[m.id]) refreshThumb(m);
          }
          syncActiveProductUI();
          toast(`Paket "${packName}" dikembalikan.`);
        } catch (err) {
          toast(`Gagal mengurungkan: ${err.message}`, true);
        }
      },
    });
  },
});

// ---------- dragging the design on the product ----------
let drag = null, downAt = null;

// What is under the pointer: { L, group, mode, p } or null.
function under(e) {
  if (state.pattern.on) return null;
  const p = stage.pick(e.clientX, e.clientY);
  if (!p) return null;
  const touch = e.pointerType === 'touch';
  const selList = selectedLayers().filter((l) => l.visible);
  if (selList.length > 1) {
    const gm = lay.grabGroup(lay.groupBoxOf(selList, stage.area), stage.area, p.X, p.Y, touch);
    if (gm === 'scale-group') return { group: selList, mode: 'scale-group', p };
  }
  if (selList.length === 1) {
    const mode = lay.grab(selList[0], stage.area, p.X, p.Y, true, touch);
    if (mode) return { L: selList[0], mode, p };
  }
  const selSet = new Set(selList.map((l) => l.id));
  const L = [...state.layers].reverse().find((l) => l.visible && lay.grab(l, stage.area, p.X, p.Y, false, touch));
  if (L) {
    if (selList.length > 1 && selSet.has(L.id)) return { L, group: selList, mode: 'move-group', p };
    if (L.groupId) {
      const grp = state.layers.filter((l) => l.visible && l.groupId === L.groupId);
      if (grp.length > 1) return { L, group: grp, mode: 'move-group', needsSelect: true, p };
    }
    return { L, mode: 'move', p };
  }
  if (selList.length > 1 && lay.grabGroup(lay.groupBoxOf(selList, stage.area), stage.area, p.X, p.Y, touch) === 'move-group') {
    return { group: selList, mode: 'move-group', p };
  }
  return null;
}

// capture phase: runs before the orbit controls, so grabbing a design does not also turn the product
frame.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  downAt = { x: e.clientX, y: e.clientY };
  const hit = under(e);
  if (!hit) return;
  if (e.shiftKey && hit.L) {
    selectOne(hit.L.id, { toggle: true });
    if (selectedLayers().length) showTab('desain');
    changed('selected');
    downAt = null;
    return;
  }
  if (e.altKey && hit.L) {
    setSelection([hit.L.id], { raw: true });
    showTab('desain');
    changed('selected');
    if (hit.L.locked) { downAt = null; return; }
    drag = { mode: hit.mode?.endsWith('-group') ? 'move' : hit.mode, L: hit.L, start: { L: { ...hit.L }, X: hit.p.X, Y: hit.p.Y }, moved: false };
    stage.controls.enabled = false;
    stage.canvas.setPointerCapture(e.pointerId);
    return;
  }
  if (hit.mode === 'move-group' || hit.mode === 'scale-group') {
    if (hit.needsSelect && hit.L) {
      setSelection([hit.L.id]);
      showTab('desain');
      changed('selected');
    }
    const movable = hit.group.filter((l) => !l.locked);
    if (!movable.length) { downAt = null; return; }
    drag = {
      mode: hit.mode,
      clickedLayerId: hit.L?.id || null,
      start: {
        groupBox: lay.groupBoxOf(movable, stage.area),
        X: hit.p.X,
        Y: hit.p.Y,
        items: movable.map((l) => ({ id: l.id, x: l.x, y: l.y, size: l.size, aspect: l.aspect, rot: l.rot })),
      },
      moved: false,
    };
    stage.controls.enabled = false;
    stage.canvas.setPointerCapture(e.pointerId);
    return;
  }
  if (hit.L.id !== state.selected || selectedLayers().length > 1) {
    setSelection([hit.L.id]);
    showTab('desain');
    changed('selected');
  }
  // locked: selecting is all; no drag (it would let go of the layer on release), the camera turns instead
  if (hit.L.locked) { downAt = null; return; }
  drag = { mode: hit.mode, L: hit.L, start: { L: { ...hit.L }, X: hit.p.X, Y: hit.p.Y }, moved: false };
  stage.controls.enabled = false;
  stage.canvas.setPointerCapture(e.pointerId);
}, true);

let lastHoverAt = 0;
frame.addEventListener('pointermove', (e) => {
  if (!drag) {
    if (e.buttons === 0) {
      const now = performance.now();
      if (now - lastHoverAt < 50) return;
      lastHoverAt = now;
      const hit = under(e);
      const cur = { move: 'move', 'move-group': 'move', scale: 'nwse-resize', 'scale-group': 'nwse-resize', rotate: 'grab', 'side-l': 'ew-resize', 'side-r': 'ew-resize', 'side-t': 'ns-resize', 'side-b': 'ns-resize' };
      const lockedOnly = hit?.mode?.endsWith('-group') ? !hit.group.some((l) => !l.locked) : hit?.L?.locked;
      frame.style.cursor = lockedOnly ? '' : cur[hit?.mode] || '';
    }
    return;
  }
  if (e.buttons === 0 && e.pointerType !== 'touch') {
    endDrag(e);
    return;
  }
  const p = stage.pick(e.clientX, e.clientY);
  if (!p) return; // pointer left the printable surface: wait until it comes back
  const a = stage.area;
  if (drag.mode === 'move-group') {
    const m = lay.dragMoveGroup(drag.start, a, p.X, p.Y, state.layers);
    for (const pos of m.positions) {
      const tgt = state.layers.find((l) => l.id === pos.id);
      if (tgt) { tgt.x = pos.x; tgt.y = pos.y; }
    }
    snap = m.snapX || m.snapY ? { x: m.snapX, y: m.snapY, lineX: m.snapLineX, lineY: m.snapLineY } : null;
  } else if (drag.mode === 'scale-group') {
    for (const pos of lay.dragScaleGroup(drag.start, a, p.X, p.Y)) {
      const tgt = state.layers.find((l) => l.id === pos.id);
      if (tgt) { tgt.size = pos.size; tgt.x = pos.x; tgt.y = pos.y; }
    }
  } else {
    const { L, start } = drag;
    if (drag.mode === 'move') {
      const m = lay.dragMove(start, a, p.X, p.Y, state.layers);
      L.x = m.x;
      L.y = m.y;
      snap = m.snapX || m.snapY ? { x: m.snapX, y: m.snapY, lineX: m.snapLineX, lineY: m.snapLineY } : null;
    } else if (drag.mode === 'scale') L.size = lay.dragScale(start, a, p.X, p.Y);
    else if (drag.mode.startsWith('side-')) Object.assign(L, lay.dragSide(start, a, p.X, p.Y, drag.mode));
    else L.rot = lay.dragRotate(start, a, p.X, p.Y);
  }
  drag.moved = true;
  artDirty = true;
  stage.requestRender();
});

function endDrag(e) {
  if (drag) {
    stage.controls.enabled = true;
    snap = null;
    const wasMoved = drag.moved;
    const clickedLayerId = drag.clickedLayerId;
    const dragMode = drag.mode;
    if (drag.L?.sample) delete drag.L.sample;
    drag = null;
    if (wasMoved) {
      for (const L of selectedLayers()) if (L.sample) delete L.sample;
      artDirty = true;
      stage.requestRender();
      commit();
    } else {
      artDirty = true;
      stage.requestRender();
      if (dragMode === 'move-group' && clickedLayerId) {
        setSelection([clickedLayerId]);
        changed('selected');
      }
    }
  } else if (downAt && selectedLayers().length && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 4) {
    setSelection([]); // a plain click beside the design lets go of it
    changed('selected');
  }
  downAt = null;
}
frame.addEventListener('pointerup', endDrag);
frame.addEventListener('pointercancel', endDrag);

frame.addEventListener('dblclick', (e) => {
  if (under(e)?.L.type !== 'text') return;
  showTab('desain');
  $('#textBox').focus();
});

// ---------- right-click menu on the picture ----------
const ctxMenu = $('#ctxMenu');
let ctxAt = null;   // { x, y } of the last right-click on the bare product, for what the menu adds there
let imageAt = null; // ctxAt handed to the image picker; used or cleared by the next addImages / cancel

const layerClipboard = { items: [], assets: new Map(), pasteCount: 0 };

function copySelectedLayers() {
  const list = selectedLayers();
  if (!list.length) return 0;
  layerClipboard.items = list.map((l) => {
    const c = clone(l);
    delete c.sample;
    return c;
  });
  layerClipboard.assets.clear();
  for (const l of list) {
    if (l.type === 'image' && l.asset && design.assets.has(l.asset)) {
      const a = design.assets.get(l.asset);
      layerClipboard.assets.set(l.asset, { src: a.src, fileName: a.fileName, rawFile: a.rawFile });
    }
  }
  layerClipboard.pasteCount = 0;
  toast(list.length > 1 ? `${list.length} elemen disalin. Tekan Ctrl+V untuk tempel.` : 'Elemen disalin. Tekan Ctrl+V untuk tempel.');
  return list.length;
}

function pasteCopiedLayers({ at = null } = {}) {
  if (!layerClipboard.items.length || !stage.area) return false;
  for (const [id, cached] of layerClipboard.assets.entries()) {
    if (!design.assets.has(id) && cached?.src) {
      design.putAsset(id, cached.src, cached.rawFile || null);
    }
  }
  layerClipboard.pasteCount += 1;
  const gb = at ? lay.groupBoxOf(layerClipboard.items, stage.area) : null;
  const dx = at && gb ? (at.x - gb.x) : 0.03 * layerClipboard.pasteCount;
  const dy = at && gb ? (at.y - gb.y) : -0.04 * layerClipboard.pasteCount;
  const rawCopies = layerClipboard.items.map((item) => {
    const copy = {
      ...clone(item),
      id: 'L' + ++layerSerial,
      x: stage.area.wrap ? mod1(item.x + dx) : Math.min(2.5, Math.max(-1.5, item.x + dx)),
      y: Math.min(2.5, Math.max(-1.5, item.y + dy)),
    };
    delete copy.sample;
    return copy;
  });
  const copies = lay.remapGroupIds(rawCopies, state.layers);
  state.layers.push(...copies);
  const newIds = copies.map((c) => c.id);
  sanitizeClipMasks();
  setSelection(newIds, { raw: true });
  changed('layers');
  commit();
  toast(newIds.length > 1 ? `${newIds.length} elemen ditempel.` : 'Elemen ditempel.');
  return true;
}

function openContextMenuAt(e, hit, p) {
  ctxAt = null;
  const hitLayer = hit?.L || hit?.group?.[0] || null;
  if (hitLayer) {
    if (!selectedLayers().some((l) => l.id === hitLayer.id)) {
      setSelection([hitLayer.id]);
      changed('selected');
    }
    const selList = selectedLayers();
    const lock = $('[data-act="layer-lock"]', ctxMenu);
    const allLocked = selList.length > 1 ? selList.every((l) => l.locked) : hitLayer.locked;
    lock.innerHTML = icon(allLocked ? 'lock-open' : 'lock') + '<span></span>';
    lock.lastChild.textContent = allLocked ? 'Buka kunci posisi' : 'Kunci posisi';
    const gIds = new Set(selList.map((l) => l.groupId).filter(Boolean));
    const alreadySingleGroup = selList.length > 1 && gIds.size === 1 && selList.every((l) => l.groupId);
    const ctxMake = $('#ctxGroupMake');
    const ctxUngrp = $('#ctxGroupUngroup');
    const ctxSave = $('#ctxSaveOrnament');
    if (ctxMake) ctxMake.hidden = !(selList.length > 1 && !alreadySingleGroup);
    if (ctxUngrp) ctxUngrp.hidden = gIds.size === 0;
    if (ctxSave) ctxSave.hidden = selList.length === 0;
  } else if (p) {
    const a = stage.area;
    ctxAt = { x: p.X / a.w, y: 1 - p.Y / a.h }; // inverse of layout.boxOf
  }
  const pasteBtn = $('#ctxPasteBtn');
  if (pasteBtn) pasteBtn.hidden = !layerClipboard.items.length;
  for (const g of $$('[data-ctx]', ctxMenu)) g.hidden = g.dataset.ctx !== (hitLayer ? 'layer' : 'empty');
  if (!ctxMenu.matches(':popover-open')) ctxMenu.showPopover();
  ctxMenu.style.left = Math.max(8, Math.min(e.clientX, innerWidth - ctxMenu.offsetWidth - 8)) + 'px';
  ctxMenu.style.top = Math.max(8, Math.min(e.clientY, innerHeight - ctxMenu.offsetHeight - 8)) + 'px';
  $('[data-ctx]:not([hidden]) button', ctxMenu).focus();
}

frame.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (drag) return;
  const hit = under(e);
  const p = hit ? null : stage.pick(e.clientX, e.clientY);
  openContextMenuAt(e, hit, p);
});

$('#bpCanvas').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const res = bp2d.pickAtClient(e.clientX, e.clientY);
  if (!res) return;
  openContextMenuAt(e, res.hit, res.inSheet ? res.pt : null);
});

$('#blueprintPane').addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
});
$('#blueprintPane').addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  addImages([...e.dataTransfer.files]);
});

// ---------- drop, paste, keyboard ----------
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
stageEl.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  $('#drop').hidden = false;
});
stageEl.addEventListener('dragleave', (e) => {
  if (!stageEl.contains(e.relatedTarget)) $('#drop').hidden = true;
});
stageEl.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  $('#drop').hidden = true;
  addImages([...e.dataTransfer.files]);
});

document.addEventListener('copy', (e) => {
  const t = e.target;
  if (t.matches('textarea, select, input[type=text], input[type=number]') || $('#help').open || $('#credits').open || $('#projectsDialog')?.open) return;
  if (!selectedLayers().length) return;
  e.preventDefault();
  copySelectedLayers();
  e.clipboardData?.setData('application/x-moxup', '1');
  e.clipboardData?.setData('text/plain', 'moxup-layers');
});

document.addEventListener('paste', (e) => {
  const t = e.target;
  if (t.matches('textarea, select, input[type=text], input[type=number]') || $('#help').open || $('#credits').open || $('#projectsDialog')?.open) return;
  const isInternal = e.clipboardData?.getData('application/x-moxup') === '1' || e.clipboardData?.getData('text/plain') === 'moxup-layers';
  if (isInternal && layerClipboard.items.length) {
    e.preventDefault();
    pasteCopiedLayers();
    return;
  }
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
  if (files.length) {
    e.preventDefault();
    addImages(files);
    return;
  }
  if (layerClipboard.items.length) {
    e.preventDefault();
    pasteCopiedLayers();
  }
});

document.addEventListener('keydown', (e) => {
  const ctrl = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
  if (ctrl && key === 's') {
    e.preventDefault();
    ACTIONS['save-project']($('#btnQuickSave'));
    return;
  }
  const t = e.target;
  // while typing, every key belongs to the text box
  // the open right-click menu keeps its keys too (Esc closes it, it must not also let go of the layer)
  if (t.matches('textarea, select, input[type=text], input[type=number]') || t.closest('#ctxMenu') || $('#help').open || $('#credits').open || $('#projectsDialog')?.open) return;
  if (ctrl && key === 'z') { e.preventDefault(); travel(e.shiftKey ? 1 : -1); return; }
  if (ctrl && key === 'y') { e.preventDefault(); travel(1); return; }
  if (ctrl && key === 'a' && state.layers.length) { e.preventDefault(); ACTIONS['select-all'](); return; }
  const selList = selectedLayers();
  if (!selList.length) return;
  const isMulti = selList.length > 1;
  if (ctrl && key === 'g' && !e.shiftKey) {
    e.preventDefault();
    if (isMulti) ACTIONS['group-make']();
    return;
  }
  if (ctrl && (key === 'u' || (key === 'g' && e.shiftKey))) {
    e.preventDefault();
    if (selList.some((l) => l.groupId)) ACTIONS['group-ungroup']();
    return;
  }
  if (ctrl && (e.code === 'BracketRight' || key === ']' || key === '}')) {
    e.preventDefault();
    ACTIONS[isMulti ? 'group-up' : (e.shiftKey ? 'layer-top' : 'layer-up')]();
    return;
  }
  if (ctrl && (e.code === 'BracketLeft' || key === '[' || key === '{')) {
    e.preventDefault();
    ACTIONS[isMulti ? 'group-down' : (e.shiftKey ? 'layer-bottom' : 'layer-down')]();
    return;
  }
  if (t.matches('input')) return; // sliders and checkboxes keep their own arrow keys
  if (ctrl && key === 'd') { e.preventDefault(); ACTIONS[isMulti ? 'group-dup' : 'layer-dup'](); return; }
  if (key === 'delete' || key === 'backspace') { e.preventDefault(); isMulti ? ACTIONS['group-del']() : removeLayer(selList[0].id); return; }
  if (key === 'escape') { setSelection([]); changed('selected'); return; }
  const step = e.shiftKey ? 0.02 : 0.004;
  const move = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, step], arrowdown: [0, -step] }[key];
  if (!move) return;
  e.preventDefault();
  const movable = selList.filter((l) => !l.locked);
  if (!movable.length) return;
  for (const l of movable) {
    delete l.sample;
    l.x = stage.area.wrap ? mod1(l.x + move[0]) : Math.min(2.5, Math.max(-1.5, l.x + move[0]));
    l.y = Math.min(2.5, Math.max(-1.5, l.y + move[1]));
  }
  changed('layers');
  commit();
});

// ---------- start ----------
function syncSliderVisual(el) {
  const shell = el.closest('.sbt-slider-shell');
  if (!shell) return;
  const min = parseFloat(el.min || '0'), max = parseFloat(el.max || '100'), val = parseFloat(el.value || '0');
  const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
  shell.querySelector('.sbt-slider-fill').style.width = pct + '%';
  shell.querySelector('.sbt-slider-knob').style.left = pct + '%';
}

function upgradeSliders() {
  for (const el of $$('input[type="range"]')) {
    if (el.closest('.sbt-slider-shell')) continue;
    const shell = document.createElement('div');
    shell.className = 'sbt-slider-shell';
    el.classList.add('sbt-range-input');
    el.replaceWith(shell);
    shell.append(el);
    shell.insertAdjacentHTML('beforeend', '<div class="sbt-slider-groove"><div class="sbt-slider-fill"></div></div><div class="sbt-slider-knob"></div>');
  }
}

let prodBrandId = 'subfiksi';

function renderPrintBrandContextOptions(allList = getBrandPalettes()) {
  const ctxSel = $('#printBrandContext');
  if (!ctxSel) return;
  const curVal = state.printOut?.brandContext || 'auto';
  ctxSel.replaceChildren();
  const baseOpts = [
    { value: 'auto', label: 'Otomatis (Semua)' },
    { value: 'none', label: 'Tanpa Label Brand' },
  ];
  for (const o of baseOpts) {
    const opt = document.createElement('option');
    opt.value = o.value;
    opt.textContent = o.label;
    ctxSel.append(opt);
  }
  const grp = document.createElement('optgroup');
  grp.label = 'Brand Spesifik';
  for (const b of allList) {
    const opt = document.createElement('option');
    opt.value = b.id;
    opt.textContent = `Khusus: ${b.name}`;
    grp.append(opt);
  }
  ctxSel.append(grp);
  ctxSel.value = (curVal === 'auto' || curVal === 'none' || allList.some((b) => b.id === curVal)) ? curVal : 'auto';
}

function renderBrandManagerModal() {
  const dlg = $('#brandMgrDialog');
  const listEl = $('#brandMgrList');
  if (!dlg || !listEl || !dlg.open) return;
  const allList = getBrandPalettes();
  const { pinned, hidden } = getBrandPrefs();
  const hiddenSet = new Set(hidden);
  const q = ($('#brandMgrSearch')?.value || '').trim().toLowerCase();
  const filtered = q ? allList.filter((b) => b.name.toLowerCase().includes(q)) : allList;

  const metaEl = $('#brandMgrMeta');
  if (metaEl) metaEl.textContent = `${allList.length - hidden.length} dari ${allList.length} brand ditampilkan · ${pinned.length}/3 disematkan`;
  const showAllBtn = $('#btnBrandShowAll');
  if (showAllBtn) showAllBtn.hidden = hidden.length === 0;

  listEl.replaceChildren();
  for (const b of filtered) {
    const isHidden = hiddenSet.has(b.id);
    const isPinned = pinned.includes(b.id);
    const row = document.createElement('div');
    row.className = 'mox-bmgr-row' + (isHidden ? ' is-hidden' : '');

    const info = document.createElement('div');
    info.className = 'mox-bmgr-info';
    const dots = document.createElement('span');
    dots.className = 'mox-bmgr-dots';
    for (const c of (b.colors || []).slice(0, 4)) {
      const dot = document.createElement('span');
      dot.className = 'mox-bmgr-dot';
      dot.style.backgroundColor = c.hex;
      dots.append(dot);
    }
    const nameEl = document.createElement('span');
    nameEl.className = 'mox-bmgr-name';
    nameEl.textContent = b.name;
    info.append(dots, nameEl);

    const ctrl = document.createElement('div');
    ctrl.className = 'mox-bmgr-ctrl';

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'mox-brand-icon-btn' + (isPinned ? ' is-active' : '');
    pinBtn.dataset.mgrPin = b.id;
    pinBtn.textContent = isPinned ? '★' : '☆';
    pinBtn.title = isPinned ? 'Lepas pin' : 'Sematkan ke 3 akses cepat';
    pinBtn.disabled = isHidden;
    ctrl.append(pinBtn);

    const swLbl = document.createElement('label');
    swLbl.className = 'mox-switch';
    swLbl.title = isHidden ? 'Tampilkan brand di daftar' : 'Sembunyikan brand dari daftar';
    const swChk = document.createElement('input');
    swChk.type = 'checkbox';
    swChk.checked = !isHidden;
    swChk.dataset.mgrToggle = b.id;
    const swTrack = document.createElement('span');
    swTrack.className = 'mox-switch-track';
    swLbl.append(swChk, swTrack);
    ctrl.append(swLbl);

    row.append(info, ctrl);
    listEl.append(row);
  }
}

function renderProductBrands() {
  const selEl = $('#prodBrandSelect');
  const pinBtn = $('#btnProdPin');
  const mgrBtn = $('#btnProdManage');
  const pinsEl = $('#prodBrandPins');
  const swEl = $('#prodBrandSwatches');
  const capEl = $('#prodBrandCap');
  const allList = getBrandPalettes();
  renderPrintBrandContextOptions(allList);
  renderBrandManagerModal();
  if (!selEl || !swEl) return;

  const { pinned, hidden } = getBrandPrefs();
  const hiddenSet = new Set(hidden);
  const visible = allList.filter((b) => !hiddenSet.has(b.id));
  const pool = visible.length ? visible : allList;

  if (!pool.some((b) => b.id === prodBrandId)) {
    prodBrandId = pinned.find((id) => pool.some((b) => b.id === id)) || pool[0]?.id || 'subfiksi';
  }
  const cur = pool.find((b) => b.id === prodBrandId) || pool[0];
  const activeHex = (model?.parts?.atap_depan ? get('colors.tentRoofAll') : state.colors?.body || '').toUpperCase();

  selEl.replaceChildren();
  for (const b of pool) {
    const opt = document.createElement('option');
    opt.value = b.id;
    opt.textContent = b.name;
    if (b.id === cur?.id) opt.selected = true;
    selEl.append(opt);
  }

  if (pinBtn) {
    const isPinned = pinned.includes(cur?.id);
    pinBtn.classList.toggle('is-active', isPinned);
    pinBtn.textContent = isPinned ? '★' : '☆';
    pinBtn.title = isPinned ? 'Lepas pin dari akses cepat' : 'Sematkan ke akses cepat (maks. 3)';
  }
  if (mgrBtn) mgrBtn.classList.toggle('is-active', hidden.length > 0);

  if (pinsEl) {
    const pinList = pinned.map((id) => pool.find((b) => b.id === id)).filter(Boolean);
    pinsEl.innerHTML = pinList.map((b) =>
      `<button type="button" class="mox-brand-pin-btn ${b.id === cur?.id ? 'is-active' : ''}" data-prod-brand="${b.id}" title="${escHtml(b.name)}">${escHtml(b.name)}</button>`
    ).join('');
  }

  const colors = cur?.colors || [];
  swEl.innerHTML = colors.map((c) =>
    `<button type="button" class="mox-brand-tile" data-swatch="colors.body" data-v="${c.hex}" data-name="${c.name.replace(/"/g, '&quot;')}" style="background:${c.hex}" title="${c.name} (${c.hex})" aria-label="${c.name} (${c.hex})"></button>`
  ).join('');
  if (capEl) {
    const matched = colors.find((c) => c.hex === activeHex);
    capEl.innerHTML = matched
      ? `<strong>${escHtml(matched.name)}</strong><span>${matched.hex}</span>`
      : `<span>${escHtml(cur?.name || 'Brand')}</span><span>${colors.length} warna</span>`;
  }
}

function renderComponentThumb(comp) {
  try {
    const cv = document.createElement('canvas');
    cv.width = 160;
    cv.height = 160;
    const area = { w: 160, h: 160, unit: 160, wrap: false, midX: 0.5, midY: 0.5, bandY0: 0, bandY1: 1 };
    const tmpLayers = lay.instantiateGroupComponent(comp, area, { fillRatio: 0.82 });
    design.compose(cv, area, tmpLayers, null, null, null, null);
    return cv.toDataURL('image/png');
  } catch {
    return null;
  }
}

const RECENT_PRODS_KEY = 'moxup.recentProducts.v1';
const DEFAULT_RECENT_PRODS = ['umbul-umbul', 'tenda-piramid-3x3', 'mug', 'box-mailer'];
const CAT_LABELS = { drink: 'Gelas & Botol', box: 'Kemasan', booth: 'Booth & Promo', k3: 'K3 & Rambu', apparel: 'Baju & Apparel', custom: 'Model Kustom' };
const thumbUrlMap = {};

function getRecentProducts() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_PRODS_KEY) || 'null');
    if (Array.isArray(parsed) && parsed.length) return parsed.slice(0, 4);
  } catch {}
  return [...DEFAULT_RECENT_PRODS];
}

function recordRecentProduct(id) {
  if (!id || !MODELS.some((m) => m.id === id)) return;
  const next = [id, ...getRecentProducts().filter((x) => x !== id)].slice(0, 4);
  try { localStorage.setItem(RECENT_PRODS_KEY, JSON.stringify(next)); } catch {}
}

function syncActiveProductUI() {
  const m = model || MODELS.find((x) => x.id === state.product) || MODELS[0];
  if (!m) return;
  const thumb = $('#activeProdThumb');
  if (thumb) {
    const url = thumbUrlMap[m.id];
    if (url) thumb.src = url;
    else thumb.removeAttribute('src');
  }
  const catEl = $('#activeProdCat');
  if (catEl) catEl.textContent = CAT_LABELS[m.cat] || 'Produk 3D';
  const nameEl = $('#activeProdName');
  if (nameEl) nameEl.textContent = m.name;

  const strip = $('#prodQuickStrip');
  if (strip) {
    const recIds = getRecentProducts().filter((id) => MODELS.some((x) => x.id === id));
    while (recIds.length < 4 && recIds.length < MODELS.length) {
      const next = MODELS.find((x) => !recIds.includes(x.id));
      if (!next) break;
      recIds.push(next.id);
    }
    strip.innerHTML = recIds.slice(0, 4).map((id) => {
      const pm = MODELS.find((x) => x.id === id);
      if (!pm) return '';
      const url = thumbUrlMap[id] || '';
      const imgTag = url ? `<img src="${url}" alt="">` : `<img alt="">`;
      return `<button type="button" data-act="product" data-id="${pm.id}" aria-pressed="${String(pm.id === state.product)}" data-draft="${draftProductSet.has(pm.id) ? '1' : '0'}" title="${escHtml(pm.name)}">${imgTag}<span class="mox-prod-quick-label">${escHtml(pm.name)}</span></button>`;
    }).join('');
  }
}

function filterCatalogProducts() {
  const activeCat = $('#productCats .is-active')?.dataset.cat || 'all';
  const packId = activeCat.startsWith('pack:') ? activeCat.slice(5) : null;
  const q = ($('#catalogSearch')?.value || '').trim().toLowerCase();
  let visibleCount = 0;
  for (const p of $$('#products button')) {
    const catOk = activeCat === 'all' || (packId ? p.dataset.pack === packId : p.dataset.cat === activeCat);
    const textOk = !q || p.textContent.toLowerCase().includes(q);
    p.hidden = !(catOk && textOk);
    if (!p.hidden) visibleCount++;
  }
  const glbCard = $('#customGlbCard');
  if (glbCard) glbCard.hidden = activeCat !== 'custom';
  const activePack = packId && typeof installedPacks !== 'undefined' ? installedPacks.get(packId) : null;
  const delActiveBtn = $('#btnDeleteActivePack');
  if (delActiveBtn) {
    delActiveBtn.hidden = !packId;
    if (packId) {
      delActiveBtn.dataset.packId = packId;
      delActiveBtn.title = `Hapus paket ${activePack?.manifest.name || packId}`;
      delActiveBtn.setAttribute('aria-label', delActiveBtn.title);
    } else {
      delete delActiveBtn.dataset.packId;
    }
  }
  const meta = $('#catalogMeta');
  if (meta) {
    if (packId) {
      meta.textContent = activePack
        ? `${visibleCount} model dari paket "${activePack.manifest.name}" v${activePack.manifest.version}.`
        : `${visibleCount} model ditampilkan.`;
    } else {
      meta.textContent = activeCat === 'custom'
        ? 'Unggah file .glb dari komputer untuk dijadikan produk mockup.'
        : `${visibleCount} dari ${MODELS.length} produk ditampilkan.`;
    }
  }
}

function buildLists() {
  if (typeof renderProductCatalog === 'function') renderProductCatalog();
  $('#catalogSearch')?.addEventListener('input', () => filterCatalogProducts());
  syncActiveProductUI();
  filterCatalogProducts();
  const swatches = (path, list) => list.map((c) => `<button type="button" data-swatch="${path}" data-v="${c}" style="background:${c}" title="${c}" aria-label="Warna ${c}"></button>`).join('');
  $('#bodySwatches').innerHTML = swatches('colors.body', SWATCHES);
  $('#bgSwatches').innerHTML = swatches('scene.bg1', BG_SWATCHES);
  renderProductBrands();
  let ornCat = 'all';
  function renderOrnamentGallery() {
    const catsEl = $('#ornamentCats');
    const gridEl = $('#ornamentGrid');
    const capEl = $('#ornamentCap');
    if (!catsEl || !gridEl) return;
    const cats = [...ORNAMENT_CATS, { id: 'saved', label: `Grup Saya (${savedComponents.length})` }];
    catsEl.innerHTML = cats.map((c) =>
      `<button type="button" class="mox-brand-tab ${c.id === ornCat ? 'is-active' : ''}" data-orn-cat="${c.id}">${escHtml(c.label)}</button>`
    ).join('');
    if (ornCat === 'saved') {
      if (!savedComponents.length) {
        gridEl.innerHTML = '<p class="mox-note" style="grid-column:1/-1;padding:8px 4px;">Belum ada grup tersimpan. Pilih 2+ objek lalu klik <b>Simpan ke Ornamen Saya</b>.</p>';
      } else {
        gridEl.innerHTML = savedComponents.map((c) =>
          `<div class="mox-orn-tile--saved">` +
            `<button type="button" class="mox-orn-tile" style="width:100%" data-act="insert-component" data-comp="${escHtml(c.id)}" title="${escHtml(c.name)}" aria-label="Tambah grup ${escHtml(c.name)}">` +
              (c.thumbDataUrl ? `<img src="${c.thumbDataUrl}" alt="">` : `<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="15" y="15" width="70" height="70" rx="8"/></svg>`) +
              `<span class="mox-orn-name">${escHtml(c.name)}</span>` +
            `</button>` +
            `<button type="button" class="mox-orn-del" data-act="delete-component" data-comp="${escHtml(c.id)}" title="Hapus ornamen tersimpan" aria-label="Hapus ${escHtml(c.name)}">×</button>` +
          `</div>`
        ).join('');
      }
      if (capEl) capEl.textContent = `${savedComponents.length} grup tersimpan`;
      return;
    }
    const list = ornCat === 'all' ? ORNAMENTS : ORNAMENTS.filter((o) => o.cat === ornCat);
    gridEl.innerHTML = list.map((o) =>
      `<button type="button" class="mox-orn-tile" data-act="add-ornament" data-ornament="${o.id}" title="${o.name}" aria-label="Tambah ornamen ${o.name}">` +
        `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${o.paths.join(' ')}" fill-rule="evenodd"/></svg>` +
        `<span class="mox-orn-name">${o.name}</span>` +
      `</button>`
    ).join('');
    if (capEl) capEl.textContent = `${list.length} motif`;
  }
  refreshOrnamentGallery = renderOrnamentGallery;
  setOrnamentCategory = (cat) => { ornCat = cat; renderOrnamentGallery(); };
  renderOrnamentGallery();
  $('#ornamentCats')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-orn-cat]');
    if (!b) return;
    ornCat = b.dataset.ornCat;
    renderOrnamentGallery();
  });
  $('#ornamentGrid')?.addEventListener('mouseover', (e) => {
    const tile = e.target.closest('.mox-orn-tile');
    const capEl = $('#ornamentCap');
    if (tile && capEl) capEl.innerHTML = `<strong>${escHtml(tile.title)}</strong>`;
  });
  $('#ornamentGrid')?.addEventListener('mouseleave', () => {
    const capEl = $('#ornamentCap');
    if (!capEl) return;
    if (ornCat === 'saved') { capEl.textContent = `${savedComponents.length} grup tersimpan`; return; }
    const count = ornCat === 'all' ? ORNAMENTS.length : ORNAMENTS.filter((o) => o.cat === ornCat).length;
    capEl.textContent = `${count} motif`;
  });
  $('#prodBrandSelect')?.addEventListener('change', (e) => {
    prodBrandId = e.target.value;
    renderProductBrands();
    syncUI();
    window.dispatchEvent(new CustomEvent('mox:brands-changed', { detail: { activeBrandId: prodBrandId, source: 'sidebar' } }));
  });
  $('#btnProdPin')?.addEventListener('click', () => {
    togglePinBrand(prodBrandId);
    renderProductBrands();
    window.dispatchEvent(new CustomEvent('mox:brands-changed', { detail: { activeBrandId: prodBrandId, source: 'sidebar' } }));
  });
  $('#btnProdManage')?.addEventListener('click', () => {
    const dlg = $('#brandMgrDialog');
    if (!dlg) return;
    if ($('#brandMgrSearch')) $('#brandMgrSearch').value = '';
    if (!dlg.open) dlg.showModal();
    renderBrandManagerModal();
  });
  $('#brandMgrSearch')?.addEventListener('input', () => renderBrandManagerModal());
  $('#btnBrandShowAll')?.addEventListener('click', () => {
    restoreAllHiddenBrands();
    renderProductBrands();
    window.dispatchEvent(new CustomEvent('mox:brands-changed', { detail: { source: 'sidebar' } }));
  });
  $('#brandMgrList')?.addEventListener('click', (e) => {
    const pBtn = e.target.closest('[data-mgr-pin]');
    if (pBtn) {
      togglePinBrand(pBtn.dataset.mgrPin);
      renderProductBrands();
      window.dispatchEvent(new CustomEvent('mox:brands-changed', { detail: { activeBrandId: prodBrandId, source: 'sidebar' } }));
    }
  });
  $('#brandMgrList')?.addEventListener('change', (e) => {
    const chk = e.target.closest('[data-mgr-toggle]');
    if (!chk) return;
    if (!toggleHideBrand(chk.dataset.mgrToggle)) {
      chk.checked = true;
      toast('Minimal 1 palet brand harus tetap terlihat.', true);
      return;
    }
    renderProductBrands();
    window.dispatchEvent(new CustomEvent('mox:brands-changed', { detail: { source: 'sidebar' } }));
  });
  $('#prodBrandPins')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-prod-brand]');
    if (!b) return;
    prodBrandId = b.dataset.prodBrand;
    renderProductBrands();
    syncUI();
    window.dispatchEvent(new CustomEvent('mox:brands-changed', { detail: { activeBrandId: prodBrandId, source: 'sidebar' } }));
  });
  $('#prodBrandSwatches')?.addEventListener('mouseover', (e) => {
    const tile = e.target.closest('[data-swatch]');
    const capEl = $('#prodBrandCap');
    if (tile && capEl) capEl.innerHTML = `<strong>${escHtml(tile.dataset.name)}</strong><span>${tile.dataset.v}</span>`;
  });
  $('#prodBrandSwatches')?.addEventListener('mouseleave', () => renderProductBrands());
  window.addEventListener('mox:brands-changed', (e) => {
    if (e.detail?.source === 'sidebar') return;
    renderProductBrands();
    syncUI();
  });
  initColorPicker({ get, set, changed, commit, resolveDef: (btn) => btn.dataset.def });
  const finSw = $('#finishSwatches');
  if (finSw) {
    finSw.innerHTML = Object.entries(FINISHES).map(([id, f]) =>
      `<button type="button" class="mox-mat-tile" data-v="${id}" title="${f.label}" aria-label="${f.label}"></button>`
    ).join('');
    finSw.addEventListener('mouseover', (e) => {
      const t = e.target.closest('[data-v]');
      const cap = $('#finishCap');
      if (t && cap && FINISHES[t.dataset.v]) cap.innerHTML = `<strong>${escHtml(FINISHES[t.dataset.v].label)}</strong><span>Kilap ${Math.round(FINISHES[t.dataset.v].v.gloss * 100)}%</span>`;
    });
    finSw.addEventListener('mouseleave', () => syncUI());
  }
  const texSw = $('#textureSwatches');
  if (texSw) {
    texSw.innerHTML = Object.entries(TEXTURES).map(([id, t]) =>
      `<button type="button" class="mox-mat-tile" data-v="${id}" title="${t.label}" aria-label="${t.label}"></button>`
    ).join('');
    texSw.addEventListener('mouseover', (e) => {
      const t = e.target.closest('[data-v]');
      const cap = $('#textureCap');
      if (t && cap && TEXTURES[t.dataset.v]) {
        const tv = TEXTURES[t.dataset.v];
        cap.innerHTML = tv.v.strength ? `<strong>${escHtml(tv.label)}</strong><span>Serat ${Math.round(tv.v.strength * 100)}%</span>` : `<strong>${escHtml(tv.label)}</strong><span>Tanpa tekstur</span>`;
      }
    });
    texSw.addEventListener('mouseleave', () => syncUI());
  }
  $('#envs').innerHTML = Object.entries(ENVS).map(([id, e]) => `<button type="button" data-v="${id}">${e.label}</button>`).join('');
  $('#fonts').innerHTML = FONTS.map((f) => `<option value="${f.name}" style="font-family:'${f.name}'">${f.label} (${f.name})</option>`).join('');
  for (const [id, axis] of [['#bpW', 'w'], ['#bpW2', 'w'], ['#bpH', 'h'], ['#bpH2', 'h']]) {
    const inp = $(id);
    if (!inp) continue;
    inp.addEventListener('input', () => setBpDimension(axis, inp.value));
    inp.addEventListener('change', () => { setBpDimension(axis, inp.value); commit(); });
  }

  const layerList = $('#layers');
  let dragLayerId = null;
  const clearDropMarks = () => {
    for (const row of $$('#layers li')) row.classList.remove('drop-before', 'drop-after', 'is-dragging');
  };
  layerList?.addEventListener('dragstart', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    dragLayerId = li.dataset.id;
    li.classList.add('is-dragging');
    if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragLayerId); }
  });
  layerList?.addEventListener('dragover', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li || !dragLayerId || li.dataset.id === dragLayerId) return;
    e.preventDefault();
    for (const row of $$('#layers li')) row.classList.remove('drop-before', 'drop-after');
    const r = li.getBoundingClientRect();
    li.classList.add(e.clientY > r.top + r.height / 2 ? 'drop-after' : 'drop-before');
  });
  layerList?.addEventListener('dragleave', (e) => {
    const li = e.target.closest('li[data-id]');
    if (li && !li.contains(e.relatedTarget)) li.classList.remove('drop-before', 'drop-after');
  });
  layerList?.addEventListener('drop', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li || !dragLayerId || li.dataset.id === dragLayerId) return;
    e.preventDefault();
    const r = li.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    const dragged = state.layers.find((l) => l.id === dragLayerId);
    if (dragged) {
      const visual = [...state.layers].reverse().filter((l) => l.id !== dragLayerId);
      const tIdx = visual.findIndex((l) => l.id === li.dataset.id);
      if (tIdx >= 0) {
        visual.splice(after ? tIdx + 1 : tIdx, 0, dragged);
        state.layers = visual.reverse();
        sanitizeClipMasks();
        changed('layers');
        commit();
      }
    }
    dragLayerId = null;
    clearDropMarks();
  });
  layerList?.addEventListener('dragend', () => {
    dragLayerId = null;
    clearDropMarks();
  });

  $('#projectFile')?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) importProjectFromFile(file);
  });
  $('#projNameInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      ACTIONS['proj-save-current']($('#btnProjSaveCurrent'));
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && saveDirty && !suppressAutoSave) {
      clearTimeout(autoSaveTimer);
      saveCurrentDraft({ withThumb: false }).catch(() => {});
    }
  });
}

async function start() {
  await loadInstalledPacks();
  buildLists();
  upgradeSliders();
  layoutFrame();
  applyScene();
  await Promise.allSettled(
    FONTS.flatMap((f) => [
      document.fonts.load(`400 24px "${f.name}"`),
      document.fonts.load(`700 24px "${f.name}"`),
    ]),
  );
  let restored = false;
  try {
    const [session, drafts, projects, comps] = await Promise.all([
      repo.getSession().catch(() => null),
      repo.listDrafts().catch(() => []),
      repo.listProjects().catch(() => []),
      repo.listComponents().catch(() => []),
    ]);
    savedComponents = comps;
    refreshOrnamentGallery();
    draftProductSet = new Set(drafts.map((d) => d.productId));
    const targetId = session?.lastProduct;
    const activeProj = session?.activeProjectId ? projects.find((p) => p.id === session.activeProjectId) : null;
    const targetDraft = targetId ? drafts.find((d) => d.productId === targetId) : null;

    if (activeProj && (!targetDraft || (activeProj.updatedAt || 0) >= (targetDraft.updatedAt || 0))) {
      restored = await restoreRecord(activeProj, { isProject: true });
    } else if (targetDraft) {
      restored = await restoreRecord(targetDraft, { isProject: false });
      if (restored && activeProj && targetDraft.projectId === activeProj.id && (targetDraft.updatedAt || 0) > (activeProj.updatedAt || 0)) {
        saveDirty = true;
      }
    } else if (targetId && MODELS.some((x) => x.id === targetId)) {
      restored = await applyCleanProduct(targetId);
    }
  } catch {}

  if (!restored) {
    await setProduct(state.product, { remap: false });
    if (!model) return;
    await addSample();
    hist.list = [snapshot()];
    changed('layers');
  }
  if (!model) return;
  syncDraftDots();
  syncSaveHeaderUI();
  document.body.dataset.ready = '1';
  $('#startup').remove();
  // pictures for the product list, once the first product is on screen
  stage.thumbnails(MODELS).then((urls) => {
    for (const [id, url] of Object.entries(urls)) {
      if (thumbUrlMap[id]) continue; // preview dari paket tetap dipakai
      thumbUrlMap[id] = url;
      const img = $('#thumb-' + id);
      if (img) img.src = url;
    }
    syncActiveProductUI();
  }, () => {});
}
if (!('closedBy' in HTMLDialogElement.prototype)) {
  const outside = (e, d) => {
    const r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const d of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressed = false;
    d.addEventListener('pointerdown', (e) => { pressed = outside(e, d); });
    d.addEventListener('pointerup', (e) => { if (pressed && outside(e, d)) d.close(); });
  }
}

start();
