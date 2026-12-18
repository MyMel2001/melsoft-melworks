// MelDraw PSD Binary Encoder & Decoder
// Strictly implements Adobe Photoshop File Formats Specification (November 2019)

class PackBits {
  // Decompress Adobe Photoshop PackBits RLE
  static decompress(srcBuf, expectedLength) {
    const dest = Buffer.alloc(expectedLength);
    let srcPos = 0;
    let destPos = 0;

    while (srcPos < srcBuf.length && destPos < expectedLength) {
      const n = srcBuf.readInt8(srcPos++);
      if (n >= 0 && n <= 127) {
        const count = n + 1;
        for (let i = 0; i < count && srcPos < srcBuf.length && destPos < expectedLength; i++) {
          dest[destPos++] = srcBuf[srcPos++];
        }
      } else if (n >= -127 && n <= -1) {
        const count = 1 - n;
        const val = srcBuf[srcPos++];
        for (let i = 0; i < count && destPos < expectedLength; i++) {
          dest[destPos++] = val;
        }
      } else if (n === -128) {
        // No-op
      }
    }
    return dest;
  }

  // Compress into Adobe Photoshop PackBits RLE
  static compress(srcBuf) {
    const chunks = [];
    let i = 0;
    const len = srcBuf.length;

    while (i < len) {
      // Check for runs of repeated bytes
      let runLen = 1;
      while (i + runLen < len && srcBuf[i + runLen] === srcBuf[i] && runLen < 128) {
        runLen++;
      }

      if (runLen >= 3) {
        // Repeated run
        const header = (1 - runLen) & 0xFF;
        chunks.push(Buffer.from([header, srcBuf[i]]));
        i += runLen;
      } else {
        // Literal run
        let litLen = 0;
        while (i + litLen < len && litLen < 128) {
          if (i + litLen + 2 < len &&
              srcBuf[i + litLen] === srcBuf[i + litLen + 1] &&
              srcBuf[i + litLen] === srcBuf[i + litLen + 2]) {
            break; // Stop literal run if repeated run of 3 starts
          }
          litLen++;
        }
        if (litLen > 0) {
          const header = (litLen - 1) & 0xFF;
          const litBuf = Buffer.alloc(1 + litLen);
          litBuf[0] = header;
          srcBuf.copy(litBuf, 1, i, i + litLen);
          chunks.push(litBuf);
          i += litLen;
        }
      }
    }
    return Buffer.concat(chunks);
  }
}

class PsdDocument {
  constructor(options = {}) {
    this.width = options.width || 800;
    this.height = options.height || 600;
    this.channels = options.channels || 4; // RGBA
    this.depth = options.depth || 8;
    this.colorMode = options.colorMode || 3; // RGB = 3
    this.composite = options.composite || null; // optional flattened RGBA render for the merged image section
    this.layers = options.layers || [
      {
        name: 'Background',
        top: 0,
        left: 0,
        bottom: options.height || 600,
        right: options.width || 800,
        opacity: 255,
        blendMode: 'norm',
        visible: true,
        // RGBA Buffer of width * height * 4
        rgbaData: options.rgbaData || Buffer.alloc((options.width || 800) * (options.height || 600) * 4, 255)
      }
    ];
  }

  // Map blend mode names to 4-byte 8BIM keys
  static blendModeToKey(mode) {
    const map = {
      'normal': 'norm',
      'norm': 'norm',
      'multiply': 'mul ',
      'screen': 'scrn',
      'overlay': 'over',
      'darken': 'dark',
      'lighten': 'lite',
      'color-dodge': 'lddg',
      'difference': 'diff'
    };
    return map[mode] || 'norm';
  }

  static keyToBlendMode(key) {
    const map = {
      'norm': 'normal',
      'mul ': 'multiply',
      'scrn': 'screen',
      'over': 'overlay',
      'dark': 'darken',
      'lite': 'lighten',
      'lddg': 'color-dodge',
      'diff': 'difference'
    };
    return map[key] || 'normal';
  }

