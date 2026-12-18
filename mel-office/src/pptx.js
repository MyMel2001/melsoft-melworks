// MelOffice PresentationML (ECMA-376 pml) Reader & Writer
// Slide model: {title, subtitle, titleSize, subtitleSize, titleBold, background|bg, body (HTML), notes, transition,
//   elements:[{type:'text',text,x,y,w,h,size,bold,color}], shapes:[{kind:'rect|ellipse|triangle|rightArrow|line|textbox|image', x,y,w,h (slide px, 1280x720), fill, stroke, text, src (data URL for images)}]}
const OPCContainer = require('./opc');
const { parseXml, kids, kid, find } = require('./xmlmini');

const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const REL = R + '/';
const SLIDE_W = 12192000, SLIDE_H = 6858000, EMU = 9525;
const TRANSITIONS = ['fade', 'push', 'wipe', 'split', 'cover', 'zoom', 'cut'];
const PRESETS = { rect: 'rect', ellipse: 'ellipse', triangle: 'triangle', rightArrow: 'rightArrow', line: 'line', textbox: 'rect', roundRect: 'roundRect', diamond: 'diamond', star5: 'star5' };

// Slide layouts (geometry in slide px, 1280x720). title/subtitle/body/body2 are the placeholder boxes each layout provides.
const LAYOUTS = {
  title: { name: 'Title Slide', type: 'title', n: 1, title: [64, 190, 1152, 150], subtitle: [64, 350, 1152, 90], body: [64, 470, 1152, 190] },
  content: { name: 'Title and Content', type: 'obj', n: 2, title: [64, 38, 1152, 120], subtitle: [64, 158, 1152, 68], body: [64, 240, 1152, 400] },
  section: { name: 'Section Header', type: 'secHead', n: 3, title: [64, 230, 1152, 130], subtitle: [64, 370, 1152, 80], body: [64, 470, 1152, 190] },
  two: { name: 'Two Content', type: 'twoObj', n: 4, title: [64, 38, 1152, 120], subtitle: [64, 158, 1152, 68], body: [64, 240, 560, 400], body2: [656, 240, 560, 400] },
  titleOnly: { name: 'Title Only', type: 'titleOnly', n: 5, title: [64, 38, 1152, 120], subtitle: [64, 158, 1152, 68], body: null },
  blank: { name: 'Blank', type: 'blank', n: 6, title: null, subtitle: null, body: null }
};
const LAYOUT_KEYS = Object.keys(LAYOUTS);
const layoutOf = (slide) => (LAYOUTS[slide.layout] ? slide.layout : 'content');

const THEMES = {
  office: { name: 'Office', colors: ['000000', 'FFFFFF', '44546A', 'E7E6E6', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47', '0563C1', '954F72'], major: 'Calibri Light', minor: 'Calibri' },
  ocean: { name: 'Ocean', colors: ['0F172A', 'FFFFFF', '1E3A5F', 'E0F2FE', '0284C7', '06B6D4', '64748B', 'F59E0B', '38BDF8', '22C55E', '0369A1', '7C3AED'], major: 'Segoe UI Semibold', minor: 'Segoe UI' },
  forest: { name: 'Forest', colors: ['1B2A1F', 'FFFFFF', '2F4F3A', 'ECFDF5', '16A34A', '65A30D', '78716C', 'CA8A04', '4ADE80', '0D9488', '15803D', '9333EA'], major: 'Georgia', minor: 'Calibri' },
  sunset: { name: 'Sunset', colors: ['3B0A1A', 'FFFFFF', '7C2D12', 'FFF7ED', 'EA580C', 'DC2626', '78716C', 'FACC15', 'FB923C', 'DB2777', 'C2410C', '7E22CE'], major: 'Trebuchet MS', minor: 'Calibri' }
};

const escapeXml = (str) => (str === undefined || str === null ? '' : String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;'));
const hex = (c, d = '000000') => (c ? String(c).replace('#', '').toUpperCase() : d);
const decodeEntities = (s) => String(s).replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');

// HTML (contenteditable body) -> paragraphs with runs
function htmlToParagraphs(html) {
  const out = [];
  const src = String(html || '').replace(/<img\b[^>]*>/gi, '').replace(/<\/(p|div|li|h[1-6])>/gi, '</p>\u0001').replace(/<br\s*\/?>/gi, '\u0001');
  for (const chunk of src.split('\u0001')) {
    const alignM = /text-align:\s*(left|center|right|justify)/i.exec(chunk);
    const runs = [];
    let bold = 0, ital = 0, und = 0;
    const re = /<(\/?)(b|strong|i|em|u)\b[^>]*>|<[^>]+>|([^<]+)/gi; let m;
    const sizeM = /font-size:\s*([\d.]+)px/i.exec(chunk);
    const hasBoldStyle = /font-weight:\s*(bold|[6-9]00)/i.test(chunk);
    while ((m = re.exec(chunk))) {
      if (m[2]) { const t = m[2].toLowerCase(), d = m[1] ? -1 : 1; if (t === 'b' || t === 'strong') bold = Math.max(0, bold + d); else if (t === 'i' || t === 'em') ital = Math.max(0, ital + d); else und = Math.max(0, und + d); }
      else if (m[3] !== undefined) { const t = decodeEntities(m[3]); if (t.trim() || t.length) runs.push({ text: t, b: !!bold || hasBoldStyle, i: !!ital, u: !!und }); }
    }
    const text = runs.map((r) => r.text).join('');
    if (!text.trim()) continue;
    let bullet = false;
    if (/^\s*[••\-*]\s+/.test(text)) { bullet = true; runs[0].text = runs[0].text.replace(/^\s*[••\-*]\s+/, ''); }
    out.push({ runs, bullet, align: alignM ? alignM[1].toLowerCase() : null, size: sizeM ? parseFloat(sizeM[1]) : null });
  }
  return out;
}
function extractImages(html) {
  const imgs = [];
  const re = /<img\b[^>]*src="(data:image\/(png|jpe?g|gif);base64,([^"]+))"[^>]*>/gi; let m;
  while ((m = re.exec(html || ''))) imgs.push({ mime: 'image/' + (m[2] === 'jpg' ? 'jpeg' : m[2]), data: Buffer.from(m[3], 'base64') });
  return imgs;
}

