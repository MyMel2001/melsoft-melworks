// MelCromedia ActionScript 3 (AS3) & AVM2 Bytecode Compilation and Runtime Engine
// Specifications:
// - ActionScript 3.0 Language Reference & Specifications
// - Adobe ActionScript Virtual Machine 2 (AVM2) Overview (2007-05)
// - SWF File Format Specification Version 19 (DoABC Tag 82, SymbolClass Tag 76, FileAttributes Tag 69)

// --- AVM2 Instruction Set Opcode Constants ---
const AVM2_OPS = {
  bkpt: 0x01,
  nop: 0x02,
  throw: 0x03,
  getsuper: 0x04,
  setsuper: 0x05,
  dxns: 0x06,
  dxnslate: 0x07,
  kill: 0x08,
  label: 0x09,
  ifnlt: 0x0c,
  ifnle: 0x0d,
  ifngt: 0x0e,
  ifnge: 0x0f,
  jump: 0x10,
  iftrue: 0x11,
  iffalse: 0x12,
  ifeq: 0x13,
  ifne: 0x14,
  iflt: 0x15,
  ifle: 0x16,
  ifgt: 0x17,
  ifge: 0x18,
  ifstricteq: 0x19,
  ifstrictne: 0x1a,
  lookupswitch: 0x1b,
  pushwith: 0x1c,
  popscope: 0x1d,
  nextname: 0x1e,
  hasnext: 0x1f,
  pushnull: 0x20,
  pushundefined: 0x21,
  nextvalue: 0x23,
  pushbyte: 0x24,
  pushshort: 0x25,
  pushtrue: 0x26,
  pushfalse: 0x27,
  pushnan: 0x28,
  pop: 0x29,
  dup: 0x2a,
  swap: 0x2b,
  pushstring: 0x2c,
  pushint: 0x2d,
  pushuint: 0x2e,
  pushdouble: 0x2f,
  pushscope: 0x30,
  pushnamespace: 0x31,
  hasnext2: 0x32,
  newfunction: 0x40,
  call: 0x41,
  construct: 0x42,
  applytype: 0x53,
  callmethod: 0x43,
  callstatic: 0x44,
  callsuper: 0x45,
  callproperty: 0x46,
  returnvoid: 0x47,
  returnvalue: 0x48,
  constructsuper: 0x49,
  constructprop: 0x4a,
  callproplex: 0x4c,
  callsupervoid: 0x4e,
  callpropvoid: 0x4f,
  newobject: 0x55,
  newarray: 0x56,
  newactivation: 0x57,
  newclass: 0x58,
  getdescendants: 0x59,
  newcatch: 0x5a,
  findpropstrict: 0x5d,
  findproperty: 0x5e,
  getlex: 0x60,
  setproperty: 0x61,
  getlocal: 0x62,
  setlocal: 0x63,
  getglobalscope: 0x64,
  getscopeobject: 0x65,
  getproperty: 0x66,
  initproperty: 0x68,
  deleteproperty: 0x6a,
  getslot: 0x6c,
  setslot: 0x6d,
  getglobalslot: 0x6e,
  setglobalslot: 0x6f,
  convert_s: 0x70,
  esc_xelem: 0x71,
  esc_xattr: 0x72,
  convert_i: 0x73,
  convert_u: 0x74,
  convert_d: 0x75,
  convert_b: 0x76,
  convert_o: 0x77,
  checkfilter: 0x78,
  coerce: 0x80,
  coerce_a: 0x82,
  coerce_s: 0x85,
  astype: 0x86,
  astypelate: 0x87,
  negate: 0x90,
  increment: 0x91,
  inclocal: 0x92,
  decrement: 0x93,
  declocal: 0x94,
  typeof: 0x95,
  not: 0x96,
  bitnot: 0x97,
  add: 0xa0,
  subtract: 0xa1,
  multiply: 0xa2,
  divide: 0xa3,
  modulo: 0xa4,
  lshift: 0xa5,
  rshift: 0xa6,
  urshift: 0xa7,
  bitand: 0xa8,
  bitor: 0xa9,
  bitxor: 0xaa,
  equals: 0xab,
  strictequals: 0xac,
  lessthan: 0xad,
  lessequals: 0xae,
  greaterthan: 0xaf,
  greaterequals: 0xb0,
  instanceof: 0xb1,
  istype: 0xb2,
  istypelate: 0xb3,
  in: 0xb4,
  increment_i: 0xc0,
  decrement_i: 0xc1,
  inclocal_i: 0xc2,
  declocal_i: 0xc3,
  negate_i: 0xc4,
  add_i: 0xc5,
  subtract_i: 0xc6,
  multiply_i: 0xc7,
  getlocal_0: 0xd0,
  getlocal_1: 0xd1,
  getlocal_2: 0xd2,
  getlocal_3: 0xd3,
  setlocal_0: 0xd4,
  setlocal_1: 0xd5,
  setlocal_2: 0xd6,
  setlocal_3: 0xd7,
  debug: 0xef
};

const AVM2_NAMES = {};
for (const [k, v] of Object.entries(AVM2_OPS)) {
  AVM2_NAMES[v] = k;
}

// --- Binary Serializer & Deserializer for AVM2 ABC Format ---
class ByteWriter {
  constructor(initialCapacity = 4096) {
    this.capacity = initialCapacity;
    this.buffer = new Uint8Array(this.capacity);
    this.length = 0;
  }

  ensureCapacity(extra) {
    if (this.length + extra > this.capacity) {
      this.capacity = Math.max(this.capacity * 2, this.capacity + extra + 1024);
      const newBuf = new Uint8Array(this.capacity);
      newBuf.set(this.buffer.subarray(0, this.length));
      this.buffer = newBuf;
    }
  }

  writeU8(val) {
    this.ensureCapacity(1);
    this.buffer[this.length++] = val & 0xFF;
  }

  writeU16(val) {
    this.ensureCapacity(2);
    this.buffer[this.length++] = val & 0xFF;
    this.buffer[this.length++] = (val >> 8) & 0xFF;
  }

  writeU32(val) {
    this.ensureCapacity(4);
    this.buffer[this.length++] = val & 0xFF;
    this.buffer[this.length++] = (val >> 8) & 0xFF;
    this.buffer[this.length++] = (val >> 16) & 0xFF;
    this.buffer[this.length++] = (val >>> 24) & 0xFF;
  }

  writeS24(val) {
    this.ensureCapacity(3);
    this.buffer[this.length++] = val & 0xFF;
    this.buffer[this.length++] = (val >> 8) & 0xFF;
    this.buffer[this.length++] = (val >> 16) & 0xFF;
  }

  writeU30(val) {
    val = val >>> 0;
    while (val > 0x7F) {
      this.writeU8((val & 0x7F) | 0x80);
      val >>>= 7;
    }
    this.writeU8(val & 0x7F);
  }

  writeDouble(val) {
    this.ensureCapacity(8);
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat64(0, val, true);
    for (let i = 0; i < 8; i++) {
      this.buffer[this.length++] = view.getUint8(i);
    }
  }

  writeBytes(bytes) {
    if (!bytes || bytes.length === 0) return;
    this.ensureCapacity(bytes.length);
    if (bytes instanceof Uint8Array || (typeof Buffer !== 'undefined' && Buffer.isBuffer(bytes))) {
      this.buffer.set(bytes, this.length);
      this.length += bytes.length;
    } else {
      for (let i = 0; i < bytes.length; i++) {
        this.buffer[this.length++] = bytes[i];
      }
    }
  }

  writeUTF(str) {
    let bytes;
    if (typeof Buffer !== 'undefined') {
      bytes = Buffer.from(str, 'utf8');
    } else {
      bytes = new TextEncoder().encode(str);
    }
    this.writeU30(bytes.length);
    this.writeBytes(bytes);
  }

  toBuffer() {
    const slice = this.buffer.subarray(0, this.length);
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(slice.buffer, slice.byteOffset, slice.byteLength);
    }
    return slice;
  }
}

class ByteReader {
  constructor(buffer) {
    if (typeof Buffer !== 'undefined' && Buffer.isBuffer(buffer)) {
      this.bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    } else if (buffer instanceof Uint8Array) {
      this.bytes = buffer;
    } else {
      this.bytes = new Uint8Array(buffer);
    }
    this.pos = 0;
  }

  readU8() {
    return this.bytes[this.pos++];
  }

  readU16() {
    const val = this.bytes[this.pos] | (this.bytes[this.pos + 1] << 8);
    this.pos += 2;
    return val;
  }

  readU32() {
    const val = (this.bytes[this.pos] |
      (this.bytes[this.pos + 1] << 8) |
      (this.bytes[this.pos + 2] << 16) |
      (this.bytes[this.pos + 3] << 24)) >>> 0;
    this.pos += 4;
    return val;
  }

  readS24() {
    let val = this.bytes[this.pos] | (this.bytes[this.pos + 1] << 8) | (this.bytes[this.pos + 2] << 16);
    this.pos += 3;
    if (val & 0x800000) val |= ~0xFFFFFF;
    return val;
  }

  readU30() {
    let val = 0;
    let shift = 0;
    while (true) {
      const b = this.bytes[this.pos++];
      val |= (b & 0x7F) << shift;
      if (!(b & 0x80)) break;
      shift += 7;
    }
    return val >>> 0;
  }

  readDouble() {
    const view = new DataView(this.bytes.buffer, this.bytes.byteOffset + this.pos, 8);
    this.pos += 8;
    return view.getFloat64(0, true);
  }

  readBytes(count) {
    const slice = this.bytes.subarray(this.pos, this.pos + count);
    this.pos += count;
    return slice;
  }

  readUTF(len) {
    const bytes = this.readBytes(len);
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(bytes).toString('utf8');
    }
    return new TextDecoder().decode(bytes);
  }
}

// --- AVM2 ABC Structure Builder ---
class AbcFileBuilder {
  constructor() {
    this.integers = [];
    this.uintegers = [];
    this.doubles = [];
    this.strings = [];
    this.namespaces = [];
    this.nsSets = [];
    this.multinames = [];

    this.methods = [];
    this.metadata = [];
    this.classes = [];
    this.scripts = [];
    this.methodBodies = [];
  }

  addString(str) {
    if (!str && str !== '') return 0;
    const idx = this.strings.indexOf(str);
    if (idx !== -1) return idx + 1;
    this.strings.push(str);
    return this.strings.length;
  }

  addInt(val) {
    val = Math.trunc(val);
    const idx = this.integers.indexOf(val);
    if (idx !== -1) return idx + 1;
    this.integers.push(val);
    return this.integers.length;
  }

  addUint(val) {
    val = (val >>> 0);
    const idx = this.uintegers.indexOf(val);
    if (idx !== -1) return idx + 1;
    this.uintegers.push(val);
    return this.uintegers.length;
  }

  addDouble(val) {
    const idx = this.doubles.indexOf(val);
    if (idx !== -1) return idx + 1;
    this.doubles.push(val);
    return this.doubles.length;
  }

  addNamespace(kind, nameStr) {
    const nameIdx = this.addString(nameStr);
    for (let i = 0; i < this.namespaces.length; i++) {
      if (this.namespaces[i].kind === kind && this.namespaces[i].name === nameIdx) {
        return i + 1;
      }
    }
    this.namespaces.push({ kind, name: nameIdx });
    return this.namespaces.length;
  }

  addNsSet(nsIndices) {
    for (let i = 0; i < this.nsSets.length; i++) {
      const set = this.nsSets[i];
      if (set.length === nsIndices.length && set.every((v, j) => v === nsIndices[j])) {
        return i + 1;
      }
    }
    this.nsSets.push([...nsIndices]);
    return this.nsSets.length;
  }

  addQName(nsIdx, nameStr) {
    const nameIdx = this.addString(nameStr);
    for (let i = 0; i < this.multinames.length; i++) {
      const mn = this.multinames[i];
      if (mn.kind === 0x07 && mn.ns === nsIdx && mn.name === nameIdx) {
        return i + 1;
      }
    }
    this.multinames.push({ kind: 0x07, ns: nsIdx, name: nameIdx });
    return this.multinames.length;
  }

  addMultiname(nsSetIdx, nameStr) {
    const nameIdx = this.addString(nameStr);
    for (let i = 0; i < this.multinames.length; i++) {
      const mn = this.multinames[i];
      if (mn.kind === 0x09 && mn.nsSet === nsSetIdx && mn.name === nameIdx) {
        return i + 1;
      }
    }
    this.multinames.push({ kind: 0x09, nsSet: nsSetIdx, name: nameIdx });
    return this.multinames.length;
  }

  addMultinameL(nsSetIdx) {
    for (let i = 0; i < this.multinames.length; i++) {
      const mn = this.multinames[i];
      if (mn.kind === 0x1B && mn.nsSet === nsSetIdx) return i + 1;
    }
    this.multinames.push({ kind: 0x1B, nsSet: nsSetIdx });
    return this.multinames.length;
  }

  addMethod(name, paramTypes = [], returnType = 0, flags = 0, options = []) {
    const nameIdx = this.addString(name);
    const methodIdx = this.methods.length;
    this.methods.push({
      paramCount: paramTypes.length,
      returnType: returnType,
      paramTypes: paramTypes,
      name: nameIdx,
      flags: flags,
      options: options
    });
    return methodIdx;
  }

  addClass(instanceInfo, classInfo) {
    const classIdx = this.classes.length;
    this.classes.push({
      instance: instanceInfo,
      class: classInfo
    });
    return classIdx;
  }

  addScript(initMethodIdx, traits = []) {
    const scriptIdx = this.scripts.length;
    this.scripts.push({
      init: initMethodIdx,
      traits: traits
    });
    return scriptIdx;
  }

  addMethodBody(methodIdx, maxStack, localCount, initScope, maxScope, codeBytes, exceptions = []) {
    const mbIdx = this.methodBodies.length;
    this.methodBodies.push({
      method: methodIdx,
      maxStack: maxStack,
      localCount: localCount,
      initScopeDepth: initScope,
      maxScopeDepth: maxScope,
      code: codeBytes,
      exceptions,
      traits: []
    });
    return mbIdx;
  }

  toBuffer() {
    const bw = new ByteWriter();
    // minor: 16 (0x10), major: 46 (0x2E)
    bw.writeU16(16);
    bw.writeU16(46);

    // cpool_info
    // integers
    if (this.integers.length === 0) {
      bw.writeU30(0);
    } else {
      bw.writeU30(this.integers.length + 1);
      for (const val of this.integers) {
        bw.writeU30(val);
      }
    }

    // uintegers
    if (this.uintegers.length === 0) {
      bw.writeU30(0);
    } else {
      bw.writeU30(this.uintegers.length + 1);
      for (const val of this.uintegers) {
        bw.writeU30(val);
      }
    }

    // doubles
    if (this.doubles.length === 0) {
      bw.writeU30(0);
    } else {
      bw.writeU30(this.doubles.length + 1);
      for (const val of this.doubles) {
        bw.writeDouble(val);
      }
    }

    // strings
    if (this.strings.length === 0) {
      bw.writeU30(0);
    } else {
      bw.writeU30(this.strings.length + 1);
      for (const str of this.strings) {
        bw.writeUTF(str);
      }
    }

    // namespaces
    if (this.namespaces.length === 0) {
      bw.writeU30(0);
    } else {
      bw.writeU30(this.namespaces.length + 1);
      for (const ns of this.namespaces) {
        bw.writeU8(ns.kind);
        bw.writeU30(ns.name);
      }
    }

    // ns_sets
    if (this.nsSets.length === 0) {
      bw.writeU30(0);
    } else {
      bw.writeU30(this.nsSets.length + 1);
      for (const set of this.nsSets) {
        bw.writeU30(set.length);
        for (const nsIdx of set) {
          bw.writeU30(nsIdx);
        }
      }
    }

    // multinames
    if (this.multinames.length === 0) {
      bw.writeU30(0);
    } else {
      bw.writeU30(this.multinames.length + 1);
      for (const mn of this.multinames) {
        bw.writeU8(mn.kind);
        if (mn.kind === 0x07 || mn.kind === 0x0D) {
          bw.writeU30(mn.ns);
          bw.writeU30(mn.name);
        } else if (mn.kind === 0x09 || mn.kind === 0x0E) {
          bw.writeU30(mn.name);
          bw.writeU30(mn.nsSet);
        } else if (mn.kind === 0x1B || mn.kind === 0x1C) {
          bw.writeU30(mn.nsSet);
        }
      }
    }

    // methods
    bw.writeU30(this.methods.length);
    for (const m of this.methods) {
      bw.writeU30(m.paramCount);
      bw.writeU30(m.returnType);
      for (const pt of m.paramTypes) {
        bw.writeU30(pt);
      }
      bw.writeU30(m.name);
      bw.writeU8(m.flags);
      if (m.flags & 0x08) { // HAS_OPTIONAL: default values for the trailing parameters
        const opts = m.options || [];
        bw.writeU30(opts.length);
        for (const o of opts) {
          bw.writeU30(o.index);
          bw.writeU8(o.kind);
        }
      }
    }

    // metadata
    bw.writeU30(0);

    // classes
    bw.writeU30(this.classes.length);
    // instances
    for (const c of this.classes) {
      const inst = c.instance;
      bw.writeU30(inst.name);
      bw.writeU30(inst.superName);
      bw.writeU8(inst.flags || 0);
      if (inst.flags & 0x08) {
        bw.writeU30(inst.protectedNs || 0);
      }
      bw.writeU30((inst.interfaces || []).length);
      for (const iface of (inst.interfaces || [])) {
        bw.writeU30(iface);
      }
      bw.writeU30(inst.iinit);
      const traits = inst.traits || [];
      bw.writeU30(traits.length);
      for (const t of traits) {
        AbcFileBuilder.writeTrait(bw, t);
      }
    }
    // classes static
    for (const c of this.classes) {
      const cl = c.class;
      bw.writeU30(cl.cinit);
      const traits = cl.traits || [];
      bw.writeU30(traits.length);
      for (const t of traits) {
        AbcFileBuilder.writeTrait(bw, t);
      }
    }

    // scripts
    bw.writeU30(this.scripts.length);
    for (const s of this.scripts) {
      bw.writeU30(s.init);
      const traits = s.traits || [];
      bw.writeU30(traits.length);
      for (const t of traits) {
        AbcFileBuilder.writeTrait(bw, t);
      }
    }

    // method bodies
    bw.writeU30(this.methodBodies.length);
    for (const mb of this.methodBodies) {
      bw.writeU30(mb.method);
      bw.writeU30(mb.maxStack);
      bw.writeU30(mb.localCount);
      bw.writeU30(mb.initScopeDepth);
      bw.writeU30(mb.maxScopeDepth);
      bw.writeU30(mb.code.length);
      bw.writeBytes(mb.code);
      const excs = mb.exceptions || [];
      bw.writeU30(excs.length);
      for (const ex of excs) {
        bw.writeU30(ex.from);
        bw.writeU30(ex.to);
        bw.writeU30(ex.target);
        bw.writeU30(ex.excType || 0);
        bw.writeU30(ex.varName || 0);
      }
      const mbTraits = mb.traits || [];
      bw.writeU30(mbTraits.length);
      for (const t of mbTraits) AbcFileBuilder.writeTrait(bw, t);
    }

    return bw.toBuffer();
  }

