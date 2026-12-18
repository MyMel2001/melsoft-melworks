// MelDraw extended tools: selections (lasso / wand / feather ...), clone / dodge / blur tools, layer masks,
// layer styles, image operations, parameter filters, zoom and the dialogs behind the menus.
// Loaded after app.js and shares its global state (layers, docWidth, activeSelection, ...).

let brushHardness = 100;
let viewZoom = 0;                 // 0 = fit to window
let shapeMode = 'fill';           // fill | stroke | both
let gradType = 'linear';          // linear | radial | reflected | diamond
let gradMode = 'fgbg';            // fgbg | fgtransparent
let cornerRadius = 16;
let textFont = 'sans-serif';
let textBold = false;
let textItalic = false;
let extDrag = null;
let stampSource = null;
let clipboardCanvas = null;
const EXT_TOOLS = ['lasso', 'wand', 'crop', 'stamp', 'blur', 'dodge', 'hand', 'zoom', 'line', 'rrect', 'rect', 'oval', 'gradient'];

function extEl(id) { return document.getElementById(id); }
function textFontCss() { return `${textItalic ? 'italic ' : ''}${textBold ? 'bold ' : ''}${brushSize * 2}px ${textFont}`; }
function newCanvas(w, h) { const c = document.createElement('canvas'); c.width = w || docWidth; c.height = h || docHeight; return c; }
function activeLayer() { return layers[activeLayerIndex] || null; }
function paintCtx(layer) {
  if (layer.editMask && layer.mask) return layer.mask.getContext('2d');
  return layer.ctx;
}
// In a layer mask the brush reveals (light colours) or hides (dark colours / eraser)
function maskStrokePaint(ctx, layer) {
  if (!(layer.editMask && layer.mask)) return;
  const rgb = hexToRgb(fgColor);
  const lum = rgb ? (rgb.r * 0.3 + rgb.g * 0.59 + rgb.b * 0.11) : 255;
  const hide = (lum < 128) !== (currentTool === 'eraser');
  ctx.globalCompositeOperation = hide ? 'destination-out' : 'source-over';
  ctx.strokeStyle = ctx.fillStyle = '#ffffff';
}

// ---------- selection mask helpers ----------
function selectionBounds(mask) {
  let x0 = docWidth, y0 = docHeight, x1 = -1, y1 = -1;
  for (let y = 0; y < docHeight; y++) {
    const row = y * docWidth;
    for (let x = 0; x < docWidth; x++) if (mask[row + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

function setSelectionFromMask(mask) {
  const b = selectionBounds(mask);
  activeSelection = b ? Object.assign(b, { mask }) : null;
  if (activeSelection) activeSelection._edges = null;
}

// Uint8 coverage mask of the current selection (null = no selection)
function selectionMaskArray() {
  const s = activeSelection;
  if (!s || !(s.width > 0 && s.height > 0)) return null;
  if (s.mask && s.mask.length === docWidth * docHeight) return s.mask;
  const m = new Uint8ClampedArray(docWidth * docHeight);
  const x0 = Math.max(0, Math.round(s.x)), y0 = Math.max(0, Math.round(s.y));
  const x1 = Math.min(docWidth, Math.round(s.x + s.width)), y1 = Math.min(docHeight, Math.round(s.y + s.height));
  for (let y = y0; y < y1; y++) m.fill(255, y * docWidth + x0, y * docWidth + x1);
  return m;
}

function applyMaskedSelection(ctx, fn) {
  const W = docWidth, H = docHeight;
  const before = ctx.getImageData(0, 0, W, H);
  ctx.save();
  ctx.beginPath(); ctx.rect(activeSelection.x, activeSelection.y, activeSelection.width, activeSelection.height); ctx.clip();
  fn();
  ctx.restore();
  const after = ctx.getImageData(0, 0, W, H);
  const m = activeSelection.mask, a = after.data, b = before.data;
  for (let i = 0, p = 0; i < m.length; i++, p += 4) {
    const k = m[i] / 255;
    if (k >= 1) continue;
    for (let c = 0; c < 4; c++) a[p + c] = Math.round(b[p + c] + (a[p + c] - b[p + c]) * k);
  }
  ctx.putImageData(after, 0, 0);
}

// putImageData that honours the current selection
function putImageDataSel(ctx, img) {
  const m = selectionMaskArray();
  if (!m) { ctx.putImageData(img, 0, 0); return; }
  const cur = ctx.getImageData(0, 0, docWidth, docHeight), a = cur.data, b = img.data;
  for (let i = 0, p = 0; i < m.length; i++, p += 4) {
    const k = m[i] / 255;
    if (!k) continue;
    for (let c = 0; c < 4; c++) a[p + c] = Math.round(a[p + c] + (b[p + c] - a[p + c]) * k);
  }
  ctx.putImageData(cur, 0, 0);
}

function drawMaskAnts(ctx) {
  const s = activeSelection;
  if (!s._edges) {
    const W = docWidth, H = docHeight, m = s.mask, e = [];
    for (let y = Math.max(0, s.y); y < Math.min(H, s.y + s.height); y++) for (let x = Math.max(0, s.x); x < Math.min(W, s.x + s.width); x++) {
      const i = y * W + x;
      if (m[i] < 128) continue;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1 || m[i - 1] < 128 || m[i + 1] < 128 || m[i - W] < 128 || m[i + W] < 128) e.push(x, y);
    }
    s._edges = e;
  }
  const e = s._edges, ph = Math.floor(marchOffset);
  ctx.save();
  ctx.fillStyle = '#000'; ctx.beginPath();
  for (let i = 0; i < e.length; i += 2) if (((e[i] + e[i + 1] + ph) & 7) < 4) ctx.rect(e[i], e[i + 1], 1, 1);
  ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath();
  for (let i = 0; i < e.length; i += 2) if (((e[i] + e[i + 1] + ph) & 7) >= 4) ctx.rect(e[i], e[i + 1], 1, 1);
  ctx.fill();
  ctx.restore();
}

// ---------- selection commands ----------
function selectAll() { activeSelection = { x: 0, y: 0, width: docWidth, height: docHeight }; }

function invertSelection() {
  const m = selectionMaskArray();
  if (!m) { selectAll(); return; }
  const out = new Uint8ClampedArray(m.length);
  for (let i = 0; i < m.length; i++) out[i] = 255 - m[i];
  setSelectionFromMask(out);
}

function boxBlurMask(src, r) {
  const W = docWidth, H = docHeight, tmp = new Float32Array(src.length), out = new Uint8ClampedArray(src.length);
  const n = 2 * r + 1;
  for (let y = 0; y < H; y++) { let sum = 0; const row = y * W; for (let x = -r; x <= r; x++) sum += src[row + Math.min(W - 1, Math.max(0, x))]; for (let x = 0; x < W; x++) { tmp[row + x] = sum / n; sum += src[row + Math.min(W - 1, x + r + 1)] - src[row + Math.max(0, x - r)]; } }
  for (let x = 0; x < W; x++) { let sum = 0; for (let y = -r; y <= r; y++) sum += tmp[Math.min(H - 1, Math.max(0, y)) * W + x]; for (let y = 0; y < H; y++) { out[y * W + x] = sum / n; sum += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x]; } }
  return out;
}

function featherSelection(radius) {
  const m = selectionMaskArray();
  if (!m || !(radius > 0)) return;
  let out = m;
  for (let i = 0; i < 3; i++) out = boxBlurMask(out, Math.max(1, Math.round(radius / 2)));
  setSelectionFromMask(out);
}

function morphMask(m, r, grow) {
  const W = docWidth, H = docHeight, a = new Uint8ClampedArray(m.length), out = new Uint8ClampedArray(m.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = grow ? 0 : 255; for (let k = -r; k <= r; k++) { const xx = Math.min(W - 1, Math.max(0, x + k)); const t = m[y * W + xx]; v = grow ? Math.max(v, t) : Math.min(v, t); } a[y * W + x] = v; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = grow ? 0 : 255; for (let k = -r; k <= r; k++) { const yy = Math.min(H - 1, Math.max(0, y + k)); const t = a[yy * W + x]; v = grow ? Math.max(v, t) : Math.min(v, t); } out[y * W + x] = v; }
  return out;
}
function modifySelection(px) { const m = selectionMaskArray(); if (!m || !px) return; setSelectionFromMask(morphMask(m, Math.abs(px), px > 0)); }

function selectByColorRange() { autoSelectSubjectByColor(); }

function fillSelection(color) {
  const layer = activeLayer(); if (!layer) return;
  const ctx = paintCtx(layer);
  const hadSel = !!activeSelection;
  applyWithClip(ctx, () => { ctx.save(); ctx.fillStyle = color; ctx.globalAlpha = brushOpacity; ctx.fillRect(0, 0, docWidth, docHeight); ctx.restore(); });
  compositeCanvas(); pushHistory(hadSel ? 'Fill Selection' : 'Fill Layer');
}
function fillForeground() { fillSelection(fgColor); }
function fillBackground() { fillSelection(bgColor); }

function strokeSelection(width) {
  const m = selectionMaskArray(); const layer = activeLayer();
  if (!m || !layer) { alert('Make a selection first.'); return; }
  const r = Math.max(1, Math.round(width / 2));
  const grown = morphMask(m, r, true), shrunk = morphMask(m, r, false);
  const ring = new Uint8ClampedArray(m.length);
  for (let i = 0; i < m.length; i++) ring[i] = Math.max(0, grown[i] - shrunk[i]);
  const ctx = paintCtx(layer), img = ctx.getImageData(0, 0, docWidth, docHeight), rgb = hexToRgb(fgColor), d = img.data;
  for (let i = 0, p = 0; i < ring.length; i++, p += 4) {
    const k = ring[i] / 255 * brushOpacity; if (!k) continue;
    d[p] = d[p] + (rgb.r - d[p]) * k; d[p + 1] = d[p + 1] + (rgb.g - d[p + 1]) * k; d[p + 2] = d[p + 2] + (rgb.b - d[p + 2]) * k; d[p + 3] = Math.min(255, d[p + 3] + 255 * k);
  }
  ctx.putImageData(img, 0, 0); compositeCanvas(); pushHistory('Stroke Selection');
}

function clearSelectionContent(cutOnly) {
  const layer = activeLayer(); if (!layer) return;
  const ctx = paintCtx(layer);
  const bg = activeLayerIndex === 0 && !layer.mask;
  applyWithClip(ctx, () => {
    ctx.save();
    if (bg) { ctx.fillStyle = bgColor; ctx.fillRect(0, 0, docWidth, docHeight); }
    else { ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, docWidth, docHeight); }
    ctx.restore();
  });
  compositeCanvas();
  pushHistory(cutOnly ? 'Cut' : 'Clear');
}

function deleteSelected() {
  if (activeSelection) { clearSelectionContent(false); deselect(); }
  else deleteActiveLayer();
}

// Selected pixels of the active layer as a transparent canvas
function selectionPixels(layer) {
  const out = newCanvas(), c = out.getContext('2d');
  c.drawImage(layer.canvas, 0, 0);
  const m = selectionMaskArray();
  if (m) {
    const img = c.getImageData(0, 0, docWidth, docHeight), d = img.data;
    for (let i = 0, p = 3; i < m.length; i++, p += 4) d[p] = Math.round(d[p] * m[i] / 255);
    c.putImageData(img, 0, 0);
  }
  return out;
}

function copySelection() {
  const layer = activeLayer(); if (!layer) return;
  clipboardCanvas = selectionPixels(layer);
  clipboardCanvas._origin = activeSelection ? { x: activeSelection.x, y: activeSelection.y } : { x: 0, y: 0 };
  const b = activeSelection || { x: 0, y: 0, width: docWidth, height: docHeight };
  try {
    const crop = newCanvas(b.width, b.height);
    crop.getContext('2d').drawImage(clipboardCanvas, -b.x, -b.y);
    crop.toBlob((blob) => { if (blob && navigator.clipboard && window.ClipboardItem) navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).catch(() => {}); });
  } catch (e) { /* clipboard is optional */ }
}
function cutSelection() { copySelection(); if (activeSelection) clearSelectionContent(true); }
function pasteSelection() {
  if (!clipboardCanvas) { alert('Nothing to paste. Copy a selection first.'); return; }
  const c = newCanvas();
  c.getContext('2d').drawImage(clipboardCanvas, 0, 0);
  layers.push({ name: `Layer ${layers.length}`, visible: true, opacity: 1, blendMode: 'normal', canvas: c, ctx: c.getContext('2d') });
  activeLayerIndex = layers.length - 1;
  renderLayersList(); compositeCanvas(); pushHistory('Paste');
}
function layerViaCopy(cut) {
  const layer = activeLayer(); if (!layer) return;
  const c = selectionPixels(layer);
  layers.splice(activeLayerIndex + 1, 0, { name: (cut ? 'Cut ' : 'Copy ') + layer.name, visible: true, opacity: 1, blendMode: 'normal', canvas: c, ctx: c.getContext('2d') });
  if (cut && activeSelection) clearSelectionContent(true);
  activeLayerIndex++;
  renderLayersList(); compositeCanvas(); pushHistory(cut ? 'Layer via Cut' : 'Layer via Copy');
}

