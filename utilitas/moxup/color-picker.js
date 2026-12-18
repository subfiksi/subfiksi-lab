// Subtils-UI custom HSV/Hue color picker popover shared across all MOXUP color controls.
import {
  getBrandPalettes,
  getBrandPrefs,
  togglePinBrand,
  addCustomBrand,
  removeCustomBrand,
  addColorToBrand,
  removeCustomColor,
} from './brandPalettes.js';

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/** Normalize `#rgb` or `#rrggbb` to uppercase `#RRGGBB`, or return null if invalid. */
export function normHex(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) return '#' + [...s].map((c) => c + c).join('').toUpperCase();
  if (/^[0-9a-f]{6}$/i.test(s)) return '#' + s.toUpperCase();
  return null;
}

/** Convert `#RRGGBB` to `{ h: 0..360, s: 0..1, v: 0..1 }`. */
export function hexToHsv(hex) {
  const n = normHex(hex) || '#FFFFFF';
  const r = parseInt(n.slice(1, 3), 16) / 255;
  const g = parseInt(n.slice(3, 5), 16) / 255;
  const b = parseInt(n.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return { h, s: max > 0 ? d / max : 0, v: max };
}

/** Convert `{ h: 0..360, s: 0..1, v: 0..1 }` to `#RRGGBB`. */
export function hsvToHex(h, s, v) {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const byte = (u) => Math.round(clamp(u + m, 0, 1) * 255).toString(16).padStart(2, '0');
  return `#${byte(r)}${byte(g)}${byte(b)}`.toUpperCase();
}

let canDisplayTrans;
function canTransitionDisplay() {
  if (canDisplayTrans !== undefined) return canDisplayTrans;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) return false;
  const p = document.createElement('div');
  p.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(p);
  getComputedStyle(p).display;
  p.style.display = 'none';
  canDisplayTrans = getComputedStyle(p).display === 'block';
  p.remove();
  return canDisplayTrans;
}

const supportsTopLayerExit = () => window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay();

async function closePopoverAnimated(pop) {
  if (!pop.matches(':popover-open')) return;
  if (!supportsTopLayerExit()) {
    pop.setAttribute('data-closing', '');
    const anims = pop.getAnimations({ subtree: true });
    if (anims.length) await Promise.race([Promise.allSettled(anims.map((a) => a.finished)), new Promise((r) => setTimeout(r, 300))]);
    if (!pop.hasAttribute('data-closing')) return;
    pop.removeAttribute('data-closing');
  }
  pop.hidePopover();
}

/** Populate each `[data-color]` trigger button with its live swatch chip and hex code. */
export function syncColorButtons(getVal, resolveDef) {
  for (const btn of document.querySelectorAll('[data-color]')) {
    if (!btn.firstElementChild) {
      btn.innerHTML = '<span class="mox-color-chip"></span><span class="mox-color-hex"></span><span class="mox-color-spectrum" aria-hidden="true"></span>';
    }
    const raw = getVal(btn.dataset.color) ?? resolveDef?.(btn);
    const hex = normHex(raw) || '#FFFFFF';
    btn.style.setProperty('--mox-btn-color', hex);
    btn.querySelector('.mox-color-hex').textContent = hex;
    btn.setAttribute('aria-label', `${btn.dataset.title || 'Pilih warna'}: ${hex}`);
  }
}