  toBuffer() {
    const w = this.width;
    const h = this.height;

    // 1. File Header (26 bytes)
    const header = Buffer.alloc(26);
    header.write('8BPS', 0, 4, 'ascii');
    header.writeUInt16BE(1, 4); // Version 1
    // bytes 6..11 are 0 (reserved)
    header.writeUInt16BE(3, 12); // 3 channels for composite (RGB)
    header.writeUInt32BE(h, 14);
    header.writeUInt32BE(w, 18);
    header.writeUInt16BE(8, 22); // 8 bits per channel
    header.writeUInt16BE(3, 24); // ColorMode 3 = RGB

    // 2. Color Mode Data Section (4 bytes: length = 0)
    const colorModeData = Buffer.alloc(4);
    colorModeData.writeUInt32BE(0, 0);

    // 3. Image Resources Section (8BIM resolution block)
    const resChunk = Buffer.alloc(28);
    let resPos = 0;
    resChunk.write('8BIM', resPos, 4, 'ascii'); resPos += 4;
    resChunk.writeUInt16BE(0x03ED, resPos); resPos += 2; // ResolutionInfo ID
    resChunk.writeUInt16BE(0, resPos); resPos += 2; // Empty Pascal string (padded)
    resChunk.writeUInt32BE(16, resPos); resPos += 4; // Data size = 16
    resChunk.writeUInt32BE(72 << 16, resPos); resPos += 4; // 72 DPI hRes
    resChunk.writeUInt16BE(1, resPos); resPos += 2; // units = pixels/inch
    resChunk.writeUInt16BE(1, resPos); resPos += 2;
    resChunk.writeUInt32BE(72 << 16, resPos); resPos += 4; // 72 DPI vRes
    resChunk.writeUInt16BE(1, resPos); resPos += 2;
    resChunk.writeUInt16BE(1, resPos); resPos += 2;

    const imgResSec = Buffer.alloc(4 + resChunk.length);
    imgResSec.writeUInt32BE(resChunk.length, 0);
    resChunk.copy(imgResSec, 4);

    // 4. Layer and Mask Information Section
    const layerCount = this.layers.length;
    const layerRecords = [];
    const channelDataBuffers = [];

    for (let lIdx = 0; lIdx < layerCount; lIdx++) {
      const layer = this.layers[lIdx];
      const lw = Math.max(1, layer.right - layer.left);
      const lh = Math.max(1, layer.bottom - layer.top);
      const pixelCount = lw * lh;

      // Extract channels: Red, Green, Blue, Alpha
      const rChan = Buffer.alloc(pixelCount);
      const gChan = Buffer.alloc(pixelCount);
      const bChan = Buffer.alloc(pixelCount);
      const aChan = Buffer.alloc(pixelCount);

      const rgba = layer.rgbaData;
      for (let p = 0; p < pixelCount; p++) {
        const off = p * 4;
        rChan[p] = rgba ? rgba[off] : 255;
        gChan[p] = rgba ? rgba[off + 1] : 255;
        bChan[p] = rgba ? rgba[off + 2] : 255;
        aChan[p] = rgba ? rgba[off + 3] : 255;
      }

      // PackBits RLE compress each channel
      const rComp = PackBits.compress(rChan);
      const gComp = PackBits.compress(gChan);
      const bComp = PackBits.compress(bChan);
      const aComp = PackBits.compress(aChan);

      // Channel data includes 2 bytes compression (1 = RLE)
      const rData = Buffer.concat([Buffer.from([0, 1]), rComp]);
      const gData = Buffer.concat([Buffer.from([0, 1]), gComp]);
      const bData = Buffer.concat([Buffer.from([0, 1]), bComp]);
      const aData = Buffer.concat([Buffer.from([0, 1]), aComp]);

      channelDataBuffers.push(rData, gData, bData, aData);

      // Optional user layer mask: an extra channel (-2) covering the layer rectangle
      let mData = null;
      if (layer.mask && layer.mask.length >= pixelCount) {
        mData = Buffer.concat([Buffer.from([0, 1]), PackBits.compress(Buffer.from(layer.mask.slice(0, pixelCount)))]);
        channelDataBuffers.push(mData);
      }
      const chans = [[0, rData], [1, gData], [2, bData], [-1, aData]];
      if (mData) chans.push([-2, mData]);

      // Layer record structure
      const name = layer.name || `Layer ${lIdx + 1}`;
      const nameLen = Math.min(name.length, 255);
      const namePaddedLen = Math.ceil((nameLen + 1) / 4) * 4; // Multiple of 4
      const nameBuf = Buffer.alloc(namePaddedLen);
      nameBuf.writeUInt8(nameLen, 0);
      nameBuf.write(name.slice(0, nameLen), 1, nameLen, 'latin1');

      // Mask data: rect, default colour, flags (bit 1 = mask disabled), padding
      let maskBuf = Buffer.alloc(4);
      if (mData) {
        maskBuf = Buffer.alloc(24);
        maskBuf.writeUInt32BE(20, 0);
        maskBuf.writeInt32BE(layer.top, 4); maskBuf.writeInt32BE(layer.left, 8);
        maskBuf.writeInt32BE(layer.bottom, 12); maskBuf.writeInt32BE(layer.right, 16);
        maskBuf.writeUInt8(0, 20); maskBuf.writeUInt8(layer.maskOff ? 2 : 0, 21);
      }
      const blocks = [];
      if (layer.style) {
        const fx = PsdEffects.toBlock(layer.style);
        if (fx) blocks.push(PsdEffects.tagged('lfx2', fx));
      }
      const blocksBuf = Buffer.concat(blocks);
      const extra = Buffer.concat([maskBuf, Buffer.alloc(4), nameBuf, blocksBuf]);

      const rec = Buffer.alloc(16 + 2 + chans.length * 6 + 4 + 4 + 4 + 4 + extra.length);
      let p = 0;
      rec.writeInt32BE(layer.top, p); p += 4;
      rec.writeInt32BE(layer.left, p); p += 4;
      rec.writeInt32BE(layer.bottom, p); p += 4;
      rec.writeInt32BE(layer.right, p); p += 4;
      rec.writeUInt16BE(chans.length, p); p += 2;
      for (const [id, data] of chans) {
        rec.writeInt16BE(id, p); p += 2;
        rec.writeUInt32BE(data.length, p); p += 4;
      }
      rec.write('8BIM', p, 4, 'ascii'); p += 4;
      rec.write(PsdDocument.blendModeToKey(layer.blendMode), p, 4, 'ascii'); p += 4;
      rec.writeUInt8(layer.opacity !== undefined ? layer.opacity : 255, p++);
      rec.writeUInt8(0, p++); // Clipping = 0
      rec.writeUInt8(layer.visible ? 0 : 2, p++); // Flags (bit 1 = invisible)
      rec.writeUInt8(0, p++); // Filler
      rec.writeUInt32BE(extra.length, p); p += 4;
      extra.copy(rec, p);
      layerRecords.push(rec);
    }

    const layerRecordsBuf = Buffer.concat(layerRecords);
    const channelDataBuf = Buffer.concat(channelDataBuffers);

    const layerInfoLen = 2 + layerRecordsBuf.length + channelDataBuf.length;
    const layerInfoBuf = Buffer.alloc(4 + layerInfoLen);
    layerInfoBuf.writeUInt32BE(layerInfoLen, 0);
    layerInfoBuf.writeInt16BE(layerCount, 4);
    layerRecordsBuf.copy(layerInfoBuf, 6);
    channelDataBuf.copy(layerInfoBuf, 6 + layerRecordsBuf.length);

    const layerSecBuf = Buffer.alloc(4 + layerInfoBuf.length);
    layerSecBuf.writeUInt32BE(layerInfoBuf.length, 0);
    layerInfoBuf.copy(layerSecBuf, 4);

    // 5. Image Data Section (Composite RGB flat image)
    const compositePixels = w * h;
    const compR = Buffer.alloc(compositePixels);
    const compG = Buffer.alloc(compositePixels);
    const compB = Buffer.alloc(compositePixels);

    // Composite layers bottom-up
    for (let i = 0; i < compositePixels; i++) {
      let r = 255, g = 255, b = 255;
      for (const layer of this.layers) {
        if (!layer.visible) continue;
        const rgba = layer.rgbaData;
        if (rgba && rgba.length >= compositePixels * 4) {
          const lr = rgba[i * 4];
          const lg = rgba[i * 4 + 1];
          const lb = rgba[i * 4 + 2];
          const mk = layer.mask && !layer.maskOff && layer.mask.length >= compositePixels ? layer.mask[i] / 255 : 1;
          const la = (rgba[i * 4 + 3] / 255) * mk * ((layer.opacity !== undefined ? layer.opacity : 255) / 255);
          r = Math.round(r * (1 - la) + lr * la);
          g = Math.round(g * (1 - la) + lg * la);
          b = Math.round(b * (1 - la) + lb * la);
        }
      }
      if (this.composite && this.composite.length >= compositePixels * 4) {
        // caller supplied the flattened render (includes layer styles and blend modes)
        const ca = this.composite[i * 4 + 3] / 255;
        r = Math.round(255 * (1 - ca) + this.composite[i * 4] * ca);
        g = Math.round(255 * (1 - ca) + this.composite[i * 4 + 1] * ca);
        b = Math.round(255 * (1 - ca) + this.composite[i * 4 + 2] * ca);
      }
      compR[i] = r;
      compG[i] = g;
      compB[i] = b;
    }

    // Compression: 0 = Raw
    const imgDataSec = Buffer.alloc(2 + compositePixels * 3);
    imgDataSec.writeUInt16BE(0, 0); // Raw compression
    compR.copy(imgDataSec, 2);
    compG.copy(imgDataSec, 2 + compositePixels);
    compB.copy(imgDataSec, 2 + compositePixels * 2);

    return Buffer.concat([header, colorModeData, imgResSec, layerSecBuf, imgDataSec]);
  }