  static writeTrait(bw, trait) {
    bw.writeU30(trait.name);
    bw.writeU8(trait.kind);
    const type = trait.kind & 0x0F;
    if (type === 0 || type === 6) { // Slot or Const
      bw.writeU30(trait.slotId || 0);
      bw.writeU30(trait.typeName || 0);
      bw.writeU30(trait.vindex || 0);
      if (trait.vindex) bw.writeU8(trait.vkind || 0);
    } else if (type === 1 || type === 2 || type === 3) { // Method, Getter, Setter
      bw.writeU30(trait.dispId || 0);
      bw.writeU30(trait.method);
    } else if (type === 4) { // Class
      bw.writeU30(trait.slotId || 0);
      bw.writeU30(trait.classi);
    } else if (type === 5) { // Function
      bw.writeU30(trait.slotId || 0);
      bw.writeU30(trait.function);
    }
  }
}

// --- ActionScript 3 Lexer / Tokenizer ---
class As3Tokenizer {
  constructor(source) {
    this.source = source || '';
    this.pos = 0;
    this.line = 1;
    this.column = 1;
  }

  peekChar() {
    return this.pos < this.source.length ? this.source[this.pos] : null;
  }

  nextChar() {
    if (this.pos >= this.source.length) return null;
    const ch = this.source[this.pos++];
    if (ch === '\n') {
      this.line++;
      this.column = 1;
    } else {
      this.column++;
    }
    return ch;
  }

  skipWhitespaceAndComments() {
    while (this.pos < this.source.length) {
      const ch = this.peekChar();
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        this.nextChar();
      } else if (ch === '/' && this.source[this.pos + 1] === '/') {
        // Single-line comment
        while (this.pos < this.source.length && this.peekChar() !== '\n') {
          this.nextChar();
        }
      } else if (ch === '/' && this.source[this.pos + 1] === '*') {
        // Multi-line comment
        const line = this.line, column = this.column;
        this.nextChar();
        this.nextChar();
        let closed = false;
        while (this.pos < this.source.length) {
          if (this.peekChar() === '*' && this.source[this.pos + 1] === '/') {
            this.nextChar();
            this.nextChar();
            closed = true;
            break;
          }
          this.nextChar();
        }
        if (!closed) throw new Error(`Parse error at line ${line}, col ${column}: unterminated comment`);
      } else {
        break;
      }
    }
  }

  isDigit(c) { return c !== null && c !== undefined && c >= '0' && c <= '9'; }
  isHexDigit(c) { return c !== null && c !== undefined && /^[0-9a-fA-F]$/.test(c); }

  tokenize() {
    const tokens = [];
    while (true) {
      this.skipWhitespaceAndComments();
      if (this.pos >= this.source.length) break;

      const line = this.line;
      const column = this.column;
      const ch = this.peekChar();

      // Number literal
      if (this.isDigit(ch) || (ch === '.' && this.isDigit(this.source[this.pos + 1]))) {
        let numStr = '';
        if (ch === '0' && (this.source[this.pos + 1] === 'x' || this.source[this.pos + 1] === 'X')) {
          numStr += this.nextChar() + this.nextChar();
          while (this.isHexDigit(this.peekChar())) numStr += this.nextChar();
        } else {
          while (this.isDigit(this.peekChar())) numStr += this.nextChar();
          if (this.peekChar() === '.' && this.source[this.pos + 1] !== '<') {
            numStr += this.nextChar();
            while (this.isDigit(this.peekChar())) numStr += this.nextChar();
          }
          // Exponent: 1e5, 2.5E-3
          const e = this.peekChar();
          if (e === 'e' || e === 'E') {
            const sign = this.source[this.pos + 1];
            const digitAt = (sign === '+' || sign === '-') ? this.source[this.pos + 2] : sign;
            if (this.isDigit(digitAt)) {
              numStr += this.nextChar();
              if (sign === '+' || sign === '-') numStr += this.nextChar();
              while (this.isDigit(this.peekChar())) numStr += this.nextChar();
            }
          }
        }
        tokens.push({ type: 'NUMBER', value: Number(numStr), raw: numStr, line, column });
        continue;
      }

      // String literal
      if (ch === '"' || ch === "'") {
        const quote = this.nextChar();
        let str = '';
        let closed = false;
        while (this.pos < this.source.length) {
          const c = this.nextChar();
          if (c === quote) { closed = true; break; }
          if (c === '\\') {
            const next = this.nextChar();
            if (next === 'n') str += '\n';
            else if (next === 't') str += '\t';
            else if (next === 'r') str += '\r';
            else if (next === 'b') str += '\b';
            else if (next === 'f') str += '\f';
            else if (next === 'v') str += '\v';
            else if (next === '0') str += '\0';
            else if (next === 'x') {
              const hex = this.source.slice(this.pos, this.pos + 2);
              if (/^[0-9a-fA-F]{2}$/.test(hex)) { str += String.fromCharCode(parseInt(hex, 16)); this.nextChar(); this.nextChar(); }
              else str += 'x';
            } else if (next === 'u') {
              const hex = this.source.slice(this.pos, this.pos + 4);
              if (/^[0-9a-fA-F]{4}$/.test(hex)) { str += String.fromCharCode(parseInt(hex, 16)); for (let k = 0; k < 4; k++) this.nextChar(); }
              else str += 'u';
            } else if (next === '\n') { /* line continuation */ }
            else if (next !== null) str += next;
          } else {
            str += c;
          }
        }
        if (!closed) throw new Error(`Parse error at line ${line}, col ${column}: unterminated string literal`);
        tokens.push({ type: 'STRING', value: str, line, column });
        continue;
      }

      // Identifiers and Keywords
      if (/[a-zA-Z_$]/.test(ch)) {
        let id = '';
        while (this.pos < this.source.length && /[a-zA-Z0-9_$]/.test(this.peekChar())) {
          id += this.nextChar();
        }
        tokens.push({ type: 'IDENT', value: id, line, column });
        continue;
      }

      // Multi-character punctuation / operators (longest match first)
      let matched = null;
      for (const op of As3Tokenizer.OPERATORS) {
        if (this.source.startsWith(op, this.pos)) { matched = op; break; }
      }
      if (matched) {
        for (let k = 0; k < matched.length; k++) this.nextChar();
        tokens.push({ type: 'OP', value: matched, line, column });
        continue;
      }

      // Single-character punctuation / operators
      this.nextChar();
      tokens.push({ type: 'PUNCT', value: ch, line, column });
    }
    tokens.push({ type: 'EOF', value: '', line: this.line, column: this.column });
    return tokens;
  }
}
As3Tokenizer.OPERATORS = [
  '>>>=', '>>>', '===', '!==', '<<=', '>>=', '...',
  '==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '>>', '.<', '::'
];

// --- ActionScript 3 Parser ---
const AS3_MODIFIERS = ['public', 'private', 'protected', 'internal', 'static', 'override', 'final', 'native', 'dynamic'];

class As3Parser {
  constructor(tokens) {
    this.tokens = tokens || [];
    this.idx = 0;
  }

  peek(offset = 0) {
    return this.tokens[this.idx + offset] || { type: 'EOF', value: '' };
  }

  consume() {
    return this.tokens[this.idx++];
  }

  // True when the current token is the given keyword/punctuation (string literals never count)
  is(val, offset = 0) {
    const t = this.peek(offset);
    return t.type !== 'STRING' && t.type !== 'NUMBER' && t.value === val;
  }

  match(val) {
    if (this.is(val)) {
      this.consume();
      return true;
    }
    return false;
  }

  expect(val) {
    const t = this.peek();
    if (!this.is(val)) {
      throw new Error(`Parse error at line ${t.line}, col ${t.column}: expected '${val}', got '${t.value === '' ? 'end of input' : t.value}'`);
    }
    return this.consume();
  }

  // Consume a statement terminator: ';', or nothing before '}' / EOF / a line break
  endStatement() {
    if (this.match(';')) return;
    const t = this.peek();
    const prev = this.tokens[this.idx - 1];
    if (t.type === 'EOF' || this.is('}') || (prev && t.line > prev.line)) return;
    throw new Error(`Parse error at line ${t.line}, col ${t.column}: expected ';', got '${t.value}'`);
  }

  parseProgram() {
    const body = [];
    while (this.peek().type !== 'EOF') {
      const stmt = this.parseStatement();
      if (stmt) body.push(stmt);
    }
    return { type: 'Program', body };
  }

  parseBlockBody() {
    const body = [];
    while (!this.is('}') && this.peek().type !== 'EOF') {
      const s = this.parseStatement();
      if (s) body.push(s);
    }
    this.expect('}');
    return body;
  }

  // Leading modifiers (public static override ...). Only consumed when something declaration-like follows.
  parseModifiers() {
    const mods = [];
    while (this.peek().type === 'IDENT' && AS3_MODIFIERS.includes(this.peek().value)) {
      const nxt = this.peek(1);
      const follows = nxt.type === 'IDENT' && (AS3_MODIFIERS.includes(nxt.value) ||
        ['var', 'const', 'function', 'class', 'interface'].includes(nxt.value));
      if (!follows) break;
      mods.push(this.consume().value);
    }
    return mods;
  }

  parseStatement() {
    while (this.match(';')) {}
    const t = this.peek();
    if (t.type === 'EOF') return null;
    const isKw = (kw) => t.type === 'IDENT' && t.value === kw;

    // package declaration
    if (isKw('package')) {
      this.consume();
      let pkgName = '';
      if (!this.is('{')) {
        pkgName = this.parseQualifiedName();
      }
      this.expect('{');
      const inner = this.parseBlockBody();
      return { type: 'PackageDeclaration', name: pkgName, body: inner };
    }

    // import
    if (isKw('import')) {
      this.consume();
      let name = this.parseQualifiedName();
      if (this.match('.')) {
        if (this.match('*')) name += '.*';
      }
      this.endStatementLoose();
      return { type: 'ImportDeclaration', name };
    }

    const mods = this.parseModifiers();
    const kt = this.peek();
    const isKw2 = (kw) => kt.type === 'IDENT' && kt.value === kw;

    // class / interface declaration
    if (isKw2('class') || isKw2('interface')) {
      const isInterface = this.consume().value === 'interface';
      const className = this.expectIdentifier();
      let superName = isInterface ? null : 'MovieClip';
      let interfaces = [];
      if (this.match('extends')) {
        if (isInterface) {
          interfaces.push(this.parseQualifiedName());
          while (this.match(',')) interfaces.push(this.parseQualifiedName());
        } else {
          superName = this.parseQualifiedName();
        }
      }
      if (this.match('implements')) {
        interfaces.push(this.parseQualifiedName());
        while (this.match(',')) interfaces.push(this.parseQualifiedName());
      }
      this.expect('{');
      const members = this.parseBlockBody();
      return { type: 'ClassDeclaration', name: className, superName, interfaces, members, isInterface, modifiers: mods };
    }

    // var or const (possibly several declarators: var a:int = 1, b:int = 2)
    if (isKw2('var') || isKw2('const')) {
      const isConst = (this.consume().value === 'const');
      const decls = [];
      do {
        decls.push(this.parseDeclarator(isConst, mods, true));
      } while (this.match(','));
      this.endStatementLoose();
      if (decls.length === 1) return decls[0];
      return { type: 'VariableDeclarationList', declarations: decls };
    }

    // function declaration (also getters/setters inside classes)
    if (isKw2('function') && (this.peek(1).type === 'IDENT' || this.is('(', 1) === false)) {
      this.consume();
      let kind = 'method';
      if ((this.peek().value === 'get' || this.peek().value === 'set') && this.peek().type === 'IDENT' &&
          this.peek(1).type === 'IDENT' && !this.is('(', 1)) {
        kind = this.consume().value;
      }
      const name = (this.peek().type === 'IDENT') ? this.consume().value : '';
      const fn = this.parseFunctionRest();
      return { type: 'FunctionDeclaration', name, params: fn.params, returnType: fn.returnType, body: fn.body, kind, isStatic: mods.includes('static'), modifiers: mods };
    }

    if (isKw2('if')) {
      this.consume();
      this.expect('(');
      const test = this.parseExpression();
      this.expect(')');
      const consequent = this.parseStatement();
      let alternate = null;
      if (this.match('else')) {
        alternate = this.parseStatement();
      }
      return { type: 'IfStatement', test, consequent, alternate };
    }

    if (isKw2('while')) {
      this.consume();
      this.expect('(');
      const test = this.parseExpression();
      this.expect(')');
      const body = this.parseStatement();
      return { type: 'WhileStatement', test, body };
    }

    if (isKw2('do')) {
      this.consume();
      const body = this.parseStatement();
      this.expect('while');
      this.expect('(');
      const test = this.parseExpression();
      this.expect(')');
      this.match(';');
      return { type: 'DoWhileStatement', test, body };
    }

    if (isKw2('for')) {
      this.consume();
      const isEach = this.match('each');
      this.expect('(');
      // for (var k in obj) / for (k in obj) / for each (var v in obj)
      const save = this.idx;
      let left = null;
      if (this.is('var') || this.is('const')) {
        this.consume();
        const name = this.expectIdentifier();
        let varType = '*';
        if (this.match(':')) varType = this.parseTypeAnnotation();
        if (this.is('in')) {
          left = { type: 'VariableDeclaration', name, varType, init: null, isConst: false };
        }
      } else if (this.peek().type === 'IDENT' && this.is('in', 1)) {
        left = { type: 'Identifier', name: this.consume().value };
      }
      if (left && this.match('in')) {
        const right = this.parseExpression();
        this.expect(')');
        const body = this.parseStatement();
        return { type: 'ForInStatement', left, right, body, each: isEach };
      }
      this.idx = save;
      if (isEach) throw new Error(`Parse error at line ${this.peek().line}, col ${this.peek().column}: 'for each' requires 'in'`);

      let init = null;
      if (this.is('var') || this.is('const')) {
        init = this.parseStatement(); // consumes its own ';'
      } else if (!this.is(';')) {
        init = { type: 'ExpressionStatement', expression: this.parseExpression() };
        this.expect(';');
      } else {
        this.consume();
      }
      let test = null;
      if (!this.is(';')) test = this.parseExpression();
      this.expect(';');
      let update = null;
      if (!this.is(')')) update = this.parseExpression();
      this.expect(')');
      const body = this.parseStatement();
      return { type: 'ForStatement', init, test, update, body };
    }

    if (isKw2('switch')) {
      this.consume();
      this.expect('(');
      const discriminant = this.parseExpression();
      this.expect(')');
      this.expect('{');
      const cases = [];
      while (!this.is('}') && this.peek().type !== 'EOF') {
        let test = null;
        if (this.match('case')) {
          test = this.parseExpression();
        } else {
          this.expect('default');
        }
        this.expect(':');
        const consequent = [];
        while (!this.is('case') && !this.is('default') && !this.is('}') && this.peek().type !== 'EOF') {
          const s = this.parseStatement();
          if (s) consequent.push(s);
        }
        cases.push({ test, consequent });
      }
      this.expect('}');
      return { type: 'SwitchStatement', discriminant, cases };
    }

    if (isKw2('try')) {
      this.consume();
      this.expect('{');
      const block = this.parseBlockBody();
      let finalizer = null;
      const catches = [];
      while (this.match('catch')) {
        this.expect('(');
        const cparam = this.expectIdentifier();
        let ctype = null;
        if (this.match(':')) ctype = this.parseTypeAnnotation();
        this.expect(')');
        this.expect('{');
        catches.push({ param: cparam, paramType: ctype, body: this.parseBlockBody() });
      }
      if (this.match('finally')) {
        this.expect('{');
        finalizer = this.parseBlockBody();
      }
      if (!catches.length && !finalizer) throw new Error(`Parse error at line ${kt.line}, col ${kt.column}: 'try' needs 'catch' or 'finally'`);
      const handler = catches.length ? catches[0].body : null;
      const param = catches.length ? catches[0].param : null;
      return { type: 'TryStatement', block, catches, param, handler, finalizer };
    }

    if (isKw2('throw')) {
      this.consume();
      const argument = this.parseExpression();
      this.endStatementLoose();
      return { type: 'ThrowStatement', argument };
    }

    if (isKw2('break') || isKw2('continue')) {
      const type = this.consume().value === 'break' ? 'BreakStatement' : 'ContinueStatement';
      this.endStatementLoose();
      return { type };
    }

    if (isKw2('return')) {
      this.consume();
      let argument = null;
      const prev = this.tokens[this.idx - 1];
      if (!this.is(';') && !this.is('}') && this.peek().type !== 'EOF' && this.peek().line === prev.line) {
        argument = this.parseExpression();
      }
      this.endStatementLoose();
      return { type: 'ReturnStatement', argument };
    }

    // Block
    if (this.is('{')) {
      this.consume();
      const stmts = this.parseBlockBody();
      return { type: 'BlockStatement', body: stmts };
    }

    // Expression statement
    const expr = this.parseExpression();
    this.endStatement();
    return { type: 'ExpressionStatement', expression: expr };
  }

  // Like endStatement but never fails: AS3 allows omitting ';' liberally
  endStatementLoose() {
    this.match(';');
  }

  parseDeclarator(isConst, mods, allowInit) {
    const name = this.expectIdentifier();
    let varType = '*';
    if (this.match(':')) {
      varType = this.parseTypeAnnotation();
    }
    let init = null;
    if (allowInit && this.match('=')) {
      init = this.parseAssignment();
    }
    return { type: 'VariableDeclaration', name, varType, init, isConst, isStatic: !!(mods && mods.includes('static')), modifiers: mods || [] };
  }

  parseFunctionRest() {
    this.expect('(');
    const params = [];
    while (!this.is(')') && this.peek().type !== 'EOF') {
      if (this.match('...')) {
        const rn = this.expectIdentifier();
        params.push({ name: rn, type: 'Array', rest: true });
        break;
      }
      const pName = this.expectIdentifier();
      let pType = '*';
      if (this.match(':')) pType = this.parseTypeAnnotation();
      let defaultValue = null;
      if (this.match('=')) defaultValue = this.parseAssignment();
      params.push({ name: pName, type: pType, defaultValue });
      if (!this.match(',')) break;
    }
    this.expect(')');
    let returnType = 'void';
    if (this.match(':')) returnType = this.parseTypeAnnotation();
    let body = null;
    if (this.is('{')) {
      this.consume();
      body = this.parseBlockBody();
    } else {
      this.endStatementLoose(); // interface method / native: no body
    }
    return { params, returnType, body };
  }

  parseQualifiedName() {
    let name = this.expectIdentifier();
    while (this.is('.') && this.peek(1).type === 'IDENT') {
      this.consume();
      name += '.' + this.expectIdentifier();
    }
    return name;
  }

  parseTypeAnnotation() {
    if (this.match('*')) return '*';
    let name = this.parseQualifiedName();
    if (this.match('.<')) {
      name += '.<' + this.parseTypeAnnotation() + '>';
      this.closeAngle();
    }
    return name;
  }

  // Consume one '>' (splitting a '>>' / '>>>' token produced by nested Vector types)
  closeAngle() {
    const t = this.peek();
    if (t.type === 'OP' && (t.value === '>>' || t.value === '>>>')) {
      this.tokens[this.idx] = Object.assign({}, t, { value: t.value.slice(1) });
      return;
    }
    this.expect('>');
  }

  expectIdentifier() {
    const t = this.peek();
    if (t.type !== 'IDENT') {
      throw new Error(`Parse error at line ${t.line}, col ${t.column}: expected identifier, got '${t.value === '' ? 'end of input' : t.value}'`);
    }
    return this.consume().value;
  }

  parseExpression() {
    let expr = this.parseAssignment();
    // Comma operator
    while (this.is(',')) {
      this.consume();
      const right = this.parseAssignment();
      expr = { type: 'SequenceExpression', expressions: [expr, right] };
    }
    return expr;
  }

