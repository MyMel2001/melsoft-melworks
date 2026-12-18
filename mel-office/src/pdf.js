// MelOffice PDF Editing Engine (pdf-lib backed)
// Supports loading existing PDFs, adding text overlays, embedding images, and saving.
const { PDFDocument, StandardFonts } = require('pdf-lib');

const PDF_MIME = 'application/pdf';

class MelPdfDocument {
  static async load(bytes) {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    return doc;
  }

  static async create({ pageSize = { width: 595.28, height: 841.89 } } = {}) {
    const doc = await PDFDocument.create();
    const page = doc.addPage([pageSize.width, pageSize.height]);
    return { doc, page };
  }

  static async addText(doc, { text, x, y, size = 12, pageIndex = 0, bold = false }) {
    const page = doc.getPage(pageIndex);
    const font = await doc.embedFont(bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica);
    page.drawText(text, { x, y, size, font });
    return page;
  }

  static async addImage(doc, { imageBytes, x, y, width, height, pageIndex = 0 }) {
    const image = await doc.embedPng(imageBytes);
    const page = doc.getPage(pageIndex);
    page.drawImage(image, { x, y, width, height });
    return page;
  }

  static async save(doc) {
    return await doc.save();
  }

  static async saveToDataUrl(doc) {
    const bytes = await doc.save();
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
    }
    return 'data:' + PDF_MIME + ';base64,' + btoa(bin);
  }

  static async loadFromDataUrl(dataUrl) {
    const base64 = dataUrl.split(',')[1] || '';
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return MelPdfDocument.load(bytes);
  }
}

// ---- Page management, annotations and text extraction ----
const { degrees, rgb, PDFName, PDFRawStream, decodePDFRawStream, PDFArray, PDFRef } = require('pdf-lib');

const hexToRgb = (h, def = [1, 1, 0]) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return rgb(...def); const n = parseInt(m[1], 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };


