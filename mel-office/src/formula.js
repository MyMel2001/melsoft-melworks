// MelFormula - spreadsheet formula engine shared by the Node (xlsx.js / MCP) and browser (app.js) code.
// Tokenizer + recursive-descent parser + evaluator with ~120 Excel-compatible functions and number formatting.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MelFormula = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  class FErr { constructor(code) { this.code = code; } toString() { return this.code; } }
  const E = { DIV0: new FErr('#DIV/0!'), VALUE: new FErr('#VALUE!'), REF: new FErr('#REF!'), NAME: new FErr('#NAME?'), NA: new FErr('#N/A'), NUM: new FErr('#NUM!'), CIRC: new FErr('#CIRCULAR!') };

  const colToNum = (c) => { let n = 0; for (const ch of c.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n; };
  const numToCol = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

  // ---------- tokenizer ----------
  function tokenize(src) {
    const t = []; let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === '"') { let s = ''; i++; while (i < src.length) { if (src[i] === '"') { if (src[i + 1] === '"') { s += '"'; i += 2; continue; } break; } s += src[i++]; } i++; t.push({ t: 'str', v: s }); continue; }
      let m;
      const rest = src.slice(i);
      if ((m = /^(?:'([^']+)'|([A-Za-z_][A-Za-z0-9_.]*))!/.exec(rest))) { // sheet prefix
        const sheet = m[1] || m[2]; i += m[0].length;
        const r = /^\$?([A-Za-z]{1,3})\$?(\d+)(?::\$?([A-Za-z]{1,3})\$?(\d+))?/.exec(src.slice(i));
        if (!r) { t.push({ t: 'err', v: E.REF }); continue; }
        i += r[0].length;
        t.push(r[3] ? { t: 'range', sheet, a: [r[1], +r[2]], b: [r[3], +r[4]] } : { t: 'ref', sheet, c: r[1].toUpperCase(), r: +r[2] });
        continue;
      }
      if ((m = /^\$?([A-Za-z]{1,3})\$?(\d+):\$?([A-Za-z]{1,3})\$?(\d+)(?![A-Za-z0-9_(])/.exec(rest))) { t.push({ t: 'range', a: [m[1], +m[2]], b: [m[3], +m[4]] }); i += m[0].length; continue; }
      if ((m = /^\$?([A-Za-z]{1,3}):\$?([A-Za-z]{1,3})(?![A-Za-z0-9_(])/.exec(rest))) { t.push({ t: 'range', a: [m[1], 1], b: [m[2], 1048576], whole: true }); i += m[0].length; continue; }
      if ((m = /^\$?([A-Za-z]{1,3})\$?(\d+)(?![A-Za-z0-9_(.])/.exec(rest))) { t.push({ t: 'ref', c: m[1].toUpperCase(), r: +m[2] }); i += m[0].length; continue; }
      if ((m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(rest))) { t.push({ t: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
      if ((m = /^(#[A-Z/0!?]+[!?]?)/.exec(rest))) { const e = Object.values(E).find((x) => x.code === m[1]); t.push({ t: 'err', v: e || E.VALUE }); i += m[0].length; continue; }
      if ((m = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(rest))) {
        const name = m[0]; i += name.length;
        if (src[i] === '(') t.push({ t: 'fn', v: name.toUpperCase() });
        else if (/^(TRUE|FALSE)$/i.test(name)) t.push({ t: 'bool', v: name.toUpperCase() === 'TRUE' });
        else t.push({ t: 'name', v: name.toUpperCase() });
        continue;
      }
      if ((m = /^(<=|>=|<>|[-+*\/^&=<>%(),;:])/.exec(rest))) { t.push({ t: 'op', v: m[1] }); i += m[1].length; continue; }
      throw new Error('bad token ' + ch);
    }
    return t;
  }

  // ---------- parser ----------
  function parse(src) {
    const tk = tokenize(src); let p = 0;
    const peek = () => tk[p], next = () => tk[p++];
    const isOp = (v) => tk[p] && tk[p].t === 'op' && tk[p].v === v;
    function cmp() { let l = cat(); while (tk[p] && tk[p].t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(tk[p].v)) { const op = next().v; l = { k: 'bin', op, l, r: cat() }; } return l; }
    function cat() { let l = add(); while (isOp('&')) { next(); l = { k: 'bin', op: '&', l, r: add() }; } return l; }
    function add() { let l = mul(); while (isOp('+') || isOp('-')) { const op = next().v; l = { k: 'bin', op, l, r: mul() }; } return l; }
    function mul() { let l = pow(); while (isOp('*') || isOp('/')) { const op = next().v; l = { k: 'bin', op, l, r: pow() }; } return l; }
    function pow() { let l = unary(); while (isOp('^')) { next(); l = { k: 'bin', op: '^', l, r: unary() }; } return l; }
    function unary() { if (isOp('-')) { next(); return { k: 'neg', e: unary() }; } if (isOp('+')) { next(); return unary(); } return post(); }
    function post() { let e = prim(); while (isOp('%')) { next(); e = { k: 'bin', op: '/', l: e, r: { k: 'num', v: 100 } }; } return e; }
    function prim() {
      const x = next();
      if (!x) throw new Error('unexpected end');
      if (x.t === 'num') return { k: 'num', v: x.v };
      if (x.t === 'str') return { k: 'str', v: x.v };
      if (x.t === 'bool') return { k: 'bool', v: x.v };
      if (x.t === 'err') return { k: 'err', v: x.v };
      if (x.t === 'ref') return { k: 'ref', sheet: x.sheet, c: x.c, r: x.r };
      if (x.t === 'range') return { k: 'range', sheet: x.sheet, a: x.a, b: x.b, whole: x.whole };
      if (x.t === 'name') return { k: 'name', v: x.v };
      if (x.t === 'fn') {
        next(); // (
        const args = [];
        if (isOp(')')) next();
        else for (;;) {
          if (isOp(',') || isOp(';')) args.push({ k: 'empty' }); else if (isOp(')')) { args.push({ k: 'empty' }); } else args.push(cmp());
          if (isOp(',') || isOp(';')) { next(); continue; }
          if (isOp(')')) { next(); break; }
          throw new Error('expected )');
        }
        return { k: 'fn', name: x.v, args };
      }
      if (x.t === 'op' && x.v === '(') { const e = cmp(); if (!isOp(')')) throw new Error('expected )'); next(); return e; }
      throw new Error('unexpected ' + JSON.stringify(x));
    }
    const ast = cmp();
    if (p < tk.length) throw new Error('trailing input');
    return ast;
  }

  // ---------- helpers ----------
  const isErr = (v) => v instanceof FErr;
  const isRange = (v) => v && v.range === true;
  function toNum(v) {
    if (isErr(v)) return v;
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (v === '' || v == null) return 0;
    const n = Number(String(v).replace(/,/g, ''));
    if (Number.isFinite(n)) return n;
    if (/^\s*[-+]?\d+(\.\d+)?%\s*$/.test(v)) return parseFloat(v) / 100;
    return E.VALUE;
  }
  const toStr = (v) => (isErr(v) ? v.code : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v == null ? '' : typeof v === 'number' ? String(Math.round(v * 1e12) / 1e12) : String(v));
  const toBool = (v) => { if (isErr(v)) return v; if (typeof v === 'string') { if (/^true$/i.test(v)) return true; if (/^false$/i.test(v)) return false; const n = Number(v); return v === '' ? false : Number.isFinite(n) ? n !== 0 : E.VALUE; } return !!v; };
  const flat = (args) => { const out = []; for (const a of args) { if (isRange(a)) a.rows.forEach((r) => r.forEach((v) => out.push({ v, fromRange: true }))); else out.push({ v: a, fromRange: false }); } return out; };
  // numeric values for aggregation: ranges ignore text/bool/blank, direct args coerce
  function nums(args) {
    const out = [];
    for (const { v, fromRange } of flat(args)) {
      if (isErr(v)) return v;
      if (fromRange) { if (typeof v === 'number') out.push(v); }
      else if (v === '' || v == null) continue;
      else { const n = toNum(v); if (isErr(n)) return n; out.push(n); }
    }
    return out;
  }
  const cmpVals = (a, b) => {
    const ta = typeof a === 'number' ? 0 : typeof a === 'string' ? 1 : 2, tb = typeof b === 'number' ? 0 : typeof b === 'string' ? 1 : 2;
    if (a === '' && typeof b === 'number') a = 0; if (b === '' && typeof a === 'number') b = 0;
    if (typeof a === 'string' && typeof b === 'string') { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; }
    if (ta !== tb) return ta - tb;
    return a < b ? -1 : a > b ? 1 : 0;
  };
  function matchCrit(crit) {
    if (typeof crit === 'number') return (v) => typeof v === 'number' && v === crit;
    let s = String(crit), op = '=';
    const m = /^(<=|>=|<>|<|>|=)(.*)$/.exec(s);
    if (m) { op = m[1]; s = m[2]; }
    const n = s !== '' && Number.isFinite(Number(s)) ? Number(s) : null;
    return (v) => {
      let r;
      if (n !== null && (typeof v === 'number' || (typeof v === 'string' && v !== '' && Number.isFinite(Number(v))))) { const x = Number(v); r = op === '=' ? x === n : op === '<>' ? x !== n : op === '<' ? x < n : op === '>' ? x > n : op === '<=' ? x <= n : x >= n; }
      else if (op === '=' || op === '<>') { const re = new RegExp('^' + s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i'); const t = re.test(toStr(v)); r = op === '=' ? t : !t; }
      else { const c = cmpVals(v, s); r = op === '<' ? c < 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : c >= 0; }
      return r;
    };
  }
  const DAY = 86400000, EPOCH = Date.UTC(1899, 11, 30);
  const serialToDate = (n) => new Date(EPOCH + Math.round(n * DAY));
  const dateToSerial = (d) => (d.getTime() - EPOCH) / DAY;
  const round = (n, d) => { const f = Math.pow(10, d); return Math.round((n + Number.EPSILON * Math.sign(n)) * f) / f; };

  // ---------- functions ----------
  // Each entry takes already-evaluated args (ranges as {range,rows}); lazy ones are handled in evalNode.
  const F = {};
  const num1 = (fn) => (a) => { const n = toNum(a[0]); return isErr(n) ? n : fn(n); };
  Object.assign(F, {
    SUM: (a) => { const n = nums(a); return isErr(n) ? n : n.reduce((x, y) => x + y, 0); },
    AVERAGE: (a) => { const n = nums(a); return isErr(n) ? n : n.length ? n.reduce((x, y) => x + y, 0) / n.length : E.DIV0; },
    MIN: (a) => { const n = nums(a); return isErr(n) ? n : n.length ? Math.min(...n) : 0; },
    MAX: (a) => { const n = nums(a); return isErr(n) ? n : n.length ? Math.max(...n) : 0; },
    COUNT: (a) => flat(a).filter((x) => typeof x.v === 'number' || (!x.fromRange && x.v !== '' && !isErr(toNum(x.v)))).length,
    COUNTA: (a) => flat(a).filter((x) => x.v !== '' && x.v != null).length,
    COUNTBLANK: (a) => flat(a).filter((x) => x.v === '' || x.v == null).length,
    PRODUCT: (a) => { const n = nums(a); return isErr(n) ? n : n.length ? n.reduce((x, y) => x * y, 1) : 0; },
    ABS: num1(Math.abs), SQRT: num1((n) => (n < 0 ? E.NUM : Math.sqrt(n))), EXP: num1(Math.exp), LN: num1((n) => (n <= 0 ? E.NUM : Math.log(n))), LOG10: num1((n) => (n <= 0 ? E.NUM : Math.log10(n))),
    SIN: num1(Math.sin), COS: num1(Math.cos), TAN: num1(Math.tan), ATAN: num1(Math.atan), ASIN: num1(Math.asin), ACOS: num1(Math.acos), DEGREES: num1((n) => n * 180 / Math.PI), RADIANS: num1((n) => n * Math.PI / 180),
    INT: num1(Math.floor), SIGN: num1(Math.sign), FACT: num1((n) => { if (n < 0) return E.NUM; let r = 1; for (let i = 2; i <= Math.floor(n); i++) r *= i; return r; }),
    PI: () => Math.PI, RAND: () => Math.random(),
    RANDBETWEEN: (a) => { const lo = toNum(a[0]), hi = toNum(a[1]); return Math.floor(lo + Math.random() * (hi - lo + 1)); },
    ATAN2: (a) => Math.atan2(toNum(a[1]), toNum(a[0])),
    LOG: (a) => { const n = toNum(a[0]), b = a.length > 1 ? toNum(a[1]) : 10; return n <= 0 || b <= 0 ? E.NUM : Math.log(n) / Math.log(b); },
    POWER: (a) => { const r = Math.pow(toNum(a[0]), toNum(a[1])); return Number.isFinite(r) ? r : E.NUM; },
    MOD: (a) => { const n = toNum(a[0]), d = toNum(a[1]); return d === 0 ? E.DIV0 : n - d * Math.floor(n / d); },
    ROUND: (a) => { const n = toNum(a[0]); return isErr(n) ? n : round(n, a.length > 1 ? toNum(a[1]) : 0); },
    ROUNDUP: (a) => { const n = toNum(a[0]), f = Math.pow(10, a.length > 1 ? toNum(a[1]) : 0); return Math.sign(n) * Math.ceil(Math.abs(n) * f - 1e-9) / f; },
    ROUNDDOWN: (a) => { const n = toNum(a[0]), f = Math.pow(10, a.length > 1 ? toNum(a[1]) : 0); return Math.sign(n) * Math.floor(Math.abs(n) * f + 1e-9) / f; },
    TRUNC: (a) => { const n = toNum(a[0]), f = Math.pow(10, a.length > 1 ? toNum(a[1]) : 0); return Math.trunc(n * f) / f; },
    CEILING: (a) => { const n = toNum(a[0]), s = a.length > 1 ? toNum(a[1]) : 1; return s === 0 ? 0 : Math.ceil(n / s) * s; },
    FLOOR: (a) => { const n = toNum(a[0]), s = a.length > 1 ? toNum(a[1]) : 1; return s === 0 ? E.DIV0 : Math.floor(n / s) * s; },
    GCD: (a) => { const n = nums(a); if (isErr(n)) return n; const g = (x, y) => (y ? g(y, x % y) : x); return n.reduce((x, y) => g(Math.abs(x), Math.abs(y))); },
    LCM: (a) => { const n = nums(a); if (isErr(n)) return n; const g = (x, y) => (y ? g(y, x % y) : x); return n.reduce((x, y) => Math.abs(x * y) / g(x, y)); },
    MEDIAN: (a) => { const n = nums(a); if (isErr(n)) return n; if (!n.length) return E.NUM; n.sort((x, y) => x - y); const m = n.length >> 1; return n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2; },
    MODE: (a) => { const n = nums(a); if (isErr(n)) return n; const c = new Map(); n.forEach((x) => c.set(x, (c.get(x) || 0) + 1)); let best = E.NA, bc = 1; c.forEach((v, k) => { if (v > bc) { bc = v; best = k; } }); return best; },
    VAR: (a) => { const n = nums(a); if (isErr(n)) return n; if (n.length < 2) return E.DIV0; const m = n.reduce((x, y) => x + y) / n.length; return n.reduce((s, x) => s + (x - m) ** 2, 0) / (n.length - 1); },
    VARP: (a) => { const n = nums(a); if (isErr(n)) return n; if (!n.length) return E.DIV0; const m = n.reduce((x, y) => x + y) / n.length; return n.reduce((s, x) => s + (x - m) ** 2, 0) / n.length; },
    LARGE: (a) => { const n = nums([a[0]]); const k = toNum(a[1]); if (isErr(n)) return n; n.sort((x, y) => y - x); return k >= 1 && k <= n.length ? n[k - 1] : E.NUM; },
    SMALL: (a) => { const n = nums([a[0]]); const k = toNum(a[1]); if (isErr(n)) return n; n.sort((x, y) => x - y); return k >= 1 && k <= n.length ? n[k - 1] : E.NUM; },
    RANK: (a) => { const x = toNum(a[0]), n = nums([a[1]]); if (isErr(n)) return n; const asc = a.length > 2 && toNum(a[2]) !== 0; if (!n.includes(x)) return E.NA; return 1 + n.filter((y) => (asc ? y < x : y > x)).length; },
    SUMPRODUCT: (a) => { const arrs = a.map((r) => (isRange(r) ? r.rows.flat() : [r])); const len = arrs[0].length; if (arrs.some((x) => x.length !== len)) return E.VALUE; let s = 0; for (let i = 0; i < len; i++) { let p = 1; for (const arr of arrs) p *= typeof arr[i] === 'number' ? arr[i] : 0; s += p; } return s; },
    SUMIF: (a) => { const rng = a[0].rows.flat(), sum = a.length > 2 ? a[2].rows.flat() : rng, f = matchCrit(a[1]); let s = 0; rng.forEach((v, i) => { if (f(v) && typeof sum[i] === 'number') s += sum[i]; }); return s; },
    COUNTIF: (a) => { const f = matchCrit(a[1]); return a[0].rows.flat().filter((v) => v !== '' && f(v)).length; },
    AVERAGEIF: (a) => { const rng = a[0].rows.flat(), avg = a.length > 2 ? a[2].rows.flat() : rng, f = matchCrit(a[1]); let s = 0, c = 0; rng.forEach((v, i) => { if (f(v) && typeof avg[i] === 'number') { s += avg[i]; c++; } }); return c ? s / c : E.DIV0; },
    SUMIFS: (a) => { const sum = a[0].rows.flat(); const conds = []; for (let i = 1; i < a.length; i += 2) conds.push([a[i].rows.flat(), matchCrit(a[i + 1])]); let s = 0; sum.forEach((v, i) => { if (typeof v === 'number' && conds.every(([r, f]) => f(r[i]))) s += v; }); return s; },
    COUNTIFS: (a) => { const conds = []; for (let i = 0; i < a.length; i += 2) conds.push([a[i].rows.flat(), matchCrit(a[i + 1])]); return conds[0][0].filter((_, i) => conds.every(([r, f]) => f(r[i]))).length; },
    MAXIFS: (a) => { const vals = a[0].rows.flat(); const conds = []; for (let i = 1; i < a.length; i += 2) conds.push([a[i].rows.flat(), matchCrit(a[i + 1])]); const m = vals.filter((v, i) => typeof v === 'number' && conds.every(([r, f]) => f(r[i]))); return m.length ? Math.max(...m) : 0; },
    MINIFS: (a) => { const vals = a[0].rows.flat(); const conds = []; for (let i = 1; i < a.length; i += 2) conds.push([a[i].rows.flat(), matchCrit(a[i + 1])]); const m = vals.filter((v, i) => typeof v === 'number' && conds.every(([r, f]) => f(r[i]))); return m.length ? Math.min(...m) : 0; },
    // logic
    AND: (a) => { for (const { v } of flat(a)) { const b = toBool(v); if (isErr(b)) return b; if (!b) return false; } return true; },
    OR: (a) => { for (const { v } of flat(a)) { const b = toBool(v); if (isErr(b)) return b; if (b) return true; } return false; },
    XOR: (a) => flat(a).filter(({ v }) => toBool(v) === true).length % 2 === 1,
    NOT: (a) => { const b = toBool(a[0]); return isErr(b) ? b : !b; },
    TRUE: () => true, FALSE: () => false,
    // text
    CONCATENATE: (a) => flat(a).map((x) => toStr(x.v)).join(''), CONCAT: (a) => flat(a).map((x) => toStr(x.v)).join(''),
    TEXTJOIN: (a) => { const d = toStr(a[0]), skip = toBool(a[1]) === true; return flat(a.slice(2)).map((x) => x.v).filter((v) => !(skip && v === '')).map(toStr).join(d); },
    LEFT: (a) => toStr(a[0]).slice(0, a.length > 1 ? toNum(a[1]) : 1),
    RIGHT: (a) => { const s = toStr(a[0]), n = a.length > 1 ? toNum(a[1]) : 1; return n === 0 ? '' : s.slice(-n); },
    MID: (a) => toStr(a[0]).substr(toNum(a[1]) - 1, toNum(a[2])),
    LEN: (a) => toStr(a[0]).length, UPPER: (a) => toStr(a[0]).toUpperCase(), LOWER: (a) => toStr(a[0]).toLowerCase(),
    PROPER: (a) => toStr(a[0]).toLowerCase().replace(/(^|[^a-z])([a-z])/g, (m, p, c) => p + c.toUpperCase()),
    TRIM: (a) => toStr(a[0]).trim().replace(/\s+/g, ' '),
    SUBSTITUTE: (a) => { const s = toStr(a[0]), f = toStr(a[1]), r = toStr(a[2]); if (!f) return s; if (a.length > 3) { let n = toNum(a[3]), idx = -1; while (n-- > 0) idx = s.indexOf(f, idx + 1); return idx < 0 ? s : s.slice(0, idx) + r + s.slice(idx + f.length); } return s.split(f).join(r); },
    REPLACE: (a) => { const s = toStr(a[0]), st = toNum(a[1]) - 1; return s.slice(0, st) + toStr(a[3]) + s.slice(st + toNum(a[2])); },
    FIND: (a) => { const i = toStr(a[1]).indexOf(toStr(a[0]), a.length > 2 ? toNum(a[2]) - 1 : 0); return i < 0 ? E.VALUE : i + 1; },
    SEARCH: (a) => { const i = toStr(a[1]).toLowerCase().indexOf(toStr(a[0]).toLowerCase(), a.length > 2 ? toNum(a[2]) - 1 : 0); return i < 0 ? E.VALUE : i + 1; },
    REPT: (a) => toStr(a[0]).repeat(Math.max(0, toNum(a[1]))),
    EXACT: (a) => toStr(a[0]) === toStr(a[1]),
    VALUE: (a) => { const n = toNum(a[0]); return n; },
    CHAR: (a) => String.fromCharCode(toNum(a[0])), CODE: (a) => toStr(a[0]).charCodeAt(0) || E.VALUE,
    T: (a) => (typeof a[0] === 'string' ? a[0] : ''), N: (a) => (typeof a[0] === 'number' ? a[0] : a[0] === true ? 1 : 0),
    TEXT: (a) => formatValue(a[0], toStr(a[1])),
    // lookup
    VLOOKUP: (a) => { const t = a[1].rows, col = toNum(a[2]), exact = a.length > 3 && toBool(a[3]) === false; if (col < 1 || col > (t[0] || []).length) return E.REF; if (exact) { const f = t.find((r) => cmpVals(r[0], a[0]) === 0 && (typeof r[0] === typeof a[0] || toStr(r[0]).toLowerCase() === toStr(a[0]).toLowerCase())); return f ? f[col - 1] : E.NA; } let best = null; for (const r of t) { if (cmpVals(r[0], a[0]) <= 0) best = r; else break; } return best ? best[col - 1] : E.NA; },
    HLOOKUP: (a) => { const t = a[1].rows, row = toNum(a[2]), exact = a.length > 3 && toBool(a[3]) === false; if (row < 1 || row > t.length) return E.REF; const first = t[0]; let idx = -1; if (exact) idx = first.findIndex((v) => cmpVals(v, a[0]) === 0); else first.forEach((v, i) => { if (cmpVals(v, a[0]) <= 0) idx = i; }); return idx < 0 ? E.NA : t[row - 1][idx]; },
    LOOKUP: (a) => { const v = a[1].rows.flat(), res = a.length > 2 ? a[2].rows.flat() : v; let idx = -1; v.forEach((x, i) => { if (cmpVals(x, a[0]) <= 0 && x !== '') idx = i; }); return idx < 0 ? E.NA : res[idx]; },
    XLOOKUP: (a) => { const v = a[1].rows.flat(), res = a[2].rows.flat(); const i = v.findIndex((x) => cmpVals(x, a[0]) === 0); return i < 0 ? (a.length > 3 ? a[3] : E.NA) : res[i]; },
    MATCH: (a) => { const v = a[1].rows.flat(), type = a.length > 2 ? toNum(a[2]) : 1; if (type === 0) { const i = v.findIndex((x) => cmpVals(x, a[0]) === 0); return i < 0 ? E.NA : i + 1; } let idx = -1; v.forEach((x, i) => { if (type > 0 ? cmpVals(x, a[0]) <= 0 : cmpVals(x, a[0]) >= 0) idx = i; }); return idx < 0 ? E.NA : idx + 1; },
    INDEX: (a) => { const rows = isRange(a[0]) ? a[0].rows : [[a[0]]]; let r = toNum(a[1]), c = a.length > 2 ? toNum(a[2]) : (rows.length === 1 ? 0 : 1); if (rows.length === 1 && a.length === 2) { c = r; r = 1; } if (r === 0) r = 1; if (c === 0) c = 1; const row = rows[r - 1]; return row && row[c - 1] !== undefined ? row[c - 1] : E.REF; },
    ROWS: (a) => (isRange(a[0]) ? a[0].rows.length : 1), COLUMNS: (a) => (isRange(a[0]) ? a[0].rows[0].length : 1),
    // info
    ISNUMBER: (a) => typeof a[0] === 'number', ISTEXT: (a) => typeof a[0] === 'string' && a[0] !== '', ISBLANK: (a) => a[0] === '' || a[0] == null, ISERROR: (a) => isErr(a[0]), ISNA: (a) => isErr(a[0]) && a[0] === E.NA,
    ISEVEN: (a) => Math.floor(toNum(a[0])) % 2 === 0, ISODD: (a) => Math.abs(Math.floor(toNum(a[0]))) % 2 === 1, ISLOGICAL: (a) => typeof a[0] === 'boolean',
    NA: () => E.NA,
    // date
    TODAY: () => Math.floor(dateToSerial(new Date(Date.UTC(...(() => { const n = new Date(); return [n.getFullYear(), n.getMonth(), n.getDate()]; })())))),
    NOW: () => { const n = new Date(); return dateToSerial(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate(), n.getHours(), n.getMinutes(), n.getSeconds()))); },
    DATE: (a) => dateToSerial(new Date(Date.UTC(toNum(a[0]), toNum(a[1]) - 1, toNum(a[2])))),
    YEAR: (a) => serialToDate(toNum(a[0])).getUTCFullYear(), MONTH: (a) => serialToDate(toNum(a[0])).getUTCMonth() + 1, DAY: (a) => serialToDate(toNum(a[0])).getUTCDate(),
    HOUR: (a) => serialToDate(toNum(a[0])).getUTCHours(), MINUTE: (a) => serialToDate(toNum(a[0])).getUTCMinutes(), SECOND: (a) => serialToDate(toNum(a[0])).getUTCSeconds(),
    WEEKDAY: (a) => { const d = serialToDate(toNum(a[0])).getUTCDay(), t = a.length > 1 ? toNum(a[1]) : 1; return t === 2 ? ((d + 6) % 7) + 1 : t === 3 ? (d + 6) % 7 : d + 1; },
    DAYS: (a) => toNum(a[0]) - toNum(a[1]),
    EDATE: (a) => { const d = serialToDate(toNum(a[0])); return dateToSerial(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + toNum(a[1]), d.getUTCDate()))); },
    DATEVALUE: (a) => { const t = Date.parse(toStr(a[0]) + ' UTC'); return Number.isNaN(t) ? E.VALUE : Math.floor((t - EPOCH) / DAY); },
    // finance
    PMT: (a) => { const r = toNum(a[0]), n = toNum(a[1]), pv = toNum(a[2]), fv = a.length > 3 ? toNum(a[3]) : 0; return r === 0 ? -(pv + fv) / n : -(r * (pv * Math.pow(1 + r, n) + fv)) / (Math.pow(1 + r, n) - 1); },
    FV: (a) => { const r = toNum(a[0]), n = toNum(a[1]), p = toNum(a[2]), pv = a.length > 3 ? toNum(a[3]) : 0; return r === 0 ? -(pv + p * n) : -(pv * Math.pow(1 + r, n) + p * (Math.pow(1 + r, n) - 1) / r); },
    PV: (a) => { const r = toNum(a[0]), n = toNum(a[1]), p = toNum(a[2]), fv = a.length > 3 ? toNum(a[3]) : 0; return r === 0 ? -(fv + p * n) : -(fv + p * (Math.pow(1 + r, n) - 1) / r) / Math.pow(1 + r, n); },
    NPV: (a) => { const r = toNum(a[0]), v = nums(a.slice(1)); return v.reduce((s, x, i) => s + x / Math.pow(1 + r, i + 1), 0); },
    IRR: (a) => { const v = nums([a[0]]); let r = 0.1; for (let i = 0; i < 100; i++) { let f = 0, d = 0; v.forEach((x, k) => { f += x / Math.pow(1 + r, k); d -= k * x / Math.pow(1 + r, k + 1); }); if (Math.abs(f) < 1e-9) return r; if (!d) break; r -= f / d; } return E.NUM; }
  });
  F['STDEV'] = F['STDEV.S'] = (a) => { const v = F.VAR(a); return isErr(v) ? v : Math.sqrt(v); };
  F['STDEVP'] = F['STDEV.P'] = (a) => { const v = F.VARP(a); return isErr(v) ? v : Math.sqrt(v); };
  F['VAR.S'] = F.VAR; F['VAR.P'] = F.VARP; F['CEILING.MATH'] = F.CEILING; F['FLOOR.MATH'] = F.FLOOR;

  // ---------- evaluator ----------
  // ctx: { getCell(sheetOrNull, 'A1') -> value, sheet?: current sheet name, row, col (for ROW()/COLUMN()), names? }
  function rangeValue(node, ctx) {
    const c1 = colToNum(node.a[0]), c2 = colToNum(node.b[0]), r1 = Math.min(node.a[1], node.b[1]), r2 = Math.min(Math.max(node.a[1], node.b[1]), ctx.maxRow || 2000);
    const rows = [];
    for (let r = r1; r <= r2; r++) { const row = []; for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) row.push(ctx.getCell(node.sheet || null, numToCol(c) + r)); rows.push(row); }
    return { range: true, rows };
  }
  function evalNode(n, ctx) {
    switch (n.k) {
      case 'num': case 'str': case 'bool': return n.v;
      case 'err': return n.v;
      case 'empty': return '';
      case 'ref': return ctx.getCell(n.sheet || null, n.c + n.r);
      case 'range': return rangeValue(n, ctx);
      case 'name': return (ctx.names && ctx.names[n.v] !== undefined) ? ctx.names[n.v] : E.NAME;
      case 'neg': { const v = scalar(evalNode(n.e, ctx)); const x = toNum(v); return isErr(x) ? x : -x; }
      case 'bin': {
        const l = scalar(evalNode(n.l, ctx)), r = scalar(evalNode(n.r, ctx));
        if (isErr(l)) return l; if (isErr(r)) return r;
        if (n.op === '&') return toStr(l) + toStr(r);
        if (['=', '<>', '<', '>', '<=', '>='].includes(n.op)) { const c = cmpVals(l, r); return n.op === '=' ? c === 0 : n.op === '<>' ? c !== 0 : n.op === '<' ? c < 0 : n.op === '>' ? c > 0 : n.op === '<=' ? c <= 0 : c >= 0; }
        const a = toNum(l), b = toNum(r); if (isErr(a)) return a; if (isErr(b)) return b;
        if (n.op === '+') return a + b; if (n.op === '-') return a - b; if (n.op === '*') return a * b;
        if (n.op === '/') return b === 0 ? E.DIV0 : a / b;
        const p = Math.pow(a, b); return Number.isFinite(p) ? p : E.NUM;
      }
      case 'fn': return callFn(n, ctx);
      default: return E.VALUE;
    }
  }
  const scalar = (v) => (isRange(v) ? (v.rows[0] && v.rows[0][0] !== undefined ? v.rows[0][0] : '') : v);
  function callFn(n, ctx) {
    const name = n.name;
    // lazy functions
    if (name === 'IF') { const c = toBool(scalar(evalNode(n.args[0], ctx))); if (isErr(c)) return c; if (c) return n.args[1] ? scalar(evalNode(n.args[1], ctx)) : true; return n.args[2] ? scalar(evalNode(n.args[2], ctx)) : false; }
    if (name === 'IFERROR') { const v = scalar(evalNode(n.args[0], ctx)); return isErr(v) ? scalar(evalNode(n.args[1], ctx)) : v; }
    if (name === 'IFNA') { const v = scalar(evalNode(n.args[0], ctx)); return v === E.NA ? scalar(evalNode(n.args[1], ctx)) : v; }
    if (name === 'IFS') { for (let i = 0; i + 1 < n.args.length; i += 2) { const c = toBool(scalar(evalNode(n.args[i], ctx))); if (isErr(c)) return c; if (c) return scalar(evalNode(n.args[i + 1], ctx)); } return E.NA; }
    if (name === 'SWITCH') { const v = scalar(evalNode(n.args[0], ctx)); for (let i = 1; i + 1 < n.args.length; i += 2) if (cmpVals(v, scalar(evalNode(n.args[i], ctx))) === 0) return scalar(evalNode(n.args[i + 1], ctx)); return n.args.length % 2 === 0 ? scalar(evalNode(n.args[n.args.length - 1], ctx)) : E.NA; }
    if (name === 'CHOOSE') { const i = toNum(scalar(evalNode(n.args[0], ctx))); return i >= 1 && i < n.args.length ? scalar(evalNode(n.args[i], ctx)) : E.VALUE; }
    if (name === 'ROW') { if (n.args.length && n.args[0].k === 'ref') return n.args[0].r; return ctx.row || 1; }
    if (name === 'COLUMN') { if (n.args.length && n.args[0].k === 'ref') return colToNum(n.args[0].c); return ctx.col || 1; }
    const fn = F[name];
    if (!fn) return E.NAME;
    const args = n.args.map((a) => evalNode(a, ctx));
    if (!['COUNT', 'COUNTA', 'COUNTBLANK', 'ISERROR', 'ISNA', 'IFERROR'].includes(name)) { const bad = flat(args).find((x) => isErr(x.v) && !['VLOOKUP', 'MATCH', 'HLOOKUP', 'LOOKUP', 'XLOOKUP', 'INDEX', 'ISERROR'].includes(name)); if (bad && !isRange(args.find((a) => isErr(a)))) return bad.v; }
    for (const a of args) if (isErr(a)) return a;
    try { const r = fn(args.map((a) => (isRange(a) || !Array.isArray(a) ? a : a)), ctx); return r === undefined ? E.VALUE : (typeof r === 'number' && !Number.isFinite(r) ? E.NUM : r); } catch (e) { return E.VALUE; }
  }

  function evaluate(formula, ctx) {
    let src = String(formula == null ? '' : formula).trim();
    if (src.startsWith('=')) src = src.slice(1);
    if (!src) return 0;
    let ast;
    try { ast = parse(src); } catch (e) { return E.NAME; }
    let v = evalNode(ast, ctx);
    v = scalar(v);
    if (v === '' && ast.k === 'ref') v = 0;
    return v;
  }
  // external value: errors become their text code
  const display = (v) => (isErr(v) ? v.code : v);

  // ---------- number formats ----------
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function formatValue(v, fmt) {
    if (isErr(v)) return v.code;
    if (!fmt || /^general$/i.test(fmt)) return typeof v === 'number' ? String(Math.round(v * 1e10) / 1e10) : toStr(v);
    if (fmt === '@') return toStr(v);
    if (typeof v === 'string' && v !== '' && Number.isFinite(Number(v))) v = Number(v);
    if (typeof v !== 'number') return toStr(v);
    const sections = fmt.split(';');
    let f = sections[0];
    if (v < 0 && sections.length > 1) { f = sections[1]; v = -v; } else if (v === 0 && sections.length > 2) f = sections[2];
    f = f.replace(/\[[^\]]*\]/g, '').replace(/\\(.)/g, '$1');
    if (/[ymdhs]/i.test(f.replace(/"[^"]*"/g, '')) && !/[0#]/.test(f.replace(/"[^"]*"/g, '').replace(/[ymdhs]/gi, ''))) {
      const d = serialToDate(v);
      const ampm = /AM\/PM/i.test(f);
      return f.replace(/"([^"]*)"/g, '\u0001$1\u0002').replace(/AM\/PM/gi, ampm ? (d.getUTCHours() >= 12 ? 'PM' : 'AM') : '').replace(/yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|s/gi, (t) => {
        const l = t.toLowerCase(), p = (n) => String(n).padStart(2, '0');
        switch (l) { case 'yyyy': return d.getUTCFullYear(); case 'yy': return p(d.getUTCFullYear() % 100); case 'mmmm': return MONTHS[d.getUTCMonth()]; case 'mmm': return MONTHS[d.getUTCMonth()].slice(0, 3); case 'mm': return p(d.getUTCMonth() + 1); case 'm': return d.getUTCMonth() + 1; case 'dddd': return DAYS[d.getUTCDay()]; case 'ddd': return DAYS[d.getUTCDay()].slice(0, 3); case 'dd': return p(d.getUTCDate()); case 'd': return d.getUTCDate(); case 'hh': return p(ampm ? (d.getUTCHours() % 12) || 12 : d.getUTCHours()); case 'h': return ampm ? (d.getUTCHours() % 12) || 12 : d.getUTCHours(); case 'ss': return p(d.getUTCSeconds()); default: return d.getUTCSeconds(); }
      }).replace(/\u0001|\u0002/g, '');
    }
    const lit = [];
    f = f.replace(/"([^"]*)"/g, (m, s) => { lit.push(s); return '\u0003' + (lit.length - 1) + '\u0004'; });
    const pct = f.includes('%'); if (pct) v *= 100;
    const sci = /0(\.0+)?E[+-]0+/i.exec(f);
    let out;
    if (sci) {
      const dec = (sci[1] || '').length - (sci[1] ? 1 : 0), exp = v === 0 ? 0 : Math.floor(Math.log10(Math.abs(v)));
      const m = v / Math.pow(10, exp);
      out = f.replace(sci[0], m.toFixed(dec) + 'E' + (exp < 0 ? '-' : '+') + String(Math.abs(exp)).padStart(2, '0'));
    } else {
      const m = /([#0,]*[#0])(\.([0#]+))?/.exec(f.replace(/\u0003\d+\u0004/g, (x) => '\u0005'.repeat(x.length)));
      if (!m) return toStr(v);
      const decPlaces = m[3] ? m[3].length : 0, grouping = m[1].includes(',');
      const minInt = (m[1].replace(/,/g, '').match(/0/g) || []).length;
      let s = Math.abs(v).toFixed(decPlaces);
      let [ip, dp] = s.split('.');
      if (m[3]) { const optional = (m[3].match(/#+$/) || [''])[0].length; if (optional) dp = dp.replace(new RegExp('0{0,' + optional + '}$'), ''); }
      ip = ip.padStart(minInt, '0'); if (minInt === 0 && ip === '0') ip = '';
      if (grouping) ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      const body = ip + (dp ? '.' + dp : '');
      const start = f.search(/[#0]/), endIdx = f.length - (f.split('').reverse().join('').search(/[#0]/));
      out = f.slice(0, start) + body + f.slice(endIdx);
      if (v < 0 && sections.length === 1 && Math.abs(v) >= Math.pow(10, -decPlaces) / 2) out = '-' + out;
    }
    return out.replace(/\u0003(\d+)\u0004/g, (m, i) => lit[+i]);
  }

  return { evaluate, parse, display, formatValue, isErr, FErr, E, colToNum, numToCol, functions: Object.keys(F), serialToDate, dateToSerial };
});