  parseAssignment() {
    const left = this.parseConditional();
    const t = this.peek();
    if (t.type !== 'STRING' && ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '>>>='].includes(t.value) &&
        (t.type === 'OP' || t.type === 'PUNCT')) {
      if (left.type !== 'Identifier' && left.type !== 'MemberExpression') {
        throw new Error(`Parse error at line ${t.line}, col ${t.column}: invalid assignment target`);
      }
      const op = this.consume().value;
      const right = this.parseAssignment();
      return { type: 'AssignmentExpression', operator: op, left, right };
    }
    return left;
  }

  parseConditional() {
    const test = this.parseBinary(0);
    if (this.is('?')) {
      this.consume();
      const consequent = this.parseAssignment();
      this.expect(':');
      const alternate = this.parseAssignment();
      return { type: 'ConditionalExpression', test, consequent, alternate };
    }
    return test;
  }

  // Binary operator precedence table (higher binds tighter)
  static get PRECEDENCE() {
    return {
      '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5,
      '==': 6, '!=': 6, '===': 6, '!==': 6,
      '<': 7, '<=': 7, '>': 7, '>=': 7, 'is': 7, 'as': 7, 'in': 7, 'instanceof': 7,
      '<<': 8, '>>': 8, '>>>': 8,
      '+': 9, '-': 9,
      '*': 10, '/': 10, '%': 10
    };
  }

  parseBinary(minPrec) {
    let left = this.parseUnary();
    while (true) {
      const t = this.peek();
      if (t.type === 'STRING' || t.type === 'NUMBER') break;
      const prec = As3Parser.PRECEDENCE[t.value];
      // keyword operators must be identifiers; symbolic ones must be OP/PUNCT
      const isWord = /^[a-z]+$/.test(t.value);
      if (prec === undefined || prec < minPrec || (isWord !== (t.type === 'IDENT'))) break;
      this.consume();
      const right = this.parseBinary(prec + 1);
      left = { type: 'BinaryExpression', operator: t.value, left, right };
    }
    return left;
  }

  parseUnary() {
    const t = this.peek();
    if (t.type !== 'STRING' && t.type !== 'NUMBER') {
      if (['!', '-', '+', '~'].includes(t.value) && (t.type === 'PUNCT' || t.type === 'OP')) {
        this.consume();
        return { type: 'UnaryExpression', operator: t.value, argument: this.parseUnary(), prefix: true };
      }
      if ((t.value === '++' || t.value === '--') && t.type === 'OP') {
        this.consume();
        return { type: 'UpdateExpression', operator: t.value, argument: this.parseUnary(), prefix: true };
      }
      if (t.type === 'IDENT' && ['typeof', 'delete', 'void'].includes(t.value)) {
        this.consume();
        return { type: 'UnaryExpression', operator: t.value, argument: this.parseUnary(), prefix: true };
      }
    }
    return this.parsePostfix();
  }

  parseArguments() {
    const args = [];
    while (!this.is(')') && this.peek().type !== 'EOF') {
      args.push(this.parseAssignment());
      if (!this.match(',')) break;
    }
    this.expect(')');
    return args;
  }

  parsePostfix() {
    let expr = this.parsePrimary();
    while (true) {
      if (this.is('.')) {
        this.consume();
        const prop = this.expectIdentifier();
        expr = { type: 'MemberExpression', object: expr, property: { type: 'Identifier', name: prop }, computed: false };
      } else if (this.is('[')) {
        this.consume();
        const prop = this.parseExpression();
        this.expect(']');
        expr = { type: 'MemberExpression', object: expr, property: prop, computed: true };
      } else if (this.is('(')) {
        this.consume();
        const args = this.parseArguments();
        expr = { type: 'CallExpression', callee: expr, arguments: args };
      } else if ((this.is('++') || this.is('--')) && this.peek().line === (this.tokens[this.idx - 1] || {}).line) {
        const op = this.consume().value;
        expr = { type: 'UpdateExpression', operator: op, argument: expr, prefix: false };
      } else {
        break;
      }
    }
    return expr;
  }

  parsePrimary() {
    const t = this.peek();
    if (t.type === 'NUMBER') {
      return { type: 'Literal', value: this.consume().value };
    }
    if (t.type === 'STRING') {
      return { type: 'Literal', value: this.consume().value };
    }
    if (t.type === 'IDENT') {
      if (t.value === 'true' || t.value === 'false') {
        return { type: 'Literal', value: (this.consume().value === 'true') };
      }
      if (t.value === 'null') {
        this.consume();
        return { type: 'Literal', value: null };
      }
      if (t.value === 'undefined') {
        this.consume();
        return { type: 'Identifier', name: 'undefined' };
      }
      if (t.value === 'new') {
        this.consume();
        let callee = this.parseQualifiedName();
        if (this.match('.<')) {
          callee += '.<' + this.parseTypeAnnotation() + '>';
          this.closeAngle();
        }
        let args = [];
        if (this.match('(')) args = this.parseArguments();
        return { type: 'NewExpression', callee: { type: 'Identifier', name: callee }, arguments: args };
      }
      if (t.value === 'function') {
        return this.parseFunctionExpression();
      }
      return { type: 'Identifier', name: this.consume().value };
    }
    if (this.is('(')) {
      this.consume();
      const expr = this.parseExpression();
      this.expect(')');
      return expr;
    }
    if (this.is('[')) {
      this.consume();
      const elements = [];
      while (!this.is(']') && this.peek().type !== 'EOF') {
        elements.push(this.parseAssignment());
        if (!this.match(',')) break;
      }
      this.expect(']');
      return { type: 'ArrayExpression', elements };
    }
    if (this.is('{')) {
      this.consume();
      const properties = [];
      while (!this.is('}') && this.peek().type !== 'EOF') {
        const kt = this.peek();
        if (kt.type !== 'IDENT' && kt.type !== 'STRING' && kt.type !== 'NUMBER') {
          throw new Error(`Parse error at line ${kt.line}, col ${kt.column}: expected property name, got '${kt.value}'`);
        }
        const key = String(this.consume().value);
        this.expect(':');
        const val = this.parseAssignment();
        properties.push({ key, value: val });
        if (!this.match(',')) break;
      }
      this.expect('}');
      return { type: 'ObjectExpression', properties };
    }

    throw new Error(`Unexpected token at line ${t.line}, col ${t.column}: '${t.value === '' ? 'end of input' : t.value}'`);
  }

  parseFunctionExpression() {
    this.expect('function');
    let name = '';
    if (this.peek().type === 'IDENT') {
      name = this.consume().value;
    }
    const fn = this.parseFunctionRest();
    if (!fn.body) throw new Error(`Parse error at line ${this.peek().line}, col ${this.peek().column}: function expression needs a body`);
    return { type: 'FunctionExpression', name, params: fn.params, returnType: fn.returnType, body: fn.body };
  }
}

// --- ActionScript 3 to AVM2 ABC Compiler ---

// Packages of the Flash Player API classes/functions the compiler may reference by simple name
const AS3_FLASH_PACKAGES = {
  DisplayObject: 'flash.display', InteractiveObject: 'flash.display', DisplayObjectContainer: 'flash.display',
  Sprite: 'flash.display', MovieClip: 'flash.display', Shape: 'flash.display', SimpleButton: 'flash.display',
  Stage: 'flash.display', Graphics: 'flash.display', Bitmap: 'flash.display', BitmapData: 'flash.display', Loader: 'flash.display',
  EventDispatcher: 'flash.events', Event: 'flash.events', MouseEvent: 'flash.events', KeyboardEvent: 'flash.events',
  TimerEvent: 'flash.events', IOErrorEvent: 'flash.events',
  Point: 'flash.geom', Rectangle: 'flash.geom', Matrix: 'flash.geom',
  TextField: 'flash.text', TextFormat: 'flash.text',
  ByteArray: 'flash.utils', Timer: 'flash.utils', getTimer: 'flash.utils', setTimeout: 'flash.utils',
  setInterval: 'flash.utils', clearTimeout: 'flash.utils', clearInterval: 'flash.utils', Dictionary: 'flash.utils'
};

// Net effect of each opcode on the operand stack (call-like ops add -argc at emit time)
const AVM2_STACK_DELTA = {
  pushnull: 1, pushundefined: 1, pushbyte: 1, pushshort: 1, pushtrue: 1, pushfalse: 1, pushnan: 1,
  pushstring: 1, pushint: 1, pushuint: 1, pushdouble: 1, dup: 1, getlocal: 1, getlocal_0: 1, getlocal_1: 1,
  getlocal_2: 1, getlocal_3: 1, getlex: 1, getscopeobject: 1, getglobalscope: 1, findpropstrict: 1, findproperty: 1,
  pushnamespace: 1, newactivation: 1, hasnext2: 1, newfunction: 1, applytype: 0, construct: 0,
  newarray: 1, newobject: 1, call: 0, callproperty: 0, callpropvoid: 0, constructprop: 0, callsuper: 0, callsupervoid: 0,
  pop: -1, pushscope: -1, setlocal: -1, setlocal_0: -1, setlocal_1: -1, setlocal_2: -1, setlocal_3: -1,
  throw: -1, iftrue: -1, iffalse: -1, returnvalue: -1, lookupswitch: -1,
  ifeq: -2, ifne: -2, iflt: -2, ifle: -2, ifgt: -2, ifge: -2, ifstricteq: -2, ifstrictne: -2,
  ifnlt: -2, ifnle: -2, ifngt: -2, ifnge: -2,
  initproperty: -2, setproperty: -2, getproperty: 0, deleteproperty: 0,
  add: -1, subtract: -1, multiply: -1, divide: -1, modulo: -1, lshift: -1, rshift: -1, urshift: -1,
  bitand: -1, bitor: -1, bitxor: -1, equals: -1, strictequals: -1, lessthan: -1, lessequals: -1,
  greaterthan: -1, greaterequals: -1, instanceof: -1, istypelate: -1, astypelate: -1, in: -1,
  nextname: -1, nextvalue: -1,
  not: 0, negate: 0, bitnot: 0, increment: 0, decrement: 0, convert_d: 0, convert_i: 0, convert_u: 0, convert_s: 0,
  convert_b: 0, typeof: 0, swap: 0, popscope: 0, newclass: 0, jump: 0, label: 0, returnvoid: 0,
  getsuper: 0, setsuper: -2, inclocal: 0, declocal: 0, kill: 0, getslot: 0, coerce_a: 0, coerce_s: 0, constructsuper: 0
};

// --- Closure analysis: which locals of a function are referenced by functions nested inside it ---
function as3Refs(node, out) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) as3Refs(n, out); return; }
  if (node.type === 'Identifier') { out.add(node.name); return; }
  if (node.type === 'MemberExpression') {
    as3Refs(node.object, out);
    if (node.computed) as3Refs(node.property, out);
    return;
  }
  for (const k of Object.keys(node)) {
    if (k === 'type') continue;
    const v = node[k];
    if (v && typeof v === 'object') as3Refs(v, out);
  }
}

// Names declared directly by a function (parameters, var, local functions, catch parameters)
function as3OwnDecls(params, body) {
  const out = new Set((params || []).map(p => p.name));
  const visit = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) visit(x); return; }
    if (n.type === 'VariableDeclaration' && typeof n.name === 'string') out.add(n.name);
    if (n.type === 'FunctionDeclaration') { out.add(n.name); return; }
    if (n.type === 'FunctionExpression') return;
    if (typeof n.param === 'string') out.add(n.param);
    for (const k of Object.keys(n)) {
      if (k === 'type') continue;
      const v = n[k];
      if (v && typeof v === 'object') visit(v);
    }
  };
  visit(body);
  return out;
}

// Locals of a function that nested functions read or write; these live in an activation object
function as3Captured(params, body) {
  const own = as3OwnDecls(params, body);
  const captured = new Set();
  const visit = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) visit(x); return; }
    if (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression') {
      const refs = new Set();
      as3Refs(n.body, refs);
      const inner = as3OwnDecls(n.params, n.body);
      for (const r of refs) if (!inner.has(r) && own.has(r)) captured.add(r);
      return;
    }
    for (const k of Object.keys(n)) {
      if (k === 'type') continue;
      const v = n[k];
      if (v && typeof v === 'object') visit(v);
    }
  };
  visit(body);
  return captured;
}

class As3CompileError extends Error {}

// Per-method code generation state
class As3FnCtx {
  constructor(compiler, options = {}) {
    this.c = compiler;
    this.code = [];
    this.locals = new Map();
    this.nextLocal = 1; // 0 = this
    this.depth = 0;
    this.maxDepth = 0;
    this.loops = [];    // { breakJumps: [], continueJumps: [], isSwitch }
    this.exceptions = []; // ABC exception table entries
    this.finallyStack = []; // enclosing try/finally frames { finalizer, loopDepth }
    this.outerNames = options.outerNames || null;   // captured variables of enclosing functions (reachable through the scope chain)
    this.outerLocals = options.outerLocals || null; // uncaptured locals of enclosing functions (must never be referenced)
    this.initScope = options.initScope !== undefined ? options.initScope : 3;
    this.scopeDepth = this.initScope;
    this.maxScopeDepth = this.initScope;
    this.actSlot = undefined; // local holding the activation object when locals are captured
    this.actVars = new Set(); // names stored on the activation object
    this.isCtor = !!options.isCtor;
    this.isStatic = !!options.isStatic;
    this.returnsValue = !!options.returnsValue;
  }

  // Emit an opcode with its operands. `extra` adjusts the stack delta for variable-arity ops.
  emit(name, operands = [], extra = 0) {
    const op = AVM2_OPS[name];
    if (op === undefined) throw new As3CompileError(`Unknown AVM2 opcode '${name}'`);
    let delta = AVM2_STACK_DELTA[name];
    if (delta === undefined) throw new As3CompileError(`No stack effect known for opcode '${name}'`);
    this.code.push(op);
    for (const o of operands) o(this.code);
    this.adjust(delta + extra);
    if (name === 'pushscope') {
      this.scopeDepth++;
      if (this.scopeDepth > this.maxScopeDepth) this.maxScopeDepth = this.scopeDepth;
    } else if (name === 'popscope') {
      this.scopeDepth--;
    }
  }

  adjust(delta) {
    this.depth += delta;
    if (this.depth < 0) throw new As3CompileError('Internal compiler error: operand stack underflow');
    if (this.depth > this.maxDepth) this.maxDepth = this.depth;
  }

  static u30(v) { return (code) => writeU30Array(code, v); }
  static u8(v) { return (code) => code.push(v & 0xFF); }

  // Forward jump: returns a handle to patch once the target is known
  jump(name) {
    this.emit(name, [(code) => code.push(0, 0, 0)]);
    return this.code.length - 3;
  }

  patchHere(handle) {
    patchS24(this.code, handle, this.code.length - (handle + 3));
  }

  // Backward jump to a known address
  jumpBack(name, target) {
    this.emit(name, [(code) => code.push(0, 0, 0)]);
    const pos = this.code.length - 3;
    patchS24(this.code, pos, target - (pos + 3));
  }

  allocLocal(name) {
    if (name !== undefined && this.locals.has(name)) return this.locals.get(name);
    const slot = this.nextLocal++;
    if (name !== undefined) this.locals.set(name, slot);
    return slot;
  }

  getLocal(slot) {
    if (slot <= 3) this.emit(`getlocal_${slot}`);
    else this.emit('getlocal', [As3FnCtx.u30(slot)]);
  }

  setLocal(slot) {
    if (slot <= 3) this.emit(`setlocal_${slot}`);
    else this.emit('setlocal', [As3FnCtx.u30(slot)]);
  }
}

class As3Compiler {
  static compile(source, options = {}) {
    const tokens = new As3Tokenizer(source).tokenize();
    const ast = new As3Parser(tokens).parseProgram();
    return new As3Compiler(options).compileProgram(ast);
  }

  constructor(options = {}) {
    this.options = options;
    this.builder = new AbcFileBuilder();
    this.importMap = {};
    this.pkgName = '';
    this.classDecl = null;
    this.classQName = 0;
    this.staticNames = new Set();
    this.publicNs = this.builder.addNamespace(0x16, '');
    this.nsSetPublic = this.builder.addNsSet([this.publicNs]);
  }

  // Resolve a (possibly dotted) type/function name to a QName multiname index
  qnameFor(name) {
    const b = this.builder;
    if (name.indexOf('.') !== -1 && !name.includes('<')) {
      const i = name.lastIndexOf('.');
      return b.addQName(b.addNamespace(0x16, name.slice(0, i)), name.slice(i + 1));
    }
    const pkg = this.importMap[name] || AS3_FLASH_PACKAGES[name] || '';
    return b.addQName(b.addNamespace(0x16, pkg), name);
  }

  // Public property name on an arbitrary object
  propName(name) {
    return this.builder.addQName(this.publicNs, name);
  }

  collect(ast) {
    const statements = [];
    const visit = (nodes, pkg) => {
      for (const node of nodes) {
        if (!node) continue;
        if (node.type === 'PackageDeclaration') {
          visit(node.body, node.name);
        } else if (node.type === 'ImportDeclaration') {
          if (!node.name.endsWith('.*')) {
            const i = node.name.lastIndexOf('.');
            if (i > 0) this.importMap[node.name.slice(i + 1)] = node.name.slice(0, i);
          }
        } else if (node.type === 'ClassDeclaration') {
          if (!node.isInterface && !this.classDecl) {
            this.classDecl = node;
            this.pkgName = pkg || '';
          }
        } else {
          statements.push(node);
        }
      }
    };
    visit(ast.body, '');
    return statements;
  }