// ---------- tool plumbing ----------
function extSetTool(tool) {
  const show = (id, on) => { const e = extEl(id); if (e) e.style.display = on ? 'inline-flex' : 'none'; };
  show('opt-group-hardness', ['brush', 'eraser', 'stamp', 'blur', 'dodge'].includes(tool));
  show('opt-group-shape', ['rect', 'oval', 'rrect'].includes(tool));
  show('opt-group-gradient', tool === 'gradient');
  show('opt-group-text', tool === 'text');
  show('opt-group-tolerance', tool === 'wand' || tool === 'bucket');
  const vp = extEl('ps-viewport');
  if (vp) vp.style.cursor = tool === 'hand' ? 'grab' : (tool === 'zoom' ? 'zoom-in' : '');
  extDrag = null;
}
const baseSetTool = setTool;
setTool = function (tool) { baseSetTool(tool); extSetTool(tool); };

function extMouseDown(e, pos, layer) {
  if (!EXT_TOOLS.includes(currentTool)) {
    if (currentTool === 'brush' || currentTool === 'eraser') extDrag = null;
    return false;
  }
  if (currentTool === 'hand') {
    const vp = extEl('ps-viewport');
    extDrag = { tool: 'hand', x: e.clientX, y: e.clientY, sl: vp.scrollLeft, st: vp.scrollTop };
    return true;
  }
  if (currentTool === 'zoom') { zoomBy(e.altKey ? 1 / 1.5 : 1.5); isPainting = false; return true; }
  if (currentTool === 'wand') { magicWandAt(pos.x, pos.y, e.shiftKey); isPainting = false; return true; }
  if (currentTool === 'stamp') {
    if (e.altKey) { stampSource = { x: pos.x, y: pos.y }; extDrag = null; isPainting = false; return true; }
    if (!stampSource) { alert('Alt+click to set the clone source first.'); isPainting = false; return true; }
    extDrag = { tool: 'stamp', off: { x: stampSource.x - pos.x, y: stampSource.y - pos.y }, last: pos };
    cloneDab(layer, pos.x, pos.y, extDrag.off);
    return true;
  }
  if (currentTool === 'blur' || currentTool === 'dodge') {
    extDrag = { tool: currentTool, last: pos };
    toneDab(layer, pos.x, pos.y, e.altKey);
    return true;
  }
  extDrag = { tool: currentTool, start: pos, cur: pos, pts: [pos], shift: e.shiftKey, alt: e.altKey };
  return true;
}

function extMouseMove(e, pos, layer) {
  if (!extDrag) return false;
  const d = extDrag;
  if (d.tool === 'hand') { const vp = extEl('ps-viewport'); vp.scrollLeft = d.sl - (e.clientX - d.x); vp.scrollTop = d.st - (e.clientY - d.y); return true; }
  if (d.tool === 'stamp' || d.tool === 'blur' || d.tool === 'dodge') {
    const dist = Math.hypot(pos.x - d.last.x, pos.y - d.last.y), step = Math.max(1, brushSize / 4);
    for (let t = step; t <= dist; t += step) {
      const x = d.last.x + (pos.x - d.last.x) * t / dist, y = d.last.y + (pos.y - d.last.y) * t / dist;
      if (d.tool === 'stamp') cloneDab(layer, x, y, d.off); else toneDab(layer, x, y, e.altKey);
    }
    d.last = pos;
    return true;
  }
  d.cur = pos;
  if (d.tool === 'lasso') d.pts.push(pos);
  return true;
}

