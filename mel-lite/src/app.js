// MelLite Studio Client Application Engine - non-destructive photo library + develop module
const { MelLiteFilterEngine } = require('./filters');
const { MelRawImportEngine } = require('./raw');

const PROXY_EDGE = 1400;
const THUMB_EDGE = 160;

const SLIDERS = [
  { group: 'ml-basic', key: 'temperature', label: 'Temp', min: -100, max: 100, step: 1 },
  { group: 'ml-basic', key: 'tint', label: 'Tint', min: -100, max: 100, step: 1 },
  { group: 'ml-basic', key: 'exposure', label: 'Exposure', min: -5, max: 5, step: 0.05 },
  { group: 'ml-basic', key: 'contrast', label: 'Contrast', min: -100, max: 100, step: 1 },
  { group: 'ml-basic', key: 'highlights', label: 'Highlights', min: -100, max: 100, step: 1 },
  { group: 'ml-basic', key: 'shadows', label: 'Shadows', min: -100, max: 100, step: 1 },
  { group: 'ml-basic', key: 'brightness', label: 'Brightness', min: -100, max: 100, step: 1 },
  { group: 'ml-presence', key: 'vibrance', label: 'Vibrance', min: -100, max: 100, step: 1 },
  { group: 'ml-presence', key: 'saturation', label: 'Saturation', min: -100, max: 100, step: 1 },
  { group: 'ml-detail', key: 'sharpen', label: 'Sharpen', min: 0, max: 100, step: 1 },
  { group: 'ml-detail', key: 'blur', label: 'Blur', min: 0, max: 10, step: 1 },
  { group: 'ml-effects', key: 'vignette', label: 'Vignette', min: 0, max: 100, step: 1 },
  { group: 'ml-effects', key: 'grain', label: 'Grain', min: 0, max: 100, step: 1 },
  { group: 'ml-effects', key: 'pixelate', label: 'Pixelate', min: 1, max: 16, step: 1 }
];

const PRESETS = [
  { name: 'Auto tone', auto: true },
  { name: 'Vivid', adj: { contrast: 18, vibrance: 40, saturation: 15, shadows: 10 } },
  { name: 'Matte fade', adj: { contrast: -15, shadows: 35, highlights: -20, saturation: -10, vignette: 10 } },
  { name: 'Warm sunset', adj: { temperature: 45, tint: 8, exposure: 0.1, vibrance: 20, contrast: 8 } },
  { name: 'Cool shade', adj: { temperature: -40, tint: -5, contrast: 6, saturation: -5 } },
  { name: 'B&W', adj: { saturation: -100, contrast: 14 } },
  { name: 'B&W high contrast', adj: { saturation: -100, contrast: 45, shadows: -15, highlights: 15 } },
  { name: 'Vintage film', adj: { temperature: 20, contrast: -10, saturation: -20, vignette: 30, grain: 25, shadows: 20 } },
  { name: 'Soft glow', adj: { exposure: 0.25, contrast: -20, highlights: -30, blur: 1, vibrance: 10 } },
  { name: 'Crisp detail', adj: { sharpen: 55, contrast: 12, shadows: 12 } }
];

const defaultAdj = () => ({ temperature: 0, tint: 0, exposure: 0, contrast: 0, highlights: 0, shadows: 0, brightness: 0, vibrance: 0, saturation: 0, sharpen: 0, blur: 0, vignette: 0, grain: 0, pixelate: 1, rotate: 0, redEye: false, border: { width: 0, color: '#ffffff' } });

let photos = [];
let current = null;
let moduleName = 'library';
let tool = 'view';
let zoom = 'fit';
let beforeMode = false;
let renderQueued = false;
let dragStart = null;
let seq = 0;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const canvas = $('ml-canvas');
const ctx = canvas.getContext('2d');

// ---------- engine glue ----------
function hexToRgba(hex) {
  const h = String(hex || '#ffffff').replace('#', '');
  return { r: parseInt(h.slice(0, 2), 16) || 0, g: parseInt(h.slice(2, 4), 16) || 0, b: parseInt(h.slice(4, 6), 16) || 0, a: 255 };
}

function toneKeys(a) {
  return {
    temperature: a.temperature, tint: a.tint, exposure: a.exposure, contrast: a.contrast * 2.55, brightness: a.brightness,
    highlights: a.highlights, shadows: a.shadows, vibrance: a.vibrance, saturation: 1 + a.saturation / 100
  };
}