  // Parse PSD binary buffer
  static parse(buffer) {
    if (buffer.length < 26) throw new Error('File too small for PSD header');

    const sig = buffer.slice(0, 4).toString('ascii');
    if (sig !== '8BPS') throw new Error(`Invalid PSD signature: ${sig}`);

    const version = buffer.readUInt16BE(4);
    const channels = buffer.readUInt16BE(12);
    const height = buffer.readUInt32BE(14);
    const width = buffer.readUInt32BE(18);
    const depth = buffer.readUInt16BE(22);
    const colorMode = buffer.readUInt16BE(24);

    let pos = 26;

    // Color Mode Data
    const colorModeLen = buffer.readUInt32BE(pos); pos += 4;
    pos += colorModeLen;

    // Image Resources
    const imgResLen = buffer.readUInt32BE(pos); pos += 4;
    pos += imgResLen;

    // Layer and Mask Info
    const layerSecLen = buffer.readUInt32BE(pos); pos += 4;
    const endLayerSec = pos + layerSecLen;

    const layers = [];
    if (layerSecLen > 0 && pos < buffer.length) {
      const layerInfoLen = buffer.readUInt32BE(pos); pos += 4;
      if (layerInfoLen > 0) {
        const rawLayerCount = buffer.readInt16BE(pos); pos += 2;
        const layerCount = Math.abs(rawLayerCount);

        const recs = [];
        for (let l = 0; l < layerCount; l++) {
          const top = buffer.readInt32BE(pos); pos += 4;
          const left = buffer.readInt32BE(pos); pos += 4;
          const bottom = buffer.readInt32BE(pos); pos += 4;
          const right = buffer.readInt32BE(pos); pos += 4;
          const numChannels = buffer.readUInt16BE(pos); pos += 2;

          const chInfo = [];
          for (let c = 0; c < numChannels; c++) {
            const chId = buffer.readInt16BE(pos); pos += 2;
            const chLen = buffer.readUInt32BE(pos); pos += 4;
            chInfo.push({ id: chId, length: chLen });
          }

          const bim = buffer.slice(pos, pos + 4).toString('ascii'); pos += 4;
          const blendKey = buffer.slice(pos, pos + 4).toString('ascii'); pos += 4;
          const opacity = buffer.readUInt8(pos++);
          const clipping = buffer.readUInt8(pos++);
          const flags = buffer.readUInt8(pos++);
          const filler = buffer.readUInt8(pos++);

          const extraLen = buffer.readUInt32BE(pos); pos += 4;
          const endExtra = pos + extraLen;

          const maskLen = buffer.readUInt32BE(pos); pos += 4;
          let maskRect = null, maskOff = false;
          if (maskLen >= 18) {
            maskRect = { top: buffer.readInt32BE(pos), left: buffer.readInt32BE(pos + 4), bottom: buffer.readInt32BE(pos + 8), right: buffer.readInt32BE(pos + 12) };
            maskOff = (buffer.readUInt8(pos + 17) & 2) !== 0;
          }
          pos += maskLen;
          const rangesLen = buffer.readUInt32BE(pos); pos += 4; pos += rangesLen;

          const nameLen = buffer.readUInt8(pos++);
          const name = buffer.slice(pos, pos + nameLen).toString('latin1');
          pos += Math.ceil((nameLen + 1) / 4) * 4 - 1;
          let style = null;
          while (pos + 12 <= endExtra) {
            const sig = buffer.slice(pos, pos + 4).toString('ascii');
            const key = buffer.slice(pos + 4, pos + 8).toString('ascii');
            const len = buffer.readUInt32BE(pos + 8);
            if (sig !== '8BIM' && sig !== '8B64') break;
            if (key === 'lfx2' || key === 'lrFX') { try { style = PsdEffects.fromBlock(buffer.slice(pos + 12, pos + 12 + len)) || style; } catch (e) { /* unknown effects block */ } }
            pos += 12 + len;
          }
          pos = endExtra;

          recs.push({
            top, left, bottom, right, numChannels, chInfo,
            blendMode: PsdDocument.keyToBlendMode(blendKey),
            opacity, visible: (flags & 2) === 0, name, maskRect, maskOff, style
          });
        }

        // Read channel data for each layer
        for (const rec of recs) {
          const lw = Math.max(1, rec.right - rec.left);
          const lh = Math.max(1, rec.bottom - rec.top);
          const pixelCount = lw * lh;
          const rgba = Buffer.alloc(pixelCount * 4, 255);
          let maskData = null;

          for (const ch of rec.chInfo) {
            const comp = buffer.readUInt16BE(pos); pos += 2;
            const dataLen = ch.length - 2;
            const compData = buffer.slice(pos, pos + dataLen); pos += dataLen;

            if (ch.id === -2 || ch.id === -3) {
              // user layer mask: values for the mask rectangle, expanded onto the layer rectangle
              if (ch.id === -2 && rec.maskRect) {
                const mr = rec.maskRect, mw = Math.max(0, mr.right - mr.left), mh = Math.max(0, mr.bottom - mr.top);
                const md = comp === 1 ? PackBits.decompress(compData, mw * mh) : compData.slice(0, mw * mh);
                maskData = Buffer.alloc(pixelCount, 0);
                for (let yy = 0; yy < mh; yy++) for (let xx = 0; xx < mw; xx++) {
                  const dx = mr.left + xx - rec.left, dy = mr.top + yy - rec.top;
                  if (dx >= 0 && dy >= 0 && dx < lw && dy < lh) maskData[dy * lw + dx] = md[yy * mw + xx];
                }
              }
              continue;
            }

            let decomp;
            if (comp === 1) {
              decomp = PackBits.decompress(compData, pixelCount);
            } else {
              decomp = compData.slice(0, pixelCount);
            }

            // Map channel to RGBA: 0=R, 1=G, 2=B, -1=A
            const offset = (ch.id === 0) ? 0 : (ch.id === 1) ? 1 : (ch.id === 2) ? 2 : 3;
            for (let pIdx = 0; pIdx < pixelCount && pIdx < decomp.length; pIdx++) {
              rgba[pIdx * 4 + offset] = decomp[pIdx];
            }
          }

          layers.push({
            name: rec.name,
            top: rec.top,
            left: rec.left,
            bottom: rec.bottom,
            right: rec.right,
            opacity: rec.opacity,
            blendMode: rec.blendMode,
            visible: rec.visible,
            rgbaData: rgba,
            mask: maskData,
            maskOff: rec.maskOff,
            style: rec.style
          });
        }
      }
    }

    pos = endLayerSec;

    return new PsdDocument({
      width,
      height,
      channels,
      depth,
      colorMode,
      layers: layers.length ? layers : [
        {
          name: 'Background',
          top: 0,
          left: 0,
          bottom: height,
          right: width,
          opacity: 255,
          blendMode: 'normal',
          visible: true,
          rgbaData: Buffer.alloc(width * height * 4, 255)
        }
      ]
    });
  }
}