function extMouseUp(e, pos, layer) {
  const d = extDrag;
  extDrag = null;
  if (!d) return false;
  if (d.tool === 'hand') return true;
  if (d.tool === 'stamp') { pushHistory('Clone Stamp'); return true; }
  if (d.tool === 'blur') { pushHistory('Blur Tool'); return true; }
  if (d.tool === 'dodge') { pushHistory(e.altKey ? 'Burn Tool' : 'Dodge Tool'); return true; }
  const a = d.start, b = pos;
  if (d.tool === 'lasso') {
    if (d.pts.length < 3) { deselect(); return true; }
    const c = newCanvas(), cx = c.getContext('2d');
    cx.fillStyle = '#fff'; cx.beginPath(); d.pts.forEach((p, i) => (i ? cx.lineTo(p.x, p.y) : cx.moveTo(p.x, p.y))); cx.closePath(); cx.fill();
    const px = cx.getImageData(0, 0, docWidth, docHeight).data, m = new Uint8ClampedArray(docWidth * docHeight);
    for (let i = 0; i < m.length; i++) m[i] = px[i * 4 + 3] > 127 ? 255 : 0;
    if (d.shift && selectionMaskArray()) { const old = selectionMaskArray(); for (let i = 0; i < m.length; i++) m[i] = Math.max(m[i], old[i]); }
    setSelectionFromMask(m);
    return true;
  }
  if (d.tool === 'crop') {
    const r = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
    if (r.width > 4 && r.height > 4) cropDocument(r);
    return true;
  }
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
  const ctx = paintCtx(layer);
  if (d.tool === 'gradient') {
    if (w + h < 2) return true;
    applyWithClip(ctx, () => { ctx.save(); ctx.fillStyle = makeGradient(ctx, a, b); ctx.globalAlpha = brushOpacity; ctx.fillRect(0, 0, docWidth, docHeight); ctx.restore(); });
    pushHistory('Gradient Tool');
    return true;
  }
  if (d.tool === 'rect' || d.tool === 'oval' || d.tool === 'rrect' || d.tool === 'line') {
    if (w + h < 2) return true;
    applyWithClip(ctx, () => {
      ctx.save();
      ctx.globalAlpha = brushOpacity; ctx.fillStyle = fgColor; ctx.strokeStyle = (shapeMode === 'both') ? bgColor : fgColor; ctx.lineWidth = d.tool === 'line' ? brushSize : Math.max(1, brushSize / 3); ctx.lineCap = 'round';
      ctx.beginPath();
      if (d.tool === 'line') { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineWidth = Math.max(1, brushSize / 3); ctx.strokeStyle = fgColor; ctx.stroke(); }
      else {
        if (d.tool === 'rect') ctx.rect(x, y, w, h);
        else if (d.tool === 'oval') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        else { const r = Math.min(cornerRadius, w / 2, h / 2); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
        if (shapeMode !== 'stroke') ctx.fill();
        if (shapeMode !== 'fill') { if (shapeMode === 'stroke') ctx.strokeStyle = fgColor; ctx.stroke(); }
      }
      ctx.restore();
    });
    pushHistory({ rect: 'Rectangle Shape', oval: 'Ellipse Shape', rrect: 'Rounded Rectangle', line: 'Line' }[d.tool]);
    return true;
  }
  return false;
}

function makeGradient(ctx, a, b) {
  const rgb = hexToRgb(fgColor) || { r: 0, g: 0, b: 0 };
  const c0 = fgColor, c1 = gradMode === 'fgtransparent' ? `rgba(${rgb.r},${rgb.g},${rgb.b},0)` : bgColor;
  let g;
  const r = Math.hypot(b.x - a.x, b.y - a.y);
  if (gradType === 'radial') { g = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, Math.max(1, r)); g.addColorStop(0, c0); g.addColorStop(1, c1); }
  else if (gradType === 'reflected') {
    g = ctx.createLinearGradient(a.x - (b.x - a.x), a.y - (b.y - a.y), b.x, b.y);
    g.addColorStop(0, c1); g.addColorStop(0.5, c0); g.addColorStop(1, c1);
  } else if (gradType === 'diamond' && ctx.createConicGradient) {
    g = ctx.createConicGradient(Math.atan2(b.y - a.y, b.x - a.x), a.x, a.y); g.addColorStop(0, c0); g.addColorStop(0.5, c1); g.addColorStop(1, c0);
  } else { g = ctx.createLinearGradient(a.x, a.y, b.x, b.y); g.addColorStop(0, c0); g.addColorStop(1, c1); }
  return g;
}

function extOverlay(ctx) {
  const d = extDrag;
  if (!d || !d.cur) return;
  ctx.save();
  ctx.lineWidth = 1; ctx.strokeStyle = '#fff'; ctx.setLineDash([5, 4]); ctx.lineDashOffset = -marchOffset;
  const a = d.start, b = d.cur;
  if (d.tool === 'lasso') { ctx.beginPath(); d.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke(); ctx.strokeStyle = '#000'; ctx.lineDashOffset = -marchOffset - 4; ctx.stroke(); }
  else if (d.tool === 'line' || d.tool === 'gradient') { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  else if (d.tool === 'oval') { ctx.beginPath(); ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2); ctx.stroke(); }
  else if (d.tool === 'crop') {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    ctx.setLineDash([]); ctx.fillStyle = 'rgba(0,0,0,.5)';
    ctx.fillRect(0, 0, docWidth, y); ctx.fillRect(0, y + h, docWidth, docHeight - y - h); ctx.fillRect(0, y, x, h); ctx.fillRect(x + w, y, docWidth - x - w, h);
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  } else { ctx.strokeRect(Math.min(a.x, b.x) + 0.5, Math.min(a.y, b.y) + 0.5, Math.abs(b.x - a.x), Math.abs(b.y - a.y)); }
  ctx.restore();
}

// ---------- brush engines ----------
function softStroke(ctx, x, y, isStart) {
  const layer = activeLayer();
  ctx.save();
  if (currentTool === 'eraser') { ctx.globalCompositeOperation = 'destination-out'; }
  else ctx.globalCompositeOperation = brushBlend;
  const rgb = hexToRgb(fgColor) || { r: 0, g: 0, b: 0 };
  let col = `${rgb.r},${rgb.g},${rgb.b}`;
  if (layer && layer.editMask && layer.mask) {
    const lum = rgb.r * 0.3 + rgb.g * 0.59 + rgb.b * 0.11;
    const hide = (lum < 128) !== (currentTool === 'eraser');
    ctx.globalCompositeOperation = hide ? 'destination-out' : 'source-over'; col = '255,255,255';
  }
  const r = brushSize / 2, hard = brushHardness / 100;
  const dab = (px, py) => {
    const g = ctx.createRadialGradient(px, py, r * hard, px, py, r);
    g.addColorStop(0, `rgba(${col},${brushOpacity})`); g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g; ctx.fillRect(px - r, py - r, r * 2, r * 2);
  };
  if (isStart) dab(x, y);
  else {
    const dist = Math.hypot(x - lastX, y - lastY), step = Math.max(1, brushSize * 0.15);
    for (let t = step; t <= dist; t += step) dab(lastX + (x - lastX) * t / dist, lastY + (y - lastY) * t / dist);
  }
  ctx.restore();
}

function cloneDab(layer, x, y, off) {
  const ctx = paintCtx(layer), r = brushSize / 2;
  // sample the source area into a dab canvas and feather its edge with a radial alpha falloff (brush hardness)
  const size = Math.max(2, Math.ceil(r * 2)), dab = newCanvas(size, size), dc = dab.getContext('2d');
  dc.drawImage(ctx.canvas, x - r - off.x, y - r - off.y, size, size, 0, 0, size, size);
  const hard = Math.min(0.999, brushHardness / 100), g = dc.createRadialGradient(r, r, r * hard, r, r, r);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  dc.globalCompositeOperation = 'destination-in'; dc.fillStyle = g; dc.fillRect(0, 0, size, size);
  applyWithClip(ctx, () => {
    ctx.save(); ctx.globalAlpha = brushOpacity; ctx.drawImage(dab, x - r, y - r); ctx.restore();
  });
  compositeCanvas();
}