class PptxPresentation {
  constructor(options = {}) {
    this.theme = options.theme || 'office';
    this.slides = options.slides || [
      {
        title: 'MelOffice Presentation',
        subtitle: 'Created with MelSlideshows (ECMA-376 OpenXML standard)',
        background: '#1E293B',
        textColor: '#FFFFFF',
        elements: [{ type: 'text', text: 'MelSoft Enterprise Solutions 2026', x: 100, y: 280, size: 24, color: '#38BDF8' }],
        body: '<p>• Full native support for PresentationML (pml.xsd)</p><p>• Dynamic multi-slide presentation manager</p><p>• Export directly to MelSlideshows .pptx files</p>'
      },
      {
        title: 'High Performance & Modularity',
        subtitle: 'Key Architectural Highlights',
        background: '#FFFFFF',
        textColor: '#0F172A',
        elements: [{ type: 'text', text: '• Native Electron / Node.js Engine\n• 100% ECMA-376 Strict XML Compatibility\n• Fully Responsive Ribbon UI', x: 80, y: 150, size: 20, color: '#334155' }],
        shapes: [{ kind: 'rect', x: 500, y: 140, w: 200, h: 120, fill: '#0284C7' }],
        body: ''
      }
    ];
  }

  static escapeXml(str) { return escapeXml(str); }
  static get THEMES() { return THEMES; }
  static get LAYOUTS() { return LAYOUTS; }
  static get TRANSITIONS() { return TRANSITIONS; }
  static uint8ToBase64(bytes) { return Buffer.from(bytes).toString('base64'); }

  static buildBodyHtml(elements) {
    const parts = [];
    for (const el of elements || []) {
      if (el.type === 'image') {
        const mime = el.filename ? (/\.png$/i.test(el.filename) ? 'image/png' : /\.jpe?g$/i.test(el.filename) ? 'image/jpeg' : 'image/gif') : 'image/png';
        const src = `data:${mime};base64,${PptxPresentation.uint8ToBase64(el.data)}`;
        parts.push(`<img src="${src}" alt="${escapeXml(el.name || 'Image')}" style="max-width:${Math.max(10, el.w || 100)}px; max-height:60vh; display:block; margin:8px auto;">`);
      } else if (el.type === 'text') {
        const style = `font-size:${Math.round(el.size || 18)}px; font-weight:${el.bold ? 'bold' : 'normal'}; color:${el.color || '#334155'};`;
        String(el.text || '').split('\n').forEach((line) => parts.push(`<p style="${style}">${escapeXml(line)}</p>`));
      }
    }
    return parts.join('');
  }

