// MelVU Studio Client Application Engine
// Documents, Normal / HTML Tags (WYSIWYG) / Source / Preview editing modes, element properties.

let mvDocs = [];
let mvActive = -1;
let mvDoc = null;
let mvLanguage = 'html';
let mvFileName = 'untitled.html';
let mvDirty = false;
let mvMode = 'normal';

const mvEl = (id) => document.getElementById(id);
const VOID_TAGS = ['img', 'br', 'hr', 'input', 'meta', 'link'];
const BADGE_TAGS = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div', 'span', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'td', 'th',
  'a', 'b', 'strong', 'i', 'em', 'u', 'blockquote', 'pre', 'form', 'section', 'article', 'header', 'footer', 'nav', 'main', 'aside', 'code', 'label', 'button'];

function mvSafeRequire(name) {
  try { return (typeof require === 'function') ? require(name) : null; } catch (e) { return null; }
}
function mvElectron() {
  const e = mvSafeRequire('electron');
  return e && e.ipcRenderer ? e : null;
}

function mvDocText() { return mvDoc ? mvDoc.getText() : ''; }

function updateStatus(message) {
  const statusEl = mvEl('melvu-status');
  if (statusEl) statusEl.textContent = message || 'MelVU | No document open';
}

function updateLang() {
  const langEl = mvEl('melvu-lang');
  if (langEl) langEl.textContent = String(mvLanguage || 'html').toUpperCase();
}

// ---------- documents / tabs ----------
function mvSyncGlobals() {
  const d = mvDocs[mvActive];
  mvDoc = d ? d.doc : null;
  mvLanguage = d ? d.language : 'html';
  mvFileName = d ? d.name : 'untitled.html';
  mvDirty = d ? d.dirty : false;
}

function mvRenderTabs() {
  const el = mvEl('mv-doctabs');
  if (!el) return;
  el.innerHTML = mvDocs.map((d, i) => '<div class="mv-doctab' + (i === mvActive ? ' mv-on' : '') + '" data-i="' + i + '"><span>' + mvEsc(d.name) + (d.dirty ? ' •' : '') + '</span><span class="mv-x" data-x="' + i + '">×</span></div>').join('');
}

function mvEsc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function setDoc(text, language, fileName, filePath) {
  const lang = language || window.MelEditor.detectLanguageFromContent(text) || 'html';
  const entry = { name: fileName || 'untitled.html', path: filePath || null, language: lang, dirty: false, doc: new window.MelEditor.EditorDoc(text, lang) };
  mvDocs.push(entry);
  mvActive = mvDocs.length - 1;
  mvSyncGlobals();
  mvRenderTabs();
  mvApplyModeAvailability();
  if (!mvIsHtml() && (mvMode === 'normal' || mvMode === 'tags')) mvMode = 'source';
  mvShowMode();
  updateLang();
  updateStatus('MelVU | ' + mvFileName);
}

function mvSwitchDoc(i) {
  if (i < 0 || i >= mvDocs.length) return;
  mvCommitVisual();
  mvActive = i;
  mvSyncGlobals();
  mvRenderTabs();
  mvApplyModeAvailability();
  if (!mvIsHtml() && (mvMode === 'normal' || mvMode === 'tags')) mvMode = 'source';
  mvShowMode();
  updateLang();
  updateStatus('MelVU | ' + mvFileName);
}

function mvCloseDoc(i) {
  const d = mvDocs[i];
  if (d && d.dirty && !window.confirm('Close "' + d.name + '" without saving?')) return;
  mvDocs.splice(i, 1);
  if (mvDocs.length === 0) { mvActive = -1; melvuNewFile(); return; }
  mvActive = Math.min(i <= mvActive ? Math.max(0, mvActive - 1) : mvActive, mvDocs.length - 1);
  mvSyncGlobals();
  mvRenderTabs();
  mvShowMode();
}

function mvMarkDirty() {
  if (mvDocs[mvActive]) mvDocs[mvActive].dirty = true;
  mvDirty = true;
  mvRenderTabs();
}

function defaultDocText() {
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>Untitled</title>\n</head>\n<body>\n  <h1>Hello MelVU</h1>\n  <p>Start typing here, or switch to Source to edit the HTML directly.</p>\n</body>\n</html>\n';
}