  compileProgram(ast) {
    const b = this.builder;
    let statements = this.collect(ast);
    const cd = this.classDecl;

    const className = cd ? cd.name : (this.options.className || 'Main');
    const superName = cd ? (cd.superName || 'MovieClip') : 'MovieClip';
    const members = cd ? cd.members.filter(Boolean) : [];

    // Like the Flash compiler: top-level functions and variables of a frame script belong to the timeline class
    {
      const kept = [];
      const mkThis = (name) => ({ type: 'MemberExpression', object: { type: 'Identifier', name: 'this' }, property: { type: 'Identifier', name }, computed: false });
      const defaultLiteral = (t) => {
        if (t === 'int' || t === 'uint') return { type: 'Literal', value: 0 };
        if (t === 'Boolean') return { type: 'Literal', value: false };
        if (t === 'Number') return { type: 'Identifier', name: 'NaN' };
        return null;
      };
      const memberNames = new Set(members.map(m => m.name));
      for (const st of statements) {
        if (st && st.type === 'FunctionDeclaration' && st.body && !memberNames.has(st.name)) {
          members.push(Object.assign({}, st, { kind: 'method', isStatic: false }));
          memberNames.add(st.name);
        } else if (st && (st.type === 'VariableDeclarationList' || st.type === 'VariableDeclaration')) {
          const decls = st.type === 'VariableDeclarationList' ? st.declarations : [st];
          for (const d of decls) {
            if (!memberNames.has(d.name)) {
              members.push({ type: 'VariableDeclaration', name: d.name, varType: d.varType, init: defaultLiteral(d.varType), isStatic: false, isConst: false });
              memberNames.add(d.name);
            }
            if (d.init) kept.push({ type: 'ExpressionStatement', expression: { type: 'AssignmentExpression', operator: '=', left: mkThis(d.name), right: d.init } });
          }
        } else {
          kept.push(st);
        }
      }
      statements = kept;
    }

    this.classQName = b.addQName(b.addNamespace(0x16, this.pkgName), className);
    const superQName = this.qnameFor(superName);
    this.className = className;

    for (const m of members) {
      if (m.isStatic && (m.type === 'FunctionDeclaration' || m.type === 'VariableDeclaration')) this.staticNames.add(m.name);
    }

    // Reserve method indexes: constructor, static initializer, script initializer
    const iinitIdx = b.addMethod(`${className}`, [], 0, 0);
    const cinitIdx = b.addMethod(`${className}$cinit`, [], 0, 0);
    const scriptInitIdx = b.addMethod('', [], 0, 0);

    const instanceTraits = [];
    const classTraits = [];

    // Constructor
    const ctorDecl = members.find(m => m.type === 'FunctionDeclaration' && m.kind === 'method' && !m.isStatic && m.name === className);

    // Instance & static fields (slot traits) and methods
    const fieldInits = [];
    const staticInits = [];
    for (const m of members) {
      if (m.type === 'VariableDeclaration' || m.type === 'VariableDeclarationList') {
        const decls = m.type === 'VariableDeclarationList' ? m.declarations : [m];
        for (const d of decls) {
          const trait = { name: this.propName(d.name), kind: d.isConst ? 0x06 : 0x00, slotId: 0, typeName: 0, vindex: 0 };
          (d.isStatic ? classTraits : instanceTraits).push(trait);
          if (d.init) (d.isStatic ? staticInits : fieldInits).push(d);
        }
      } else if (m.type === 'FunctionDeclaration' && m !== ctorDecl) {
        if (!m.body) continue;
        const kindBits = m.kind === 'get' ? 0x02 : (m.kind === 'set' ? 0x03 : 0x01);
        const attrs = (m.modifiers && m.modifiers.includes('override') ? 0x20 : 0) | (m.modifiers && m.modifiers.includes('final') ? 0x10 : 0);
        const methodIdx = this.compileMethod(m, { isStatic: m.isStatic });
        (m.isStatic ? classTraits : instanceTraits).push({ name: this.propName(m.name), kind: kindBits | attrs, dispId: 0, method: methodIdx });
      }
    }

    // Frame script statements become a method wired up with addFrameScript, as the Flash compiler does
    let frameMethodIdx = -1;
    if (statements.length > 0) {
      frameMethodIdx = this.compileBody('frame1', [], statements, { frame: true });
      instanceTraits.push({ name: this.propName('frame1'), kind: 0x01, dispId: 0, method: frameMethodIdx });
    }

    // Instance constructor
    {
      const ctx = new As3FnCtx(this, { isCtor: true });
      ctx.emit('getlocal_0');
      ctx.emit('pushscope');
      const params = ctorDecl ? ctorDecl.params : [];
      this.bindParams(ctx, params);
      this.coerceParams(ctx, params);

      let bodyStmts = ctorDecl && ctorDecl.body ? ctorDecl.body : [];
      let superArgs = null;
      if (bodyStmts.length && bodyStmts[0].type === 'ExpressionStatement' &&
          bodyStmts[0].expression.type === 'CallExpression' &&
          bodyStmts[0].expression.callee.type === 'Identifier' && bodyStmts[0].expression.callee.name === 'super') {
        superArgs = bodyStmts[0].expression.arguments;
        bodyStmts = bodyStmts.slice(1);
      }
      this.setupActivation(ctx, params, [bodyStmts, superArgs || []]);
      ctx.emit('getlocal_0');
      for (const a of (superArgs || [])) this.expr(a, ctx, true);
      ctx.emit('constructsuper', [As3FnCtx.u30((superArgs || []).length)], -(superArgs || []).length - 1);

      // Field initializers run before the rest of the constructor body
      for (const d of fieldInits) {
        ctx.emit('getlocal_0');
        this.expr(d.init, ctx, true);
        ctx.emit('initproperty', [As3FnCtx.u30(this.propName(d.name))]);
      }
      if (frameMethodIdx >= 0) {
        ctx.emit('getlocal_0');
        ctx.emit('pushbyte', [As3FnCtx.u8(0)]);
        ctx.emit('getlocal_0');
        ctx.emit('getproperty', [As3FnCtx.u30(this.propName('frame1'))]);
        ctx.emit('callpropvoid', [As3FnCtx.u30(this.propName('addFrameScript')), As3FnCtx.u30(2)], -2 - 1);
      }
      this.stmts(bodyStmts, ctx);
      ctx.emit('returnvoid');
      this.finishMethod(iinitIdx, ctx, 3, Math.max(4, ctx.maxScopeDepth));
      this.applyParams(iinitIdx, params, ctx);
    }

    // Static initializer
    {
      const ctx = new As3FnCtx(this, { isStatic: true });
      ctx.emit('getlocal_0');
      ctx.emit('pushscope');
      for (const d of staticInits) {
        ctx.emit('getlocal_0');
        this.expr(d.init, ctx, true);
        ctx.emit('initproperty', [As3FnCtx.u30(this.propName(d.name))]);
      }
      ctx.emit('returnvoid');
      this.finishMethod(cinitIdx, ctx, 3, 4);
    }

    const classIdx = b.addClass(
      { name: this.classQName, superName: superQName, flags: 0x00, interfaces: [], iinit: iinitIdx, traits: instanceTraits },
      { cinit: cinitIdx, traits: classTraits }
    );
    b.addScript(scriptInitIdx, [{ name: this.classQName, kind: 0x04, slotId: 1, classi: classIdx }]);

    // Script initializer: build the class and publish it on the global object
    {
      const ctx = new As3FnCtx(this, {});
      ctx.emit('getlocal_0');
      ctx.emit('pushscope');
      ctx.emit('getscopeobject', [As3FnCtx.u8(0)]);
      ctx.emit('getlex', [As3FnCtx.u30(superQName)]);
      ctx.emit('pushscope');
      ctx.emit('getlex', [As3FnCtx.u30(superQName)]);
      ctx.emit('newclass', [As3FnCtx.u30(classIdx)]);
      ctx.emit('popscope');
      ctx.emit('initproperty', [As3FnCtx.u30(this.classQName)]);
      ctx.emit('returnvoid');
      this.finishMethod(scriptInitIdx, ctx, 0, 2);
    }

    return b.toBuffer();
  }

  finishMethod(methodIdx, ctx, initScope, maxScope) {
    const mbIdx = this.builder.addMethodBody(methodIdx, ctx.maxDepth + 2, Math.max(ctx.nextLocal, 1), initScope, maxScope, new Uint8Array(ctx.code), ctx.exceptions);
    if (ctx.actVars && ctx.actVars.size) {
      // each captured variable is a slot trait of the activation object created by newactivation
      this.builder.methodBodies[mbIdx].traits = [...ctx.actVars].map(n => ({ name: this.propName(n), kind: 0x00, slotId: 0, typeName: 0, vindex: 0 }));
    }
  }

  // Create the activation object (when nested functions capture locals) and move captured parameters into it
  setupActivation(ctx, params, body) {
    const captured = as3Captured(params, body);
    if (!captured.size) return;
    ctx.actSlot = ctx.allocLocal();
    ctx.emit('newactivation');
    ctx.emit('dup');
    ctx.setLocal(ctx.actSlot);
    ctx.emit('pushscope');
    for (const name of captured) {
      ctx.actVars.add(name);
      const slot = ctx.locals.get(name);
      if (slot !== undefined) {
        ctx.getLocal(ctx.actSlot);
        ctx.getLocal(slot);
        ctx.emit('setproperty', [As3FnCtx.u30(this.propName(name))]);
        ctx.locals.delete(name);
      }
    }
  }

  // The VM empties the scope stack when entering a handler: restore `this` and the activation object
  resetScopes(ctx) {
    ctx.scopeDepth = ctx.initScope;
    ctx.getLocal(0);
    ctx.emit('pushscope');
    if (ctx.actSlot !== undefined) {
      ctx.getLocal(ctx.actSlot);
      ctx.emit('pushscope');
    }
  }

  // Params occupy locals 1..n (a rest parameter takes the next slot)
  bindParams(ctx, params) {
    for (const p of params) ctx.allocLocal(p.name);
  }

  // AS3 coerces arguments to their declared type (a missing int argument becomes 0, not undefined)
  coerceParams(ctx, params) {
    const conv = { int: 'convert_i', uint: 'convert_u', Number: 'convert_d', String: 'coerce_s', Boolean: 'convert_b' };
    for (const p of params) {
      if (p.rest || !p.type || !conv[p.type]) continue;
      const slot = ctx.locals.get(p.name);
      ctx.getLocal(slot);
      ctx.emit(conv[p.type]);
      ctx.setLocal(slot);
    }
  }

  paramFlags(params) {
    let flags = 0;
    if (params.some(p => p.rest)) flags |= 0x04; // NEED_REST
    if (params.some(p => !p.rest && p.defaultValue)) flags |= 0x08; // HAS_OPTIONAL
    return flags;
  }

  applyParams(methodIdx, params, ctx) {
    const m = this.builder.methods[methodIdx];
    const fixed = params.filter(p => !p.rest);
    m.paramCount = fixed.length;
    m.paramTypes = fixed.map(() => 0);
    m.flags = this.paramFlags(params);
    const opts = [];
    let seenOptional = false;
    for (const p of fixed) {
      if (p.defaultValue) {
        seenOptional = true;
        opts.push(this.optionValue(p.defaultValue));
      } else if (seenOptional) {
        throw new As3CompileError(`Parameter '${p.name}' without a default value follows an optional parameter`);
      }
    }
    m.options = opts;
    if (ctx && ctx.actSlot !== undefined) m.flags |= 0x02; // NEED_ACTIVATION
  }

  // Constant default value -> ABC option_detail { index, kind }
  optionValue(node) {
    const b = this.builder;
    let n = node;
    let sign = 1;
    if (n.type === 'UnaryExpression' && n.operator === '-' && n.argument.type === 'Literal' && typeof n.argument.value === 'number') {
      sign = -1; n = n.argument;
    }
    if (n.type === 'Literal') {
      const v = n.value;
      if (typeof v === 'number') {
        const val = sign * v;
        if (Number.isInteger(val) && val >= -2147483648 && val <= 2147483647) return { index: b.addInt(val), kind: 0x03 };
        return { index: b.addDouble(val), kind: 0x06 };
      }
      if (typeof v === 'string') return { index: b.addString(v), kind: 0x01 };
      if (v === true) return { index: 0, kind: 0x0B };
      if (v === false) return { index: 0, kind: 0x0A };
      if (v === null) return { index: 0, kind: 0x0C };
    }
    if (n.type === 'Identifier' && n.name === 'undefined') return { index: 0, kind: 0x00 };
    throw new As3CompileError('Default parameter values must be constants');
  }

  compileMethod(fn, opts = {}) {
    return this.compileBody(fn.name, fn.params, fn.body, Object.assign({ returnsValue: fn.returnType !== 'void' }, opts));
  }

  compileBody(name, params, body, opts = {}) {
    const b = this.builder;
    const idx = b.addMethod(name, [], 0, 0);
    const initScope = opts.initScope !== undefined ? opts.initScope : 3;
    const ctx = new As3FnCtx(this, Object.assign({}, opts, { initScope }));
    ctx.emit('getlocal_0');
    ctx.emit('pushscope');
    this.bindParams(ctx, params);
    this.coerceParams(ctx, params);
    this.setupActivation(ctx, params, body);
    // Rest parameter value is delivered in the slot after the fixed params
    this.stmts(body, ctx);
    ctx.emit('returnvoid');
    this.finishMethod(idx, ctx, initScope, ctx.maxScopeDepth);
    this.applyParams(idx, params, ctx);
    return idx;
  }

  // --- statements ---
  stmts(list, ctx) {
    for (const s of list) {
      if (!s) continue;
      const base = ctx.depth;
      this.stmt(s, ctx);
      if (ctx.depth !== base) {
        throw new As3CompileError(`Internal compiler error: unbalanced stack after ${s.type} (${ctx.depth - base})`);
      }
    }
  }

  // Push the class object for a (possibly parameterized) type name, e.g. Vector.<int>
  pushTypeValue(ctx, name) {
    if (name === '*') { ctx.emit('pushnull'); return; }
    if (name.startsWith('Vector.<') && name.endsWith('>')) {
      const b = this.builder;
      ctx.emit('getlex', [As3FnCtx.u30(b.addQName(b.addNamespace(0x16, '__AS3__.vec'), 'Vector'))]);
      this.pushTypeValue(ctx, name.slice('Vector.<'.length, -1));
      ctx.emit('applytype', [As3FnCtx.u30(1)], -1);
      return;
    }
    ctx.emit('getlex', [As3FnCtx.u30(this.qnameFor(name))]);
  }

  // newfunction for a nested function / function expression. Enclosing locals it references live in the
  // enclosing method's activation object, which sits on the scope chain the closure inherits.
  emitFunctionValue(fn, ctx) {
    const outer = new Set([...(ctx.outerNames || []), ...ctx.actVars]);
    const outerLocals = new Set([...(ctx.outerLocals || []), ...ctx.locals.keys()]);
    // newfunction captures the scope stack as it is now (class scope, `this` and the activation object)
    const idx = this.compileBody(fn.name || '', fn.params, fn.body, { returnsValue: fn.returnType !== 'void', outerNames: outer, outerLocals, closure: true, initScope: ctx.scopeDepth });
    ctx.emit('newfunction', [As3FnCtx.u30(idx)]);
  }

  // Emit the finalizers of every enclosing try/finally entered inside loop `targetLoopIdx`
  // (-1 = leaving the whole function). Each finalizer is emitted with its own frame popped.
  inlineFinalizers(ctx, targetLoopIdx) {
    const saved = ctx.finallyStack.slice();
    for (let i = saved.length - 1; i >= 0; i--) {
      if (saved[i].loopDepth <= targetLoopIdx) break;
      ctx.finallyStack = saved.slice(0, i);
      this.stmts(saved[i].finalizer, ctx);
    }
    ctx.finallyStack = saved;
  }

  // try/catch/finally lowered to the ABC exception table; finally bodies are inlined on every exit path.
  compileTry(s, ctx) {
    const base = ctx.depth;
    const savedScope = ctx.scopeDepth;
    const catches = s.catches || [];
    const frame = s.finalizer ? { finalizer: s.finalizer, loopDepth: ctx.loops.length } : null;
    const endJumps = [];
    const protectedRanges = [];
    const b = this.builder;

    const tryStart = ctx.code.length;
    if (frame) ctx.finallyStack.push(frame);
    this.stmts(s.block, ctx);
    const tryEnd = ctx.code.length;
    protectedRanges.push([tryStart, tryEnd]);
    if (frame) ctx.finallyStack.pop();
    if (frame) this.stmts(s.finalizer, ctx);
    endJumps.push(ctx.jump('jump'));

    // typed catch clauses
    for (const c of catches) {
      const target = ctx.code.length;
      const typeName = c.paramType && c.paramType !== '*' && c.paramType !== 'Object' ? c.paramType : null;
      ctx.exceptions.push({
        from: tryStart, to: tryEnd, target,
        excType: typeName ? this.qnameFor(typeName) : 0,
        varName: this.propName(c.param)
      });
      ctx.depth = base + 1; // the thrown value is pushed by the VM
      if (ctx.depth > ctx.maxDepth) ctx.maxDepth = ctx.depth;
      this.resetScopes(ctx);
      if (ctx.actVars.has(c.param)) this.assignFromStack({ type: 'Identifier', name: c.param }, ctx);
      else ctx.setLocal(ctx.allocLocal(c.param));
      if (frame) ctx.finallyStack.push(frame);
      const hStart = ctx.code.length;
      this.stmts(c.body, ctx);
      protectedRanges.push([hStart, ctx.code.length]);
      if (frame) ctx.finallyStack.pop();
      if (frame) this.stmts(s.finalizer, ctx);
      endJumps.push(ctx.jump('jump'));
    }

    // catch-all that runs the finalizer and rethrows
    if (frame) {
      const target = ctx.code.length;
      for (const [from, to] of protectedRanges) {
        if (to > from) ctx.exceptions.push({ from, to, target, excType: 0, varName: this.propName('$finallyEx') });
      }
      ctx.depth = base + 1;
      if (ctx.depth > ctx.maxDepth) ctx.maxDepth = ctx.depth;
      this.resetScopes(ctx);
      const tmp = ctx.allocLocal();
      ctx.setLocal(tmp);
      this.stmts(s.finalizer, ctx);
      ctx.getLocal(tmp);
      ctx.emit('throw');
    }
    ctx.depth = base;
    ctx.scopeDepth = savedScope;
    endJumps.forEach(h => ctx.patchHere(h));
    void b;
  }

  defaultValue(ctx, type) {
    if (type === 'int' || type === 'uint') ctx.emit('pushbyte', [As3FnCtx.u8(0)]);
    else if (type === 'Number') ctx.emit('pushnan');
    else if (type === 'Boolean') ctx.emit('pushfalse');
    else if (type === '*') ctx.emit('pushundefined');
    else ctx.emit('pushnull');
  }

