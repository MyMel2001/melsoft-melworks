// MelCromedia SWF Binary Encoder & Decoder (Adobe SWF Specification v19 Compliant with AS3 / AVM2)

const SwfAs3Engine = (typeof require !== 'undefined') ? require('./as3') : (typeof window !== 'undefined' ? window.As3Engine : null);

class BitWriter {
  constructor() {
    this.buffer = Buffer.alloc(4096);
    this.bitPos = 0; // current bit index
    this.byteLength = 0;
  }

  ensureCapacity(extraBytes) {
    if (this.byteLength + extraBytes >= this.buffer.length) {
      const newBuf = Buffer.alloc(Math.max(this.buffer.length * 2, this.buffer.length + extraBytes + 1024));
      this.buffer.copy(newBuf);
      this.buffer = newBuf;
    }
  }

  writeBits(value, numBits) {
    for (let i = numBits - 1; i >= 0; i--) {
      const bit = (value >> i) & 1;
      const byteIdx = Math.floor(this.bitPos / 8);
      const bitOffset = 7 - (this.bitPos % 8);
      this.ensureCapacity(2);
      if (bit) {
        this.buffer[byteIdx] |= (1 << bitOffset);
      } else {
        this.buffer[byteIdx] &= ~(1 << bitOffset);
      }
      this.bitPos++;
      this.byteLength = Math.max(this.byteLength, Math.floor((this.bitPos + 7) / 8));
    }
  }

  writeSignedBits(value, numBits) {
    if (value < 0) {
      value = (1 << numBits) + value;
    }
    this.writeBits(value, numBits);
  }

  flushByte() {
    if (this.bitPos % 8 !== 0) {
      this.bitPos = Math.ceil(this.bitPos / 8) * 8;
      this.byteLength = this.bitPos / 8;
    }
  }

  writeUI8(val) {
    this.flushByte();
    this.ensureCapacity(1);
    this.buffer.writeUInt8(val & 0xFF, this.byteLength);
    this.byteLength += 1;
    this.bitPos = this.byteLength * 8;
  }

  writeUI16(val) {
    this.flushByte();
    this.ensureCapacity(2);
    this.buffer.writeUInt16LE(val & 0xFFFF, this.byteLength);
    this.byteLength += 2;
    this.bitPos = this.byteLength * 8;
  }

  writeUI32(val) {
    this.flushByte();
    this.ensureCapacity(4);
    this.buffer.writeUInt32LE(val >>> 0, this.byteLength);
    this.byteLength += 4;
    this.bitPos = this.byteLength * 8;
  }

  writeBytes(buf) {
    this.flushByte();
    this.ensureCapacity(buf.length);
    if (Buffer.isBuffer(buf)) {
      buf.copy(this.buffer, this.byteLength);
    } else {
      for (let i = 0; i < buf.length; i++) {
        this.buffer[this.byteLength + i] = buf[i];
      }
    }
    this.byteLength += buf.length;
    this.bitPos = this.byteLength * 8;
  }

  toBuffer() {
    this.flushByte();
    return this.buffer.slice(0, this.byteLength);
  }
}

class SwfMovie {
  constructor(options = {}) {
    this.version = options.version || 19;
    this.width = options.width || 800; // in pixels
    this.height = options.height || 600; // in pixels
    this.fps = options.fps || 24;
    this.backgroundColor = options.backgroundColor || { r: 255, g: 255, b: 255 };
    this.frames = options.frames || []; // Array of frame objects { elements: [], actions: [] }
    this.as3 = (options.as3 !== undefined) ? options.as3 : true;
    this.documentClass = options.documentClass || 'Main';
    this.resolveChildren = options.resolveChildren || null; // (groupOrSymbol) => child elements
  }

  static encodeRect(xMinPx, xMaxPx, yMinPx, yMaxPx) {
    // Twips = 20 * pixels
    const xMin = Math.round(xMinPx * 20);
    const xMax = Math.round(xMaxPx * 20);
    const yMin = Math.round(yMinPx * 20);
    const yMax = Math.round(yMaxPx * 20);

    const maxVal = Math.max(Math.abs(xMin), Math.abs(xMax), Math.abs(yMin), Math.abs(yMax));
    let nBits = 1;
    while ((1 << (nBits - 1)) <= maxVal && nBits < 31) {
      nBits++;
    }
    nBits = Math.max(nBits + 1, 5);

    const bw = new BitWriter();
    bw.writeBits(nBits, 5);
    bw.writeSignedBits(xMin, nBits);
    bw.writeSignedBits(xMax, nBits);
    bw.writeSignedBits(yMin, nBits);
    bw.writeSignedBits(yMax, nBits);
    bw.flushByte();
    return bw.toBuffer();
  }