  // ------------------------------------------------------------- writer
  paraXml(p, defaults = {}) {
    const size = p.size || defaults.size || 18, color = defaults.color;
    const algn = { left: 'l', center: 'ctr', right: 'r', justify: 'just' }[p.align || defaults.align] || null;
    let x = `<a:p><a:pPr${p.bullet ? ' marL="342900" indent="-342900"' : ''}${algn ? ` algn="${algn}"` : ''}>${p.bullet ? '<a:buFont typeface="Arial"/><a:buChar char="&#8226;"/>' : '<a:buNone/>'}</a:pPr>`;
    for (const r of p.runs) {
      x += `<a:r><a:rPr lang="en-US" sz="${Math.round(size * 75)}"${r.b || defaults.bold ? ' b="1"' : ''}${r.i ? ' i="1"' : ''}${r.u ? ' u="sng"' : ''} dirty="0">${color ? `<a:solidFill><a:srgbClr val="${hex(color)}"/></a:solidFill>` : ''}</a:rPr><a:t>${escapeXml(r.text)}</a:t></a:r>`;
    }
    return x + '</a:p>';
  }
  xfrm(x, y, w, h) { return `<a:xfrm><a:off x="${Math.round(x * EMU)}" y="${Math.round(y * EMU)}"/><a:ext cx="${Math.round(w * EMU)}" cy="${Math.round(h * EMU)}"/></a:xfrm>`; }

  makeSlideContext() {
    const ctx = { rels: [], media: [], id: 10, notes: false, addRel(type, target, ext) { const id = 'rId' + (ctx.rels.length + 2); ctx.rels.push({ id, type, target, ext }); return id; } };
    return ctx;
  }