  stmt(s, ctx) {
    switch (s.type) {
      case 'ExpressionStatement':
        this.expr(s.expression, ctx, false);
        break;
      case 'VariableDeclarationList':
        for (const d of s.declarations) this.stmt(d, ctx);
        break;
      case 'VariableDeclaration': {
        if (ctx.actVars.has(s.name)) {
          ctx.getLocal(ctx.actSlot);
          if (s.init) this.expr(s.init, ctx, true);
          else this.defaultValue(ctx, s.varType);
          ctx.emit('setproperty', [As3FnCtx.u30(this.propName(s.name))]);
          break;
        }
        const slot = ctx.allocLocal(s.name);
        if (s.init) this.expr(s.init, ctx, true);
        else this.defaultValue(ctx, s.varType);
        ctx.setLocal(slot);
        break;
      }
      case 'BlockStatement':
        this.stmts(s.body, ctx);
        break;
      case 'IfStatement': {
        this.expr(s.test, ctx, true);
        const toElse = ctx.jump('iffalse');
        this.stmt(s.consequent, ctx);
        if (s.alternate) {
          const toEnd = ctx.jump('jump');
          ctx.patchHere(toElse);
          this.stmt(s.alternate, ctx);
          ctx.patchHere(toEnd);
        } else {
          ctx.patchHere(toElse);
        }
        break;
      }
      case 'WhileStatement': {
        const loop = { breakJumps: [], continueJumps: [] };
        const toCond = ctx.jump('jump');
        const bodyStart = ctx.code.length;
        ctx.emit('label');
        ctx.loops.push(loop);
        this.stmt(s.body, ctx);
        ctx.loops.pop();
        ctx.patchHere(toCond);
        loop.continueJumps.forEach(h => ctx.patchHere(h));
        this.expr(s.test, ctx, true);
        ctx.jumpBack('iftrue', bodyStart);
        loop.breakJumps.forEach(h => ctx.patchHere(h));
        break;
      }
      case 'DoWhileStatement': {
        const loop = { breakJumps: [], continueJumps: [] };
        const bodyStart = ctx.code.length;
        ctx.emit('label');
        ctx.loops.push(loop);
        this.stmt(s.body, ctx);
        ctx.loops.pop();
        loop.continueJumps.forEach(h => ctx.patchHere(h));
        this.expr(s.test, ctx, true);
        ctx.jumpBack('iftrue', bodyStart);
        loop.breakJumps.forEach(h => ctx.patchHere(h));
        break;
      }
      case 'ForStatement': {
        if (s.init) this.stmt(s.init, ctx);
        const loop = { breakJumps: [], continueJumps: [] };
        const toCond = ctx.jump('jump');
        const bodyStart = ctx.code.length;
        ctx.emit('label');
        ctx.loops.push(loop);
        this.stmt(s.body, ctx);
        ctx.loops.pop();
        loop.continueJumps.forEach(h => ctx.patchHere(h));
        if (s.update) this.expr(s.update, ctx, false);
        ctx.patchHere(toCond);
        if (s.test) {
          this.expr(s.test, ctx, true);
          ctx.jumpBack('iftrue', bodyStart);
        } else {
          ctx.jumpBack('jump', bodyStart);
        }
        loop.breakJumps.forEach(h => ctx.patchHere(h));
        break;
      }
      case 'ForInStatement': {
        const objSlot = ctx.allocLocal();
        const idxSlot = ctx.allocLocal();
        this.expr(s.right, ctx, true);
        ctx.setLocal(objSlot);
        ctx.emit('pushbyte', [As3FnCtx.u8(0)]);
        ctx.setLocal(idxSlot);
        const loop = { breakJumps: [], continueJumps: [] };
        const toCond = ctx.jump('jump');
        const bodyStart = ctx.code.length;
        ctx.emit('label');
        ctx.getLocal(objSlot);
        ctx.getLocal(idxSlot);
        ctx.emit(s.each ? 'nextvalue' : 'nextname');
        if (s.left.type === 'VariableDeclaration') {
          if (!ctx.actVars.has(s.left.name)) ctx.allocLocal(s.left.name);
          this.assignFromStack({ type: 'Identifier', name: s.left.name }, ctx);
        } else {
          this.assignFromStack(s.left, ctx);
        }
        ctx.loops.push(loop);
        this.stmt(s.body, ctx);
        ctx.loops.pop();
        ctx.patchHere(toCond);
        loop.continueJumps.forEach(h => ctx.patchHere(h));
        ctx.emit('hasnext2', [As3FnCtx.u30(objSlot), As3FnCtx.u30(idxSlot)]);
        ctx.jumpBack('iftrue', bodyStart);
        loop.breakJumps.forEach(h => ctx.patchHere(h));
        break;
      }
      case 'SwitchStatement': {
        const tmp = ctx.allocLocal();
        this.expr(s.discriminant, ctx, true);
        ctx.setLocal(tmp);
        const loop = { breakJumps: [], continueJumps: null, isSwitch: true };
        const caseJumps = [];
        let defaultIdx = -1;
        s.cases.forEach((c, i) => {
          if (c.test === null) { defaultIdx = i; caseJumps.push(null); return; }
          ctx.getLocal(tmp);
          this.expr(c.test, ctx, true);
          caseJumps.push(ctx.jump('ifstricteq'));
        });
        const toDefault = ctx.jump('jump');
        ctx.loops.push(loop);
        s.cases.forEach((c, i) => {
          if (caseJumps[i] !== null) ctx.patchHere(caseJumps[i]);
          else ctx.patchHere(toDefault);
          this.stmts(c.consequent, ctx);
        });
        ctx.loops.pop();
        if (defaultIdx === -1) ctx.patchHere(toDefault);
        loop.breakJumps.forEach(h => ctx.patchHere(h));
        break;
      }
      case 'BreakStatement': {
        if (!ctx.loops.length) throw new As3CompileError("'break' outside of a loop or switch");
        this.inlineFinalizers(ctx, ctx.loops.length - 1);
        ctx.loops[ctx.loops.length - 1].breakJumps.push(ctx.jump('jump'));
        break;
      }
      case 'ContinueStatement': {
        let target = null, targetIdx = -1;
        for (let i = ctx.loops.length - 1; i >= 0; i--) {
          if (!ctx.loops[i].isSwitch) { target = ctx.loops[i]; targetIdx = i; break; }
        }
        if (!target) throw new As3CompileError("'continue' outside of a loop");
        this.inlineFinalizers(ctx, targetIdx);
        target.continueJumps.push(ctx.jump('jump'));
        break;
      }
      case 'ReturnStatement':
        if (s.argument) {
          this.expr(s.argument, ctx, true);
          if (ctx.finallyStack.length) {
            const tmp = ctx.allocLocal();
            ctx.setLocal(tmp);
            this.inlineFinalizers(ctx, -1);
            ctx.getLocal(tmp);
          }
          ctx.emit('returnvalue');
        } else {
          this.inlineFinalizers(ctx, -1);
          ctx.emit('returnvoid');
        }
        break;
      case 'ThrowStatement':
        this.expr(s.argument, ctx, true);
        ctx.emit('throw');
        break;
      case 'FunctionDeclaration': {
        // Local function: stored in a local variable (or on the activation object when others capture it)
        if (ctx.actVars.has(s.name)) {
          ctx.getLocal(ctx.actSlot);
          this.emitFunctionValue(s, ctx);
          ctx.emit('setproperty', [As3FnCtx.u30(this.propName(s.name))]);
          break;
        }
        const slot = ctx.allocLocal(s.name);
        this.emitFunctionValue(s, ctx);
        ctx.setLocal(slot);
        break;
      }
      case 'TryStatement':
        this.compileTry(s, ctx);
        break;
      case 'ClassDeclaration':
      case 'ImportDeclaration':
      case 'PackageDeclaration':
        break;
      default:
        throw new As3CompileError(`Unsupported statement type '${s.type}'`);
    }
  }

  // --- expressions ---
  pushNumber(ctx, v) {
    const b = this.builder;
    if (Number.isNaN(v)) { ctx.emit('pushnan'); return; }
    if (Number.isInteger(v) && !Object.is(v, -0)) {
      if (v >= -128 && v <= 127) ctx.emit('pushbyte', [As3FnCtx.u8(v)]);
      else if (v >= -32768 && v <= 32767) ctx.emit('pushshort', [As3FnCtx.u30(v & 0xFFFF)]);
      else if (v >= -2147483648 && v <= 2147483647) ctx.emit('pushint', [As3FnCtx.u30(b.addInt(v))]);
      else if (v >= 0 && v <= 4294967295) ctx.emit('pushuint', [As3FnCtx.u30(b.addUint(v))]);
      else ctx.emit('pushdouble', [As3FnCtx.u30(b.addDouble(v))]);
    } else {
      ctx.emit('pushdouble', [As3FnCtx.u30(b.addDouble(v))]);
    }
  }

  runtimeKey(ctx, prop) {
    // computed member: push the key, access through a runtime-name multiname
    this.expr(prop, ctx, true);
    return this.builder.addMultinameL(this.nsSetPublic);
  }

  // Describe an assignable target. emitObj() pushes the object (and key, for computed members).
  target(node, ctx) {
    if (node.type === 'Identifier') {
      const slot = ctx.locals.get(node.name);
      if (slot !== undefined) return { kind: 'local', slot };
      if (ctx.actVars.has(node.name)) {
        return { kind: 'prop', computed: false, mn: this.propName(node.name), pushObj: () => ctx.getLocal(ctx.actSlot) };
      }
      if (ctx.outerNames && ctx.outerNames.has(node.name)) {
        const omn = this.propName(node.name);
        return { kind: 'prop', computed: false, mn: omn, pushObj: () => ctx.emit('findproperty', [As3FnCtx.u30(omn)]) };
      }
      if (this.staticNames.has(node.name)) {
        return { kind: 'prop', computed: false, mn: this.propName(node.name), pushObj: () => ctx.emit('getlex', [As3FnCtx.u30(this.classQName)]) };
      }
      const mn = this.qnameFor(node.name);
      return { kind: 'prop', computed: false, mn, pushObj: () => ctx.emit('findproperty', [As3FnCtx.u30(mn)]) };
    }
    if (node.type === 'MemberExpression') {
      if (node.object.type === 'Identifier' && node.object.name === 'super' && !node.computed) {
        // super.prop reads/writes the superclass's property on `this`
        return { kind: 'prop', computed: false, mn: this.propName(node.property.name), pushObj: () => ctx.getLocal(0), get: 'getsuper', set: 'setsuper' };
      }
      if (node.computed) {
        return { kind: 'prop', computed: true, mn: this.builder.addMultinameL(this.nsSetPublic),
          pushObj: () => { this.expr(node.object, ctx, true); }, pushKey: () => this.expr(node.property, ctx, true) };
      }
      return { kind: 'prop', computed: false, mn: this.propName(node.property.name), pushObj: () => this.expr(node.object, ctx, true) };
    }
    throw new As3CompileError(`Invalid assignment target '${node.type}'`);
  }

  // Store the value on top of the stack into the given target
  assignFromStack(node, ctx) {
    const t = this.target(node, ctx);
    if (t.kind === 'local') { ctx.setLocal(t.slot); return; }
    const tmp = ctx.allocLocal();
    ctx.setLocal(tmp);
    t.pushObj();
    if (t.computed) t.pushKey();
    ctx.getLocal(tmp);
    ctx.emit(t.set || 'setproperty', [As3FnCtx.u30(t.mn)], t.computed ? -1 : 0);
  }

  binaryOp(ctx, op) {
    const simple = {
      '+': 'add', '-': 'subtract', '*': 'multiply', '/': 'divide', '%': 'modulo',
      '<<': 'lshift', '>>': 'rshift', '>>>': 'urshift', '&': 'bitand', '|': 'bitor', '^': 'bitxor',
      '==': 'equals', '===': 'strictequals', '<': 'lessthan', '<=': 'lessequals', '>': 'greaterthan', '>=': 'greaterequals',
      'is': 'istypelate', 'as': 'astypelate', 'in': 'in', 'instanceof': 'instanceof'
    };
    if (op === '!=') { ctx.emit('equals'); ctx.emit('not'); return; }
    if (op === '!==') { ctx.emit('strictequals'); ctx.emit('not'); return; }
    if (!simple[op]) throw new As3CompileError(`Unsupported operator '${op}'`);
    ctx.emit(simple[op]);
  }

  expr(e, ctx, want) {
    const start = ctx.depth;
    this.exprInner(e, ctx, want);
    const expected = start + (want ? 1 : 0);
    if (ctx.depth !== expected) {
      throw new As3CompileError(`Internal compiler error: ${e.type} left ${ctx.depth - start} value(s) on the stack, expected ${want ? 1 : 0}`);
    }
  }

  // Leaves exactly one value when `want`, none otherwise
  exprInner(e, ctx, want) {
    switch (e.type) {
      case 'Literal': {
        if (!want) return;
        const v = e.value;
        if (typeof v === 'number') this.pushNumber(ctx, v);
        else if (typeof v === 'string') ctx.emit('pushstring', [As3FnCtx.u30(this.builder.addString(v))]);
        else if (v === true) ctx.emit('pushtrue');
        else if (v === false) ctx.emit('pushfalse');
        else ctx.emit('pushnull');
        return;
      }
      case 'FunctionExpression':
        if (want) this.emitFunctionValue(e, ctx);
        return;
      case 'Identifier': {
        if (!want) return;
        if (e.name === 'this') { ctx.getLocal(0); return; }
        if (e.name === 'undefined') { ctx.emit('pushundefined'); return; }
        if (e.name === 'NaN') { ctx.emit('pushnan'); return; }
        if (e.name === 'Infinity') { ctx.emit('pushdouble', [As3FnCtx.u30(this.builder.addDouble(Infinity))]); return; }
        const slot = ctx.locals.get(e.name);
        if (slot !== undefined) { ctx.getLocal(slot); return; }
        if (ctx.actVars.has(e.name)) {
          ctx.getLocal(ctx.actSlot);
          ctx.emit('getproperty', [As3FnCtx.u30(this.propName(e.name))]);
          return;
        }
        if (ctx.outerNames && ctx.outerNames.has(e.name)) {
          ctx.emit('getlex', [As3FnCtx.u30(this.propName(e.name))]);
          return;
        }
        if (ctx.outerLocals && ctx.outerLocals.has(e.name)) {
          throw new As3CompileError(`Internal compiler error: enclosing local '${e.name}' was referenced by a nested function but not captured`);
        }
        if (this.staticNames.has(e.name)) {
          ctx.emit('getlex', [As3FnCtx.u30(this.classQName)]);
          ctx.emit('getproperty', [As3FnCtx.u30(this.propName(e.name))]);
          return;
        }
        ctx.emit('getlex', [As3FnCtx.u30(this.qnameFor(e.name))]);
        return;
      }
      case 'MemberExpression': {
        if (!want) { this.expr(e.object, ctx, false); if (e.computed) this.expr(e.property, ctx, false); return; }
        if (e.object.type === 'Identifier' && e.object.name === 'super') {
          if (e.computed) throw new As3CompileError("Computed property access through 'super' is not valid ActionScript");
          ctx.getLocal(0);
          ctx.emit('getsuper', [As3FnCtx.u30(this.propName(e.property.name))]);
          return;
        }
        this.expr(e.object, ctx, true);
        if (e.computed) {
          const mn = this.runtimeKey(ctx, e.property);
          ctx.emit('getproperty', [As3FnCtx.u30(mn)], -1);
        } else {
          ctx.emit('getproperty', [As3FnCtx.u30(this.propName(e.property.name))]);
        }
        return;
      }
      case 'CallExpression':
        this.call(e, ctx, want);
        return;
      case 'NewExpression': {
        const name = e.callee.name;
        if (name.startsWith('Vector.<')) {
          // new Vector.<T>(len, fixed): getlex Vector, getlex T, applytype 1, args, construct
          this.pushTypeValue(ctx, name);
          for (const a of e.arguments) this.expr(a, ctx, true);
          ctx.emit('construct', [As3FnCtx.u30(e.arguments.length)], -e.arguments.length);
          if (!want) ctx.emit('pop');
          return;
        }
        if (name.includes('<')) throw new As3CompileError(`Typed collections ('${name}') are not supported by the AVM2 backend`);
        const mn = this.qnameFor(name);
        ctx.emit('findpropstrict', [As3FnCtx.u30(mn)]);
        for (const a of e.arguments) this.expr(a, ctx, true);
        ctx.emit('constructprop', [As3FnCtx.u30(mn), As3FnCtx.u30(e.arguments.length)], -e.arguments.length);
        if (!want) ctx.emit('pop');
        return;
      }
      case 'ArrayExpression': {
        for (const el of e.elements) this.expr(el, ctx, true);
        ctx.emit('newarray', [As3FnCtx.u30(e.elements.length)], -e.elements.length); // pops argc values, pushes the array
        if (!want) ctx.emit('pop');
        return;
      }
      case 'ObjectExpression': {
        for (const p of e.properties) {
          ctx.emit('pushstring', [As3FnCtx.u30(this.builder.addString(p.key))]);
          this.expr(p.value, ctx, true);
        }
        ctx.emit('newobject', [As3FnCtx.u30(e.properties.length)], -2 * e.properties.length);
        if (!want) ctx.emit('pop');
        return;
      }
      case 'SequenceExpression': {
        e.expressions.forEach((x, i) => this.expr(x, ctx, want && i === e.expressions.length - 1));
        return;
      }
      case 'ConditionalExpression': {
        this.expr(e.test, ctx, true);
        const toElse = ctx.jump('iffalse');
        this.expr(e.consequent, ctx, want);
        const toEnd = ctx.jump('jump');
        ctx.patchHere(toElse);
        if (want) ctx.adjust(-1); // the else branch produces its own value on the same stack slot
        this.expr(e.alternate, ctx, want);
        ctx.patchHere(toEnd);
        return;
      }
      case 'UnaryExpression': {
        const op = e.operator;
        if (op === 'delete') {
          const a = e.argument;
          if (a.type === 'MemberExpression') {
            this.expr(a.object, ctx, true);
            if (a.computed) {
              const mn = this.runtimeKey(ctx, a.property);
              ctx.emit('deleteproperty', [As3FnCtx.u30(mn)], -1);
            } else {
              ctx.emit('deleteproperty', [As3FnCtx.u30(this.propName(a.property.name))]);
            }
          } else {
            ctx.emit('pushtrue');
          }
          if (!want) ctx.emit('pop');
          return;
        }
        if (op === 'void') {
          this.expr(e.argument, ctx, false);
          if (want) ctx.emit('pushundefined');
          return;
        }
        this.expr(e.argument, ctx, true);
        if (op === '!') ctx.emit('not');
        else if (op === '-') ctx.emit('negate');
        else if (op === '+') ctx.emit('convert_d');
        else if (op === '~') ctx.emit('bitnot');
        else if (op === 'typeof') ctx.emit('typeof');
        else throw new As3CompileError(`Unsupported unary operator '${op}'`);
        if (!want) ctx.emit('pop');
        return;
      }
      case 'UpdateExpression':
        this.update(e, ctx, want);
        return;
      case 'BinaryExpression': {
        if (e.operator === '&&' || e.operator === '||') {
          this.expr(e.left, ctx, true);
          if (!want) {
            const skip = ctx.jump(e.operator === '&&' ? 'iffalse' : 'iftrue');
            this.expr(e.right, ctx, false);
            ctx.patchHere(skip);
            return;
          }
          ctx.emit('dup');
          const toEnd = ctx.jump(e.operator === '&&' ? 'iffalse' : 'iftrue');
          ctx.emit('pop');
          this.expr(e.right, ctx, true);
          ctx.patchHere(toEnd);
          return;
        }
        this.expr(e.left, ctx, true);
        this.expr(e.right, ctx, true);
        this.binaryOp(ctx, e.operator);
        if (!want) ctx.emit('pop');
        return;
      }
      case 'AssignmentExpression':
        this.assign(e, ctx, want);
        return;
      default:
        throw new As3CompileError(`Unsupported expression type '${e.type}'`);
    }
  }

  call(e, ctx, want) {
    const argc = e.arguments.length;
    const callee = e.callee;
    const finish = (voidOp, valueOp, mn, depthExtra) => {
      // object (and nothing else) is on the stack, followed by the arguments
      for (const a of e.arguments) this.expr(a, ctx, true);
      if (want) ctx.emit(valueOp, [As3FnCtx.u30(mn), As3FnCtx.u30(argc)], -argc);
      else ctx.emit(voidOp, [As3FnCtx.u30(mn), As3FnCtx.u30(argc)], -argc - 1);
    };

    if (callee.type === 'Identifier') {
      if (callee.name === 'super') throw new As3CompileError("'super(...)' is only allowed as the first statement of a constructor");
      const slot = ctx.locals.get(callee.name);
      if (slot !== undefined) {
        // calling a function stored in a local: function, receiver, args
        ctx.getLocal(slot);
        ctx.emit('pushnull');
        for (const a of e.arguments) this.expr(a, ctx, true);
        ctx.emit('call', [As3FnCtx.u30(argc)], -argc - 1);
        if (!want) ctx.emit('pop');
        return;
      }
      if (ctx.actVars.has(callee.name) || (ctx.outerNames && ctx.outerNames.has(callee.name))) {
        // function value held in a captured variable
        if (ctx.actVars.has(callee.name)) {
          ctx.getLocal(ctx.actSlot);
          ctx.emit('getproperty', [As3FnCtx.u30(this.propName(callee.name))]);
        } else {
          ctx.emit('getlex', [As3FnCtx.u30(this.propName(callee.name))]);
        }
        ctx.emit('pushnull');
        for (const a of e.arguments) this.expr(a, ctx, true);
        ctx.emit('call', [As3FnCtx.u30(argc)], -argc - 1);
        if (!want) ctx.emit('pop');
        return;
      }
      if (this.staticNames.has(callee.name)) {
        ctx.emit('getlex', [As3FnCtx.u30(this.classQName)]);
        finish('callpropvoid', 'callproperty', this.propName(callee.name));
        return;
      }
      const mn = this.qnameFor(callee.name);
      ctx.emit('findpropstrict', [As3FnCtx.u30(mn)]);
      finish('callpropvoid', 'callproperty', mn);
      return;
    }

    if (callee.type === 'MemberExpression') {
      if (callee.object.type === 'Identifier' && callee.object.name === 'super' && !callee.computed) {
        ctx.getLocal(0);
        const mn = this.propName(callee.property.name);
        for (const a of e.arguments) this.expr(a, ctx, true);
        if (want) ctx.emit('callsuper', [As3FnCtx.u30(mn), As3FnCtx.u30(argc)], -argc);
        else ctx.emit('callsupervoid', [As3FnCtx.u30(mn), As3FnCtx.u30(argc)], -argc - 1);
        return;
      }
      if (callee.computed) {
        // obj[key](args): fetch the function, call with obj as receiver
        this.expr(callee.object, ctx, true);
        ctx.emit('dup');
        const mn = this.runtimeKey(ctx, callee.property);
        ctx.emit('getproperty', [As3FnCtx.u30(mn)], -1); // [obj, fn]
        ctx.emit('swap');                                  // [fn, obj]
        for (const a of e.arguments) this.expr(a, ctx, true);
        ctx.emit('call', [As3FnCtx.u30(argc)], -argc - 1);
        if (!want) ctx.emit('pop');
        return;
      }
      this.expr(callee.object, ctx, true);
      finish('callpropvoid', 'callproperty', this.propName(callee.property.name));
      return;
    }

    // Arbitrary callee expression: (expr)(args)
    this.expr(callee, ctx, true);
    ctx.emit('pushnull');
    for (const a of e.arguments) this.expr(a, ctx, true);
    ctx.emit('call', [As3FnCtx.u30(argc)], -argc - 1);
    if (!want) ctx.emit('pop');
  }

