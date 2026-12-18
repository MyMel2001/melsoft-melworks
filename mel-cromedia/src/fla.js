// MelCromedia Project (FLA / XFL) Encoder & Decoder
// Implements DOMDocument XFL standard & archive structure from cleanroom specification
const JSZipLib = (typeof JSZip !== 'undefined') ? JSZip : ((typeof require !== 'undefined') ? require('jszip') : (typeof window !== 'undefined' ? window.JSZip : null));

class FlaProject {
  constructor(options = {}) {
    this.name = options.name || 'Untitled-1';
    this.width = options.width || 800;
    this.height = options.height || 600;
    this.frameRate = options.frameRate || 24;
    this.backgroundColor = options.backgroundColor || '#FFFFFF';
    this.actionScriptVersion = options.actionScriptVersion || '3';
    this.documentClass = options.documentClass || 'Main';
    this.layers = options.layers || [
      {
        name: 'Layer 1',
        locked: false,
        visible: true,
        frames: [
          {
            index: 0,
            duration: 1,
            isKeyframe: true,
            actions: '// Frame 1 Actions\nstop();',
            elements: [
              { type: 'rect', x: 100, y: 100, width: 140, height: 90, fill: '#FF6600', stroke: '#000000', strokeWidth: 2 }
            ]
          }
        ]
      }
    ];
    this.symbols = options.symbols || [
      {
        name: 'Symbol 1',
        type: 'movie clip', // 'movie clip', 'button', 'graphic'
        elements: [
          { type: 'circle', x: 0, y: 0, radius: 40, fill: '#3B82F6' }
        ]
      }
    ];
  }