function melvuNewFile() {
  setDoc(defaultDocText(), 'html', 'untitled' + (mvDocs.length ? mvDocs.length + 1 : '') + '.html');
}

// ---------- modes ----------
function mvIsHtml() { return mvLanguage === 'html'; }

function mvApplyModeAvailability() {
  const html = mvIsHtml();
  ['normal', 'tags'].forEach((m) => { const b = mvEl('mv-mode-' + m); if (b) { b.disabled = !html; b.style.opacity = html ? '' : '.4'; } });
  const tb = mvEl('mv-toolbar');
  if (tb) tb.style.opacity = html ? '' : '.5';
}

function mvSetMode(mode) {
  if ((mode === 'normal' || mode === 'tags') && !mvIsHtml()) { updateStatus('MelVU | Visual editing is only available for HTML documents'); return; }
  mvCommitVisual();
  mvMode = mode;
  mvShowMode();
}

function mvShowMode() {
  ['normal', 'tags', 'source', 'preview'].forEach((m) => mvEl('mv-mode-' + m).classList.toggle('mv-mode-on', m === mvMode));
  const visual = mvMode === 'normal' || mvMode === 'tags';
  mvEl('mv-view-visual').style.display = visual ? '' : 'none';
  mvEl('mv-view-source').style.display = mvMode === 'source' ? '' : 'none';
  mvEl('mv-view-preview').style.display = mvMode === 'preview' ? '' : 'none';
  if (!mvDoc) return;
  if (visual) mvLoadVisual();
  else if (mvMode === 'source') mvLoadSource();
  else updatePreview();
  mvUpdateCrumbs(null);
}

// ---------- visual (WYSIWYG) ----------
function mvTagCss() {
  let css = '';
  for (const t of BADGE_TAGS) {
    css += t + '::before{content:"' + t + '";}' + t + '::after{content:"/' + t + '";}';
  }
  const sel = BADGE_TAGS.map((t) => t + '::before,' + t + '::after').join(',');
  css += sel + '{display:inline-block;font:9px/12px Consolas,monospace;background:#fff3a8;color:#5a4a00;border:1px solid #d8c24a;border-radius:3px;padding:0 3px;margin:0 2px;vertical-align:middle;font-weight:400;font-style:normal;text-decoration:none;}';
  css += 'img,hr,input,br{outline:1px dashed #d8c24a;}';
  return css;
}

function mvInjectEditStyle(html) {
  const style = '<style id="mv-inj">html{cursor:text}body{min-height:100vh;}' + (mvMode === 'tags' ? mvTagCss() : '') + '</style>';
  if (/<\/head>/i.test(html)) return html.replace(/<\/head>/i, style + '</head>');
  if (/<body[\s>]/i.test(html)) return html.replace(/<body[^>]*>/i, (m) => m);
  return style + html;
}

function mvVisualDoc() {
  const f = mvEl('melvu-visual');
  return f && f.contentDocument ? f.contentDocument : null;
}

function mvLoadVisual() {
  const f = mvEl('melvu-visual');
  const text = mvDocText();
  const hasHtmlTag = /<\s*html[\s>]/i.test(text);
  const full = hasHtmlTag ? text : '<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>' + text + '</body></html>';
  f.onload = () => {
    const d = f.contentDocument;
    if (!d) return;
    d.designMode = 'on';
    try { d.execCommand('styleWithCSS', false, true); } catch (e) { /* older engines */ }
    const onChange = () => mvVisualChanged();
    d.addEventListener('input', onChange);
    d.addEventListener('keyup', mvSelectionChanged);
    d.addEventListener('mouseup', mvSelectionChanged);
    d.addEventListener('selectionchange', mvSelectionChanged);
    d.addEventListener('click', (ev) => { const a = ev.target.closest && ev.target.closest('a'); if (a) ev.preventDefault(); });
    d.addEventListener('keydown', (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); melvuSaveFile(); }
    });
  };
  f.srcdoc = mvInjectEditStyle(full);
}

function mvSerializeVisual() {
  const d = mvVisualDoc();
  if (!d || !d.documentElement) return null;
  const clone = d.documentElement.cloneNode(true);
  const inj = clone.querySelector('#mv-inj');
  if (inj) inj.remove();
  const original = mvDocText();
  const dt = original.match(/^\s*<!doctype[^>]*>/i);
  const hasHtmlTag = /<\s*html[\s>]/i.test(original);
  if (!hasHtmlTag) return clone.querySelector('body').innerHTML;
  return (dt ? dt[0].trim() : '<!DOCTYPE html>') + '\n' + clone.outerHTML + '\n';
}