/** Wire `#colorPop` (`popover="auto"`) to all `[data-color]` buttons. */
export function initColorPicker({ get, set, changed, commit, resolveDef }) {
  const pop = document.getElementById('colorPop');
  if (!pop) return;
  const sv = document.getElementById('cpSv');
  const svThumb = document.getElementById('cpSvThumb');
  const hueBar = document.getElementById('cpHue');
  const hueThumb = document.getElementById('cpHueThumb');
  const hexEl = document.getElementById('cpHex');
  const preview = document.getElementById('cpPreview');
  const led = document.getElementById('cpLed');
  const titleEl = document.getElementById('cpTitle');
  const metaEl = document.getElementById('cpMeta');
  const eyeBtn = document.getElementById('cpEye');
  const resetBtn = document.getElementById('cpReset');
  const closeBtn = document.getElementById('cpClose');
  const brandSelectEl = document.getElementById('cpBrandSelect');
  const brandPinBtn = document.getElementById('cpBrandPinBtn');
  const brandDelBtn = document.getElementById('cpBrandDelBtn');
  const brandPinsEl = document.getElementById('cpBrandPins');
  const brandSwatchesEl = document.getElementById('cpBrandSwatches');
  const brandCapEl = document.getElementById('cpBrandCap');
  const newBrandBtn = document.getElementById('cpNewBrand');
  const saveColorBtn = document.getElementById('cpSaveBrandColor');
  const brandFormEl = document.getElementById('cpBrandForm');
  const brandInputEl = document.getElementById('cpBrandInput');
  const brandSaveBtn = document.getElementById('cpBrandSaveBtn');
  const brandCancelBtn = document.getElementById('cpBrandCancelBtn');

  if (!('EyeDropper' in window)) eyeBtn.hidden = true;

  let activeBtn = null;
  let activePath = null;
  let suppressBtn = null;
  let hsv = { h: 215, s: 0.77, v: 0.33 };
  let activeBrandId = 'subfiksi';
  let formMode = null; // 'brand' | 'color'

  function renderBrandPalette() {
    if (!brandSelectEl || !brandSwatchesEl) return;
    const allList = getBrandPalettes();
    const { pinned, hidden } = getBrandPrefs();
    const hiddenSet = new Set(hidden);
    const list = allList.filter((b) => !hiddenSet.has(b.id));
    const pool = list.length ? list : allList;
    if (!pool.some((b) => b.id === activeBrandId)) activeBrandId = pinned.find((id) => pool.some((b) => b.id === id)) || pool[0]?.id || 'subfiksi';
    const curBrand = pool.find((b) => b.id === activeBrandId) || pool[0];
    const activeHex = normHex(hexEl.value || '') || '';

    brandSelectEl.replaceChildren();
    for (const b of pool) {
      const opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = b.name;
      if (b.id === curBrand?.id) opt.selected = true;
      brandSelectEl.append(opt);
    }

    if (brandPinBtn) {
      const isPinned = pinned.includes(curBrand?.id);
      brandPinBtn.classList.toggle('is-active', isPinned);
      brandPinBtn.textContent = isPinned ? '★' : '☆';
      brandPinBtn.title = isPinned ? 'Lepas pin dari akses cepat' : 'Sematkan brand ke akses cepat (maks. 3)';
    }
    if (brandDelBtn) {
      brandDelBtn.hidden = !curBrand || !!curBrand.builtIn;
      brandDelBtn.title = curBrand ? `Hapus brand "${curBrand.name}"` : 'Hapus brand kustom';
    }

    if (brandPinsEl) {
      const pinList = pinned.map((id) => pool.find((b) => b.id === id)).filter(Boolean);
      brandPinsEl.innerHTML = pinList.map((b) =>
        `<button type="button" class="mox-brand-pin-btn ${b.id === curBrand?.id ? 'is-active' : ''}" data-brand="${b.id}" title="${b.name}">${b.name}</button>`
      ).join('');
    }

    const colors = curBrand?.colors || [];
    brandSwatchesEl.innerHTML = colors.map((c) => {
      const del = c.builtIn ? '' : `<span class="mox-brand-tile-del" data-del-color="${c.hex}" data-del-name="${c.name.replace(/"/g, '&quot;')}" title="Hapus warna">×</span>`;
      const isCur = activeHex === c.hex ? 'is-active' : '';
      return `<button type="button" class="mox-brand-tile ${isCur}" data-pick-brand="${c.hex}" data-pick-name="${c.name.replace(/"/g, '&quot;')}" style="background:${c.hex}" title="${c.name} (${c.hex})" aria-label="${c.name} (${c.hex})">${del}</button>`;
    }).join('') || '<span style="grid-column:1/-1; font-size:11px; color:#7C8599; text-align:center;">Belum ada warna. Klik "+ Warna".</span>';

    if (brandCapEl) {
      const matched = colors.find((c) => c.hex === activeHex);
      brandCapEl.innerHTML = matched
        ? `<strong>${matched.name}</strong><span>${matched.hex}</span>`
        : colors[0]
          ? `<span>${curBrand.name}</span><span>${colors.length} warna</span>`
          : '';
    }
  }

  function notifyBrandsChanged() {
    renderBrandPalette();
    window.dispatchEvent(new CustomEvent('mox:brands-changed', { detail: { activeBrandId } }));
  }

  renderBrandPalette();
  window.addEventListener('mox:brands-changed', (e) => {
    if (e.detail?.activeBrandId && e.detail.source === 'sidebar') activeBrandId = e.detail.activeBrandId;
    renderBrandPalette();
  });

  brandSelectEl?.addEventListener('change', () => {
    activeBrandId = brandSelectEl.value;
    renderBrandPalette();
  });

  brandPinBtn?.addEventListener('click', () => {
    togglePinBrand(activeBrandId);
    notifyBrandsChanged();
  });

  brandDelBtn?.addEventListener('click', () => {
    const cur = getBrandPalettes().find((b) => b.id === activeBrandId);
    if (!cur || cur.builtIn) return;
    removeCustomBrand(activeBrandId);
    notifyBrandsChanged();
  });

  brandPinsEl?.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-brand]');
    if (!tab) return;
    activeBrandId = tab.dataset.brand;
    renderBrandPalette();
  });

  brandSwatchesEl?.addEventListener('mouseover', (e) => {
    const tile = e.target.closest('[data-pick-brand]');
    if (!tile || !brandCapEl) return;
    brandCapEl.innerHTML = `<strong>${tile.dataset.pickName}</strong><span>${tile.dataset.pickBrand}</span>`;
  });
  brandSwatchesEl?.addEventListener('mouseleave', () => renderBrandPalette());

  brandSwatchesEl?.addEventListener('click', (e) => {
    const delEl = e.target.closest('[data-del-color]');
    if (delEl) {
      e.stopPropagation();
      removeCustomColor(activeBrandId, delEl.dataset.delColor, delEl.dataset.delName);
      notifyBrandsChanged();
      return;
    }
    const chip = e.target.closest('[data-pick-brand]');
    if (!chip || !activePath) return;
    const hex = normHex(chip.dataset.pickBrand);
    if (!hex) return;
    setFromHex(hex);
    paintControls(hex);
    set(activePath, hex);
    changed(activePath);
    renderBrandPalette();
    commit();
  });

  function openBrandForm(mode) {
    formMode = mode;
    if (!brandFormEl || !brandInputEl) return;
    brandFormEl.hidden = false;
    brandInputEl.value = '';
    brandInputEl.placeholder = mode === 'brand' ? 'Nama perusahaan / brand...' : 'Nama warna (mis. Tosca Brand)...';
    brandInputEl.focus();
  }

  newBrandBtn?.addEventListener('click', () => openBrandForm('brand'));
  saveColorBtn?.addEventListener('click', () => openBrandForm('color'));
  brandCancelBtn?.addEventListener('click', () => { if (brandFormEl) brandFormEl.hidden = true; formMode = null; });

  function submitBrandForm() {
    if (!brandInputEl || !formMode) return;
    const val = brandInputEl.value.trim();
    const curHex = normHex(hexEl.value) || hsvToHex(hsv.h, hsv.s, hsv.v);
    if (formMode === 'brand') {
      if (!val) return;
      const newId = addCustomBrand(val, { name: curHex, hex: curHex });
      if (newId) activeBrandId = newId;
    } else {
      addColorToBrand(activeBrandId, val || curHex, curHex);
    }
    brandFormEl.hidden = true;
    formMode = null;
    notifyBrandsChanged();
  }

  brandSaveBtn?.addEventListener('click', submitBrandForm);
  brandInputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitBrandForm(); }
    if (e.key === 'Escape') { brandFormEl.hidden = true; formMode = null; }
  });

  function setFromHex(hex) {
    const next = hexToHsv(hex);
    if (next.s > 0.001) hsv.h = next.h;
    hsv.s = next.s;
    hsv.v = next.v;
    return next;
  }

  function paintControls(hex) {
    const pureHue = hsvToHex(hsv.h, 1, 1);
    sv.style.setProperty('--cp-hue', pureHue);
    svThumb.style.left = (hsv.s * 100) + '%';
    svThumb.style.top = ((1 - hsv.v) * 100) + '%';
    svThumb.style.backgroundColor = hex;
    hueThumb.style.left = ((hsv.h / 360) * 100) + '%';
    hueThumb.style.backgroundColor = pureHue;
    preview.style.backgroundColor = hex;
    led.style.backgroundColor = hex;
    metaEl.textContent = `${Math.round(hsv.h)}° · ${Math.round(hsv.s * 100)}% · ${Math.round(hsv.v * 100)}%`;
    hueBar.setAttribute('aria-valuenow', String(Math.round(hsv.h)));
    sv.setAttribute('aria-valuetext', `${Math.round(hsv.s * 100)}% saturasi, ${Math.round(hsv.v * 100)}% kecerahan`);
    if (document.activeElement !== hexEl) hexEl.value = hex;
  }

  function applyHsv(doCommit = false) {
    if (!activePath) return;
    const hex = hsvToHex(hsv.h, hsv.s, hsv.v);
    paintControls(hex);
    set(activePath, hex);
    changed(activePath);
    if (doCommit) commit();
  }

  function placeFallback(btn) {
    if (window.innerWidth <= 680 || window.CSS?.supports?.('position-area: block-end')) {
      pop.style.left = '';
      pop.style.top = '';
      return;
    }
    const r = btn.getBoundingClientRect();
    const w = pop.offsetWidth || 268;
    const h = pop.offsetHeight || 310;
    const left = clamp(r.right + 12 + w <= window.innerWidth - 12 ? r.right + 12 : r.left - w - 12, 12, window.innerWidth - w - 12);
    const top = clamp(r.top, 12, window.innerHeight - h - 12);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }

  function clearAnchor() {
    if (activeBtn) {
      activeBtn.style.anchorName = '';
      activeBtn.removeAttribute('aria-expanded');
    }
    activeBtn = null;
    activePath = null;
  }

  function openFor(btn) {
    if (activeBtn === btn && pop.matches(':popover-open')) {
      closePopoverAnimated(pop);
      return;
    }
    clearAnchor();
    activeBtn = btn;
    activePath = btn.dataset.color;
    btn.style.anchorName = '--mox-cp-anchor';
    btn.setAttribute('aria-expanded', 'true');
    const cur = normHex(get(activePath) ?? resolveDef?.(btn)) || '#FFFFFF';
    setFromHex(cur);
    titleEl.textContent = btn.dataset.title || 'Pilih Warna';
    resetBtn.hidden = !resolveDef?.(btn);
    paintControls(cur);
    renderBrandPalette();
    pop.removeAttribute('data-closing');
    try { pop.showPopover({ source: btn }); } catch { pop.showPopover(); }
    placeFallback(btn);
  }

  document.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('[data-color]');
    suppressBtn = btn && btn === activeBtn && pop.matches(':popover-open') ? btn : null;
  }, true);

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-color]');
    if (!btn) { suppressBtn = null; return; }
    if (btn === suppressBtn) { suppressBtn = null; return; }
    suppressBtn = null;
    openFor(btn);
  });

  pop.addEventListener('toggle', (e) => {
    if (e.newState === 'closed') clearAnchor();
  });

  closeBtn.addEventListener('click', () => closePopoverAnimated(pop));

  function bindDrag(pad, onMove) {
    let dragging = false;
    const update = (e) => {
      const r = pad.getBoundingClientRect();
      const x = clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1);
      const y = clamp((e.clientY - r.top) / Math.max(1, r.height), 0, 1);
      onMove(x, y);
      applyHsv(false);
    };
    pad.addEventListener('pointerdown', (e) => {
      dragging = true;
      pad.setPointerCapture(e.pointerId);
      pad.focus();
      update(e);
    });
    pad.addEventListener('pointermove', (e) => { if (dragging) update(e); });
    const stop = (e) => {
      if (!dragging) return;
      dragging = false;
      if (pad.hasPointerCapture?.(e.pointerId)) pad.releasePointerCapture(e.pointerId);
      commit();
    };
    pad.addEventListener('pointerup', stop);
    pad.addEventListener('pointercancel', stop);
  }

  bindDrag(sv, (x, y) => { hsv.s = x; hsv.v = 1 - y; });
  bindDrag(hueBar, (x) => { hsv.h = x * 359.99; });

  sv.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 0.08 : 0.02;
    let hit = true;
    if (e.key === 'ArrowLeft') hsv.s = clamp(hsv.s - step, 0, 1);
    else if (e.key === 'ArrowRight') hsv.s = clamp(hsv.s + step, 0, 1);
    else if (e.key === 'ArrowUp') hsv.v = clamp(hsv.v + step, 0, 1);
    else if (e.key === 'ArrowDown') hsv.v = clamp(hsv.v - step, 0, 1);
    else hit = false;
    if (!hit) return;
    e.preventDefault();
    applyHsv(true);
  });

  hueBar.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 15 : 3;
    let hit = true;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') hsv.h = (hsv.h - step + 360) % 360;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') hsv.h = (hsv.h + step) % 360;
    else hit = false;
    if (!hit) return;
    e.preventDefault();
    applyHsv(true);
  });

  hexEl.addEventListener('input', () => {
    const hex = normHex(hexEl.value);
    if (!hex || !activePath) return;
    setFromHex(hex);
    paintControls(hex);
    set(activePath, hex);
    changed(activePath);
  });
  hexEl.addEventListener('change', () => {
    if (!activePath) return;
    const hex = normHex(hexEl.value) || normHex(get(activePath)) || '#FFFFFF';
    hexEl.value = hex;
    commit();
  });

  eyeBtn.addEventListener('click', async () => {
    if (!activePath || !('EyeDropper' in window)) return;
    try {
      const { sRGBHex } = await new window.EyeDropper().open();
      const hex = normHex(sRGBHex);
      if (!hex) return;
      setFromHex(hex);
      paintControls(hex);
      set(activePath, hex);
      changed(activePath);
      commit();
    } catch {}
  });

  resetBtn.addEventListener('click', () => {
    if (!activeBtn || !activePath) return;
    const def = normHex(resolveDef?.(activeBtn));
    if (!def) return;
    setFromHex(def);
    paintControls(def);
    set(activePath, def);
    changed(activePath);
    commit();
  });
}