function toneDab(layer, cx, cy, alt) {
  const ctx = paintCtx(layer), r = Math.max(2, Math.round(brushSize / 2));
  const x0 = Math.max(0, Math.round(cx - r)), y0 = Math.max(0, Math.round(cy - r));
  const x1 = Math.min(docWidth, Math.round(cx + r)), y1 = Math.min(docHeight, Math.round(cy + r));
  const w = x1 - x0, h = y1 - y0; if (w <= 0 || h <= 0) return;
  const img = ctx.getImageData(x0, y0, w, h), d = img.data, src = new Uint8ClampedArray(d), strength = 0.35 * brushOpacity;
  const sel = selectionMaskArray();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dist = Math.hypot(x + x0 - cx, y + y0 - cy); if (dist > r) continue;
    let k = (1 - dist / r) * strength;
    if (sel) k *= sel[(y + y0) * docWidth + x + x0] / 255;
    if (!k) continue;
    const p = (y * w + x) * 4;
    if (currentTool === 'dodge') {
      const f = alt ? 1 - k * 0.6 : 1 + k * 0.6;
      d[p] = Math.min(255, d[p] * f + (alt ? 0 : k * 20)); d[p + 1] = Math.min(255, d[p + 1] * f + (alt ? 0 : k * 20)); d[p + 2] = Math.min(255, d[p + 2] * f + (alt ? 0 : k * 20));
    } else {
      let sr = 0, sg = 0, sb = 0, sa = 0, n = 0;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const xx = x + i, yy = y + j; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = (yy * w + xx) * 4; sr += src[q]; sg += src[q + 1]; sb += src[q + 2]; sa += src[q + 3]; n++; }
      d[p] += (sr / n - d[p]) * k * 2; d[p + 1] += (sg / n - d[p + 1]) * k * 2; d[p + 2] += (sb / n - d[p + 2]) * k * 2; d[p + 3] += (sa / n - d[p + 3]) * k * 2;
    }
  }
  ctx.putImageData(img, x0, y0);
  compositeCanvas();
}

function magicWandAt(x, y, add) {
  const layer = activeLayer(); if (!layer) return;
  const W = docWidth, H = docHeight;
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const d = layer.ctx.getImageData(0, 0, W, H).data, m = new Uint8ClampedArray(W * H);
  const p0 = (y * W + x) * 4, tol = tolerance * 1.8;
  const near = (i) => { const p = i * 4; return Math.abs(d[p] - d[p0]) + Math.abs(d[p + 1] - d[p0 + 1]) + Math.abs(d[p + 2] - d[p0 + 2]) + Math.abs(d[p + 3] - d[p0 + 3]) <= tol * 1.5; };
  const stack = [y * W + x];
  while (stack.length) {
    const i = stack.pop(); if (m[i]) continue;
    const yy = Math.floor(i / W); let xl = i % W, xr = xl;
    while (xl > 0 && !m[yy * W + xl - 1] && near(yy * W + xl - 1)) xl--;
    while (xr < W - 1 && !m[yy * W + xr + 1] && near(yy * W + xr + 1)) xr++;
    for (let xx = xl; xx <= xr; xx++) {
      m[yy * W + xx] = 255;
      if (yy > 0 && !m[(yy - 1) * W + xx] && near((yy - 1) * W + xx)) stack.push((yy - 1) * W + xx);
      if (yy < H - 1 && !m[(yy + 1) * W + xx] && near((yy + 1) * W + xx)) stack.push((yy + 1) * W + xx);
    }
  }
  if (add && selectionMaskArray()) { const old = selectionMaskArray(); for (let i = 0; i < m.length; i++) m[i] = Math.max(m[i], old[i]); }
  setSelectionFromMask(m);
}

// ---------- view / zoom ----------
function setViewZoom(z) {
  viewZoom = z;
  fitCanvasToViewport();
  updateStatus();
}
function currentScale() { const c = extEl('canvas-main'); return c.getBoundingClientRect().width / docWidth; }
function zoomBy(f) { setViewZoom(Math.max(0.05, Math.min(16, currentScale() * f))); }
function zoomIn() { zoomBy(1.25); }
function zoomOut() { zoomBy(0.8); }
function zoomFit() { setViewZoom(0); }
function zoom100() { setViewZoom(1); }

// ---------- dialogs ----------
function extDialog(title, bodyHtml, onOk, onCancel) {
  const old = extEl('ext-modal'); if (old) old.remove();
  const m = document.createElement('div');
  m.className = 'ps-modal'; m.id = 'ext-modal';
  m.innerHTML = `<div class="ps-modal-dialog"><div class="ps-modal-header">${title}</div><div class="ps-modal-body" id="ext-modal-body">${bodyHtml}</div><div class="ps-modal-footer"><button class="btn-ps-mini" id="ext-ok">OK</button><button class="btn-ps-mini" id="ext-cancel">Cancel</button></div></div>`;
  document.body.appendChild(m);
  const close = () => m.remove();
  extEl('ext-ok').onclick = () => { if (onOk() !== false) close(); };
  extEl('ext-cancel').onclick = () => { if (onCancel) onCancel(); close(); };
  const first = m.querySelector('input,select'); if (first) first.focus();
  return { el: m, close };
}

function fieldHtml(p) {
  if (p.type === 'select') return `<div style="display:flex;justify-content:space-between;gap:8px"><label>${p.label}</label><select class="opt-select" id="ep-${p.key}">${p.options.map((o) => `<option value="${o[0]}"${o[0] === p.value ? ' selected' : ''}>${o[1]}</option>`).join('')}</select></div>`;
  if (p.type === 'color') return `<div style="display:flex;justify-content:space-between"><label>${p.label}</label><input type="color" id="ep-${p.key}" value="${p.value}"></div>`;
  if (p.type === 'check') return `<div style="display:flex;justify-content:space-between"><label>${p.label}</label><input type="checkbox" id="ep-${p.key}"${p.value ? ' checked' : ''}></div>`;
  if (p.type === 'number') return `<div style="display:flex;justify-content:space-between"><label>${p.label}</label><input type="number" id="ep-${p.key}" value="${p.value}" min="${p.min}" max="${p.max}" style="width:80px;background:#222;color:#fff;border:1px solid #444"></div>`;
  return `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><label style="min-width:90px">${p.label}</label><input type="range" id="ep-${p.key}" min="${p.min}" max="${p.max}" step="${p.step || 1}" value="${p.value}" style="flex:1"><span id="ev-${p.key}" style="width:34px;text-align:right">${p.value}</span></div>`;
}

function readParams(params) {
  const o = {};
  params.forEach((p) => {
    const el = extEl('ep-' + p.key);
    o[p.key] = p.type === 'select' || p.type === 'color' ? el.value : (p.type === 'check' ? el.checked : parseFloat(el.value));
    const ev = extEl('ev-' + p.key); if (ev) ev.textContent = el.value;
  });
  return o;
}

function copyImageData(img) { return new ImageData(new Uint8ClampedArray(img.data), img.width, img.height); }

// Filter dialog with live preview. fn(imageData, params) returns imageData
function paramFilter(title, params, fn, histName) {
  const layer = activeLayer(); if (!layer) return;
  const ctx = paintCtx(layer), before = ctx.getImageData(0, 0, docWidth, docHeight);
  const preview = () => {
    const p = readParams(params);
    ctx.putImageData(before, 0, 0);
    putImageDataSel(ctx, fn(copyImageData(before), p) || before);
    compositeCanvas();
  };
  const dlg = extDialog(title, params.map(fieldHtml).join(''), () => { preview(); pushHistory(histName || title); return true; }, () => { ctx.putImageData(before, 0, 0); compositeCanvas(); });
  dlg.el.querySelectorAll('input,select').forEach((el) => el.addEventListener('input', preview));
  preview();
}