function finishKeys(photo, w, h, opts) {
  const a = photo.adj;
  const keys = { sharpen: a.sharpen / 40, blur: a.blur, pixelate: a.pixelate, vignette: a.vignette / 100, grain: a.grain / 400, redEye: a.redEye };
  if (!opts.noGeometry) {
    if (photo.crop) keys.crop = { x: Math.round(photo.crop.x * w), y: Math.round(photo.crop.y * h), width: Math.max(1, Math.round(photo.crop.w * w)), height: Math.max(1, Math.round(photo.crop.h * h)) };
    if (a.rotate) keys.rotate = a.rotate;
    if (a.border && a.border.width > 0) keys.border = { width: Math.round(a.border.width * Math.max(w, h) / 1000) || 1, color: hexToRgba(a.border.color) };
  }
  return keys;
}

// Full pipeline on `src` (proxy or original). opts.noGeometry skips crop/rotate/border (used by the crop & local tools).
function processPhoto(photo, src, opts = {}) {
  const E = MelLiteFilterEngine;
  const tone = toneKeys(photo.adj);
  const geom = finishKeys(photo, src.width, src.height, opts);
  if (!photo.local) return E.apply(src, Object.assign({}, tone, geom));
  let out = E.apply(src, tone);
  const r = photo.local.rect;
  const region = { x: Math.round(r.x * out.width), y: Math.round(r.y * out.height), width: Math.max(1, Math.round(r.w * out.width)), height: Math.max(1, Math.round(r.h * out.height)) };
  out = E.applyLocalAdjustments(out, region, { exposure: photo.local.exposure, contrast: photo.local.contrast * 2.55, saturation: 1 + photo.local.saturation / 100 });
  return E.apply(out, geom);
}

// ---------- photo loading ----------
function drawToImageData(img, maxEdge) {
  const scale = maxEdge ? Math.min(1, maxEdge / Math.max(img.width, img.height)) : 1;
  const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d');
  cx.drawImage(img, 0, 0, w, h);
  const d = cx.getImageData(0, 0, w, h);
  return { width: w, height: h, data: d.data };
}

function makePhoto(name, original, src) {
  const scale = Math.min(1, PROXY_EDGE / Math.max(original.width, original.height));
  let proxy = original;
  if (scale < 1) {
    const c = document.createElement('canvas');
    c.width = original.width; c.height = original.height;
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(original.data), original.width, original.height), 0, 0);
    proxy = drawToImageData(c, PROXY_EDGE);
  }
  const thumb = scale < 1 || Math.max(proxy.width, proxy.height) > THUMB_EDGE * 2 ? shrink(proxy, THUMB_EDGE * 2) : proxy;
  const p = { id: 'photo-' + (++seq), name, src: src || null, original, proxy, thumbSrc: thumb, adj: defaultAdj(), crop: null, local: null, rating: 0, flag: 0, history: [], hIndex: -1 };
  commit(p, 'Import');
  return p;
}

function shrink(img, maxEdge) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return drawToImageData(c, maxEdge);
}

function handleImageFile(event) {
  const files = Array.from(event.target.files || []);
  let pending = files.length;
  files.forEach((file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        photos.push(makePhoto(file.name, drawToImageData(img), e.target.result));
        if (!current) current = photos[photos.length - 1];
        if (--pending <= 0) { refreshAll(); }
      };
      img.onerror = () => { if (--pending <= 0) refreshAll(); };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
  event.target.value = '';
}

async function importRawDng(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const buf = new Uint8Array(await file.arrayBuffer());
    const raw = MelRawImportEngine.parseDng(buf);
    const rgba = MelRawImportEngine.toRGBA(raw);
    const original = { width: rgba.width, height: rgba.height, data: new Uint8ClampedArray(rgba.data) };
    // keep the decoded pixels in the catalog as a PNG
    const c = document.createElement('canvas');
    c.width = original.width; c.height = original.height;
    c.getContext('2d').putImageData(new ImageData(original.data, original.width, original.height), 0, 0);
    const p = makePhoto(file.name, original, c.toDataURL('image/png'));
    photos.push(p);
    current = p;
    refreshAll();
  } catch (err) {
    alert('Failed to import RAW: ' + err.message);
  }
  event.target.value = '';
}