function mvVisualChanged() {
  if (!mvDoc) return;
  const html = mvSerializeVisual();
  if (html === null) return;
  mvDoc.text = html; // direct write: the browser's own undo stack handles visual undo
  mvMarkDirty();
}

function mvCommitVisual() {
  if (mvDoc && (mvMode === 'normal' || mvMode === 'tags')) {
    const html = mvSerializeVisual();
    if (html !== null && html !== mvDoc.getText()) mvDoc.setText(html);
  }
}

function mvCmd(cmd, value) {
  const f = mvEl('melvu-visual');
  const d = mvVisualDoc();
  if (!d || mvMode === 'source' || mvMode === 'preview') { updateStatus('MelVU | Switch to Normal or Tags view to format text'); return; }
  f.contentWindow.focus();
  d.execCommand(cmd, false, value === undefined ? null : value);
  mvVisualChanged();
  mvSelectionChanged();
}

function mvFormatBlock(tag) { mvCmd('formatBlock', '<' + tag + '>'); }

function mvInsertLink() {
  const url = window.prompt('Link URL', 'https://');
  if (url) mvCmd('createLink', url);
}

function mvInsertImage() {
  const url = window.prompt('Image URL', 'https://');
  if (url) mvCmd('insertImage', url);
}

function mvInsertTable() {
  const rows = parseInt(window.prompt('Rows', '2'), 10);
  const cols = parseInt(window.prompt('Columns', '2'), 10);
  if (!rows || !cols || rows < 1 || cols < 1 || rows > 50 || cols > 20) return;
  let html = '<table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;width:100%"><tbody>';
  for (let r = 0; r < rows; r++) {
    html += '<tr>';
    for (let c = 0; c < cols; c++) html += '<td>&nbsp;</td>';
    html += '</tr>';
  }
  html += '</tbody></table><p></p>';
  mvCmd('insertHTML', html);
}

// selection → breadcrumbs, properties, toolbar state
function mvSelectedElement() {
  const d = mvVisualDoc();
  if (!d) return null;
  const sel = d.getSelection();
  if (!sel || !sel.anchorNode) return null;
  let n = sel.anchorNode;
  if (n.nodeType === 3) n = n.parentElement;
  return n || null;
}

function mvSelectionChanged() {
  const el = mvSelectedElement();
  mvUpdateCrumbs(el);
  mvUpdateProps(el);
  const d = mvVisualDoc();
  if (!d) return;
  document.querySelectorAll('.mv-tb[data-cmd]').forEach((b) => {
    let on = false;
    try { on = d.queryCommandState(b.dataset.cmd); } catch (e) { on = false; }
    b.classList.toggle('mv-active', !!on && !['unlink', 'removeFormat', 'insertHorizontalRule', 'outdent', 'indent'].includes(b.dataset.cmd));
  });
  try {
    const v = String(d.queryCommandValue('formatBlock') || '').toLowerCase().replace(/[<>]/g, '');
    const sel = mvEl('mv-block');
    if (sel && [...sel.options].some((o) => o.value === v)) sel.value = v;
  } catch (e) { /* ignore */ }
}

function mvUpdateCrumbs(el) {
  const box = mvEl('mv-crumbs');
  if (!box) return;
  if (!el || !(mvMode === 'normal' || mvMode === 'tags')) { box.innerHTML = '<span style="color:#777">' + (mvMode === 'source' ? 'Line ' + mvCursorLine() : '') + '</span>'; return; }
  const chain = [];
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.unshift(n);
  box.innerHTML = chain.map((n, i) => '<span class="mv-crumb" data-i="' + i + '">&lt;' + n.tagName.toLowerCase() + '&gt;</span>').join('');
  box._chain = chain;
}

