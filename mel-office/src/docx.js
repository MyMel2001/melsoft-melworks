// MelOffice WordprocessingML (ECMA-376 wml) Reader & Writer
// Body model (document order is preserved):
//   {type:'p', style, align, list:null|'bullet'|'number', level, runs:[run], spacing:{line,before,after}, indent, pageBreakBefore}
//   {type:'table', rows:[{cells:[{blocks:[p...], text, bg}]}]}
//   {type:'pagebreak'}
//   run: {text, bold, italic, underline, strike, color, size(px), font, highlight, sup, sub, href, br, image:{data(Buffer|Uint8Array), mime, w, h}}
const OPCContainer = require('./opc');
const { parseXml, kids, kid, find } = require('./xmlmini');

const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const HEADINGS = { Heading1: 'h1', Heading2: 'h2', Heading3: 'h3', Heading4: 'h4', Title: 'h1', Quote: 'blockquote' };
const PAGE_SIZES = { letter: [12240, 15840], a4: [11906, 16838], legal: [12240, 20160] };
const PX_TWIP = 15; // 1 css px = 15 twips

class DocxDocument {
  constructor(options = {}) {
    this.title = options.title || 'Untitled Document';
    this.background = options.background || null;
    this.paragraphs = options.paragraphs || (options.blocks ? [] : [
      { style: 'Title', align: 'center', runs: [{ text: 'MelOffice Document', bold: true, size: 48, color: '1A73E8' }] },
      { style: 'Normal', align: 'left', runs: [
        { text: 'Welcome to MelOffice Word! Built in strict accordance with the ECMA-376 Office Open XML standard. ', bold: false, size: 24 },
        { text: 'This text is bold and underlined.', bold: true, underline: true, size: 24, color: 'D93025' }
      ] }
    ]);
    this.tables = options.tables || [];
    this.blocks = options.blocks || null; // ordered body; takes precedence over paragraphs/tables
    this.artBorder = options.artBorder || null;
    this.page = Object.assign({ size: 'letter', landscape: false, margins: { top: 1440, right: 1440, bottom: 1440, left: 1440 } }, options.page || {});
    this.header = options.header || '';
    this.footer = options.footer || '';
    this.pageNumbers = !!options.pageNumbers;
  }