function triggerOpen() { $('ml-file-input').click(); }

// ---------- history ----------
function snapshot(p) {
  return JSON.stringify({ adj: p.adj, crop: p.crop, local: p.local });
}

function commit(p, label) {
  const snap = snapshot(p);
  if (p.hIndex >= 0 && p.history[p.hIndex].snap === snap) return;
  p.history = p.history.slice(0, p.hIndex + 1);
  p.history.push({ label, snap });
  if (p.history.length > 60) p.history.shift();
  p.hIndex = p.history.length - 1;
}

function restore(p, index) {
  if (index < 0 || index >= p.history.length) return;
  const s = JSON.parse(p.history[index].snap);
  p.adj = Object.assign(defaultAdj(), s.adj);
  p.crop = s.crop;
  p.local = s.local;
  p.hIndex = index;
  syncControls();
  scheduleRender();
  renderHistory();
}

function undoEdit() { if (current && current.hIndex > 0) restore(current, current.hIndex - 1); }
function redoEdit() { if (current && current.hIndex < current.history.length - 1) restore(current, current.hIndex + 1); }

// ---------- controls ----------
function buildSliders() {
  SLIDERS.forEach((s) => {
    const host = $(s.group);
    const row = document.createElement('div');
    row.className = 'ml-slider';
    row.innerHTML = '<label for="ml-s-' + s.key + '">' + s.label + '</label><input type="range" id="ml-s-' + s.key + '" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '" value="' + (s.key === 'pixelate' ? 1 : 0) + '"><output id="ml-o-' + s.key + '">0</output>';
    host.appendChild(row);
    const input = row.querySelector('input');
    input.addEventListener('input', () => { if (!current) return; current.adj[s.key] = parseFloat(input.value); $('ml-o-' + s.key).textContent = fmt(s, input.value); scheduleRender(); });
    input.addEventListener('change', () => { if (current) { commit(current, s.label); renderHistory(); } });
    input.addEventListener('dblclick', () => { if (!current) return; input.value = s.key === 'pixelate' ? 1 : 0; input.dispatchEvent(new Event('input')); input.dispatchEvent(new Event('change')); });
  });
}

function fmt(s, v) {
  const n = parseFloat(v);
  return s.key === 'exposure' ? (n > 0 ? '+' : '') + n.toFixed(2) : String(Math.round(n));
}

function syncControls() {
  const a = current ? current.adj : defaultAdj();
  SLIDERS.forEach((s) => { $('ml-s-' + s.key).value = a[s.key]; $('ml-o-' + s.key).textContent = fmt(s, a[s.key]); });
  $('ml-rotate').value = a.rotate;
  $('ml-redeye').checked = !!a.redEye;
  $('ml-border-w').value = a.border.width;
  $('ml-border-c').value = a.border.color;
  const lp = $('ml-local-panel');
  if (lp) lp.style.display = current && current.local ? '' : 'none';
  if (current && current.local) {
    ['exposure', 'contrast', 'saturation'].forEach((k) => { $('ml-l-' + k).value = current.local[k]; $('ml-lo-' + k).textContent = current.local[k]; });
  }
}

function updateRotate(val) { if (!current) return; current.adj.rotate = parseInt(val, 10) || 0; commit(current, 'Rotate ' + current.adj.rotate + '°'); scheduleRender(); renderHistory(); }
function updateRedEye(on) { if (!current) return; current.adj.redEye = !!on; commit(current, on ? 'Red-eye on' : 'Red-eye off'); scheduleRender(); renderHistory(); }
function updateBorder() {
  if (!current) return;
  current.adj.border = { width: Math.max(0, parseInt($('ml-border-w').value, 10) || 0), color: $('ml-border-c').value };
  commit(current, 'Border');
  scheduleRender();
  renderHistory();
}

function resetCrop() { if (!current) return; current.crop = null; commit(current, 'Reset crop'); scheduleRender(); renderHistory(); }
function resetAdjustments() {
  if (!current) return;
  current.adj = defaultAdj(); current.crop = null; current.local = null;
  commit(current, 'Reset all');
  syncControls(); scheduleRender(); renderHistory();
}
// "Apply" is a no-op in a non-destructive workflow; kept for the menu entries that call it
function applyAdjustments() { if (current) { commit(current, 'Apply'); renderHistory(); scheduleRender(); } }
function previewAdjustments() { scheduleRender(); }