// ---------- filters ----------
function boxBlurPass(src, W, H, r, ch) {
  const out = new Float32Array(src.length), n = 2 * r + 1;
  for (let y = 0; y < H; y++) for (let c = 0; c < ch; c++) {
    let sum = 0; const row = y * W;
    for (let x = -r; x <= r; x++) sum += src[(row + Math.min(W - 1, Math.max(0, x))) * 4 + c];
    for (let x = 0; x < W; x++) { out[(row + x) * 4 + c] = sum / n; sum += src[(row + Math.min(W - 1, x + r + 1)) * 4 + c] - src[(row + Math.max(0, x - r)) * 4 + c]; }
  }
  const out2 = new Float32Array(src.length);
  for (let x = 0; x < W; x++) for (let c = 0; c < ch; c++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += out[(Math.min(H - 1, Math.max(0, y)) * W + x) * 4 + c];
    for (let y = 0; y < H; y++) { out2[(y * W + x) * 4 + c] = sum / n; sum += out[(Math.min(H - 1, y + r + 1) * W + x) * 4 + c] - out[(Math.max(0, y - r) * W + x) * 4 + c]; }
  }
  return out2;
}
function gaussianBlur(img, radius) {
  const r = Math.max(1, Math.round(radius / 1.7)); let d = Float32Array.from(img.data);
  for (let i = 0; i < 3; i++) d = boxBlurPass(d, img.width, img.height, r, 4);
  for (let i = 0; i < d.length; i++) img.data[i] = d[i];
  return img;
}
function motionBlur(img, angle, dist) {
  const W = img.width, H = img.height, src = new Uint8ClampedArray(img.data), n = Math.max(1, Math.round(dist));
  const dx = Math.cos(angle * Math.PI / 180), dy = -Math.sin(angle * Math.PI / 180);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let k = 0; k < n; k++) { const t = k - n / 2, xx = Math.min(W - 1, Math.max(0, Math.round(x + dx * t))), yy = Math.min(H - 1, Math.max(0, Math.round(y + dy * t))), q = (yy * W + xx) * 4; r += src[q]; g += src[q + 1]; b += src[q + 2]; a += src[q + 3]; }
    const p = (y * W + x) * 4; img.data[p] = r / n; img.data[p + 1] = g / n; img.data[p + 2] = b / n; img.data[p + 3] = a / n;
  }
  return img;
}
function addNoise(img, amount, mono) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const n = (Math.random() - 0.5) * amount * 2.55;
    if (mono) { d[i] += n; d[i + 1] += n; d[i + 2] += n; } else { d[i] += (Math.random() - 0.5) * amount * 2.55; d[i + 1] += (Math.random() - 0.5) * amount * 2.55; d[i + 2] += (Math.random() - 0.5) * amount * 2.55; }
  }
  return img;
}
function pixelate(img, size) {
  const W = img.width, H = img.height, d = img.data, s = Math.max(1, Math.round(size));
  for (let by = 0; by < H; by += s) for (let bx = 0; bx < W; bx += s) {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let y = by; y < Math.min(H, by + s); y++) for (let x = bx; x < Math.min(W, bx + s); x++) { const p = (y * W + x) * 4; r += d[p]; g += d[p + 1]; b += d[p + 2]; a += d[p + 3]; n++; }
    for (let y = by; y < Math.min(H, by + s); y++) for (let x = bx; x < Math.min(W, bx + s); x++) { const p = (y * W + x) * 4; d[p] = r / n; d[p + 1] = g / n; d[p + 2] = b / n; d[p + 3] = a / n; }
  }
  return img;
}
function unsharpMask(img, amount, radius) {
  const orig = new Uint8ClampedArray(img.data), blurred = gaussianBlur(copyImageData(img), radius).data, k = amount / 100;
  for (let i = 0; i < orig.length; i += 4) for (let c = 0; c < 3; c++) img.data[i + c] = orig[i + c] + (orig[i + c] - blurred[i + c]) * k;
  return img;
}
function posterize(img, levels) {
  const n = Math.max(2, levels), d = img.data;
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = Math.round(Math.round(d[i + c] / 255 * (n - 1)) / (n - 1) * 255);
  return img;
}
function vignette(img, amount) {
  const W = img.width, H = img.height, d = img.data, cx = W / 2, cy = H / 2, maxD = Math.hypot(cx, cy);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = Math.max(0, Math.hypot(x - cx, y - cy) / maxD - 0.35) / 0.65, f = 1 - Math.min(1, t * t) * amount / 100, p = (y * W + x) * 4; d[p] *= f; d[p + 1] *= f; d[p + 2] *= f; }
  return img;
}
function levelsLut(black, gamma, white) {
  const lut = new Uint8ClampedArray(256), range = Math.max(1, white - black);
  for (let i = 0; i < 256; i++) lut[i] = Math.pow(Math.min(1, Math.max(0, (i - black) / range)), 1 / gamma) * 255;
  return lut;
}
function applyLevels(img, black, gamma, white) {
  const lut = levelsLut(black, gamma, white), d = img.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
  return img;
}
function autoLevels(img) {
  const d = img.data, hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { hist[0][d[i]]++; hist[1][d[i + 1]]++; hist[2][d[i + 2]]++; n++; }
  const luts = hist.map((h) => { let lo = 0, hi = 255, acc = 0; while (lo < 254 && acc + h[lo] < n * 0.005) acc += h[lo++]; acc = 0; while (hi > lo + 1 && acc + h[hi] < n * 0.005) acc += h[hi--]; return levelsLut(lo, 1, hi); });
  for (let i = 0; i < d.length; i += 4) { d[i] = luts[0][d[i]]; d[i + 1] = luts[1][d[i + 1]]; d[i + 2] = luts[2][d[i + 2]]; }
  return img;
}
function valueNoise(x, y, seed) { const h = (a, b) => { let n = (a * 374761393 + b * 668265263 + seed * 144665) | 0; n = (n ^ (n >> 13)) * 1274126177; return ((n ^ (n >> 16)) >>> 0) / 4294967295; }; const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, s = (t) => t * t * (3 - 2 * t); const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1); return a + (b - a) * s(xf) + (c - a) * s(yf) + (a - b - c + d) * s(xf) * s(yf); }
function renderClouds(img, scale) {
  const W = img.width, H = img.height, f = hexToRgb(fgColor), b = hexToRgb(bgColor), seed = Math.floor(Math.random() * 1e6);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0, amp = 0.5, fr = 1 / scale;
    for (let o = 0; o < 5; o++) { v += valueNoise(x * fr, y * fr, seed + o) * amp; amp /= 2; fr *= 2; }
    v = Math.min(1, Math.max(0, (v - 0.25) * 1.9)); const p = (y * W + x) * 4;
    img.data[p] = b.r + (f.r - b.r) * v; img.data[p + 1] = b.g + (f.g - b.g) * v; img.data[p + 2] = b.b + (f.b - b.b) * v; img.data[p + 3] = 255;
  }
  return img;
}

function applyFilter(filterName) {
  const layer = activeLayer(); if (!layer || !layer.visible) return;
  const ctx = paintCtx(layer), img = ctx.getImageData(0, 0, docWidth, docHeight);
  const map = { sharpen: () => Filters.sharpen(img), blur: () => Filters.blur(img), findEdges: () => Filters.findEdges(img), emboss: () => Filters.emboss(img), grayscale: () => Filters.grayscale(img), invert: () => Filters.invert(img), sepia: () => Filters.sepia(img), threshold: () => Filters.threshold(img, 128), autoLevels: () => autoLevels(img) };
  if (!map[filterName]) return;
  putImageDataSel(ctx, map[filterName]() || img);
  compositeCanvas(); pushHistory(`Filter: ${filterName}`);
}

