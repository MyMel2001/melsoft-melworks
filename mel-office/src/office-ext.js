// MelOffice feature layer: loaded after app.js. Replaces the early prototypes of the Excel grid, Word export,
// PowerPoint objects and PDF tools in app.js with the full implementations (global function names are preserved
// because main.js menus and the ribbon call them by name).
const MelFormula = require('./formula');
const { hexToRgb } = require('./pdf');

// ====================================================================== shared UI helpers
(function injectCss() {
  const css = `
  .mo-overlay{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:3000;display:flex;align-items:center;justify-content:center}
  .mo-dialog{background:#fff;border-radius:8px;box-shadow:0 20px 60px rgba(0,0,0,.4);min-width:340px;max-width:560px;max-height:85vh;overflow:auto;font:13px system-ui,sans-serif;color:#0f172a}
  .mo-dialog h3{margin:0;padding:12px 16px;font-size:14px;border-bottom:1px solid #e2e8f0;background:#f8fafc;border-radius:8px 8px 0 0}
  .mo-body{padding:12px 16px;display:grid;grid-template-columns:auto 1fr;gap:8px 12px;align-items:center}
  .mo-body label{color:#475569}.mo-body input[type=text],.mo-body input[type=number],.mo-body select,.mo-body textarea{width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font:inherit}
  .mo-body textarea{min-height:120px;grid-column:1/3}.mo-body .mo-note{grid-column:1/3;color:#64748b;font-size:12px;white-space:pre-wrap}
  .mo-actions{display:flex;justify-content:flex-end;gap:8px;padding:10px 16px;border-top:1px solid #e2e8f0}
  .mo-actions button{padding:5px 14px;border:1px solid #cbd5e1;border-radius:4px;background:#fff;cursor:pointer}.mo-actions button.primary{background:#2563eb;border-color:#2563eb;color:#fff}
  .mo-fnlist{grid-column:1/3;max-height:260px;overflow:auto;border:1px solid #e2e8f0;border-radius:4px}.mo-fnlist div{padding:3px 8px;cursor:pointer;font-family:ui-monospace,monospace;font-size:12px}.mo-fnlist div:hover{background:#dbeafe}
  .excel-grid td.row-num,.excel-grid th{cursor:default}.excel-grid td[contenteditable]{outline:none}.col-resizing{cursor:col-resize}
  .excel-grid th.col-sel,.excel-grid td.row-num.row-sel{background:#cbd5e1}
  .doc-hf{width:816px;margin:0 auto;padding:6px 96px;box-sizing:border-box;font-size:12px;color:#64748b;background:#fff;border-left:1px solid #e2e8f0;border-right:1px solid #e2e8f0}
  .slide-shape{position:absolute;box-sizing:border-box;cursor:move;z-index:5;display:flex;align-items:center;justify-content:center;text-align:center;overflow:hidden;user-select:none}
  .slide-shape.sel{outline:2px dashed #2563eb;outline-offset:2px}.slide-shape .rz{position:absolute;right:0;bottom:0;width:10px;height:10px;background:#2563eb;cursor:nwse-resize;display:none}.slide-shape.sel .rz{display:block}
  .slide-shape img{width:100%;height:100%;object-fit:fill;pointer-events:none}
  @keyframes mo-fade{from{opacity:0}to{opacity:1}}@keyframes mo-push{from{transform:translateX(100%)}to{transform:none}}@keyframes mo-wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0)}}@keyframes mo-zoom{from{transform:scale(.4);opacity:0}to{transform:none;opacity:1}}@keyframes mo-split{from{clip-path:inset(0 50% 0 50%)}to{clip-path:inset(0)}}@keyframes mo-cover{from{transform:translateY(100%)}to{transform:none}}
  .tr-fade{animation:mo-fade .6s}.tr-push{animation:mo-push .5s}.tr-wipe{animation:mo-wipe .6s}.tr-zoom{animation:mo-zoom .5s}.tr-split{animation:mo-split .6s}.tr-cover{animation:mo-cover .5s}
  .ribbon-group select.tool-select{max-width:130px}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
})();

// Modal form dialog (prompt() is unavailable in Electron). fields: [{id,label,type,value,options,note}] -> Promise<values|null>
function officeDialog({ title, fields = [], ok = 'OK', render, validate }) {
  return new Promise((resolve) => {
    const ov = document.createElement('div'); ov.className = 'mo-overlay';
    const dlg = document.createElement('div'); dlg.className = 'mo-dialog';
    let body = '';
    for (const f of fields) {
      const id = 'mo-f-' + f.id;
      if (f.type === 'note') { body += `<div class="mo-note">${f.note}</div>`; continue; }
      if (f.type === 'textarea') { body += `<label for="${id}" style="grid-column:1/3">${f.label || ''}</label><textarea id="${id}">${f.value || ''}</textarea>`; continue; }
      body += `<label for="${id}">${f.label || ''}</label>`;
      if (f.type === 'select') body += `<select id="${id}">${f.options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${String(v).replace(/"/g, '&quot;')}"${String(v) === String(f.value) ? ' selected' : ''}>${l}</option>`; }).join('')}</select>`;
      else if (f.type === 'checkbox') body += `<input type="checkbox" id="${id}"${f.value ? ' checked' : ''}>`;
      else if (f.type === 'file') body += `<input type="file" id="${id}"${f.accept ? ` accept="${f.accept}"` : ''}>`;
      else body += `<input type="${f.type || 'text'}" id="${id}" value="${String(f.value === undefined ? '' : f.value).replace(/"/g, '&quot;')}"${f.min !== undefined ? ` min="${f.min}"` : ''}${f.max !== undefined ? ` max="${f.max}"` : ''}${f.step ? ` step="${f.step}"` : ''}>`;
    }
    dlg.innerHTML = `<h3>${title}</h3><div class="mo-body">${body}</div><div class="mo-actions">${ok ? `<button class="primary" data-ok>${ok}</button>` : ''}<button data-cancel>${ok ? 'Cancel' : 'Close'}</button></div>`;
    ov.appendChild(dlg); document.body.appendChild(ov);
    const close = (v) => { ov.remove(); resolve(v); };
    const collect = () => {
      const out = {};
      for (const f of fields) { if (f.type === 'note') continue; const el = dlg.querySelector('#mo-f-' + f.id); out[f.id] = f.type === 'checkbox' ? el.checked : f.type === 'file' ? (el.files && el.files[0]) || null : f.type === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value; }
      return out;
    };
    const submit = () => { const v = collect(); const err = validate && validate(v); if (err) { alert(err); return; } close(v); };
    const okBtn = dlg.querySelector('[data-ok]'); if (okBtn) okBtn.onclick = submit;
    dlg.querySelector('[data-cancel]').onclick = () => close(null);
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(null); });
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(null); else if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && okBtn) { e.preventDefault(); submit(); } });
    if (render) render(dlg, close);
    const first = dlg.querySelector('input,select,textarea'); if (first) first.focus();
  });
}
const readFileAs = (file, mode) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); mode === 'dataurl' ? r.readAsDataURL(file) : mode === 'text' ? r.readAsText(file) : r.readAsArrayBuffer(file); });
const dataUrlToBuf = (u) => { const m = /^data:([^;]+);base64,(.*)$/.exec(u); return m ? { mime: m[1], data: Buffer.from(m[2], 'base64') } : null; };
const escHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let currentFileName = null;

// Ribbon injection: groups carry data-apps="word,excel" and follow the current app
function mkRibbonGroup(parentId, html, apps, id) {
  const parent = document.getElementById(parentId); if (!parent) return null;
  const g = document.createElement('div'); g.className = 'ribbon-group'; if (id) g.id = id;
  g.dataset.apps = apps.join(','); g.innerHTML = html; parent.insertBefore(g, parent.lastElementChild && parent.lastElementChild.id === 'noop' ? null : parent.querySelector('.ribbon-group[style*="border-right: none"]'));
  return g;
}
function mkRibbonTab(name, label, apps) {
  const tabs = document.querySelector('.ribbon-tabs');
  const t = document.createElement('div'); t.className = 'ribbon-tab'; t.id = 'tab-' + name; t.dataset.apps = apps.join(','); t.textContent = label;
  t.onclick = (e) => switchRibbonTab(name, e);
  tabs.insertBefore(t, document.getElementById('tab-review'));
  const c = document.createElement('div'); c.className = 'ribbon-content'; c.id = 'ribbon-' + name; c.style.display = 'none';
  document.querySelector('.ribbon').appendChild(c);
  return c;
}
function applyAppVisibility(app) {
  document.querySelectorAll('[data-apps]').forEach((el) => {
    if (el.classList.contains('ribbon-content')) return;
    const on = el.dataset.apps.split(',').includes(app);
    el.style.display = on ? (el.classList.contains('ribbon-tab') ? 'block' : 'inline-flex') : 'none';
  });
  const active = document.querySelector('.ribbon-tab.active');
  if (active && active.style.display === 'none') switchRibbonTab('home');
}
document.querySelectorAll('.ribbon-tab').forEach((t) => { if (!t.id) t.id = 'tab-' + t.textContent.trim().toLowerCase(); });
const _switchApp = switchApp;
switchApp = function (app) {
  _switchApp(app);
  applyAppVisibility(app);
  const mid = document.getElementById('status-mid'); if (mid && (app === 'pdf' || app === 'ppt')) mid.textContent = '';
  if (app === 'excel') recalcExcelGrid(); else if (app === 'word') handleWordInput();
};
const _switchRibbonTab = switchRibbonTab;
switchRibbonTab = function (name, event) {
  _switchRibbonTab(name, event);
  const c = document.getElementById('ribbon-' + name); if (c) c.style.display = 'flex';
  document.querySelectorAll('.ribbon-tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + name));
};

// ====================================================================== Excel
let XL_ROWS = 100, XL_COLS = 26;            // current grid size: grows on demand up to the worksheet limits
const XL_MAX_ROWS = 1048576, XL_MAX_COLS = 16384;
// Grow the DOM grid so rows x cols exist (never shrinks). Returns true when the grid was rebuilt.
function xlFit(rows, cols) {
  const nr = Math.min(XL_MAX_ROWS, Math.max(XL_ROWS, Math.ceil(rows / 50) * 50)), nc = Math.min(XL_MAX_COLS, Math.max(XL_COLS, Math.ceil(cols / 5) * 5));
  if (nr === XL_ROWS && nc === XL_COLS) return false;
  XL_ROWS = nr; XL_COLS = nc; initExcelGrid(); return true;
}
function xlGrow(rows, cols) { if (xlFit(rows, cols)) recalcExcelGrid(); }
let excelMeta = { Sheet1: {} };           // per-sheet: {colWidths, merges, freeze, hiddenRows, cf}
let xlComputed = {};                      // last evaluated raw values (coord -> value)
let xlEditing = null;                     // coord currently being edited
let xlClip = null;                        // internal copy buffer {cells:[[cell|null]], tsv, cut}
let xlUndo = [], xlRedo = [];
let xlDrag = null;

const xlMeta = () => (excelMeta[currentSheetName] = excelMeta[currentSheetName] || {});
const xlCells = () => (excelSheets[currentSheetName] = excelSheets[currentSheetName] || {});
const xlCol = (n) => MelFormula.numToCol(n);
const xlParse = (ref) => { const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(ref); return m ? { c: MelFormula.colToNum(m[1]), r: +m[2] } : null; };
const xlCoord = (c, r) => xlCol(c) + r;
function xlSel() { // normalised current selection rectangle
  const a = xlParse(rangeStart || selectedCell), b = xlParse(rangeEnd || selectedCell);
  if (!a) return { c1: 1, r1: 1, c2: 1, r2: 1 };
  return { c1: Math.min(a.c, b.c), r1: Math.min(a.r, b.r), c2: Math.max(a.c, b.c), r2: Math.max(a.r, b.r) };
}
function xlEach(sel, fn) { for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1; c <= sel.c2; c++) fn(xlCoord(c, r), c, r); }

function xlSnapshot() { return JSON.stringify({ s: excelSheets, m: excelMeta, cur: currentSheetName }); }
function excelPushUndo() { xlUndo.push(xlSnapshot()); if (xlUndo.length > 60) xlUndo.shift(); xlRedo = []; }
function excelUndo() { if (!xlUndo.length) return; xlRedo.push(xlSnapshot()); xlRestore(xlUndo.pop()); }
function excelRedo() { if (!xlRedo.length) return; xlUndo.push(xlSnapshot()); xlRestore(xlRedo.pop()); }
function xlRestore(js) { const o = JSON.parse(js); excelSheets = o.s; excelMeta = o.m; currentSheetName = excelSheets[o.cur] ? o.cur : Object.keys(excelSheets)[0]; renderSheetTabs(); recalcExcelGrid(); selectCell(selectedCell); }