function autoTone() {
  if (!current) return;
  const r = MelLiteFilterEngine.autoTone(current.proxy);
  current.adj.exposure = r.exposure;
  current.adj.contrast = r.contrast;
  commit(current, 'Auto tone');
  syncControls(); scheduleRender(); renderHistory();
}

function applyPreset(i) {
  if (!current) return;
  const p = PRESETS[i];
  if (p.auto) { autoTone(); return; }
  const keepRot = current.adj.rotate, keepBorder = current.adj.border, keepEye = current.adj.redEye;
  current.adj = Object.assign(defaultAdj(), p.adj, { rotate: keepRot, border: keepBorder, redEye: keepEye });
  commit(current, 'Preset: ' + p.name);
  syncControls(); scheduleRender(); renderHistory();
}

// ---------- tools ----------
function setTool(t) {
  tool = t;
  ['view', 'crop', 'local'].forEach((n) => $('ml-tool-' + n).classList.toggle('ml-on', n === t));
  $('ml-canvas').style.cursor = t === 'view' ? 'default' : 'crosshair';
  if (t !== 'crop' && t !== 'local') $('ml-crop-box').style.display = 'none';
  scheduleRender();
}

function setZoom(v) { zoom = v; $('ml-stage').classList.toggle('ml-zoomed', v !== 'fit'); scheduleRender(); }
function showBefore(on) { beforeMode = on; scheduleRender(); }

function canvasRel(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: Math.max(0, Math.min(1, (ev.clientX - r.left) / Math.max(1, r.width))), y: Math.max(0, Math.min(1, (ev.clientY - r.top) / Math.max(1, r.height))) };
}

function updateDragBox(a, b) {
  const r = canvas.getBoundingClientRect();
  const wrap = $('ml-canvas-wrap').getBoundingClientRect();
  const box = $('ml-crop-box');
  box.style.display = '';
  box.style.left = (r.left - wrap.left + Math.min(a.x, b.x) * r.width) + 'px';
  box.style.top = (r.top - wrap.top + Math.min(a.y, b.y) * r.height) + 'px';
  box.style.width = (Math.abs(b.x - a.x) * r.width) + 'px';
  box.style.height = (Math.abs(b.y - a.y) * r.height) + 'px';
}

function bindCanvas() {
  canvas.addEventListener('mousedown', (ev) => {
    if (!current || (tool !== 'crop' && tool !== 'local')) return;
    dragStart = canvasRel(ev);
    updateDragBox(dragStart, dragStart);
    ev.preventDefault();
  });
  window.addEventListener('mousemove', (ev) => {
    if (!dragStart) return;
    let p = canvasRel(ev);
    if (ev.shiftKey && tool === 'crop') { const s = Math.max(Math.abs(p.x - dragStart.x), Math.abs(p.y - dragStart.y)); p = { x: dragStart.x + Math.sign(p.x - dragStart.x || 1) * s, y: dragStart.y + Math.sign(p.y - dragStart.y || 1) * s }; }
    updateDragBox(dragStart, p);
    dragStart.cur = p;
  });
  window.addEventListener('mouseup', () => {
    if (!dragStart || !current) { dragStart = null; return; }
    const a = dragStart, b = a.cur || a;
    dragStart = null;
    const rect = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
    if (rect.w < 0.02 || rect.h < 0.02) { $('ml-crop-box').style.display = 'none'; return; }
    if (tool === 'crop') { current.crop = rect; commit(current, 'Crop'); }
    else { current.local = Object.assign({ exposure: 0, contrast: 0, saturation: 0 }, current.local || {}, { rect }); commit(current, 'Local region'); syncControls(); }
    renderHistory();
    scheduleRender();
  });
}

// ---------- rendering ----------
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; renderDevelop(); });
}

function drawImageData(cv, img) {
  cv.width = img.width; cv.height = img.height;
  cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
}