const ftl = (key, label, min, max, value, step) => ({ key, label, min, max, value, step });
function filterDialog(name) {
  if (name === 'gaussian') paramFilter('Gaussian Blur', [ftl('r', 'Radius (px)', 1, 60, 5)], (i, p) => gaussianBlur(i, p.r));
  else if (name === 'motion') paramFilter('Motion Blur', [ftl('a', 'Angle', 0, 180, 0), ftl('d', 'Distance', 1, 80, 15)], (i, p) => motionBlur(i, p.a, p.d));
  else if (name === 'noise') paramFilter('Add Noise', [ftl('n', 'Amount %', 1, 100, 15), { key: 'm', label: 'Monochromatic', type: 'check', value: true }], (i, p) => addNoise(i, p.n, p.m));
  else if (name === 'pixelate') paramFilter('Mosaic', [ftl('s', 'Cell size', 2, 80, 8)], (i, p) => pixelate(i, p.s));
  else if (name === 'unsharp') paramFilter('Unsharp Mask', [ftl('a', 'Amount %', 1, 300, 100), ftl('r', 'Radius', 1, 20, 2)], (i, p) => unsharpMask(i, p.a, p.r));
  else if (name === 'posterize') paramFilter('Posterize', [ftl('l', 'Levels', 2, 16, 4)], (i, p) => posterize(i, p.l));
  else if (name === 'vignette') paramFilter('Vignette', [ftl('a', 'Amount %', 0, 100, 60)], (i, p) => vignette(i, p.a));
  else if (name === 'levels') paramFilter('Levels', [ftl('b', 'Input black', 0, 253, 0), ftl('g', 'Gamma', 0.2, 4, 1, 0.05), ftl('w', 'Input white', 2, 255, 255)], (i, p) => applyLevels(i, p.b, p.g, Math.max(p.w, p.b + 1)));
  else if (name === 'clouds') paramFilter('Clouds', [ftl('s', 'Scale', 10, 300, 80)], (i, p) => renderClouds(i, p.s));
  else if (name === 'hsl') paramFilter('Hue / Saturation / Lightness', [ftl('h', 'Hue', -180, 180, 0), ftl('s', 'Saturation', -100, 100, 0), ftl('l', 'Lightness', -100, 100, 0)], (i, p) => hslAdjust(i, p.h, p.s, p.l));
  else if (name === 'colorbalance') paramFilter('Color Balance', [ftl('r', 'Cyan - Red', -100, 100, 0), ftl('g', 'Magenta - Green', -100, 100, 0), ftl('b', 'Yellow - Blue', -100, 100, 0)], (i, p) => { const d = i.data; for (let k = 0; k < d.length; k += 4) { d[k] += p.r * 1.28; d[k + 1] += p.g * 1.28; d[k + 2] += p.b * 1.28; } return i; });
  else if (name === 'vibrance') paramFilter('Vibrance', [ftl('v', 'Vibrance', -100, 100, 30)], (i, p) => { const d = i.data; for (let k = 0; k < d.length; k += 4) { const mx = Math.max(d[k], d[k + 1], d[k + 2]), mn = Math.min(d[k], d[k + 1], d[k + 2]), sat = mx ? (mx - mn) / mx : 0, f = 1 + p.v / 100 * (1 - sat), avg = (d[k] + d[k + 1] + d[k + 2]) / 3; d[k] = avg + (d[k] - avg) * f; d[k + 1] = avg + (d[k + 1] - avg) * f; d[k + 2] = avg + (d[k + 2] - avg) * f; } return i; });
}
function hslAdjust(img, hue, sat, light) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0, l = (mx + mn) / 2;
    if (mx !== mn) { const dd = mx - mn; s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn); h = mx === r ? (g - b) / dd + (g < b ? 6 : 0) : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4; h /= 6; }
    h = (h + hue / 360 + 1) % 1; s = Math.min(1, Math.max(0, s * (1 + sat / 100))); l = light >= 0 ? l + (1 - l) * light / 100 : l * (1 + light / 100);
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q, hue2 = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    if (s === 0) r = g = b = l; else { r = hue2(h + 1 / 3); g = hue2(h); b = hue2(h - 1 / 3); }
    d[i] = r * 255; d[i + 1] = g * 255; d[i + 2] = b * 255;
  }
  return img;
}

// ---------- layer masks / styles ----------
function addLayerMask(mode) {
  const layer = activeLayer(); if (!layer) return;
  if (layer.mask) { alert('This layer already has a mask.'); return; }
  const mk = newCanvas(), c = mk.getContext('2d');
  if (mode === 'selection' && activeSelection) {
    const m = selectionMaskArray(), img = c.createImageData(docWidth, docHeight);
    for (let i = 0; i < m.length; i++) img.data[i * 4 + 3] = m[i];
    c.putImageData(img, 0, 0);
  } else if (mode === 'hide') { /* fully transparent = hide all */ }
  else { c.fillStyle = '#fff'; c.fillRect(0, 0, docWidth, docHeight); }
  layer.mask = mk; layer.maskOff = false; layer.editMask = true;
  renderLayersList(); compositeCanvas(); pushHistory('Add Layer Mask'); updateStatus();
}
function deleteLayerMask() { const l = activeLayer(); if (!l || !l.mask) return; l.mask = null; l.editMask = false; renderLayersList(); compositeCanvas(); pushHistory('Delete Layer Mask'); updateStatus(); }
function applyLayerMask() {
  const l = activeLayer(); if (!l || !l.mask) return;
  l.ctx.save(); l.ctx.globalCompositeOperation = 'destination-in'; l.ctx.drawImage(l.mask, 0, 0); l.ctx.restore();
  l.mask = null; l.editMask = false; renderLayersList(); compositeCanvas(); pushHistory('Apply Layer Mask'); updateStatus();
}
function toggleLayerMask() { const l = activeLayer(); if (!l || !l.mask) return; l.maskOff = !l.maskOff; compositeCanvas(); pushHistory(l.maskOff ? 'Disable Layer Mask' : 'Enable Layer Mask'); }
function invertLayerMask() {
  const l = activeLayer(); if (!l || !l.mask) return;
  const c = l.mask.getContext('2d'), img = c.getImageData(0, 0, docWidth, docHeight);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255 - img.data[i];
  c.putImageData(img, 0, 0); compositeCanvas(); pushHistory('Invert Layer Mask');
}

function defaultStyle() {
  return { shadow: { on: false, color: '#000000', opacity: 75, distance: 8, angle: 120, size: 8 }, glow: { on: false, color: '#ffff99', opacity: 75, size: 12 }, stroke: { on: false, color: '#000000', size: 3 }, overlay: { on: false, color: '#ff0000', opacity: 100 } };
}
function styleActive(l) { return l.style && Object.values(l.style).some((s) => s && s.on); }
function tinted(src, color) { const t = newCanvas(src.width, src.height), c = t.getContext('2d'); c.drawImage(src, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = color; c.fillRect(0, 0, t.width, t.height); return t; }
function rgbaOf(hex, a) { const c = hexToRgb(hex) || { r: 0, g: 0, b: 0 }; return `rgba(${c.r},${c.g},${c.b},${a / 100})`; }

function layerRenderSource(l) {
  let src = l.canvas;
  if (l.mask && !l.maskOff) {
    const t = newCanvas(), c = t.getContext('2d');
    c.drawImage(l.canvas, 0, 0); c.globalCompositeOperation = 'destination-in'; c.drawImage(l.mask, 0, 0); src = t;
  }
  if (!styleActive(l)) return src;
  const st = l.style, out = newCanvas(), o = out.getContext('2d'), OFF = docWidth * 2 + 400;
  const behind = (blur, dx, dy, color) => { o.save(); o.shadowColor = color; o.shadowBlur = blur; o.shadowOffsetX = dx + OFF; o.shadowOffsetY = dy; o.drawImage(src, -OFF, 0); o.restore(); };
  if (st.shadow.on) { const a = st.shadow.angle * Math.PI / 180; behind(st.shadow.size, Math.cos(a) * st.shadow.distance, -Math.sin(a) * st.shadow.distance, rgbaOf(st.shadow.color, st.shadow.opacity)); }
  if (st.glow.on) { behind(st.glow.size, 0, 0, rgbaOf(st.glow.color, st.glow.opacity)); behind(st.glow.size, 0, 0, rgbaOf(st.glow.color, st.glow.opacity)); }
  if (st.stroke.on) {
    const t = tinted(src, st.stroke.color), r = st.stroke.size;
    for (let ring = 1; ring <= r; ring += Math.max(1, r / 3)) for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; o.drawImage(t, Math.cos(a) * ring, Math.sin(a) * ring); }
    o.drawImage(t, r, 0); o.drawImage(t, -r, 0); o.drawImage(t, 0, r); o.drawImage(t, 0, -r);
  }
  o.drawImage(src, 0, 0);
  if (st.overlay.on) { const t = tinted(src, st.overlay.color); o.save(); o.globalAlpha = st.overlay.opacity / 100; o.globalCompositeOperation = 'source-atop'; o.drawImage(t, 0, 0); o.restore(); }
  return out;
}