function mvUpdateProps(el) {
  const body = mvEl('mv-props-body');
  if (!body) return;
  if (!el || !el.tagName) { body.innerHTML = 'Select an element in Normal or Tags view.'; return; }
  const tag = el.tagName.toLowerCase();
  const fields = [['id', 'ID'], ['class', 'Class'], ['style', 'Style'], ['title', 'Title']];
  if (tag === 'a') fields.push(['href', 'Link (href)'], ['target', 'Target']);
  if (tag === 'img') fields.push(['src', 'Source'], ['alt', 'Alt text'], ['width', 'Width'], ['height', 'Height']);
  body.innerHTML = '<div class="mv-tagname">&lt;' + tag + '&gt;</div>' + fields.map(([a, label]) =>
    '<div class="mv-prop"><label>' + label + '</label><input data-attr="' + a + '" value="' + mvEsc(el.getAttribute(a) || '') + '"></div>').join('');
  body._el = el;
}

function mvBindUi() {
  mvEl('mv-props-body').addEventListener('input', (ev) => {
    const inp = ev.target.closest('input[data-attr]');
    const body = mvEl('mv-props-body');
    if (!inp || !body._el) return;
    if (inp.value === '') body._el.removeAttribute(inp.dataset.attr); else body._el.setAttribute(inp.dataset.attr, inp.value);
    mvVisualChanged();
  });
  mvEl('mv-crumbs').addEventListener('click', (ev) => {
    const c = ev.target.closest('.mv-crumb');
    const box = mvEl('mv-crumbs');
    if (!c || !box._chain) return;
    const el = box._chain[Number(c.dataset.i)];
    const d = mvVisualDoc();
    if (!el || !d) return;
    const r = d.createRange();
    r.selectNodeContents(el);
    const sel = d.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    mvSelectionChanged();
  });
  mvEl('mv-doctabs').addEventListener('click', (ev) => {
    const x = ev.target.closest('.mv-x');
    if (x) { mvCloseDoc(Number(x.dataset.x)); return; }
    const tab = ev.target.closest('.mv-doctab');
    if (tab) mvSwitchDoc(Number(tab.dataset.i));
  });
  document.querySelectorAll('.mv-tb[data-cmd]').forEach((b) => {
    b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the selection in the page
    b.addEventListener('click', () => mvCmd(b.dataset.cmd));
  });
  const ed = mvEl('melvu-editor');
  ed.addEventListener('input', onMelvuEditorInput);
  ed.addEventListener('change', onMelvuEditorInput);
  ed.addEventListener('scroll', mvSyncScroll);
  ed.addEventListener('keyup', () => mvUpdateCrumbs(null));
  ed.addEventListener('click', () => mvUpdateCrumbs(null));
  ed.addEventListener('keydown', (ev) => {
    if (ev.key === 'Tab') {
      ev.preventDefault();
      const s = ed.selectionStart, e = ed.selectionEnd;
      ed.value = ed.value.slice(0, s) + '  ' + ed.value.slice(e);
      ed.selectionStart = ed.selectionEnd = s + 2;
      onMelvuEditorInput();
    }
  });
  document.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); melvuSaveFile(); }
  });
}