  assign(e, ctx, want) {
    const op = e.operator;
    const t = this.target(e.left, ctx);
    const binop = op === '=' ? null : op.slice(0, -1);

    if (t.kind === 'local') {
      if (binop) {
        ctx.getLocal(t.slot);
        this.expr(e.right, ctx, true);
        this.binaryOp(ctx, binop);
      } else {
        this.expr(e.right, ctx, true);
      }
      if (want) ctx.emit('dup');
      ctx.setLocal(t.slot);
      return;
    }

    // property target
    const resSlot = want ? ctx.allocLocal() : -1;
    if (!binop) {
      t.pushObj();
      if (t.computed) t.pushKey();
      this.expr(e.right, ctx, true);
      if (want) { ctx.emit('dup'); ctx.setLocal(resSlot); }
      ctx.emit(t.set || 'setproperty', [As3FnCtx.u30(t.mn)], t.computed ? -1 : 0);
    } else {
      const objSlot = ctx.allocLocal();
      const keySlot = t.computed ? ctx.allocLocal() : -1;
      t.pushObj(); ctx.setLocal(objSlot);
      if (t.computed) { t.pushKey(); ctx.setLocal(keySlot); }
      ctx.getLocal(objSlot); if (t.computed) ctx.getLocal(keySlot);       // target for setproperty
      ctx.getLocal(objSlot); if (t.computed) ctx.getLocal(keySlot);
      ctx.emit(t.get || 'getproperty', [As3FnCtx.u30(t.mn)], t.computed ? -1 : 0);   // current value
      this.expr(e.right, ctx, true);
      this.binaryOp(ctx, binop);
      if (want) { ctx.emit('dup'); ctx.setLocal(resSlot); }
      ctx.emit(t.set || 'setproperty', [As3FnCtx.u30(t.mn)], t.computed ? -1 : 0);
    }
    if (want) ctx.getLocal(resSlot);
  }

  update(e, ctx, want) {
    const inc = e.operator === '++';
    const t = this.target(e.argument, ctx);

    if (t.kind === 'local') {
      if (!want) { ctx.emit(inc ? 'inclocal' : 'declocal', [As3FnCtx.u30(t.slot)]); return; }
      ctx.getLocal(t.slot);
      if (e.prefix) {
        ctx.emit(inc ? 'increment' : 'decrement');
        ctx.emit('dup');
        ctx.setLocal(t.slot);
      } else {
        ctx.emit('convert_d');
        ctx.emit('dup');
        ctx.emit(inc ? 'increment' : 'decrement');
        ctx.setLocal(t.slot);
      }
      return;
    }

    const objSlot = ctx.allocLocal();
    const keySlot = t.computed ? ctx.allocLocal() : -1;
    const oldSlot = ctx.allocLocal();
    const newSlot = ctx.allocLocal();
    t.pushObj(); ctx.setLocal(objSlot);
    if (t.computed) { t.pushKey(); ctx.setLocal(keySlot); }
    ctx.getLocal(objSlot); if (t.computed) ctx.getLocal(keySlot);
    ctx.emit(t.get || 'getproperty', [As3FnCtx.u30(t.mn)], t.computed ? -1 : 0);
    ctx.emit('convert_d');
    ctx.emit('dup');
    ctx.setLocal(oldSlot);
    ctx.emit(inc ? 'increment' : 'decrement');
    ctx.setLocal(newSlot);
    ctx.getLocal(objSlot); if (t.computed) ctx.getLocal(keySlot);
    ctx.getLocal(newSlot);
    ctx.emit(t.set || 'setproperty', [As3FnCtx.u30(t.mn)], t.computed ? -1 : 0);
    if (want) ctx.getLocal(e.prefix ? newSlot : oldSlot);
  }
}

function writeU30Array(arr, val) {
  val = val >>> 0;
  while (val > 0x7F) {
    arr.push((val & 0x7F) | 0x80);
    val >>>= 7;
  }
  arr.push(val & 0x7F);
}

function patchS24(code, pos, val) {
  code[pos] = val & 0xFF;
  code[pos + 1] = (val >> 8) & 0xFF;
  code[pos + 2] = (val >> 16) & 0xFF;
}

// --- AVM2 ABC Disassembler ---

// Immediate-operand layouts per opcode, so every instruction is decoded with the right length
const AVM2_OPERANDS = (() => {
  const t = {};
  const set = (names, kind) => names.forEach(n => { t[AVM2_OPS[n]] = kind; });
  set(['ifnlt', 'ifnle', 'ifngt', 'ifnge', 'jump', 'iftrue', 'iffalse', 'ifeq', 'ifne', 'iflt', 'ifle', 'ifgt', 'ifge', 'ifstricteq', 'ifstrictne'], 'jump');
  set(['lookupswitch'], 'switch');
  set(['pushbyte'], 's8');
  set(['pushshort'], 's16');
  set(['pushstring', 'dxns'], 'string');
  set(['pushint'], 'int');
  set(['pushuint'], 'uint');
  set(['pushdouble'], 'double');
  set(['pushnamespace'], 'namespace');
  set(['hasnext2'], 'reg2');
  set(['newfunction'], 'method');
  set(['call', 'construct', 'constructsuper', 'newobject', 'newarray', 'applytype'], 'argc');
  set(['callmethod', 'callstatic'], 'u30x2');
  set(['callsuper', 'callproperty', 'constructprop', 'callproplex', 'callsupervoid', 'callpropvoid'], 'mnargc');
  set(['newclass'], 'class');
  set(['getsuper', 'setsuper', 'getdescendants', 'findpropstrict', 'findproperty', 'getlex', 'setproperty', 'getproperty',
    'initproperty', 'deleteproperty', 'coerce', 'astype', 'istype'], 'mn');
  set(['getlocal', 'setlocal', 'kill', 'inclocal', 'declocal', 'inclocal_i', 'declocal_i'], 'reg');
  set(['getscopeobject'], 'u8');
  set(['getslot', 'setslot', 'getglobalslot', 'setglobalslot', 'newcatch'], 'u30');
  set(['debug'], 'debug');
  return t;
})();

class As3Disassembler {
  static disassemble(buffer) {
    const reader = new ByteReader(buffer);
    const minor = reader.readU16();
    const major = reader.readU16();

    const cpool = {
      integers: [0],
      uintegers: [0],
      doubles: [NaN],
      strings: ['*'],
      namespaces: [{ kind: 0, name: '*' }],
      nsSets: [[]],
      multinames: [{ kind: 0, name: '*', display: '*' }]
    };

    // Constant Pool: integers are s32 (a u30 varint holding the two's complement bits)
    const intCount = reader.readU30();
    for (let i = 1; i < intCount; i++) cpool.integers.push(reader.readU30() | 0);

    const uintCount = reader.readU30();
    for (let i = 1; i < uintCount; i++) cpool.uintegers.push(reader.readU30() >>> 0);

    const doubleCount = reader.readU30();
    for (let i = 1; i < doubleCount; i++) cpool.doubles.push(reader.readDouble());

    const stringCount = reader.readU30();
    for (let i = 1; i < stringCount; i++) {
      const len = reader.readU30();
      cpool.strings.push(reader.readUTF(len));
    }

    const nsCount = reader.readU30();
    for (let i = 1; i < nsCount; i++) {
      const kind = reader.readU8();
      const name = reader.readU30();
      cpool.namespaces.push({ kind, name: cpool.strings[name] || '' });
    }

    const nsSetCount = reader.readU30();
    for (let i = 1; i < nsSetCount; i++) {
      const count = reader.readU30();
      const set = [];
      for (let j = 0; j < count; j++) set.push(reader.readU30());
      cpool.nsSets.push(set);
    }

    const str = (i) => (i === 0 ? '*' : (cpool.strings[i] !== undefined ? cpool.strings[i] : `str[${i}]`));
    const mnCount = reader.readU30();
    for (let i = 1; i < mnCount; i++) {
      const kind = reader.readU8();
      let entry;
      if (kind === 0x07 || kind === 0x0D) { // QName / QNameA
        const ns = reader.readU30();
        const name = reader.readU30();
        const nsName = (cpool.namespaces[ns] && cpool.namespaces[ns].name) || '';
        entry = { kind, name: str(name), display: nsName ? `${nsName}::${str(name)}` : str(name) };
      } else if (kind === 0x0F || kind === 0x10) { // RTQName / RTQNameA
        const name = reader.readU30();
        entry = { kind, name: str(name), display: `<runtime ns>::${str(name)}` };
      } else if (kind === 0x11 || kind === 0x12) { // RTQNameL / RTQNameLA
        entry = { kind, name: '<runtime>', display: '<runtime ns>::<runtime name>' };
      } else if (kind === 0x09 || kind === 0x0E) { // Multiname / MultinameA
        const name = reader.readU30();
        const nsSet = reader.readU30();
        entry = { kind, name: str(name), display: str(name) };
      } else if (kind === 0x1B || kind === 0x1C) { // MultinameL / MultinameLA
        reader.readU30();
        entry = { kind, name: '<runtime name>', display: '<runtime name>' };
      } else if (kind === 0x1D) { // TypeName (e.g. Vector.<int>)
        const base = reader.readU30();
        const n = reader.readU30();
        const params = [];
        for (let j = 0; j < n; j++) params.push(reader.readU30());
        const baseName = cpool.multinames[base] ? cpool.multinames[base].display : `mn[${base}]`;
        const paramNames = params.map(p => (cpool.multinames[p] ? cpool.multinames[p].display : `mn[${p}]`));
        entry = { kind, name: `${baseName}.<${paramNames.join(',')}>`, display: `${baseName}.<${paramNames.join(',')}>` };
      } else {
        throw new Error(`Unsupported multiname kind 0x${kind.toString(16)} in constant pool`);
      }
      cpool.multinames.push(entry);
    }
    const mnName = (i) => (cpool.multinames[i] ? cpool.multinames[i].display : `mn[${i}]`);

    // Method Infos
    const methodCount = reader.readU30();
    const methods = [];
    for (let i = 0; i < methodCount; i++) {
      const paramCount = reader.readU30();
      const returnType = reader.readU30();
      for (let j = 0; j < paramCount; j++) reader.readU30();
      const name = reader.readU30();
      const flags = reader.readU8();
      if (flags & 0x08) { // HAS_OPTIONAL
        const optCount = reader.readU30();
        for (let j = 0; j < optCount; j++) { reader.readU30(); reader.readU8(); }
      }
      if (flags & 0x80) { // HAS_PARAM_NAMES
        for (let j = 0; j < paramCount; j++) reader.readU30();
      }
      methods.push({
        id: i,
        name: cpool.strings[name] || `method_${i}`,
        paramCount,
        returnType: cpool.multinames[returnType] ? cpool.multinames[returnType].name : '*'
      });
    }

    // Metadata: name, item_count, then (key, value) pairs
    const metadataCount = reader.readU30();
    for (let i = 0; i < metadataCount; i++) {
      reader.readU30();
      const items = reader.readU30();
      for (let j = 0; j < items; j++) { reader.readU30(); reader.readU30(); }
    }

    // Classes & Instances
    const classes = [];
    const classCount = reader.readU30();
    for (let i = 0; i < classCount; i++) {
      const nameIdx = reader.readU30();
      const superIdx = reader.readU30();
      const flags = reader.readU8();
      if (flags & 0x08) reader.readU30();
      const ifaceCount = reader.readU30();
      for (let j = 0; j < ifaceCount; j++) reader.readU30();
      reader.readU30(); // iinit
      const traitCount = reader.readU30();
      for (let j = 0; j < traitCount; j++) skipTrait(reader);
      classes.push({ name: mnName(nameIdx), superName: superIdx ? mnName(superIdx) : null });
    }
    for (let i = 0; i < classCount; i++) {
      reader.readU30(); // cinit
      const traitCount = reader.readU30();
      for (let j = 0; j < traitCount; j++) skipTrait(reader);
    }

    // Scripts
    const scriptCount = reader.readU30();
    for (let i = 0; i < scriptCount; i++) {
      reader.readU30(); // init
      const traitCount = reader.readU30();
      for (let j = 0; j < traitCount; j++) skipTrait(reader);
    }

    // Method Bodies
    const methodBodyCount = reader.readU30();
    const disassembledMethods = [];

    for (let i = 0; i < methodBodyCount; i++) {
      const methodIdx = reader.readU30();
      const maxStack = reader.readU30();
      const localCount = reader.readU30();
      const initScope = reader.readU30();
      const maxScope = reader.readU30();
      const codeLen = reader.readU30();
      const codeBytes = reader.readBytes(codeLen);
      const excCount = reader.readU30();
      for (let j = 0; j < excCount; j++) { for (let k = 0; k < 5; k++) reader.readU30(); } // from,to,target,exc_type,var_name
      const bodyTraits = reader.readU30();
      for (let j = 0; j < bodyTraits; j++) skipTrait(reader);

      const instructions = [];
      const codeReader = new ByteReader(codeBytes);
      while (codeReader.pos < codeBytes.length) {
        const offset = codeReader.pos;
        const op = codeReader.readU8();
        const opName = AVM2_NAMES[op] || `0x${op.toString(16)}`;
        const kind = AVM2_OPERANDS[op];

        let operandStr = '';
        switch (kind) {
          case 'jump': {
            const target = codeReader.readS24();
            operandStr = `offset:${target} -> ${codeReader.pos + target}`;
            break;
          }
          case 'switch': {
            const end = offset;
            const def = codeReader.readS24();
            const n = codeReader.readU30();
            const targets = [];
            for (let j = 0; j <= n; j++) targets.push(end + codeReader.readS24());
            operandStr = `default -> ${end + def}, cases -> [${targets.join(', ')}]`;
            break;
          }
          case 's8': { const v = codeReader.readU8(); operandStr = `${v > 127 ? v - 256 : v}`; break; }
          case 's16': { const v = codeReader.readU30() & 0xFFFF; operandStr = `${v > 32767 ? v - 65536 : v}`; break; }
          case 'string': operandStr = `"${cpool.strings[codeReader.readU30()] || ''}"`; break;
          case 'int': operandStr = `${cpool.integers[codeReader.readU30()]}`; break;
          case 'uint': operandStr = `${cpool.uintegers[codeReader.readU30()]}`; break;
          case 'double': operandStr = `${cpool.doubles[codeReader.readU30()]}`; break;
          case 'namespace': { const n = cpool.namespaces[codeReader.readU30()]; operandStr = n ? `ns:"${n.name}"` : 'ns'; break; }
          case 'reg2': operandStr = `r${codeReader.readU30()}, r${codeReader.readU30()}`; break;
          case 'method': operandStr = `method:${codeReader.readU30()}`; break;
          case 'argc': operandStr = `args:${codeReader.readU30()}`; break;
          case 'u30x2': operandStr = `${codeReader.readU30()}, ${codeReader.readU30()}`; break;
          case 'mnargc': { const m = codeReader.readU30(); const a = codeReader.readU30(); operandStr = `${mnName(m)} (${a})`; break; }
          case 'class': operandStr = `class:${codeReader.readU30()}`; break;
          case 'mn': operandStr = mnName(codeReader.readU30()); break;
          case 'reg': operandStr = `r${codeReader.readU30()}`; break;
          case 'u8': operandStr = `${codeReader.readU8()}`; break;
          case 'u30': operandStr = `${codeReader.readU30()}`; break;
          case 'debug': {
            const dt = codeReader.readU8(); const di = codeReader.readU30(); const dr = codeReader.readU8(); const de = codeReader.readU30();
            operandStr = `${dt}, ${cpool.strings[di] || di}, ${dr}, ${de}`;
            break;
          }
          default: break;
        }

        instructions.push(`${offset.toString().padStart(4, ' ')}: ${opName.padEnd(16, ' ')} ${operandStr}`.trimEnd());
      }

      disassembledMethods.push({
        methodIndex: methodIdx,
        methodName: methods[methodIdx] ? methods[methodIdx].name : `method_${methodIdx}`,
        maxStack,
        localCount,
        initScopeDepth: initScope,
        maxScopeDepth: maxScope,
        instructions
      });
    }

    let fullText = `// AVM2 Bytecode Disassembly (SWF v19 DoABC Tag 82)\n// ABC Version: ${major}.${minor}\n\n`;
    for (const c of classes) {
      fullText += `// class ${c.name}${c.superName ? ' extends ' + c.superName : ''}\n`;
    }
    if (classes.length) fullText += '\n';
    for (const dm of disassembledMethods) {
      fullText += `--- Method: ${dm.methodName} (stack: ${dm.maxStack}, locals: ${dm.localCount}) ---\n`;
      for (const line of dm.instructions) {
        fullText += `  ${line}\n`;
      }
      fullText += '\n';
    }

    return {
      version: `${major}.${minor}`,
      constants: cpool,
      classes,
      methods: disassembledMethods,
      fullText
    };
  }
}

function skipTrait(reader) {
  reader.readU30(); // name
  const kind = reader.readU8();
  const type = kind & 0x0F;
  if (type === 0 || type === 6) {
    reader.readU30(); reader.readU30();
    const vindex = reader.readU30();
    if (vindex) reader.readU8();
  } else if (type === 1 || type === 2 || type === 3) {
    reader.readU30(); reader.readU30();
  } else if (type === 4 || type === 5) {
    reader.readU30(); reader.readU30();
  } else {
    throw new Error(`Unknown trait kind ${type}`);
  }
  if (kind & 0x40) { // ATTR_Metadata
    const n = reader.readU30();
    for (let i = 0; i < n; i++) reader.readU30();
  }
}

// --- ActionScript 3 Standard Library & Flash Display API ---

class EventDispatcher {
  constructor() {
    this._listeners = {};
  }