function renderDevelop() {
  if (moduleName !== 'develop') return;
  if (!current) {
    canvas.width = 640; canvas.height = 400;
    ctx.fillStyle = '#222'; ctx.fillRect(0, 0, 640, 400);
    ctx.fillStyle = '#777'; ctx.font = '16px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Import photos to start developing', 320, 200);
    drawHistogram(null); updateMeta();
    return;
  }
  const editingGeometry = tool === 'crop' || tool === 'local';
  let out;
  if (beforeMode) out = current.proxy;
  else if (editingGeometry) {
    // show the full frame while the crop / local tools are active
    const saved = { crop: current.crop, rotate: current.adj.rotate };
    current.crop = null; current.adj.rotate = 0;
    out = processPhoto(current, current.proxy, { noGeometry: true });
    current.crop = saved.crop; current.adj.rotate = saved.rotate;
  } else out = processPhoto(current, current.proxy);
  drawImageData(canvas, out);
  if (zoom === 'fit') { canvas.style.width = ''; canvas.style.height = ''; }
  else {
    const z = parseFloat(zoom);
    const s = out.width / (current.proxy.width * (current.crop && !editingGeometry ? current.crop.w : 1)) ; // proxy px per source px of displayed area
    const factor = (current.original.width / current.proxy.width) * z;
    canvas.style.width = (out.width * factor) + 'px';
    canvas.style.height = (out.height * factor) + 'px';
    void s;
  }
  drawHistogram(out);
  drawNavigator(out);
  updateMeta();
}

function drawHistogram(img) {
  const cv = $('ml-histogram');
  const c = cv.getContext('2d');
  c.clearRect(0, 0, cv.width, cv.height);
  c.fillStyle = '#111'; c.fillRect(0, 0, cv.width, cv.height);
  if (!img) return;
  const h = MelLiteFilterEngine.histogram(img);
  let max = 1;
  for (const k of ['r', 'g', 'b']) for (let i = 2; i < 254; i++) max = Math.max(max, h[k][i]);
  c.globalCompositeOperation = 'lighter';
  [['r', 'rgba(220,40,40,0.85)'], ['g', 'rgba(40,200,60,0.85)'], ['b', 'rgba(60,90,230,0.85)']].forEach(([k, col]) => {
    c.fillStyle = col;
    for (let i = 0; i < 256; i++) {
      const bh = Math.min(1, h[k][i] / max) * (cv.height - 4);
      c.fillRect(i * (cv.width / 256), cv.height - bh, Math.max(1, cv.width / 256), bh);
    }
  });
  c.globalCompositeOperation = 'source-over';
}

