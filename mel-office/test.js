// MelOffice Automated Check Test
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const DocxDocument = require('./src/docx');
const XlsxSpreadsheet = require('./src/xlsx');
const PptxPresentation = require('./src/pptx');

async function runTests() {
  console.log('Testing MelOffice 365 OpenXML engines...');

  // 1. Test MelWord DOCX Export & Import
  const sampleDoc = new DocxDocument({
    title: 'Executive Summary',
    artBorder: 'woodwork',
    paragraphs: [
      {
        style: 'Title',
        align: 'center',
        runs: [{ text: 'MelOffice Suite Architecture', bold: true, size: 36, color: '1A73E8' }]
      },
      {
        style: 'Normal',
        align: 'left',
        runs: [
          { text: 'Conforms strictly to ECMA-376 WordprocessingML standard.', bold: false, size: 24 },
          { text: ' Art borders: woodwork.', italic: true, bold: true, size: 24 }
        ]
      }
    ]
  });

  const docxBuf = await sampleDoc.exportBuffer();
  assert(Buffer.isBuffer(docxBuf) && docxBuf.length > 500, 'DOCX export buffer valid');
  assert(docxBuf.slice(0, 4).toString('hex') === '504b0304', 'DOCX is valid ZIP container (PK\x03\x04)');

  const parsedDoc = await DocxDocument.fromBuffer(docxBuf);
  assert.strictEqual(parsedDoc.paragraphs.length, 2, 'Parsed DOCX has 2 paragraphs');
  assert.strictEqual(parsedDoc.paragraphs[0].runs[0].text, 'MelOffice Suite Architecture', 'Parsed DOCX heading matches');
  console.log('✓ MelWord DOCX export & import validated');

  // 1b. Test MelWord DOCX table parsing & roundtrip
  const sampleDocWithTable = new DocxDocument({
    title: 'Table Test',
    paragraphs: [
      { style: 'Normal', runs: [{ text: 'Before table', size: 24 }] }
    ],
    tables: [
      {
        rows: [
          { cells: [{ text: 'Feature' }, { text: 'Status' }] },
          { cells: [{ text: 'Curves' }, { text: 'Supported' }] }
        ]
      }
    ]
  });
  const tableDocxBuf = await sampleDocWithTable.exportBuffer();
  const parsedTableDoc = await DocxDocument.fromBuffer(tableDocxBuf);
  assert.strictEqual(parsedTableDoc.tables.length, 1, 'Parsed DOCX has 1 table');
  assert.strictEqual(parsedTableDoc.tables[0].rows.length, 2, 'Parsed DOCX table has 2 rows');
  assert.strictEqual(parsedTableDoc.tables[0].rows[0].cells[0].text, 'Feature', 'Parsed DOCX table cell text matches');
  assert.strictEqual(parsedTableDoc.tables[0].rows[1].cells[1].text, 'Supported', 'Parsed DOCX table second row second cell matches');
  console.log('✓ MelWord DOCX table parsing & roundtrip validated');

  // 2. Test MelExcel XLSX Export, Formulas & Import
  const sampleSheet = new XlsxSpreadsheet({
    cells: {
      'A1': { value: 'Product' },
      'B1': { value: 'Cost' },
      'A2': { value: 'Keyboard' },
      'B2': { value: 50 },
      'A3': { value: 'Mouse' },
      'B3': { value: 30 },
      'A4': { value: 'Total' },
      'B4': { formula: 'SUM(B2:B3)' }
    }
  });

  const calcSum = sampleSheet.evaluateFormula('SUM(B2:B3)');
  assert.strictEqual(calcSum, 80, 'Formula SUM calculation correct');

  const calcMult = sampleSheet.evaluateFormula('B2*2');
  assert.strictEqual(calcMult, 100, 'Arithmetic formula calculation correct');

  const xlsxBuf = await sampleSheet.exportBuffer();
  assert(Buffer.isBuffer(xlsxBuf) && xlsxBuf.length > 500, 'XLSX export buffer valid');
  assert(xlsxBuf.slice(0, 4).toString('hex') === '504b0304', 'XLSX is valid ZIP container (PK\x03\x04)');

  const parsedSheet = await XlsxSpreadsheet.fromBuffer(xlsxBuf);
  assert.strictEqual(parsedSheet.cells['A2'].value, 'Keyboard', 'Parsed XLSX shared string matches');
  assert.strictEqual(parsedSheet.cells['B2'].value, 50, 'Parsed XLSX numeric value matches');
  console.log('✓ MelExcel XLSX export & calc engine validated');

  // 2b. Test XLSX workbook-driven sheet resolution
  const customSheet = new XlsxSpreadsheet({
    sheetName: 'Revenue',
    cells: { 'A1': { value: 'Quarter' }, 'B1': { value: 'Revenue' } }
  });
  const customSheetBuf = await customSheet.exportBuffer();
  const parsedCustomSheet = await XlsxSpreadsheet.fromBuffer(customSheetBuf);
  assert.strictEqual(parsedCustomSheet.sheetName, 'Revenue', 'Parsed XLSX sheet name matches workbook');
  assert.strictEqual(parsedCustomSheet.cells['A1'].value, 'Quarter', 'Parsed XLSX first-sheet cells via workbook rels match');
  console.log('✓ MelExcel XLSX workbook sheet resolution validated');

  // 3. Test MelPowerPoint PPTX Export & Import
  const sampleDeck = new PptxPresentation({
    slides: [
      {
        title: 'MelOffice 2026',
        subtitle: 'PresentationML Validation',
        elements: [{ type: 'text', text: 'Slide content 1', size: 20 }]
      },
      {
        title: 'Roadmap & Standards',
        subtitle: 'ECMA-376 OpenXML',
        elements: [{ type: 'text', text: 'Slide content 2', size: 20 }]
      }
    ]
  });

  const pptxBuf = await sampleDeck.exportBuffer();
  assert(Buffer.isBuffer(pptxBuf) && pptxBuf.length > 500, 'PPTX export buffer valid');
  assert(pptxBuf.slice(0, 4).toString('hex') === '504b0304', 'PPTX is valid ZIP container (PK\x03\x04)');

  const parsedDeck = await PptxPresentation.fromBuffer(pptxBuf);
  assert.strictEqual(parsedDeck.slides.length, 2, 'Parsed PPTX has 2 slides');
  assert.strictEqual(parsedDeck.slides[0].title, 'MelOffice 2026', 'Parsed PPTX title matches');
  console.log('✓ MelPowerPoint PPTX export & import validated');

  // 3b. Test PPTX slide background parsing & roundtrip
  const bgDeck = new PptxPresentation({
    slides: [
      { title: 'Background Test', subtitle: '', background: '#FF0000', elements: [] }
    ]
  });
  const bgPptxBuf = await bgDeck.exportBuffer();
  const parsedBgDeck = await PptxPresentation.fromBuffer(bgPptxBuf);
  assert.strictEqual(parsedBgDeck.slides.length, 1, 'Parsed PPTX background deck has 1 slide');
  assert.strictEqual(parsedBgDeck.slides[0].background, '#FF0000', 'Parsed PPTX slide background matches export');
  console.log('✓ MelPowerPoint PPTX background parsing validated');

  // 4b. Test MelPDF PDF editing engine (pdf-lib backed)
  const { MelPdfDocument } = require('./src/pdf');
  const { PDFDocument, StandardFonts } = require('pdf-lib');
  const pdfDoc = await MelPdfDocument.create({ pageSize: { width: 595.28, height: 841.89 } });
  const pdfPage = pdfDoc.doc.getPage(0);
  const pdfFont = await pdfDoc.doc.embedFont(StandardFonts.HelveticaBold);
  await pdfPage.drawText('MelOffice PDF Overlay', { x: 72, y: 700, size: 24, font: pdfFont });
  const pdfBytes = await pdfDoc.doc.save();
  assert(pdfBytes[0] === 0x25 && pdfBytes[1] === 0x50, 'PDF output starts with %PDF header');
  const reloadedPdf = await PDFDocument.load(pdfBytes);
  assert.strictEqual(reloadedPdf.getPageCount(), 1, 'Reloaded PDF has 1 page');
  console.log('✓ MelPDF PDF editing engine validated');


  // 5. Formula engine
  const MelFormula = require('./src/formula');
  const fx = new XlsxSpreadsheet({ cells: { A1: { value: 10 }, A2: { value: 20 }, A3: { value: 30 }, B1: { value: 'x' }, B2: { value: 'y' }, B3: { value: 'x' }, C1: { formula: 'SUM(A1:A3)*2' } } });
  const ev = (f) => fx.evaluateFormula(f);
  assert.strictEqual(ev('SUM(A1:A3)+1'), 61, 'SUM + arithmetic');
  assert.strictEqual(ev('-2^2'), 4, 'unary minus binds tighter than ^ like Excel');
  assert.strictEqual(ev('10/0'), '#DIV/0!', 'division by zero error');
  assert.strictEqual(ev('IF(A1>5,"big","small")'), 'big', 'IF');
  assert.strictEqual(ev('SUMIF(B1:B3,"x",A1:A3)'), 40, 'SUMIF');
  assert.strictEqual(ev('COUNTIF(B1:B3,"x")'), 2, 'COUNTIF');
  assert.strictEqual(ev('VLOOKUP("x",B1:C3,2,FALSE)'), 120, 'VLOOKUP exact reads evaluated formula cells');
  assert.strictEqual(ev('IFERROR(1/0,"e")'), 'e', 'IFERROR');
  assert.strictEqual(ev('CONCATENATE("a",B1,1)'), 'ax1', 'CONCATENATE');
  assert.strictEqual(ev('MEDIAN(A1:A3,100)'), 25, 'MEDIAN');
  assert.strictEqual(ev('INDEX(A1:A3,2)'), 20, 'INDEX');
  assert.strictEqual(ev('MATCH(20,A1:A3,0)'), 2, 'MATCH');
  assert.strictEqual(ev('TEXT(1234.5,"#,##0.00")'), '1,234.50', 'TEXT number format');
  assert.strictEqual(ev('TEXT(45000,"yyyy-mm-dd")'), '2023-03-15', 'TEXT date format');
  assert.strictEqual(ev('NOSUCHFN(1)'), '#NAME?', 'unknown function');
  const circ = new XlsxSpreadsheet({ cells: { A1: { formula: 'A2+1' }, A2: { formula: 'A1+1' } } });
  assert.strictEqual(circ.getCellValue('A1'), '#CIRCULAR!', 'circular reference detected');
  assert.strictEqual(MelFormula.formatValue(0.256, '0.0%'), '25.6%', 'percent format');
  assert.strictEqual(MelFormula.formatValue(-5, '0.00;(0.00)'), '(5.00)', 'negative section');
  console.log('✓ MelFormula engine validated (' + MelFormula.functions.length + ' functions)');

  // 6. XLSX: multi-sheet workbook, styles, number formats, widths, merges, freeze panes, cross-sheet formulas
  const wbOut = new XlsxSpreadsheet({ sheets: [
    { name: 'Data', cells: { A1: { value: 'Name', bold: true, fill: '#FFFF00' }, B1: { value: 'Qty', italic: true, align: 'center' }, B2: { value: 3, fmt: '#,##0.00', border: 'all' }, B3: { formula: 'SUM(B2:B2)*2', fmt: '0%' }, C1: { formula: 'Other!A1+1' } }, colWidths: { A: 25 }, merges: ['A5:B6'], freeze: { rows: 1, cols: 0 } },
    { name: 'Other', cells: { A1: { value: 41 }, B1: { formula: 'IF(A1>40,"hi","lo")' } } }] });
  const wbBack = await XlsxSpreadsheet.fromBuffer(await wbOut.exportBuffer());
  assert.deepStrictEqual(wbBack.sheets.map((s) => s.name), ['Data', 'Other'], 'both sheets round-trip');
  assert.strictEqual(wbBack.sheets[0].cells.A1.bold, true, 'bold style round-trips');
  assert.strictEqual(wbBack.sheets[0].cells.A1.fill, '#FFFF00', 'fill colour round-trips');
  assert.strictEqual(wbBack.sheets[0].cells.B1.align, 'center', 'alignment round-trips');
  assert.strictEqual(wbBack.sheets[0].cells.B2.fmt, '#,##0.00', 'number format round-trips');
  assert.strictEqual(wbBack.sheets[0].cells.B2.border, 'all', 'border round-trips');
  assert.strictEqual(wbBack.sheets[0].colWidths.A, 25, 'column width round-trips');
  assert.deepStrictEqual(wbBack.sheets[0].merges, ['A5:B6'], 'merged cells round-trip');
  assert.deepStrictEqual(wbBack.sheets[0].freeze, { rows: 1, cols: 0 }, 'freeze panes round-trip');
  assert.strictEqual(wbBack.getCellValue('C1'), 42, 'cross-sheet reference evaluates after import');
  assert.strictEqual(wbBack.evaluateFormula('Other!B1'), 'hi', 'cross-sheet formula text result');
  console.log('✓ MelExcel workbook (sheets, styles, formats, merges, freeze) validated');

  // 7. DOCX: ordered body, lists, hyperlinks, images, tables, header/footer, page setup
  const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const richDoc = new DocxDocument({
    blocks: [
      { type: 'p', style: 'Heading1', runs: [{ text: 'Title', bold: true }] },
      { type: 'p', align: 'justify', spacing: { line: 1.5 }, runs: [{ text: 'Hello ' }, { text: 'link', href: 'https://example.com', underline: true }, { text: ' sup', sup: true, highlight: '#ffff00' }, { br: true }, { text: 'x', color: '#ff0000', size: 20, font: 'Arial' }] },
      { type: 'p', list: 'bullet', level: 0, runs: [{ text: 'b1' }] }, { type: 'p', list: 'bullet', level: 1, runs: [{ text: 'b2' }] },
      { type: 'p', list: 'number', level: 0, runs: [{ text: 'n1' }] }, { type: 'p', list: 'number', level: 0, runs: [{ text: 'n2' }] },
      { type: 'p', runs: [{ image: { data: tinyPng, mime: 'image/png', w: 50, h: 40 } }] },
      { type: 'pagebreak' },
      { type: 'table', rows: [{ cells: [{ text: 'a', bg: '#eeeeee' }, { blocks: [{ type: 'p', runs: [{ text: 'b', bold: true }] }] }] }] },
      { type: 'p', runs: [{ text: 'after table' }] }
    ],
    header: 'Head', footer: 'Pg {PAGE}', page: { size: 'a4', landscape: true, margins: { top: 720, right: 720, bottom: 720, left: 720 } }
  });
  const richBack = await DocxDocument.fromBuffer(await richDoc.exportBuffer());
  const kinds = richBack.blocks.map((b) => b.type + (b.style && b.style !== 'Normal' ? ':' + b.style : '') + (b.list ? ':' + b.list + b.level : ''));
  assert.deepStrictEqual(kinds, ['p:Heading1', 'p', 'p:bullet0', 'p:bullet1', 'p:number0', 'p:number0', 'p', 'pagebreak', 'table', 'p'], 'document order preserved (tables stay between paragraphs)');
  assert.strictEqual(richBack.blocks[1].runs[1].href, 'https://example.com', 'hyperlink target round-trips');
  assert(richBack.blocks[1].runs[2].sup && richBack.blocks[1].runs[2].highlight, 'superscript + highlight round-trip');
  assert(richBack.blocks[1].runs.some((r) => r.br), 'line break round-trips');
  assert.strictEqual(richBack.blocks[1].spacing.line, 1.5, 'line spacing round-trips');
  assert(richBack.blocks[6].runs[0].image && richBack.blocks[6].runs[0].image.data.length === tinyPng.length, 'embedded image bytes round-trip');
  assert.strictEqual(richBack.blocks[8].rows[0].cells[0].bg, '#EEEEEE', 'table cell shading round-trips');
  assert.strictEqual(richBack.header, 'Head', 'header text round-trips');
  assert.strictEqual(richBack.footer, 'Pg {PAGE}', 'footer with PAGE field round-trips');
  assert.deepStrictEqual([richBack.page.size, richBack.page.landscape, richBack.page.margins.left], ['a4', true, 720], 'page setup round-trips');
  assert(/<ol>/.test(richBack.toEditorHtml()) && /<ul>/.test(richBack.toEditorHtml()) && /<img /.test(richBack.toEditorHtml()), 'editor HTML renders lists and images');
  console.log('✓ MelWord rich DOCX (lists, links, images, header/footer, page setup) validated');

  // 8. PPTX: master/theme parts, body text, shapes, pictures, notes, transitions
  const pngUrl = 'data:image/png;base64,' + tinyPng.toString('base64');
  const richDeck = new PptxPresentation({ theme: 'ocean', slides: [{ title: 'T & Q', subtitle: 'sub', bg: '#112233', body: '<p>• one <b>bold</b></p><p>• two</p><p>plain</p>', notes: 'my notes\nline2', transition: 'fade',
    shapes: [{ kind: 'ellipse', x: 10, y: 20, w: 100, h: 50, fill: '#ff0000', text: 'hi' }, { kind: 'image', x: 300, y: 300, w: 50, h: 50, src: pngUrl }, { kind: 'textbox', x: 5, y: 5, w: 200, h: 40, text: 'tb' }] }] });
  const deckBuf = await richDeck.exportBuffer();
  const JSZip = require('jszip');
  const deckZip = await JSZip.loadAsync(deckBuf);
  ['ppt/slideMasters/slideMaster1.xml', 'ppt/slideLayouts/slideLayout1.xml', 'ppt/theme/theme1.xml', 'ppt/notesSlides/notesSlide1.xml', 'ppt/media/image1.png'].forEach((part) => assert(deckZip.file(part), 'PPTX contains ' + part));
  const deckBack = (await PptxPresentation.fromBuffer(deckBuf)).slides[0];
  assert.strictEqual(deckBack.title, 'T & Q', 'title round-trips');
  assert.strictEqual(deckBack.notes, 'my notes\nline2', 'speaker notes round-trip');
  assert.strictEqual(deckBack.transition, 'fade', 'transition round-trips');
  assert.deepStrictEqual(deckBack.shapes.map((s) => s.kind).sort(), ['ellipse', 'image', 'textbox'], 'shapes, picture and text box round-trip');
  assert(/• one/.test(deckBack.body) && /plain/.test(deckBack.body), 'body bullets round-trip');
  console.log('✓ MelPowerPoint master/theme, shapes, pictures, notes and transitions validated');

  // 9. PDF: page management, annotations, text extraction
  const pm = await MelPdfDocument.create();
  await MelPdfDocument.addText(pm.doc, { text: 'Hello World (test)', x: 72, y: 700, size: 20 });
  await MelPdfDocument.insertBlankPage(pm.doc, 1);
  MelPdfDocument.rotatePage(pm.doc, 0);
  MelPdfDocument.highlight(pm.doc, 1, { x: 60, y: 690, width: 200, height: 30 });
  MelPdfDocument.rectangle(pm.doc, 1, { x: 10, y: 10, width: 50, height: 50 });
  MelPdfDocument.line(pm.doc, 1, { x1: 0, y1: 0, x2: 50, y2: 50 });
  await MelPdfDocument.stamp(pm.doc, 1, { text: 'DRAFT', x: 100, y: 300 });
  await MelPdfDocument.watermark(pm.doc, 'CONF');
  await MelPdfDocument.addPageNumbers(pm.doc);
  MelPdfDocument.setMetadata(pm.doc, { title: 'T', author: 'A' });
  const pmBytes = await pm.doc.save();
  const pmBack = await MelPdfDocument.load(pmBytes);
  assert.strictEqual(MelPdfDocument.getMetadata(pmBack).title, 'T', 'PDF metadata round-trips');
  assert.strictEqual(pmBack.getPage(0).getRotation().angle, 90, 'PDF page rotation round-trips');
  assert(/Hello World \(test\)/.test(MelPdfDocument.extractText(pmBack)[0]), 'PDF text extraction reads page text');
  assert.strictEqual(await MelPdfDocument.merge(pmBack, pmBytes), 2, 'PDF merge appends pages');
  MelPdfDocument.movePage(pmBack, 3, 0);
  assert.strictEqual(pmBack.getPageCount(), 4, 'PDF page count after merge');
  MelPdfDocument.deletePage(pmBack, 0);
  assert.strictEqual((await MelPdfDocument.extractPages(pmBack, [0, 1])).getPageCount(), 2, 'PDF extract pages');
  assert.strictEqual((await MelPdfDocument.split(pmBack)).length, 3, 'PDF split yields one doc per page');
  console.log('✓ MelPDF page management, annotations and text extraction validated');

  // 10. XLSX conditional formatting, autofilter and hidden rows
  {
    const wbCf = new XlsxSpreadsheet({ sheets: [{ name: 'S', cells: { A1: { value: 'n' }, A2: { value: 5 }, A3: { value: 50 }, B2: { value: 'foo bar' } },
      cf: [{ range: 'A2:A3', op: '>', value: '10', fill: '#fecaca', color: '#991b1b' }, { range: 'B1:B9', op: 'contains', value: 'foo', fill: '#00ff00', color: '' }, { range: 'A2:A3', op: 'between', value: '1', value2: '9', fill: '#0000ff', color: '' }],
      hiddenRows: [2], filter: { col: 'A', op: '>', val: '10', hdr: true } }] });
    const cfBack = (await XlsxSpreadsheet.fromBuffer(await wbCf.exportBuffer())).sheets[0];
    assert.deepStrictEqual(cfBack.cf.map((r) => [r.op, r.range, r.fill]), [['>', 'A2:A3', '#FECACA'], ['contains', 'B1:B9', '#00FF00'], ['between', 'A2:A3', '#0000FF']], 'conditional formatting rules round-trip');
    assert.strictEqual(cfBack.cf[0].color, '#991B1B', 'rule font colour round-trips');
    assert.deepStrictEqual(cfBack.hiddenRows, [2], 'hidden (filtered) rows round-trip');
    assert.strictEqual(cfBack.filter.op + cfBack.filter.val + cfBack.filter.col, '>10A', 'autofilter criterion round-trips');
    console.log('✓ MelExcel conditional formatting and autofilter validated');
  }

  // 11. PDF real annotations + composite-font text extraction
  {
    const { PDFName } = require('pdf-lib');
    const ad = await MelPdfDocument.create();
    await MelPdfDocument.addText(ad.doc, { text: 'Hello World (test)', x: 72, y: 700, size: 20 });
    MelPdfDocument.highlight(ad.doc, 0, { x: 60, y: 690, width: 100, height: 30, contents: 'hl' });
    MelPdfDocument.rectangle(ad.doc, 0, { x: 10, y: 10, width: 50, height: 50, fill: '#00ff00' });
    MelPdfDocument.ellipse(ad.doc, 0, { x: 100, y: 100, width: 60, height: 40 });
    MelPdfDocument.line(ad.doc, 0, { x1: 0, y1: 0, x2: 50, y2: 50 });
    MelPdfDocument.freehand(ad.doc, 0, [{ x: 1, y: 1 }, { x: 5, y: 9 }, { x: 20, y: 3 }]);
    await MelPdfDocument.freeText(ad.doc, 0, { text: 'Note', x: 200, y: 200 });
    await MelPdfDocument.stamp(ad.doc, 0, { text: 'DRAFT', x: 100, y: 300, rotate: 30 });
    const adBack = await MelPdfDocument.load(await ad.doc.save());
    assert.deepStrictEqual(MelPdfDocument.listAnnotations(adBack).map((a) => a.type), ['Highlight', 'Square', 'Circle', 'Line', 'Ink', 'FreeText', 'Stamp'], 'annotations are real /Annot objects');
    const hl = adBack.context.lookup(adBack.getPage(0).node.Annots().get(0));
    assert(hl.get(PDFName.of('AP')) && hl.get(PDFName.of('QuadPoints')), 'annotation has an appearance stream and quad points');
    MelPdfDocument.removeAnnotation(adBack, 0, 0);
    assert.strictEqual(MelPdfDocument.listAnnotations(adBack).length, 6, 'annotation can be removed');
    // Type0 font with ToUnicode CMap, text split across lines and a form XObject
    const cx = adBack.context, page = adBack.getPage(0);
    const tu = cx.stream('begincmap 1 begincodespacerange <0000> <FFFF> endcodespacerange 2 beginbfchar <0001> <0048> <0002> <0069> endbfchar 1 beginbfrange <0003> <0005> <0041> endbfrange endcmap');
    const fontRef = cx.register(cx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'X', Encoding: 'Identity-H', ToUnicode: cx.register(tu) }));
    page.node.Resources().get(PDFName.of('Font')).set(PDFName.of('FX'), fontRef);
    page.node.addContentStream(cx.register(cx.stream('BT /FX 12 Tf 72 600 Td <00010002> Tj 0 -20 Td <000300040005> Tj ET')));
    const txt = MelPdfDocument.extractText(adBack)[0];
    assert(/Hello World \(test\)/.test(txt) && /Hi\nABC/.test(txt), 'text extraction decodes ToUnicode composite fonts and line breaks: ' + JSON.stringify(txt));
    console.log('✓ MelPDF real annotations and CMap text extraction validated');
  }

  // 12. PPTX slide layouts
  {
    const keys = ['title', 'content', 'section', 'two', 'titleOnly', 'blank'];
    const lyBuf = await new PptxPresentation({ slides: keys.map((k, i) => ({ title: k === 'blank' ? '' : 'T' + i, subtitle: k === 'title' ? 'sub' : '', layout: k, body: k === 'blank' || k === 'titleOnly' ? '' : '<p>• one</p>', body2: k === 'two' ? '<p>right</p>' : '' })) }).exportBuffer();
    const lyBack = (await PptxPresentation.fromBuffer(lyBuf)).slides;
    assert.deepStrictEqual(lyBack.map((s) => s.layout), keys, 'each slide keeps its layout');
    assert.strictEqual(lyBack[3].body2.replace(/<[^>]+>/g, ''), 'right', 'two-content layout keeps its second placeholder');
    const lyZip = await require('jszip').loadAsync(lyBuf);
    assert.strictEqual(Object.keys(lyZip.files).filter((f) => /slideLayouts\/slideLayout\d+\.xml$/.test(f)).length, 6, 'package carries six slide layouts');
    console.log('✓ MelPowerPoint slide layouts validated');
  }

  // Save sample files
  fs.mkdirSync(path.join(__dirname, 'samples'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'samples', 'sample.docx'), docxBuf);
  fs.writeFileSync(path.join(__dirname, 'samples', 'sample.xlsx'), xlsxBuf);
  fs.writeFileSync(path.join(__dirname, 'samples', 'sample.pptx'), pptxBuf);
  console.log('✓ Sample OpenXML files generated in samples/');

  console.log('\nALL MelOffice 365 TESTS PASSED SUCCESFULLY!\n');
}

runTests().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