  static encodeTag(tagCode, dataBuf) {
    const len = dataBuf ? dataBuf.length : 0;
    const header = Buffer.alloc(len >= 63 ? 6 : 2);
    if (len >= 63) {
      const codeAndLen = (tagCode << 6) | 0x3F;
      header.writeUInt16LE(codeAndLen, 0);
      header.writeUInt32LE(len, 2);
    } else {
      const codeAndLen = (tagCode << 6) | len;
      header.writeUInt16LE(codeAndLen, 0);
    }
    return dataBuf && dataBuf.length > 0 ? Buffer.concat([header, dataBuf]) : header;
  }

  // Tag 69: FileAttributes (Required for SWF 8+, bit 3 is ActionScript 3.0 flag)
  static encodeFileAttributes(hasMetadata = false, isAS3 = true, useNetwork = false, useDirectBlit = false, useGPU = false) {
    let b0 = 0;
    if (useDirectBlit) b0 |= 0x40;
    if (useGPU) b0 |= 0x20;
    if (hasMetadata) b0 |= 0x10;
    if (isAS3) b0 |= 0x08;
    if (useNetwork) b0 |= 0x01;
    const buf = Buffer.from([b0, 0x00, 0x00, 0x00]);
    return SwfMovie.encodeTag(69, buf);
  }

  // Tag 76: SymbolClass (Associates symbols & main timeline with AS3 classes)
  static encodeSymbolClass(symbols = [{ tagId: 0, className: 'Main' }]) {
    const bw = new BitWriter();
    bw.writeUI16(symbols.length);
    for (const sym of symbols) {
      bw.writeUI16(sym.tagId || 0);
      const nameBuf = Buffer.from((sym.className || 'Main') + '\0', 'utf8');
      bw.writeBytes(nameBuf);
    }
    return SwfMovie.encodeTag(76, bw.toBuffer());
  }

  // Tag 82: DoABC (Delivers ActionScript 3.0 AVM2 bytecode block)
  static encodeDoABC(flags = 0, name = 'frame_1', abcBuffer) {
    const bw = new BitWriter();
    bw.writeUI32(flags);
    const nameBuf = Buffer.from((name || '') + '\0', 'utf8');
    bw.writeBytes(nameBuf);
    if (abcBuffer) {
      bw.writeBytes(abcBuffer);
    }
    return SwfMovie.encodeTag(82, bw.toBuffer());
  }

  static encodeSetBackgroundColor(r, g, b) {
    const buf = Buffer.from([r & 0xFF, g & 0xFF, b & 0xFF]);
    return SwfMovie.encodeTag(9, buf);
  }

  static encodePlaceObject2(depth, charId, x = 0, y = 0) {
    // Flags: HasCharacter (0x02), HasMatrix (0x04)
    const bw = new BitWriter();
    bw.writeUI8(0x06); // HasCharacter | HasMatrix
    bw.writeUI16(depth);
    bw.writeUI16(charId);

    // Matrix: HasScale = 0, HasRotate = 0, HasTranslate = 1
    const xTwips = Math.round(x * 20);
    const yTwips = Math.round(y * 20);
    const maxCoord = Math.max(Math.abs(xTwips), Math.abs(yTwips));
    let nBits = 1;
    while ((1 << (nBits - 1)) <= maxCoord && nBits < 31) nBits++;
    nBits = Math.max(nBits + 1, 5);

    // MATRIX: HasScale(1) HasRotate(1) NTranslateBits(5) TranslateX TranslateY (no "has translate" flag)
    bw.writeBits(0, 1); // HasScale = 0
    bw.writeBits(0, 1); // HasRotate = 0
    bw.writeBits(nBits, 5);
    bw.writeSignedBits(xTwips, nBits);
    bw.writeSignedBits(yTwips, nBits);
    bw.flushByte();

    return SwfMovie.encodeTag(26, bw.toBuffer());
  }

  static encodeRemoveObject2(depth) {
    const buf = Buffer.alloc(2);
    buf.writeUInt16LE(depth, 0);
    return SwfMovie.encodeTag(28, buf);
  }

  static encodeShowFrame() {
    return SwfMovie.encodeTag(1, Buffer.alloc(0));
  }

  static encodeEnd() {
    return SwfMovie.encodeTag(0, Buffer.alloc(0));
  }

  // SWF Tag 12: DoAction (ActionScript 1.0/2.0 fallback)
  static encodeDoAction(actions = []) {
    const chunks = [];
    for (const act of actions) {
      if (act === 'stop') chunks.push(Buffer.from([0x07])); // ActionStop
      if (act === 'play') chunks.push(Buffer.from([0x06])); // ActionPlay
    }
    chunks.push(Buffer.from([0x00])); // ActionEnd
    const data = Buffer.concat(chunks);
    return SwfMovie.encodeTag(12, data);
  }