  generateSlideXml(slide, index, ctx = this.makeSlideContext()) {
    const bg = hex(slide.background || slide.bg, 'FFFFFF');
    const textColor = slide.textColor || null;
    let sp = '';
    const nextId = () => ++ctx.id;
    const titleColor = textColor || (bg !== 'FFFFFF' && PptxPresentation.isDark(bg) ? '#FFFFFF' : null);
    const L = LAYOUTS[layoutOf(slide)], isTitleLayout = L.type === 'title';
    // Title placeholder (positioned by the slide's layout)
    if (L.title || slide.title) sp += `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${isTitleLayout ? 'ctrTitle' : 'title'}"/></p:nvPr></p:nvSpPr><p:spPr>${this.xfrm(...(L.title || [64, 38, 1152, 120]))}</p:spPr><p:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" b="${slide.titleBold ? '1' : '0'}" sz="${Math.round((slide.titleSize || 36) * 100)}" dirty="0">${titleColor ? `<a:solidFill><a:srgbClr val="${hex(titleColor)}"/></a:solidFill>` : ''}</a:rPr><a:t>${escapeXml(slide.title)}</a:t></a:r></a:p></p:txBody></p:sp>`;
    if (slide.subtitle) {
      sp += `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Subtitle"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="subTitle" idx="1"/></p:nvPr></p:nvSpPr><p:spPr>${this.xfrm(...(L.subtitle || [64, 158, 1152, 68]))}</p:spPr><p:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="${Math.round((slide.subtitleSize || 20) * 100)}" dirty="0">${titleColor ? `<a:solidFill><a:srgbClr val="${hex(titleColor)}"/></a:solidFill>` : ''}</a:rPr><a:t>${escapeXml(slide.subtitle)}</a:t></a:r></a:p></p:txBody></p:sp>`;
    }
    // Body (HTML) -> body placeholder paragraphs + embedded images
    const paras = htmlToParagraphs(slide.body);
    if (paras.length) {
      sp += `<p:sp><p:nvSpPr><p:cNvPr id="4" name="Content"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="2"/></p:nvPr></p:nvSpPr><p:spPr>${this.xfrm(...(L.body || [64, 240, 1152, 400]))}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${paras.map((p) => this.paraXml(p, { size: 22, color: titleColor })).join('')}</p:txBody></p:sp>`;
    }
    const paras2 = htmlToParagraphs(slide.body2);
    if (paras2.length) {
      sp += `<p:sp><p:nvSpPr><p:cNvPr id="5" name="Content 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="3"/></p:nvPr></p:nvSpPr><p:spPr>${this.xfrm(...(L.body2 || [656, 240, 560, 400]))}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>${paras2.map((p) => this.paraXml(p, { size: 22, color: titleColor })).join('')}</p:txBody></p:sp>`;
    }
    const addPic = (img, x, y, w, h, name) => {
      const ext = /jpe?g/.test(img.mime) ? 'jpeg' : /gif/.test(img.mime) ? 'gif' : 'png';
      ctx.media.push({ data: img.data, ext });
      const rid = ctx.addRel('image', `../media/image${ctx.media.length}.${ext}`, ext);
      ctx.media[ctx.media.length - 1].rid = rid;
      return `<p:pic><p:nvPicPr><p:cNvPr id="${nextId()}" name="${escapeXml(name)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${this.xfrm(x, y, w, h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    };
    extractImages(slide.body).forEach((img, i) => { sp += addPic(img, 440, 250 + i * 10, 400, 300, 'Picture ' + (i + 1)); });

    // Free-floating text elements (legacy) — only when no body HTML replaces them
    if (!paras.length) {
      for (const el of slide.elements || []) {
        if (el.type === 'text') {
          const lines = String(el.text || '').split('\n').map((l) => { const b = /^\s*[•\-*]\s+/.test(l); return { runs: [{ text: l.replace(/^\s*[•\-*]\s+/, ''), b: !!el.bold }], bullet: b, size: el.size }; });
          sp += `<p:sp><p:nvSpPr><p:cNvPr id="${nextId()}" name="TextBox"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${this.xfrm(el.x || 100, el.y || 100, el.w || 420, el.h || 110)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${lines.map((l) => this.paraXml(l, { size: el.size || 18, color: el.color })).join('')}</p:txBody></p:sp>`;
        } else if (el.type === 'image' && el.data) {
          sp += addPic({ data: el.data, mime: el.filename && /\.jpe?g$/i.test(el.filename) ? 'image/jpeg' : 'image/png' }, el.x || 100, el.y || 100, el.w || 300, el.h || 200, el.name || 'Image');
        }
      }
    }
    // Shapes / text boxes / pictures
    for (const s of slide.shapes || []) {
      if (s.kind === 'image' && s.src) {
        const m = /^data:(image\/[a-z+]+);base64,(.*)$/i.exec(s.src);
        if (m) sp += addPic({ mime: m[1], data: Buffer.from(m[2], 'base64') }, s.x, s.y, s.w, s.h, 'Picture');
        continue;
      }
      const prst = PRESETS[s.kind] || 'rect';
      const isLine = prst === 'line';
      const fill = s.kind === 'textbox' ? '<a:noFill/>' : isLine ? '' : s.fill ? `<a:solidFill><a:srgbClr val="${hex(s.fill)}"/></a:solidFill>` : '<a:noFill/>';
      const ln = s.stroke || isLine ? `<a:ln w="${Math.round((s.strokeWidth || 2) * EMU)}"><a:solidFill><a:srgbClr val="${hex(s.stroke, '334155')}"/></a:solidFill></a:ln>` : s.kind === 'textbox' ? '' : '<a:ln><a:noFill/></a:ln>';
      const shapeParas = s.text ? String(s.text).split('\n').map((l) => `<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="${Math.round((s.size || 18) * 75)}" dirty="0"><a:solidFill><a:srgbClr val="${hex(s.color, s.kind === 'textbox' ? '0F172A' : 'FFFFFF')}"/></a:solidFill></a:rPr><a:t>${escapeXml(l)}</a:t></a:r></a:p>`).join('') : '<a:p><a:endParaRPr lang="en-US"/></a:p>';
      sp += `<p:sp><p:nvSpPr><p:cNvPr id="${nextId()}" name="${escapeXml(s.kind === 'textbox' ? 'TextBox' : 'Shape')}"/><p:cNvSpPr${s.kind === 'textbox' ? ' txBox="1"' : ''}/><p:nvPr/></p:nvSpPr><p:spPr>${this.xfrm(s.x, s.y, s.w, s.h)}<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>${fill}${ln}</p:spPr><p:txBody><a:bodyPr wrap="square" anchor="ctr"/><a:lstStyle/>${shapeParas}</p:txBody></p:sp>`;
    }
    const trans = TRANSITIONS.includes(slide.transition) ? `<p:transition spd="med"><p:${slide.transition === 'cut' ? 'cut' : slide.transition}/></p:transition>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sld xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}"><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bg}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${sp}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${trans}</p:sld>`;
  }
  static isDark(h) { const n = parseInt(h, 16); const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return (r * 299 + g * 587 + b * 114) / 1000 < 128; }

  themeXml() {
    const t = THEMES[this.theme] || THEMES.office;
    const names = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
    const fill3 = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3);
    const ln3 = '<a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>'.repeat(3);
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<a:theme xmlns:a="${A}" name="${escapeXml(t.name)}"><a:themeElements><a:clrScheme name="${escapeXml(t.name)}">${names.map((n, i) => `<a:${n}><a:srgbClr val="${t.colors[i]}"/></a:${n}>`).join('')}</a:clrScheme><a:fontScheme name="${escapeXml(t.name)}"><a:majorFont><a:latin typeface="${escapeXml(t.major)}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="${escapeXml(t.minor)}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst>${fill3}</a:fillStyleLst><a:lnStyleLst>${ln3}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill3}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  }
  masterXml(kind) {
    const tree = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree>';
    const clr = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
    const head = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
    if (kind === 'notes') return `${head}<p:notesMaster xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}"><p:cSld>${tree}</p:cSld>${clr}</p:notesMaster>`;
    return `${head}<p:sldMaster xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}"><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>${tree}</p:cSld>${clr}<p:sldLayoutIdLst>${LAYOUT_KEYS.map((k, i) => `<p:sldLayoutId id="${2147483649 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="3600"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2200"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;
  }
  layoutXml(key = 'blank') {
    const L = LAYOUTS[key];
    const ph = (id, name, type, idx, g, prompt) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${type}"${idx !== null ? ` idx="${idx}"` : ''}/></p:nvPr></p:nvSpPr><p:spPr>${this.xfrm(...g)}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${prompt}</a:t></a:r></a:p></p:txBody></p:sp>`;
    let sp = '';
    if (L.title) sp += ph(2, 'Title', L.type === 'title' ? 'ctrTitle' : 'title', null, L.title, 'Click to edit Master title style');
    if (L.subtitle) sp += ph(3, 'Subtitle', 'subTitle', 1, L.subtitle, 'Click to edit Master subtitle style');
    if (L.body) sp += ph(4, 'Content Placeholder', 'body', 2, L.body, 'Click to edit Master text styles');
    if (L.body2) sp += ph(5, 'Content Placeholder 2', 'body', 3, L.body2, 'Click to edit Master text styles');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sldLayout xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}" type="${L.type}" preserve="1"><p:cSld name="${L.name}"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${sp}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  }
  notesXml(text) {
    const lines = String(text || '').split('\n').map((l) => `<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${escapeXml(l)}</a:t></a:r></a:p>`).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:notes xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${lines}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
  }

  async exportBuffer() {
    const opc = new OPCContainer();
    const CT = 'application/vnd.openxmlformats-officedocument.presentationml.';
    const relHead = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
    opc.addDefaultContentType('rels', 'application/vnd.openxmlformats-package.relationships+xml');
    opc.addDefaultContentType('xml', 'application/xml');
    opc.addDefaultContentType('png', 'image/png'); opc.addDefaultContentType('jpeg', 'image/jpeg'); opc.addDefaultContentType('gif', 'image/gif');
    opc.addOverrideContentType('/ppt/presentation.xml', CT + 'presentation.main+xml');
    opc.addOverrideContentType('/ppt/slideMasters/slideMaster1.xml', CT + 'slideMaster+xml');
    LAYOUT_KEYS.forEach((k, i) => opc.addOverrideContentType(`/ppt/slideLayouts/slideLayout${i + 1}.xml`, CT + 'slideLayout+xml'));
    opc.addOverrideContentType('/ppt/theme/theme1.xml', 'application/vnd.openxmlformats-officedocument.theme+xml');
    opc.addRelationship('rId1', REL + 'officeDocument', 'ppt/presentation.xml');
    opc.addFile('ppt/slideMasters/slideMaster1.xml', this.masterXml('slide'));
    opc.addFile('ppt/slideMasters/_rels/slideMaster1.xml.rels', `${relHead}${LAYOUT_KEYS.map((k, i) => `<Relationship Id="rId${i + 1}" Type="${REL}slideLayout" Target="../slideLayouts/slideLayout${i + 1}.xml"/>`).join('')}<Relationship Id="rId${LAYOUT_KEYS.length + 1}" Type="${REL}theme" Target="../theme/theme1.xml"/></Relationships>`);
    LAYOUT_KEYS.forEach((k, i) => {
      opc.addFile(`ppt/slideLayouts/slideLayout${i + 1}.xml`, this.layoutXml(k));
      opc.addFile(`ppt/slideLayouts/_rels/slideLayout${i + 1}.xml.rels`, `${relHead}<Relationship Id="rId1" Type="${REL}slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`);
    });
    opc.addFile('ppt/theme/theme1.xml', this.themeXml());

    const hasNotes = this.slides.some((s) => s.notes && String(s.notes).trim());
    let presRels = relHead + `<Relationship Id="rId1" Type="${REL}slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rId2" Type="${REL}theme" Target="theme/theme1.xml"/>`;
    if (hasNotes) {
      opc.addOverrideContentType('/ppt/notesMasters/notesMaster1.xml', CT + 'notesMaster+xml');
      opc.addOverrideContentType('/ppt/theme/theme2.xml', 'application/vnd.openxmlformats-officedocument.theme+xml');
      opc.addFile('ppt/notesMasters/notesMaster1.xml', this.masterXml('notes'));
      opc.addFile('ppt/notesMasters/_rels/notesMaster1.xml.rels', `${relHead}<Relationship Id="rId1" Type="${REL}theme" Target="../theme/theme2.xml"/></Relationships>`);
      opc.addFile('ppt/theme/theme2.xml', this.themeXml());
      presRels += `<Relationship Id="rId3" Type="${REL}notesMaster" Target="notesMasters/notesMaster1.xml"/>`;
    }
    let presXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:presentation xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${hasNotes ? '<p:notesMasterIdLst><p:notesMasterId r:id="rId3"/></p:notesMasterIdLst>' : ''}<p:sldIdLst>`;
    let mediaCount = 0;
    this.slides.forEach((slide, idx) => {
      const n = idx + 1, relId = `rId${n + 10}`, ctx = this.makeSlideContext();
      // media numbering is global: pre-offset by existing media count
      const xml = this.generateSlideXml(slide, n, ctx);
      let rels = relHead + `<Relationship Id="rId1" Type="${REL}slideLayout" Target="../slideLayouts/slideLayout${LAYOUTS[layoutOf(slide)].n}.xml"/>`;
      let fixed = xml;
      ctx.media.forEach((m, i) => {
        mediaCount++;
        const path = `ppt/media/image${mediaCount}.${m.ext}`;
        opc.zip.file(path, m.data);
        const rel = ctx.rels.find((r) => r.id === m.rid);
        rel.target = `../media/image${mediaCount}.${m.ext}`;
      });
      ctx.rels.forEach((r) => { rels += `<Relationship Id="${r.id}" Type="${REL}image" Target="${r.target}"/>`; });
      if (slide.notes && String(slide.notes).trim()) {
        const nid = 'rIdNotes';
        opc.addOverrideContentType(`/ppt/notesSlides/notesSlide${n}.xml`, CT + 'notesSlide+xml');
        opc.addFile(`ppt/notesSlides/notesSlide${n}.xml`, this.notesXml(slide.notes));
        opc.addFile(`ppt/notesSlides/_rels/notesSlide${n}.xml.rels`, `${relHead}<Relationship Id="rId1" Type="${REL}notesMaster" Target="../notesMasters/notesMaster1.xml"/><Relationship Id="rId2" Type="${REL}slide" Target="../slides/slide${n}.xml"/></Relationships>`);
        rels += `<Relationship Id="${nid}" Type="${REL}notesSlide" Target="../notesSlides/notesSlide${n}.xml"/>`;
      }
      opc.addOverrideContentType(`/ppt/slides/slide${n}.xml`, CT + 'slide+xml');
      opc.addFile(`ppt/slides/slide${n}.xml`, fixed);
      opc.addFile(`ppt/slides/_rels/slide${n}.xml.rels`, rels + '</Relationships>');
      presXml += `<p:sldId id="${255 + n}" r:id="${relId}"/>`;
      presRels += `<Relationship Id="${relId}" Type="${REL}slide" Target="slides/slide${n}.xml"/>`;
    });
    presXml += `</p:sldIdLst><p:sldSz cx="${SLIDE_W}" cy="${SLIDE_H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;
    opc.addFile('ppt/presentation.xml', presXml);
    opc.addFile('ppt/_rels/presentation.xml.rels', presRels + '</Relationships>');
    return await opc.exportBuffer();
  }

  // ------------------------------------------------------------- reader
  static async fromBuffer(buffer) {
    const opc = await OPCContainer.load(buffer);
    const presXml = await opc.getFile('ppt/presentation.xml');
    if (!presXml) throw new Error('Invalid PPTX: missing ppt/presentation.xml');
    const pres = parseXml(presXml);
    const presRelsXml = await opc.getFile('ppt/_rels/presentation.xml.rels');
    const presRels = {};
    if (presRelsXml) for (const r of find(parseXml(presRelsXml), 'Relationship')) presRels[r.attrs.Id] = r.attrs.Target;
    const sizeEl = find(pres, 'p:sldSz')[0];
    const scale = sizeEl ? 12192000 / parseFloat(sizeEl.attrs.cx) : 1; // normalize to 1280x720 slide px

    const resolve = (base, target) => { // base: 'ppt/slides/' ; target relative
      if (target.startsWith('/')) return target.slice(1);
      const out = (base + target).split('/').reduce((acc, seg) => { if (!seg || seg === '.') return acc; if (seg === '..') acc.pop(); else acc.push(seg); return acc; }, []);
      return out.join('/');
    };
    const slides = [];
    const ids = find(pres, 'p:sldId');
    let fallbackIndex = 0;
    for (const sid of ids) {
      fallbackIndex++;
      const target = presRels[sid.attrs['r:id']];
      const slidePath = target ? resolve('ppt/', target) : `ppt/slides/slide${fallbackIndex}.xml`;
      const slideXml = await opc.getFile(slidePath);
      if (!slideXml) continue;
      const root = parseXml(slideXml);
      const relsPath = slidePath.replace(/([^/]+)$/, '_rels/$1.rels');
      const relsXml = await opc.getFile(relsPath);
      const rels = {};
      if (relsXml) for (const r of find(parseXml(relsXml), 'Relationship')) rels[r.attrs.Id] = r.attrs;
      const pxOf = (v) => (parseFloat(v) || 0) / EMU * scale;
      const geom = (spPr) => { const off = find(spPr, 'a:off')[0], ext = find(spPr, 'a:ext')[0]; return { x: off ? pxOf(off.attrs.x) : 0, y: off ? pxOf(off.attrs.y) : 0, w: ext ? pxOf(ext.attrs.cx) : 0, h: ext ? pxOf(ext.attrs.cy) : 0 }; };
      const fmtOf = (rn) => { const pr = kid(rn, 'a:rPr') || { attrs: {}, children: [] }; const clr = find(pr, 'a:srgbClr')[0]; return { size: pr.attrs.sz ? parseFloat(pr.attrs.sz) / 100 : 18, bold: pr.attrs.b === '1', color: clr ? '#' + clr.attrs.val : '#334155' }; };
      const paraOf = (p) => {
        const runs = kids(p, 'a:r').map((r) => ({ text: (find(r, 'a:t')[0] || { text: '' }).text, ...fmtOf(r) }));
        const ppr = kid(p, 'a:pPr');
        return { text: runs.map((r) => r.text).join(''), runs, bullet: !!(ppr && kid(ppr, 'a:buChar')), first: runs[0] };
      };

      const title = { text: '', size: 36, bold: true }, subtitle = { text: '', size: 20 };
      const elements = [], shapes = [], bodyParas = [], body2Paras = [];
      let bodyPhSeen = 0, layoutKey = 'content';
      { const lrel = Object.values(rels).find((r) => /slideLayout$/.test(r.Type)); const lx = lrel && await opc.getFile(resolve('ppt/slides/', lrel.Target)); const lt = lx && /<p:sldLayout\b[^>]*\btype="(\w+)"/.exec(lx); if (lt) layoutKey = ({ title: 'title', obj: 'content', secHead: 'section', twoObj: 'two', titleOnly: 'titleOnly', blank: 'blank' })[lt[1]] || 'content'; }
      let bg = '#FFFFFF';
      const bgEl = find(root, 'p:bg')[0];
      if (bgEl) { const c = find(bgEl, 'a:srgbClr')[0]; if (c) bg = '#' + c.attrs.val; }
      const tree = find(root, 'p:spTree')[0];
      for (const node of tree ? tree.children : []) {
        if (node.name === 'p:sp') {
          const ph = find(node, 'p:ph')[0], phType = ph ? ph.attrs.type : null;
          const spPr = kid(node, 'p:spPr'), g = spPr ? geom(spPr) : { x: 0, y: 0, w: 0, h: 0 };
          const tx = kid(node, 'p:txBody');
          const paras = tx ? kids(tx, 'a:p').map(paraOf).filter((p) => p.text) : [];
          if (phType === 'title' || phType === 'ctrTitle') { if (paras[0] && !title.text) { title.text = paras.map((p) => p.text).join('\n'); title.size = paras[0].first.size; title.bold = paras[0].first.bold; } continue; }
          if (phType === 'subTitle') { if (paras[0] && !subtitle.text) { subtitle.text = paras.map((p) => p.text).join('\n'); subtitle.size = paras[0].first.size; } continue; }
          if (ph && (phType === 'body' || phType === 'obj' || !phType)) { if (bodyPhSeen++ === 0) bodyParas.push(...paras); else body2Paras.push(...paras); continue; }
          if (ph) continue;
          const prst = (find(spPr, 'a:prstGeom')[0] || { attrs: {} }).attrs.prst;
          const fillEl = spPr && kid(spPr, 'a:solidFill');
          const lnEl = spPr && kid(spPr, 'a:ln');
          const isTextBox = !!(node.children[0] && find(node.children[0], 'p:cNvSpPr')[0] && find(node.children[0], 'p:cNvSpPr')[0].attrs.txBox === '1');
          if (!paras.length && !prst && !fillEl) continue;
          if (paras.length && !isTextBox && !fillEl && (!prst || prst === 'rect') && !(lnEl && find(lnEl, 'a:srgbClr')[0])) {
            const f = paras[0].first || { size: 18, bold: false, color: '#334155' };
            const el = { type: 'text', text: paras.map((p) => (p.bullet ? '• ' : '') + p.text).join('\n'), x: g.x, y: g.y, w: g.w, h: g.h, size: f.size, bold: f.bold, color: f.color };
            el.textbox = isTextBox;
            elements.push(el);
          } else {
            const kind = isTextBox ? 'textbox' : Object.keys(PRESETS).find((k) => PRESETS[k] === prst && k !== 'textbox') || 'rect';
            const sh = { kind, x: g.x, y: g.y, w: g.w, h: g.h };
            const fc = fillEl && find(fillEl, 'a:srgbClr')[0]; if (fc) sh.fill = '#' + fc.attrs.val;
            const sc = lnEl && find(lnEl, 'a:srgbClr')[0]; if (sc) sh.stroke = '#' + sc.attrs.val;
            if (paras.length) { sh.text = paras.map((p) => p.text).join('\n'); sh.size = paras[0].first.size; sh.color = paras[0].first.color; }
            shapes.push(sh);
          }
        } else if (node.name === 'p:pic') {
          const blip = find(node, 'a:blip')[0], spPr = kid(node, 'p:spPr');
          const rel = blip && rels[blip.attrs['r:embed']];
          if (rel) {
            const path = resolve('ppt/slides/', rel.Target);
            const data = await opc.getBinaryFile(path);
            if (data) {
              const mime = /\.jpe?g$/i.test(path) ? 'image/jpeg' : /\.gif$/i.test(path) ? 'image/gif' : 'image/png';
              shapes.push({ kind: 'image', ...(spPr ? geom(spPr) : { x: 0, y: 0, w: 300, h: 200 }), src: `data:${mime};base64,${Buffer.from(data).toString('base64')}` });
            }
          }
        }
      }
      let notes = '';
      const nrel = Object.values(rels).find((r) => /notesSlide$/.test(r.Type));
      if (nrel) {
        const nx = await opc.getFile(resolve('ppt/slides/', nrel.Target));
        if (nx) { const nroot = parseXml(nx); for (const sp of find(nroot, 'p:sp')) { const ph = find(sp, 'p:ph')[0]; if (ph && ph.attrs.type === 'body') notes = kids(kid(sp, 'p:txBody'), 'a:p').map((p) => find(p, 'a:t').map((t) => t.text).join('')).join('\n'); } }
      }
      const tr = find(root, 'p:transition')[0];
      const transition = tr && tr.children[0] ? tr.children[0].name.replace('p:', '') : '';
      const bodyHtml = bodyParas.map((p) => `<p>${p.bullet ? '• ' : ''}${escapeXml(p.text)}</p>`).join('');
      const body2Html = body2Paras.map((p) => `<p>${p.bullet ? '• ' : ''}${escapeXml(p.text)}</p>`).join('');
      slides.push({
        title: title.text, subtitle: subtitle.text, titleSize: title.size, subtitleSize: subtitle.size, titleBold: title.bold,
        background: bg, bg, textColor: '#0F172A', elements, shapes,
        body: bodyHtml + PptxPresentation.buildBodyHtml(elements), body2: body2Html, layout: layoutKey, notes, transition
      });
    }
    if (slides.length === 0) slides.push({ title: 'Imported Presentation', subtitle: '', elements: [], body: '' });
    return new PptxPresentation({ slides });
  }
}

module.exports = PptxPresentation;