function drawNavigator(img) {
  const cv = $('ml-nav');
  const c = cv.getContext('2d');
  c.fillStyle = '#111'; c.fillRect(0, 0, cv.width, cv.height);
  if (!img) return;
  const t = document.createElement('canvas');
  drawImageData(t, img);
  const s = Math.min(cv.width / img.width, cv.height / img.height);
  const w = img.width * s, h = img.height * s;
  c.drawImage(t, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
}

function updateMeta() {
  const el = $('ml-meta');
  const st = $('ml-status');
  if (!current) { el.textContent = 'No photo selected'; st.textContent = 'MelLite | No image open'; return; }
  el.textContent = current.name + ' · ' + current.original.width + ' × ' + current.original.height + ' px';
  st.textContent = 'MelLite | ' + current.original.width + 'x' + current.original.height + ' | ' + photos.length + ' photo(s)';
}

function renderHistory() {
  const host = $('ml-history');
  if (!current) { host.innerHTML = '<div class="ml-item">—</div>'; return; }
  host.innerHTML = current.history.map((h, i) => '<div class="ml-item' + (i === current.hIndex ? ' ml-on' : '') + '" data-i="' + i + '">' + esc(h.label) + '</div>').join('');
}

function renderPresets() {
  $('ml-presets').innerHTML = PRESETS.map((p, i) => '<div class="ml-item" data-i="' + i + '">' + esc(p.name) + '</div>').join('');
}

// ---------- library / filmstrip ----------
function thumbCanvas(photo) {
  const out = processPhoto(photo, photo.thumbSrc);
  const c = document.createElement('canvas');
  drawImageData(c, out);
  return c;
}

function starText(n) { return n ? '★'.repeat(n) + '☆'.repeat(5 - n) : ''; }

function renderLibrary() {
  const grid = $('ml-grid');
  if (!photos.length) { grid.innerHTML = '<div class="ml-empty">No photos yet.<br>Use <b>Import Photos…</b> to add images, or Import RAW for DNG files.</div>'; grid.style.display = ''; return; }
  grid.innerHTML = '';
  photos.forEach((p) => {
    const cell = document.createElement('div');
    cell.className = 'ml-cell' + (p === current ? ' ml-sel' : '');
    cell.dataset.id = p.id;
    cell.title = p.name;
    cell.appendChild(thumbCanvas(p));
    const stars = document.createElement('div'); stars.className = 'ml-stars'; stars.textContent = starText(p.rating); cell.appendChild(stars);
    const flag = document.createElement('div'); flag.className = 'ml-flag'; flag.textContent = p.flag === 1 ? '⚑' : (p.flag === -1 ? '✖' : ''); cell.appendChild(flag);
    grid.appendChild(cell);
  });
}

function renderFilmstrip() {
  const host = $('ml-filmstrip');
  host.innerHTML = '';
  photos.forEach((p) => {
    const cell = document.createElement('div');
    cell.className = 'ml-film-cell' + (p === current ? ' ml-sel' : '');
    cell.dataset.id = p.id;
    cell.title = p.name;
    cell.appendChild(thumbCanvas(p));
    host.appendChild(cell);
  });
}

function selectPhoto(id) {
  const p = photos.find((x) => x.id === id);
  if (!p) return;
  current = p;
  syncControls();
  refreshAll();
}

function setModule(name) {
  moduleName = name;
  $('ml-mod-library').classList.toggle('ml-module-on', name === 'library');
  $('ml-mod-develop').classList.toggle('ml-module-on', name === 'develop');
  $('ml-grid').style.display = name === 'library' ? '' : 'none';
  $('ml-canvas-wrap').style.display = name === 'develop' ? '' : 'none';
  $('ml-toolbar').style.visibility = name === 'develop' ? 'visible' : 'hidden';
  refreshAll();
}

function refreshAll() {
  syncControls();
  if (moduleName === 'library') renderLibrary(); else renderFilmstrip();
  if (moduleName === 'develop') $('ml-filmstrip').style.display = ''; else { renderFilmstrip(); }
  renderHistory();
  scheduleRender();
  updateMeta();
}

function setRating(n) {
  if (!current) return;
  current.rating = current.rating === n ? 0 : n;
  if (moduleName === 'library') renderLibrary();
}

function bindUi() {
  $('ml-presets').addEventListener('click', (ev) => { const i = ev.target.closest('.ml-item'); if (i) applyPreset(Number(i.dataset.i)); });
  $('ml-history').addEventListener('click', (ev) => { const i = ev.target.closest('.ml-item[data-i]'); if (i && current) restore(current, Number(i.dataset.i)); });
  $('ml-grid').addEventListener('click', (ev) => { const c = ev.target.closest('.ml-cell'); if (c) { current = photos.find((p) => p.id === c.dataset.id); renderLibrary(); } });
  $('ml-grid').addEventListener('dblclick', (ev) => { const c = ev.target.closest('.ml-cell'); if (c) { current = photos.find((p) => p.id === c.dataset.id); setModule('develop'); } });
  $('ml-filmstrip').addEventListener('click', (ev) => { const c = ev.target.closest('.ml-film-cell'); if (c) { current = photos.find((p) => p.id === c.dataset.id); if (moduleName === 'library') renderLibrary(); else { renderFilmstrip(); syncControls(); renderHistory(); scheduleRender(); } } });
  ['exposure', 'contrast', 'saturation'].forEach((k) => {
    const el = $('ml-l-' + k);
    el.addEventListener('input', () => { if (!current || !current.local) return; current.local[k] = parseFloat(el.value); $('ml-lo-' + k).textContent = el.value; scheduleRender(); });
    el.addEventListener('change', () => { if (current && current.local) { commit(current, 'Local ' + k); renderHistory(); } });
  });
  document.addEventListener('keydown', (ev) => {
    const tag = ev.target && ev.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT') return;
    const k = ev.key.toLowerCase();
    if ((ev.ctrlKey || ev.metaKey) && k === 'z') { ev.preventDefault(); if (ev.shiftKey) redoEdit(); else undoEdit(); return; }
    if (/^[0-5]$/.test(ev.key)) { current && (current.rating = Number(ev.key), moduleName === 'library' && renderLibrary()); return; }
    if (k === 'p' && current) { current.flag = current.flag === 1 ? 0 : 1; if (moduleName === 'library') renderLibrary(); }
    else if (k === 'x' && current) { current.flag = current.flag === -1 ? 0 : -1; if (moduleName === 'library') renderLibrary(); }
    else if (k === 'd') setModule('develop');
    else if (k === 'g') setModule('library');
    else if (k === 'r') setTool('crop');
    else if (k === 'k') setTool('local');
    else if (k === 'v') setTool('view');
    else if (ev.key === '\\') showBefore(true);
  });
  document.addEventListener('keyup', (ev) => { if (ev.key === '\\') showBefore(false); });
}

function buildLocalPanel() {
  const host = document.createElement('div');
  host.className = 'ml-section';
  host.id = 'ml-local-panel';
  host.style.display = 'none';
  host.innerHTML = '<div class="ml-section-title">Local adjustment <button class="ml-mini" onclick="clearLocal()">Remove</button></div>' +
    ['exposure', 'contrast', 'saturation'].map((k) => '<div class="ml-slider"><label for="ml-l-' + k + '">' + k[0].toUpperCase() + k.slice(1) + '</label><input type="range" id="ml-l-' + k + '" min="' + (k === 'exposure' ? -3 : -100) + '" max="' + (k === 'exposure' ? 3 : 100) + '" step="' + (k === 'exposure' ? 0.05 : 1) + '" value="0"><output id="ml-lo-' + k + '">0</output></div>').join('');
  const panel = $('ml-panel');
  panel.insertBefore(host, panel.children[panel.children.length - 2]);
}

function clearLocal() { if (!current) return; current.local = null; commit(current, 'Remove local'); syncControls(); scheduleRender(); renderHistory(); }

// ---------- catalog / export ----------
function saveProject() {
  if (!photos.length) { alert('Import a photo first.'); return; }
  const payload = {
    app: 'mel-lite', version: 2,
    photos: photos.map((p) => ({ name: p.name, src: p.src, adj: p.adj, crop: p.crop, local: p.local, rating: p.rating, flag: p.flag }))
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'mel-lite-catalog.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function loadImageFromSrc(src) {
  return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('Could not decode a photo in the catalog')); img.src = src; });
}