  static escapeXml(str) {
    if (str === undefined || str === null || str === '') return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
  static escapeHtml(str) { return DocxDocument.escapeXml(str); }

  // Ordered blocks, synthesizing from the legacy paragraphs/tables fields when needed
  getBlocks() {
    if (this.blocks) return this.blocks;
    const out = (this.paragraphs || []).map((p) => Object.assign({ type: 'p' }, p));
    (this.tables || []).forEach((t) => out.push({ type: 'table', rows: t.rows.map((r) => ({ cells: r.cells.map((c) => ({ text: c.text || '', blocks: c.blocks })) })) }));
    return out;
  }

  // ------------------------------------------------------------------ HTML view
  runHtml(r) {
    if (r.br) return '<br>';
    if (r.image) {
      const mime = r.image.mime || 'image/png';
      const b64 = Buffer.from(r.image.data).toString('base64');
      return `<img src="data:${mime};base64,${b64}" style="width:${Math.round(r.image.w || 200)}px;height:${Math.round(r.image.h || 120)}px">`;
    }
    const css = [];
    if (r.bold) css.push('font-weight:bold');
    if (r.italic) css.push('font-style:italic');
    const deco = [r.underline ? 'underline' : '', r.strike ? 'line-through' : ''].filter(Boolean).join(' ');
    if (deco) css.push('text-decoration:' + deco);
    if (r.color) css.push('color:' + (String(r.color).startsWith('#') ? r.color : '#' + r.color));
    if (r.highlight) css.push('background-color:' + r.highlight);
    if (r.size) css.push(`font-size:${Math.round(r.size * 10) / 10}px`);
    if (r.font) css.push(`font-family:${DocxDocument.escapeHtml(r.font)}`);
    if (r.sup) css.push('vertical-align:super;font-size:smaller');
    if (r.sub) css.push('vertical-align:sub;font-size:smaller');
    let html = `<span${css.length ? ` style="${css.join(';')}"` : ''}>${DocxDocument.escapeHtml(r.text || '')}</span>`;
    if (r.href) html = `<a href="${DocxDocument.escapeHtml(r.href)}">${html}</a>`;
    return html;
  }
  paragraphHtml(p) {
    const align = { left: 'left', center: 'center', right: 'right', justify: 'justify' }[p.align] || 'left';
    const style = `text-align:${align};` + (p.spacing && p.spacing.line ? `line-height:${p.spacing.line};` : '');
    const inner = (p.runs || []).map((r) => this.runHtml(r)).join('');
    const tag = HEADINGS[p.style] || 'p';
    return `<${tag} style="${style}">${inner}</${tag}>`;
  }
  blocksHtml(blocks) {
    let html = '', openList = null;
    const closeList = () => { while (openList && openList.length) html += `</${openList.pop()}>`; openList = null; };
    for (const b of blocks) {
      if (b.type === 'p' && b.list) {
        const tag = b.list === 'number' ? 'ol' : 'ul';
        const lvl = b.level || 0;
        openList = openList || [];
        while (openList.length > lvl + 1) html += `</${openList.pop()}>`;
        while (openList.length < lvl + 1) { openList.push(tag); html += `<${tag}>`; }
        if (openList[lvl] !== tag) { html += `</${openList[lvl]}><${tag}>`; openList[lvl] = tag; }
        html += `<li style="text-align:${b.align || 'left'}">${(b.runs || []).map((r) => this.runHtml(r)).join('')}</li>`;
        continue;
      }
      closeList();
      if (b.type === 'p') html += this.paragraphHtml(b);
      else if (b.type === 'pagebreak') html += '<hr style="page-break-before:always; border:1px dashed #94a3b8; margin:24px 0;">';
      else if (b.type === 'table') {
        html += '<table border="1" style="border-collapse:collapse; border:1px solid #cbd5e1;">';
        for (const row of b.rows || []) {
          html += '<tr>';
          for (const cell of row.cells || []) {
            const inner = cell.blocks && cell.blocks.length ? this.blocksHtml(cell.blocks) : DocxDocument.escapeHtml(cell.text || '');
            html += `<td style="padding:6px 8px;border:1px solid #cbd5e1;${cell.bg ? 'background:' + cell.bg + ';' : ''}">${inner}</td>`;
          }
          html += '</tr>';
        }
        html += '</table>';
      }
    }
    closeList();
    return html;
  }
  toHtmlParagraphs() { return this.getBlocks().filter((b) => b.type === 'p').map((p) => this.paragraphHtml(p)).join(''); }
  toHtmlDocument() {
    const bgColor = this.background && this.background.color ? this.background.color : '#ffffff';
    return `
      <div style="background-color:${bgColor}; padding:40px; font-family:Calibri, Arial, sans-serif; font-size:24px; line-height:1.5;">
        ${this.blocksHtml(this.getBlocks())}
      </div>
    `;
  }
  // Plain editor HTML (no wrapper) for loading into the live editor
  toEditorHtml() { return this.blocksHtml(this.getBlocks()); }

  // ------------------------------------------------------------------ writer
  rPr(r) {
    let x = '';
    const e = DocxDocument.escapeXml;
    // CT_RPr order: rStyle rFonts b i strike color sz highlight u vertAlign
    if (r.href) x += '<w:rStyle w:val="Hyperlink"/>';
    if (r.font) x += `<w:rFonts w:ascii="${e(r.font)}" w:hAnsi="${e(r.font)}" w:cs="${e(r.font)}"/>`;
    if (r.bold) x += '<w:b/>';
    if (r.italic) x += '<w:i/>';
    if (r.strike) x += '<w:strike/>';
    if (r.color) x += `<w:color w:val="${e(String(r.color).replace('#', '').toUpperCase())}"/>`;
    if (r.size) x += `<w:sz w:val="${Math.max(2, Math.round(r.size * 1.5))}"/>`;
    if (r.highlight) { const hl = DocxDocument.highlightName(r.highlight); if (hl) x += `<w:highlight w:val="${hl}"/>`; else x += `<w:shd w:val="clear" w:color="auto" w:fill="${e(String(r.highlight).replace('#', '').toUpperCase())}"/>`; }
    if (r.underline) x += '<w:u w:val="single"/>';
    if (r.sup) x += '<w:vertAlign w:val="superscript"/>'; else if (r.sub) x += '<w:vertAlign w:val="subscript"/>';
    return x ? `<w:rPr>${x}</w:rPr>` : '';
  }
  static highlightName(color) {
    const map = { '#ffff00': 'yellow', '#00ff00': 'green', '#00ffff': 'cyan', '#ff00ff': 'magenta', '#0000ff': 'blue', '#ff0000': 'red', '#000080': 'darkBlue', '#008080': 'darkCyan', '#008000': 'darkGreen', '#800080': 'darkMagenta', '#800000': 'darkRed', '#808000': 'darkYellow', '#808080': 'darkGray', '#c0c0c0': 'lightGray', '#000000': 'black', '#ffffff': 'white' };
    return map[String(color).toLowerCase()] || null;
  }
  runXml(r, ctx) {
    const e = DocxDocument.escapeXml;
    if (r.br) return '<w:r><w:br/></w:r>';
    if (r.image) {
      const id = ctx.addImage(r.image);
      const cx = Math.round((r.image.w || 200) * 9525), cy = Math.round((r.image.h || 120) * 9525);
      const n = ctx.imageCount;
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="image${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    }
    const run = `<w:r>${this.rPr(r)}<w:t xml:space="preserve">${e(r.text)}</w:t></w:r>`;
    if (r.href) return `<w:hyperlink r:id="${ctx.addLink(r.href)}" w:history="1">${run}</w:hyperlink>`;
    return run;
  }
  paragraphXml(p, ctx, inTable) {
    const e = DocxDocument.escapeXml;
    let ppr = '';
    if (p.style && p.style !== 'Normal') ppr += `<w:pStyle w:val="${e(p.style)}"/>`;
    if (p.pageBreakBefore) ppr += '<w:pageBreakBefore/>';
    if (p.list) ppr += `<w:numPr><w:ilvl w:val="${Math.min(8, p.level || 0)}"/><w:numId w:val="${ctx.numFor(p)}"/></w:numPr>`;
    if (this.artBorder && !inTable) ppr += `<w:pBdr><w:top w:val="${e(this.artBorder)}" w:sz="24" w:space="1" w:color="auto"/><w:bottom w:val="${e(this.artBorder)}" w:sz="24" w:space="1" w:color="auto"/></w:pBdr>`;
    if (p.spacing && (p.spacing.line || p.spacing.before !== undefined || p.spacing.after !== undefined)) {
      ppr += `<w:spacing${p.spacing.before !== undefined ? ` w:before="${Math.round(p.spacing.before)}"` : ''}${p.spacing.after !== undefined ? ` w:after="${Math.round(p.spacing.after)}"` : ''}${p.spacing.line ? ` w:line="${Math.round(p.spacing.line * 240)}" w:lineRule="auto"` : ''}/>`;
    }
    if (p.indent) ppr += `<w:ind w:left="${Math.round(p.indent)}"/>`;
    if (p.align && p.align !== 'left') ppr += `<w:jc w:val="${{ center: 'center', right: 'right', justify: 'both' }[p.align] || 'left'}"/>`;
    let body = '';
    for (const r of p.runs || []) body += this.runXml(r, ctx);
    return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${body}</w:p>`;
  }
  tableXml(t, ctx) {
    const cols = Math.max(1, ...t.rows.map((rw) => rw.cells.length));
    const textW = this.pageDims().textWidth;
    const colW = Math.floor(textW / cols);
    let x = `<w:tbl><w:tblPr><w:tblW w:w="${colW * cols}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('')}</w:tblBorders></w:tblPr>`;
    x += `<w:tblGrid>${`<w:gridCol w:w="${colW}"/>`.repeat(cols)}</w:tblGrid>`;
    for (const row of t.rows) {
      x += '<w:tr>';
      for (const cell of row.cells) {
        x += `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/>${cell.bg ? `<w:shd w:val="clear" w:color="auto" w:fill="${String(cell.bg).replace('#', '').toUpperCase()}"/>` : ''}</w:tcPr>`;
        const bl = cell.blocks && cell.blocks.length ? cell.blocks.filter((b) => b.type === 'p') : [{ type: 'p', runs: [{ text: cell.text || '' }] }];
        x += (bl.length ? bl : [{ type: 'p', runs: [] }]).map((p) => this.paragraphXml(p, ctx, true)).join('');
        x += '</w:tc>';
      }
      x += '</w:tr>';
    }
    return x + '</w:tbl><w:p/>';
  }
  pageDims() {
    const base = PAGE_SIZES[this.page.size] || PAGE_SIZES.letter;
    const w = this.page.landscape ? base[1] : base[0], h = this.page.landscape ? base[0] : base[1];
    const m = this.page.margins;
    return { w, h, textWidth: Math.max(1000, w - m.left - m.right) };
  }
  sectPrXml(ctx) {
    const { w, h } = this.pageDims(), m = this.page.margins;
    let x = '<w:sectPr>';
    if (ctx.headerId) x += `<w:headerReference w:type="default" r:id="${ctx.headerId}"/>`;
    if (ctx.footerId) x += `<w:footerReference w:type="default" r:id="${ctx.footerId}"/>`;
    x += `<w:pgSz w:w="${w}" w:h="${h}"${this.page.landscape ? ' w:orient="landscape"' : ''}/>`;
    x += `<w:pgMar w:top="${m.top}" w:right="${m.right}" w:bottom="${m.bottom}" w:left="${m.left}" w:header="720" w:footer="720" w:gutter="0"/>`;
    return x + '</w:sectPr>';
  }
  bodyXml(ctx) {
    let x = '';
    for (const b of this.getBlocks()) {
      if (b.type === 'table' && b.rows && b.rows.length) x += this.tableXml(b, ctx);
      else if (b.type === 'pagebreak') x += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      else if (b.type === 'p') x += this.paragraphXml(b, ctx);
    }
    return x;
  }
  makeContext() {
    const ctx = {
      images: [], links: [], nums: [], imageCount: 0, headerId: null, footerId: null, lastList: null,
      addImage(img) { ctx.images.push(img); ctx.imageCount++; return 'rIdImg' + ctx.images.length; },
      addLink(href) { let i = ctx.links.indexOf(href); if (i < 0) { ctx.links.push(href); i = ctx.links.length - 1; } return 'rIdLink' + (i + 1); },
      // numbered lists restart per list instance; bullets share one numId
      numFor(p) {
        if (p.list === 'bullet') { ctx.lastList = null; return 1; }
        if (!ctx.lastList) { ctx.nums.push(true); ctx.lastList = ctx.nums.length + 1; }
        return ctx.lastList;
      }
    };
    return ctx;
  }
  toXml(ctx = this.makeContext()) {
    let body = this.bodyXml(ctx);
    if (this.header && ctx.headerId === null) ctx.headerId = 'rIdHeader1';
    if (this.footer || this.pageNumbers) { if (ctx.footerId === null) ctx.footerId = 'rIdFooter1'; }
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body}${this.sectPrXml(ctx)}</w:body></w:document>`;
  }
  stylesXml() {
    const sty = (id, name, based, ppr, rpr, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${based ? `<w:basedOn w:val="${based}"/>` : ''}${extra}<w:qFormat/>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}</w:style>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="${NS_W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
      `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
      sty('Title', 'Title', 'Normal', '<w:spacing w:after="120"/>', '<w:b/><w:color w:val="1A73E8"/><w:sz w:val="52"/>', '<w:next w:val="Normal"/>') +
      sty('Heading1', 'heading 1', 'Normal', '<w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="0"/>', '<w:b/><w:color w:val="1A73E8"/><w:sz w:val="40"/>', '<w:next w:val="Normal"/>') +
      sty('Heading2', 'heading 2', 'Normal', '<w:keepNext/><w:spacing w:before="200" w:after="60"/><w:outlineLvl w:val="1"/>', '<w:b/><w:color w:val="2B579A"/><w:sz w:val="32"/>', '<w:next w:val="Normal"/>') +
      sty('Heading3', 'heading 3', 'Normal', '<w:keepNext/><w:spacing w:before="160" w:after="40"/><w:outlineLvl w:val="2"/>', '<w:b/><w:color w:val="475569"/><w:sz w:val="26"/>', '<w:next w:val="Normal"/>') +
      sty('Heading4', 'heading 4', 'Normal', '<w:keepNext/><w:outlineLvl w:val="3"/>', '<w:b/><w:i/>', '<w:next w:val="Normal"/>') +
      sty('Quote', 'Quote', 'Normal', '<w:ind w:left="720" w:right="720"/>', '<w:i/><w:color w:val="595959"/>') +
      sty('ListParagraph', 'List Paragraph', 'Normal', '<w:ind w:left="720"/>', '') +
      `<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`;
  }
  numberingXml(ctx) {
    const lvls = (fmt) => Array.from({ length: 9 }, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt === 'bullet' ? 'bullet' : ['decimal', 'lowerLetter', 'lowerRoman'][i % 3]}"/><w:lvlText w:val="${fmt === 'bullet' ? ['•', 'o', '▪'][i % 3] : `%${i + 1}.`}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr>${fmt === 'bullet' ? '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr>' : ''}</w:lvl>`).join('');
    let x = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering xmlns:w="${NS_W}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${lvls('bullet')}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${lvls('number')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>`;
    ctx.nums.forEach((_, i) => { x += `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`; });
    return x + '</w:numbering>';
  }
  hfXml(tag, text, withPage) {
    const e = DocxDocument.escapeXml;
    const parts = String(text || '').split(/\{PAGE\}/);
    let inner = '';
    parts.forEach((t, i) => {
      if (t) inner += `<w:r><w:t xml:space="preserve">${e(t)}</w:t></w:r>`;
      if (i < parts.length - 1) inner += '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>';
    });
    if (withPage && !/\{PAGE\}/.test(text || '')) inner += '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:${tag} xmlns:w="${NS_W}" xmlns:r="${NS_R}"><w:p><w:pPr><w:jc w:val="${tag === 'ftr' && withPage ? 'center' : 'left'}"/></w:pPr>${inner}</w:p></w:${tag}>`;
  }

  async exportBuffer() {
    const ctx = this.makeContext();
    if (this.header) ctx.headerId = 'rIdHeader1';
    if (this.footer || this.pageNumbers) ctx.footerId = 'rIdFooter1';
    const docXml = this.toXml(ctx);
    const opc = new OPCContainer();
    const CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
    opc.addDefaultContentType('rels', 'application/vnd.openxmlformats-package.relationships+xml');
    opc.addDefaultContentType('xml', 'application/xml');
    opc.addOverrideContentType('/word/document.xml', CT + 'document.main+xml');
    opc.addOverrideContentType('/word/styles.xml', CT + 'styles+xml');
    opc.addOverrideContentType('/word/numbering.xml', CT + 'numbering+xml');
    opc.addRelationship('rId1', REL + 'officeDocument', 'word/document.xml');
    opc.addFile('word/document.xml', docXml);
    opc.addFile('word/styles.xml', this.stylesXml());
    opc.addFile('word/numbering.xml', this.numberingXml(ctx));
    let rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`;
    rels += `<Relationship Id="rIdStyles" Type="${REL}styles" Target="styles.xml"/><Relationship Id="rIdNumbering" Type="${REL}numbering" Target="numbering.xml"/>`;
    ctx.links.forEach((h, i) => { rels += `<Relationship Id="rIdLink${i + 1}" Type="${REL}hyperlink" Target="${DocxDocument.escapeXml(h)}" TargetMode="External"/>`; });
    ctx.images.forEach((img, i) => {
      const ext = /jpe?g/i.test(img.mime || '') ? 'jpeg' : /gif/i.test(img.mime || '') ? 'gif' : 'png';
      opc.addDefaultContentType(ext, 'image/' + ext);
      opc.zip.file(`word/media/image${i + 1}.${ext}`, img.data);
      rels += `<Relationship Id="rIdImg${i + 1}" Type="${REL}image" Target="media/image${i + 1}.${ext}"/>`;
    });
    if (ctx.headerId) { opc.addOverrideContentType('/word/header1.xml', CT + 'header+xml'); opc.addFile('word/header1.xml', this.hfXml('hdr', this.header, false)); rels += `<Relationship Id="rIdHeader1" Type="${REL}header" Target="header1.xml"/>`; }
    if (ctx.footerId) { opc.addOverrideContentType('/word/footer1.xml', CT + 'footer+xml'); opc.addFile('word/footer1.xml', this.hfXml('ftr', this.footer, this.pageNumbers)); rels += `<Relationship Id="rIdFooter1" Type="${REL}footer" Target="footer1.xml"/>`; }
    opc.addFile('word/_rels/document.xml.rels', rels + '</Relationships>');
    return await opc.exportBuffer();
  }

  // ------------------------------------------------------------------ reader
  static async fromBuffer(buffer) {
    const opc = await OPCContainer.load(buffer);
    const docXml = await opc.getFile('word/document.xml');
    if (!docXml) throw new Error('Invalid DOCX: missing word/document.xml');
    const root = parseXml(docXml);
    const relsXml = await opc.getFile('word/_rels/document.xml.rels');
    const rels = {};
    if (relsXml) for (const r of find(parseXml(relsXml), 'Relationship')) rels[r.attrs.Id] = r.attrs;

    // numbering: numId -> {ilvl -> 'bullet'|'number'}
    const numKinds = {};
    const numXml = await opc.getFile('word/numbering.xml');
    if (numXml) {
      const nroot = parseXml(numXml), abs = {};
      for (const a of kids(nroot, 'w:abstractNum')) { abs[a.attrs['w:abstractNumId']] = {}; for (const l of kids(a, 'w:lvl')) { const f = kid(l, 'w:numFmt'); abs[a.attrs['w:abstractNumId']][l.attrs['w:ilvl']] = f && f.attrs['w:val'] === 'bullet' ? 'bullet' : 'number'; } }
      for (const n of kids(nroot, 'w:num')) { const a = kid(n, 'w:abstractNumId'); if (a) numKinds[n.attrs['w:numId']] = abs[a.attrs['w:val']] || {}; }
    }
    const val = (n, name) => { const k = kid(n, name); return k ? k.attrs['w:val'] : undefined; };
    const on = (n, name) => { const k = kid(n, name); return !!k && !/^(0|false|off)$/.test(k.attrs['w:val'] || ''); };

    const readRun = async (r, href) => {
      const rpr = kid(r, 'w:rPr') || { children: [], attrs: {} };
      const run = {
        text: '', bold: on(rpr, 'w:b'), italic: on(rpr, 'w:i'), underline: !!kid(rpr, 'w:u') && val(rpr, 'w:u') !== 'none', strike: on(rpr, 'w:strike')
      };
      const col = val(rpr, 'w:color'); if (col && col !== 'auto') run.color = '#' + col;
      const sz = val(rpr, 'w:sz'); if (sz) run.size = parseFloat(sz) / 1.5;
      const fonts = kid(rpr, 'w:rFonts'); if (fonts && fonts.attrs['w:ascii']) run.font = fonts.attrs['w:ascii'];
      const hl = val(rpr, 'w:highlight'); if (hl) { const hm = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', lightGray: '#c0c0c0', darkGray: '#808080', black: '#000000', white: '#ffffff' }; run.highlight = hm[hl] || '#ffff00'; }
      const shd = kid(rpr, 'w:shd'); if (shd && shd.attrs['w:fill'] && shd.attrs['w:fill'] !== 'auto') run.highlight = '#' + shd.attrs['w:fill'];
      const va = val(rpr, 'w:vertAlign'); if (va === 'superscript') run.sup = true; if (va === 'subscript') run.sub = true;
      if (href) run.href = href;
      let hasContent = false;
      for (const c of r.children) {
        if (c.name === 'w:t') { run.text += c.text; hasContent = true; }
        else if (c.name === 'w:tab') { run.text += '\t'; hasContent = true; }
        else if (c.name === 'w:br') { if (c.attrs['w:type'] === 'page') return { pagebreak: true }; return { run: { br: true } }; }
        else if (c.name === 'w:drawing') {
          const blip = find(c, 'a:blip')[0], ext = find(c, 'wp:extent')[0];
          if (blip && rels[blip.attrs['r:embed']]) {
            const target = rels[blip.attrs['r:embed']].Target;
            const data = await opc.getBinaryFile('word/' + target.replace(/^\//, '').replace(/^word\//, ''));
            if (data) return { run: { image: { data: Buffer.from(data), mime: /jpe?g$/i.test(target) ? 'image/jpeg' : /gif$/i.test(target) ? 'image/gif' : 'image/png', w: ext ? ext.attrs.cx / 9525 : 200, h: ext ? ext.attrs.cy / 9525 : 120 } } };
          }
        }
      }
      return hasContent ? { run } : null;
    };
    const readPara = async (p) => {
      const ppr = kid(p, 'w:pPr') || { children: [], attrs: {} };
      const jc = val(ppr, 'w:jc');
      const para = { type: 'p', style: val(ppr, 'w:pStyle') || 'Normal', align: jc === 'center' ? 'center' : jc === 'right' ? 'right' : jc === 'both' ? 'justify' : 'left', runs: [] };
      const num = kid(ppr, 'w:numPr');
      if (num) { const id = val(num, 'w:numId'), lvl = val(num, 'w:ilvl') || '0'; if (id && id !== '0') { para.list = (numKinds[id] && numKinds[id][lvl]) || 'bullet'; para.level = +lvl; } }
      const sp = kid(ppr, 'w:spacing'); if (sp && sp.attrs['w:line']) para.spacing = { line: +sp.attrs['w:line'] / 240 };
      if (on(ppr, 'w:pageBreakBefore')) para.pageBreakBefore = true;
      let pagebreak = false;
      const handle = async (r, href) => { const got = await readRun(r, href); if (!got) return; if (got.pagebreak) pagebreak = true; else if (got.run) para.runs.push(got.run); };
      for (const c of p.children) {
        if (c.name === 'w:r') await handle(c);
        else if (c.name === 'w:hyperlink') { const href = c.attrs['r:id'] && rels[c.attrs['r:id']] ? rels[c.attrs['r:id']].Target : undefined; for (const r of kids(c, 'w:r')) await handle(r, href); }
      }
      return { para, pagebreak };
    };
    const readBlocks = async (container) => {
      const out = [];
      for (const c of container.children) {
        if (c.name === 'w:p') { const { para, pagebreak } = await readPara(c); if (pagebreak && !para.runs.length) out.push({ type: 'pagebreak' }); else out.push(para); }
        else if (c.name === 'w:tbl') {
          const rows = [];
          for (const tr of kids(c, 'w:tr')) {
            const cells = [];
            for (const tc of kids(tr, 'w:tc')) {
              const blocks = await readBlocks(tc);
              const shd = kid(kid(tc, 'w:tcPr'), 'w:shd');
              const cell = { blocks, text: blocks.filter((b) => b.type === 'p').map((b) => b.runs.map((r) => r.text || '').join('')).join('\n') };
              if (shd && shd.attrs['w:fill'] && shd.attrs['w:fill'] !== 'auto') cell.bg = '#' + shd.attrs['w:fill'];
              cells.push(cell);
            }
            if (cells.length) rows.push({ cells });
          }
          if (rows.length) out.push({ type: 'table', rows });
        }
      }
      return out;
    };
    const body = kid(root, 'w:body');
    const blocks = body ? await readBlocks(body) : [];
    // trailing empty paragraph after a table is a writer artifact
    const clean = blocks.filter((b, i) => !(b.type === 'p' && !b.runs.length && blocks[i - 1] && blocks[i - 1].type === 'table' && !b.list));

    const sect = body ? kid(body, 'w:sectPr') : null;
    const page = { size: 'letter', landscape: false, margins: { top: 1440, right: 1440, bottom: 1440, left: 1440 } };
    if (sect) {
      const pg = kid(sect, 'w:pgSz'), pm = kid(sect, 'w:pgMar');
      if (pg) { const w = +pg.attrs['w:w'], h = +pg.attrs['w:h']; page.landscape = pg.attrs['w:orient'] === 'landscape' || w > h; const short = Math.min(w, h); page.size = Math.abs(short - 11906) < 60 ? 'a4' : Math.abs(Math.max(w, h) - 20160) < 60 ? 'legal' : 'letter'; }
      if (pm) page.margins = { top: +pm.attrs['w:top'], right: +pm.attrs['w:right'], bottom: +pm.attrs['w:bottom'], left: +pm.attrs['w:left'] };
    }
    const hfText = async (kind) => {
      const ref = sect && kid(sect, kind === 'hdr' ? 'w:headerReference' : 'w:footerReference');
      if (!ref || !rels[ref.attrs['r:id']]) return '';
      const x = await opc.getFile('word/' + rels[ref.attrs['r:id']].Target);
      if (!x) return '';
      let out = '';
      const walk = (n) => { if (n.name === 'w:t') out += n.text; else if (n.name === 'w:instrText' && /PAGE/.test(n.text)) out += '{PAGE}'; n.children.forEach(walk); };
      walk(parseXml(x));
      return out.replace(/\{PAGE\}1/g, '{PAGE}');
    };
    const header = await hfText('hdr'), footer = await hfText('ftr');

    const paragraphs = clean.filter((b) => b.type === 'p' && b.runs.length).map((b) => {
      const p = { style: b.style, align: b.align, runs: b.runs };
      if (b.list) { p.list = b.list; p.level = b.level; }
      return p;
    });
    const tables = clean.filter((b) => b.type === 'table').map((t) => ({ rows: t.rows.map((r) => ({ cells: r.cells.map((c) => ({ text: c.text })) })) }));
    const doc = new DocxDocument({ blocks: clean, paragraphs, tables, page, header, footer, pageNumbers: /\{PAGE\}/.test(footer) });
    doc.blocks = clean;
    doc.paragraphs = paragraphs;
    const titlePara = paragraphs.find((p) => p.style === 'Title');
    doc.title = titlePara && titlePara.runs[0] ? titlePara.runs[0].text : '';
    return doc;
  }
}

module.exports = DocxDocument;
