// Tiny CommonJS loader so the renderer scripts also run in a plain browser (dev server / web preview).
// In Electron (nodeIntegration) `require` already exists and this file does nothing.
(function () {
  if (typeof window === 'undefined' || typeof window.require === 'function') return;
  // Minimal Buffer for the binary writers (WAV / FLP) when running outside Electron
  if (typeof window.Buffer === 'undefined') {
    class Buf extends Uint8Array {
      static alloc(n) { return new Buf(n); }
      static from(src, enc) {
        if (typeof src === 'string') {
          const bytes = enc === 'ascii' || enc === 'latin1' ? Array.from(src, (c) => c.charCodeAt(0) & 255) : Array.from(new TextEncoder().encode(src));
          return Buf.from(bytes);
        }
        const b = new Buf(src.length);
        b.set(src);
        return b;
      }
      static isBuffer(x) { return x instanceof Buf; }
      static concat(list) {
        const total = list.reduce((n, b) => n + b.length, 0);
        const out = new Buf(total);
        let o = 0;
        for (const b of list) { out.set(b, o); o += b.length; }
        return out;
      }
      get view() { return new DataView(this.buffer, this.byteOffset, this.byteLength); }
      write(str, off = 0) { for (let i = 0; i < str.length; i++) this[off + i] = str.charCodeAt(i) & 255; return str.length; }
      writeUInt16LE(v, o) { this.view.setUint16(o, v, true); return o + 2; }
      writeUInt32LE(v, o) { this.view.setUint32(o, v >>> 0, true); return o + 4; }
      writeInt16LE(v, o) { this.view.setInt16(o, v, true); return o + 2; }
      readUInt16LE(o) { return this.view.getUint16(o, true); }
      readUInt32LE(o) { return this.view.getUint32(o, true); }
      toString(enc, s = 0, e = this.length) { return Array.from(this.subarray(s, e), (c) => String.fromCharCode(c)).join(''); }
    }
    window.Buffer = Buf;
  }
  const cache = {};
  const stubs = {
    fs: { existsSync: () => false, writeFileSync() { throw new Error('File system is not available in the browser'); } },
    path: { join: (...p) => p.join('/'), resolve: (...p) => p.join('/'), basename: (p) => String(p).split('/').pop() },
    os: { tmpdir: () => '/tmp' },
    child_process: { spawn() { throw new Error('ffmpeg is only available in the desktop app'); } },
    zlib: {},
    module: { createRequire: () => window.require },
    electron: {}
  };
  // npm packages that ship a UMD bundle are loaded straight from the dev server's node_modules
  const UMD = { jszip: 'node_modules/jszip/dist/jszip.min.js', 'pdf-lib': 'node_modules/pdf-lib/dist/pdf-lib.min.js' };
  function umd(name) {
    if (cache[name]) return cache[name].exports;
    const xhr = new XMLHttpRequest();
    xhr.open('GET', new URL('/' + UMD[name], location.href).href, false);
    xhr.send();
    if (xhr.status !== 200) throw new Error('Cannot load ' + name);
    const module = { exports: {} };
    cache[name] = module;
    new Function('module', 'exports', xhr.responseText)(module, module.exports);
    return module.exports;
  }
  function load(url) {
    if (cache[url]) return cache[url].exports;
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url, false);
    xhr.send();
    if (xhr.status !== 200) throw new Error('Cannot load module ' + url);
    const module = { exports: {} };
    cache[url] = module;
    const base = url.slice(0, url.lastIndexOf('/') + 1);
    const req = (name) => {
      if (stubs[name]) return stubs[name];
      if (UMD[name]) return umd(name);
      if (name.startsWith('.')) return load(new URL(name.endsWith('.js') ? name : name + '.js', new URL(base, location.href)).href);
      throw new Error('Module not available in the browser: ' + name);
    };
    new Function('module', 'exports', 'require', '__dirname', xhr.responseText + '\n//# sourceURL=' + url)(module, module.exports, req, base);
    return module.exports;
  }
  window.require = (name) => {
    if (stubs[name]) return stubs[name];
    if (UMD[name]) return umd(name);
    return load(new URL(name.endsWith('.js') ? name : name + '.js', location.href).href);
  };
})();
