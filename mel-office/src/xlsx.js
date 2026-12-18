// MelOffice SpreadsheetML (ECMA-376 sml) Reader & Writer: multi-sheet workbooks, cell styles, number formats,
// column widths, merged cells, frozen panes and a full formula engine (see formula.js).
const OPCContainer = require('./opc');
const MelFormula = require('./formula');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16))).replace(/&amp;/g, '&');
const BUILTIN_FMT = { 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yyyy h:mm', 49: '@' };
const STYLE_KEYS = ['bold', 'italic', 'underline', 'strike', 'color', 'fill', 'align', 'valign', 'wrap', 'fmt', 'border', 'size', 'font'];

class XlsxSpreadsheet {
  constructor(options = {}) {
    const defaults = {
      'A1': { value: 'Item', bold: true }, 'B1': { value: 'Quantity', bold: true }, 'C1': { value: 'Unit Price', bold: true }, 'D1': { value: 'Total', bold: true },
      'A2': { value: 'MelWorks Pro' }, 'B2': { value: 5 }, 'C2': { value: 99.99 }, 'D2': { formula: 'B2*C2', value: 499.95 },
      'A3': { value: 'MelDraw Studio' }, 'B3': { value: 10 }, 'C3': { value: 49.99 }, 'D3': { formula: 'B3*C3', value: 499.90 },
      'A4': { value: 'Sum Total', bold: true }, 'D4': { formula: 'SUM(D2:D3)', value: 999.85, bold: true }
    };
    if (Array.isArray(options.sheets) && options.sheets.length) {
      this.sheets = options.sheets.map((s, i) => ({ name: s.name || 'Sheet' + (i + 1), cells: s.cells || {}, colWidths: s.colWidths || {}, merges: s.merges || [], freeze: s.freeze || null, cf: s.cf || [], hiddenRows: s.hiddenRows || [], filter: s.filter || null }));
    } else {
      this.sheets = [{ name: options.sheetName || 'Sheet1', cells: options.cells || defaults, colWidths: options.colWidths || {}, merges: options.merges || [], freeze: options.freeze || null, cf: options.cf || [], hiddenRows: options.hiddenRows || [], filter: options.filter || null }];
    }
    this.current = 0;
  }

  get sheetName() { return this.sheets[0].name; }
  set sheetName(v) { this.sheets[0].name = v; }
  get cells() { return this.sheets[0].cells; }
  set cells(v) { this.sheets[0].cells = v; }

  static colToNumber(col) { let n = 0; for (const ch of col.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }
  static numberToCol(num) { let s = ''; while (num > 0) { const m = (num - 1) % 26; s = String.fromCharCode(65 + m) + s; num = Math.floor((num - 1) / 26); } return s; }
  static parseCoord(ref) { const m = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(ref); return m ? { col: m[1].toUpperCase(), colNum: XlsxSpreadsheet.colToNumber(m[1]), row: parseInt(m[2], 10) } : null; }

  getSheet(name) { if (name == null) return this.sheets[this.current]; return this.sheets.find((s) => s.name.toLowerCase() === String(name).toLowerCase()) || null; }

  // ---- formula evaluation (delegates to MelFormula) ----
  makeContext(sheet, visited, coord) {
    const self = this;
    const p = coord ? XlsxSpreadsheet.parseCoord(coord) : null;
    return {
      row: p ? p.row : 1, col: p ? p.colNum : 1, maxRow: 5000,
      getCell(sheetName, c) { const sh = sheetName ? self.getSheet(sheetName) : sheet; if (!sh) return MelFormula.E.REF; return self.cellValueIn(sh, c.toUpperCase(), visited); }
    };
  }
  cellValueIn(sheet, coord, visited) {
    const key = sheet.name + '!' + coord;
    if (visited.has(key)) return MelFormula.E.CIRC;
    const cell = sheet.cells[coord];
    if (!cell) return '';
    if (cell.formula) {
      visited.add(key);
      try { return MelFormula.evaluate(cell.formula, this.makeContext(sheet, visited, coord)); } finally { visited.delete(key); }
    }
    return cell.value !== undefined && cell.value !== null ? cell.value : '';
  }
  // Evaluate a formula against the current sheet; errors come back as their text (e.g. '#DIV/0!')
  evaluateFormula(formula, visited = new Set(), sheet) {
    const sh = sheet || this.sheets[this.current];
    const v = MelFormula.evaluate(formula, this.makeContext(sh, visited instanceof Set ? visited : new Set()));
    return MelFormula.display(v);
  }
  getCellValue(coord, visited = new Set(), sheet) {
    const sh = sheet || this.sheets[this.current];
    return MelFormula.display(this.cellValueIn(sh, coord, visited));
  }

  // ---- styles ----
  collectStyles() {
    const fonts = [{}], fills = [null, 'gray125'], borders = [null], numFmts = [], xfs = [{ font: 0, fill: 0, border: 0, numFmt: 0, align: null }];
    const idx = (arr, v, eq) => { const i = arr.findIndex((x) => eq(x, v)); if (i >= 0) return i; arr.push(v); return arr.length - 1; };
    const map = new Map();
    const styleOf = (cell) => {
      if (!STYLE_KEYS.some((k) => cell[k])) return 0;
      const key = JSON.stringify(STYLE_KEYS.map((k) => cell[k] || null));
      if (map.has(key)) return map.get(key);
      const font = { bold: !!cell.bold, italic: !!cell.italic, underline: !!cell.underline, strike: !!cell.strike, color: cell.color || null, size: cell.size || null, name: cell.font || null };
      const fi = (font.bold || font.italic || font.underline || font.strike || font.color || font.size || font.name) ? idx(fonts, font, (a, b) => JSON.stringify(a) === JSON.stringify(b)) : 0;
      const fill = cell.fill ? idx(fills, cell.fill, (a, b) => a === b) : 0;
      const border = cell.border ? idx(borders, cell.border, (a, b) => a === b) : 0;
      let nf = 0;
      if (cell.fmt && cell.fmt !== 'General') {
        const b = Object.entries(BUILTIN_FMT).find(([, v]) => v === cell.fmt);
        if (b) nf = +b[0]; else nf = 164 + idx(numFmts, cell.fmt, (a, c) => a === c);
      }
      const align = (cell.align || cell.valign || cell.wrap) ? { h: cell.align || null, v: cell.valign || null, wrap: !!cell.wrap } : null;
      xfs.push({ font: fi, fill, border, numFmt: nf, align });
      map.set(key, xfs.length - 1);
      return xfs.length - 1;
    };
    return { fonts, fills, borders, numFmts, xfs, styleOf, dxfs: [] };
  }

  stylesXml(st) {
    const rgb = (c) => 'FF' + String(c).replace('#', '').toUpperCase();
    let x = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">\n`;
    if (st.numFmts.length) x += `<numFmts count="${st.numFmts.length}">${st.numFmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join('')}</numFmts>\n`;
    x += `<fonts count="${st.fonts.length}">${st.fonts.map((f) => `<font>${f.bold ? '<b/>' : ''}${f.italic ? '<i/>' : ''}${f.strike ? '<strike/>' : ''}${f.underline ? '<u/>' : ''}<sz val="${f.size || 11}"/>${f.color ? `<color rgb="${rgb(f.color)}"/>` : ''}<name val="${esc(f.name || 'Calibri')}"/></font>`).join('')}</fonts>\n`;
    x += `<fills count="${st.fills.length}">${st.fills.map((f, i) => (i === 0 ? '<fill><patternFill patternType="none"/></fill>' : i === 1 ? '<fill><patternFill patternType="gray125"/></fill>' : `<fill><patternFill patternType="solid"><fgColor rgb="${rgb(f)}"/><bgColor indexed="64"/></patternFill></fill>`)).join('')}</fills>\n`;
    x += `<borders count="${st.borders.length}">${st.borders.map((b) => (b ? '<border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border>' : '<border><left/><right/><top/><bottom/><diagonal/></border>')).join('')}</borders>\n`;
    x += `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>\n`;
    x += `<cellXfs count="${st.xfs.length}">${st.xfs.map((f) => `<xf numFmtId="${f.numFmt}" fontId="${f.font}" fillId="${f.fill}" borderId="${f.border}" xfId="0"${f.numFmt ? ' applyNumberFormat="1"' : ''}${f.font ? ' applyFont="1"' : ''}${f.fill ? ' applyFill="1"' : ''}${f.border ? ' applyBorder="1"' : ''}${f.align ? ' applyAlignment="1"><alignment' + (f.align.h ? ` horizontal="${f.align.h}"` : '') + (f.align.v ? ` vertical="${f.align.v}"` : '') + (f.align.wrap ? ' wrapText="1"' : '') + '/></xf>' : '/>'}`).join('')}</cellXfs>\n`;
    x += `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>\n`;
    if (st.dxfs.length) x += `<dxfs count="${st.dxfs.length}">${st.dxfs.map((d) => `<dxf>${d.color ? `<font><color rgb="${rgb(d.color)}"/></font>` : ''}${d.fill ? `<fill><patternFill patternType="solid"><fgColor rgb="${rgb(d.fill)}"/><bgColor rgb="${rgb(d.fill)}"/></patternFill></fill>` : ''}</dxf>`).join('')}</dxfs>\n`;
    x += `</styleSheet>`;
    return x;
  }

  sheetXml(sheet, sst, styles) {
    const rows = {};
    for (const [coord, cell] of Object.entries(sheet.cells)) {
      const p = XlsxSpreadsheet.parseCoord(coord);
      if (!p) continue;
      (rows[p.row] = rows[p.row] || []).push({ coord, cell, colNum: p.colNum });
    }
    let xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">\n`;
    if (sheet.freeze && (sheet.freeze.rows || sheet.freeze.cols)) {
      const fr = sheet.freeze.rows || 0, fc = sheet.freeze.cols || 0;
      xml += `<sheetViews><sheetView workbookViewId="0"><pane${fc ? ` xSplit="${fc}"` : ''}${fr ? ` ySplit="${fr}"` : ''} topLeftCell="${XlsxSpreadsheet.numberToCol(fc + 1)}${fr + 1}" activePane="${fr && fc ? 'bottomRight' : fr ? 'bottomLeft' : 'topRight'}" state="frozen"/></sheetView></sheetViews>\n`;
    }
    const widths = Object.entries(sheet.colWidths || {});
    if (widths.length) xml += `<cols>${widths.sort((a, b) => XlsxSpreadsheet.colToNumber(a[0]) - XlsxSpreadsheet.colToNumber(b[0])).map(([c, w]) => `<col min="${XlsxSpreadsheet.colToNumber(c)}" max="${XlsxSpreadsheet.colToNumber(c)}" width="${w}" customWidth="1"/>`).join('')}</cols>\n`;
    xml += `<sheetData>\n`;
    const sstIndex = (s) => { let i = sst.map.get(s); if (i === undefined) { i = sst.list.length; sst.list.push(s); sst.map.set(s, i); } return i; };
    const hiddenSet = new Set(sheet.hiddenRows || []);
    hiddenSet.forEach((hr) => { if (!rows[hr]) rows[hr] = []; });
    for (const r of Object.keys(rows).map(Number).sort((a, b) => a - b)) {
      xml += `<row r="${r}"${hiddenSet.has(r) ? ' hidden="1"' : ''}>`;
      for (const { coord, cell } of rows[r].sort((a, b) => a.colNum - b.colNum)) {
        const s = styles.styleOf(cell), sAttr = s ? ` s="${s}"` : '';
        const hasFormula = !!cell.formula;
        let val = hasFormula ? MelFormula.evaluate(cell.formula, this.makeContext(sheet, new Set([sheet.name + '!' + coord]), coord)) : (cell.value === undefined ? '' : cell.value);
        const f = hasFormula ? `<f>${esc(String(cell.formula).replace(/^=/, ''))}</f>` : '';
        if (MelFormula.isErr(val)) { xml += `<c r="${coord}"${sAttr} t="e">${f}<v>${val.code === '#CIRCULAR!' ? '#REF!' : val.code}</v></c>`; continue; }
        if (typeof val === 'boolean') { xml += `<c r="${coord}"${sAttr} t="b">${f}<v>${val ? 1 : 0}</v></c>`; continue; }
        const isNum = typeof val === 'number' || (val !== '' && typeof val === 'string' && !hasFormula && cell.asText !== true && Number.isFinite(Number(val)) && /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(val.trim()));
        if (isNum) xml += `<c r="${coord}"${sAttr}>${f}<v>${Number(val)}</v></c>`;
        else if (hasFormula) xml += `<c r="${coord}"${sAttr} t="str">${f}<v>${esc(val)}</v></c>`;
        else if (val === '') xml += s ? `<c r="${coord}"${sAttr}/>` : '';
        else xml += `<c r="${coord}"${sAttr} t="s"><v>${sstIndex(String(val))}</v></c>`;
      }
      xml += `</row>\n`;
    }
    xml += `</sheetData>\n`;
    // auto filter over the used range, with the active criterion (hidden rows are written on the rows themselves)
    if (sheet.filter) {
      let maxC = 1, maxR = 1;
      for (const k of Object.keys(sheet.cells)) { const p = XlsxSpreadsheet.parseCoord(k); if (p) { maxC = Math.max(maxC, p.colNum); maxR = Math.max(maxR, p.row); } }
      const f = sheet.filter, top = f.hdr === false ? 1 : 1, colId = XlsxSpreadsheet.colToNumber(f.col) - 1;
      const opMap = { '=': 'equal', '>': 'greaterThan', '<': 'lessThan', '>=': 'greaterThanOrEqual', '<=': 'lessThanOrEqual', '!=': 'notEqual' };
      let crit = '';
      if (f.none) crit = '';
      else if (f.op === 'blank') crit = '<filters blank="1"/>';
      else if (f.op === 'nonblank') crit = '<customFilters><customFilter operator="notEqual" val=" "/></customFilters>';
      else if (f.op === 'contains') crit = `<customFilters><customFilter operator="equal" val="*${esc(f.val)}*"/></customFilters>`;
      else if (opMap[f.op]) crit = `<customFilters><customFilter operator="${opMap[f.op]}" val="${esc(f.val)}"/></customFilters>`;
      xml += `<autoFilter ref="A${top}:${XlsxSpreadsheet.numberToCol(maxC)}${maxR}">${crit ? `<filterColumn colId="${colId}">${crit}</filterColumn>` : ''}</autoFilter>\n`;
    }
    if (sheet.merges && sheet.merges.length) xml += `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>\n`;
    // conditional formatting rules reference differential formats (dxfs) in styles.xml
    let prio = 1;
    for (const rule of sheet.cf || []) {
      const dxfId = styles.dxfs.findIndex((d) => d.fill === (rule.fill || null) && d.color === (rule.color || null));
      const id = dxfId >= 0 ? dxfId : styles.dxfs.push({ fill: rule.fill || null, color: rule.color || null }) - 1;
      const first = String(rule.range).split(':')[0];
      const q = (v) => (v !== '' && Number.isFinite(Number(v)) ? String(Number(v)) : `"${esc(String(v))}"`);
      let body;
      if (rule.op === 'contains') body = `type="containsText" operator="containsText" text="${esc(rule.value)}" dxfId="${id}" priority="${prio++}"><formula>NOT(ISERROR(SEARCH(${q(rule.value).startsWith('"') ? q(rule.value) : '"' + esc(rule.value) + '"'},${first})))</formula>`;
      else {
        const op = { '>': 'greaterThan', '<': 'lessThan', '>=': 'greaterThanOrEqual', '<=': 'lessThanOrEqual', '=': 'equal', between: 'between' }[rule.op];
        if (!op) continue;
        body = `type="cellIs" operator="${op}" dxfId="${id}" priority="${prio++}"><formula>${q(rule.value)}</formula>${rule.op === 'between' ? `<formula>${q(rule.value2)}</formula>` : ''}`;
      }
      xml += `<conditionalFormatting sqref="${esc(rule.range)}"><cfRule ${body}</cfRule></conditionalFormatting>\n`;
    }
    return xml + `</worksheet>`;
  }

  // Kept for API compatibility: worksheet XML of the first sheet
  toWorksheetXml(sharedStringsList) {
    const sst = { list: sharedStringsList, map: new Map(sharedStringsList.map((s, i) => [s, i])) };
    return this.sheetXml(this.sheets[0], sst, this.collectStyles());
  }

  async exportBuffer() {
    const opc = new OPCContainer();
    opc.addDefaultContentType('rels', 'application/vnd.openxmlformats-package.relationships+xml');
    opc.addDefaultContentType('xml', 'application/xml');
    opc.addOverrideContentType('/xl/workbook.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml');
    opc.addOverrideContentType('/xl/sharedStrings.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml');
    opc.addOverrideContentType('/xl/styles.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml');
    opc.addRelationship('rId1', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument', 'xl/workbook.xml');
    const sst = { list: [], map: new Map() }, styles = this.collectStyles();
    this.sheets.forEach((sh, i) => {
      opc.addOverrideContentType(`/xl/worksheets/sheet${i + 1}.xml`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml');
      opc.addFile(`xl/worksheets/sheet${i + 1}.xml`, this.sheetXml(sh, sst, styles));
    });
    opc.addFile('xl/styles.xml', this.stylesXml(styles));
    let sstXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sst.list.length}" uniqueCount="${sst.list.length}">\n`;
    for (const s of sst.list) sstXml += `  <si><t xml:space="preserve">${esc(s)}</t></si>\n`;
    opc.addFile('xl/sharedStrings.xml', sstXml + `</sst>`);
    let wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">\n  <sheets>\n`;
    this.sheets.forEach((sh, i) => { wb += `    <sheet name="${esc(sh.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>\n`; });
    opc.addFile('xl/workbook.xml', wb + `  </sheets>\n</workbook>`);
    const n = this.sheets.length;
    let rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n`;
    this.sheets.forEach((sh, i) => { rels += `  <Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>\n`; });
    rels += `  <Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>\n`;
    rels += `  <Relationship Id="rId${n + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>\n</Relationships>`;
    opc.addFile('xl/_rels/workbook.xml.rels', rels);
    return await opc.exportBuffer();
  }

  static parseStyles(xml) {
    const out = { xfs: [], dxfs: [] };
    if (!xml) return out;
    const dx = /<dxfs[^>]*>([\s\S]*?)<\/dxfs>/.exec(xml);
    if (dx) (dx[1].match(/<dxf>[\s\S]*?<\/dxf>/g) || []).forEach((d) => { const fm = /<fill>[\s\S]*?<(?:fgColor|bgColor) rgb="[0-9A-Fa-f]{2}([0-9A-Fa-f]{6})"/.exec(d), cm = /<font>[\s\S]*?<color rgb="[0-9A-Fa-f]{2}([0-9A-Fa-f]{6})"/.exec(d); out.dxfs.push({ fill: fm ? '#' + fm[1] : null, color: cm ? '#' + cm[1] : null }); });
    const numFmts = {};
    (xml.match(/<numFmt\s[^>]*>/g) || []).forEach((t) => { const id = /numFmtId="(\d+)"/.exec(t), code = /formatCode="([^"]*)"/.exec(t); if (id && code) numFmts[id[1]] = unesc(code[1]); });
    const section = (tag, item) => { const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(xml); if (!m) return []; const items = []; const re = new RegExp(`<${item}(?:\\s[^>]*)?(?:/>|>[\\s\\S]*?</${item}>)`, 'g'); let x; while ((x = re.exec(m[1]))) items.push(x[0]); return items; };
    const fonts = section('fonts', 'font').map((f) => ({ bold: /<b\s*\/>|<b\s+val="(1|true)"/.test(f), italic: /<i\s*\/>|<i\s+val="(1|true)"/.test(f), underline: /<u[\s/>]/.test(f), strike: /<strike/.test(f), color: (/<color rgb="[0-9A-Fa-f]{2}([0-9A-Fa-f]{6})"/.exec(f) || [])[1] ? '#' + /<color rgb="[0-9A-Fa-f]{2}([0-9A-Fa-f]{6})"/.exec(f)[1] : null, size: (/<sz val="([\d.]+)"/.exec(f) || [])[1], name: (/<name val="([^"]*)"/.exec(f) || [])[1] }));
    const fills = section('fills', 'fill').map((f) => { const m = /<patternFill patternType="solid"[\s\S]*?<fgColor rgb="[0-9A-Fa-f]{2}([0-9A-Fa-f]{6})"/.exec(f); return m ? '#' + m[1] : null; });
    const borders = section('borders', 'border').map((b) => /<left style="[a-z]+"/.test(b) && /<top style="[a-z]+"/.test(b));
    const cx = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml);
    if (cx) {
      const re = /<xf\s([^>]*?)(?:\/>|>([\s\S]*?)<\/xf>)/g; let m;
      while ((m = re.exec(cx[1]))) {
        const a = (n) => { const r = new RegExp(n + '="([^"]*)"').exec(m[1]); return r ? r[1] : null; };
        const st = {};
        const font = fonts[+a('fontId')] || {};
        if (font.bold) st.bold = true; if (font.italic) st.italic = true; if (font.underline) st.underline = true; if (font.strike) st.strike = true;
        if (font.color) st.color = font.color;
        if (font.size && +font.size !== 11) st.size = +font.size;
        if (font.name && font.name !== 'Calibri') st.font = font.name;
        const fill = fills[+a('fillId')]; if (fill) st.fill = fill;
        if (borders[+a('borderId')]) st.border = 'all';
        const nf = a('numFmtId'); if (nf && nf !== '0') st.fmt = numFmts[nf] || BUILTIN_FMT[nf] || undefined;
        if (m[2]) { const al = /<alignment\s([^>]*)\/?>/.exec(m[2]); if (al) { const h = /horizontal="(\w+)"/.exec(al[1]), v = /vertical="(\w+)"/.exec(al[1]); if (h && h[1] !== 'general') st.align = h[1]; if (v) st.valign = v[1]; if (/wrapText="1"/.test(al[1])) st.wrap = true; } }
        Object.keys(st).forEach((k) => { if (st[k] === undefined) delete st[k]; });
        out.xfs.push(st);
      }
    }
    return out;
  }

  static async fromBuffer(buffer) {
    const opc = await OPCContainer.load(buffer);
    const wbXml = await opc.getFile('xl/workbook.xml');
    const relsXml = await opc.getFile('xl/_rels/workbook.xml.rels');
    const sstXml = await opc.getFile('xl/sharedStrings.xml');
    const styles = XlsxSpreadsheet.parseStyles(await opc.getFile('xl/styles.xml'));
    const sharedStrings = [];
    if (sstXml) { const re = /<si>([\s\S]*?)<\/si>/g; let m; while ((m = re.exec(sstXml))) { let t = ''; const tr = /<t[^>]*>([\s\S]*?)<\/t>/g; let x; while ((x = tr.exec(m[1]))) t += x[1]; sharedStrings.push(unesc(t)); } }
    const sheetRefs = [];
    if (wbXml) { const re = /<sheet\s[^>]*>/g; let m; while ((m = re.exec(wbXml))) { const name = /name="([^"]*)"/.exec(m[0]), rid = /r:id="([^"]*)"/.exec(m[0]); if (name) sheetRefs.push({ name: unesc(name[1]), rid: rid && rid[1] }); } }
    if (!sheetRefs.length) sheetRefs.push({ name: 'Sheet1', rid: null });
    const sheets = [];
    for (let i = 0; i < sheetRefs.length; i++) {
      let path = `xl/worksheets/sheet${i + 1}.xml`;
      if (sheetRefs[i].rid && relsXml) { const rm = new RegExp(`<Relationship[^>]*Id="${sheetRefs[i].rid}"[^>]*>`, 'i').exec(relsXml); const tg = rm && /Target="([^"]*)"/.exec(rm[0]); if (tg) path = tg[1].startsWith('/') ? tg[1].slice(1) : 'xl/' + tg[1].replace(/^xl\//, ''); }
      const xml = await opc.getFile(path);
      if (!xml) { if (i === 0) throw new Error('Invalid XLSX: missing ' + path); continue; }
      const cells = {};
      const cRe = /<c\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let cm;
      while ((cm = cRe.exec(xml))) {
        const attrs = cm[1], body = cm[2] || '';
        const ref = /r="([A-Z]+\d+)"/.exec(attrs); if (!ref) continue;
        const t = (/\bt="(\w+)"/.exec(attrs) || [])[1], sIdx = (/\bs="(\d+)"/.exec(attrs) || [])[1];
        let formula = ''; const fm = /<f[^>]*>([\s\S]*?)<\/f>/.exec(body); if (fm) formula = unesc(fm[1]);
        let value = ''; const vm = /<v>([\s\S]*?)<\/v>/.exec(body);
        if (t === 'inlineStr') { const im = /<is>([\s\S]*?)<\/is>/.exec(body); if (im) value = unesc((im[1].match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map((x) => x.replace(/<[^>]+>/g, '')).join('')); }
        else if (vm) {
          if (t === 's') value = sharedStrings[parseInt(vm[1], 10)] || '';
          else if (t === 'b') value = vm[1] === '1';
          else if (t === 'str' || t === 'e') value = unesc(vm[1]);
          else value = Number.isNaN(Number(vm[1])) ? unesc(vm[1]) : Number(vm[1]);
        }
        const cell = { value, formula };
        if (sIdx && styles.xfs[+sIdx]) Object.assign(cell, styles.xfs[+sIdx]);
        if (formula || value !== '' || sIdx) cells[ref[1]] = cell;
      }
      const colWidths = {}; const colRe = /<col\s[^>]*>/g; let co;
      while ((co = colRe.exec(xml))) { const mn = /min="(\d+)"/.exec(co[0]), mx = /max="(\d+)"/.exec(co[0]), w = /width="([\d.]+)"/.exec(co[0]); if (mn && w) for (let c = +mn[1]; c <= Math.min(+(mx ? mx[1] : mn[1]), +mn[1] + 100); c++) colWidths[XlsxSpreadsheet.numberToCol(c)] = parseFloat(w[1]); }
      const merges = (xml.match(/<mergeCell\s+ref="([^"]+)"/g) || []).map((m) => /ref="([^"]+)"/.exec(m)[1]);
      let freeze = null; const pane = /<pane\s[^>]*state="frozen"[^>]*>/.exec(xml);
      if (pane) freeze = { rows: +((/ySplit="(\d+)"/.exec(pane[0]) || [])[1] || 0), cols: +((/xSplit="(\d+)"/.exec(pane[0]) || [])[1] || 0) };
      const hiddenRows = []; const hre = /<row\s[^>]*>/g; let hm;
      while ((hm = hre.exec(xml))) if (/\bhidden="1"/.test(hm[0])) { const rn = /\br="(\d+)"/.exec(hm[0]); if (rn) hiddenRows.push(+rn[1]); }
      let filter = null; const af = /<autoFilter\s[^>]*?(?:\/>|>([\s\S]*?)<\/autoFilter>)/.exec(xml);
      if (af) {
        filter = { col: 'A', op: 'nonblank', val: '', hdr: true, none: true };
        const fc = /<filterColumn\s+colId="(\d+)"[^>]*>([\s\S]*?)<\/filterColumn>/.exec(af[1] || '');
        if (fc) {
          filter.col = XlsxSpreadsheet.numberToCol(+fc[1] + 1); filter.none = false;
          const cf = /<customFilter\s+operator="(\w+)"\s+val="([^"]*)"/.exec(fc[2]);
          const back = { equal: '=', greaterThan: '>', lessThan: '<', greaterThanOrEqual: '>=', lessThanOrEqual: '<=', notEqual: '!=' };
          if (/<filters\s+blank="1"/.test(fc[2])) filter.op = 'blank';
          else if (cf) { const v = unesc(cf[2]); if (cf[1] === 'equal' && /^\*.*\*$/.test(v)) { filter.op = 'contains'; filter.val = v.slice(1, -1); } else if (cf[1] === 'notEqual' && v === ' ') filter.op = 'nonblank'; else { filter.op = back[cf[1]] || '='; filter.val = v; } }
        }
      }
      const cfRules = [];
      const cfRe = /<conditionalFormatting\s+sqref="([^"]+)"[^>]*>([\s\S]*?)<\/conditionalFormatting>/g; let cfm;
      while ((cfm = cfRe.exec(xml))) {
        const rr = /<cfRule\s([^>]*)>([\s\S]*?)<\/cfRule>/.exec(cfm[2]); if (!rr) continue;
        const attr = (n) => { const q = new RegExp('\\b' + n + '="([^"]*)"').exec(rr[1]); return q ? q[1] : null; };
        const forms = (rr[2].match(/<formula>([\s\S]*?)<\/formula>/g) || []).map((f) => unesc(f.replace(/<\/?formula>/g, '')).replace(/^"(.*)"$/, '$1'));
        const dx = styles.dxfs[+attr('dxfId')] || {};
        const ops = { greaterThan: '>', lessThan: '<', greaterThanOrEqual: '>=', lessThanOrEqual: '<=', equal: '=', between: 'between' };
        let op = ops[attr('operator')], value = forms[0], value2 = forms[1];
        if (attr('type') === 'containsText') { op = 'contains'; value = unesc(attr('text') || ''); }
        if (op) cfRules.push({ range: cfm[1], op, value: value === undefined ? '' : value, value2: value2 === undefined ? '' : value2, fill: dx.fill || '', color: dx.color || '' });
      }
      sheets.push({ name: sheetRefs[i].name, cells, colWidths, merges, freeze, cf: cfRules, hiddenRows, filter });
    }
    return new XlsxSpreadsheet({ sheets });
  }
}

module.exports = XlsxSpreadsheet;