  toXflXml() {
    const esc = FlaProject.escapeXml;
    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<DOMDocument xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns="http://ns.adobe.com/xfl/2008/" `;
    xml += `name="${esc(this.name)}" width="${esc(this.width)}" height="${esc(this.height)}" frameRate="${esc(this.frameRate)}" backgroundColor="${esc(this.backgroundColor)}" actionScriptVersion="${esc(this.actionScriptVersion)}" currentLibraryItem="${esc(this.documentClass)}">\n`;

    // Symbols Library
    xml += `  <symbols>\n`;
    for (const sym of this.symbols) {
      xml += `    <Include href="${esc(sym.name)}.xml" itemIcon="1" loadImmediate="false"/>\n`;
    }
    xml += `  </symbols>\n`;

    // Timelines
    xml += `  <timelines>\n`;
    xml += `    <DOMTimeline name="Scene 1">\n`;
    xml += `      <layers>\n`;
    for (const layer of this.layers) {
      xml += `        <DOMLayer name="${esc(layer.name)}" color="#4F80FF" locked="${layer.locked ? 'true' : 'false'}" visible="${layer.visible === false ? 'false' : 'true'}">\n`;
      xml += `          <frames>\n`;
      for (const frame of layer.frames) {
        const tweenAttr = frame.isShapeTween ? ' tweenType="shape"' : (frame.isTween ? ' tweenType="motion"' : '');
        const easeAttr = frame.ease ? ` melEase="${esc(frame.ease)}"` : '';
        const metaAttr = ` melKeyframe="${frame.isKeyframe === false ? 'false' : 'true'}"` + (frame.isBlank ? ' melBlank="true"' : '');
        xml += `            <DOMFrame index="${esc(frame.index)}" duration="${esc(frame.duration || 1)}" keyMode="9728"${tweenAttr}${easeAttr}${metaAttr}>\n`;
        if (frame.actions) {
          // "]]>" would terminate the CDATA section early: split it across two sections
          xml += `              <Actionscript><script><![CDATA[${String(frame.actions).replace(/\]\]>/g, ']]]]><![CDATA[>')}]]></script></Actionscript>\n`;
        }
        xml += `              <elements>\n`;
        for (const el of (frame.elements || [])) {
          xml += `                <DOMShape>\n`;
          xml += `                  <fills><FillStyle index="1"><SolidColor color="${esc(el.fill || '#000000')}"/></FillStyle></fills>\n`;
          xml += `                  <strokes><StrokeStyle index="1"><SolidStroke weight="${esc(el.strokeWidth || 1)}"><fill><SolidColor color="${esc(el.stroke || '#000000')}"/></fill></SolidStroke></StrokeStyle></strokes>\n`;
          // "data" carries the full element so every property survives a save/load cycle
          xml += `                  <geometry type="${esc(el.type)}" x="${esc(el.x ?? 0)}" y="${esc(el.y ?? 0)}" w="${esc(el.width ?? 0)}" h="${esc(el.height ?? 0)}" r="${esc(el.radius ?? 0)}" data="${esc(JSON.stringify(el))}"/>\n`;
          xml += `                </DOMShape>\n`;
        }
        xml += `              </elements>\n`;
        xml += `            </DOMFrame>\n`;
      }
      xml += `          </frames>\n`;
      xml += `        </DOMLayer>\n`;
    }
    xml += `      </layers>\n`;
    xml += `    </DOMTimeline>\n`;
    xml += `  </timelines>\n`;
    xml += `</DOMDocument>`;
    return xml;
  }

  static escapeXml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
      .replace(/\n/g, '&#10;').replace(/\r/g, '&#13;').replace(/\t/g, '&#9;');
  }

  static unescapeXml(value) {
    return String(value)
      .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(parseInt(n, 10)))
      .replace(/&#x([0-9a-fA-F]+);/g, (m, n) => String.fromCharCode(parseInt(n, 16)))
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  async exportBuffer() {
    const esc = FlaProject.escapeXml;
    const zip = new JSZipLib();
    // XFL packages identify themselves with an uncompressed "mimetype" entry stored first
    zip.file('mimetype', 'application/vnd.adobe.xfl', { compression: 'STORE' });
    zip.file('DOMDocument.xml', this.toXflXml());

    // Write symbol files in LIBRARY/
    this.symbols.forEach((sym, i) => {
      let sXml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
      sXml += `<DOMSymbolItem xmlns="http://ns.adobe.com/xfl/2008/" name="${esc(sym.name)}" itemID="${(Date.now() + i).toString(16)}" symbolType="${esc(sym.type || 'movie clip')}">\n`;
      sXml += `  <timeline><DOMTimeline name="${esc(sym.name)}"><layers><DOMLayer name="Layer 1"><frames><DOMFrame index="0"><elements>\n`;
      for (const el of (sym.elements || [])) {
        sXml += `    <DOMShape><geometry type="${esc(el.type)}" x="${esc(el.x ?? 0)}" y="${esc(el.y ?? 0)}" w="${esc(el.width ?? 0)}" h="${esc(el.height ?? 0)}" r="${esc(el.radius ?? 0)}" fill="${esc(el.fill || '#000000')}" data="${esc(JSON.stringify(el))}"/></DOMShape>\n`;
      }
      sXml += `  </elements></DOMFrame></frames></DOMLayer></layers></DOMTimeline></timeline>\n`;
      sXml += `</DOMSymbolItem>`;
      zip.file(`LIBRARY/${sym.name}.xml`, sXml);
    });

    // Write cleanroom FLA metadata
    zip.file('Contents', `CDocumentPage P 1\nCMediaBits M 0\nCQTAudioSettings\n`);

    return await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  }

  // Parse the <geometry> + fill/stroke info of a <DOMShape>/<geometry> fragment into an element
  static parseElement(body) {
    const unesc = FlaProject.unescapeXml;
    const gm = body.match(/<geometry\b([^>]*?)\/?>/);
    if (!gm) return null;
    const attrs = {};
    const attrRe = /([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"]*)"/g;
    let am;
    while ((am = attrRe.exec(gm[1])) !== null) attrs[am[1]] = unesc(am[2]);

    if (attrs.data) {
      try {
        const full = JSON.parse(attrs.data);
        if (full && typeof full === 'object') return full;
      } catch (e) { /* fall through to attribute parsing */ }
    }

    const fillM = body.match(/<FillStyle\b[^>]*>\s*<SolidColor\s+color="([^"]*)"/);
    const strokeM = body.match(/<SolidStroke\s+weight="([^"]*)"[^>]*>\s*<fill>\s*<SolidColor\s+color="([^"]*)"/);
    const el = {
      type: attrs.type,
      x: parseFloat(attrs.x) || 0,
      y: parseFloat(attrs.y) || 0,
      width: parseFloat(attrs.w) || 0,
      height: parseFloat(attrs.h) || 0,
      fill: fillM ? unesc(fillM[1]) : (attrs.fill || '#000000'),
      stroke: strokeM ? unesc(strokeM[2]) : '#000000',
      strokeWidth: strokeM ? (parseFloat(strokeM[1]) || 1) : 1
    };
    const r = parseFloat(attrs.r);
    if (r) el.radius = r;
    return el;
  }

  static async fromBuffer(buffer) {
    const unesc = FlaProject.unescapeXml;
    const zip = await JSZipLib.loadAsync(buffer);
    const docFile = zip.file('DOMDocument.xml');
    if (!docFile) throw new Error('Not an XFL/FLA archive: DOMDocument.xml is missing');
    const docXml = await docFile.async('text');

    // Only look at the root element's attributes so layer/frame attributes can't be mistaken for them
    const rootM = docXml.match(/<DOMDocument\b([^>]*)>/);
    const rootAttrs = {};
    if (rootM) {
      const attrRe = /([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"]*)"/g;
      let am;
      while ((am = attrRe.exec(rootM[1])) !== null) rootAttrs[am[1]] = unesc(am[2]);
    }

    const width = rootAttrs.width ? parseFloat(rootAttrs.width) || 800 : 800;
    const height = rootAttrs.height ? parseFloat(rootAttrs.height) || 600 : 600;
    const frameRate = rootAttrs.frameRate ? parseFloat(rootAttrs.frameRate) || 24 : 24;
    const backgroundColor = rootAttrs.backgroundColor || '#FFFFFF';
    const actionScriptVersion = rootAttrs.actionScriptVersion || '3';
    const documentClass = rootAttrs.currentLibraryItem || 'Main';
    const name = rootAttrs.name || 'Untitled-1';

    const layers = [];
    const layerRegex = /<DOMLayer\b([^>]*)>([\s\S]*?)<\/DOMLayer>/g;
    let lm;
    while ((lm = layerRegex.exec(docXml)) !== null) {
      const lAttrs = {};
      const attrRe = /([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"]*)"/g;
      let am;
      while ((am = attrRe.exec(lm[1])) !== null) lAttrs[am[1]] = unesc(am[2]);
      const lBody = lm[2];
      const frames = [];

      const frameRegex = /<DOMFrame\b([^>]*)>([\s\S]*?)<\/DOMFrame>/g;
      let fm;
      while ((fm = frameRegex.exec(lBody)) !== null) {
        const fAttrs = {};
        const fRe = /([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"]*)"/g;
        let fam;
        while ((fam = fRe.exec(fm[1])) !== null) fAttrs[fam[1]] = unesc(fam[2]);
        const fBody = fm[2];

        let actions = '';
        const actMatch = fBody.match(/<script>([\s\S]*?)<\/script>/);
        if (actMatch) {
          // Join the CDATA sections (an embedded "]]>" was split across several)
          const cd = /<!\[CDATA\[([\s\S]*?)\]\]>/g;
          let cm;
          let joined = '';
          let any = false;
          while ((cm = cd.exec(actMatch[1])) !== null) { joined += cm[1]; any = true; }
          actions = any ? joined : unesc(actMatch[1]);
        }

        const elements = [];
        const shapeRegex = /<DOMShape\b[^>]*>([\s\S]*?)<\/DOMShape>/g;
        let sm;
        while ((sm = shapeRegex.exec(fBody)) !== null) {
          const el = FlaProject.parseElement(sm[1]);
          if (el) elements.push(el);
        }

        const frame = {
          index: parseInt(fAttrs.index, 10) || 0,
          duration: parseInt(fAttrs.duration, 10) || 1,
          isKeyframe: fAttrs.melKeyframe !== 'false',
          isBlank: fAttrs.melBlank === 'true',
          isTween: fAttrs.tweenType === 'motion',
          isShapeTween: fAttrs.tweenType === 'shape',
          actions,
          elements
        };
        if (fAttrs.melEase) frame.ease = fAttrs.melEase;
        frames.push(frame);
      }

      layers.push({
        name: lAttrs.name || 'Layer',
        locked: lAttrs.locked === 'true',
        visible: lAttrs.visible !== 'false',
        frames: frames.length ? frames : [{ index: 0, duration: 1, isKeyframe: true, elements: [] }]
      });
    }

    if (layers.length === 0) {
      layers.push({ name: 'Layer 1', locked: false, visible: true, frames: [{ index: 0, duration: 1, isKeyframe: true, elements: [] }] });
    }

    // Library symbols
    const symbols = [];
    const symFiles = zip.file(/^LIBRARY\/.+\.xml$/);
    for (const f of symFiles) {
      const sx = await f.async('text');
      const rootSym = sx.match(/<DOMSymbolItem\b([^>]*)>/);
      const sAttrs = {};
      if (rootSym) {
        const attrRe = /([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"]*)"/g;
        let am;
        while ((am = attrRe.exec(rootSym[1])) !== null) sAttrs[am[1]] = unesc(am[2]);
      }
      const elements = [];
      const shapeRegex = /<DOMShape\b[^>]*>([\s\S]*?)<\/DOMShape>/g;
      let sm;
      while ((sm = shapeRegex.exec(sx)) !== null) {
        const el = FlaProject.parseElement(sm[1]);
        if (el) elements.push(el);
      }
      symbols.push({
        name: sAttrs.name || f.name.replace(/^LIBRARY\//, '').replace(/\.xml$/, ''),
        type: sAttrs.symbolType || 'movie clip',
        elements
      });
    }

    return new FlaProject({ name, width, height, frameRate, backgroundColor, actionScriptVersion, documentClass, layers, symbols });
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = FlaProject;
}
if (typeof window !== 'undefined') {
  window.FlaProject = FlaProject;
}
