// LZMA decoder (LZMA SDK specification) used for LZMA-compressed SWF files ("ZWS" signature).
// decode(buf, offset, outLen): `buf[offset..]` holds the 5-byte properties header followed by the raw range-coded stream.
'use strict';

function decode(buf, offset, outLen) {
  const d0 = buf[offset];
  if (d0 >= 9 * 5 * 5) throw new Error('Invalid LZMA properties');
  const lc = d0 % 9, lp = Math.floor(d0 / 9) % 5, pb = Math.floor(d0 / 45);
  let pos = offset + 5;
  const input = buf;
  if (input[pos] !== 0) throw new Error('Corrupt LZMA stream');
  pos++;
  let range = 0xFFFFFFFF, code = 0;
  for (let i = 0; i < 4; i++) code = ((code * 256) + input[pos++]) >>> 0;

  const bit = (probs, i) => {
    if (range < 0x1000000) { range = (range * 256) >>> 0; code = ((code * 256) + (input[pos++] || 0)) >>> 0; }
    const p = probs[i], bound = (range >>> 11) * p;
    if (code < bound) { range = bound; probs[i] = p + ((2048 - p) >>> 5); return 0; }
    range -= bound; code -= bound; probs[i] = p - (p >>> 5); return 1;
  };
  const direct = (n) => {
    let r = 0;
    for (let i = 0; i < n; i++) {
      if (range < 0x1000000) { range = (range * 256) >>> 0; code = ((code * 256) + (input[pos++] || 0)) >>> 0; }
      range = range >>> 1;
      let b = 0; if (code >= range) { code -= range; b = 1; }
      r = ((r * 2) + b) >>> 0;
    }
    return r;
  };
  const probArray = (n) => new Uint16Array(n).fill(1024);
  const tree = (probs, off, bits) => { let m = 1; for (let i = 0; i < bits; i++) m = (m << 1) | bit(probs, off + m); return m - (1 << bits); };
  const rtree = (probs, off, bits) => { let m = 1, sym = 0; for (let i = 0; i < bits; i++) { const b = bit(probs, off + m); m = (m << 1) | b; sym |= b << i; } return sym; };

  const mkLen = () => ({ choice: probArray(2), low: probArray(16 << 3), mid: probArray(16 << 3), high: probArray(256) });
  const lenDec = (L, posState) => {
    if (!bit(L.choice, 0)) return tree(L.low, posState << 3, 3);
    if (!bit(L.choice, 1)) return 8 + tree(L.mid, posState << 3, 3);
    return 16 + tree(L.high, 0, 8);
  };
  const isMatch = probArray(12 << 4), isRep = probArray(12), isRepG0 = probArray(12), isRepG1 = probArray(12), isRepG2 = probArray(12), isRep0Long = probArray(12 << 4);
  const posSlotP = [0, 1, 2, 3].map(() => probArray(64)), posSpecial = probArray(115), align = probArray(16);
  const lenL = mkLen(), repL = mkLen(), lit = probArray(0x300 << (lc + lp));

  const out = new Uint8Array(outLen);
  let o = 0, state = 0, rep0 = 0, rep1 = 0, rep2 = 0, rep3 = 0;
  const pbMask = (1 << pb) - 1, lpMask = (1 << lp) - 1;
  while (o < outLen) {
    const posState = o & pbMask;
    if (!bit(isMatch, (state << 4) + posState)) {
      const prev = o ? out[o - 1] : 0, base = 0x300 * (((o & lpMask) << lc) + (prev >> (8 - lc)));
      let sym = 1;
      if (state >= 7) {
        let mb = out[o - rep0 - 1];
        do {
          const mbit = (mb >> 7) & 1; mb = (mb << 1) & 0xFF;
          const b = bit(lit, base + ((1 + mbit) << 8) + sym);
          sym = (sym << 1) | b;
          if (mbit !== b) break;
        } while (sym < 0x100);
      }
      while (sym < 0x100) sym = (sym << 1) | bit(lit, base + sym);
      out[o++] = sym & 0xFF;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
      continue;
    }
    let len;
    if (bit(isRep, state)) {
      if (o === 0) throw new Error('Corrupt LZMA stream');
      if (!bit(isRepG0, state)) {
        if (!bit(isRep0Long, (state << 4) + posState)) { state = state < 7 ? 9 : 11; out[o] = out[o - rep0 - 1]; o++; continue; }
      } else {
        let dist;
        if (!bit(isRepG1, state)) dist = rep1;
        else { if (!bit(isRepG2, state)) dist = rep2; else { dist = rep3; rep3 = rep2; } rep2 = rep1; }
        rep1 = rep0; rep0 = dist;
      }
      len = lenDec(repL, posState); state = state < 7 ? 8 : 11;
    } else {
      rep3 = rep2; rep2 = rep1; rep1 = rep0;
      len = lenDec(lenL, posState); state = state < 7 ? 7 : 10;
      const slot = tree(posSlotP[Math.min(len, 3)], 0, 6);
      if (slot < 4) rep0 = slot;
      else {
        const nd = (slot >> 1) - 1; let dist = ((2 | (slot & 1)) << nd) >>> 0;
        if (slot < 14) dist += rtree(posSpecial, dist - slot, nd);
        else dist += (direct(nd - 4) << 4) >>> 0, dist += rtree(align, 0, 4);
        rep0 = dist >>> 0;
      }
      if (rep0 === 0xFFFFFFFF) break; // end marker
    }
    len += 2;
    if (rep0 >= o) throw new Error('Corrupt LZMA stream (distance beyond start)');
    for (let i = 0; i < len && o < outLen; i++, o++) out[o] = out[o - rep0 - 1];
  }
  return out.subarray(0, o);
}

module.exports = { decode };