  // Define a vector rectangle shape (Tag 2: DefineShape)
  static encodeDefineRectangleShape(shapeId, width, height, fillColor = { r: 255, g: 0, b: 0 }) {
    const bw = new BitWriter();
    bw.writeUI16(shapeId);

    // Shape bounds RECT
    const bounds = SwfMovie.encodeRect(0, width, 0, height);
    bw.writeBytes(bounds);

    // FillStyles: 1 solid fill
    bw.writeUI8(1); // FillStyleCount = 1
    bw.writeUI8(0x00); // FillStyleType = 0 (solid fill)
    bw.writeUI8(fillColor.r);
    bw.writeUI8(fillColor.g);
    bw.writeUI8(fillColor.b);

    // LineStyles: 0
    bw.writeUI8(0);

    // SHAPEWITHSTYLE: NumFillBits UB[4], NumLineBits UB[4] precede the shape records
    bw.writeBits(1, 4); // NumFillBits = 1 (fill style indices 0..1)
    bw.writeBits(0, 4); // NumLineBits = 0

    // StyleChangeRecord (TypeFlag=0, NewStyles=0, LineStyle=0, FillStyle1=1, FillStyle0=0, Move=1)
    const wTwips = Math.round(width * 20);
    const hTwips = Math.round(height * 20);

    bw.writeBits(0, 1); // TypeFlag (0 = non-edge)
    bw.writeBits(0, 1); // StateNewStyles
    bw.writeBits(0, 1); // StateLineStyle
    bw.writeBits(1, 1); // StateFillStyle1
    bw.writeBits(0, 1); // StateFillStyle0
    bw.writeBits(1, 1); // StateMoveTo
    bw.writeBits(5, 5); // MoveBits
    bw.writeSignedBits(0, 5); // MoveDeltaX
    bw.writeSignedBits(0, 5); // MoveDeltaY
    bw.writeBits(1, 1); // FillStyle1 = index 1

    // 4 StraightEdgeRecords for rectangle
    const maxD = Math.max(wTwips, hTwips);
    let edgeBits = 1;
    while ((1 << (edgeBits - 1)) <= maxD && edgeBits < 31) edgeBits++;
    edgeBits = Math.max(edgeBits + 1, 5);
    if (edgeBits > 17) throw new Error('Rectangle too large for a single DefineShape edge record');

    // Top edge: dx = wTwips, dy = 0
    bw.writeBits(1, 1);
    bw.writeBits(1, 1);
    bw.writeBits(edgeBits - 2, 4);
    bw.writeBits(1, 1);
    bw.writeSignedBits(wTwips, edgeBits);
    bw.writeSignedBits(0, edgeBits);

    // Right edge: dx = 0, dy = hTwips
    bw.writeBits(1, 1);
    bw.writeBits(1, 1);
    bw.writeBits(edgeBits - 2, 4);
    bw.writeBits(1, 1);
    bw.writeSignedBits(0, edgeBits);
    bw.writeSignedBits(hTwips, edgeBits);

    // Bottom edge: dx = -wTwips, dy = 0
    bw.writeBits(1, 1);
    bw.writeBits(1, 1);
    bw.writeBits(edgeBits - 2, 4);
    bw.writeBits(1, 1);
    bw.writeSignedBits(-wTwips, edgeBits);
    bw.writeSignedBits(0, edgeBits);

    // Left edge: dx = 0, dy = -hTwips
    bw.writeBits(1, 1);
    bw.writeBits(1, 1);
    bw.writeBits(edgeBits - 2, 4);
    bw.writeBits(1, 1);
    bw.writeSignedBits(0, edgeBits);
    bw.writeSignedBits(-hTwips, edgeBits);

    // EndShapeRecord
    bw.writeBits(0, 6);
    bw.flushByte();

    return SwfMovie.encodeTag(2, bw.toBuffer());
  }

  // ---- General vector support: flatten stage elements into SWF shape/text characters ----

