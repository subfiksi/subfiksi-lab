// Interactive 2D Blueprint Editor with smooth cursor-centered Zoom & Pan,
// synchronized real-time with stage.printCanvas and layout.js.
import * as lay from './layout.js';
import { drawSelection, drawSnap } from './design.js';
import { buildDieline, drawDielineCanvas } from './dieline.js';
import { getGarmentPattern, drawGarmentPatternFill } from './uvPattern.js';
import { bannerOutlinePolygons } from './bannerShapes.js';
import { k3OutlinePolygons } from './k3Shapes.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createBlueprint2D({
  canvas,
  getCtx,
  onSelect,
  onSelectMany,
  onDirty,
  onCommit,
  onCreateShape,
  onToolChange,
  onDblClickText,
  onZoomChange,
}) {
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let dielineMode = 'full'; // 'full' | 'lines' | 'none'
  let drawTool = null; // null | 'rect' | 'ellipse' | 'triangle' | 'star' | 'line'
  let spaceDown = false;
  let drag = null;
  let downAt = null;
  let lastView = { dx: 0, dy: 0, dw: 100, dh: 100, cw: 100, ch: 100 };

  function fitRect() {
    const cw = canvas.clientWidth || 1;
    const ch = canvas.clientHeight || 1;
    const { area } = getCtx();
    const aspect = area && area.h ? area.w / area.h : 1;
    const pad = 42;
    const availW = Math.max(40, cw - pad * 2);
    const availH = Math.max(40, ch - pad * 2);
    let baseW = availW;
    let baseH = baseW / aspect;
    if (baseH > availH) {
      baseH = availH;
      baseW = baseH * aspect;
    }
    const dw = baseW * zoom;
    const dh = baseH * zoom;
    const dx = (cw - dw) * 0.5 + panX;
    const dy = (ch - dh) * 0.5 + panY;
    lastView = { dx, dy, dw, dh, cw, ch };
    return lastView;
  }

  function getSelectedLayers() {
    const { layers, selectedId, selectedIds, patternOn } = getCtx();
    if (patternOn) return [];
    const ids = selectedIds?.length ? selectedIds : (selectedId ? [selectedId] : []);
    return layers.filter((l) => ids.includes(l.id));
  }

  function render() {
    const { printCanvas, area, model, layers, snap, patternOn, bodyColor, customDims, shirt } = getCtx();
    if (!area || !printCanvas) return;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (cw < 4 || ch < 4) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(cw * dpr);
    const ph = Math.round(ch * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }

    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cw, ch);

    // Subtle drafting board background grid
    g.fillStyle = '#eef2f6';
    g.fillRect(0, 0, cw, ch);
    g.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    g.lineWidth = 1;
    const step = 24;
    g.beginPath();
    for (let x = ((panX % step) + step) % step; x < cw; x += step) {
      g.moveTo(x, 0); g.lineTo(x, ch);
    }
    for (let y = ((panY % step) + step) % step; y < ch; y += step) {
      g.moveTo(0, y); g.lineTo(cw, y);
    }
    g.stroke();

    const { dx, dy, dw, dh } = fitRect();

    // Soft paper drop shadow
    g.save();
    g.shadowColor = 'rgba(15, 23, 42, 0.14)';
    g.shadowBlur = 18;
    g.shadowOffsetY = 5;
    g.fillStyle = model?.parts?.atap_depan ? '#f8fafc' : (bodyColor || '#ffffff');
    g.fillRect(dx, dy, dw, dh);
    g.restore();

    // Base product background (apparel & banner render crisp manual vector patterns over drafting paper)
    const garmentPat = getGarmentPattern(model);
    if (garmentPat) {
      g.fillStyle = '#e5eaf0';
      g.fillRect(dx, dy, dw, dh);
      g.save();
      g.translate(dx, dy);
      drawGarmentPatternFill(g, dw, dh, garmentPat, bodyColor, shirt);
      g.restore();
    } else if (model?.banner || model?.k3) {
      const polys = model?.banner
        ? bannerOutlinePolygons(model.banner.shape, model.banner.widthCm || model.widthCm, model.banner.lengthCm || model.realCm, model.banner.doubleSide || 'same')
        : k3OutlinePolygons(model.k3);
      g.fillStyle = '#e5eaf0';
      g.fillRect(dx, dy, dw, dh);
      g.save();
      g.translate(dx, dy);
      g.fillStyle = bodyColor || '#ffffff';
      for (const pts of polys) {
        g.beginPath();
        g.moveTo(pts[0][0] * dw, pts[0][1] * dh);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] * dw, pts[i][1] * dh);
        g.closePath();
        g.fill();
      }
      g.restore();
    } else if (!model?.parts?.atap_depan) {
      g.fillStyle = bodyColor || '#ffffff';
      g.fillRect(dx, dy, dw, dh);
    }

    // Printable artwork canvas (includes tent panels, uploaded images, text, selection frame & snap)
    g.save();
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = drag ? 'medium' : 'high';
    g.drawImage(printCanvas, dx, dy, dw, dh);
    g.restore();

    // Subtle outer border of UV sheet
    g.strokeStyle = 'rgba(100, 116, 139, 0.35)';
    g.lineWidth = 1;
    g.strokeRect(dx, dy, dw, dh);

    // Blueprint dieline overlay (full = lines + labels + dimensions, lines = cut/fold/guides only, none = polos)
    if (dielineMode !== 'none' && model) {
      const dieline = buildDieline(model, area, customDims);
      if (dieline) {
        const linesOnly = dielineMode === 'lines';
        g.save();
        g.translate(dx, dy);
        drawDielineCanvas(g, dw, dh, dieline, {
          cutColor: '#0f172a',
          foldColor: '#475569',
          labelColor: '#0f172a',
          showLabels: !linesOnly,
          showDimensions: !linesOnly,
        });
        g.restore();
      }
    }

    // Unclipped snap guides & interactive selection frame (extends freely outside canvas paper)
    const bpArea = {
      ...area,
      wrap: false,
      w: dw,
      h: dh,
      unit: area.unit ? area.unit * (dw / area.w) : Math.max(dw, dh) * 0.5,
    };
    if (!patternOn && snap) {
      g.save();
      g.translate(dx, dy);
      drawSnap(g, bpArea, snap);
      g.restore();
    }
    const selList = !patternOn ? getSelectedLayers().filter((l) => l.visible) : [];
    if (selList.length) {
      g.save();
      g.translate(dx, dy);
      drawSelection(g, bpArea, selList);
      g.restore();
    }

    if (drag?.mode === 'marquee') {
      const rx0 = dx + (Math.min(drag.x0, drag.x1) / area.w) * dw;
      const rx1 = dx + (Math.max(drag.x0, drag.x1) / area.w) * dw;
      const ry0 = dy + (Math.min(drag.y0, drag.y1) / area.h) * dh;
      const ry1 = dy + (Math.max(drag.y0, drag.y1) / area.h) * dh;
      g.save();
      g.fillStyle = 'rgba(255, 102, 0, 0.12)';
      g.strokeStyle = '#FF6600';
      g.lineWidth = 1.6;
      g.setLineDash([5, 4]);
      g.fillRect(rx0, ry0, Math.max(1, rx1 - rx0), Math.max(1, ry1 - ry0));
      g.strokeRect(rx0, ry0, Math.max(1, rx1 - rx0), Math.max(1, ry1 - ry0));
      g.restore();
    }

    // Live drag-to-draw shape preview
    if (drag?.mode === 'draw') {
      const rx0 = dx + (Math.min(drag.x0, drag.x1) / area.w) * dw;
      const rx1 = dx + (Math.max(drag.x0, drag.x1) / area.w) * dw;
      const ry0 = dy + (Math.min(drag.y0, drag.y1) / area.h) * dh;
      const ry1 = dy + (Math.max(drag.y0, drag.y1) / area.h) * dh;
      const rw = Math.max(2, rx1 - rx0);
      const rh = Math.max(2, ry1 - ry0);
      g.save();
      g.fillStyle = 'rgba(0, 51, 128, 0.14)';
      g.strokeStyle = '#003380';
      g.lineWidth = 2;
      g.setLineDash([6, 4]);
      g.beginPath();
      if (drag.shape === 'ellipse') {
        g.ellipse(rx0 + rw / 2, ry0 + rh / 2, rw / 2, rh / 2, 0, 0, Math.PI * 2);
      } else if (drag.shape === 'triangle') {
        g.moveTo(rx0 + rw / 2, ry0);
        g.lineTo(rx1, ry1);
        g.lineTo(rx0, ry1);
        g.closePath();
      } else if (drag.shape === 'star') {
        const cx = rx0 + rw / 2, cy = ry0 + rh / 2;
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          const k = i % 2 === 0 ? 1 : 0.44;
          const px = cx + Math.cos(a) * (rw / 2) * k;
          const py = cy + Math.sin(a) * (rh / 2) * k;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
      } else if (drag.shape === 'line') {
        g.moveTo(rx0, ry0 + rh / 2);
        g.lineTo(rx1, ry0 + rh / 2);
      } else {
        g.rect(rx0, ry0, rw, rh);
      }
      if (drag.shape !== 'line') g.fill();
      g.stroke();
      g.restore();
    }
  }

  function clientToArea(clientX, clientY) {
    const { area } = getCtx();
    if (!area) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { dx, dy, dw, dh } = fitRect();
    return {
      sx, sy,
      X: ((sx - dx) / dw) * area.w,
      Y: ((sy - dy) / dh) * area.h,
    };
  }

  function hitTest(X, Y, touch = false) {
    const { area, layers, patternOn } = getCtx();
    if (!area || patternOn) return null;
    const selList = getSelectedLayers().filter((l) => l.visible);
    if (selList.length > 1) {
      const gb = lay.groupBoxOf(selList, area);
      const gm = lay.grabGroup(gb, area, X, Y, touch);
      if (gm === 'scale-group') return { group: selList, mode: 'scale-group' };
    }
    if (selList.length === 1) {
      const mode = lay.grab(selList[0], area, X, Y, true, touch);
      if (mode) return { L: selList[0], mode };
    }
    const selSet = new Set(selList.map((l) => l.id));
    const hit = [...layers].reverse().find((l) => l.visible && lay.grab(l, area, X, Y, false, touch));
    if (hit) {
      if (selList.length > 1 && selSet.has(hit.id)) return { L: hit, group: selList, mode: 'move-group' };
      if (hit.groupId) {
        const grp = layers.filter((l) => l.visible && l.groupId === hit.groupId);
        if (grp.length > 1) return { L: hit, group: grp, mode: 'move-group', needsSelect: true };
      }
      return { L: hit, mode: 'move' };
    }
    if (selList.length > 1) {
      const gb = lay.groupBoxOf(selList, area);
      if (lay.grabGroup(gb, area, X, Y, touch) === 'move-group') return { group: selList, mode: 'move-group' };
    }
    return null;
  }

  function setZoomAt(nextZoom, cx, cy) {
    const prevZoom = zoom;
    zoom = clamp(nextZoom, 0.4, 8);
    if (zoom === prevZoom) return;
    const cw = canvas.clientWidth || 1;
    const ch = canvas.clientHeight || 1;
    const rx = cx - (cw * 0.5 + panX);
    const ry = cy - (ch * 0.5 + panY);
    const k = zoom / prevZoom;
    panX -= rx * (k - 1);
    panY -= ry * (k - 1);
    onZoomChange?.(zoom);
    render();
  }

  function stepZoom(factor) {
    setZoomAt(zoom * factor, (canvas.clientWidth || 200) * 0.5, (canvas.clientHeight || 200) * 0.5);
  }

  function resetView() {
    zoom = 1;
    panX = 0;
    panY = 0;
    onZoomChange?.(zoom);
    render();
  }

  function setDielineMode(mode) {
    dielineMode = ['full', 'lines', 'none'].includes(mode) ? mode : 'full';
    render();
  }

  function setTool(tool) {
    drawTool = tool || null;
    if (!drag) canvas.style.cursor = drawTool === 'pan' ? 'grab' : drawTool ? 'crosshair' : '';
    onToolChange?.(drawTool);
  }

  // ---------- Pointer, Touch Pinch & Wheel Interaction ----------
  const activeTouches = new Map();
  function pinchState() {
    const pts = [...activeTouches.values()];
    if (pts.length < 2) return null;
    const rect = canvas.getBoundingClientRect();
    const cx = (pts[0].x + pts[1].x) * 0.5 - rect.left;
    const cy = (pts[0].y + pts[1].y) * 0.5 - rect.top;
    const d = Math.max(8, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
    return { cx, cy, d };
  }

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    setZoomAt(zoom * factor, e.clientX - rect.left, e.clientY - rect.top);
  }, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouches.size === 2) {
        if (drag && drag.start?.L && !drag.moved) {
          Object.assign(drag.L, drag.start.L);
          onDirty(null);
        }
        const ps = pinchState();
        drag = { mode: 'pinch', ...ps };
        downAt = null;
        return;
      }
      if (activeTouches.size > 2) return;
    }

    const pt = clientToArea(e.clientX, e.clientY);
    if (!pt) return;
    downAt = { x: e.clientX, y: e.clientY };

    // Middle mouse, Space+drag, OR Pan tool => Pan
    if (e.button === 1 || (e.button === 0 && (spaceDown || drawTool === 'pan'))) {
      e.preventDefault();
      drag = { mode: 'pan', startX: e.clientX, startY: e.clientY, panX, panY, moved: false };
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
      return;
    }

    if (e.button !== 0) return;

    if (drawTool === 'select') {
      drag = { mode: 'marquee', x0: pt.X, y0: pt.Y, x1: pt.X, y1: pt.Y, additive: e.shiftKey, moved: false };
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'crosshair';
      return;
    }

    if (drawTool) {
      drag = { mode: 'draw', shape: drawTool, x0: pt.X, y0: pt.Y, x1: pt.X, y1: pt.Y, moved: false };
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'crosshair';
      return;
    }

    const hit = hitTest(pt.X, pt.Y, e.pointerType === 'touch');
    if (!hit) {
      // Dragging empty blueprint space in Select mode draws a rectangular marquee selection
      drag = { mode: 'marquee', x0: pt.X, y0: pt.Y, x1: pt.X, y1: pt.Y, additive: e.shiftKey, moved: false };
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'crosshair';
      return;
    }

    if (e.shiftKey && hit.L) {
      onSelect(hit.L.id, { toggle: true });
      return;
    }

    if (hit.mode === 'move-group' || hit.mode === 'scale-group') {
      if (hit.needsSelect && hit.L) onSelect(hit.L.id);
      const movable = hit.group.filter((l) => !l.locked);
      if (!movable.length) return;
      const { area } = getCtx();
      const groupBox = lay.groupBoxOf(movable, area);
      drag = {
        mode: hit.mode,
        clickedLayerId: hit.L?.id || null,
        start: {
          groupBox,
          X: pt.X,
          Y: pt.Y,
          items: movable.map((l) => ({ id: l.id, x: l.x, y: l.y, size: l.size, aspect: l.aspect, rot: l.rot })),
        },
        moved: false,
      };
      canvas.setPointerCapture(e.pointerId);
      return;
    }

    const { selectedId, selectedIds } = getCtx();
    if (hit.L.id !== selectedId || (selectedIds?.length || 0) > 1) onSelect(hit.L.id);
    if (hit.L.locked) return;

    drag = { mode: hit.mode, L: hit.L, start: { L: { ...hit.L }, X: pt.X, Y: pt.Y }, moved: false };
    canvas.setPointerCapture(e.pointerId);
  });

  const CURSORS = {
    move: 'move',
    'move-group': 'move',
    scale: 'nwse-resize',
    'scale-group': 'nwse-resize',
    rotate: 'grab',
    'side-l': 'ew-resize',
    'side-r': 'ew-resize',
    'side-t': 'ns-resize',
    'side-b': 'ns-resize',
  };

  let lastHoverAt = 0;
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && activeTouches.has(e.pointerId)) {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (drag?.mode === 'pinch') {
        const ps = pinchState();
        if (!ps) return;
        panX += ps.cx - drag.cx;
        panY += ps.cy - drag.cy;
        const factor = ps.d / drag.d;
        drag.cx = ps.cx;
        drag.cy = ps.cy;
        drag.d = ps.d;
        const before = zoom;
        setZoomAt(zoom * factor, ps.cx, ps.cy);
        if (zoom === before) render();
        return;
      }
    }

    if (drag && drag.mode !== 'pinch' && e.buttons === 0 && e.pointerType !== 'touch') {
      endDrag(e);
      return;
    }

    const pt = clientToArea(e.clientX, e.clientY);
    if (!pt) return;

    if (!drag) {
      if (spaceDown || drawTool === 'pan') { canvas.style.cursor = 'grab'; return; }
      if (drawTool) { canvas.style.cursor = 'crosshair'; return; }
      const now = performance.now();
      if (now - lastHoverAt < 45) return;
      lastHoverAt = now;
      const hit = hitTest(pt.X, pt.Y);
      canvas.style.cursor = hit && !hit.L.locked ? (CURSORS[hit.mode] || '') : 'crosshair';
      return;
    }

    if (drag.mode === 'marquee') {
      drag.x1 = pt.X;
      drag.y1 = pt.Y;
      if (Math.hypot(drag.x1 - drag.x0, drag.y1 - drag.y0) > 4) drag.moved = true;
      render();
      return;
    }

    if (drag.mode === 'draw') {
      drag.x1 = pt.X;
      drag.y1 = pt.Y;
      if (Math.hypot(drag.x1 - drag.x0, drag.y1 - drag.y0) > 6) drag.moved = true;
      render();
      return;
    }

    if (drag.mode === 'pan') {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 2) drag.moved = true;
      panX = drag.panX + dx;
      panY = drag.panY + dy;
      render();
      return;
    }

    const { area, layers } = getCtx();
    if (drag.mode === 'move-group') {
      const res = lay.dragMoveGroup(drag.start, area, pt.X, pt.Y, layers);
      for (const p of res.positions) {
        const tgt = layers.find((l) => l.id === p.id);
        if (tgt) { tgt.x = p.x; tgt.y = p.y; }
      }
      onDirty(res.snapX || res.snapY ? { x: res.snapX, y: res.snapY, lineX: res.snapLineX, lineY: res.snapLineY } : null);
      drag.moved = true;
      return;
    }
    if (drag.mode === 'scale-group') {
      const items = lay.dragScaleGroup(drag.start, area, pt.X, pt.Y);
      for (const p of items) {
        const tgt = layers.find((l) => l.id === p.id);
        if (tgt) { tgt.size = p.size; tgt.x = p.x; tgt.y = p.y; }
      }
      onDirty(null);
      drag.moved = true;
      return;
    }
    const { L, start } = drag;
    if (drag.mode === 'move') {
      const m = lay.dragMove(start, area, pt.X, pt.Y, layers);
      L.x = m.x;
      L.y = m.y;
      onDirty(m.snapX || m.snapY ? { x: m.snapX, y: m.snapY, lineX: m.snapLineX, lineY: m.snapLineY } : null);
    } else if (drag.mode === 'scale') {
      L.size = lay.dragScale(start, area, pt.X, pt.Y);
      onDirty(null);
    } else if (drag.mode.startsWith('side-')) {
      Object.assign(L, lay.dragSide(start, area, pt.X, pt.Y, drag.mode));
      onDirty(null);
    } else if (drag.mode === 'rotate') {
      L.rot = lay.dragRotate(start, area, pt.X, pt.Y);
      onDirty(null);
    }
    drag.moved = true;
  });

  function endDrag(e) {
    if (e.pointerType === 'touch') activeTouches.delete(e.pointerId);
    if (!drag) return;
    if (drag.mode === 'pinch') {
      if (activeTouches.size < 2) drag = null;
      return;
    }

    if (drag.mode === 'draw') {
      const { area } = getCtx();
      const shape = drag.shape;
      const wPx = Math.abs(drag.x1 - drag.x0);
      const hPx = Math.abs(drag.y1 - drag.y0);
      if (drag.moved && wPx >= 6 && (shape === 'line' || hPx >= 6)) {
        const cx = clamp((drag.x0 + drag.x1) / 2 / area.w, -1.5, 2.5);
        const cy = clamp(1 - (drag.y0 + drag.y1) / 2 / area.h, -1.5, 2.5);
        const boxH = shape === 'line' ? Math.max(hPx, (area.unit || area.h * 0.5) * 0.055) : hPx;
        onCreateShape?.({
          shape,
          x: cx,
          y: cy,
          size: clamp(boxH / area.h, 0.02, 2.5),
          aspect: clamp(wPx / Math.max(4, boxH), 0.05, 40),
        });
      } else {
        const size = lay.fitSize(shape === 'line' ? 4 : 1, area) * 0.65;
        onCreateShape?.({
          shape,
          x: clamp(drag.x0 / area.w, -1.5, 2.5),
          y: clamp(1 - drag.y0 / area.h, -1.5, 2.5),
          size,
          aspect: shape === 'line' ? 4 : 1,
        });
      }
      setTool(null);
      drag = null;
      downAt = null;
      return;
    }
    if (drag.mode === 'marquee') {
      const { area, layers } = getCtx();
      const wasSelectTool = drawTool === 'select';
      if (drag.moved) {
        const ids = lay.layersInMarquee(layers, area, drag.x0, drag.y0, drag.x1, drag.y1);
        onSelectMany?.(ids, { additive: drag.additive });
      } else {
        const hit = hitTest(drag.x0, drag.y0);
        if (hit?.L) onSelect(hit.L.id, { toggle: drag.additive });
        else if (!drag.additive) onSelect(null);
      }
      if (wasSelectTool) setTool(null);
      drag = null;
      downAt = null;
      render();
      canvas.style.cursor = (spaceDown || drawTool === 'pan') ? 'grab' : drawTool ? 'crosshair' : '';
      return;
    }
    if (drag.mode === 'pan') {
      const clickPan = !drag.moved && downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 4;
      drag = null;
      downAt = null;
      if (clickPan) onSelect(null);
    } else {
      const wasMoved = drag.moved;
      const modeWasGroup = drag.mode === 'move-group' || drag.mode === 'scale-group';
      const clickedLayerId = drag.clickedLayerId;
      drag = null;
      downAt = null;
      if (wasMoved) {
        onDirty(null);
        onCommit();
      } else if (modeWasGroup && clickedLayerId) {
        onDirty(null);
        onSelect(clickedLayerId);
      }
    }
    canvas.style.cursor = (spaceDown || drawTool === 'pan') ? 'grab' : drawTool ? 'crosshair' : '';
  }

  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('dblclick', (e) => {
    const pt = clientToArea(e.clientX, e.clientY);
    if (!pt) return;
    const hit = hitTest(pt.X, pt.Y);
    if (hit?.L.type === 'text') onDblClickText?.();
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      spaceDown = true;
      if (!drag) canvas.style.cursor = 'grab';
    } else if (e.key === 'Escape' && drawTool && !drag) {
      setTool(null);
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      spaceDown = false;
      if (!drag) canvas.style.cursor = drawTool === 'pan' ? 'grab' : drawTool ? 'crosshair' : '';
    }
  });

  new ResizeObserver(() => render()).observe(canvas);

  return {
    render,
    stepZoom,
    resetView,
    setDielineMode,
    getDielineMode: () => dielineMode,
    isInteracting: () => !!drag,
    setTool,
    getTool: () => drawTool,
    pickAtClient: (clientX, clientY) => {
      const pt = clientToArea(clientX, clientY);
      if (!pt) return null;
      const { area } = getCtx();
      const inSheet = pt.X >= 0 && pt.X <= area.w && pt.Y >= 0 && pt.Y <= area.h;
      return { pt, hit: hitTest(pt.X, pt.Y), inSheet };
    },
    getZoom: () => zoom,
  };
}