// Photoshop "Object Based Effects" (lfx2) descriptors: drop shadow, outer glow, stroke and colour overlay
class PsdEffects {
  static key(k) { return k.length === 4 ? Buffer.concat([Buffer.from([0, 0, 0, 0]), Buffer.from(k, 'latin1')]) : Buffer.concat([u32(k.length), Buffer.from(k, 'latin1')]); }
  static ustr(t) { const b = Buffer.alloc(4 + t.length * 2); b.writeUInt32BE(t.length, 0); for (let i = 0; i < t.length; i++) b.writeUInt16BE(t.charCodeAt(i), 4 + i * 2); return b; }
  // Value encoders. Each returns the OSType tag followed by the payload.
  static unitF(unit, v) { const b = Buffer.alloc(16); b.write('UntF', 0, 4, 'latin1'); b.write(unit, 4, 4, 'latin1'); b.writeDoubleBE(v, 8); return b; }
  static doub(v) { const b = Buffer.alloc(12); b.write('doub', 0, 4, 'latin1'); b.writeDoubleBE(v, 4); return b; }
  static bool(v) { return Buffer.from([...Buffer.from('bool', 'latin1'), v ? 1 : 0]); }
  static enumv(type, val) { return Buffer.concat([Buffer.from('enum', 'latin1'), PsdEffects.key(type), PsdEffects.key(val)]); }
  static objc(cls, items) {
    const parts = [Buffer.from('Objc', 'latin1'), PsdEffects.ustr(''), PsdEffects.key(cls), u32(items.length)];
    for (const [k, v] of items) parts.push(PsdEffects.key(k), v);
    return Buffer.concat(parts);
  }
  static colour(hex) {
    const n = parseInt(String(hex || '#000000').replace('#', ''), 16) || 0;
    return PsdEffects.objc('RGBC', [['Rd  ', PsdEffects.doub((n >> 16) & 255)], ['Grn ', PsdEffects.doub((n >> 8) & 255)], ['Bl  ', PsdEffects.doub(n & 255)]]);
  }
  static toBlock(st) {
    const items = [['Scl ', PsdEffects.unitF('#Prc', 100)], ['masterFXSwitch', PsdEffects.bool(true)]];
    const on = (k) => st[k] && st[k].on;
    if (on('shadow')) {
      const s = st.shadow;
      items.push(['DrSh', PsdEffects.objc('DrSh', [['enab', PsdEffects.bool(true)], ['Md  ', PsdEffects.enumv('BlnM', 'Mltp')], ['Clr ', PsdEffects.colour(s.color)], ['Opct', PsdEffects.unitF('#Prc', s.opacity)], ['uglg', PsdEffects.bool(true)], ['lagl', PsdEffects.unitF('#Ang', s.angle)], ['Dstn', PsdEffects.unitF('#Pxl', s.distance)], ['Ckmt', PsdEffects.unitF('#Pxl', 0)], ['blur', PsdEffects.unitF('#Pxl', s.size)]])]);
    }
    if (on('glow')) {
      const s = st.glow;
      items.push(['OrGl', PsdEffects.objc('OrGl', [['enab', PsdEffects.bool(true)], ['Md  ', PsdEffects.enumv('BlnM', 'Scrn')], ['Clr ', PsdEffects.colour(s.color)], ['Opct', PsdEffects.unitF('#Prc', s.opacity)], ['Ckmt', PsdEffects.unitF('#Pxl', 0)], ['blur', PsdEffects.unitF('#Pxl', s.size)]])]);
    }
    if (on('stroke')) {
      const s = st.stroke;
      items.push(['FrFX', PsdEffects.objc('FrFX', [['enab', PsdEffects.bool(true)], ['Styl', PsdEffects.enumv('FStl', 'OutF')], ['PntT', PsdEffects.enumv('FrFl', 'SClr')], ['Md  ', PsdEffects.enumv('BlnM', 'Nrml')], ['Opct', PsdEffects.unitF('#Prc', 100)], ['Sz  ', PsdEffects.unitF('#Pxl', s.size)], ['Clr ', PsdEffects.colour(s.color)]])]);
    }
    if (on('overlay')) {
      const s = st.overlay;
      items.push(['SoFi', PsdEffects.objc('SoFi', [['enab', PsdEffects.bool(true)], ['Md  ', PsdEffects.enumv('BlnM', 'Nrml')], ['Clr ', PsdEffects.colour(s.color)], ['Opct', PsdEffects.unitF('#Prc', s.opacity)]])]);
    }
    if (items.length <= 2) return null;
    const parts = [u32(0), u32(16), PsdEffects.ustr(''), PsdEffects.key('null'), u32(items.length)];
    for (const [k, v] of items) parts.push(PsdEffects.key(k), v);
    return Buffer.concat(parts);
  }
  static tagged(key, data) {
    const pad = (4 - (data.length % 4)) % 4;
    return Buffer.concat([Buffer.from('8BIM' + key, 'latin1'), u32(data.length + pad), data, Buffer.alloc(pad)]);
  }
  // --- descriptor reader ---
  static readDescriptor(b, st) {
    const rd = { p: st };
    const key = () => { const n = b.readUInt32BE(rd.p); rd.p += 4; if (n === 0) { const k = b.toString('latin1', rd.p, rd.p + 4); rd.p += 4; return k; } const k = b.toString('latin1', rd.p, rd.p + n); rd.p += n; return k; };
    const ustr = () => { const n = b.readUInt32BE(rd.p); rd.p += 4; let t = ''; for (let i = 0; i < n; i++) t += String.fromCharCode(b.readUInt16BE(rd.p + i * 2)); rd.p += n * 2; return t.replace(/\0+$/, ''); };
    const value = () => {
      const t = b.toString('latin1', rd.p, rd.p + 4); rd.p += 4;
      switch (t) {
        case 'Objc': return desc();
        case 'UntF': { const unit = b.toString('latin1', rd.p, rd.p + 4); const v = b.readDoubleBE(rd.p + 4); rd.p += 12; return { unit, value: v }; }
        case 'doub': { const v = b.readDoubleBE(rd.p); rd.p += 8; return v; }
        case 'long': { const v = b.readInt32BE(rd.p); rd.p += 4; return v; }
        case 'bool': return b.readUInt8(rd.p++) !== 0;
        case 'enum': { key(); return key(); }
        case 'TEXT': return ustr();
        case 'VlLs': { const n = b.readUInt32BE(rd.p); rd.p += 4; const out = []; for (let i = 0; i < n; i++) out.push(value()); return out; }
        default: throw new Error('Unsupported descriptor type ' + t);
      }
    };
    const desc = () => {
      ustr(); const cls = key(); const n = b.readUInt32BE(rd.p); rd.p += 4;
      const o = { _class: cls };
      for (let i = 0; i < n; i++) { const k = key(); o[k] = value(); }
      return o;
    };
    return desc();
  }
  static fromBlock(buf) {
    const d = PsdEffects.readDescriptor(buf, 8);
    const hex = (c) => '#' + [c['Rd  '], c['Grn '], c['Bl  ']].map((v) => Math.max(0, Math.min(255, Math.round(v || 0))).toString(16).padStart(2, '0')).join('');
    const num = (o, k, dflt) => (o && o[k] && typeof o[k] === 'object' ? o[k].value : dflt);
    const st = { shadow: { on: false, color: '#000000', opacity: 75, distance: 8, angle: 120, size: 8 }, glow: { on: false, color: '#ffff99', opacity: 75, size: 12 }, stroke: { on: false, color: '#000000', size: 3 }, overlay: { on: false, color: '#ff0000', opacity: 100 } };
    let any = false;
    const sh = d.DrSh, gl = d.OrGl || d.OgLw, fr = d.FrFX, so = d.SoFi;
    if (sh && sh.enab !== false) { any = true; Object.assign(st.shadow, { on: true, color: hex(sh['Clr '] || {}), opacity: num(sh, 'Opct', 75), angle: num(sh, 'lagl', 120), distance: num(sh, 'Dstn', 8), size: num(sh, 'blur', 8) }); }
    if (gl && gl.enab !== false) { any = true; Object.assign(st.glow, { on: true, color: hex(gl['Clr '] || {}), opacity: num(gl, 'Opct', 75), size: num(gl, 'blur', 12) }); }
    if (fr && fr.enab !== false) { any = true; Object.assign(st.stroke, { on: true, color: hex(fr['Clr '] || {}), size: num(fr, 'Sz  ', 3) }); }
    if (so && so.enab !== false) { any = true; Object.assign(st.overlay, { on: true, color: hex(so['Clr '] || {}), opacity: num(so, 'Opct', 100) }); }
    return any ? st : null;
  }
}
function u32(n) { const b = Buffer.alloc(4); b.writeUInt32BE(n, 0); return b; }

module.exports = { PsdDocument, PackBits, PsdEffects };
