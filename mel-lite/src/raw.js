// MelLite RAW Import Engine - reads uncompressed baseline DNG/TIFF image data.
// TIFF-family layout: byte order, magic 42, IFD0 offset, IFD entries, strip pixel data.
// Supports strips and tiles, none / PackBits / LZW / Deflate compression, horizontal predictor, 1-32 bit samples (including float),
// chunky and planar layouts, gray / RGB / RGBA and CFA (Bayer) photometric data.
class MelRawImportEngine {
  static parseTiff(bytes) {
    const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (buf.length < 8) throw new Error('RAW file too short');
    const little = buf[0] === 0x49 && buf[1] === 0x49; // "II"
    const big = buf[0] === 0x4d && buf[1] === 0x4d; // "MM"
    if (!little && !big) throw new Error('RAW file is not a TIFF-family format');
    const readU16 = (off) => little ? buf[off] | (buf[off + 1] << 8) : (buf[off] << 8) | buf[off + 1];
    const readU32 = (off) => little ? buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16) | (buf[off + 3] << 24) : ((buf[off] << 24) | (buf[off + 1] << 16) | (buf[off + 2] << 8) | buf[off + 3]);
    if (readU16(2) !== 42) throw new Error('RAW file has invalid TIFF magic');

    const ifdOffset = readU32(4);
    const entryCount = readU16(ifdOffset);
    const entries = [];
    let off = ifdOffset + 2;
    for (let i = 0; i < entryCount; i++) {
      const tag = readU16(off);
      const type = readU16(off + 2);
      const count = readU32(off + 4);
      const value = readU32(off + 8);
      entries.push({ tag, type, count, value });
      off += 12;
    }