// ---- formula reference transforms (copy/fill/insert/delete)
const REF_RE = /(?<![A-Za-z0-9_.])((?:'[^']+'|[A-Za-z_][\w.]*)!)?(\$?)([A-Z]{1,3})(\$?)(\d+)(?::(\$?)([A-Z]{1,3})(\$?)(\d+))?(?![\w(])/g;
function xlTransformFormula(formula, fn) {
  return String(formula).split(/("(?:[^"]|"")*")/).map((seg, i) => (i % 2 ? seg : seg.replace(REF_RE, (m, sh, a1, c1, a2, r1, a3, c2, a4, r2) => fn({ sheet: sh ? sh.slice(0, -1).replace(/^'|'$/g, '') : null, a1, c1, a2, r1: +r1, range: c2 !== undefined, a3, c2, a4, r2: r2 === undefined ? undefined : +r2, raw: m, prefix: sh || '' }) ))).join('');
}
function xlShiftFormula(formula, dr, dc) {
  return xlTransformFormula(formula, (t) => {
    const mv = (ab1, col, ab2, row) => { const c = ab1 ? MelFormula.colToNum(col) : MelFormula.colToNum(col) + dc, r = ab2 ? row : row + dr; return c < 1 || r < 1 ? null : { c, r }; };
    const p1 = mv(t.a1, t.c1, t.a2, t.r1); if (!p1) return '#REF!';
    let out = t.prefix + t.a1 + xlCol(p1.c) + t.a2 + p1.r;
    if (t.range) { const p2 = mv(t.a3, t.c2, t.a4, t.r2); if (!p2) return '#REF!'; out += ':' + t.a3 + xlCol(p2.c) + t.a4 + p2.r; }
    return out;
  });
}
// axis: 'row'|'col'; mode: 'ins'|'del'; k: 1-based index; n: count; rewrites every formula that points at `sheetName`
function xlAdjustRefs(sheetName, axis, mode, k, n) {
  const adj = (pos) => (mode === 'ins' ? (pos >= k ? pos + n : pos) : pos < k ? pos : pos < k + n ? null : pos - n);
  const adjEnd = (pos) => (mode === 'ins' ? (pos >= k ? pos + n : pos) : pos < k ? pos : pos < k + n ? k - 1 : pos - n);
  for (const [name, cells] of Object.entries(excelSheets)) {
    for (const cell of Object.values(cells)) {
      if (!cell.formula) continue;
      cell.formula = xlTransformFormula(cell.formula, (t) => {
        const target = t.sheet ? t.sheet.toLowerCase() === sheetName.toLowerCase() : name === sheetName;
        if (!target) return t.raw;
        const c1 = MelFormula.colToNum(t.c1);
        if (!t.range) { const v = adj(axis === 'row' ? t.r1 : c1); if (v === null) return '#REF!'; return t.prefix + t.a1 + xlCol(axis === 'col' ? v : c1) + t.a2 + (axis === 'row' ? v : t.r1); }
        const c2 = MelFormula.colToNum(t.c2);
        let a = axis === 'row' ? t.r1 : c1, b = axis === 'row' ? t.r2 : c2;
        if (a > b) [a, b] = [b, a];
        if (mode === 'del' && a >= k && b < k + n) return '#REF!';
        const na = mode === 'del' ? (a < k ? a : a < k + n ? k : a - n) : adj(a), nb = adjEnd(b);
        return t.prefix + t.a1 + xlCol(axis === 'col' ? na : c1) + t.a2 + (axis === 'row' ? na : t.r1) + ':' + t.a3 + xlCol(axis === 'col' ? nb : c2) + t.a4 + (axis === 'row' ? nb : t.r2);
      });
    }
  }
}

// ---- data model helpers
const XL_NUM = /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i;
function xlParseInput(text) {
  const t = String(text);
  if (t.startsWith('=') && t.length > 1) return { value: '', formula: t };
  if (t.startsWith("'")) return { value: t.slice(1), formula: '', asText: true };
  if (XL_NUM.test(t)) return { value: Number(t), formula: '' };
  if (/^\s*[-+]?\d+(\.\d+)?%\s*$/.test(t)) return { value: parseFloat(t) / 100, formula: '', fmt: '0%' };
  if (/^(true|false)$/i.test(t.trim())) return { value: t.trim().toUpperCase() === 'TRUE', formula: '' };
  return { value: t, formula: '' };
}
const XL_STYLE = ['bold', 'italic', 'underline', 'strike', 'color', 'fill', 'align', 'valign', 'wrap', 'fmt', 'border', 'size', 'font'];
function xlSetContent(coord, text) {
  const cells = xlCells(), prev = cells[coord] || {};
  if (text === '' || text == null) { if (XL_STYLE.some((k) => prev[k])) { cells[coord] = Object.assign({}, prev, { value: '', formula: '' }); delete cells[coord].asText; } else delete cells[coord]; return; }
  const parsed = xlParseInput(text), next = Object.assign({}, prev);
  delete next.asText; Object.assign(next, parsed);
  if (parsed.fmt && prev.fmt) next.fmt = prev.fmt;
  cells[coord] = next;
}
function xlWorkbook() {
  const wb = new XlsxSpreadsheet({ sheets: Object.keys(excelSheets).map((n) => ({ name: n, cells: excelSheets[n], colWidths: (excelMeta[n] || {}).colWidths, merges: (excelMeta[n] || {}).merges, freeze: (excelMeta[n] || {}).freeze, cf: (excelMeta[n] || {}).cf, hiddenRows: (excelMeta[n] || {}).hiddenRows, filter: (excelMeta[n] || {}).filter })) });
  wb.current = Math.max(0, Object.keys(excelSheets).indexOf(currentSheetName));
  return wb;
}
function evaluateFormulaBrowser(expr) { return xlWorkbook().evaluateFormula(String(expr)); }
function getCellValueBrowser(coord) { return xlWorkbook().getCellValue(coord); }

// ---- rendering
const xlColPx = (w) => Math.round(w * 7 + 5);
function xlCompare(op, v, rule) { const n = Number(rule.value), x = Number(v); const num = Number.isFinite(n) && Number.isFinite(x) && v !== ''; switch (op) { case '>': return num && x > n; case '<': return num && x < n; case '>=': return num && x >= n; case '<=': return num && x <= n; case '=': return num ? x === n : String(v) === String(rule.value); case 'contains': return String(v).toLowerCase().includes(String(rule.value).toLowerCase()); case 'between': return num && x >= n && x <= Number(rule.value2); default: return false; } }
function recalcExcelGrid() {
  { let mr = 1, mc = 1; for (const k of Object.keys(xlCells())) { const p = xlParse(k); if (p) { if (p.r > mr) mr = p.r; if (p.c > mc) mc = p.c; } } const sp = xlParse(selectedCell) || { r: 1, c: 1 }; xlFit(Math.max(mr, sp.r) + 20, Math.max(mc, sp.c) + 5); }
  const cells = xlCells(), meta = xlMeta(), wb = xlWorkbook(), sheet = wb.sheets[wb.current];
  xlComputed = {};
  const hidden = new Set(meta.hiddenRows || []);
  const covered = new Set(); const anchors = {};
  (meta.merges || []).forEach((m) => { const [a, b] = m.split(':'), pa = xlParse(a), pb = xlParse(b || a); if (!pa || !pb) return; anchors[a] = { cs: pb.c - pa.c + 1, rs: pb.r - pa.r + 1 }; for (let r = pa.r; r <= pb.r; r++) for (let c = pa.c; c <= pb.c; c++) if (r !== pa.r || c !== pa.c) covered.add(xlCoord(c, r)); });
  for (let r = 1; r <= XL_ROWS; r++) {
    const tr = document.getElementById('row-' + r); if (tr) tr.style.display = hidden.has(r) ? 'none' : '';
    for (let c = 1; c <= XL_COLS; c++) {
      const coord = xlCoord(c, r), td = document.getElementById('cell-' + coord); if (!td) continue;
      const cell = cells[coord];
      if (xlEditing === coord) continue;
      td.style.cssText = ''; td.className = td.className.replace(/\b(selected|range-selected)\b/g, '').trim();
      td.colSpan = anchors[coord] ? anchors[coord].cs : 1; td.rowSpan = anchors[coord] ? anchors[coord].rs : 1;
      td.style.display = covered.has(coord) ? 'none' : '';
      if (!cell) { td.textContent = ''; continue; }
      let v = wb.cellValueIn(sheet, coord, new Set());
      xlComputed[coord] = v;
      let text = MelFormula.isErr(v) ? v.code : (typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : MelFormula.formatValue(v, cell.fmt));
      td.textContent = text;
      const st = td.style;
      if (cell.bold) st.fontWeight = '700'; if (cell.italic) st.fontStyle = 'italic';
      st.textDecoration = [cell.underline ? 'underline' : '', cell.strike ? 'line-through' : ''].filter(Boolean).join(' ');
      if (cell.color) st.color = cell.color; if (cell.fill) st.backgroundColor = cell.fill;
      st.textAlign = cell.align || (MelFormula.isErr(v) ? 'center' : typeof v === 'number' ? 'right' : typeof v === 'boolean' ? 'center' : 'left');
      if (cell.valign) st.verticalAlign = cell.valign === 'center' ? 'middle' : cell.valign;
      if (cell.wrap) { st.whiteSpace = 'normal'; }
      if (cell.size) st.fontSize = cell.size + 'pt'; if (cell.font) st.fontFamily = cell.font;
      if (cell.border === 'all') st.border = '1px solid #111827'; else if (cell.border === 'outside') st.boxShadow = 'inset 0 0 0 1.5px #111827';
      for (const rule of meta.cf || []) { const sr = rule.range; const [ra, rb] = sr.split(':'), pa = xlParse(ra), pb = xlParse(rb || ra); if (pa && c >= pa.c && c <= pb.c && r >= pa.r && r <= pb.r && xlCompare(rule.op, v, rule)) { if (rule.fill) st.backgroundColor = rule.fill; if (rule.color) st.color = rule.color; } }
    }
  }
  xlApplyWidths(); xlApplyFreeze();
  highlightRange(rangeStart || selectedCell, rangeEnd || selectedCell, true);
  updateStatus();
}
function xlApplyWidths() {
  const widths = xlMeta().colWidths || {};
  for (let c = 1; c <= XL_COLS; c++) {
    const col = xlCol(c), px = widths[col] ? xlColPx(widths[col]) : 85;
    const th = document.getElementById('col-' + col); if (th) { th.style.width = th.style.minWidth = th.style.maxWidth = px + 'px'; }
    for (let r = 1; r <= XL_ROWS; r++) { const td = document.getElementById('cell-' + col + r); if (td) { td.style.minWidth = td.style.maxWidth = td.style.width = px + 'px'; } }
  }
}
function xlApplyFreeze() {
  const f = xlMeta().freeze || { rows: 0, cols: 0 };
  const table = document.getElementById('excel-table'); if (!table) return;
  const rowH = 22; let left = 45;
  const colLeft = {}; for (let c = 1; c <= XL_COLS; c++) { colLeft[c] = left; left += (document.getElementById('col-' + xlCol(c)) || { offsetWidth: 85 }).offsetWidth || 85; }
  for (let r = 1; r <= XL_ROWS; r++) for (let c = 1; c <= XL_COLS; c++) {
    const td = document.getElementById('cell-' + xlCoord(c, r)); if (!td) continue;
    const fr = r <= f.rows, fc = c <= f.cols;
    if (fr || fc) { td.style.position = 'sticky'; if (fr) td.style.top = 22 + (r - 1) * rowH + 'px'; if (fc) td.style.left = colLeft[c] + 'px'; td.style.zIndex = fr && fc ? 3 : 2; if (!td.style.backgroundColor) td.style.backgroundColor = '#fff'; }
  }
}
function highlightRange(start, end, silent) {
  const a = xlParse(start), b = xlParse(end); if (!a || !b) return;
  const sel = { c1: Math.min(a.c, b.c), r1: Math.min(a.r, b.r), c2: Math.max(a.c, b.c), r2: Math.max(a.r, b.r) };
  document.querySelectorAll('.excel-grid td.range-selected,.excel-grid td.selected').forEach((td) => td.classList.remove('range-selected', 'selected'));
  document.querySelectorAll('.excel-grid th.col-sel,.excel-grid td.row-sel').forEach((el) => el.classList.remove('col-sel', 'row-sel'));
  const multi = sel.c1 !== sel.c2 || sel.r1 !== sel.r2;
  xlEach(sel, (coord) => { const td = document.getElementById('cell-' + coord); if (td) td.classList.add(multi ? 'range-selected' : 'selected'); });
  const cur = document.getElementById('cell-' + selectedCell); if (cur) cur.classList.add('selected');
  const idBox = document.getElementById('selected-cell-id'); if (idBox) idBox.value = multi ? `${xlCoord(sel.c1, sel.r1)}:${xlCoord(sel.c2, sel.r2)}` : selectedCell;
  const fullCol = sel.r1 === 1 && sel.r2 === XL_ROWS, fullRow = sel.c1 === 1 && sel.c2 === XL_COLS;
  if (fullCol) for (let c = sel.c1; c <= sel.c2; c++) { const th = document.getElementById('col-' + xlCol(c)); if (th) th.classList.add('col-sel'); }
  if (fullRow) for (let r = sel.r1; r <= sel.r2; r++) { const n = document.getElementById('rn-' + r); if (n) n.classList.add('row-sel'); }
  if (!silent) updateExcelStats();
}
function updateExcelStats() {
  const sel = xlSel(); let sum = 0, nums = 0, count = 0;
  xlEach(sel, (coord) => { const v = xlComputed[coord]; if (v === undefined || v === '') return; count++; if (typeof v === 'number') { sum += v; nums++; } });
  const el = document.getElementById('status-mid'); if (!el) return;
  el.textContent = nums ? `Average: ${(sum / nums).toLocaleString(undefined, { maximumFractionDigits: 4 })} | Count: ${count} | Sum: ${sum.toLocaleString(undefined, { maximumFractionDigits: 4 })}` : `Count: ${count}`;
}

// ---- grid construction & events
function initExcelGrid() {
  const table = document.getElementById('excel-table'); table.innerHTML = '';
  const head = document.createElement('tr'); head.appendChild(document.createElement('th'));
  for (let c = 1; c <= XL_COLS; c++) { const th = document.createElement('th'); th.id = 'col-' + xlCol(c); th.dataset.col = c; th.textContent = xlCol(c); head.appendChild(th); }
  table.appendChild(head);
  for (let r = 1; r <= XL_ROWS; r++) {
    const tr = document.createElement('tr'); tr.id = 'row-' + r;
    const n = document.createElement('td'); n.className = 'row-num'; n.id = 'rn-' + r; n.dataset.row = r; n.textContent = r; tr.appendChild(n);
    for (let c = 1; c <= XL_COLS; c++) { const td = document.createElement('td'); td.id = 'cell-' + xlCoord(c, r); td.dataset.coord = xlCoord(c, r); td.contentEditable = 'true'; td.spellcheck = false; tr.appendChild(td); }
    table.appendChild(tr);
  }
  if (table.dataset.wired) return; table.dataset.wired = '1';
  const scroller = document.getElementById('excel-grid-scroll');
  if (scroller) scroller.addEventListener('scroll', () => { if (scroller.scrollTop + scroller.clientHeight > scroller.scrollHeight - 200 && XL_ROWS < XL_MAX_ROWS) xlGrow(XL_ROWS + 100, XL_COLS); else if (scroller.scrollLeft + scroller.clientWidth > scroller.scrollWidth - 200 && XL_COLS < XL_MAX_COLS) xlGrow(XL_ROWS, XL_COLS + 10); });
  const coordOf = (t) => { const td = t.closest && t.closest('td[data-coord]'); return td ? td.dataset.coord : null; };
  table.addEventListener('mousedown', (e) => {
    const th = e.target.closest('th[data-col]'), rn = e.target.closest('td.row-num');
    if (th) {
      const rect = th.getBoundingClientRect();
      if (e.clientX > rect.right - 5) { xlDrag = { type: 'resize', col: xlCol(+th.dataset.col), startX: e.clientX, startW: (xlMeta().colWidths || {})[xlCol(+th.dataset.col)] || 11.7 }; excelPushUndo(); e.preventDefault(); return; }
      const c = +th.dataset.col; selectCell(xlCoord(c, 1)); rangeStart = xlCoord(c, 1); rangeEnd = xlCoord(c, XL_ROWS); highlightRange(rangeStart, rangeEnd); e.preventDefault(); return;
    }
    if (rn) { const r = +rn.dataset.row; selectCell(xlCoord(1, r)); rangeStart = xlCoord(1, r); rangeEnd = xlCoord(XL_COLS, r); highlightRange(rangeStart, rangeEnd); e.preventDefault(); return; }
    const coord = coordOf(e.target); if (!coord) return;
    if (xlEditing && xlEditing !== coord) { // formula reference picking
      const td = document.getElementById('cell-' + xlEditing), t = td.textContent;
      if (t.startsWith('=') && /[-+*/^&=<>(,;:]$/.test(t)) { e.preventDefault(); document.execCommand('insertText', false, coord); return; }
      td.blur();
    }
    if (xlEditing === coord) return;
    if (e.shiftKey) { rangeEnd = coord; highlightRange(rangeStart || selectedCell, coord); e.preventDefault(); return; }
    selectCell(coord); xlDrag = { type: 'select' }; rangeStart = coord; rangeEnd = coord;
  });
  table.addEventListener('mouseover', (e) => { if (xlDrag && xlDrag.type === 'select') { const coord = coordOf(e.target); if (coord) { rangeEnd = coord; highlightRange(rangeStart, coord); } } });
  window.addEventListener('mousemove', (e) => { if (xlDrag && xlDrag.type === 'resize') { const w = Math.max(3, xlDrag.startW + (e.clientX - xlDrag.startX) / 7); (xlMeta().colWidths = xlMeta().colWidths || {})[xlDrag.col] = Math.round(w * 10) / 10; xlApplyWidths(); } });
  window.addEventListener('mouseup', () => { if (xlDrag && xlDrag.type === 'resize') xlApplyFreeze(); xlDrag = null; isDraggingRange = false; });
  table.addEventListener('mousemove', (e) => { const th = e.target.closest && e.target.closest('th[data-col]'); if (th) { const r = th.getBoundingClientRect(); th.classList.toggle('col-resizing', e.clientX > r.right - 5); } });
  table.addEventListener('dblclick', (e) => { const coord = coordOf(e.target); if (coord) xlStartEdit(coord, true); });
  table.addEventListener('input', (e) => { const coord = coordOf(e.target); if (coord) { xlEditing = coord; const fx = document.getElementById('fx-bar'); if (fx) fx.value = e.target.textContent; } });
  table.addEventListener('focusout', (e) => { const coord = coordOf(e.target); if (coord && xlEditing === coord) xlCommit(coord); });
  table.addEventListener('keydown', xlKeydown);
}
function xlStartEdit(coord, keepText) {
  const td = document.getElementById('cell-' + coord); if (!td) return;
  const cell = xlCells()[coord] || {};
  xlEditing = coord;
  if (keepText !== 'clear') td.textContent = cell.formula ? cell.formula : (cell.value === undefined || cell.value === null ? '' : (cell.asText ? "'" + cell.value : String(cell.value)));
  td.focus();
  const sel = window.getSelection(), rg = document.createRange(); rg.selectNodeContents(td); rg.collapse(false); sel.removeAllRanges(); sel.addRange(rg);
}
function xlCommit(coord, text) {
  const td = document.getElementById('cell-' + coord);
  const t = text !== undefined ? text : td ? td.textContent.replace(/ /g, ' ') : '';
  xlEditing = null;
  excelPushUndo();
  xlSetContent(coord, t);
  recalcExcelGrid();
}
function commitCellFromGrid(coord) { if (xlEditing === coord) xlCommit(coord); }
function xlMove(dc, dr, extend) {
  const cur = xlParse(extend ? (rangeEnd || selectedCell) : selectedCell);
  const nc = Math.max(1, Math.min(XL_MAX_COLS, cur.c + dc)), nr = Math.max(1, Math.min(XL_MAX_ROWS, cur.r + dr)), coord = xlCoord(nc, nr);
  xlGrow(nr + 20, nc + 3);
  if (extend) { rangeEnd = coord; highlightRange(rangeStart || selectedCell, coord); } else { selectCell(coord); rangeStart = coord; rangeEnd = coord; }
  const td = document.getElementById('cell-' + coord); if (td && td.scrollIntoView) td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function xlKeydown(e) {
  const td = e.target.closest && e.target.closest('td[data-coord]'); if (!td) return;
  const coord = td.dataset.coord, editing = xlEditing === coord, mod = e.ctrlKey || e.metaKey;
  if (editing) {
    if (e.key === 'Enter' && !e.altKey) { e.preventDefault(); const r = xlParse(coord); xlCommit(coord); xlMove(0, e.shiftKey ? -1 : 1); if (r) { /* stay in column */ } }
    else if (e.key === 'Tab') { e.preventDefault(); xlCommit(coord); xlMove(e.shiftKey ? -1 : 1, 0); }
    else if (e.key === 'Escape') { e.preventDefault(); xlEditing = null; recalcExcelGrid(); td.focus(); }
    e.stopPropagation(); return;
  }
  if (mod) {
    const k = e.key.toLowerCase();
    if (k === 'z') { e.preventDefault(); e.shiftKey ? excelRedo() : excelUndo(); return; }
    if (k === 'y') { e.preventDefault(); excelRedo(); return; }
    if (k === 'b') { e.preventDefault(); toggleCellStyle('bold'); return; }
    if (k === 'i') { e.preventDefault(); toggleCellStyle('italic'); return; }
    if (k === 'u') { e.preventDefault(); toggleCellStyle('underline'); return; }
    if (k === 'd') { e.preventDefault(); fillSelection('down'); return; }
    if (k === 'r') { e.preventDefault(); fillSelection('right'); return; }
    if (k === 'a') { e.preventDefault(); rangeStart = 'A1'; rangeEnd = xlCoord(XL_COLS, XL_ROWS); highlightRange(rangeStart, rangeEnd); return; }
    if (['c', 'x', 'v'].includes(k)) return; // native copy/cut/paste events handled below
    return;
  }
  const arrows = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  if (arrows[e.key]) { e.preventDefault(); xlMove(arrows[e.key][0], arrows[e.key][1], e.shiftKey); return; }
  if (e.key === 'Enter') { e.preventDefault(); xlMove(0, e.shiftKey ? -1 : 1); return; }
  if (e.key === 'Tab') { e.preventDefault(); xlMove(e.shiftKey ? -1 : 1, 0); return; }
  if (e.key === 'F2') { e.preventDefault(); xlStartEdit(coord, true); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); clearSelection('contents'); return; }
  if (e.key.length === 1 && !e.altKey) { xlEditing = coord; td.textContent = ''; /* typed char lands in the cleared cell */ }
}
document.addEventListener('copy', xlCopyEvent); document.addEventListener('cut', xlCopyEvent); document.addEventListener('paste', xlPasteEvent);
function xlInGrid(e) { return currentApp === 'excel' && !xlEditing && e.target && e.target.closest && e.target.closest('#excel-table'); }
function xlCopyEvent(e) {
  if (!xlInGrid(e)) return;
  const sel = xlSel(), rows = [], tsv = [];
  for (let r = sel.r1; r <= sel.r2; r++) { const row = [], tr = []; for (let c = sel.c1; c <= sel.c2; c++) { const coord = xlCoord(c, r), cell = xlCells()[coord]; row.push(cell ? JSON.parse(JSON.stringify(cell)) : null); const v = xlComputed[coord]; tr.push(v === undefined || v === null ? '' : MelFormula.display(v)); } rows.push(row); tsv.push(tr.join('\t')); }
  xlClip = { cells: rows, tsv: tsv.join('\n'), origin: { c: sel.c1, r: sel.r1 }, cut: e.type === 'cut', sheet: currentSheetName, sel };
  e.clipboardData.setData('text/plain', xlClip.tsv); e.preventDefault();
}
function xlPasteEvent(e) {
  if (!xlInGrid(e)) return;
  e.preventDefault();
  const text = e.clipboardData.getData('text/plain'); excelPushUndo();
  const start = xlParse(selectedCell), cells = xlCells();
  if (xlClip && text.replace(/\r/g, '') === xlClip.tsv) {
    const dr = start.r - xlClip.origin.r, dc = start.c - xlClip.origin.c;
    if (xlClip.cut) { const sheetCells = excelSheets[xlClip.sheet]; xlEach(xlClip.sel, (coord) => { const cell = sheetCells[coord]; if (cell) { const keep = {}; delete sheetCells[coord]; } }); }
    xlClip.cells.forEach((row, ri) => row.forEach((cell, ci) => { const c = start.c + ci, r = start.r + ri; if (c > XL_MAX_COLS || r > XL_MAX_ROWS) return; const coord = xlCoord(c, r); if (!cell) { delete cells[coord]; return; } const copy = JSON.parse(JSON.stringify(cell)); if (copy.formula && !xlClip.cut) copy.formula = xlShiftFormula(copy.formula, dr, dc); cells[coord] = copy; }));
    if (xlClip.cut) xlClip = null;
  } else {
    text.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((line, ri) => line.split('\t').forEach((v, ci) => { const c = start.c + ci, r = start.r + ri; if (c <= XL_MAX_COLS && r <= XL_MAX_ROWS) xlSetContent(xlCoord(c, r), v); }));
  }
  recalcExcelGrid();
}

// ---- selection / formula bar
function selectCell(coord) {
  selectedCell = coord;
  const cell = xlCells()[coord] || {};
  const fx = document.getElementById('fx-bar'); if (fx) fx.value = cell.formula ? cell.formula : (cell.value === undefined || cell.value === null ? '' : (cell.asText ? "'" : '') + String(cell.value));
  highlightRange(coord, coord);
  rangeStart = coord; rangeEnd = coord;
  const td = document.getElementById('cell-' + coord); if (td && document.activeElement !== td && !xlEditing) td.focus({ preventScroll: true });
}
function acceptFxEdit() {
  const val = document.getElementById('fx-bar').value;
  xlEditing = null; excelPushUndo(); xlSetContent(selectedCell, val.trim() === '' ? '' : val); recalcExcelGrid();
  const td = document.getElementById('cell-' + selectedCell); if (td) td.focus();
}
function cancelFxEdit() { xlEditing = null; recalcExcelGrid(); selectCell(selectedCell); }
function handleFxInput(event) { const td = document.getElementById('cell-' + selectedCell); if (td) { xlEditing = selectedCell; td.textContent = event.target.value; } }
function handleFxKey(event) { if (event.key === 'Enter') { event.preventDefault(); acceptFxEdit(); } else if (event.key === 'Escape') cancelFxEdit(); }

// ---- formatting commands
function xlApply(fn) { excelPushUndo(); const cells = xlCells(); xlEach(xlSel(), (coord) => { const cell = cells[coord] || (cells[coord] = { value: '', formula: '' }); fn(cell, coord); }); recalcExcelGrid(); }
function toggleCellStyle(prop) { const first = xlCells()[selectedCell] || {}; const on = !first[prop]; xlApply((c) => { if (on) c[prop] = true; else delete c[prop]; }); }
function setCellAlign(a) { xlApply((c) => { if (a) c.align = a; else delete c.align; }); }
function setCellVAlign(a) { xlApply((c) => { c.valign = a; }); }
function setCellTextColor(col) { xlApply((c) => { c.color = col; }); }
function setCellFill(col) { xlApply((c) => { if (col) c.fill = col; else delete c.fill; }); }
function setCellFontSize(sz) { xlApply((c) => { if (sz && +sz !== 11) c.size = +sz; else delete c.size; }); }
function setCellFontFamily(f) { xlApply((c) => { if (f && f !== 'Calibri') c.font = f; else delete c.font; }); }
function toggleWrap() { const on = !(xlCells()[selectedCell] || {}).wrap; xlApply((c) => { if (on) c.wrap = true; else delete c.wrap; }); }
function setCellBorder(type) { xlApply((c) => { if (type === 'none') delete c.border; else c.border = type === 'outside' ? 'outside' : 'all'; }); }
function setNumberFormat(fmt) { xlApply((c) => { if (!fmt || fmt === 'General') delete c.fmt; else c.fmt = fmt; }); }
function applyExcelFormat(type) {
  const cur = (xlCells()[selectedCell] || {}).fmt || 'General';
  const decimals = (f) => { const m = /\.(0+)/.exec(f); return m ? m[1].length : 0; };
  const withDec = (f, d) => { const base = f === 'General' ? '0' : f; const stripped = base.replace(/\.0+/, ''); const m = /^(.*?[0#])(.*)$/.exec(stripped); return m ? m[1] + (d ? '.' + '0'.repeat(d) : '') + m[2] : stripped; };
  if (type === 'currency') setNumberFormat('$#,##0.00'); else if (type === 'percent') setNumberFormat('0.0%'); else if (type === 'comma') setNumberFormat('#,##0.00');
  else if (type === 'decimals-inc') setNumberFormat(withDec(cur, Math.min(10, decimals(cur) + 1))); else if (type === 'decimals-dec') setNumberFormat(withDec(cur, Math.max(0, decimals(cur) - 1)));
  else setNumberFormat(type);
}
function clearSelection(what) {
  excelPushUndo(); const cells = xlCells();
  xlEach(xlSel(), (coord) => { const c = cells[coord]; if (!c) return; if (what === 'all') delete cells[coord]; else if (what === 'formats') { c.asText = c.asText; XL_STYLE.forEach((k) => delete c[k]); if (!c.formula && (c.value === '' || c.value === undefined)) delete cells[coord]; } else { const keep = XL_STYLE.some((k) => c[k]); if (keep) { c.value = ''; c.formula = ''; delete c.asText; } else delete cells[coord]; } });
  recalcExcelGrid();
}
function fillSelection(dir) {
  const sel = xlSel(), cells = xlCells(); excelPushUndo();
  const put = (src, dst, dr, dc) => { const s = cells[src]; if (!s) { delete cells[dst]; return; } const c = JSON.parse(JSON.stringify(s)); if (c.formula) c.formula = xlShiftFormula(c.formula, dr, dc); cells[dst] = c; };
  if (dir === 'down') { for (let c = sel.c1; c <= sel.c2; c++) for (let r = sel.r1 + 1; r <= sel.r2; r++) put(xlCoord(c, sel.r1), xlCoord(c, r), r - sel.r1, 0); }
  else { for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1 + 1; c <= sel.c2; c++) put(xlCoord(sel.c1, r), xlCoord(c, r), 0, c - sel.c1); }
  recalcExcelGrid();
}
function mergeSelectedCells() {
  const sel = xlSel(), meta = xlMeta(); meta.merges = meta.merges || []; excelPushUndo();
  const rect = `${xlCoord(sel.c1, sel.r1)}:${xlCoord(sel.c2, sel.r2)}`;
  const hit = (m) => { const [a, b] = m.split(':'), pa = xlParse(a), pb = xlParse(b); return pa.c <= sel.c2 && pb.c >= sel.c1 && pa.r <= sel.r2 && pb.r >= sel.r1; };
  const existing = meta.merges.filter(hit);
  if (existing.length) { meta.merges = meta.merges.filter((m) => !hit(m)); }
  else if (sel.c1 !== sel.c2 || sel.r1 !== sel.r2) { meta.merges.push(rect); const cells = xlCells(); xlEach(sel, (coord) => { if (coord !== xlCoord(sel.c1, sel.r1)) delete cells[coord]; }); const a = cells[xlCoord(sel.c1, sel.r1)]; if (a) a.align = a.align || 'center'; }
  recalcExcelGrid();
}
function sortSelection(asc = true) {
  let sel = xlSel(); const cells = xlCells();
  if (sel.c1 === sel.c2 && sel.r1 === sel.r2) { // expand to the contiguous data region
    let r1 = sel.r1, r2 = sel.r1, c1 = sel.c1, c2 = sel.c1; const has = (c, r) => cells[xlCoord(c, r)] && (cells[xlCoord(c, r)].value !== '' || cells[xlCoord(c, r)].formula);
    const rowHas = (r) => { for (let c = Math.max(1, c1 - 1); c <= Math.min(XL_COLS, c2 + 1); c++) if (has(c, r)) return true; return false; };
    while (r1 > 1 && rowHas(r1 - 1)) r1--; while (r2 < XL_ROWS && rowHas(r2 + 1)) r2++;
    let cc1 = XL_COLS, cc2 = 1; for (let r = r1; r <= r2; r++) for (let c = 1; c <= XL_COLS; c++) if (has(c, r)) { cc1 = Math.min(cc1, c); cc2 = Math.max(cc2, c); }
    sel = { c1: Math.min(cc1, sel.c1), r1, c2: Math.max(cc2, sel.c1), r2 };
  }
  const key = xlParse(selectedCell).c >= sel.c1 && xlParse(selectedCell).c <= sel.c2 ? xlParse(selectedCell).c : sel.c1;
  let r1 = sel.r1; const hdr = typeof cells[xlCoord(key, r1)] !== 'undefined' && typeof (xlComputed[xlCoord(key, r1)]) === 'string' && sel.r2 > r1 && typeof xlComputed[xlCoord(key, r1 + 1)] === 'number'; if (hdr) r1++;
  excelPushUndo();
  const rows = []; for (let r = r1; r <= sel.r2; r++) { const row = { r, vals: [] }; for (let c = sel.c1; c <= sel.c2; c++) row.vals.push(cells[xlCoord(c, r)] ? JSON.parse(JSON.stringify(cells[xlCoord(c, r)])) : null); row.key = xlComputed[xlCoord(key, r)]; rows.push(row); }
  rows.sort((a, b) => { const x = a.key, y = b.key; if ((x === undefined || x === '') && (y === undefined || y === '')) return 0; if (x === undefined || x === '') return 1; if (y === undefined || y === '') return -1; const nx = typeof x === 'number', ny = typeof y === 'number'; let cmp = nx && ny ? x - y : nx ? -1 : ny ? 1 : String(x).localeCompare(String(y), undefined, { sensitivity: 'base' }); return asc ? cmp : -cmp; });
  rows.forEach((row, i) => { const nr = r1 + i; row.vals.forEach((cell, ci) => { const coord = xlCoord(sel.c1 + ci, nr); if (!cell) { delete cells[coord]; return; } if (cell.formula) cell.formula = xlShiftFormula(cell.formula, nr - row.r, 0); cells[coord] = cell; }); });
  recalcExcelGrid();
}
async function filterDialog() {
  const meta = xlMeta();
  const v = await officeDialog({ title: 'Filter rows', ok: 'Apply', fields: [
    { id: 'col', label: 'Column', type: 'select', value: xlCol(xlParse(selectedCell).c), options: Array.from({ length: XL_COLS }, (_, i) => xlCol(i + 1)) },
    { id: 'op', label: 'Show rows where cell', type: 'select', value: 'contains', options: [['contains', 'contains'], ['=', 'equals'], ['>', 'is greater than'], ['<', 'is less than'], ['>=', '≥'], ['<=', '≤'], ['!=', 'does not equal'], ['blank', 'is blank'], ['nonblank', 'is not blank']] },
    { id: 'val', label: 'Value', type: 'text', value: '' },
    { id: 'hdr', label: 'First row is a header', type: 'checkbox', value: true }] });
  if (!v) return;
  const hidden = []; const start = v.hdr ? 2 : 1; excelPushUndo();
  for (let r = start; r <= XL_ROWS; r++) {
    const val = xlComputed[v.col + r], s = val === undefined ? '' : String(MelFormula.display(val));
    let keep = true;
    if (v.op === 'blank') keep = s === ''; else if (v.op === 'nonblank') keep = s !== ''; else if (v.op === 'contains') keep = s.toLowerCase().includes(v.val.toLowerCase()); else if (v.op === '!=') keep = s.toLowerCase() !== v.val.toLowerCase(); else keep = xlCompare(v.op, val === undefined ? '' : val, { value: v.val });
    if (!keep && (s !== '' || v.op === 'nonblank' || v.op === '=' || v.op === 'contains') && !(s === '' && !XL_NUM.test(v.val) && v.op !== 'blank' && Object.keys(xlCells()).every((k) => !new RegExp('^[A-Z]+' + r + '$').test(k)))) hidden.push(r);
  }
  meta.hiddenRows = hidden; meta.filter = { col: v.col, op: v.op, val: v.val, hdr: v.hdr }; recalcExcelGrid();
}
function clearFilter() { excelPushUndo(); const m = xlMeta(); m.hiddenRows = []; m.filter = null; recalcExcelGrid(); }
function freezePanes() { const meta = xlMeta(), p = xlParse(selectedCell); excelPushUndo(); meta.freeze = meta.freeze && (meta.freeze.rows || meta.freeze.cols) ? null : { rows: p.r - 1, cols: p.c - 1 }; recalcExcelGrid(); }
function xlInsertDelete(axis, mode) {
  const sel = xlSel(), k = axis === 'row' ? sel.r1 : sel.c1, n = (axis === 'row' ? sel.r2 - sel.r1 : sel.c2 - sel.c1) + 1;
  excelPushUndo(); const cells = xlCells(), next = {}, meta = xlMeta();
  xlAdjustRefs(currentSheetName, axis, mode, k, n);
  for (const [coord, cell] of Object.entries(cells)) {
    const p = xlParse(coord), pos = axis === 'row' ? p.r : p.c;
    let np = mode === 'ins' ? (pos >= k ? pos + n : pos) : (pos < k ? pos : pos < k + n ? null : pos - n);
    if (np === null || np > (axis === 'row' ? XL_MAX_ROWS : XL_MAX_COLS)) continue;
    next[axis === 'row' ? xlCoord(p.c, np) : xlCoord(np, p.r)] = cell;
  }
  excelSheets[currentSheetName] = next;
  if (meta.merges) meta.merges = meta.merges.map((m) => { const [a, b] = m.split(':'), pa = xlParse(a), pb = xlParse(b); const f = (pos) => (mode === 'ins' ? (pos >= k ? pos + n : pos) : pos < k ? pos : pos < k + n ? k : pos - n); const g = (pos) => (mode === 'ins' ? (pos >= k ? pos + n : pos) : pos < k ? pos : pos < k + n ? k - 1 : pos - n); const ra = axis === 'row' ? [f(pa.r), g(pb.r)] : [f(pa.c), g(pb.c)]; if (ra[1] < ra[0]) return null; return axis === 'row' ? `${xlCoord(pa.c, ra[0])}:${xlCoord(pb.c, ra[1])}` : `${xlCoord(ra[0], pa.r)}:${xlCoord(ra[1], pb.r)}`; }).filter(Boolean);
  if (axis === 'col' && meta.colWidths) { const nw = {}; Object.entries(meta.colWidths).forEach(([col, w]) => { const pos = MelFormula.colToNum(col); const np = mode === 'ins' ? (pos >= k ? pos + n : pos) : (pos < k ? pos : pos < k + n ? null : pos - n); if (np && np <= XL_COLS) nw[xlCol(np)] = w; }); meta.colWidths = nw; }
  recalcExcelGrid(); selectCell(selectedCell);
}
const insertRows = () => xlInsertDelete('row', 'ins'), deleteRows = () => xlInsertDelete('row', 'del'), insertCols = () => xlInsertDelete('col', 'ins'), deleteCols = () => xlInsertDelete('col', 'del');
async function conditionalFormatDialog() {
  const sel = xlSel(); const rng = `${xlCoord(sel.c1, sel.r1)}:${xlCoord(sel.c2, sel.r2)}`;
  const v = await officeDialog({ title: 'Conditional formatting', ok: 'Add rule', fields: [
    { id: 'range', label: 'Range', type: 'text', value: rng },
    { id: 'op', label: 'Cell value', type: 'select', value: '>', options: [['>', 'is greater than'], ['<', 'is less than'], ['>=', '≥'], ['<=', '≤'], ['=', 'equals'], ['contains', 'contains text'], ['between', 'is between']] },
    { id: 'value', label: 'Value', type: 'text', value: '0' }, { id: 'value2', label: 'And (between)', type: 'text', value: '' },
    { id: 'fill', label: 'Fill', type: 'color', value: '#fecaca' }, { id: 'color', label: 'Text color', type: 'color', value: '#991b1b' },
    { id: 'clear', label: 'Clear all rules on this sheet', type: 'checkbox', value: false }] });
  if (!v) return; excelPushUndo(); const meta = xlMeta();
  if (v.clear) meta.cf = []; else (meta.cf = meta.cf || []).push({ range: v.range.toUpperCase(), op: v.op, value: v.value, value2: v.value2, fill: v.fill, color: v.color });
  recalcExcelGrid();
}
async function functionDialog() {
  const names = MelFormula.functions.slice().sort();
  await officeDialog({ title: 'Insert Function', ok: null, fields: [{ id: 'q', label: 'Search', type: 'text', value: '' }, { id: 'list', type: 'note', note: '<div class="mo-fnlist" id="mo-fnlist"></div>' }],
    render: (dlg, close) => { const list = dlg.querySelector('#mo-fnlist'), q = dlg.querySelector('#mo-f-q'); const draw = () => { list.innerHTML = names.filter((n) => n.toLowerCase().includes(q.value.toLowerCase())).map((n) => `<div data-n="${n}">${n}</div>`).join(''); }; draw(); q.oninput = draw; list.onclick = (e) => { const n = e.target.dataset.n; if (!n) return; close(null); const fx = document.getElementById('fx-bar'); fx.value = '=' + n + '('; xlEditing = selectedCell; const td = document.getElementById('cell-' + selectedCell); td.textContent = fx.value; xlStartEdit(selectedCell, false); td.textContent = fx.value; const r = document.createRange(); r.selectNodeContents(td); r.collapse(false); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }; } });
}
function promptFunctionDialog() { functionDialog(); }
function insertFormulaTemplate(func) {
  const sel = xlSel(), multi = sel.c1 !== sel.c2 || sel.r1 !== sel.r2;
  let target = selectedCell, formula;
  if (multi && func !== 'IF') { // auto-function over the range: result goes below (or right of) the selection
    const rng = `${xlCoord(sel.c1, sel.r1)}:${xlCoord(sel.c2, sel.r2)}`; formula = `=${func}(${rng})`; target = sel.r2 < XL_ROWS ? xlCoord(sel.c1, sel.r2 + 1) : xlCoord(sel.c2 + 1, sel.r1);
  } else if (func === 'IF') formula = '=IF(A1>50,"PASS","FAIL")';
  else { // guess the contiguous numeric block above the active cell
    const p = xlParse(selectedCell); let r = p.r - 1; const cells = xlCells(); while (r >= 1 && cells[xlCoord(p.c, r)] && typeof xlComputed[xlCoord(p.c, r)] === 'number') r--; formula = r < p.r - 1 ? `=${func}(${xlCoord(p.c, r + 1)}:${xlCoord(p.c, p.r - 1)})` : `=${func}(A1:A5)`;
  }
  excelPushUndo(); xlSetContent(target, formula); selectCell(target); recalcExcelGrid(); selectCell(target);
}
function loadSampleExcelData() {
  excelSheets = { Sheet1: {
    A1: { value: 'Software Solution', formula: '', bold: true, fill: '#dbeafe' }, B1: { value: 'Licenses Sold', formula: '', bold: true, fill: '#dbeafe', align: 'right' }, C1: { value: 'Price / Unit ($)', formula: '', bold: true, fill: '#dbeafe', align: 'right' }, D1: { value: 'Subtotal ($)', formula: '', bold: true, fill: '#dbeafe', align: 'right' },
    A2: { value: 'MelOffice 365 Pro', formula: '' }, B2: { value: 120, formula: '' }, C2: { value: 249.99, formula: '', fmt: '$#,##0.00' }, D2: { value: '', formula: '=B2*C2', fmt: '$#,##0.00' },
    A3: { value: 'MelDraw Studio', formula: '' }, B3: { value: 85, formula: '' }, C3: { value: 199.99, formula: '', fmt: '$#,##0.00' }, D3: { value: '', formula: '=B3*C3', fmt: '$#,##0.00' },
    A4: { value: 'MelCromedia Pro', formula: '' }, B4: { value: 64, formula: '' }, C4: { value: 149.99, formula: '', fmt: '$#,##0.00' }, D4: { value: '', formula: '=B4*C4', fmt: '$#,##0.00' },
    A5: { value: 'MelCAD 2026', formula: '' }, B5: { value: 40, formula: '' }, C5: { value: 799.99, formula: '', fmt: '$#,##0.00' }, D5: { value: '', formula: '=B5*C5', fmt: '$#,##0.00' },
    A6: { value: 'TOTAL REVENUE', formula: '', bold: true }, D6: { value: '', formula: '=SUM(D2:D5)', bold: true, fmt: '$#,##0.00', border: 'outside' } } };
  excelMeta = { Sheet1: { colWidths: { A: 22, B: 14, C: 16, D: 14 }, merges: [], freeze: null } };
  currentSheetName = 'Sheet1'; xlUndo = []; xlRedo = []; renderSheetTabs(); recalcExcelGrid(); selectCell('A1');
}

// ---- sheets
function renderSheetTabs() {
  const list = document.getElementById('sheet-tabs-list'); if (!list) return; list.innerHTML = '';
  Object.keys(excelSheets).forEach((name) => {
    const t = document.createElement('div'); t.className = 'sheet-tab' + (name === currentSheetName ? ' active' : ''); t.textContent = name;
    t.onclick = () => switchSheet(name); t.ondblclick = () => renameSheet(name);
    list.appendChild(t);
  });
}
function switchSheet(name) { if (!excelSheets[name]) return; xlEditing = null; currentSheetName = name; excelMeta[name] = excelMeta[name] || {}; renderSheetTabs(); recalcExcelGrid(); selectCell('A1'); }
function addNewSheet() { let i = Object.keys(excelSheets).length + 1, name; do { name = 'Sheet' + i++; } while (excelSheets[name]); excelPushUndo(); excelSheets[name] = {}; excelMeta[name] = {}; switchSheet(name); }
async function renameSheet(old) {
  old = typeof old === 'string' ? old : currentSheetName;
  const v = await officeDialog({ title: 'Rename sheet', fields: [{ id: 'name', label: 'Name', type: 'text', value: old }] }); if (!v) return;
  const name = v.name.trim().replace(/[\\/?*[\]:]/g, ''); if (!name || name === old) return;
  if (excelSheets[name]) { alert('A sheet with that name already exists.'); return; }
  excelPushUndo();
  const ne = {}, nm = {}; Object.keys(excelSheets).forEach((k) => { ne[k === old ? name : k] = excelSheets[k]; nm[k === old ? name : k] = excelMeta[k] || {}; }); excelSheets = ne; excelMeta = nm;
  const esc = old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); const q = /[^A-Za-z0-9_]/.test(name) ? `'${name}'` : name;
  Object.values(excelSheets).forEach((cells) => Object.values(cells).forEach((c) => { if (c.formula) c.formula = c.formula.replace(new RegExp(`(?<![A-Za-z0-9_])(?:'${esc}'|${esc})!`, 'g'), q + '!'); }));
  if (currentSheetName === old) currentSheetName = name; renderSheetTabs(); recalcExcelGrid();
}
function deleteSheet() { const names = Object.keys(excelSheets); if (names.length < 2) { alert('A workbook must keep at least one sheet.'); return; } if (!confirm(`Delete sheet "${currentSheetName}"?`)) return; excelPushUndo(); const n = currentSheetName; delete excelSheets[n]; delete excelMeta[n]; switchSheet(Object.keys(excelSheets)[0]); }
function duplicateSheet() { excelPushUndo(); let name = currentSheetName + ' (2)', i = 2; while (excelSheets[name]) name = `${currentSheetName} (${++i})`; excelSheets[name] = JSON.parse(JSON.stringify(xlCells())); excelMeta[name] = JSON.parse(JSON.stringify(xlMeta())); switchSheet(name); }
function exportCsv() {
  const cells = xlCells(); let maxR = 0, maxC = 0; Object.keys(cells).forEach((k) => { const p = xlParse(k); if (p && (cells[k].value !== '' || cells[k].formula)) { maxR = Math.max(maxR, p.r); maxC = Math.max(maxC, p.c); } });
  const lines = []; for (let r = 1; r <= maxR; r++) { const row = []; for (let c = 1; c <= maxC; c++) { const v = xlComputed[xlCoord(c, r)]; let s = v === undefined || v === null ? '' : String(MelFormula.display(v)); if (/[",\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"'; row.push(s); } lines.push(row.join(',')); }
  downloadBlob(new Blob([lines.join('\r\n')], { type: 'text/csv' }), currentSheetName + '.csv');
}
function importCsvText(text, name) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch; }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  let sn = (name || 'Imported').replace(/\.[^.]+$/, '').replace(/[\\/?*[\]:]/g, '').slice(0, 28) || 'Imported'; let base = sn, i = 2; while (excelSheets[sn]) sn = base + i++;
  excelSheets[sn] = {}; excelMeta[sn] = {}; currentSheetName = sn;
  rows.forEach((r, ri) => r.forEach((v, ci) => { if (v !== '' && ci < XL_MAX_COLS && ri < XL_MAX_ROWS) xlSetContent(xlCoord(ci + 1, ri + 1), v); }));
  renderSheetTabs(); recalcExcelGrid(); selectCell('A1');
}

// ---- Excel ribbon (injected)
(function buildExcelRibbon() {
  const home = document.getElementById('ribbon-home');
  const quick = document.getElementById('group-excel-quick');
  if (quick) { quick.innerHTML = ''; quick.dataset.apps = '-'; } // kept (switchApp toggles it by id) but superseded by the groups below
  const fonts = ['Calibri', 'Arial', 'Times New Roman', 'Georgia', 'Courier New', 'Segoe UI'];
  mkRibbonGroup('ribbon-home', `
    <div style="display:flex;gap:4px;margin-bottom:2px"><select class="tool-select" title="Font" onchange="setCellFontFamily(this.value)">${fonts.map((f) => `<option>${f}</option>`).join('')}</select>
    <select class="tool-select" style="width:52px" title="Size" onchange="setCellFontSize(this.value)">${[8, 9, 10, 11, 12, 14, 16, 18, 24, 36].map((s) => `<option${s === 11 ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
    <div style="display:flex;gap:3px"><button class="btn-tool-mini" onclick="toggleCellStyle('bold')" title="Bold (Ctrl+B)"><b>B</b></button><button class="btn-tool-mini" onclick="toggleCellStyle('italic')" title="Italic"><i>I</i></button><button class="btn-tool-mini" onclick="toggleCellStyle('underline')" title="Underline"><u>U</u></button><button class="btn-tool-mini" onclick="toggleCellStyle('strike')" title="Strikethrough"><s>S</s></button>
    <input type="color" class="tool-color" title="Text color" onchange="setCellTextColor(this.value)" value="#000000"><input type="color" class="tool-color" id="cell-fill-color" title="Fill color" onchange="setCellFill(this.value)" value="#ffff00"><button class="btn-tool-mini" onclick="setCellFill(null)" title="No fill">∅</button></div>`, ['excel'], 'group-excel-font');
  mkRibbonGroup('ribbon-home', `
    <div style="display:flex;gap:3px;margin-bottom:2px"><button class="btn-tool-mini" onclick="setCellAlign('left')" title="Left">⇤</button><button class="btn-tool-mini" onclick="setCellAlign('center')" title="Center">≡</button><button class="btn-tool-mini" onclick="setCellAlign('right')" title="Right">⇥</button><button class="btn-tool-mini" onclick="setCellVAlign('top')" title="Top">⤒</button><button class="btn-tool-mini" onclick="setCellVAlign('center')" title="Middle">↕</button><button class="btn-tool-mini" onclick="setCellVAlign('bottom')" title="Bottom">⤓</button><button class="btn-tool-mini" onclick="toggleWrap()" title="Wrap text">↵ Wrap</button></div>
    <div style="display:flex;gap:3px"><button class="btn-tool-mini" onclick="setCellBorder('all')" title="All borders">⊞</button><button class="btn-tool-mini" onclick="setCellBorder('outside')" title="Outside border">▢</button><button class="btn-tool-mini" onclick="setCellBorder('none')" title="No border">⨂</button><button class="btn-tool-mini" onclick="mergeSelectedCells()" title="Merge / unmerge cells">⇎ Merge</button><button class="btn-tool-mini" id="btn-insert-chart" onclick="insertChart()" title="Insert chart from selected range">📊 Chart</button></div>`, ['excel'], 'group-excel-align');
  mkRibbonGroup('ribbon-home', `
    <div style="display:flex;gap:3px;margin-bottom:2px"><select class="tool-select" title="Number format" onchange="applyExcelFormat(this.value);this.selectedIndex=0"><option value="General">Number format…</option><option value="General">General</option><option value="0">Number</option><option value="#,##0.00">Number 2dp</option><option value="$#,##0.00">Currency</option><option value="0%">Percent</option><option value="0.00%">Percent 2dp</option><option value="yyyy-mm-dd">Date</option><option value="dd mmm yyyy">Date (long)</option><option value="h:mm AM/PM">Time</option><option value="0.00E+00">Scientific</option><option value="@">Text</option></select></div>
    <div style="display:flex;gap:3px"><button class="btn-tool-mini" onclick="applyExcelFormat('currency')" title="Currency">$</button><button class="btn-tool-mini" onclick="applyExcelFormat('percent')" title="Percent">%</button><button class="btn-tool-mini" onclick="applyExcelFormat('comma')" title="Comma">,</button><button class="btn-tool-mini" onclick="applyExcelFormat('decimals-inc')" title="More decimals">.00→</button><button class="btn-tool-mini" onclick="applyExcelFormat('decimals-dec')" title="Fewer decimals">←.0</button></div>`, ['excel'], 'group-excel-num');
  mkRibbonGroup('ribbon-home', `
    <div style="display:flex;gap:3px;margin-bottom:2px"><button class="btn-tool-mini" onclick="excelUndo()" title="Undo (Ctrl+Z)">↶ Undo</button><button class="btn-tool-mini" onclick="excelRedo()" title="Redo (Ctrl+Y)">↷ Redo</button><button class="btn-tool-mini" onclick="fillSelection('down')" title="Fill down (Ctrl+D)">⬇ Fill</button><button class="btn-tool-mini" onclick="fillSelection('right')" title="Fill right (Ctrl+R)">➡ Fill</button></div>
    <div style="display:flex;gap:3px"><button class="btn-tool-mini" onclick="insertRows()">+ Row</button><button class="btn-tool-mini" onclick="deleteRows()">− Row</button><button class="btn-tool-mini" onclick="insertCols()">+ Col</button><button class="btn-tool-mini" onclick="deleteCols()">− Col</button><button class="btn-tool-mini" onclick="clearSelection('contents')" title="Clear contents">Clear</button><button class="btn-tool-mini" onclick="clearSelection('formats')" title="Clear formats">Clear fmt</button></div>`, ['excel'], 'group-excel-cells');
  const data = mkRibbonTab('data', 'Data', ['excel']);
  data.innerHTML = `<div class="ribbon-group"><button class="btn-tool" onclick="sortSelection(true)">A→Z Sort</button><button class="btn-tool" onclick="sortSelection(false)">Z→A Sort</button><button class="btn-tool" onclick="filterDialog()">⛛ Filter…</button><button class="btn-tool" onclick="clearFilter()">Clear filter</button></div>
    <div class="ribbon-group"><button class="btn-tool" onclick="conditionalFormatDialog()">🎨 Conditional format</button><button class="btn-tool" onclick="freezePanes()">❄ Freeze panes</button></div>
    <div class="ribbon-group"><button class="btn-tool" onclick="renameSheet()">✎ Rename sheet</button><button class="btn-tool" onclick="duplicateSheet()">⧉ Duplicate sheet</button><button class="btn-tool" onclick="deleteSheet()">🗑 Delete sheet</button></div>
    <div class="ribbon-group" style="border-right:none"><button class="btn-tool" onclick="exportCsv()">⬇ Export CSV</button></div>`;
  data.dataset.apps = 'excel';
  const formulas = document.getElementById('ribbon-formulas');
  if (formulas) formulas.querySelector('.ribbon-group').insertAdjacentHTML('beforeend', '<button class="btn-tool" onclick="functionDialog()">ƒx Insert Function…</button>');
})();

// ====================================================================== Word
const WORD_PAGES = { letter: [816, 1056], a4: [794, 1123], legal: [816, 1344] };
const WORD_MARGINS = { normal: 96, narrow: 48, wide: 144 }; // css px (twips = px * 15)
let wordPage = { size: 'letter', landscape: false, margins: 'normal' };
let wordHF = { header: '', footer: '', pageNumbers: false };
let wordSavedRange = null;

function applyPageLayout() {
  const canvas = document.getElementById('doc-canvas'); if (!canvas) return;
  let [w, h] = WORD_PAGES[wordPage.size] || WORD_PAGES.letter; if (wordPage.landscape) [w, h] = [h, w];
  const m = WORD_MARGINS[wordPage.margins] || 96;
  canvas.style.width = w + 'px'; canvas.style.minHeight = h + 'px'; canvas.style.padding = `${m}px`;
  const sel = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  sel('page-margins-select', wordPage.margins); sel('page-orientation-select', wordPage.landscape ? 'landscape' : 'portrait'); sel('page-size-select', wordPage.size);
  renderHeaderFooter();
}
function changePageMargins(type) { wordPage.margins = type; applyPageLayout(); }
function changePageOrientation(type) { wordPage.landscape = type === 'landscape'; applyPageLayout(); }
function changePageSize(size) { wordPage.size = size; applyPageLayout(); }
function renderHeaderFooter() {
  const canvas = document.getElementById('doc-canvas'); if (!canvas) return;
  let hdr = document.getElementById('word-header'), ftr = document.getElementById('word-footer');
  if (!hdr) { hdr = document.createElement('div'); hdr.id = 'word-header'; hdr.className = 'doc-hf'; hdr.contentEditable = 'false'; canvas.parentNode.insertBefore(hdr, canvas); }
  if (!ftr) { ftr = document.createElement('div'); ftr.id = 'word-footer'; ftr.className = 'doc-hf'; ftr.contentEditable = 'false'; canvas.parentNode.insertBefore(ftr, canvas.nextSibling); }
  const w = canvas.style.width || '816px';
  hdr.style.width = ftr.style.width = w; hdr.style.padding = ftr.style.padding = `6px ${canvas.style.padding.split(' ').pop() || '96px'}`;
  hdr.style.display = wordHF.header ? 'block' : 'none'; hdr.textContent = wordHF.header;
  const fText = (wordHF.footer || '') + (wordHF.pageNumbers && !/\{PAGE\}/.test(wordHF.footer || '') ? ' {PAGE}' : '');
  ftr.style.display = fText.trim() ? 'block' : 'none'; ftr.textContent = fText.replace(/\{PAGE\}/g, '1');
  ftr.style.textAlign = wordHF.pageNumbers ? 'center' : 'left';
}
async function headerFooterDialog() {
  const v = await officeDialog({ title: 'Header & Footer', ok: 'Apply', fields: [
    { id: 'header', label: 'Header text', type: 'text', value: wordHF.header }, { id: 'footer', label: 'Footer text', type: 'text', value: wordHF.footer },
    { id: 'pn', label: 'Insert page numbers in footer', type: 'checkbox', value: wordHF.pageNumbers }, { id: 'n', type: 'note', note: 'Use {PAGE} in the footer to place the page number.' }] });
  if (!v) return; wordHF = { header: v.header, footer: v.footer, pageNumbers: v.pn }; renderHeaderFooter();
}
function saveWordSelection() { const s = window.getSelection(); if (s && s.rangeCount && document.getElementById('doc-canvas').contains(s.anchorNode)) wordSavedRange = s.getRangeAt(0).cloneRange(); }
function restoreWordSelection() { const c = document.getElementById('doc-canvas'); c.focus(); if (wordSavedRange) { const s = window.getSelection(); s.removeAllRanges(); s.addRange(wordSavedRange); } }
async function insertLinkDialog() {
  saveWordSelection(); const sel = wordSavedRange ? wordSavedRange.toString() : '';
  const v = await officeDialog({ title: 'Insert Hyperlink', ok: 'Insert', fields: [{ id: 'url', label: 'Address', type: 'text', value: 'https://' }, { id: 'text', label: 'Text to display', type: 'text', value: sel }], validate: (v) => (!/^[a-z]+:\/\/.+|^mailto:.+/i.test(v.url) ? 'Enter a full address such as https://example.com' : '') });
  if (!v) return; restoreWordSelection();
  if (sel && !v.text) document.execCommand('createLink', false, v.url); else document.execCommand('insertHTML', false, `<a href="${escHtml(v.url)}">${escHtml(v.text || v.url)}</a>`);
  handleWordInput();
}
async function insertTableDialog() {
  saveWordSelection();
  const v = await officeDialog({ title: 'Insert Table', ok: 'Insert', fields: [{ id: 'rows', label: 'Rows', type: 'number', value: 3, min: 1, max: 100 }, { id: 'cols', label: 'Columns', type: 'number', value: 3, min: 1, max: 20 }, { id: 'hdr', label: 'Header row', type: 'checkbox', value: true }] });
  if (!v) return; restoreWordSelection();
  let html = '<table border="1" style="width:100%; border-collapse:collapse; border-color:#cbd5e1; margin:12px 0;"><tbody>';
  for (let r = 0; r < v.rows; r++) { html += '<tr>'; for (let c = 0; c < v.cols; c++) html += `<td style="padding:8px; border:1px solid #cbd5e1;${v.hdr && r === 0 ? ' background:#f1f5f9; font-weight:bold;' : ''}">${v.hdr && r === 0 ? 'Header' : '&nbsp;'}</td>`; html += '</tr>'; }
  document.execCommand('insertHTML', false, html + '</tbody></table><p><br></p>'); handleWordInput();
}
function wordCurrentCell() { const s = window.getSelection(); const n = s && s.anchorNode; const el = n && (n.nodeType === 1 ? n : n.parentElement); return el && el.closest ? el.closest('td,th') : null; }
function tableEdit(op) {
  const td = wordCurrentCell(); if (!td) { alert('Place the cursor inside a table cell first.'); return; }
  const tr = td.parentElement, table = td.closest('table'), idx = Array.prototype.indexOf.call(tr.children, td);
  const mk = () => { const c = document.createElement('td'); c.style.cssText = 'padding:8px; border:1px solid #cbd5e1;'; c.innerHTML = '&nbsp;'; return c; };
  if (op === 'rowAbove' || op === 'rowBelow') { const nr = document.createElement('tr'); for (let i = 0; i < tr.children.length; i++) nr.appendChild(mk()); tr.parentElement.insertBefore(nr, op === 'rowAbove' ? tr : tr.nextSibling); }
  else if (op === 'colLeft' || op === 'colRight') table.querySelectorAll('tr').forEach((r) => { const ref = r.children[idx]; r.insertBefore(mk(), op === 'colLeft' ? ref : ref && ref.nextSibling); });
  else if (op === 'delRow') { if (table.rows.length <= 1) table.remove(); else tr.remove(); }
  else if (op === 'delCol') { if (tr.children.length <= 1) table.remove(); else table.querySelectorAll('tr').forEach((r) => r.children[idx] && r.children[idx].remove()); }
  else if (op === 'delTable') table.remove();
  handleWordInput();
}
function tableShade(color) { const td = wordCurrentCell(); if (td) td.style.background = color; }
function setLineSpacing(v) {
  const sel = window.getSelection(); if (!sel.rangeCount) return;
  const canvas = document.getElementById('doc-canvas'), blocks = new Set(), range = sel.getRangeAt(0);
  const climb = (n) => { let el = n.nodeType === 1 ? n : n.parentElement; while (el && el !== canvas && !/^(P|H[1-6]|LI|DIV|BLOCKQUOTE|TD|TH)$/.test(el.tagName)) el = el.parentElement; return el && el !== canvas ? el : null; };
  const a = climb(range.startContainer), b = climb(range.endContainer);
  if (!a && !b) { canvas.style.lineHeight = v; return; }
  canvas.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,blockquote,div').forEach((el) => { if (range.intersectsNode(el) && !el.querySelector('p,h1,h2,h3,li,div,table')) blocks.add(el); });
  if (a) blocks.add(a); if (b) blocks.add(b);
  blocks.forEach((el) => { el.style.lineHeight = v; }); handleWordInput();
}
const _formatDoc = formatDoc;
formatDoc = function (cmd, val = null) {
  if (currentApp === 'excel') {
    const map = { bold: () => toggleCellStyle('bold'), italic: () => toggleCellStyle('italic'), underline: () => toggleCellStyle('underline'), strikeThrough: () => toggleCellStyle('strike'), justifyLeft: () => setCellAlign('left'), justifyCenter: () => setCellAlign('center'), justifyRight: () => setCellAlign('right'), foreColor: () => setCellTextColor(val), hiliteColor: () => setCellFill(val), fontName: () => setCellFontFamily(val) };
    if (map[cmd]) map[cmd](); return;
  }
  if (currentApp === 'ppt') { const act = document.activeElement; const sh = pptSelectedShape(); if (sh && !(act && act.isContentEditable)) { if (cmd === 'foreColor') { sh.color = val; renderShapes(); return; } } }
  _formatDoc(cmd, val);
};
function growFont() { if (currentApp === 'excel') { const c = xlCells()[selectedCell] || {}; setCellFontSize((c.size || 11) + 1); } else formatDoc('fontSize', '5'); }
function shrinkFont() { if (currentApp === 'excel') { const c = xlCells()[selectedCell] || {}; setCellFontSize(Math.max(6, (c.size || 11) - 1)); } else formatDoc('fontSize', '2'); }

// ---- editor DOM -> DOCX blocks
const FONT_SIZE_PX = [0, 10.67, 13.33, 16, 18.67, 24, 32, 48];
const rgbToHex = (s) => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(s || ''); if (!m || (m[4] !== undefined && +m[4] === 0)) return null; return '#' + [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join(''); };
const colorOf = (s) => (!s ? null : s.startsWith('#') ? (s.length === 4 ? '#' + s.slice(1).split('').map((c) => c + c).join('') : s) : rgbToHex(s));
const BLOCK_TAGS = /^(P|DIV|H[1-6]|UL|OL|LI|TABLE|BLOCKQUOTE|HR|PRE|TR|TD|TH|TBODY|THEAD)$/;
function styleFromElement(n, st) {
  const tag = n.tagName, s = n.style || {};
  if (tag === 'B' || tag === 'STRONG') st.bold = true; if (tag === 'I' || tag === 'EM') st.italic = true; if (tag === 'U') st.underline = true;
  if (/^(S|STRIKE|DEL)$/.test(tag)) st.strike = true; if (tag === 'SUB') st.sub = true; if (tag === 'SUP') st.sup = true;
  if (tag === 'A' && n.getAttribute('href')) st.href = n.getAttribute('href');
  if (tag === 'FONT') { if (n.getAttribute('color')) st.color = colorOf(n.getAttribute('color')); if (n.getAttribute('face')) st.font = n.getAttribute('face').split(',')[0].replace(/["']/g, '').trim(); const sz = +n.getAttribute('size'); if (sz >= 1 && sz <= 7) st.size = FONT_SIZE_PX[sz]; }
  if (/^H[1-6]$/.test(tag)) st.bold = true;
  if (s.fontWeight && (s.fontWeight === 'bold' || +s.fontWeight >= 600)) st.bold = true; else if (s.fontWeight === 'normal' || (s.fontWeight && +s.fontWeight < 600)) st.bold = false;
  if (s.fontStyle === 'italic') st.italic = true;
  const deco = (s.textDecoration || s.textDecorationLine || '');
  if (/underline/.test(deco)) st.underline = true; if (/line-through/.test(deco)) st.strike = true;
  if (s.color) st.color = colorOf(s.color) || st.color;
  if (s.backgroundColor) st.highlight = colorOf(s.backgroundColor) || st.highlight;
  if (s.fontSize) { const m = /([\d.]+)(px|pt)/.exec(s.fontSize); if (m) st.size = m[2] === 'pt' ? +m[1] * 4 / 3 : +m[1]; }
  if (s.fontFamily) st.font = s.fontFamily.split(',')[0].replace(/["']/g, '').trim();
  if (s.verticalAlign === 'super') st.sup = true; if (s.verticalAlign === 'sub') st.sub = true;
}
async function resolveDocImage(img) {
  const src = img.getAttribute('src') || ''; let buf = null, mime = null;
  const w = img.width || img.naturalWidth || parseInt(img.style.width) || 200, h = img.height || img.naturalHeight || parseInt(img.style.height) || 120;
  const d = dataUrlToBuf(src);
  if (d) { buf = d.data; mime = d.mime; }
  else if (src) { try { const r = await fetch(src); const ab = await r.arrayBuffer(); buf = Buffer.from(ab); mime = r.headers.get('content-type') || ''; } catch (e) { return null; } }
  if (!buf) return null;
  if (!/image\/(png|jpe?g|gif)/.test(mime || '')) { // webp/svg/etc -> PNG through a canvas
    try { const cv = document.createElement('canvas'); cv.width = img.naturalWidth || w; cv.height = img.naturalHeight || h; cv.getContext('2d').drawImage(img, 0, 0); const u = dataUrlToBuf(cv.toDataURL('image/png')); buf = u.data; mime = 'image/png'; } catch (e) { return null; }
  }
  return { data: buf, mime, w, h };
}
async function wordInlineRuns(nodes, st, runs) {
  for (const n of nodes) {
    if (n.nodeType === 3) { const t = n.textContent.replace(/ /g, ' ').replace(/[\r\n]+/g, ' '); if (t) runs.push(Object.assign({}, st, { text: t })); }
    else if (n.nodeType === 1) {
      if (n.tagName === 'BR') { runs.push({ br: true }); continue; }
      if (n.tagName === 'IMG') { const im = await resolveDocImage(n); if (im) runs.push({ image: im }); continue; }
      if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE') continue;
      const s2 = Object.assign({}, st); styleFromElement(n, s2);
      await wordInlineRuns(n.childNodes, s2, runs);
    }
  }
}
function paraProps(el, base) {
  const p = Object.assign({ type: 'p', style: 'Normal', runs: [] }, base || {});
  const s = el.style || {}; const al = s.textAlign || el.getAttribute && el.getAttribute('align'); if (/^(left|center|right|justify)$/.test(al || '')) p.align = al;
  const lh = parseFloat(s.lineHeight); if (lh && /^[\d.]+$/.test(s.lineHeight)) p.spacing = { line: lh };
  if (s.pageBreakBefore === 'always' || s.breakBefore === 'page') p.pageBreakBefore = true;
  const ml = parseFloat(s.marginLeft); if (ml > 0) p.indent = Math.round(ml * 15 + (p.indent || 0));
  return p;
}
async function wordWalkBlocks(parent, out, ctx = {}) {
  let pending = [];
  const flush = async () => { if (!pending.length) return; const p = paraProps({ style: {} }, ctx.para); await wordInlineRuns(pending, {}, p.runs); pending = []; if (p.runs.some((r) => r.text && r.text.trim() || r.image || r.br)) { if (ctx.align) p.align = ctx.align; out.push(p); } };
  for (const n of Array.from(parent.childNodes)) {
    if (n.nodeType === 3 || (n.nodeType === 1 && !BLOCK_TAGS.test(n.tagName))) { pending.push(n); continue; }
    if (n.nodeType !== 1) continue;
    await flush();
    const tag = n.tagName;
    if (tag === 'HR') { if (/always/.test(n.style.pageBreakBefore || '') || /page/.test(n.style.breakBefore || '')) out.push({ type: 'pagebreak' }); continue; }
    if (tag === 'TABLE') {
      const rows = [];
      for (const tr of n.querySelectorAll('tr')) {
        if (tr.closest('table') !== n) continue;
        const cells = [];
        for (const td of tr.children) {
          if (!/^(TD|TH)$/.test(td.tagName)) continue;
          const blocks = []; await wordWalkBlocks(td, blocks, { para: td.tagName === 'TH' ? {} : {} });
          if (td.tagName === 'TH') blocks.forEach((b) => b.runs && b.runs.forEach((r) => { r.bold = true; }));
          const bg = colorOf(td.style.backgroundColor || td.getAttribute('bgcolor') || '');
          cells.push({ blocks: blocks.length ? blocks : [{ type: 'p', runs: [] }], bg: bg || undefined, text: td.textContent });
        }
        if (cells.length) rows.push({ cells });
      }
      if (rows.length) out.push({ type: 'table', rows });
      continue;
    }
    if (tag === 'UL' || tag === 'OL') { await wordWalkList(n, out, tag === 'OL' ? 'number' : 'bullet', 0); continue; }
    if (tag === 'BLOCKQUOTE' && n.style.marginLeft) { await wordWalkBlocks(n, out, { para: Object.assign({}, ctx.para, { indent: (ctx.para && ctx.para.indent || 0) + 40 * 15 }) }); continue; }
    const hasBlock = Array.from(n.children).some((c) => BLOCK_TAGS.test(c.tagName) && c.tagName !== 'BR');
    if (hasBlock && (tag === 'DIV' || tag === 'BLOCKQUOTE')) { await wordWalkBlocks(n, out, Object.assign({}, ctx, { align: (n.style && n.style.textAlign) || ctx.align })); continue; }
    const base = { style: /^H[1-4]$/.test(tag) ? 'Heading' + tag[1] : /^H[56]$/.test(tag) ? 'Heading4' : tag === 'BLOCKQUOTE' ? 'Quote' : 'Normal' };
    const p = paraProps(n, Object.assign({}, ctx.para, base));
    const st = {}; if (/^H[1-6]$/.test(tag)) { /* heading style carries bold; avoid forcing it on runs */ } else styleFromElement(n, st);
    if (/^H[1-6]$/.test(tag)) { const s = n.style; if (s.color) st.color = colorOf(s.color); }
    await wordInlineRuns(n.childNodes, st, p.runs);
    if (!p.align && ctx.align) p.align = ctx.align;
    if (tag === 'PRE') p.runs.forEach((r) => { r.font = r.font || 'Courier New'; });
    out.push(p);
  }
  await flush();
}
async function wordWalkList(list, out, kind, level) {
  for (const li of Array.from(list.children)) {
    if (li.tagName !== 'LI') continue;
    const p = paraProps(li, { style: 'Normal', list: kind, level }); const nested = [];
    const own = Array.from(li.childNodes).filter((c) => { if (c.nodeType === 1 && /^(UL|OL)$/.test(c.tagName)) { nested.push(c); return false; } return true; });
    const st = {}; styleFromElement(li, st); await wordInlineRuns(own, st, p.runs); out.push(p);
    for (const nl of nested) await wordWalkList(nl, out, nl.tagName === 'OL' ? 'number' : 'bullet', Math.min(8, level + 1));
  }
}
async function wordEditorBlocks() {
  const canvas = document.getElementById('doc-canvas'), blocks = [];
  await wordWalkBlocks(canvas, blocks);
  return blocks.length ? blocks : [{ type: 'p', runs: [] }];
}
function wordPageForDocx() { const m = (WORD_MARGINS[wordPage.margins] || 96) * 15; return { size: wordPage.size, landscape: wordPage.landscape, margins: { top: m, right: m, bottom: m, left: m } }; }
async function wordBuildDocx() {
  const blocks = await wordEditorBlocks();
  const first = blocks.find((b) => b.type === 'p' && b.runs.length);
  return new DocxDocument({ title: first && first.runs[0] && first.runs[0].text || 'MelDocs Document', blocks, page: wordPageForDocx(), header: wordHF.header, footer: wordHF.footer, pageNumbers: wordHF.pageNumbers, artBorder: currentWordBorder && currentWordBorder !== 'none' ? currentWordBorder : null });
}
function exportWordHtml() { const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Document</title></head><body style="font-family:Calibri,Arial,sans-serif;max-width:816px;margin:40px auto">${document.getElementById('doc-canvas').innerHTML}</body></html>`; downloadBlob(new Blob([html], { type: 'text/html' }), 'MelDocs-Document.html'); }
function exportWordText() { downloadBlob(new Blob([document.getElementById('doc-canvas').innerText], { type: 'text/plain' }), 'MelDocs-Document.txt'); }
function showWordCountModal() {
  const text = document.getElementById('doc-canvas').innerText || '';
  const words = text.trim() ? text.trim().split(/\s+/).length : 0, chars = text.length, noSpaces = text.replace(/\s/g, '').length, paras = text.split(/\n+/).filter((l) => l.trim()).length;
  officeDialog({ title: 'Word Count', ok: null, fields: [{ id: 'n', type: 'note', note: `Words: ${words}\nCharacters (with spaces): ${chars}\nCharacters (no spaces): ${noSpaces}\nParagraphs: ${paras}\nPages (approx.): ${Math.max(1, Math.round(document.getElementById('doc-canvas').scrollHeight / (WORD_PAGES[wordPage.size][1])))}` }] });
}
function handleWordInput() {
  const canvas = document.getElementById('doc-canvas'); const text = canvas.innerText || '';
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const pageH = (WORD_PAGES[wordPage.size] || WORD_PAGES.letter)[wordPage.landscape ? 0 : 1];
  const pages = Math.max(1, Math.ceil(canvas.scrollHeight / pageH));
  document.getElementById('status-mid').textContent = `Page 1 of ${pages} | ${words} words | ${text.length} characters`;
}
async function insertImagePrompt() {
  if (currentApp === 'word') saveWordSelection();
  const v = await officeDialog({ title: 'Insert Picture', ok: 'Insert', fields: [{ id: 'file', label: 'From file', type: 'file', accept: 'image/*' }, { id: 'url', label: 'or address / data URI', type: 'text', value: '' }, { id: 'w', label: 'Width (px, optional)', type: 'number', value: '' }] });
  if (!v || (!v.file && !v.url)) return;
  const src = v.file ? await readFileAs(v.file, 'dataurl') : v.url;
  if (currentApp === 'ppt') { await addSlideImage(src); return; }
  restoreWordSelection();
  document.execCommand('insertHTML', false, `<img src="${escHtml(src)}" ${v.w ? `style="width:${v.w}px"` : 'style="max-width:100%"'}>`); handleWordInput();
}
const _insertShape = insertShape, _insertTextBox = insertTextBox;
insertShape = function (type) { if (currentApp === 'ppt') addSlideShape({ rectangle: 'rect', circle: 'ellipse', arrow: 'rightArrow', star: 'star5' }[type] || type); else _insertShape(type); };
insertTextBox = function () { if (currentApp === 'ppt') addSlideShape('textbox'); else _insertTextBox(); };
function toggleSpellCheck() { const c = document.getElementById('doc-canvas'); c.spellcheck = !c.spellcheck; document.getElementById('status-mid').textContent = 'Spellcheck ' + (c.spellcheck ? 'enabled' : 'disabled'); c.blur(); c.focus(); }
function performReplaceAll() {
  const f = document.getElementById('find-input').value, r = document.getElementById('replace-input').value; if (!f) return;
  const canvas = document.getElementById('doc-canvas'), re = new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); let n = 0;
  const walker = document.createTreeWalker(canvas, NodeFilter.SHOW_TEXT), nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach((t) => { if (re.test(t.nodeValue)) { re.lastIndex = 0; t.nodeValue = t.nodeValue.replace(re, () => { n++; return r; }); } re.lastIndex = 0; });
  document.getElementById('status-mid').textContent = `Replaced ${n} occurrence${n === 1 ? '' : 's'}`;
}

(function buildWordRibbon() {
  mkRibbonGroup('ribbon-home', `<div style="display:flex;gap:3px;margin-bottom:2px"><select class="tool-select" title="Line spacing" onchange="setLineSpacing(this.value)"><option value="">Line spacing</option><option>1</option><option>1.15</option><option>1.5</option><option>2</option><option>2.5</option><option>3</option></select><button class="btn-tool-mini" onclick="insertLinkDialog()" title="Hyperlink">🔗 Link</button></div>
    <div style="display:flex;gap:3px"><button class="btn-tool-mini" onclick="_formatDoc('undo')" title="Undo">↶</button><button class="btn-tool-mini" onclick="_formatDoc('redo')" title="Redo">↷</button><button class="btn-tool-mini" onclick="formatDoc('insertHorizontalRule')" title="Horizontal line">―</button></div>`, ['word'], 'group-word-extra');
  mkRibbonGroup('ribbon-insert', `<button class="btn-tool" onclick="insertLinkDialog()">🔗 Link</button><button class="btn-tool" onclick="headerFooterDialog()">▤ Header &amp; Footer</button>`, ['word'], 'group-word-insert-extra');
  mkRibbonGroup('ribbon-layout', `<span style="font-size:11px;color:#666">Size:</span><select class="tool-select" id="page-size-select" onchange="changePageSize(this.value)"><option value="letter">Letter</option><option value="a4">A4</option><option value="legal">Legal</option></select>`, ['word'], 'group-page-size');
  mkRibbonGroup('ribbon-layout', `<span style="font-size:11px;color:#666">Table:</span><button class="btn-tool-mini" onclick="tableEdit('rowAbove')">+Row ↑</button><button class="btn-tool-mini" onclick="tableEdit('rowBelow')">+Row ↓</button><button class="btn-tool-mini" onclick="tableEdit('colLeft')">+Col ←</button><button class="btn-tool-mini" onclick="tableEdit('colRight')">+Col →</button><button class="btn-tool-mini" onclick="tableEdit('delRow')">−Row</button><button class="btn-tool-mini" onclick="tableEdit('delCol')">−Col</button><button class="btn-tool-mini" onclick="tableEdit('delTable')">✕ Table</button><input type="color" class="tool-color" title="Cell shading" onchange="tableShade(this.value)" value="#e2e8f0">`, ['word'], 'group-table-tools');
  mkRibbonGroup('ribbon-file', `<button class="btn-tool" onclick="exportWordHtml()">⬇ HTML</button><button class="btn-tool" onclick="exportWordText()">⬇ Text</button>`, ['word'], 'group-word-export');
  const hdr = document.getElementById('group-word-art-borders'); if (hdr) hdr.dataset.apps = 'word';
})();

// ====================================================================== PowerPoint
const SLIDE_W = 1280, SLIDE_H = 720;
let pptThemeName = 'office';
let pptSel = -1, pptDrag = null;
const stageScale = () => (document.getElementById('slide-stage').clientWidth || 800) / SLIDE_W;
const pptSlide = () => pptSlides[currentSlideIndex];
function pptSelectedShape() { const s = pptSlide(); return s && s.shapes && s.shapes[pptSel] || null; }
const SHAPE_POINTS = {
  triangle: '50,1 99,99 1,99', diamond: '50,1 99,50 50,99 1,50', rightArrow: '1,30 60,30 60,5 99,50 60,95 60,70 1,70',
  star5: Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 20 : 49; return `${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`; }).join(' ')
};
function shapeSvg(s) {
  const fill = s.fill || 'none', stroke = s.stroke || (s.kind === 'line' ? '#334155' : 'none'), sw = s.strokeWidth || 2;
  const a = `fill="${fill}" stroke="${stroke}" stroke-width="${sw}" vector-effect="non-scaling-stroke"`;
  let inner;
  if (s.kind === 'ellipse') inner = `<ellipse cx="50" cy="50" rx="49" ry="49" ${a}/>`;
  else if (s.kind === 'roundRect') inner = `<rect x="1" y="1" width="98" height="98" rx="12" ${a}/>`;
  else if (s.kind === 'line') inner = `<line x1="0" y1="${s.h > 12 ? 0 : 50}" x2="100" y2="${s.h > 12 ? 100 : 50}" ${a}/>`;
  else if (SHAPE_POINTS[s.kind]) inner = `<polygon points="${SHAPE_POINTS[s.kind]}" ${a}/>`;
  else inner = `<rect x="1" y="1" width="98" height="98" ${a}/>`;
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible">${inner}</svg>`;
}
function renderShapes() {
  const stage = document.getElementById('slide-stage'); if (!stage) return;
  stage.querySelectorAll('.slide-shape').forEach((e) => e.remove());
  const slide = pptSlide(); if (!slide || !slide.shapes) return;
  const k = stageScale();
  slide.shapes.forEach((s, i) => {
    const el = document.createElement('div'); el.className = 'slide-shape' + (i === pptSel ? ' sel' : ''); el.dataset.i = i;
    el.style.cssText += `left:${s.x * k}px;top:${s.y * k}px;width:${Math.max(2, s.w * k)}px;height:${Math.max(2, s.h * k)}px;`;
    if (s.kind === 'image') el.innerHTML = `<img src="${s.src}">`;
    else if (s.kind === 'textbox') { el.style.border = '1px dashed #94a3b8'; }
    else el.innerHTML = shapeSvg(s);
    if (s.kind !== 'image') { const t = document.createElement('div'); t.className = 'shape-text'; t.style.cssText = `position:relative;width:100%;font-size:${(s.size || 18) * k}px;color:${s.color || (s.kind === 'textbox' ? '#0f172a' : '#ffffff')};padding:2px 4px;white-space:pre-wrap;outline:none;`; t.textContent = s.text || ''; el.appendChild(t); }
    const rz = document.createElement('div'); rz.className = 'rz'; el.appendChild(rz);
    stage.appendChild(el);
  });
}
function addSlideShape(kind) {
  const slide = pptSlide(); if (!slide) return; (slide.shapes = slide.shapes || []);
  const th = PptxPresentation.THEMES[pptThemeName] || PptxPresentation.THEMES.office;
  const dflt = kind === 'textbox' ? { w: 360, h: 80, text: 'Text box' } : kind === 'line' ? { w: 300, h: 0, stroke: '#' + th.colors[2] } : { w: 240, h: 150 };
  slide.shapes.push(Object.assign({ kind, x: 520, y: 300, fill: ['textbox', 'line'].includes(kind) ? undefined : '#' + th.colors[4], stroke: kind === 'textbox' ? undefined : '#' + th.colors[2] }, dflt));
  pptSel = slide.shapes.length - 1; renderShapes();
}
async function addSlideImage(src) {
  const slide = pptSlide(); (slide.shapes = slide.shapes || []);
  const dim = await new Promise((res) => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => res({ w: 400, h: 300 }); im.src = src; });
  const sc = Math.min(1, 600 / dim.w, 400 / dim.h); const w = dim.w * sc, h = dim.h * sc;
  slide.shapes.push({ kind: 'image', src, x: (SLIDE_W - w) / 2, y: (SLIDE_H - h) / 2, w, h }); pptSel = slide.shapes.length - 1; renderShapes();
}
function pptShapeProp(prop, val) { const s = pptSelectedShape(); if (!s) return; s[prop] = val; renderShapes(); }
function pptDeleteShape() { const s = pptSlide(); if (s && s.shapes && pptSel >= 0) { s.shapes.splice(pptSel, 1); pptSel = -1; renderShapes(); } }
function pptShapeOrder(dir) { const s = pptSlide(); if (!s || !s.shapes || pptSel < 0) return; const [sh] = s.shapes.splice(pptSel, 1); if (dir === 'front') { s.shapes.push(sh); pptSel = s.shapes.length - 1; } else { s.shapes.unshift(sh); pptSel = 0; } renderShapes(); }
function pptDuplicateShape() { const s = pptSlide(), sh = pptSelectedShape(); if (!sh) return; const c = JSON.parse(JSON.stringify(sh)); c.x += 24; c.y += 24; s.shapes.push(c); pptSel = s.shapes.length - 1; renderShapes(); }
(function wireShapes() {
  const stage = document.getElementById('slide-stage');
  stage.addEventListener('mousedown', (e) => {
    const el = e.target.closest('.slide-shape');
    if (!el) { if (pptSel !== -1 && !e.target.closest('[contenteditable=true]')) { pptSel = -1; stage.querySelectorAll('.slide-shape.sel').forEach((x) => x.classList.remove('sel')); } return; }
    if (e.target.classList.contains('shape-text') && e.target.isContentEditable) return;
    const i = +el.dataset.i, sh = pptSlide().shapes[i]; pptSel = i;
    stage.querySelectorAll('.slide-shape').forEach((x) => x.classList.toggle('sel', x === el));
    pptDrag = { i, el, mode: e.target.classList.contains('rz') ? 'resize' : 'move', sx: e.clientX, sy: e.clientY, ox: sh.x, oy: sh.y, ow: sh.w, oh: sh.h }; e.preventDefault();
  });
  window.addEventListener('mousemove', (e) => {
    if (!pptDrag) return; const k = stageScale(), sh = pptSlide().shapes[pptDrag.i]; if (!sh) return;
    const dx = (e.clientX - pptDrag.sx) / k, dy = (e.clientY - pptDrag.sy) / k;
    if (pptDrag.mode === 'move') { sh.x = Math.round(pptDrag.ox + dx); sh.y = Math.round(pptDrag.oy + dy); } else { sh.w = Math.max(10, Math.round(pptDrag.ow + dx)); sh.h = Math.max(0, Math.round(pptDrag.oh + dy)); }
    const el = pptDrag.el; el.style.left = sh.x * k + 'px'; el.style.top = sh.y * k + 'px'; el.style.width = sh.w * k + 'px'; el.style.height = Math.max(2, sh.h * k) + 'px';
  });
  window.addEventListener('mouseup', () => { if (pptDrag && pptDrag.mode === 'resize') renderShapes(); pptDrag = null; });
  stage.addEventListener('dblclick', (e) => { const t = e.target.closest('.shape-text'); if (!t) return; t.contentEditable = 'true'; t.focus(); });
  stage.addEventListener('focusout', (e) => { const t = e.target.closest && e.target.closest('.shape-text'); if (!t) return; const i = +t.parentElement.dataset.i, sh = pptSlide().shapes[i]; if (sh) sh.text = t.innerText.replace(/\n$/, ''); t.contentEditable = 'false'; });
  window.addEventListener('keydown', (e) => {
    if (currentApp !== 'ppt' || pptSel < 0) return; const a = document.activeElement; if (a && a.isContentEditable) return;
    const sh = pptSelectedShape(); if (!sh) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); pptDeleteShape(); }
    else if (e.key.startsWith('Arrow')) { e.preventDefault(); const st = e.shiftKey ? 20 : 4; if (e.key === 'ArrowLeft') sh.x -= st; if (e.key === 'ArrowRight') sh.x += st; if (e.key === 'ArrowUp') sh.y -= st; if (e.key === 'ArrowDown') sh.y += st; renderShapes(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); pptDuplicateShape(); }
  });
})();
const _loadCurrentSlide = loadCurrentSlide;
loadCurrentSlide = function () {
  _loadCurrentSlide(); pptSel = -1; renderShapes();
  const s = pptSlide(); if (!s) return;
  const th = PptxPresentation.THEMES[pptThemeName]; const tc = s.textColor && s.textColor !== '#0F172A' ? s.textColor : null;
  ['slide-title', 'slide-subtitle', 'slide-body'].forEach((id) => { document.getElementById(id).style.color = tc || ''; });
  const tr = document.getElementById('ppt-transition'); if (tr) tr.value = s.transition || '';
  const bgp = document.getElementById('slide-bg-picker'); if (bgp && /^#[0-9a-f]{6}$/i.test(s.bg || '')) bgp.value = s.bg.toLowerCase();
};
// ---- slide layouts: placeholders are positioned from the layout table (percent of the 1280x720 slide)
const PPT_LAYOUT_NAMES = { title: 'Title Slide', content: 'Title and Content', section: 'Section Header', two: 'Two Content', titleOnly: 'Title Only', blank: 'Blank' };
function pptApplyLayout(key) {
  const L = PptxPresentation.LAYOUTS[PptxPresentation.LAYOUTS[key] ? key : 'content'], stage = document.getElementById('slide-stage'); if (!stage) return;
  stage.style.position = 'relative';
  let b2 = document.getElementById('slide-body2-box');
  if (!b2) { b2 = document.createElement('div'); b2.id = 'slide-body2-box'; b2.className = 'slide-element ppt-body-box'; b2.innerHTML = '<div class="slide-body" id="slide-body2" contenteditable="true" spellcheck="false"></div>'; stage.appendChild(b2); }
  const place = (id, g) => { const el = document.getElementById(id); if (!el) return; if (!g) { el.style.display = 'none'; return; } el.style.cssText = `display:block;position:absolute;left:${g[0] / 12.8}%;top:${g[1] / 7.2}%;width:${g[2] / 12.8}%;height:${g[3] / 7.2}%;overflow:hidden;margin:0;`; };
  place('slide-title-box', L.title); place('slide-subtitle-box', L.subtitle); place('slide-body-box', L.body); place('slide-body2-box', L.body2 || null);
  const t = document.getElementById('slide-title'); if (t) t.style.textAlign = L.type === 'title' || L.type === 'secHead' ? 'center' : '';
  const sel = document.getElementById('ppt-layout'); if (sel) sel.value = PptxPresentation.LAYOUTS[key] ? key : 'content';
}
function pptSetLayout(key) { saveCurrentSlide(); const s = pptSlide(); if (!s) return; s.layout = key; if (key === 'two' && s.body2 === undefined) s.body2 = '<p>• Second column</p>'; loadCurrentSlide(); renderPptDeck(); }
{
  const _save = saveCurrentSlide;
  saveCurrentSlide = function () { _save(); const s = pptSlides[currentSlideIndex], b2 = document.getElementById('slide-body2'); if (s && b2 && s.layout === 'two') s.body2 = b2.innerHTML; };
  const _load2 = loadCurrentSlide;
  loadCurrentSlide = function () { _load2(); const s = pptSlide(); if (!s) return; pptApplyLayout(s.layout); const b2 = document.getElementById('slide-body2'); if (b2) { b2.innerHTML = s.body2 || ''; b2.style.color = document.getElementById('slide-body').style.color; } };
}
function pptSetTransition(t, all) { if (all) pptSlides.forEach((s) => { s.transition = t; }); else pptSlide().transition = t; }
function pptApplyTheme(name) {
  const th = PptxPresentation.THEMES[name]; if (!th) return; pptThemeName = name;
  pptSlides.forEach((s) => { s.bg = s.background = name === 'office' ? '#FFFFFF' : '#' + th.colors[3]; s.textColor = '#' + th.colors[2]; });
  renderPptDeck();
}
function moveSlide(dir) { saveCurrentSlide(); const i = currentSlideIndex, j = i + dir; if (j < 0 || j >= pptSlides.length) return; [pptSlides[i], pptSlides[j]] = [pptSlides[j], pptSlides[i]]; currentSlideIndex = j; renderPptDeck(); }
async function promptAddSlide() {
  const v = await officeDialog({ title: 'New Slide', ok: 'Add', fields: [{ id: 'layout', label: 'Layout', type: 'select', value: 'content', options: Object.entries(PPT_LAYOUT_NAMES) }] });
  if (!v) return; saveCurrentSlide();
  const th = PptxPresentation.THEMES[pptThemeName]; let body = '<p>• Add bullet points here</p>', subtitle = 'Subtitle text';
  const body2 = v.layout === 'two' ? '<p>• Column 2 point</p>' : '';
  if (v.layout === 'two') body = '<p>• Column 1 point</p>';
  if (['blank', 'title', 'section', 'titleOnly'].includes(v.layout)) body = ''; if (['blank', 'content', 'two', 'titleOnly'].includes(v.layout)) subtitle = '';
  pptSlides.push({ layout: v.layout, title: v.layout === 'blank' ? '' : `Slide ${pptSlides.length + 1}`, subtitle, titleSize: v.layout === 'title' ? 44 : 36, subtitleSize: 20, body, body2, notes: '', bg: pptSlides[currentSlideIndex] ? pptSlides[currentSlideIndex].bg : '#ffffff', textColor: pptSlides[currentSlideIndex] ? pptSlides[currentSlideIndex].textColor : undefined, shapes: [], transition: pptSlides[currentSlideIndex] ? pptSlides[currentSlideIndex].transition : '' });
  currentSlideIndex = pptSlides.length - 1; renderPptDeck();
}
// slide show: shapes overlay, transitions, speaker notes
(function slideshowExt() {
  const modal = document.getElementById('slideshow-modal'), content = document.getElementById('slideshow-content');
  const ov = document.createElement('div'); ov.id = 'show-shapes'; ov.style.cssText = `position:absolute;left:50%;top:50%;width:${SLIDE_W}px;height:${SLIDE_H}px;margin:-${SLIDE_H / 2}px 0 0 -${SLIDE_W / 2}px;pointer-events:none;transform-origin:center;`; modal.appendChild(ov);
  const notes = document.createElement('div'); notes.id = 'show-notes'; notes.style.cssText = 'display:none;position:absolute;left:0;right:0;bottom:36px;max-height:25vh;overflow:auto;padding:10px 20px;background:rgba(15,23,42,.92);color:#e2e8f0;font:14px system-ui;white-space:pre-wrap'; modal.appendChild(notes);
  window.__showEls = { ov, notes, content };
})();
const _renderSlideShowCurrent = renderSlideShowCurrent;
renderSlideShowCurrent = function () {
  _renderSlideShowCurrent();
  const { ov, notes, content } = window.__showEls, s = pptSlides[slideShowIndex]; if (!s) return;
  const sc = Math.min(window.innerWidth / SLIDE_W, (window.innerHeight - 30) / SLIDE_H); ov.style.transform = `scale(${sc})`;
  const sb = content.querySelector('#show-body'), old2 = content.querySelector('#show-body2'); if (old2) old2.remove();
  if (sb && s.layout === 'two') { sb.style.display = 'grid'; sb.style.gridTemplateColumns = '1fr 1fr'; sb.style.gap = '40px'; const left = sb.innerHTML; sb.innerHTML = `<div>${left}</div><div id="show-body2">${s.body2 || ''}</div>`; }
  ov.innerHTML = (s.shapes || []).map((sh) => `<div style="position:absolute;left:${sh.x}px;top:${sh.y}px;width:${sh.w}px;height:${Math.max(2, sh.h)}px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:${sh.size || 18}px;color:${sh.color || (sh.kind === 'textbox' ? '#fff' : '#fff')};white-space:pre-wrap">${sh.kind === 'image' ? `<img src="${sh.src}" style="width:100%;height:100%">` : (sh.kind === 'textbox' ? '' : shapeSvg(sh))}<span style="position:relative">${escHtml(sh.text || '')}</span></div>`).join('');
  notes.textContent = s.notes || '(no notes)';
  const cls = s.transition && s.transition !== 'cut' ? 'tr-' + s.transition : '';
  [content, ov].forEach((el) => { el.className = el.className.replace(/\btr-\w+/g, '').trim(); void el.offsetWidth; if (cls) el.classList.add(cls); });
  if (s.textColor && /^#/.test(s.textColor) && s.bg && s.bg !== '#ffffff') { document.getElementById('show-title').style.color = s.textColor; }
};
const _handleSlideShowKey = handleSlideShowKey;
handleSlideShowKey = function (event) {
  if (event.key.toLowerCase() === 'n') { const n = window.__showEls.notes; n.style.display = n.style.display === 'none' ? 'block' : 'none'; return; }
  if (event.key === 'Home') { slideShowIndex = 0; renderSlideShowCurrent(); return; }
  if (event.key === 'End') { slideShowIndex = pptSlides.length - 1; renderSlideShowCurrent(); return; }
  _handleSlideShowKey(event);
};
function pptExportDeck() { saveCurrentSlide(); return new PptxPresentation({ slides: pptSlides.map((s) => Object.assign({}, s, { background: s.bg || s.background })), theme: pptThemeName }); }
(function buildPptRibbon() {
  const th = Object.entries(PptxPresentation.THEMES).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
  const tr = ['', ...PptxPresentation.TRANSITIONS].map((t) => `<option value="${t}">${t ? t[0].toUpperCase() + t.slice(1) : 'None'}</option>`).join('');
  mkRibbonGroup('ribbon-home', `<div style="display:flex;gap:3px;margin-bottom:2px"><button class="btn-tool-mini" onclick="moveSlide(-1)" title="Move slide up">▲ Slide</button><button class="btn-tool-mini" onclick="moveSlide(1)" title="Move slide down">▼ Slide</button><select class="tool-select" id="ppt-theme" title="Theme" onchange="pptApplyTheme(this.value)">${th}</select><select class="tool-select" id="ppt-layout" title="Slide layout" onchange="pptSetLayout(this.value)">${Object.entries(PPT_LAYOUT_NAMES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></div>
    <div style="display:flex;gap:3px;align-items:center"><span style="font-size:11px;color:#666">Transition:</span><select class="tool-select" id="ppt-transition" onchange="pptSetTransition(this.value)">${tr}</select><button class="btn-tool-mini" onclick="pptSetTransition(document.getElementById('ppt-transition').value,true)">All</button></div>`, ['ppt'], 'group-ppt-design');
  mkRibbonGroup('ribbon-home', `<div style="display:flex;gap:3px;align-items:center;margin-bottom:2px"><span style="font-size:11px;color:#666">Shape:</span><input type="color" class="tool-color" title="Fill" onchange="pptShapeProp('fill',this.value)" value="#4472c4"><input type="color" class="tool-color" title="Outline" onchange="pptShapeProp('stroke',this.value)" value="#1f2937"><input type="color" class="tool-color" title="Text color" onchange="pptShapeProp('color',this.value)" value="#ffffff"></div><div style="display:flex;gap:3px"><button class="btn-tool-mini" onclick="pptShapeOrder('front')">⬆ Front</button><button class="btn-tool-mini" onclick="pptShapeOrder('back')">⬇ Back</button><button class="btn-tool-mini" onclick="pptDuplicateShape()" title="Duplicate (Ctrl+D)">⧉</button><button class="btn-tool-mini" onclick="pptDeleteShape()" title="Delete shape">🗑</button></div>`, ['ppt'], 'group-ppt-shape');
  mkRibbonGroup('ribbon-insert', `<span style="font-size:11px;color:#666">More:</span><button class="btn-tool-mini" onclick="addSlideShape('triangle')" title="Triangle">△</button><button class="btn-tool-mini" onclick="addSlideShape('diamond')" title="Diamond">◇</button><button class="btn-tool-mini" onclick="addSlideShape('roundRect')" title="Rounded rectangle">▢</button><button class="btn-tool-mini" onclick="addSlideShape('line')" title="Line">／</button>`, ['ppt'], 'group-ppt-insert-shapes');
  const tabInsertTable = document.querySelector('#ribbon-insert .ribbon-group'); if (tabInsertTable) tabInsertTable.dataset.apps = 'word';
  const paperGroups = ['group-word-art-borders']; paperGroups.forEach((id) => { const g = document.getElementById(id); if (g) g.dataset.apps = 'word'; });
  document.querySelectorAll('#ribbon-layout .ribbon-group').forEach((g) => { if (!g.dataset.apps && !/^group-ppt/.test(g.id)) g.dataset.apps = 'word'; });
})();

// ====================================================================== PDF
let pdfUndoStack = [];
const pdfPageNo = () => Math.max(0, (parseInt((document.getElementById('pdf-page') || {}).value, 10) || 1) - 1);
const pdfNum = (id, d) => { const v = parseFloat((document.getElementById(id) || {}).value); return Number.isFinite(v) ? v : d; };
function flash(msg) { const el = document.getElementById('save-status-indicator'); if (el) { el.textContent = msg; clearTimeout(flash.t); flash.t = setTimeout(() => { el.textContent = 'AutoSaved'; }, 3500); } }
function pdfSetBytes(bytes, name) {
  currentPdfFile = { name: name || currentPdfFile.name || 'Untitled.pdf', dataUrl: bytesToDataUrl(bytes) };
  const v = document.getElementById('pdf-viewer'); if (v) v.src = currentPdfFile.dataUrl;
  pdfRefreshInfo(); updateStatus();
}
async function pdfRefreshInfo() {
  const info = document.getElementById('pdf-info'); if (!info) return;
  if (!currentPdfFile.dataUrl) { info.textContent = 'No PDF loaded — open one or create a new PDF'; return; }
  try { const doc = await MelPdfDocument.load(dataUrlToBytes(currentPdfFile.dataUrl)); const n = doc.getPageCount(), i = Math.min(pdfPageNo(), n - 1), sz = doc.getPage(i).getSize(); pdfPageSize = { width: sz.width, height: sz.height }; { const pad = document.getElementById('pdf-pad'); if (pad) pad.style.height = Math.round(64 * sz.height / sz.width) + 'px'; } const pg = document.getElementById('pdf-page'); if (pg) { pg.max = n; if (+pg.value > n) pg.value = n; } info.textContent = `${n} page${n === 1 ? '' : 's'} · page ${i + 1}: ${Math.round(sz.width)} × ${Math.round(sz.height)} pt · rotation ${doc.getPage(i).getRotation().angle}°`; } catch (e) { info.textContent = 'Unreadable PDF: ' + e.message; }
}
async function pdfMutate(fn) {
  try {
    if (!currentPdfFile.dataUrl) await pdfNewBlank(true);
    const doc = await MelPdfDocument.load(dataUrlToBytes(currentPdfFile.dataUrl));
    pdfUndoStack.push(currentPdfFile.dataUrl); if (pdfUndoStack.length > 25) pdfUndoStack.shift();
    await fn(doc);
    pdfSetBytes(await doc.save());
    return true;
  } catch (e) { pdfUndoStack.pop(); alert('PDF operation failed: ' + e.message); return false; }
}
async function pdfNewBlank(silent) { const { doc } = await MelPdfDocument.create(); currentPdfFile = { name: 'Untitled.pdf', dataUrl: '' }; pdfSetBytes(await doc.save(), 'Untitled.pdf'); if (!silent) pdfUndoStack = []; }
function pdfUndo() { const prev = pdfUndoStack.pop(); if (!prev) return; currentPdfFile.dataUrl = prev; const v = document.getElementById('pdf-viewer'); if (v) v.src = prev; pdfRefreshInfo(); }
const pdfRotate = (d) => pdfMutate(async (doc) => MelPdfDocument.rotatePage(doc, pdfPageNo(), d));
const pdfDeletePage = () => pdfMutate(async (doc) => { MelPdfDocument.deletePage(doc, pdfPageNo()); });
async function pdfMovePage(dir) { const i = pdfPageNo(); if (await pdfMutate(async (doc) => { if (i + dir < 0 || i + dir >= doc.getPageCount()) throw new Error('Page is already at the ' + (dir < 0 ? 'start' : 'end')); MelPdfDocument.movePage(doc, i, i + dir); })) document.getElementById('pdf-page').value = i + dir + 1; pdfRefreshInfo(); }
const pdfAddBlank = () => pdfMutate(async (doc) => MelPdfDocument.insertBlankPage(doc, pdfPageNo() + 1));
async function pdfMergeDialog() {
  const v = await officeDialog({ title: 'Merge PDF', ok: 'Merge', fields: [{ id: 'file', label: 'PDF to append', type: 'file', accept: '.pdf,application/pdf' }], validate: (v) => (v.file ? '' : 'Choose a PDF file') }); if (!v) return;
  const bytes = new Uint8Array(await readFileAs(v.file, 'buf')); await pdfMutate(async (doc) => { const n = await MelPdfDocument.merge(doc, bytes); flash(`Appended ${n} pages`); });
}
function pdfParseRange(text, total) { const out = new Set(); String(text).split(',').forEach((part) => { const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part); if (!m) throw new Error('Invalid page range: ' + part); const a = +m[1], b = m[2] ? +m[2] : a; for (let i = Math.min(a, b); i <= Math.max(a, b); i++) { if (i < 1 || i > total) throw new Error('Page ' + i + ' is out of range (1-' + total + ')'); out.add(i - 1); } }); return [...out].sort((a, b) => a - b); }
async function pdfExtractDialog() {
  if (!currentPdfFile.dataUrl) return;
  const doc = await MelPdfDocument.load(dataUrlToBytes(currentPdfFile.dataUrl));
  const v = await officeDialog({ title: 'Extract pages', ok: 'Extract & download', fields: [{ id: 'range', label: `Pages (1-${doc.getPageCount()})`, type: 'text', value: String(pdfPageNo() + 1) }, { id: 'del', label: 'Also remove them from this document', type: 'checkbox', value: false }] }); if (!v) return;
  try { const idx = pdfParseRange(v.range, doc.getPageCount()); const out = await MelPdfDocument.extractPages(doc, idx); downloadBlob(new Blob([await out.save()], { type: 'application/pdf' }), (currentPdfFile.name || 'document').replace(/\.pdf$/i, '') + '-extract.pdf'); if (v.del) await pdfMutate(async (d) => { if (idx.length >= d.getPageCount()) throw new Error('Cannot remove every page'); idx.slice().reverse().forEach((i) => d.removePage(i)); }); } catch (e) { alert(e.message); }
}
async function pdfSplitZip() {
  if (!currentPdfFile.dataUrl) return;
  const doc = await MelPdfDocument.load(dataUrlToBytes(currentPdfFile.dataUrl)), parts = await MelPdfDocument.split(doc), zip = new (require('jszip'))(), base = (currentPdfFile.name || 'document').replace(/\.pdf$/i, '');
  for (let i = 0; i < parts.length; i++) zip.file(`${base}-page${String(i + 1).padStart(3, '0')}.pdf`, await parts[i].save());
  downloadBlob(new Blob([await zip.generateAsync({ type: 'uint8array' })], { type: 'application/zip' }), base + '-pages.zip'); flash(`Split into ${parts.length} files`);
}
let pdfPageSize = { width: 595, height: 842 };
// Page map: drag on the mini page to set the x / y / width / height fields for the next annotation
function pdfPadInit() {
  const pad = document.getElementById('pdf-pad'); if (!pad || pad.dataset.wired) return; pad.dataset.wired = '1';
  let start = null; const box = pad.querySelector('div');
  const pt = (e) => { const r = pad.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * pdfPageSize.width, y: (1 - Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))) * pdfPageSize.height }; };
  const apply = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y); const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = Math.round(v); }; set('pdf-edit-x', x); set('pdf-edit-y', y); set('pdf-edit-w', Math.max(4, w)); set('pdf-edit-h', Math.max(4, h)); box.style.cssText = `position:absolute;border:1px solid #2563eb;background:rgba(37,99,235,.2);left:${(x / pdfPageSize.width) * 100}%;bottom:${(y / pdfPageSize.height) * 100}%;width:${(Math.max(4, w) / pdfPageSize.width) * 100}%;height:${(Math.max(4, h) / pdfPageSize.height) * 100}%`; };
  pad.addEventListener('pointerdown', (e) => { start = pt(e); pad.setPointerCapture(e.pointerId); apply(start, start); });
  pad.addEventListener('pointermove', (e) => { if (start) apply(start, pt(e)); });
  pad.addEventListener('pointerup', () => { start = null; });
}
function pdfAnnotate() {
  const tool = document.getElementById('pdf-tool').value, p = pdfPageNo(), x = pdfNum('pdf-edit-x', 72), y = pdfNum('pdf-edit-y', 700), w = pdfNum('pdf-edit-w', 200), h = pdfNum('pdf-edit-h', 24), col = document.getElementById('pdf-color').value, text = document.getElementById('pdf-edit-text').value, size = pdfNum('pdf-edit-size', 24);
  if ((tool === 'text' || tool === 'stamp') && !text) { alert('Enter the text first.'); return; }
  return pdfMutate(async (doc) => {
    if (tool === 'text') await MelPdfDocument.freeText(doc, p, { text, x, y, size: Math.min(size, 72), color: col });
    else if (tool === 'ink') { const pts = []; for (let i = 0; i <= 24; i++) pts.push({ x: x + (w * i) / 24, y: y + (h / 2) * (1 + Math.sin((i / 24) * Math.PI * 4)) }); MelPdfDocument.freehand(doc, p, pts, { color: col }); }
    else if (tool === 'highlight') MelPdfDocument.highlight(doc, p, { x, y, width: w, height: h, color: col });
    else if (tool === 'rectangle') MelPdfDocument.rectangle(doc, p, { x, y, width: w, height: h, color: col });
    else if (tool === 'ellipse') MelPdfDocument.ellipse(doc, p, { x, y, width: w, height: h, color: col });
    else if (tool === 'line') MelPdfDocument.line(doc, p, { x1: x, y1: y, x2: x + w, y2: y + h, color: col });
    else if (tool === 'stamp') await MelPdfDocument.stamp(doc, p, { text, x, y, size, color: col, rotate: 20 });
  });
}
async function pdfAnnotationsDialog() {
  if (!currentPdfFile.dataUrl) return;
  const doc = await MelPdfDocument.load(dataUrlToBytes(currentPdfFile.dataUrl)), list = MelPdfDocument.listAnnotations(doc).filter((a) => a.type !== 'Widget' && a.type !== 'Link');
  if (!list.length) { await officeDialog({ title: 'Annotations', ok: null, fields: [{ id: 'n', type: 'note', note: 'This PDF has no annotations.' }] }); return; }
  const v = await officeDialog({ title: 'Annotations', ok: 'Delete selected', fields: [{ id: 'which', label: 'Annotation', type: 'select', value: '0', options: list.map((a, i) => [String(i), `p.${a.page + 1} · ${a.type}${a.contents ? ' — ' + a.contents.slice(0, 30) : ''}`]) }] }); if (!v) return;
  const a = list[+v.which]; await pdfMutate((d) => MelPdfDocument.removeAnnotation(d, a.page, a.index));
}
async function applyPdfTextEdit(text, x, y, size) { return pdfMutate(async (doc) => { const font = await doc.embedFont(StandardFonts.HelveticaBold); doc.getPage(pdfPageNo()).drawText(text, { x, y, size, font }); }); }
async function handlePdfTextEdit() { const text = (document.getElementById('pdf-edit-text') || {}).value || ''; if (!text) { alert('Enter overlay text first.'); return; } await applyPdfTextEdit(text, pdfNum('pdf-edit-x', 72), pdfNum('pdf-edit-y', 700), pdfNum('pdf-edit-size', 24)); }
async function pdfWatermarkDialog() { const v = await officeDialog({ title: 'Watermark', ok: 'Apply', fields: [{ id: 't', label: 'Text', type: 'text', value: 'CONFIDENTIAL' }, { id: 's', label: 'Size', type: 'number', value: 64 }, { id: 'c', label: 'Color', type: 'color', value: '#9ca3af' }] }); if (v && v.t) await pdfMutate((doc) => MelPdfDocument.watermark(doc, v.t, { size: v.s || 64, color: v.c })); }
async function pdfPageNumbersDialog() { const v = await officeDialog({ title: 'Page numbers', ok: 'Add', fields: [{ id: 'f', label: 'Format', type: 'text', value: 'Page {n} of {total}' }, { id: 's', label: 'Size', type: 'number', value: 10 }] }); if (v) await pdfMutate((doc) => MelPdfDocument.addPageNumbers(doc, { format: v.f, size: v.s || 10 })); }
async function pdfImageDialog() {
  const v = await officeDialog({ title: 'Insert image into page', ok: 'Insert', fields: [{ id: 'file', label: 'PNG / JPEG', type: 'file', accept: 'image/png,image/jpeg' }, { id: 'x', label: 'X (pt)', type: 'number', value: 72 }, { id: 'y', label: 'Y (pt)', type: 'number', value: 500 }, { id: 'w', label: 'Width (pt, optional)', type: 'number', value: '' }, { id: 'h', label: 'Height (pt, optional)', type: 'number', value: '' }], validate: (v) => (v.file ? '' : 'Choose an image') }); if (!v) return;
  const bytes = new Uint8Array(await readFileAs(v.file, 'buf')); await pdfMutate((doc) => MelPdfDocument.embedImage(doc, pdfPageNo(), bytes, { x: v.x, y: v.y, width: v.w || undefined, height: v.h || undefined }));
}
async function pdfMetadataDialog() {
  if (!currentPdfFile.dataUrl) return; const doc = await MelPdfDocument.load(dataUrlToBytes(currentPdfFile.dataUrl)), m = MelPdfDocument.getMetadata(doc);
  const v = await officeDialog({ title: 'Document properties', ok: 'Save', fields: [{ id: 'title', label: 'Title', type: 'text', value: m.title }, { id: 'author', label: 'Author', type: 'text', value: m.author }, { id: 'subject', label: 'Subject', type: 'text', value: m.subject }, { id: 'keywords', label: 'Keywords', type: 'text', value: m.keywords }] }); if (v) await pdfMutate(async (d) => MelPdfDocument.setMetadata(d, v));
}
async function pdfFormsDialog() {
  if (!currentPdfFile.dataUrl) return; const doc = await MelPdfDocument.load(dataUrlToBytes(currentPdfFile.dataUrl)), fields = MelPdfDocument.listFields(doc);
  if (!fields.length) { await officeDialog({ title: 'Form fields', ok: null, fields: [{ id: 'n', type: 'note', note: 'This PDF has no fillable form fields.' }] }); return; }
  const v = await officeDialog({ title: 'Fill form fields', ok: 'Fill', fields: fields.map((f, i) => (f.type === 'CheckBox' ? { id: 'f' + i, label: f.name, type: 'checkbox', value: false } : { id: 'f' + i, label: `${f.name} (${f.type})`, type: 'text', value: '' })) }); if (!v) return;
  await pdfMutate(async (d) => { fields.forEach((f, i) => { const val = v['f' + i]; if (val !== '' && val !== false) MelPdfDocument.fillField(d, f.name, val); else if (f.type === 'CheckBox') MelPdfDocument.fillField(d, f.name, false); }); });
}
async function pdfExtractTextDialog() {
  if (!currentPdfFile.dataUrl) return; const doc = await MelPdfDocument.load(dataUrlToBytes(currentPdfFile.dataUrl)), pages = MelPdfDocument.extractText(doc);
  const text = pages.map((t, i) => `--- Page ${i + 1} ---\n${t}`).join('\n\n');
  await officeDialog({ title: 'Extracted text', ok: 'Download .txt', fields: [{ id: 't', label: 'Text content (scanned pages have no text layer)', type: 'textarea', value: escHtml(text) }] }).then((v) => { if (v) downloadBlob(new Blob([text], { type: 'text/plain' }), (currentPdfFile.name || 'document').replace(/\.pdf$/i, '') + '.txt'); });
}
async function openPdfFile(file) {
  switchApp('pdf'); const dataUrl = await readFileAs(file, 'dataurl'); pdfUndoStack = [];
  currentPdfFile = { name: file.name, dataUrl }; const v = document.getElementById('pdf-viewer'); if (v) v.src = dataUrl; pdfRefreshInfo(); updateStatus();
}
(function buildPdfPanel() {
  const panel = document.getElementById('pdf-editor-panel'), cont = document.getElementById('pdf-container'); if (!panel) return;
  cont.style.flexDirection = 'column';
  panel.style.cssText = 'position:static;flex-direction:row;flex-wrap:wrap;align-items:center;gap:6px 10px;border-radius:0;border-width:0 0 1px 0;padding:6px 10px;width:auto;';
  const num = (id, v, w = 56) => `<input type="number" id="${id}" value="${v}" style="width:${w}px">`;
  panel.innerHTML = `<div class="pdf-editor-header">MelPDF</div>
  <label class="pdf-edit-field">Page ${num('pdf-page', 1, 48)}</label><span id="pdf-info" style="font-size:11px;color:#475569">No PDF loaded — open one or create a new PDF</span>
  <div style="display:flex;gap:3px;flex-wrap:wrap"><button class="btn-tool-mini" onclick="pdfNewBlank()">New</button><button class="btn-tool-mini" onclick="pdfRotate(-90)" title="Rotate left">⟲</button><button class="btn-tool-mini" onclick="pdfRotate(90)" title="Rotate right">⟳</button><button class="btn-tool-mini" onclick="pdfMovePage(-1)" title="Move page up">▲</button><button class="btn-tool-mini" onclick="pdfMovePage(1)" title="Move page down">▼</button><button class="btn-tool-mini" onclick="pdfAddBlank()">+ Blank</button><button class="btn-tool-mini" onclick="pdfDeletePage()">🗑 Page</button><button class="btn-tool-mini" onclick="pdfMergeDialog()">Merge…</button><button class="btn-tool-mini" onclick="pdfExtractDialog()">Extract…</button><button class="btn-tool-mini" onclick="pdfSplitZip()">Split ZIP</button></div>
  <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap"><select id="pdf-tool" class="tool-select"><option value="text">Text</option><option value="highlight">Highlight</option><option value="rectangle">Rectangle</option><option value="ellipse">Ellipse</option><option value="line">Line</option><option value="ink">Freehand wave</option><option value="stamp">Stamp</option></select>
  <input type="text" id="pdf-edit-text" placeholder="Text / stamp" style="width:120px">${num('pdf-edit-size', 24, 44)}x${num('pdf-edit-x', 72)}y${num('pdf-edit-y', 700)}w${num('pdf-edit-w', 200)}h${num('pdf-edit-h', 24)}<input type="color" id="pdf-color" class="tool-color" value="#ef4444"><button class="btn-tool-mini" id="btn-pdf-add-text" onclick="pdfAnnotate()">Apply</button><button class="btn-tool-mini" onclick="pdfAnnotationsDialog()">Annotations…</button></div>
  <div id="pdf-pad" title="Drag to choose where the next annotation goes" style="position:relative;width:64px;height:90px;border:1px solid #94a3b8;background:#fff;cursor:crosshair;touch-action:none"><div></div></div>
  <div style="display:flex;gap:3px;flex-wrap:wrap"><button class="btn-tool-mini" onclick="pdfWatermarkDialog()">Watermark</button><button class="btn-tool-mini" onclick="pdfPageNumbersDialog()">Page #</button><button class="btn-tool-mini" onclick="pdfImageDialog()">Image…</button><button class="btn-tool-mini" onclick="pdfFormsDialog()">Forms…</button><button class="btn-tool-mini" onclick="pdfExtractTextDialog()">Text…</button><button class="btn-tool-mini" onclick="pdfMetadataDialog()">Properties…</button><button class="btn-tool-mini" onclick="pdfUndo()">↶ Undo</button><button class="app-btn" id="btn-pdf-save" onclick="savePdfDocument()">Save PDF</button></div>`;
  const pg = document.getElementById('pdf-page'); pg.onchange = pdfRefreshInfo; pdfPadInit();
})();