  static parseColor(c, alpha = 1) {
    if (c === undefined || c === null || c === '' || c === 'none' || c === 'transparent') return null;
    if (typeof c === 'object') {
      return { r: c.r | 0, g: c.g | 0, b: c.b | 0, a: Math.round(255 * Math.max(0, Math.min(1, (c.a === undefined ? 1 : c.a) * alpha))) };
    }
    const s = String(c).trim();
    let m = s.match(/^#([0-9a-f]{3,8})$/i);
    if (m) {
      let h = m[1];
      if (h.length === 3 || h.length === 4) h = h.split('').map(x => x + x).join('');
      if (h.length !== 6 && h.length !== 8) return null;
      const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: Math.round(255 * a * alpha) };
    }
    m = s.match(/^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?\s*\)$/i);
    if (m) {
      const a = m[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(m[4])));
      return { r: Math.min(255, +m[1]) | 0, g: Math.min(255, +m[2]) | 0, b: Math.min(255, +m[3]) | 0, a: Math.round(255 * a * alpha) };
    }
    return null;
  }

  static mulMatrix(m, n) { // m * n (apply n first, then m)
    return [
      m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]
    ];
  }

  static elementBounds(el, resolveChildren) {
    if (el.type === 'line') {
      return { x: Math.min(el.x1, el.x2), y: Math.min(el.y1, el.y2), width: Math.abs(el.x2 - el.x1), height: Math.abs(el.y2 - el.y1) };
    }
    if (el.type === 'path' && el.points && el.points.length) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of el.points) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
      return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    }
    if (el.type === 'symbol' && resolveChildren) {
      const kids = resolveChildren(el) || [];
      if (kids.length) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const k of kids) {
          const b = SwfMovie.elementBounds(k, resolveChildren);
          x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
        }
        return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
      }
    }
    return { x: el.x || 0, y: el.y || 0, width: el.width ?? el.w ?? 60, height: el.height ?? el.h ?? 60 };
  }

  // Approximate an ellipse with 8 quadratic Bezier arcs (45 degrees each).
  static ellipseSegments(cx, cy, rx, ry) {
    const segs = [{ op: 'M', x: cx + rx, y: cy }];
    const n = 8;
    const step = (Math.PI * 2) / n;
    const k = 1 / Math.cos(step / 2);
    for (let i = 1; i <= n; i++) {
      const mid = (i - 0.5) * step;
      const end = i * step;
      segs.push({ op: 'Q', cx: cx + rx * k * Math.cos(mid), cy: cy + ry * k * Math.sin(mid), x: cx + rx * Math.cos(end), y: cy + ry * Math.sin(end) });
    }
    return segs;
  }

  // Flatten one element (recursively for groups/symbols) into { contours, texts } in stage px.
  static flattenElement(el, ctx = {}, out = { contours: [], texts: [] }, parent = null) {
    if (!el || el.visible === false) return out;
    const resolveChildren = ctx.resolveChildren || ((e) => (e.type === 'group' ? e.elements || [] : []));
    const type = el.type || 'rect';
    const alpha = (parent ? parent.alpha : 1) * (el.alpha === undefined ? 1 : Math.max(0, Math.min(1, el.alpha)));
    let M = parent ? parent.matrix : [1, 0, 0, 1, 0, 0];

    const b = SwfMovie.elementBounds(el, resolveChildren);
    const rot = ((el.rotation || 0) * Math.PI) / 180;
    const sx = el.scaleX === undefined ? 1 : el.scaleX;
    const sy = el.scaleY === undefined ? 1 : el.scaleY;
    if (rot || sx !== 1 || sy !== 1) {
      const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
      const cos = Math.cos(rot), sin = Math.sin(rot);
      const local = [cos * sx, sin * sx, -sin * sy, cos * sy, 0, 0];
      local[4] = cx - (local[0] * cx + local[2] * cy);
      local[5] = cy - (local[1] * cx + local[3] * cy);
      M = SwfMovie.mulMatrix(M, local);
    }
    const tp = (x, y) => ({ x: M[0] * x + M[2] * y + M[4], y: M[1] * x + M[3] * y + M[5] });
    const fill = SwfMovie.parseColor(el.fill, alpha);
    const sw = Number(el.strokeWidth) || 0;
    const stroke = sw > 0 ? SwfMovie.parseColor(el.stroke, alpha) : null;
    const strokeInfo = stroke ? { width: Math.max(0.05, sw * Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) || sw), color: stroke } : null;
    const push = (segs, closed, fillCol, strokeCol) => {
      const mapped = segs.map(s => {
        const p = tp(s.x, s.y);
        if (s.op === 'Q') { const c = tp(s.cx, s.cy); return { op: 'Q', cx: c.x, cy: c.y, x: p.x, y: p.y }; }
        return { op: s.op, x: p.x, y: p.y };
      });
      out.contours.push({ segs: mapped, closed, fill: fillCol, stroke: strokeCol });
    };

    if (type === 'group' || type === 'symbol') {
      const kids = resolveChildren(el) || [];
      const off = type === 'symbol' ? SwfMovie.elementBounds(el, resolveChildren) : { x: 0, y: 0 };
      const childM = SwfMovie.mulMatrix(M, [1, 0, 0, 1, (el.x || 0) - off.x, (el.y || 0) - off.y]);
      kids.forEach(k => SwfMovie.flattenElement(k, ctx, out, { matrix: childM, alpha }));
    } else if (type === 'rect') {
      const x = el.x || 0, y = el.y || 0, w = el.width ?? el.w ?? 100, h = el.height ?? el.h ?? 80;
      let f = fill;
      if (!f && !stroke && el.color) f = SwfMovie.parseColor(el.color, alpha);
      if (!f && !stroke && !el.fill) f = { r: 59, g: 130, b: 246, a: Math.round(255 * alpha) }; // legacy default fill
      push([{ op: 'M', x, y }, { op: 'L', x: x + w, y }, { op: 'L', x: x + w, y: y + h }, { op: 'L', x, y: y + h }], true, f, strokeInfo);
    } else if (type === 'oval') {
      const w = el.width ?? el.w ?? 60, h = el.height ?? el.h ?? 60;
      push(SwfMovie.ellipseSegments((el.x || 0) + w / 2, (el.y || 0) + h / 2, w / 2, h / 2), true, fill, strokeInfo);
    } else if (type === 'line') {
      push([{ op: 'M', x: el.x1, y: el.y1 }, { op: 'L', x: el.x2, y: el.y2 }], false, null, strokeInfo || { width: Math.max(1, sw || 1), color: SwfMovie.parseColor(el.stroke || '#000000', alpha) });
    } else if (type === 'path' && Array.isArray(el.points) && el.points.length > 1) {
      const segs = el.points.map((p, i) => ({ op: i === 0 ? 'M' : 'L', x: p.x, y: p.y }));
      push(segs, false, null, strokeInfo || { width: Math.max(1, sw || 1), color: SwfMovie.parseColor(el.stroke || '#000000', alpha) });
    } else if (type === 'text' && el.text !== undefined) {
      const p = tp(el.x || 0, el.y || 0);
      const scale = Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) || 1;
      out.texts.push({ text: String(el.text), x: p.x, y: p.y, size: (el.fontSize || 20) * scale, color: fill || SwfMovie.parseColor('#000000', alpha) });
    }
    return out;
  }

  static signedBitsNeeded(v) {
    let n = v < 0 ? -v - 1 : v;
    let bits = 1;
    while (n > 0) { bits++; n >>= 1; }
    return bits;
  }

  // Tag 32: DefineShape3 (RGBA fills/lines) holding any number of filled/stroked contours.
  static encodeDefineShape3(shapeId, contours) {
    const T = (v) => Math.round(v * 20);
    const fills = [], lines = [];
    const fillKey = (c) => `${c.r},${c.g},${c.b},${c.a}`;
    const fillIdx = (c) => {
      if (!c) return 0;
      const k = fillKey(c);
      let i = fills.findIndex(f => f.k === k);
      if (i < 0) { fills.push({ k, c }); i = fills.length - 1; }
      return i + 1;
    };
    const lineIdx = (s) => {
      if (!s) return 0;
      const w = Math.max(1, T(s.width));
      const k = `${w},${fillKey(s.color)}`;
      let i = lines.findIndex(l => l.k === k);
      if (i < 0) { lines.push({ k, w, c: s.color }); i = lines.length - 1; }
      return i + 1;
    };
    const prepared = contours.map(c => ({
      c, f: fillIdx(c.fill), l: lineIdx(c.stroke)
    }));
    if (fills.length > 254 || lines.length > 254) throw new Error('Too many distinct styles for one shape');

    // bounds
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of contours) {
      const pad = c.stroke ? c.stroke.width / 2 : 0;
      for (const s of c.segs) {
        const pts = s.op === 'Q' ? [[s.cx, s.cy], [s.x, s.y]] : [[s.x, s.y]];
        for (const [px, py] of pts) { x0 = Math.min(x0, px - pad); y0 = Math.min(y0, py - pad); x1 = Math.max(x1, px + pad); y1 = Math.max(y1, py + pad); }
      }
    }
    if (!Number.isFinite(x0)) { x0 = y0 = 0; x1 = y1 = 1; }

    const bw = new BitWriter();
    bw.writeUI16(shapeId);
    bw.writeBytes(SwfMovie.encodeRect(x0, x1, y0, y1));
    bw.writeUI8(fills.length);
    for (const f of fills) { bw.writeUI8(0x00); bw.writeUI8(f.c.r); bw.writeUI8(f.c.g); bw.writeUI8(f.c.b); bw.writeUI8(f.c.a); }
    bw.writeUI8(lines.length);
    for (const l of lines) { bw.writeUI16(Math.min(0xFFFF, l.w)); bw.writeUI8(l.c.r); bw.writeUI8(l.c.g); bw.writeUI8(l.c.b); bw.writeUI8(l.c.a); }
    const bitsFor = (n) => { let b = 0; while ((1 << b) <= n) b++; return b; };
    const nFill = bitsFor(fills.length), nLine = bitsFor(lines.length);
    bw.writeBits(nFill, 4);
    bw.writeBits(nLine, 4);

    let cx = 0, cy = 0; // current pen position in twips
    const edge = (tx, ty) => {
      const dx = tx - cx, dy = ty - cy;
      const n = Math.max(2, SwfMovie.signedBitsNeeded(dx), SwfMovie.signedBitsNeeded(dy));
      if (n > 17) throw new Error('Shape segment too long for a single edge record');
      bw.writeBits(1, 1); bw.writeBits(1, 1); bw.writeBits(n - 2, 4); bw.writeBits(1, 1);
      bw.writeSignedBits(dx, n); bw.writeSignedBits(dy, n);
      cx = tx; cy = ty;
    };
    const curve = (qx, qy, tx, ty) => {
      const cdx = qx - cx, cdy = qy - cy, adx = tx - qx, ady = ty - qy;
      const n = Math.max(2, SwfMovie.signedBitsNeeded(cdx), SwfMovie.signedBitsNeeded(cdy), SwfMovie.signedBitsNeeded(adx), SwfMovie.signedBitsNeeded(ady));
      if (n > 17) throw new Error('Shape segment too long for a single edge record');
      bw.writeBits(1, 1); bw.writeBits(0, 1); bw.writeBits(n - 2, 4);
      bw.writeSignedBits(cdx, n); bw.writeSignedBits(cdy, n); bw.writeSignedBits(adx, n); bw.writeSignedBits(ady, n);
      cx = tx; cy = ty;
    };
    const lineTo = (tx, ty) => {
      // split edges that exceed the 17-bit delta limit
      let dx = tx - cx, dy = ty - cy;
      const limit = 60000;
      const parts = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / limit));
      const sx = cx, sy = cy;
      for (let i = 1; i <= parts; i++) edge(Math.round(sx + (dx * i) / parts), Math.round(sy + (dy * i) / parts));
    };

    for (const { c, f, l } of prepared) {
      if (!c.segs.length) continue;
      // winding (screen coords, y down): clockwise interior is on the right -> FillStyle1
      let area = 0;
      let px = c.segs[0].x, py = c.segs[0].y;
      for (const s of c.segs.slice(1)) { area += px * s.y - s.x * py; px = s.x; py = s.y; }
      area += px * c.segs[0].y - c.segs[0].x * py;
      const clockwise = area > 0;
      const mx = T(c.segs[0].x), my = T(c.segs[0].y);
      const useF = c.closed || c.fill ? f : 0;
      const f0 = useF && !clockwise ? useF : 0;
      const f1 = useF && clockwise ? useF : 0;
      bw.writeBits(0, 1); // TypeFlag
      bw.writeBits(0, 1); // StateNewStyles
      bw.writeBits(1, 1); // StateLineStyle
      bw.writeBits(1, 1); // StateFillStyle1
      bw.writeBits(1, 1); // StateFillStyle0
      bw.writeBits(1, 1); // StateMoveTo
      const mb = Math.max(SwfMovie.signedBitsNeeded(mx), SwfMovie.signedBitsNeeded(my));
      if (mb > 31) throw new Error('Coordinate out of range');
      bw.writeBits(mb, 5);
      bw.writeSignedBits(mx, mb); bw.writeSignedBits(my, mb);
      bw.writeBits(f0, nFill); bw.writeBits(f1, nFill); bw.writeBits(l, nLine);
      cx = mx; cy = my;
      for (const s of c.segs.slice(1)) {
        if (s.op === 'Q') curve(T(s.cx), T(s.cy), T(s.x), T(s.y));
        else lineTo(T(s.x), T(s.y));
      }
      if (c.closed && (cx !== mx || cy !== my)) lineTo(mx, my);
    }
    bw.writeBits(0, 6); // EndShapeRecord
    bw.flushByte();
    return SwfMovie.encodeTag(32, bw.toBuffer());
  }

  // Tag 48: DefineFont2 with zero glyphs = device font reference by name (e.g. _sans)
  static encodeDeviceFont(fontId, name = '_sans') {
    const bw = new BitWriter();
    bw.writeUI16(fontId);
    bw.writeUI8(0x00); // no layout, narrow offsets/codes
    bw.writeUI8(0);    // language code
    const nameBuf = Buffer.from(name, 'utf8');
    bw.writeUI8(nameBuf.length);
    bw.writeBytes(nameBuf);
    bw.writeUI16(0);   // NumGlyphs
    bw.writeUI16(2);   // CodeTableOffset (empty offset table)
    return SwfMovie.encodeTag(48, bw.toBuffer());
  }

  // Tag 37: DefineEditText as a static, non-selectable label using a device font.
  static encodeDefineEditText(charId, fontId, t) {
    const size = Math.max(1, t.size);
    const w = Math.max(10, t.text.length * size * 0.65 + 8);
    const bounds = SwfMovie.encodeRect(t.x - 2, t.x + w, t.y - size * 1.15 - 2, t.y + size * 0.35 + 2);
    const bw = new BitWriter();
    bw.writeUI16(charId);
    bw.writeBytes(bounds);
    bw.writeUI8(0x80 | 0x08 | 0x04 | 0x01); // HasText | ReadOnly | HasTextColor | HasFont
    bw.writeUI8(0x10 | 0x04);               // NoSelect | WasStatic
    bw.writeUI16(fontId);
    bw.writeUI16(Math.round(size * 20));    // FontHeight (twips)
    const c = t.color || { r: 0, g: 0, b: 0, a: 255 };
    bw.writeUI8(c.r); bw.writeUI8(c.g); bw.writeUI8(c.b); bw.writeUI8(c.a);
    bw.writeBytes(Buffer.concat([Buffer.from(t.text, 'utf8'), Buffer.from([0])]));
    return SwfMovie.encodeTag(37, bw.toBuffer());
  }

  toBuffer() {
    const frameCount = Math.max(this.frames.length, 1);
    const rectBuf = SwfMovie.encodeRect(0, this.width, 0, this.height);

    const tagChunks = [];

    // Tag 69: FileAttributes must be the first tag in the SWF file
    if (this.as3 || this.version >= 9) {
      tagChunks.push(SwfMovie.encodeFileAttributes(false, this.as3, false, false, false));
    }

    // Background Color tag
    tagChunks.push(SwfMovie.encodeSetBackgroundColor(
      this.backgroundColor.r,
      this.backgroundColor.g,
      this.backgroundColor.b
    ));

    // Compile ActionScript 3 (AVM2 ABC Bytecode) if AS3 enabled
    if (this.as3 && SwfAs3Engine) {
      let combinedScript = '';
      this.frames.forEach((f, idx) => {
        if (f.actions) {
          const actStr = Array.isArray(f.actions) ? f.actions.map(a => a + '();').join('\n') : f.actions;
          combinedScript += `// Frame ${idx + 1}\n${actStr}\n`;
        }
      });
      if (!combinedScript.trim()) {
        combinedScript = '// MelCromedia Main Timeline Script\nstop();\ntrace("MelCromedia AS3 Initialized");';
      }
      const abcBuf = SwfAs3Engine.As3Compiler.compile(combinedScript, { className: this.documentClass });
      tagChunks.push(SwfMovie.encodeDoABC(0, 'frame_1', abcBuf));
      tagChunks.push(SwfMovie.encodeSymbolClass([{ tagId: 0, className: this.documentClass }]));
    }

    // Place predefined shapes or elements
    if (this.frames.length === 0) {
      const shapeId = 1;
      tagChunks.push(SwfMovie.encodeDefineRectangleShape(shapeId, 120, 80, { r: 234, g: 88, b: 12 }));
      tagChunks.push(SwfMovie.encodePlaceObject2(1, shapeId, 100, 100));
      tagChunks.push(SwfMovie.encodeShowFrame());
    } else {
      let nextCharId = 1;
      let stageDepths = []; // depths currently occupied on the display list
      let fontId = 0;
      this.frames.forEach((frame, fIdx) => {
        if (Array.isArray(frame.elements)) {
          // PlaceObject2 without the Move flag fails on an occupied depth: clear the previous frame's objects first
          for (const d of stageDepths) tagChunks.push(SwfMovie.encodeRemoveObject2(d));
          stageDepths = [];
          let depth = 0;
          frame.elements.forEach((el) => {
            const flat = SwfMovie.flattenElement(el, { resolveChildren: this.resolveChildren });
            if (flat.contours.length) {
              const charId = nextCharId++;
              tagChunks.push(SwfMovie.encodeDefineShape3(charId, flat.contours));
              tagChunks.push(SwfMovie.encodePlaceObject2(++depth, charId, 0, 0));
              stageDepths.push(depth);
            }
            for (const t of flat.texts) {
              if (!fontId) { fontId = nextCharId++; tagChunks.push(SwfMovie.encodeDeviceFont(fontId, '_sans')); }
              const charId = nextCharId++;
              tagChunks.push(SwfMovie.encodeDefineEditText(charId, fontId, t));
              tagChunks.push(SwfMovie.encodePlaceObject2(++depth, charId, 0, 0));
              stageDepths.push(depth);
            }
          });
        }
        // AS1/2 fallback if AS3 is disabled
        if (!this.as3 && frame.actions && frame.actions.length > 0) {
          tagChunks.push(SwfMovie.encodeDoAction(frame.actions));
        }
        tagChunks.push(SwfMovie.encodeShowFrame());
      });
    }

    // End tag
    tagChunks.push(SwfMovie.encodeEnd());

    const tagsBuf = Buffer.concat(tagChunks);
    const totalFileLength = 4 + 4 + rectBuf.length + 2 + 2 + tagsBuf.length;

    // Header assembly
    const header = Buffer.alloc(8);
    header.write('FWS', 0, 3, 'ascii'); // Signature
    header.writeUInt8(this.version, 3);
    header.writeUInt32LE(totalFileLength, 4);

    const frameRateBuf = Buffer.alloc(2);
    frameRateBuf.writeUInt16LE(Math.max(0, Math.min(0xFFFF, Math.round(this.fps * 256))), 0); // 8.8 fixed point

    const frameCountBuf = Buffer.alloc(2);
    frameCountBuf.writeUInt16LE(frameCount, 0);

    return Buffer.concat([header, rectBuf, frameRateBuf, frameCountBuf, tagsBuf]);
  }

  // SWF Disassembler / Parser
  static parse(buffer) {
    let signature = buffer.slice(0, 3).toString('ascii');
    if (signature !== 'FWS' && signature !== 'CWS' && signature !== 'ZWS') {
      throw new Error(`Invalid SWF signature: ${signature}`);
    }
    if (signature === 'ZWS') {
      // header(8) + compressed length(4) + LZMA properties(5) + raw LZMA stream; length field = size of the whole inflated file
      const total = buffer.readUInt32LE(4);
      const body = Buffer.from(require('./lzma').decode(buffer, 12, total - 8));
      buffer = Buffer.concat([buffer.slice(0, 8), body]);
    }
    if (signature === 'CWS') {
      // Everything after the 8-byte header is a zlib stream
      const zlib = require('zlib');
      const body = zlib.inflateSync(buffer.slice(8));
      buffer = Buffer.concat([buffer.slice(0, 8), body]);
    }

    const version = buffer.readUInt8(3);
    const fileLength = buffer.readUInt32LE(4);

    let pos = 8;
    // Parse RECT
    const firstByte = buffer.readUInt8(pos);
    const nBits = firstByte >> 3;
    const totalRectBits = 5 + nBits * 4;
    const rectBytes = Math.ceil(totalRectBits / 8);
    pos += rectBytes;

    const fps = buffer.readUInt16LE(pos) >> 8; pos += 2;
    const frameCount = buffer.readUInt16LE(pos); pos += 2;

    const tags = [];
    let fileAttributes = null;
    let symbolClasses = [];
    let abcBlocks = [];

    while (pos + 2 <= buffer.length) {
      const tagCodeAndLength = buffer.readUInt16LE(pos); pos += 2;
      const tagCode = tagCodeAndLength >> 6;
      let tagLength = tagCodeAndLength & 0x3F;
      if (tagLength === 0x3F) {
        tagLength = buffer.readUInt32LE(pos); pos += 4;
      }
      if (pos + tagLength > buffer.length) {
        throw new Error(`Truncated SWF: tag ${tagCode} claims ${tagLength} bytes but only ${buffer.length - pos} remain`);
      }
      const tagData = buffer.slice(pos, pos + tagLength);

      let tagInfo = { code: tagCode, length: tagLength, data: tagData };

      // Tag 69: FileAttributes
      if (tagCode === 69 && tagData.length >= 4) {
        fileAttributes = {
          actionScript3: !!(tagData[0] & 0x08),
          hasMetadata: !!(tagData[0] & 0x10),
          useGPU: !!(tagData[0] & 0x20),
          useDirectBlit: !!(tagData[0] & 0x40),
          useNetwork: !!(tagData[0] & 0x01)
        };
        tagInfo.fileAttributes = fileAttributes;
      }

      // Tag 76: SymbolClass
      if (tagCode === 76 && tagData.length >= 2) {
        const numSymbols = tagData.readUInt16LE(0);
        let p = 2;
        const symbols = [];
        for (let i = 0; i < numSymbols && p < tagData.length; i++) {
          const symTag = tagData.readUInt16LE(p); p += 2;
          let end = p;
          while (end < tagData.length && tagData[end] !== 0) end++;
          const symName = tagData.slice(p, end).toString('utf8');
          p = end + 1;
          symbols.push({ tagId: symTag, className: symName });
        }
        symbolClasses.push(...symbols);
        tagInfo.symbols = symbols;
      }

      // Tag 82: DoABC
      if (tagCode === 82 && tagData.length >= 4) {
        const flags = tagData.readUInt32LE(0);
        let p = 4;
        let end = p;
        while (end < tagData.length && tagData[end] !== 0) end++;
        const name = tagData.slice(p, end).toString('utf8');
        p = end + 1;
        const abcBytes = tagData.slice(p);
        let disassembly = null;
        if (SwfAs3Engine) {
          try {
            disassembly = SwfAs3Engine.As3Disassembler.disassemble(abcBytes);
          } catch (e) {
            disassembly = { error: e.message };
          }
        }
        const abcBlock = { flags, name, byteLength: abcBytes.length, disassembly };
        abcBlocks.push(abcBlock);
        tagInfo.doABC = abcBlock;
      }

      tags.push(tagInfo);
      pos += tagLength;
      if (tagCode === 0) break; // End tag
    }

    return {
      signature,
      version,
      fileLength,
      fps,
      frameCount,
      isActionScript3: !!(fileAttributes && fileAttributes.actionScript3),
      fileAttributes,
      symbolClasses,
      abcBlocks,
      tags
    };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = SwfMovie;
}
if (typeof window !== 'undefined') {
  window.SwfMovie = SwfMovie;
}