  addEventListener(type, listener, useCapture = false, priority = 0) {
    if (typeof listener !== 'function') return;
    if (!this._listeners[type]) this._listeners[type] = [];
    const list = this._listeners[type];
    if (list.some(entry => entry.listener === listener)) return;
    // Higher priority first; equal priorities keep registration order
    const entry = { listener, priority: Number(priority) || 0 };
    let i = list.length;
    while (i > 0 && list[i - 1].priority < entry.priority) i--;
    list.splice(i, 0, entry);
  }

  removeEventListener(type, listener) {
    if (!this._listeners[type]) return;
    this._listeners[type] = this._listeners[type].filter(entry => entry.listener !== listener);
  }

  hasEventListener(type) {
    return !!(this._listeners[type] && this._listeners[type].length > 0);
  }

  willTrigger(type) {
    for (let node = this; node; node = node.parent) {
      if (node.hasEventListener(type)) return true;
    }
    return false;
  }

  dispatchEvent(event) {
    event.target = this;
    // Target phase first, then bubble up through the parents when the event bubbles
    const path = [this];
    if (event.bubbles) {
      for (let p = this.parent; p; p = p.parent) path.push(p);
    }
    event._stopped = false;
    event._stoppedImmediate = false;
    for (let i = 0; i < path.length; i++) {
      const node = path[i];
      event.currentTarget = node;
      event.eventPhase = i === 0 ? 2 : 3;
      const list = node._listeners && node._listeners[event.type];
      if (list) {
        for (const entry of [...list]) {
          if (event._stoppedImmediate) break;
          try { entry.listener(event); } catch (e) { console.error('AS3 event listener error:', e); }
        }
      }
      if (event._stopped || event._stoppedImmediate) break;
    }
    return !event._defaultPrevented;
  }
}

class Event {
  static ENTER_FRAME = 'enterFrame';
  static ADDED = 'added';
  static REMOVED = 'removed';
  static ADDED_TO_STAGE = 'addedToStage';
  static REMOVED_FROM_STAGE = 'removedFromStage';
  static CHANGE = 'change';
  static COMPLETE = 'complete';

  constructor(type, bubbles = false, cancelable = false) {
    this.type = type;
    this.bubbles = bubbles;
    this.cancelable = cancelable;
    this.target = null;
    this.currentTarget = null;
    this.eventPhase = 2;
    this._stopped = false;
    this._stoppedImmediate = false;
    this._defaultPrevented = false;
  }

  stopPropagation() { this._stopped = true; }
  stopImmediatePropagation() { this._stoppedImmediate = true; }
  preventDefault() { if (this.cancelable) this._defaultPrevented = true; }
  isDefaultPrevented() { return this._defaultPrevented; }
  clone() { return new Event(this.type, this.bubbles, this.cancelable); }
}

class MouseEvent extends Event {
  static CLICK = 'click';
  static MOUSE_DOWN = 'mouseDown';
  static MOUSE_UP = 'mouseUp';
  static MOUSE_MOVE = 'mouseMove';
  static MOUSE_OVER = 'mouseOver';
  static MOUSE_OUT = 'mouseOut';

  constructor(type, bubbles = true, cancelable = false, localX = 0, localY = 0) {
    super(type, bubbles, cancelable);
    this.localX = localX;
    this.localY = localY;
    this.stageX = localX;
    this.stageY = localY;
    this.buttonDown = false;
  }
}

class KeyboardEvent extends Event {
  static KEY_DOWN = 'keyDown';
  static KEY_UP = 'keyUp';

  constructor(type, bubbles = true, cancelable = false, charCode = 0, keyCode = 0) {
    super(type, bubbles, cancelable);
    this.charCode = charCode;
    this.keyCode = keyCode;
  }
}

class TimerEvent extends Event {
  static TIMER = 'timer';
  static TIMER_COMPLETE = 'timerComplete';

  constructor(type, bubbles = false, cancelable = false) {
    super(type, bubbles, cancelable);
  }
}

let as3InstanceCounter = 0;

class DisplayObject extends EventDispatcher {
  constructor() {
    super();
    this.x = 0;
    this.y = 0;
    this.width = 0;
    this.height = 0;
    this.scaleX = 1;
    this.scaleY = 1;
    this.rotation = 0;
    this.alpha = 1;
    this.visible = true;
    this.name = 'instance' + (++as3InstanceCounter);
    this.parent = null;
    this.stage = null;
  }
}

class InteractiveObject extends DisplayObject {
  constructor() {
    super();
    this.mouseEnabled = true;
  }
}

// Set (or clear) the stage reference on a whole display subtree, firing addedToStage / removedFromStage
function as3SetStage(node, stage) {
  const had = !!node.stage;
  node.stage = stage;
  if (!had && stage) node.dispatchEvent(new Event(Event.ADDED_TO_STAGE));
  else if (had && !stage) node.dispatchEvent(new Event(Event.REMOVED_FROM_STAGE));
  if (node.children) for (const c of node.children) as3SetStage(c, stage);
}

class DisplayObjectContainer extends InteractiveObject {
  constructor() {
    super();
    this.children = [];
  }

  get numChildren() {
    return this.children.length;
  }

  addChild(child) {
    return this.addChildAt(child, this.children.length);
  }

  addChildAt(child, index) {
    if (!child) throw new TypeError('Error #2007: Parameter child must be non-null.');
    if (child === this) throw new Error('ArgumentError: Error #2024: An object cannot be added as a child of itself.');
    for (let p = this.parent; p; p = p.parent) {
      if (p === child) throw new Error('ArgumentError: Error #2150: An object cannot be added as a child to one of it\'s children (or children\'s children, etc.).');
    }
    if (index < 0 || index > this.children.length) throw new RangeError('Error #2006: The supplied index is out of bounds.');
    if (child.parent) child.parent.removeChild(child);
    child.parent = this;
    this.children.splice(Math.min(index, this.children.length), 0, child);
    child.dispatchEvent(new Event(Event.ADDED, true));
    if (this.stage) as3SetStage(child, this.stage);
    return child;
  }

  removeChild(child) {
    const idx = this.children.indexOf(child);
    if (idx === -1) throw new Error('ArgumentError: Error #2025: The supplied DisplayObject must be a child of the caller.');
    return this.removeChildAt(idx);
  }

  removeChildAt(index) {
    if (index < 0 || index >= this.children.length) throw new RangeError('Error #2006: The supplied index is out of bounds.');
    const child = this.children.splice(index, 1)[0];
    child.dispatchEvent(new Event(Event.REMOVED, true));
    child.parent = null;
    if (child.stage) as3SetStage(child, null);
    return child;
  }

  getChildAt(index) {
    if (index < 0 || index >= this.children.length) throw new RangeError('Error #2006: The supplied index is out of bounds.');
    return this.children[index];
  }

  getChildByName(name) {
    return this.children.find(c => c.name === name) || null;
  }

  getChildIndex(child) {
    const idx = this.children.indexOf(child);
    if (idx === -1) throw new Error('ArgumentError: Error #2025: The supplied DisplayObject must be a child of the caller.');
    return idx;
  }

  setChildIndex(child, index) {
    const cur = this.getChildIndex(child);
    if (index < 0 || index >= this.children.length) throw new RangeError('Error #2006: The supplied index is out of bounds.');
    this.children.splice(cur, 1);
    this.children.splice(index, 0, child);
  }

  contains(child) {
    if (child === this) return true;
    return this.children.some(c => c === child || (c.contains && c.contains(child)));
  }
}

class Graphics {
  constructor(target) {
    this.target = target;
    this.commands = [];
    this._bounds = null;
  }

  _grow(x, y) {
    const b = this._bounds || (this._bounds = { minX: x, minY: y, maxX: x, maxY: y });
    b.minX = Math.min(b.minX, x); b.minY = Math.min(b.minY, y);
    b.maxX = Math.max(b.maxX, x); b.maxY = Math.max(b.maxY, y);
    if (this.target) {
      this.target.width = b.maxX - b.minX;
      this.target.height = b.maxY - b.minY;
    }
  }

  beginFill(color = 0x000000, alpha = 1.0) {
    this.commands.push({ type: 'beginFill', color, alpha });
  }

  endFill() {
    this.commands.push({ type: 'endFill' });
  }

  lineStyle(width = 0, color = 0x000000, alpha = 1.0) {
    this.commands.push({ type: 'lineStyle', width, color, alpha });
  }

  drawRect(x, y, width, height) {
    this.commands.push({ type: 'drawRect', x, y, width, height });
    this._grow(x, y);
    this._grow(x + width, y + height);
  }

  drawCircle(x, y, radius) {
    this.commands.push({ type: 'drawCircle', x, y, radius });
    this._grow(x - radius, y - radius);
    this._grow(x + radius, y + radius);
  }

  drawEllipse(x, y, width, height) {
    this.commands.push({ type: 'drawEllipse', x, y, width, height });
    this._grow(x, y);
    this._grow(x + width, y + height);
  }

  drawRoundRect(x, y, width, height, ellipseWidth, ellipseHeight) {
    this.commands.push({ type: 'drawRoundRect', x, y, width, height, ellipseWidth, ellipseHeight });
    this._grow(x, y);
    this._grow(x + width, y + height);
  }

  moveTo(x, y) {
    this.commands.push({ type: 'moveTo', x, y });
    this._grow(x, y);
  }

  lineTo(x, y) {
    this.commands.push({ type: 'lineTo', x, y });
    this._grow(x, y);
  }

  curveTo(controlX, controlY, anchorX, anchorY) {
    this.commands.push({ type: 'curveTo', controlX, controlY, anchorX, anchorY });
    this._grow(controlX, controlY);
    this._grow(anchorX, anchorY);
  }

  clear() {
    this.commands = [];
    this._bounds = null;
    if (this.target) { this.target.width = 0; this.target.height = 0; }
  }
}

class Sprite extends DisplayObjectContainer {
  constructor() {
    super();
    this.graphics = new Graphics(this);
  }
}

class MovieClip extends Sprite {
  constructor(totalFrames = 1) {
    super();
    this._currentFrame = 1;
    this.totalFrames = totalFrames;
    this.isPlaying = true;
    this.framesLoaded = totalFrames;
    this.frameLabels = {};
  }

  get currentFrame() {
    return this._currentFrame;
  }

  _resolveFrame(frame) {
    if (typeof frame === 'string' && Object.prototype.hasOwnProperty.call(this.frameLabels, frame)) {
      return this.frameLabels[frame];
    }
    const n = Number(frame);
    if (typeof frame === 'string' && !/^\s*[+-]?\d+\s*$/.test(frame)) {
      throw new Error(`ArgumentError: Error #2109: Frame label ${frame} not found in scene Scene 1.`);
    }
    if (!Number.isFinite(n)) throw new Error('ArgumentError: Error #2109: Invalid frame number.');
    return Math.max(1, Math.min(this.totalFrames, Math.trunc(n)));
  }

  stop() {
    this.isPlaying = false;
  }

  play() {
    this.isPlaying = true;
  }

  gotoAndStop(frame) {
    this._currentFrame = this._resolveFrame(frame);
    this.isPlaying = false;
  }

  gotoAndPlay(frame) {
    this._currentFrame = this._resolveFrame(frame);
    this.isPlaying = true;
  }

  nextFrame() {
    if (this._currentFrame < this.totalFrames) this._currentFrame++;
    this.isPlaying = false;
  }

  prevFrame() {
    if (this._currentFrame > 1) this._currentFrame--;
    this.isPlaying = false;
  }
}

class Stage extends DisplayObjectContainer {
  constructor(width = 800, height = 600, fps = 24) {
    super();
    this.stage = this;
    this.stageWidth = width;
    this.stageHeight = height;
    this.frameRate = fps;
    this.color = 0xFFFFFF;
  }
}

class TextField extends InteractiveObject {
  constructor() {
    super();
    this.text = '';
    this.textColor = 0x000000;
    this.selectable = true;
    this.border = false;
    this.borderColor = 0x000000;
    this.autoSize = 'none';
  }
}

class Point {
  constructor(x = 0, y = 0) {
    this.x = Number(x);
    this.y = Number(y);
  }

  get length() {
    return Math.sqrt(this.x * this.x + this.y * this.y);
  }

  add(v) {
    return new Point(this.x + v.x, this.y + v.y);
  }

  subtract(v) {
    return new Point(this.x - v.x, this.y - v.y);
  }

  offset(dx, dy) {
    this.x += dx;
    this.y += dy;
  }

  normalize(thickness = 1) {
    const len = this.length;
    if (len === 0) return;
    const k = thickness / len;
    this.x *= k;
    this.y *= k;
  }

  equals(toCompare) {
    return this.x === toCompare.x && this.y === toCompare.y;
  }

  clone() {
    return new Point(this.x, this.y);
  }

  toString() {
    return `(x=${this.x}, y=${this.y})`;
  }

  static distance(pt1, pt2) {
    const dx = pt2.x - pt1.x;
    const dy = pt2.y - pt1.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  static polar(len, angle) {
    return new Point(len * Math.cos(angle), len * Math.sin(angle));
  }

  // f = 0 returns pt2, f = 1 returns pt1 (the AS3 argument order)
  static interpolate(pt1, pt2, f) {
    return new Point(pt2.x + (pt1.x - pt2.x) * f, pt2.y + (pt1.y - pt2.y) * f);
  }
}

class Rectangle {
  constructor(x = 0, y = 0, width = 0, height = 0) {
    this.x = Number(x);
    this.y = Number(y);
    this.width = Number(width);
    this.height = Number(height);
  }

  get left() { return this.x; }
  set left(v) { this.width += this.x - v; this.x = v; }
  get right() { return this.x + this.width; }
  set right(v) { this.width = v - this.x; }
  get top() { return this.y; }
  set top(v) { this.height += this.y - v; this.y = v; }
  get bottom() { return this.y + this.height; }
  set bottom(v) { this.height = v - this.y; }
  get topLeft() { return new Point(this.x, this.y); }
  get bottomRight() { return new Point(this.right, this.bottom); }
  get size() { return new Point(this.width, this.height); }

  isEmpty() { return this.width <= 0 || this.height <= 0; }

  // Right and bottom edges are exclusive, as in Flash Player
  contains(x, y) {
    return x >= this.x && x < this.x + this.width && y >= this.y && y < this.y + this.height;
  }

  containsPoint(point) {
    return this.contains(point.x, point.y);
  }

  containsRect(rect) {
    return rect.x >= this.x && rect.y >= this.y && rect.right <= this.right && rect.bottom <= this.bottom;
  }

  intersection(toIntersect) {
    const x0 = Math.max(this.x, toIntersect.x);
    const y0 = Math.max(this.y, toIntersect.y);
    const x1 = Math.min(this.right, toIntersect.right);
    const y1 = Math.min(this.bottom, toIntersect.bottom);
    if (x1 <= x0 || y1 <= y0) return new Rectangle(0, 0, 0, 0);
    return new Rectangle(x0, y0, x1 - x0, y1 - y0);
  }

  // Touching edges do not count as an intersection
  intersects(toIntersect) {
    return !this.intersection(toIntersect).isEmpty();
  }

  union(toUnion) {
    if (this.isEmpty()) return toUnion.clone();
    if (toUnion.isEmpty()) return this.clone();
    const minX = Math.min(this.left, toUnion.left);
    const minY = Math.min(this.top, toUnion.top);
    const maxX = Math.max(this.right, toUnion.right);
    const maxY = Math.max(this.bottom, toUnion.bottom);
    return new Rectangle(minX, minY, maxX - minX, maxY - minY);
  }

  inflate(dx, dy) {
    this.x -= dx;
    this.y -= dy;
    this.width += 2 * dx;
    this.height += 2 * dy;
  }

  offset(dx, dy) {
    this.x += dx;
    this.y += dy;
  }

  equals(toCompare) {
    return this.x === toCompare.x && this.y === toCompare.y && this.width === toCompare.width && this.height === toCompare.height;
  }

  clone() {
    return new Rectangle(this.x, this.y, this.width, this.height);
  }

  toString() {
    return `(x=${this.x}, y=${this.y}, w=${this.width}, h=${this.height})`;
  }
}

class ByteArray {
  constructor() {
    this.buffer = new Uint8Array(1024);
    this._length = 0;
    this.position = 0;
    this.endian = 'bigEndian';
  }

  get length() { return this._length; }
  set length(val) {
    val = Math.max(0, Math.trunc(Number(val) || 0));
    if (val > this.buffer.length) {
      const grown = new Uint8Array(Math.max(this.buffer.length * 2, val));
      grown.set(this.buffer.subarray(0, this._length));
      this.buffer = grown;
    } else if (val < this._length) {
      this.buffer.fill(0, val, this._length);
    }
    this._length = val;
    if (this.position > val) this.position = val;
  }
  get bytesAvailable() { return Math.max(0, this._length - this.position); }

  get _little() { return this.endian === 'littleEndian'; }

  ensureCapacity(extra) {
    if (this.position + extra > this.buffer.length) {
      const newBuf = new Uint8Array(Math.max(this.buffer.length * 2, this.position + extra + 1024));
      newBuf.set(this.buffer.subarray(0, this._length));
      this.buffer = newBuf;
    }
  }

  _view(size) {
    return new DataView(this.buffer.buffer, this.buffer.byteOffset + this.position, size);
  }

  _need(size) {
    if (this.position + size > this._length) {
      throw new Error('EOFError: Error #2030: End of file was encountered.');
    }
  }

  _advanceWrite(size) {
    this.position += size;
    this._length = Math.max(this._length, this.position);
  }

  writeByte(val) {
    this.ensureCapacity(1);
    this.buffer[this.position] = val & 0xFF;
    this._advanceWrite(1);
  }

  writeBoolean(val) { this.writeByte(val ? 1 : 0); }

  // Signed byte, -128..127
  readByte() {
    this._need(1);
    const v = this.buffer[this.position++];
    return v > 127 ? v - 256 : v;
  }

  readUnsignedByte() {
    this._need(1);
    return this.buffer[this.position++];
  }

  readBoolean() { return this.readUnsignedByte() !== 0; }

  writeShort(val) {
    this.ensureCapacity(2);
    this._view(2).setInt16(0, val, this._little);
    this._advanceWrite(2);
  }

  readShort() {
    this._need(2);
    const v = this._view(2).getInt16(0, this._little);
    this.position += 2;
    return v;
  }

  readUnsignedShort() {
    this._need(2);
    const v = this._view(2).getUint16(0, this._little);
    this.position += 2;
    return v;
  }

  writeInt(val) {
    this.ensureCapacity(4);
    this._view(4).setInt32(0, val, this._little);
    this._advanceWrite(4);
  }

  readInt() {
    this._need(4);
    const v = this._view(4).getInt32(0, this._little);
    this.position += 4;
    return v;
  }

  writeUnsignedInt(val) {
    this.ensureCapacity(4);
    this._view(4).setUint32(0, val >>> 0, this._little);
    this._advanceWrite(4);
  }

  readUnsignedInt() {
    this._need(4);
    const v = this._view(4).getUint32(0, this._little);
    this.position += 4;
    return v;
  }

  writeFloat(val) {
    this.ensureCapacity(4);
    this._view(4).setFloat32(0, val, this._little);
    this._advanceWrite(4);
  }

  readFloat() {
    this._need(4);
    const v = this._view(4).getFloat32(0, this._little);
    this.position += 4;
    return v;
  }

  writeDouble(val) {
    this.ensureCapacity(8);
    this._view(8).setFloat64(0, val, this._little);
    this._advanceWrite(8);
  }

  readDouble() {
    this._need(8);
    const v = this._view(8).getFloat64(0, this._little);
    this.position += 8;
    return v;
  }