async function loadProject(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    const payload = JSON.parse(await file.text());
    const loaded = [];
    if (Array.isArray(payload.photos)) {
      for (const e of payload.photos) {
        if (!e.src) continue;
        const img = await loadImageFromSrc(e.src);
        const p = makePhoto(e.name || 'photo', drawToImageData(img), e.src);
        p.adj = Object.assign(defaultAdj(), e.adj || {});
        p.crop = e.crop || null; p.local = e.local || null; p.rating = e.rating || 0; p.flag = e.flag || 0;
        p.history = []; p.hIndex = -1; commit(p, 'Open catalog');
        loaded.push(p);
      }
    } else if (payload.image && payload.image.data) {
      // version 1 single-image project
      const w = parseInt(payload.image.width, 10) || 0, h = parseInt(payload.image.height, 10) || 0;
      const data = new Uint8ClampedArray(w * h * 4);
      String(payload.image.data).split(',').forEach((v, i) => { if (i < data.length) data[i] = parseInt(v, 10) || 0; });
      loaded.push(makePhoto('imported project', { width: w, height: h, data }, null));
    } else throw new Error('Not a MelLite catalog');
    photos = loaded;
    current = photos[0] || null;
    refreshAll();
  } catch (err) {
    alert('Failed to load MelLite catalog: ' + (err && err.message ? err.message : err));
  }
}

function exportStandardImage() {
  if (!current) { alert('Import a photo first.'); return; }
  const format = $('ml-export-format').value || 'png';
  const out = processPhoto(current, current.original);
  const c = document.createElement('canvas');
  c.width = out.width; c.height = out.height;
  const cx = c.getContext('2d');
  if (format === 'jpeg') { cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, c.width, c.height); }
  cx.putImageData(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), 0, 0);
  c.toBlob((blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = (current.name.replace(/\.[^.]+$/, '') || 'mel-lite-export') + '-edit.' + (format === 'jpeg' ? 'jpg' : format);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/' + format, format === 'jpeg' ? 0.92 : undefined);
}

window.addEventListener('DOMContentLoaded', () => {
  buildSliders();
  buildLocalPanel();
  renderPresets();
  bindCanvas();
  bindUi();
  setTool('view');
  setModule('library');
});