function openLayerStyleDialog() {
  const l = activeLayer(); if (!l) return;
  const st = l.style ? JSON.parse(JSON.stringify(l.style)) : defaultStyle();
  const sec = (key, title, fields) => `<fieldset style="border:1px solid #444;padding:6px"><legend><label><input type="checkbox" id="ls-${key}-on"${st[key].on ? ' checked' : ''}> ${title}</label></legend>${fields.map((f) => fieldHtml(Object.assign({}, f, { key: key + '_' + f.key, value: st[key][f.key] }))).join('')}</fieldset>`;
  const body = sec('shadow', 'Drop Shadow', [{ key: 'color', label: 'Color', type: 'color' }, ftl('opacity', 'Opacity', 0, 100, 0), ftl('distance', 'Distance', 0, 60, 0), ftl('angle', 'Angle', -180, 180, 0), ftl('size', 'Size', 0, 40, 0)]) +
    sec('glow', 'Outer Glow', [{ key: 'color', label: 'Color', type: 'color' }, ftl('opacity', 'Opacity', 0, 100, 0), ftl('size', 'Size', 0, 50, 0)]) +
    sec('stroke', 'Stroke', [{ key: 'color', label: 'Color', type: 'color' }, ftl('size', 'Size', 1, 20, 0)]) +
    sec('overlay', 'Color Overlay', [{ key: 'color', label: 'Color', type: 'color' }, ftl('opacity', 'Opacity', 0, 100, 0)]);
  const read = () => {
    const out = defaultStyle();
    Object.keys(out).forEach((k) => { out[k].on = extEl(`ls-${k}-on`).checked; Object.keys(out[k]).forEach((f) => { if (f === 'on') return; const el = extEl(`ep-${k}_${f}`); out[k][f] = el.type === 'color' ? el.value : parseFloat(el.value); const ev = extEl(`ev-${k}_${f}`); if (ev) ev.textContent = el.value; }); });
    return out;
  };
  const before = l.style;
  const dlg = extDialog('Layer Style', `<div style="max-height:420px;overflow:auto;display:flex;flex-direction:column;gap:8px">${body}</div>`, () => { l.style = read(); renderLayersList(); compositeCanvas(); pushHistory('Layer Style'); return true; }, () => { l.style = before; compositeCanvas(); });
  dlg.el.querySelectorAll('input').forEach((el) => el.addEventListener('input', () => { l.style = read(); compositeCanvas(); }));
}

function renameLayer(i) {
  const l = layers[i]; if (!l) return;
  extDialog('Rename Layer', '<input type="text" id="ext-name" class="opt-input" style="width:100%">', () => { const v = extEl('ext-name').value.trim(); if (v) { l.name = v; renderLayersList(); updateStatus(); pushHistory('Rename Layer'); } return true; });
  extEl('ext-name').value = l.name;
}