  writeBytes(bytes, offset = 0, length = 0) {
    const src = bytes instanceof ByteArray ? bytes.buffer.subarray(0, bytes._length) : bytes;
    const end = length > 0 ? offset + length : src.length;
    const slice = src.subarray ? src.subarray(offset, end) : Uint8Array.from(src).subarray(offset, end);
    this.ensureCapacity(slice.length);
    this.buffer.set(slice, this.position);
    this._advanceWrite(slice.length);
  }

  readBytes(target, offset = 0, length = 0) {
    const count = length > 0 ? length : this.bytesAvailable;
    this._need(count);
    const slice = this.buffer.subarray(this.position, this.position + count);
    this.position += count;
    if (target) {
      target.position = offset;
      target.writeBytes(slice);
    }
    return slice;
  }

  writeUTF(str) {
    const utf8 = (typeof Buffer !== 'undefined') ? Buffer.from(str, 'utf8') : new TextEncoder().encode(str);
    if (utf8.length > 0xFFFF) throw new RangeError('Error #2006: The supplied index is out of bounds.');
    this.ensureCapacity(2 + utf8.length);
    this._view(2).setUint16(0, utf8.length, this._little);
    this._advanceWrite(2);
    this.buffer.set(utf8, this.position);
    this._advanceWrite(utf8.length);
  }

  readUTF() {
    this._need(2);
    const len = this._view(2).getUint16(0, this._little);
    this.position += 2;
    return this.readUTFBytes(len);
  }

  writeUTFBytes(str) {
    const utf8 = (typeof Buffer !== 'undefined') ? Buffer.from(str, 'utf8') : new TextEncoder().encode(str);
    this.ensureCapacity(utf8.length);
    this.buffer.set(utf8, this.position);
    this._advanceWrite(utf8.length);
  }

  readUTFBytes(len) {
    this._need(len);
    const slice = this.buffer.subarray(this.position, this.position + len);
    this.position += len;
    return (typeof Buffer !== 'undefined') ? Buffer.from(slice).toString('utf8') : new TextDecoder().decode(slice);
  }

  toString() {
    return (typeof Buffer !== 'undefined')
      ? Buffer.from(this.buffer.subarray(0, this._length)).toString('utf8')
      : new TextDecoder().decode(this.buffer.subarray(0, this._length));
  }

  clear() {
    this.buffer.fill(0, 0, this._length);
    this._length = 0;
    this.position = 0;
  }
}

class Timer extends EventDispatcher {
  constructor(delay = 1000, repeatCount = 0) {
    super();
    if (!(delay >= 0) || !isFinite(delay)) throw new RangeError('Error #2066: The Timer delay specified is out of range.');
    this.delay = delay;
    this.repeatCount = repeatCount;
    this.currentCount = 0;
    this.running = false;
    this._timerId = null;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._timerId = setInterval(() => {
      this.currentCount++;
      this.dispatchEvent(new TimerEvent(TimerEvent.TIMER));
      if (this.repeatCount > 0 && this.currentCount >= this.repeatCount) {
        this.stop();
        this.dispatchEvent(new TimerEvent(TimerEvent.TIMER_COMPLETE));
      }
    }, this.delay);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    clearInterval(this._timerId);
    this._timerId = null;
  }

  reset() {
    this.stop();
    this.currentCount = 0;
  }
}

// Flash API classes visible to scripts, also used to discover inherited member names
const AS3_LIB_CLASSES = {
  MovieClip, Sprite, DisplayObject, DisplayObjectContainer, InteractiveObject, Stage, TextField,
  EventDispatcher, Timer, Graphics, Point, Rectangle, ByteArray, Event, MouseEvent, KeyboardEvent, TimerEvent
};

function as3InheritedNames(className) {
  const Cls = AS3_LIB_CLASSES[className];
  const names = new Set();
  if (!Cls) return names;
  let probe = null;
  try { probe = new Cls(); } catch (e) { probe = null; }
  if (probe) Object.getOwnPropertyNames(probe).forEach(n => names.add(n));
  for (let proto = Cls.prototype; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
    Object.getOwnPropertyNames(proto).forEach(n => { if (n !== 'constructor') names.add(n); });
  }
  names.delete('_listeners');
  return names;
}

// AS3 default value of an uninitialised variable of the given type
function as3DefaultLiteral(type) {
  if (type === 'int' || type === 'uint') return '0';
  if (type === 'Number') return 'NaN';
  if (type === 'Boolean') return 'false';
  if (type === '*' || type === undefined) return 'undefined';
  return 'null';
}

// Convert AST nodes to executable JavaScript for sandboxed evaluation.
// ctx: { scopes: Set[] (local names), members: Set (implicit-this names), statics: Set, className }
function astToJs(node, ctx) {
  ctx = ctx || { scopes: [], members: null, statics: null, className: null, userClasses: {} };
  const J = (n) => astToJs(n, ctx);
  if (!node) return '';

  const isLocal = (name) => ctx.scopes.some(s => s.has(name));

  // var names declared anywhere in a function body (AS3 vars are function-scoped)
  const hoist = (stmts, into) => {
    const walk = (n) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (n.type === 'VariableDeclaration') into.add(n.name);
      if (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ClassDeclaration') {
        if (n.type === 'FunctionDeclaration' && n.name) into.add(n.name);
        return;
      }
      for (const k of Object.keys(n)) {
        if (k === 'type') continue;
        walk(n[k]);
      }
    };
    walk(stmts);
  };

  const withScope = (params, body, fn) => {
    const scope = new Set(params.map(p => p.name));
    hoist(body || [], scope);
    ctx.scopes.push(scope);
    try { return fn(); } finally { ctx.scopes.pop(); }
  };

  const paramList = (params) => params.map(p => {
    if (p.rest) return '...' + p.name;
    return p.defaultValue ? `${p.name} = ${J(p.defaultValue)}` : p.name;
  }).join(', ');

  const declToJs = (d) => {
    const init = d.init ? J(d.init) : as3DefaultLiteral(d.varType);
    return `${d.name} = ${init}`;
  };

  const fnBody = (body) => (body || []).map(J).join('\n');

  switch (node.type) {
    case 'Program':
    case 'PackageDeclaration':
      return node.body.map(J).filter(Boolean).join('\n');
    case 'ImportDeclaration':
      return '';
    case 'ClassDeclaration': {
      if (node.isInterface) return '';
      const members = (node.members || []).filter(Boolean);
      const superName = node.superName || 'MovieClip';
      const instMembers = new Set();
      const statics = new Set();
      for (const m of members) {
        const decls = m.type === 'VariableDeclarationList' ? m.declarations : [m];
        for (const d of decls) {
          if (d.type !== 'VariableDeclaration' && d.type !== 'FunctionDeclaration') continue;
          if (d.type === 'FunctionDeclaration' && d.name === node.name) continue;
          (d.isStatic ? statics : instMembers).add(d.name);
        }
      }
      // names inherited from the Flash API class or from an earlier class in this script
      const inherited = ctx.userClasses[superName] ? new Set(ctx.userClasses[superName]) : as3InheritedNames(superName);
      inherited.forEach(n => instMembers.add(n));
      ctx.userClasses[node.name] = instMembers;

      const saved = { members: ctx.members, statics: ctx.statics, className: ctx.className };
      ctx.members = instMembers;
      ctx.statics = statics;
      ctx.className = node.name;

      const ctorDecl = members.find(m => m.type === 'FunctionDeclaration' && m.name === node.name && !m.isStatic);
      const fields = [];
      const staticFields = [];
      const methods = [];
      for (const m of members) {
        if (m === ctorDecl) continue;
        if (m.type === 'VariableDeclaration' || m.type === 'VariableDeclarationList') {
          const decls = m.type === 'VariableDeclarationList' ? m.declarations : [m];
          for (const d of decls) {
            const init = d.init ? J(d.init) : as3DefaultLiteral(d.varType);
            if (d.isStatic) staticFields.push(`${node.name}.${d.name} = ${init};`);
            else fields.push(`this.${d.name} = ${init};`);
          }
        } else if (m.type === 'FunctionDeclaration' && m.body) {
          const prefix = (m.isStatic ? 'static ' : '') + (m.kind === 'get' ? 'get ' : (m.kind === 'set' ? 'set ' : ''));
          const params = m.kind === 'get' ? [] : m.params;
          methods.push(withScope(params, m.body, () =>
            `${prefix}${m.name}(${paramList(params)}) {\nconst __self = this;\n${fnBody(m.body)}\n}`));
        }
      }

      let ctorParams = '';
      let ctorCode = '';
      let superArgs = '';
      if (ctorDecl) {
        let body = ctorDecl.body || [];
        const first = body[0];
        withScope(ctorDecl.params, body, () => {
          ctorParams = paramList(ctorDecl.params);
          if (first && first.type === 'ExpressionStatement' && first.expression.type === 'CallExpression' &&
              first.expression.callee.type === 'Identifier' && first.expression.callee.name === 'super') {
            superArgs = first.expression.arguments.map(J).join(', ');
            body = body.slice(1);
          }
          ctorCode = fnBody(body);
        });
      }

      const out = `class ${node.name} extends ${superName} {
constructor(${ctorParams}) {
super(${superArgs});
const __self = this;
${fields.join('\n')}
${ctorCode}
}
${methods.join('\n')}
}
${staticFields.join('\n')}
var __docInstance = new ${node.name}();
`;
      ctx.members = saved.members; ctx.statics = saved.statics; ctx.className = saved.className;
      return out;
    }
    case 'VariableDeclaration':
      return `${node.isConst ? 'const' : 'var'} ${declToJs(node)};`;
    case 'VariableDeclarationList':
      return `var ${node.declarations.map(declToJs).join(', ')};`;
    case 'FunctionDeclaration':
      return withScope(node.params, node.body, () =>
        `function ${node.name}(${paramList(node.params)}) {\nconst __self = this;\n${fnBody(node.body)}\n}`);
    case 'FunctionExpression':
      return withScope(node.params, node.body, () =>
        `(function ${node.name || ''}(${paramList(node.params)}) {\n${fnBody(node.body)}\n})`);
    case 'IfStatement':
      return `if (${J(node.test)}) {\n${J(node.consequent)}\n}` + (node.alternate ? ` else {\n${J(node.alternate)}\n}` : '');
    case 'WhileStatement':
      return `while (${J(node.test)}) {\n${J(node.body)}\n}`;
    case 'DoWhileStatement':
      return `do {\n${J(node.body)}\n} while (${J(node.test)});`;
    case 'ForStatement': {
      const strip = (s) => s.replace(/;\s*$/, '');
      const init = node.init ? strip(J(node.init)) : '';
      return `for (${init}; ${node.test ? J(node.test) : ''}; ${node.update ? J(node.update) : ''}) {\n${J(node.body)}\n}`;
    }
    case 'ForInStatement': {
      const name = node.left.type === 'VariableDeclaration' ? node.left.name : null;
      const target = name !== null ? `var ${name}` : J(node.left);
      if (node.each) {
        return `for (${target} of __values(${J(node.right)})) {\n${J(node.body)}\n}`;
      }
      return `for (${target} in ${J(node.right)}) {\n${J(node.body)}\n}`;
    }
    case 'SwitchStatement':
      return `switch (${J(node.discriminant)}) {\n` + node.cases.map(c =>
        (c.test === null ? 'default:' : `case ${J(c.test)}:`) + '\n' + c.consequent.map(J).join('\n')).join('\n') + '\n}';
    case 'TryStatement': {
      let s = `try {\n${node.block.map(J).join('\n')}\n}`;
      if (node.catches && node.catches.length) {
        const chain = node.catches.map((c, i) => {
          const typed = c.paramType && c.paramType !== '*' && c.paramType !== 'Object';
          const body = `{\n${c.body.map(J).join('\n')}\n}`;
          const bind = `const ${c.param} = __ex;`;
          return typed ? `if (__is(__ex, ${c.paramType})) { ${bind}\n${body.slice(1)}` : `{ ${bind}\n${body.slice(1)}`;
        });
        const hasCatchAll = node.catches.some(c => !c.paramType || c.paramType === '*' || c.paramType === 'Object');
        s += ` catch (__ex) {\n${chain.join(' else ')}${hasCatchAll ? '' : ' else { throw __ex; }'}\n}`;
      }
      if (node.finalizer) s += ` finally {\n${node.finalizer.map(J).join('\n')}\n}`;
      return s;
    }
    case 'ThrowStatement':
      return `throw ${J(node.argument)};`;
    case 'BreakStatement':
      return 'break;';
    case 'ContinueStatement':
      return 'continue;';
    case 'ReturnStatement':
      return `return ${node.argument ? J(node.argument) : ''};`;
    case 'BlockStatement':
      return '{\n' + node.body.map(J).join('\n') + '\n}';
    case 'ExpressionStatement': {
      const t = node.expression.type;
      const code = J(node.expression);
      return (t === 'ObjectExpression' || t === 'FunctionExpression') ? `(${code});` : code + ';';
    }
    case 'SequenceExpression':
      return '(' + node.expressions.map(J).join(', ') + ')';
    case 'ConditionalExpression':
      return `(${J(node.test)} ? ${J(node.consequent)} : ${J(node.alternate)})`;
    case 'AssignmentExpression':
      return `(${J(node.left)} ${node.operator} ${J(node.right)})`;
    case 'BinaryExpression':
      if (node.operator === 'is') return `__is(${J(node.left)}, ${J(node.right)})`;
      if (node.operator === 'as') return `__as(${J(node.left)}, ${J(node.right)})`;
      return `(${J(node.left)} ${node.operator} ${J(node.right)})`;
    case 'UnaryExpression':
      return /^[a-z]+$/.test(node.operator) ? `${node.operator} (${J(node.argument)})` : `${node.operator}(${J(node.argument)})`;
    case 'UpdateExpression':
      return node.prefix ? `${node.operator}${J(node.argument)}` : `${J(node.argument)}${node.operator}`;
    case 'CallExpression':
      if (node.callee.type === 'Identifier' && node.callee.name === 'super') return 'void 0';
      return `${J(node.callee)}(${node.arguments.map(J).join(', ')})`;
    case 'MemberExpression':
      return `${J(node.object)}${node.computed ? '[' + J(node.property) + ']' : '.' + node.property.name}`;
    case 'NewExpression': {
      const name = node.callee.name;
      if (name.startsWith('Vector.<')) return `__newVector(${node.arguments.map(J).join(', ')})`;
      return `new ${name}(${node.arguments.map(J).join(', ')})`;
    }
    case 'Literal':
      if (typeof node.value === 'number' && !Number.isFinite(node.value)) return String(node.value);
      return JSON.stringify(node.value);
    case 'Identifier': {
      const n = node.name;
      if (n === 'this' || n === 'super' || n === 'undefined') return n;
      if (isLocal(n)) return n;
      if (ctx.statics && ctx.statics.has(n)) return `${ctx.className}.${n}`;
      if (ctx.members && ctx.members.has(n)) return `__self.${n}`;
      return n;
    }
    case 'ArrayExpression':
      return '[' + node.elements.map(J).join(', ') + ']';
    case 'ObjectExpression':
      return '{' + node.properties.map(p => JSON.stringify(p.key) + ': ' + J(p.value)).join(', ') + '}';
    default:
      throw new Error(`Cannot execute AST node of type '${node.type}'`);
  }
}

// --- ActionScript 3 Execution Runtime Sandbox ---
class As3Runtime {
  constructor(options = {}) {
    this.stage = new Stage(options.width || 800, options.height || 600, options.fps || 24);
    this.root = new MovieClip(options.totalFrames || 60);
    this.stage.addChild(this.root);

    this.traces = [];
    this.onTrace = options.onTrace || null;
    this.startTime = Date.now();
  }

  getTimer() {
    return Date.now() - this.startTime;
  }

  trace(...args) {
    const formatted = args.map(a => {
      if (a !== null && typeof a === 'object') {
        if (typeof a.toString === 'function' && a.toString !== Object.prototype.toString && !Array.isArray(a)) return String(a);
        try { return JSON.stringify(a); } catch (e) { return String(a); }
      }
      return String(a);
    }).join(' ');
    this.traces.push(formatted);
    if (this.onTrace) this.onTrace(formatted);
  }

  checkSyntax(code) {
    try {
      const tokenizer = new As3Tokenizer(code);
      const tokens = tokenizer.tokenize();
      const parser = new As3Parser(tokens);
      parser.parseProgram();
      return {
        valid: true,
        errorCount: 0,
        warningCount: 0,
        message: 'ActionScript 3.0 syntax check passed: 0 errors, 0 warnings.'
      };
    } catch (err) {
      return {
        valid: false,
        errorCount: 1,
        warningCount: 0,
        message: err.message
      };
    }
  }

  execute(code, clipContext = null) {
    const targetClip = clipContext || this.root;

    const intFn = (v) => (Number(v) | 0);
    const uintFn = (v) => (Number(v) >>> 0);
    // Build execution sandbox with AS3 Flash standard library
    const sandbox = {
      trace: (...args) => this.trace(...args),
      stage: this.stage,
      root: this.root,

      // Display & Event Classes
      MovieClip,
      Sprite,
      Graphics,
      DisplayObject,
      DisplayObjectContainer,
      InteractiveObject,
      Stage,
      TextField,
      Point,
      Rectangle,
      ByteArray,
      Timer,
      Event,
      MouseEvent,
      KeyboardEvent,
      TimerEvent,
      EventDispatcher,

      // Utility
      getTimer: () => this.getTimer(),
      int: intFn,
      uint: uintFn,
      __is: (v, T) => {
        if (T === intFn) return typeof v === 'number' && Number.isInteger(v) && v >= -2147483648 && v <= 2147483647;
        if (T === uintFn) return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 4294967295;
        if (T === Number) return typeof v === 'number';
        if (T === String) return typeof v === 'string';
        if (T === Boolean) return typeof v === 'boolean';
        if (T === Object) return v !== null && v !== undefined;
        return typeof T === 'function' && v instanceof T;
      },
      __as: function (v, T) { return sandbox.__is(v, T) ? v : null; },
      __values: (o) => (Array.isArray(o) ? o : Object.keys(o || {}).map(k => o[k])),
      __newVector: (len = 0) => new Array(len).fill(0),

      // Scripts must not reach the host application through these names (not a hard security boundary)
      require: undefined, process: undefined, module: undefined, global: undefined,
      window: undefined, document: undefined, globalThis: undefined, eval: undefined
    };

    const tokenizer = new As3Tokenizer(code);
    const tokens = tokenizer.tokenize();
    const parser = new As3Parser(tokens);
    const ast = parser.parseProgram();
    const jsCode = astToJs(ast);

    // Run within function bound to targetClip
    const argNames = Object.keys(sandbox);
    const argVals = Object.values(sandbox);
    const fn = new Function(...argNames, `with(this) {\n${jsCode}\n}`);
    return fn.apply(targetClip, argVals);
  }
}

// Module export for Node.js CommonJS & Browser Global
const As3Engine = {
  AVM2_OPS,
  AVM2_NAMES,
  ByteWriter,
  ByteReader,
  AbcFileBuilder,
  As3Tokenizer,
  As3Parser,
  As3Compiler,
  As3Disassembler,
  EventDispatcher,
  Event,
  MouseEvent,
  KeyboardEvent,
  TimerEvent,
  DisplayObject,
  InteractiveObject,
  DisplayObjectContainer,
  Graphics,
  Sprite,
  MovieClip,
  Stage,
  TextField,
  Point,
  Rectangle,
  ByteArray,
  Timer,
  As3Runtime
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = As3Engine;
}
if (typeof window !== 'undefined') {
  window.As3Engine = As3Engine;
}