    const typeSize = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8 };
    // Values of an IFD entry (SHORT / LONG / BYTE arrays); small arrays are stored inline in the value field
    const values = (e) => {
      if (!e) return [];
      const sz = typeSize[e.type] || 1, total = sz * e.count, base = total <= 4 ? null : e.value;
      const out = [];
      for (let i = 0; i < e.count; i++) {
        const o = base === null ? (ifdOffset + 2 + entries.indexOf(e) * 12 + 8 + i * sz) : base + i * sz;
        out.push(sz === 1 ? buf[o] : sz === 2 ? readU16(o) : readU32(o) >>> 0);
      }
      return out;
    };
    const getEntry = (tag) => entries.find((e) => e.tag === tag) || null;
    const one = (tag, d) => { const v = values(getEntry(tag)); return v.length ? v[0] : d; };
    const widthEntry = getEntry(256);
    const heightEntry = getEntry(257);
    if (!widthEntry || !heightEntry) throw new Error('RAW file missing dimensions');
    const width = one(256), height = one(257);
    const bitsPerSample = one(258, 16);
    const compression = one(259, 1);
    const samplesPerPixel = one(277, 3);
    const rowsPerStrip = one(278, height);
    const photometric = one(262, 2);
    const planar = one(284, 1);
    const predictor = one(317, 1);
    const sampleFormat = one(339, 1); // 1 uint, 3 IEEE float

    const supported = [1, 5, 8, 32946, 32773];
    if (!supported.includes(compression)) throw new Error('RAW compression not supported: ' + compression);
    if (bitsPerSample < 1 || bitsPerSample > 32) throw new Error('RAW bit depth not supported: ' + bitsPerSample);

    const tiled = !!getEntry(322);
    const chunkOffsets = values(getEntry(tiled ? 324 : 273)), chunkCounts = values(getEntry(tiled ? 325 : 279));
    const tileW = tiled ? one(322) : width, tileH = tiled ? one(323) : rowsPerStrip;
    const chans = planar === 2 ? 1 : samplesPerPixel;       // samples stored per pixel within one chunk
    const rowBytes = Math.ceil(tileW * chans * bitsPerSample / 8);

    const decodeChunk = (bytes, expect) => {
      let out;
      if (compression === 1) out = bytes;
      else if (compression === 32773) out = MelRawImportEngine.unpackBits(bytes, expect);
      else if (compression === 5) out = MelRawImportEngine.lzw(bytes, expect);
      else out = new Uint8Array(require('zlib').inflateSync(Buffer.from(bytes)));
      if (predictor === 2 && (bitsPerSample === 8 || bitsPerSample === 16)) {
        out = Uint8Array.from(out);
        const bps = bitsPerSample / 8, rows = Math.floor(out.length / rowBytes);
        for (let r = 0; r < rows; r++) {
          const row = r * rowBytes;
          for (let x = chans; x < tileW * chans; x++) {
            if (bps === 1) out[row + x] = (out[row + x] + out[row + x - chans]) & 255;
            else {
              const i = row + x * 2, j = row + (x - chans) * 2;
              const prev = little ? out[j] | (out[j + 1] << 8) : (out[j] << 8) | out[j + 1], cur = little ? out[i] | (out[i + 1] << 8) : (out[i] << 8) | out[i + 1], v = (prev + cur) & 0xFFFF;
              if (little) { out[i] = v & 255; out[i + 1] = v >> 8; } else { out[i] = v >> 8; out[i + 1] = v & 255; }
            }
          }
        }
      }
      return out;
    };

    // Assemble chunky (pixel-interleaved) rows of `rowBytes` bytes per pixel row: planes are kept separate until unpacked
    const planes = planar === 2 ? samplesPerPixel : 1;
    const perPlane = chunkOffsets.length / planes;
    const planeRows = [];
    for (let pl = 0; pl < planes; pl++) {
      const fullRowBytes = Math.ceil(width * chans * bitsPerSample / 8);
      const plane = new Uint8Array(fullRowBytes * height);
      for (let c = 0; c < perPlane; c++) {
        const idx = pl * perPlane + c;
        const raw = buf.subarray(chunkOffsets[idx], chunkOffsets[idx] + chunkCounts[idx]);
        if (!tiled) {
          const y0 = c * rowsPerStrip, rowsHere = Math.min(rowsPerStrip, height - y0);
          const dec = decodeChunk(raw, rowBytes * rowsHere);
          plane.set(dec.subarray(0, Math.min(dec.length, rowBytes * rowsHere)), y0 * fullRowBytes);
        } else {
          const tilesAcross = Math.ceil(width / tileW), tx = (c % tilesAcross) * tileW, ty = Math.floor(c / tilesAcross) * tileH;
          const dec = decodeChunk(raw, rowBytes * tileH);
          const bytesPerPx = chans * bitsPerSample / 8; // tiles of sub-byte samples are not byte-aligned per pixel; copy whole rows for 8/16/32-bit
          for (let r = 0; r < tileH && ty + r < height; r++) {
            const n = Math.min(tileW, width - tx) * bytesPerPx;
            plane.set(dec.subarray(r * rowBytes, r * rowBytes + n), (ty + r) * fullRowBytes + tx * bytesPerPx);
          }
        }
      }
      planeRows.push(plane);
    }
    let data;
    const bytesFor = (bitsPerSample === 8) ? 1 : 2;
    const spp = samplesPerPixel, px = width * height;
    // Normalise every layout to interleaved 8-bit or 16-bit samples (in the file's byte order)
    const getSample = (plane, index, sampleBits) => {
      if (sampleBits === 8) return plane[index];
      if (sampleBits === 16) return readSampleAt(plane, index * 2);
      if (sampleBits === 32) {
        const o = index * 4;
        if (sampleFormat === 3) { const dv = new DataView(plane.buffer, plane.byteOffset + o, 4); const f = dv.getFloat32(0, little); return Math.max(0, Math.min(1, f)) * 65535; }
        const v = little ? (plane[o] | (plane[o + 1] << 8) | (plane[o + 2] << 16) | (plane[o + 3] << 24)) >>> 0 : ((plane[o] << 24) | (plane[o + 1] << 16) | (plane[o + 2] << 8) | plane[o + 3]) >>> 0;
        return Math.round(v / 65537);
      }
      // bit-packed (MSB first) samples of 1..15 bits, row aligned to a byte boundary
      return 0;
    };
    const readSampleAt = (arr, o) => (little ? arr[o] | (arr[o + 1] << 8) : (arr[o] << 8) | arr[o + 1]);
    const outBits = bitsPerSample === 8 ? 8 : 16;
    let maxValue = outBits === 8 ? 255 : 65535;
    if (bitsPerSample !== 8 && bitsPerSample !== 16 && bitsPerSample !== 32) maxValue = (1 << bitsPerSample) - 1;
    data = new Uint8Array(px * spp * bytesFor);
    const put = (i, v) => { if (bytesFor === 1) data[i] = v; else if (little) { data[i * 2] = v & 255; data[i * 2 + 1] = v >> 8; } else { data[i * 2] = v >> 8; data[i * 2 + 1] = v & 255; } };
    if (bitsPerSample === 8 || bitsPerSample === 16 || bitsPerSample === 32) {
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let s = 0; s < spp; s++) {
        const plane = planar === 2 ? planeRows[s] : planeRows[0], idxInRow = planar === 2 ? x : x * spp + s;
        const rowSamples = Math.ceil(width * chans * bitsPerSample / 8) / (bitsPerSample / 8);
        put((y * width + x) * spp + s, getSample(plane, y * rowSamples + idxInRow, bitsPerSample));
      }
    } else {
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let s = 0; s < spp; s++) {
        const plane = planar === 2 ? planeRows[s] : planeRows[0], idx = planar === 2 ? x : x * spp + s;
        const rowStartBit = y * Math.ceil(width * chans * bitsPerSample / 8) * 8, bitPos = rowStartBit + idx * bitsPerSample;
        let v = 0;
        for (let k = 0; k < bitsPerSample; k++) { const bp = bitPos + k; v = (v << 1) | ((plane[bp >> 3] >> (7 - (bp & 7))) & 1); }
        put((y * width + x) * spp + s, v);
      }
    }
    const cfa = values(getEntry(33422));
    return { width, height, bitsPerSample: outBits, sourceBits: bitsPerSample, maxValue, compression, samplesPerPixel: spp, photometric, rowsPerStrip, cfaPattern: photometric === 32803 ? (cfa.length >= 4 ? cfa.slice(0, 4) : [0, 1, 1, 2]) : null, data, endian: little ? 'little' : 'big' };
  }

  // TIFF PackBits (compression 32773)
  static unpackBits(src, expect) {
    const out = new Uint8Array(expect || src.length * 2); let o = 0, i = 0;
    while (i < src.length && o < out.length) {
      const n = (src[i++] << 24) >> 24;
      if (n >= 0) { for (let k = 0; k <= n && o < out.length; k++) out[o++] = src[i++]; }
      else if (n !== -128) { const v = src[i++]; for (let k = 0; k < 1 - n && o < out.length; k++) out[o++] = v; }
    }
    return out.subarray(0, o);
  }

  // TIFF LZW (compression 5): MSB-first codes, 9..12 bits, early change
  static lzw(src, expect) {
    const out = new Uint8Array(expect || src.length * 8); let o = 0;
    let bitBuf = 0, bitCnt = 0, pos = 0, width = 9;
    let table = []; const reset = () => { table = []; for (let i = 0; i < 256; i++) table[i] = [i]; table[256] = null; table[257] = null; width = 9; };
    reset();
    const next = () => { while (bitCnt < width) { if (pos >= src.length) return 257; bitBuf = (bitBuf << 8) | src[pos++]; bitCnt += 8; } const code = (bitBuf >> (bitCnt - width)) & ((1 << width) - 1); bitCnt -= width; bitBuf &= (1 << bitCnt) - 1; return code; };
    let prev = null;
    for (;;) {
      const code = next();
      if (code === 257) break;
      if (code === 256) { reset(); prev = null; continue; }
      let entry;
      if (code < table.length && table[code]) entry = table[code];
      else if (prev) entry = prev.concat(prev[0]);
      else break;
      for (const b of entry) { if (o >= out.length) return out.subarray(0, o); out[o++] = b; }
      if (prev) table.push(prev.concat(entry[0]));
      prev = entry;
      const size = table.length;
      if (size >= 4095) width = 12; else if (size >= 2047) width = 12; else if (size >= 1023) width = 11; else if (size >= 511) width = 10; else width = 9;
    }
    return out.subarray(0, o);
  }

  static readI32Array(buf, offset, count, little) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const o = offset + i * 4;
      out.push(little ? (buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16) | (buf[o + 3] << 24)) : ((buf[o] << 24) | (buf[o + 1] << 16) | (buf[o + 2] << 8) | buf[o + 3]));
    }
    return out;
  }

  static parseDng(bytes) {
    const parsed = MelRawImportEngine.parseTiff(bytes);
    if (!parsed || !parsed.width) throw new Error('RAW file missing dimensions');
    return parsed;
  }

  // Convert raw sample data to 8-bit RGBA. Handles gray / gray+alpha / RGB / RGBA and CFA (Bayer) data with bilinear demosaicing.
  static toRGBA(raw) {
    const { width, height, data, samplesPerPixel, bitsPerSample, endian } = raw;
    const spp = samplesPerPixel || 3, pixels = width * height, out = new Uint8ClampedArray(pixels * 4);
    const is16 = (bitsPerSample || 16) === 16, isLE = (endian || 'little') !== 'big', bps = is16 ? 2 : 1;
    const max = raw.maxValue || (is16 ? 65535 : 255);
    const sample = (px, s) => { const i = (px * spp + s) * bps; const v = is16 ? MelRawImportEngine.readSample(data, i, isLE) : data[i]; return Math.min(255, Math.round((v * 255) / max)); };
    if (raw.cfaPattern && spp === 1) {
      // pattern codes: 0 = R, 1 = G, 2 = B on a 2x2 repeat (row-major)
      const pat = raw.cfaPattern, colour = (x, y) => pat[(y & 1) * 2 + (x & 1)];
      const val = (x, y) => sample(Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x)), 0);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const c = colour(x, y), rgb = [0, 0, 0];
        for (const target of [0, 1, 2]) {
          if (target === c) { rgb[target] = val(x, y); continue; }
          let sum = 0, n = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (colour(x + dx, y + dy) === target) { sum += val(x + dx, y + dy); n++; }
          rgb[target] = n ? Math.round(sum / n) : val(x, y);
        }
        const o = (y * width + x) * 4; out[o] = rgb[0]; out[o + 1] = rgb[1]; out[o + 2] = rgb[2]; out[o + 3] = 255;
      }
      return { width, height, data: out };
    }
    for (let p = 0; p < pixels; p++) {
      const o = p * 4;
      if (spp === 1 || spp === 2) { const g = sample(p, 0); out[o] = out[o + 1] = out[o + 2] = g; out[o + 3] = spp === 2 ? sample(p, 1) : 255; }
      else { out[o] = sample(p, 0); out[o + 1] = sample(p, 1); out[o + 2] = sample(p, 2); out[o + 3] = spp >= 4 ? sample(p, 3) : 255; }
    }
    return { width, height, data: out };
  }

  static readSample(data, offset, isLE) {
    const v0 = data[offset];
    const v1 = data[offset + 1];
    return isLE ? (v0 | (v1 << 8)) : ((v0 << 8) | v1);
  }
}

module.exports = { MelRawImportEngine };