// ====================================================================== file operations
const _unusedOld = null;
async function exportNativeFile() {
  if (currentApp === 'pdf') { await savePdfDocument(); return; }
  try {
    if (currentApp === 'word') {
      const buf = await (await wordBuildDocx()).exportBuffer();
      downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), (currentFileName && /\.docx$/i.test(currentFileName) ? currentFileName : 'MelDocs-Document.docx'));
    } else if (currentApp === 'excel') {
      if (xlEditing) { const td = document.getElementById('cell-' + xlEditing); if (td) td.blur(); }
      const buf = await xlWorkbook().exportBuffer();
      downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), (currentFileName && /\.xlsx$/i.test(currentFileName) ? currentFileName : 'MelXL-Workbook.xlsx'));
    } else if (currentApp === 'ppt') {
      const buf = await pptExportDeck().exportBuffer();
      downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }), (currentFileName && /\.pptx$/i.test(currentFileName) ? currentFileName : 'MelSlideshows-Deck.pptx'));
    }
    flash('Exported');
  } catch (e) { alert('Export failed: ' + e.message); }
}
async function handleFileOpen(event) {
  const file = event.target.files[0]; if (!file) return; const name = file.name.toLowerCase(); currentFileName = file.name;
  try {
    if (name.endsWith('.docx')) {
      switchApp('word'); const doc = await DocxDocument.fromBuffer(await readFileAs(file, 'buf'));
      document.getElementById('doc-canvas').innerHTML = doc.toEditorHtml() || '<p><br></p>';
      wordHF = { header: doc.header || '', footer: doc.footer || '', pageNumbers: false };
      const t = doc.page.margins.top; wordPage = { size: doc.page.size, landscape: doc.page.landscape, margins: t <= 900 ? 'narrow' : t >= 2000 ? 'wide' : 'normal' };
      applyPageLayout(); handleWordInput(); updateStatus(); flash('Opened ' + file.name);
    } else if (name.endsWith('.xlsx')) {
      switchApp('excel'); const wb = await XlsxSpreadsheet.fromBuffer(await readFileAs(file, 'buf'));
      excelSheets = {}; excelMeta = {};
      wb.sheets.forEach((sh) => { const cells = {}; Object.entries(sh.cells).forEach(([k, c]) => { const cell = Object.assign({}, c); if (cell.formula && !String(cell.formula).startsWith('=')) cell.formula = '=' + cell.formula; if (cell.formula) cell.value = ''; cells[k] = cell; }); excelSheets[sh.name] = cells; excelMeta[sh.name] = { colWidths: sh.colWidths || {}, merges: sh.merges || [], freeze: sh.freeze || null, cf: sh.cf || [], hiddenRows: sh.hiddenRows || [], filter: sh.filter && !sh.filter.none ? sh.filter : null }; });
      currentSheetName = Object.keys(excelSheets)[0]; xlUndo = []; xlRedo = []; renderSheetTabs(); recalcExcelGrid(); selectCell('A1'); flash(`Opened ${file.name}: ${wb.sheets.length} sheet(s)`);
    } else if (name.endsWith('.csv') || name.endsWith('.tsv')) {
      switchApp('excel'); let text = await readFileAs(file, 'text'); if (name.endsWith('.tsv')) text = text.replace(/\t/g, ','); importCsvText(text, file.name); flash('Imported ' + file.name);
    } else if (name.endsWith('.pptx')) {
      switchApp('ppt'); const deck = await PptxPresentation.fromBuffer(await readFileAs(file, 'buf'));
      pptSlides = deck.slides.map((s) => Object.assign({}, s, { bg: s.bg || s.background || '#ffffff', shapes: s.shapes || [], layout: s.layout || 'content' })); currentSlideIndex = 0; renderPptDeck(); flash(`Opened ${file.name}: ${pptSlides.length} slide(s)`);
    } else if (name.endsWith('.pdf')) { await openPdfFile(file); }
    else if (/\.(html?|txt|md)$/.test(name)) {
      switchApp('word'); const t = await readFileAs(file, 'text'); const c = document.getElementById('doc-canvas');
      if (/\.html?$/.test(name)) { const m = /<body[^>]*>([\s\S]*)<\/body>/i.exec(t); c.innerHTML = m ? m[1] : t; } else c.innerHTML = t.split(/\r?\n/).map((l) => `<p>${l ? escHtml(l) : '<br>'}</p>`).join('');
      handleWordInput();
    } else alert('Unsupported file type: ' + file.name);
  } catch (err) { alert(`Failed to open ${file.name}: ${err.message}`); }
  event.target.value = '';
}
function newDocument() {
  if (!confirm(`Start new ${currentApp.toUpperCase()} project?`)) return; currentFileName = null;
  if (currentApp === 'word') { document.getElementById('doc-canvas').innerHTML = '<h1>New Document</h1><p>Type your content here...</p>'; wordHF = { header: '', footer: '', pageNumbers: false }; wordPage = { size: 'letter', landscape: false, margins: 'normal' }; applyPageLayout(); handleWordInput(); }
  else if (currentApp === 'excel') { excelSheets = { Sheet1: {} }; excelMeta = { Sheet1: {} }; currentSheetName = 'Sheet1'; xlUndo = []; xlRedo = []; renderSheetTabs(); recalcExcelGrid(); selectCell('A1'); }
  else if (currentApp === 'ppt') { pptSlides = [{ layout: 'title', title: 'New Presentation', subtitle: 'Subtitle', titleSize: 36, subtitleSize: 20, body: '<p>• Bullet point</p>', notes: '', bg: '#ffffff', shapes: [], transition: '' }]; currentSlideIndex = 0; pptThemeName = 'office'; renderPptDeck(); }
  else if (currentApp === 'pdf') pdfNewBlank();
}
window.addEventListener('DOMContentLoaded', () => {
  applyPageLayout(); applyAppVisibility(currentApp); pdfRefreshInfo(); handleWordInput();
  const tabs = document.getElementById('sheet-tabs-list'); if (tabs) renderSheetTabs();
});
if (document.readyState !== 'loading') { applyAppVisibility(currentApp); }