// ---------- source view ----------
function mvHighlight(text, lang) {
  const e = mvEsc;
  if (lang === 'html') {
    return text.replace(/<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>|[^<]+|</g, (tok) => {
      if (tok.startsWith('<!--')) return '<span class="tk-com">' + e(tok) + '</span>';
      const m = tok.match(/^<(\/?)([a-zA-Z][\w:-]*)([\s\S]*?)(\/?)>$/);
      if (!m) return e(tok);
      const attrs = m[3].replace(/([\w:-]+)(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+)?/g, (_, n, eq, v) =>
        '<span class="tk-attr">' + e(n) + '</span>' + e(eq || '') + (v ? '<span class="tk-str">' + e(v) + '</span>' : ''));
      // attrs was built from raw text, so escape the leftovers (whitespace only) safely
      return '<span class="tk-tag">&lt;' + m[1] + e(m[2]) + '</span>' + attrs + '<span class="tk-tag">' + m[4] + '&gt;</span>';
    });
  }
  const kw = lang === 'css'
    ? null
    : /\b(const|let|var|function|return|if|else|for|while|class|new|import|export|from|def|func|package|type|struct|async|await|try|catch|throw|switch|case|break|continue|in|of|true|false|null|None|nil)\b/g;
  return text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|[^"'`/#\d]+|[\s\S]/g, (tok) => {
    if (/^(\/\*|\/\/)/.test(tok) || (tok[0] === '#' && lang !== 'css' && lang !== 'markdown')) return '<span class="tk-com">' + e(tok) + '</span>';
    if (/^["'`]/.test(tok)) return '<span class="tk-str">' + e(tok) + '</span>';
    if (/^\d/.test(tok)) return '<span class="tk-num">' + e(tok) + '</span>';
    let out = e(tok);
    if (kw) out = out.replace(kw, '<span class="tk-kw">$1</span>');
    return out;
  });
}

function mvRenderSource() {
  const ed = mvEl('melvu-editor');
  const text = ed.value;
  mvEl('mv-highlight').innerHTML = mvHighlight(text, mvLanguage) + '\n';
  const lines = text.split('\n').length;
  let g = '';
  for (let i = 1; i <= lines; i++) g += i + '\n';
  mvEl('mv-gutter').textContent = g;
  mvSyncScroll();
}

function mvSyncScroll() {
  const ed = mvEl('melvu-editor');
  const hl = mvEl('mv-highlight');
  hl.scrollTop = ed.scrollTop;
  hl.scrollLeft = ed.scrollLeft;
  mvEl('mv-gutter').scrollTop = ed.scrollTop;
}

function mvLoadSource() {
  const ed = mvEl('melvu-editor');
  ed.value = mvDocText();
  ed.dataset.language = mvLanguage;
  mvRenderSource();
}

function onMelvuEditorInput() {
  if (!mvDoc) return;
  const ed = mvEl('melvu-editor');
  mvDoc.setText(ed.value);
  mvMarkDirty();
  mvRenderSource();
}

function mvCursorLine() {
  const ed = mvEl('melvu-editor');
  const offset = ed ? (ed.selectionStart || 0) : 0;
  return mvDoc ? mvDoc.offsetToPosition(offset).line : 1;
}

// ---------- preview ----------
function buildPreviewDoc() {
  const text = mvDocText();
  const base = 'body{font-family:Segoe UI,Arial,sans-serif;padding:16px;margin:0;}';
  if (mvLanguage === 'markdown') {
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' + base + '</style></head><body>' + window.MelMarkdown.markdownToHtml(text) + '</body></html>';
  }
  if (mvLanguage === 'css') {
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' + base + '</style><style>' + text + '</style></head><body><h1>Heading</h1><p>Paragraph text with a <a href="#">link</a>.</p><ul><li>List item</li></ul></body></html>';
  }
  if (mvLanguage === 'javascript') {
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body><pre id="out"></pre><script>' + text.replace(/<\/script/gi, '<\\/script') + '<\/script></body></html>';
  }
  if (mvLanguage !== 'html') {
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' + base + '</style></head><body><pre>' + mvEsc(text) + '</pre></body></html>';
  }
  if (/<\s*html[\s>]/i.test(text)) return text; // the real document, untouched
  return '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' + base + '</style></head><body>' + text + '</body></html>';
}

function updatePreview() {
  const frame = mvEl('melvu-preview');
  if (frame) frame.srcdoc = buildPreviewDoc();
}

// ---------- files ----------
function triggerMelvuOpen() {
  const input = mvEl('melvu-file-input');
  if (input) input.click();
}

function handleMelvuFile(event) {
  const files = Array.from(event.target.files || []);
  files.forEach((file) => {
    const reader = new FileReader();
    reader.onload = function () {
      const text = String(reader.result || '');
      const language = window.MelEditor.detectLanguage(file.name) || 'html';
      const electron = mvSafeRequire('electron');
      let filePath = null;
      try { if (electron && electron.webUtils) filePath = electron.webUtils.getPathForFile(file) || null; } catch (e) { filePath = null; }
      setDoc(text, language, file.name, filePath);
    };
    reader.readAsText(file);
  });
  event.target.value = '';
}

function mvDownload(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function mvMarkSaved(name, filePath) {
  const d = mvDocs[mvActive];
  if (d) { d.dirty = false; d.name = name; if (filePath) d.path = filePath; }
  mvSyncGlobals();
  mvRenderTabs();
  updateStatus('MelVU | Saved ' + name);
}

function triggerMelvuSaveAs() {
  mvCommitVisual();
  const electron = mvElectron();
  if (!electron) { mvDownload(mvFileName, mvDocText()); mvMarkSaved(mvFileName); return; }
  electron.ipcRenderer.invoke('melvu:saveAs', mvFileName).then((filePath) => {
    if (!filePath) return;
    mvSafeRequire('fs').writeFileSync(filePath, mvDocText());
    mvMarkSaved(String(filePath).split(/[\\/]/).pop(), filePath);
  });
}

function melvuSaveFile() {
  if (!mvDoc) return;
  mvCommitVisual();
  const d = mvDocs[mvActive];
  const fs = mvElectron() ? mvSafeRequire('fs') : null;
  if (fs && d && d.path) {
    fs.writeFileSync(d.path, mvDocText());
    mvMarkSaved(d.name, d.path);
    return;
  }
  triggerMelvuSaveAs();
}

// ---------- editor actions ----------
function syncEditorFromDoc() {
  const editorEl = mvEl('melvu-editor');
  if (editorEl) editorEl.value = mvDoc ? mvDoc.getText() : '';
  return editorEl;
}

function mvRefreshAfterTextChange() {
  if (mvMode === 'source') { syncEditorFromDoc(); mvRenderSource(); }
  else if (mvMode === 'preview') updatePreview();
  else mvLoadVisual();
  mvMarkDirty();
}

function melvuEditorAction(action) {
  if (!mvDoc) { updateStatus('MelVU | No document open'); return; }
  const visual = mvMode === 'normal' || mvMode === 'tags';
  if (visual && (action === 'undo' || action === 'redo')) { mvCmd(action); return; }
  mvCommitVisual();
  const text = mvDoc.getText();
  if (action === 'undo' || action === 'redo') {
    const ok = action === 'undo' ? mvDoc.undo() : mvDoc.redo();
    mvRefreshAfterTextChange();
    updateStatus('MelVU | ' + (action === 'undo' ? 'Undo ' : 'Redo ') + (ok ? 'ok' : 'nothing to ' + action));
    return;
  }
  if (action === 'format') {
    mvDoc.setText(window.MelEditor.formatDocument(text, mvLanguage));
    mvRefreshAfterTextChange();
    updateStatus('MelVU | Formatted ' + String(mvLanguage).toUpperCase());
    return;
  }
  if (action === 'toggleComment') {
    const pos = mvDoc.positionToOffset({ line: mvCursorLine(), column: 1 });
    mvDoc.setText(window.MelEditor.toggleComment(text, pos, mvLanguage));
    mvRefreshAfterTextChange();
    updateStatus('MelVU | Toggled comment');
    return;
  }
  if (action === 'find') {
    const query = window.prompt('Find');
    if (query === null) return;
    const results = window.MelEditor.find(text, query, { regex: false });
    if (results.length && mvMode === 'source') {
      const first = results[0];
      const off = typeof first.index === 'number' ? first.index : (typeof first.start === 'number' ? first.start : 0);
      const ed = mvEl('melvu-editor');
      ed.focus();
      ed.setSelectionRange(off, off + query.length);
    }
    updateStatus('MelVU | Find "' + query + '": ' + results.length + ' match(es)');
    return;
  }
  if (action === 'replace') {
    const query = window.prompt('Find');
    if (query === null) return;
    const replacement = window.prompt('Replace with');
    if (replacement === null) return;
    mvDoc.setText(window.MelEditor.replaceAll(text, query, replacement, { regex: false }));
    mvRefreshAfterTextChange();
    updateStatus('MelVU | Replaced occurrences of "' + query + '"');
    return;
  }
  if (action === 'gotoLine') {
    const line = parseInt(window.prompt('Go to line'), 10);
    if (!line || line < 1) { updateStatus('MelVU | Invalid line number'); return; }
    mvSetMode('source');
    const offset = mvDoc.positionToOffset({ line: line, column: 1 });
    const ed = mvEl('melvu-editor');
    ed.focus();
    ed.setSelectionRange(offset, offset);
    updateStatus('MelVU | Line ' + line);
    return;
  }
  updateStatus('MelVU | Unknown editor action: ' + action);
}

function melvuTogglePanels() {
  const p = mvEl('mv-props');
  if (p) p.classList.toggle('melvu-hidden');
}

function melvuAbout() {
  window.alert('MelVU - Visual Web Studio\nNormal / HTML Tags / Source / Preview editing, element properties, DreamWeaver-class CSS and VSCode-class code editing.');
}

document.addEventListener('DOMContentLoaded', function () {
  mvBindUi();
  melvuNewFile();
});