const { PDFString, PDFHexString } = require('pdf-lib');
const rgbArr = (h, def) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return def; const n = parseInt(m[1], 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((v) => +v.toFixed(4)); };
const pdfStr = (t) => '(' + String(t).replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, (ch) => '\\' + ('000' + (ch.charCodeAt(0) & 255).toString(8)).slice(-3)) + ')';
// Register an annotation dictionary with a normal-appearance form XObject drawn in page coordinates
function addAnnot(doc, pageIndex, entries, rect, content, { opacity = 1, multiply = false, font = null } = {}) {
  const ctx = doc.context, page = doc.getPage(pageIndex);
  const gs = ctx.obj({ Type: 'ExtGState', CA: opacity, ca: opacity, BM: multiply ? 'Multiply' : 'Normal' });
  const resDict = { ExtGState: { GS: gs } };
  if (font) resDict.Font = { F1: font.ref };
  const stream = ctx.stream(content, { Type: 'XObject', Subtype: 'Form', BBox: rect, Resources: ctx.obj(resDict) });
  const dict = Object.assign({ Type: 'Annot', Rect: rect, F: 4, AP: { N: ctx.register(stream) } }, entries);
  if (typeof dict.Contents === 'string') dict.Contents = PDFHexString.fromText(dict.Contents);
  dict.M = PDFString.of('D:' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z');
  const ref = ctx.register(ctx.obj(dict));
  page.node.addAnnot(ref);
  return ref;
}

Object.assign(MelPdfDocument, {
  pageCount(doc) { return doc.getPageCount(); },
  rotatePage(doc, index, delta = 90) { const p = doc.getPage(index); p.setRotation(degrees(((p.getRotation().angle + delta) % 360 + 360) % 360)); },
  deletePage(doc, index) { if (doc.getPageCount() <= 1) throw new Error('A PDF must keep at least one page'); doc.removePage(index); },
  movePage(doc, from, to) {
    const n = doc.getPageCount();
    if (from < 0 || from >= n || to < 0 || to >= n || from === to) return;
    const page = doc.getPage(from);
    doc.removePage(from);
    doc.insertPage(to, page);
  },
  async insertBlankPage(doc, index, size) { const ref = doc.getPageCount() ? doc.getPage(Math.min(index, doc.getPageCount() - 1)).getSize() : { width: 595.28, height: 841.89 }; doc.insertPage(index, size ? [size.width, size.height] : [ref.width, ref.height]); },
  async merge(docA, bytesB) { const b = await PDFDocument.load(bytesB, { ignoreEncryption: true }); const pages = await docA.copyPages(b, b.getPageIndices()); pages.forEach((p) => docA.addPage(p)); return pages.length; },
  // Returns a new document containing the 0-based page indices
  async extractPages(doc, indices) { const out = await PDFDocument.create(); const pages = await out.copyPages(doc, indices); pages.forEach((p) => out.addPage(p)); return out; },
  async split(doc) { const out = []; for (let i = 0; i < doc.getPageCount(); i++) out.push(await MelPdfDocument.extractPages(doc, [i])); return out; },
  // Real annotation objects (/Annot with an appearance stream), so viewers keep them selectable and editable
  highlight(doc, pageIndex, { x, y, width, height, color = '#ffff00', opacity = 0.4, contents = '' }) {
    const c = rgbArr(color, [1, 1, 0]);
    return addAnnot(doc, pageIndex, { Subtype: 'Highlight', C: c, CA: opacity, QuadPoints: [x, y + height, x + width, y + height, x, y, x + width, y], Contents: contents },
      [x, y, x + width, y + height], `/GS gs ${c.join(' ')} rg ${x} ${y} ${width} ${height} re f`, { opacity, multiply: true });
  },
  rectangle(doc, pageIndex, { x, y, width, height, color = '#ef4444', fill = null, thickness = 2, contents = '' }) {
    const c = rgbArr(color, [1, 0, 0]), t = thickness / 2, f = fill ? rgbArr(fill, [1, 1, 1]) : null;
    return addAnnot(doc, pageIndex, Object.assign({ Subtype: 'Square', C: c, BS: { W: thickness, S: 'S' }, Contents: contents }, f ? { IC: f } : {}),
      [x - t, y - t, x + width + t, y + height + t], `/GS gs ${c.join(' ')} RG ${f ? f.join(' ') + ' rg ' : ''}${thickness} w ${x} ${y} ${width} ${height} re ${f ? 'B' : 'S'}`, { opacity: 1 });
  },
  ellipse(doc, pageIndex, { x, y, width, height, color = '#ef4444', thickness = 2, contents = '' }) {
    const c = rgbArr(color, [1, 0, 0]), t = thickness / 2, k = 0.5522847498, rx = width / 2, ry = height / 2, cx = x + rx, cy = y + ry;
    const path = `${cx + rx} ${cy} m ${cx + rx} ${cy + k * ry} ${cx + k * rx} ${cy + ry} ${cx} ${cy + ry} c ${cx - k * rx} ${cy + ry} ${cx - rx} ${cy + k * ry} ${cx - rx} ${cy} c ${cx - rx} ${cy - k * ry} ${cx - k * rx} ${cy - ry} ${cx} ${cy - ry} c ${cx + k * rx} ${cy - ry} ${cx + rx} ${cy - k * ry} ${cx + rx} ${cy} c`;
    return addAnnot(doc, pageIndex, { Subtype: 'Circle', C: c, BS: { W: thickness, S: 'S' }, Contents: contents },
      [x - t, y - t, x + width + t, y + height + t], `/GS gs ${c.join(' ')} RG ${thickness} w ${path} S`, { opacity: 1 });
  },
  line(doc, pageIndex, { x1, y1, x2, y2, color = '#ef4444', thickness = 2, contents = '' }) {
    const c = rgbArr(color, [1, 0, 0]), t = thickness;
    return addAnnot(doc, pageIndex, { Subtype: 'Line', C: c, L: [x1, y1, x2, y2], BS: { W: thickness, S: 'S' }, Contents: contents },
      [Math.min(x1, x2) - t, Math.min(y1, y2) - t, Math.max(x1, x2) + t, Math.max(y1, y2) + t], `/GS gs ${c.join(' ')} RG ${thickness} w ${x1} ${y1} m ${x2} ${y2} l S`, { opacity: 1 });
  },
  freehand(doc, pageIndex, points, { color = '#ef4444', thickness = 2, contents = '' } = {}) {
    const c = rgbArr(color, [1, 0, 0]), xs = points.map((p) => p.x), ys = points.map((p) => p.y), t = thickness;
    const flat = []; points.forEach((p) => flat.push(p.x, p.y));
    return addAnnot(doc, pageIndex, { Subtype: 'Ink', C: c, InkList: [flat], BS: { W: thickness, S: 'S' }, Contents: contents },
      [Math.min(...xs) - t, Math.min(...ys) - t, Math.max(...xs) + t, Math.max(...ys) + t],
      `/GS gs ${c.join(' ')} RG ${thickness} w 1 J 1 j ${points.map((p, i) => `${p.x} ${p.y} ${i ? 'l' : 'm'}`).join(' ')} S`, { opacity: 1 });
  },
  // Free text box (type on the page); returns the annotation ref
  async freeText(doc, pageIndex, { text, x, y, size = 12, color = '#111827', width }) {
    const font = await doc.embedFont(StandardFonts.Helvetica), c = rgbArr(color, [0, 0, 0]);
    const lines = String(text).split('\n'), w = width || Math.max(...lines.map((l) => font.widthOfTextAtSize(l, size))) + 6, h = lines.length * size * 1.2 + 4;
    const body = `BT /F1 ${size} Tf ${c.join(' ')} rg ${size * 1.2} TL ${x + 3} ${y + h - size - 1} Td ${lines.map((l) => `${pdfStr(l)} Tj T*`).join(' ')} ET`;
    return addAnnot(doc, pageIndex, { Subtype: 'FreeText', DA: PDFString.of(`/Helv ${size} Tf ${c.join(' ')} rg`), Contents: text },
      [x, y, x + w, y + h], `/GS gs ${body}`, { opacity: 1, font });
  },
  async stamp(doc, pageIndex, { text, x, y, size = 48, color = '#ef4444', rotate = 0, opacity = 0.5 }) {
    const font = await doc.embedFont(StandardFonts.HelveticaBold), c = rgbArr(color, [1, 0, 0]);
    const w = font.widthOfTextAtSize(text, size), h = size, a = rotate * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
    const xs = [0, w * cos, -h * sin, w * cos - h * sin].map((v) => x + v), ys = [0, w * sin, h * cos, w * sin + h * cos].map((v) => y + v);
    const body = `/GS gs ${c.join(' ')} rg ${c.join(' ')} RG ${Math.max(1, size / 24)} w BT /F1 ${size} Tf ${cos.toFixed(5)} ${sin.toFixed(5)} ${(-sin).toFixed(5)} ${cos.toFixed(5)} ${x} ${y} Tm 1 Tr ${pdfStr(text)} Tj ET`.replace(' 1 Tr', ' 2 Tr');
    return addAnnot(doc, pageIndex, { Subtype: 'Stamp', Name: 'Draft', Contents: text, C: c, CA: opacity },
      [Math.min(...xs) - 2, Math.min(...ys) - 2, Math.max(...xs) + 2, Math.max(...ys) + 2], body, { opacity, font });
  },
  listAnnotations(doc) {
    const out = [];
    doc.getPages().forEach((p, pi) => {
      const arr = p.node.Annots(); if (!arr) return;
      for (let i = 0; i < arr.size(); i++) {
        const d = doc.context.lookup(arr.get(i)); if (!d || !d.get) continue;
        const sub = d.get(PDFName.of('Subtype')), r = d.get(PDFName.of('Rect')), ct = d.get(PDFName.of('Contents'));
        out.push({ page: pi, index: i, type: sub ? sub.decodeText ? sub.decodeText() : String(sub).replace('/', '') : '', rect: r && r.asArray ? r.asArray().map((n) => n.asNumber()) : null, contents: ct && ct.decodeText ? ct.decodeText() : '' });
      }
    });
    return out;
  },
  removeAnnotation(doc, pageIndex, index) { const arr = doc.getPage(pageIndex).node.Annots(); if (arr && index >= 0 && index < arr.size()) arr.remove(index); },
  async watermark(doc, text, { size = 64, color = '#9ca3af', opacity = 0.3 } = {}) { const font = await doc.embedFont(StandardFonts.HelveticaBold); doc.getPages().forEach((p) => { const { width, height } = p.getSize(); const w = font.widthOfTextAtSize(text, size); p.drawText(text, { x: width / 2 - (w / 2) * Math.cos(Math.PI / 4), y: height / 2 - (w / 2) * Math.sin(Math.PI / 4), size, font, color: hexToRgb(color, [.6, .6, .6]), rotate: degrees(45), opacity }); }); },
  async addPageNumbers(doc, { size = 10, format = 'Page {n} of {total}' } = {}) { const font = await doc.embedFont(StandardFonts.Helvetica); const total = doc.getPageCount(); doc.getPages().forEach((p, i) => { const t = format.replace('{n}', i + 1).replace('{total}', total); const w = font.widthOfTextAtSize(t, size); p.drawText(t, { x: (p.getWidth() - w) / 2, y: 20, size, font, color: rgb(.3, .3, .3) }); }); },
  async embedImage(doc, pageIndex, bytes, { x, y, width, height }) {
    const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
    const img = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    const dims = img.scale(1);
    const w = width || Math.min(300, dims.width), h = height || (w * dims.height) / dims.width;
    doc.getPage(pageIndex).drawImage(img, { x, y, width: w, height: h });
  },
  setMetadata(doc, { title, author, subject, keywords } = {}) { if (title !== undefined) doc.setTitle(title); if (author !== undefined) doc.setAuthor(author); if (subject !== undefined) doc.setSubject(subject); if (keywords !== undefined) doc.setKeywords(String(keywords).split(',').map((s) => s.trim()).filter(Boolean)); },
  getMetadata(doc) { return { title: doc.getTitle() || '', author: doc.getAuthor() || '', subject: doc.getSubject() || '', keywords: doc.getKeywords() || '', pages: doc.getPageCount() }; },
  // Form fields (AcroForm)
  listFields(doc) { try { return doc.getForm().getFields().map((f) => ({ name: f.getName(), type: f.constructor.name.replace('PDF', '') })); } catch (e) { return []; } },
  fillField(doc, name, value) {
    const f = doc.getForm().getField(name), t = f.constructor.name;
    if (t === 'PDFTextField') f.setText(String(value));
    else if (t === 'PDFCheckBox') { if (value && value !== 'false') f.check(); else f.uncheck(); }
    else if (t === 'PDFDropdown' || t === 'PDFRadioGroup') f.select(String(value));
    else throw new Error('Unsupported field type ' + t);
  },
  // Text extraction: a content-stream interpreter that follows fonts (ToUnicode CMaps, Differences, composite fonts),
  // text positioning (Td/TD/Tm/T*), form XObjects and kerning. Returns one string per page.
  extractText(doc) {
    const ctx = doc.context;
    const dictOf = (o) => { const v = o && ctx.lookup(o); return v && v.dict ? v.dict : v; };
    const get = (d, k) => (d && d.get ? ctx.lookup(d.get(PDFName.of(k))) : undefined);
    const bytesOf = (st) => { try { return Buffer.from(st instanceof PDFRawStream ? decodePDFRawStream(st).decode() : st.getUnencodedContents ? st.getUnencodedContents() : st.getContents()); } catch (e) { return Buffer.alloc(0); } };
    const GLYPHS = { space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: "'", parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-', minus: '-', period: '.', slash: '/', colon: ':', semicolon: ';', less: '<', equal: '=', greater: '>', question: '?', at: '@', bracketleft: '[', backslash: '\\', bracketright: ']', asciicircum: '^', underscore: '_', grave: '`', braceleft: '{', bar: '|', braceright: '}', asciitilde: '~', bullet: '•', endash: '–', emdash: '—', quoteleft: '‘', quoteright: '’', quotedblleft: '“', quotedblright: '”', ellipsis: '…', fi: 'fi', fl: 'fl', Euro: '€', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', eacute: 'é', egrave: 'è', agrave: 'à', aacute: 'á', ccedilla: 'ç', udieresis: 'ü', odieresis: 'ö', adieresis: 'ä', germandbls: 'ß', ntilde: 'ñ' };
    const CP1252 = { 0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ' };
    const glyphChar = (n) => { if (GLYPHS[n] !== undefined) return GLYPHS[n]; if (/^uni[0-9A-Fa-f]{4}$/.test(n)) return String.fromCharCode(parseInt(n.slice(3), 16)); if (/^[A-Za-z]$/.test(n)) return n; return ''; };
    const hexUtf16 = (h) => { let t = ''; for (let i = 0; i + 3 < h.length + 1; i += 4) t += String.fromCharCode(parseInt(h.substr(i, 4).padEnd(4, '0'), 16)); return t; };
    const fontCache = new Map();
    const loadFont = (fd) => {
      if (fontCache.has(fd)) return fontCache.get(fd);
      const f = { bytes: 1, map: null, simple: null };
      const sub = get(fd, 'Subtype'), isType0 = sub && String(sub) === '/Type0';
      if (isType0) f.bytes = 2;
      const tu = get(fd, 'ToUnicode');
      if (tu && tu.contents !== undefined || (tu && tu.getContents)) {
        const src = bytesOf(tu).toString('latin1'); f.map = new Map();
        const cs = /begincodespacerange\s*<([0-9a-fA-F]+)>/.exec(src); if (cs) f.bytes = Math.max(1, cs[1].length / 2);
        let m; const bf = /beginbfchar([\s\S]*?)endbfchar/g;
        while ((m = bf.exec(src))) { const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g; let q; while ((q = re.exec(m[1]))) f.map.set(parseInt(q[1], 16), hexUtf16(q[2])); }
        const br = /beginbfrange([\s\S]*?)endbfrange/g;
        while ((m = br.exec(src))) {
          const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g; let q;
          while ((q = re.exec(m[1]))) {
            const lo = parseInt(q[1], 16), hi = parseInt(q[2], 16);
            if (q[3][0] === '[') { const items = q[3].match(/<([0-9a-fA-F]*)>/g) || []; items.forEach((it, i) => f.map.set(lo + i, hexUtf16(it.slice(1, -1)))); }
            else { const base = hexUtf16(q[3].slice(1, -1)); for (let c = lo; c <= hi && c - lo < 65536; c++) f.map.set(c, base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + (c - lo))); }
          }
        }
      }
      if (!f.map) {
        const enc = get(fd, 'Encoding'); f.simple = new Map();
        const diff = enc && enc.get ? get(enc, 'Differences') : null;
        if (diff && diff.asArray) { let code = 0; for (const it of diff.asArray()) { if (it.asNumber) code = it.asNumber(); else if (it.decodeText) f.simple.set(code++, glyphChar(it.decodeText())); else if (it.toString) { const nm = String(it).replace(/^\//, ''); f.simple.set(code++, glyphChar(nm)); } } }
      }
      fontCache.set(fd, f); return f;
    };
    const decode = (f, str) => {
      let out = '';
      if (f.bytes > 1) { for (let i = 0; i + f.bytes <= str.length; i += f.bytes) { let c = 0; for (let k = 0; k < f.bytes; k++) c = c * 256 + str.charCodeAt(i + k); out += f.map && f.map.has(c) ? f.map.get(c) : (f.map ? '' : String.fromCharCode(c)); } return out; }
      for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); out += f.map && f.map.has(c) ? f.map.get(c) : f.simple && f.simple.has(c) ? f.simple.get(c) : CP1252[c] || String.fromCharCode(c); }
      return out;
    };
    // content stream tokenizer
    const tokenize = (src) => {
      const toks = []; let i = 0; const n = src.length; const ws = /[\s\0]/, delim = /[()<>\[\]{}\/%]/;
      while (i < n) {
        const ch = src[i];
        if (ws.test(ch)) { i++; continue; }
        if (ch === '%') { while (i < n && src[i] !== '\n' && src[i] !== '\r') i++; continue; }
        if (ch === '(') { let depth = 1, j = i + 1, s = ''; while (j < n && depth) { const c = src[j]; if (c === '\\') { const nx = src[j + 1]; const m = /^[0-7]{1,3}/.exec(src.slice(j + 1, j + 4)); if (m) { s += String.fromCharCode(parseInt(m[0], 8) & 255); j += 1 + m[0].length; continue; } const map = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }; if (nx === '\n') { j += 2; continue; } s += map[nx] !== undefined ? map[nx] : nx; j += 2; continue; } if (c === '(') depth++; else if (c === ')') { depth--; if (!depth) break; } s += c; j++; } toks.push({ t: 's', v: s }); i = j + 1; continue; }
        if (ch === '<' && src[i + 1] === '<') { toks.push({ t: 'op', v: '<<' }); i += 2; continue; }
        if (ch === '>' && src[i + 1] === '>') { toks.push({ t: 'op', v: '>>' }); i += 2; continue; }
        if (ch === '<') { const j = src.indexOf('>', i); const h = src.slice(i + 1, j).replace(/\s+/g, ''); let s = ''; for (let k = 0; k < h.length; k += 2) s += String.fromCharCode(parseInt(h.substr(k, 2).padEnd(2, '0'), 16)); toks.push({ t: 's', v: s }); i = j + 1; continue; }
        if (ch === '[' || ch === ']') { toks.push({ t: ch }); i++; continue; }
        if (ch === '/') { let j = i + 1; while (j < n && !ws.test(src[j]) && !delim.test(src[j])) j++; toks.push({ t: 'n', v: src.slice(i + 1, j) }); i = j; continue; }
        let j = i; while (j < n && !ws.test(src[j]) && !delim.test(src[j])) j++;
        if (j === i) { i++; continue; }
        const w = src.slice(i, j);
        if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) toks.push({ t: 'num', v: parseFloat(w) }); else toks.push({ t: 'op', v: w });
        i = j;
        if (w === 'BI') { const e = src.indexOf('EI', i); i = e < 0 ? n : e + 2; }
      }
      return toks;
    };
    const run = (bytes, resources, st, seen) => {
      const toks = tokenize(bytes.toString('latin1')); let stack = [], arr = null, out = '';
      const fonts = resources && get(resources, 'Font'), xobjs = resources && get(resources, 'XObject');
      const newline = () => { if (out && !out.endsWith('\n')) out += '\n'; };
      const moveTo = () => {};
      // Compare where this string starts with where the previous one ended (a rough advance of half an em per glyph)
      const show = (s) => {
        const t = st.font ? decode(st.font, s) : s;
        if (st.hasPos) { if (Math.abs(st.ty - st.y) > Math.max(1, st.size * 0.4)) newline(); else if (st.tx - st.x > st.size * 0.25 && out && !/\s$/.test(out) && !/^\s/.test(t)) out += ' '; }
        out += t; st.y = st.ty; st.x = st.tx + t.length * st.size * 0.5; st.tx = st.x; st.hasPos = true;
      };
      for (const tk of toks) {
        if (tk.t === '[') { arr = []; continue; }
        if (tk.t === ']') { stack.push({ t: 'arr', v: arr || [] }); arr = null; continue; }
        if (tk.t !== 'op') { (arr || stack).push(tk); continue; }
        const op = tk.v, a = stack;
        const num = (i) => (a[i] && a[i].t === 'num' ? a[i].v : 0);
        switch (op) {
          case 'BT': st.lx = 0; st.ly = 0; st.tx = 0; st.ty = 0; break;
          case 'ET': break;
          case 'Tf': { const nm = a[a.length - 2], sz = a[a.length - 1]; st.size = sz && sz.t === 'num' ? Math.abs(sz.v) || st.size : st.size; const fd = nm && fonts && get(fonts, nm.v); st.font = fd ? loadFont(fd) : null; break; }
          case 'TL': st.leading = num(0); break;
          case 'Td': st.lx += num(0); st.ly += num(1); st.tx = st.lx; st.ty = st.ly; moveTo(st.tx, st.ty); break;
          case 'TD': st.leading = -num(1); st.lx += num(0); st.ly += num(1); st.tx = st.lx; st.ty = st.ly; moveTo(st.tx, st.ty); break;
          case 'Tm': st.lx = st.tx = num(4); st.ly = st.ty = num(5); moveTo(st.tx, st.ty); break;
          case 'T*': st.ly -= st.leading || st.size * 1.2; st.tx = st.lx; st.ty = st.ly; moveTo(st.tx, st.ty); break;
          case 'Tj': if (a[0] && a[0].t === 's') show(a[0].v); break;
          case "'": st.ly -= st.leading || st.size * 1.2; st.tx = st.lx; st.ty = st.ly; moveTo(st.tx, st.ty); if (a[0] && a[0].t === 's') show(a[0].v); break;
          case '"': st.ly -= st.leading || st.size * 1.2; st.tx = st.lx; st.ty = st.ly; moveTo(st.tx, st.ty); if (a[2] && a[2].t === 's') show(a[2].v); break;
          case 'TJ': { const items = a[0] && a[0].t === 'arr' ? a[0].v : []; for (const it of items) { if (it.t === 's') show(it.v); else if (it.t === 'num' && it.v < -200 && out && !/\s$/.test(out)) out += ' '; } break; }
          case 'Do': {
            const nm = a[a.length - 1], xo = nm && xobjs && get(xobjs, nm.v);
            if (xo && xo.dict && !seen.has(xo)) {
              const sub = get(xo.dict, 'Subtype');
              if (sub && String(sub) === '/Form') { seen.add(xo); const r = get(xo.dict, 'Resources') || resources; newline(); out += run(bytesOf(xo), r, Object.assign({}, st, { hasPos: false }), seen); newline(); seen.delete(xo); }
            }
            break;
          }
          default: break;
        }
        stack = [];
      }
      return out;
    };
    return doc.getPages().map((page) => {
      const contents = page.node.Contents();
      const streams = !contents ? [] : contents instanceof PDFArray ? contents.asArray().map((r) => ctx.lookup(r)) : [contents];
      const bytes = Buffer.concat(streams.map((st) => Buffer.concat([bytesOf(st), Buffer.from('\n')])));
      const text = run(bytes, page.node.Resources(), { font: null, size: 12, leading: 0, lx: 0, ly: 0, tx: 0, ty: 0, x: 0, y: 0, hasPos: false }, new Set());
      return text.replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
    });
  }
});

module.exports = { MelPdfDocument, PDFDocument, StandardFonts, hexToRgb };