const BLEND_OPS = { normal: 'source-over', multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken', lighten: 'lighten', difference: 'difference' };
function mergeDownLayer() {
  if (activeLayerIndex <= 0) return;
  const top = layers[activeLayerIndex], bottom = layers[activeLayerIndex - 1];
  bottom.ctx.save(); bottom.ctx.globalAlpha = top.opacity; bottom.ctx.globalCompositeOperation = BLEND_OPS[top.blendMode] || 'source-over';
  bottom.ctx.drawImage(layerRenderSource(top), 0, 0); bottom.ctx.restore();
  layers.splice(activeLayerIndex, 1); activeLayerIndex--;
  renderLayersList(); compositeCanvas(); pushHistory('Merge Down');
}
function flattenImage(visibleOnly) {
  const vis = layers.filter((l) => !visibleOnly || l.visible);
  if (layers.length < 2 && !visibleOnly) return;
  const c = newCanvas(), cx = c.getContext('2d');
  cx.fillStyle = '#ffffff'; if (!visibleOnly) cx.fillRect(0, 0, docWidth, docHeight);
  vis.forEach((l) => { if (!l.visible) return; cx.save(); cx.globalAlpha = l.opacity; cx.globalCompositeOperation = BLEND_OPS[l.blendMode] || 'source-over'; cx.drawImage(layerRenderSource(l), 0, 0); cx.restore(); });
  const rest = visibleOnly ? layers.filter((l) => !l.visible) : [];
  layers = [{ name: visibleOnly ? 'Merged' : 'Background', visible: true, opacity: 1, blendMode: 'normal', canvas: c, ctx: cx }].concat(rest);
  activeLayerIndex = 0; renderLayersList(); compositeCanvas(); pushHistory(visibleOnly ? 'Merge Visible' : 'Flatten Image');
}
function mergeVisible() { flattenImage(true); }

// ---------- image operations ----------
function rebuildDocument(nw, nh, mapper, name) {
  nw = Math.max(1, Math.min(8000, Math.round(nw))); nh = Math.max(1, Math.min(8000, Math.round(nh)));
  const redo = (cv) => { const c = newCanvas(nw, nh); const cx = c.getContext('2d'); cx.imageSmoothingQuality = 'high'; mapper(cx, cv, nw, nh); return c; };
  layers.forEach((l) => { l.canvas = redo(l.canvas); l.ctx = l.canvas.getContext('2d'); if (l.mask) l.mask = redo(l.mask); });
  docWidth = nw; docHeight = nh; activeSelection = null;
  ['canvas-main', 'canvas-overlay'].forEach((id) => { const cv = extEl(id); cv.width = nw; cv.height = nh; });
  fitCanvasToViewport(); renderLayersList(); compositeCanvas(); updateStatus(); pushHistory(name);
}
function resizeImage(w, h) { rebuildDocument(w, h, (cx, cv, nw, nh) => cx.drawImage(cv, 0, 0, nw, nh), 'Image Size'); }
function resizeCanvas(w, h, anchor) {
  const [ax, ay] = { tl: [0, 0], t: [0.5, 0], tr: [1, 0], l: [0, 0.5], c: [0.5, 0.5], r: [1, 0.5], bl: [0, 1], b: [0.5, 1], br: [1, 1] }[anchor || 'c'];
  const oldW = docWidth, oldH = docHeight;
  rebuildDocument(w, h, (cx, cv, nw, nh) => cx.drawImage(cv, Math.round((nw - oldW) * ax), Math.round((nh - oldH) * ay)), 'Canvas Size');
}
function cropDocument(r) { rebuildDocument(r.width, r.height, (cx, cv) => cx.drawImage(cv, -Math.round(r.x), -Math.round(r.y)), 'Crop'); }
function cropToSelection() { if (!activeSelection) { alert('Make a selection first (or use the Crop tool).'); return; } cropDocument({ x: activeSelection.x, y: activeSelection.y, width: activeSelection.width, height: activeSelection.height }); }
function rotateCanvas(deg) {
  const w = docWidth, h = docHeight, swap = deg === 90 || deg === 270;
  rebuildDocument(swap ? h : w, swap ? w : h, (cx, cv, nw, nh) => { cx.translate(nw / 2, nh / 2); cx.rotate(deg * Math.PI / 180); cx.drawImage(cv, -w / 2, -h / 2); }, `Rotate ${deg}`);
}
function flipCanvas(horizontal) { const w = docWidth, h = docHeight; rebuildDocument(w, h, (cx, cv) => { if (horizontal) { cx.translate(w, 0); cx.scale(-1, 1); } else { cx.translate(0, h); cx.scale(1, -1); } cx.drawImage(cv, 0, 0); }, horizontal ? 'Flip Horizontal' : 'Flip Vertical'); }
function flipLayer(horizontal) {
  const l = activeLayer(); if (!l) return;
  const t = newCanvas(); t.getContext('2d').drawImage(l.canvas, 0, 0);
  l.ctx.save(); l.ctx.clearRect(0, 0, docWidth, docHeight); if (horizontal) { l.ctx.translate(docWidth, 0); l.ctx.scale(-1, 1); } else { l.ctx.translate(0, docHeight); l.ctx.scale(1, -1); } l.ctx.drawImage(t, 0, 0); l.ctx.restore();
  compositeCanvas(); pushHistory(horizontal ? 'Flip Layer Horizontal' : 'Flip Layer Vertical');
}

function openImageSizeDialog() {
  const ratio = docWidth / docHeight;
  const dlg = extDialog('Image Size', fieldHtml({ type: 'number', key: 'w', label: 'Width (px)', min: 1, max: 8000, value: docWidth }) + fieldHtml({ type: 'number', key: 'h', label: 'Height (px)', min: 1, max: 8000, value: docHeight }) + fieldHtml({ type: 'check', key: 'lock', label: 'Constrain proportions', value: true }), () => { resizeImage(parseFloat(extEl('ep-w').value), parseFloat(extEl('ep-h').value)); return true; });
  extEl('ep-w').addEventListener('input', () => { if (extEl('ep-lock').checked) extEl('ep-h').value = Math.round(extEl('ep-w').value / ratio); });
  extEl('ep-h').addEventListener('input', () => { if (extEl('ep-lock').checked) extEl('ep-w').value = Math.round(extEl('ep-h').value * ratio); });
  return dlg;
}
function openCanvasSizeDialog() {
  extDialog('Canvas Size', fieldHtml({ type: 'number', key: 'w', label: 'Width (px)', min: 1, max: 8000, value: docWidth }) + fieldHtml({ type: 'number', key: 'h', label: 'Height (px)', min: 1, max: 8000, value: docHeight }) +
    fieldHtml({ type: 'select', key: 'a', label: 'Anchor', value: 'c', options: [['tl', 'Top left'], ['t', 'Top'], ['tr', 'Top right'], ['l', 'Left'], ['c', 'Center'], ['r', 'Right'], ['bl', 'Bottom left'], ['b', 'Bottom'], ['br', 'Bottom right']] }),
    () => { resizeCanvas(parseFloat(extEl('ep-w').value), parseFloat(extEl('ep-h').value), extEl('ep-a').value); return true; });
}
function openFeatherDialog() { if (!activeSelection) { alert('Make a selection first.'); return; } extDialog('Feather Selection', fieldHtml(ftl('r', 'Radius (px)', 1, 100, 10)), () => { featherSelection(parseFloat(extEl('ep-r').value)); return true; }); }
function openModifyDialog(grow) { if (!activeSelection) { alert('Make a selection first.'); return; } extDialog(grow ? 'Expand Selection' : 'Contract Selection', fieldHtml(ftl('n', 'By (px)', 1, 100, 5)), () => { modifySelection((grow ? 1 : -1) * parseFloat(extEl('ep-n').value)); return true; }); }
function openStrokeDialog() { extDialog('Stroke Selection', fieldHtml(ftl('w', 'Width (px)', 1, 60, 4)), () => { strokeSelection(parseFloat(extEl('ep-w').value)); return true; }); }

function newDocument() {
  extDialog('New Document', fieldHtml({ type: 'number', key: 'w', label: 'Width (px)', min: 1, max: 8000, value: 800 }) + fieldHtml({ type: 'number', key: 'h', label: 'Height (px)', min: 1, max: 8000, value: 600 }) + fieldHtml({ type: 'select', key: 'bg', label: 'Background', value: 'white', options: [['white', 'White'], ['bg', 'Background color'], ['transparent', 'Transparent']] }),
    () => {
      docWidth = Math.max(1, Math.min(8000, parseInt(extEl('ep-w').value, 10) || 800)); docHeight = Math.max(1, Math.min(8000, parseInt(extEl('ep-h').value, 10) || 600));
      const mode = extEl('ep-bg').value;
      ['canvas-main', 'canvas-overlay'].forEach((id) => { const cv = extEl(id); cv.width = docWidth; cv.height = docHeight; });
      const c = newCanvas(), cx = c.getContext('2d');
      if (mode !== 'transparent') { cx.fillStyle = mode === 'bg' ? bgColor : '#ffffff'; cx.fillRect(0, 0, docWidth, docHeight); }
      layers = [{ name: 'Background', visible: true, opacity: 1, blendMode: 'normal', canvas: c, ctx: cx }];
      activeLayerIndex = 0; activeSelection = null; historyStack = []; historyIndex = -1;
      fitCanvasToViewport(); renderLayersList(); compositeCanvas(); updateStatus(); pushHistory('New Document');
      return true;
    });
}

// ---------- export ----------
function exportAs(type, ext, quality) {
  const src = extEl('canvas-main');
  const c = newCanvas();
  const cx = c.getContext('2d');
  if (type === 'image/jpeg') { cx.fillStyle = '#fff'; cx.fillRect(0, 0, docWidth, docHeight); }
  cx.drawImage(src, 0, 0);
  c.toBlob((b) => downloadBlob(b, 'MelDraw-Export.' + ext), type, quality);
}
function exportJpeg() { exportAs('image/jpeg', 'jpg', 0.92); }
function exportWebp() { exportAs('image/webp', 'webp', 0.92); }

const baseSavePsd = savePsd;
savePsd = function () {
  const saved = layers.map((l) => ({ l, canvas: l.canvas, ctx: l.ctx }));
  layers.forEach((l) => { if ((l.mask && !l.maskOff) || styleActive(l)) { l.canvas = layerRenderSource(l); l.ctx = l.canvas.getContext('2d'); } });
  try { baseSavePsd(); } finally { saved.forEach((s) => { s.l.canvas = s.canvas; s.l.ctx = s.ctx; }); }
};

// ---------- text / option bar wiring ----------
function setHardness(v) { brushHardness = parseInt(v, 10) || 100; const e = extEl('lbl-hardness'); if (e) e.textContent = brushHardness + '%'; }
function setShapeMode(v) { shapeMode = v; }
function setGradType(v) { gradType = v; }
function setGradMode(v) { gradMode = v; }
function setTextFont(v) { textFont = v; }
function setTextStyle(kind, on) { if (kind === 'bold') textBold = on; else textItalic = on; }

// ---------- global shortcuts ----------
window.addEventListener('keydown', (e) => {
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  const eat = (fn) => { e.preventDefault(); e.stopImmediatePropagation(); fn(); };
  if (mod && k === 'a') return eat(selectAll);
  if (mod && e.shiftKey && k === 'i') return eat(invertSelection);
  if (mod && k === 'x') return eat(cutSelection);
  if (mod && k === 'j') return eat(() => layerViaCopy(e.shiftKey));
  if (mod && k === 'l') return eat(() => filterDialog('levels'));
  if (mod && (k === '=' || k === '+')) return eat(zoomIn);
  if (mod && k === '-') return eat(zoomOut);
  if (mod && k === '0') return eat(zoomFit);
  if (mod && k === '1') return eat(zoom100);
  if (e.altKey && k === 'backspace') return eat(fillForeground);
  if (mod && k === 'backspace') return eat(fillBackground);
  if (mod || e.altKey) return;
  const tools = { l: 'lasso', w: 'wand', c: 'crop', s: 'stamp', r: 'blur', o: 'dodge', h: 'hand', z: 'zoom', p: 'pencil', i: 'eyedropper' };
  if (tools[k]) return eat(() => setTool(tools[k]));
  if (k === 'u') return eat(() => { const order = ['rect', 'rrect', 'oval', 'line']; setTool(order[(order.indexOf(currentTool) + 1) % order.length]); });
  if (k === 'd') return eat(() => { setFgColor('#000000'); setBgColor('#ffffff'); });
}, true);

window.addEventListener('DOMContentLoaded', () => {
  const vp = extEl('ps-viewport');
  if (vp) vp.addEventListener('wheel', (e) => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
  window.addEventListener('resize', () => { if (!viewZoom) fitCanvasToViewport(); });
  extSetTool(currentTool);
});
