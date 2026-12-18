// MelSound sample-level synth voices. Shared by the WebAudio player and the WAV exporter so
// what you hear while editing is what gets exported.
const WAVES = ['sine', 'triangle', 'square', 'saw', 'bass', 'pluck', 'kick', 'snare', 'hat', 'clap'];

function makeNoise(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

function periodic(wave, phase) {
  const p = phase - Math.floor(phase);
  switch (wave) {
    case 'square': return p < 0.5 ? 1 : -1;
    case 'saw': return 2 * p - 1;
    case 'triangle': return 4 * Math.abs(p - 0.5) - 1;
    default: return Math.sin(2 * Math.PI * p);
  }
}

// Returns a Float32Array holding one voice. `duration` (seconds) is the note length; percussion
// voices ignore it and ring for their natural decay.
function renderVoice(wave, freq, duration, sampleRate) {
  const sr = sampleRate || 44100;
  if (wave === 'kick') {
    const n = Math.floor(sr * 0.45);
    const out = new Float32Array(n);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const f = 45 + 110 * Math.exp(-t * 28);
      phase += f / sr;
      out[i] = Math.sin(2 * Math.PI * phase) * Math.exp(-t * 7) * (i < 40 ? i / 40 : 1);
    }
    return out;
  }
  if (wave === 'snare') {
    const n = Math.floor(sr * 0.3);
    const out = new Float32Array(n);
    const noise = makeNoise(7);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      out[i] = (noise() * 0.7 * Math.exp(-t * 18) + Math.sin(2 * Math.PI * 185 * t) * 0.5 * Math.exp(-t * 28)) * 0.9;
    }
    return out;
  }
  if (wave === 'hat') {
    const n = Math.floor(sr * 0.09);
    const out = new Float32Array(n);
    const noise = makeNoise(13);
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const x = noise();
      out[i] = (x - prev) * 0.5 * Math.exp(-(i / sr) * 55); // first difference ~ high-pass
      prev = x;
    }
    return out;
  }
  if (wave === 'clap') {
    const n = Math.floor(sr * 0.25);
    const out = new Float32Array(n);
    const noise = makeNoise(29);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const burst = Math.exp(-((t % 0.012) * 180)) * (t < 0.036 ? 1 : 0);
      out[i] = noise() * (burst * 0.8 + Math.exp(-t * 20) * 0.5) * 0.6;
    }
    return out;
  }
  const dur = Math.max(0.02, duration || 0.25);
  const attack = Math.max(1, Math.floor(0.004 * sr));
  const release = Math.max(1, Math.floor(0.06 * sr));
  const body = Math.max(1, Math.floor(dur * sr));
  const n = body + release;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v;
    let env = Math.min(1, i / attack);
    if (wave === 'bass') {
      v = 0.7 * periodic('saw', freq * t) + 0.5 * Math.sin(2 * Math.PI * (freq / 2) * t);
      env *= Math.exp(-t * 2.2);
    } else if (wave === 'pluck') {
      v = periodic('saw', freq * t) * 0.6 + periodic('triangle', freq * 2 * t) * 0.3;
      env *= Math.exp(-t * 9);
    } else {
      v = periodic(wave, freq * t);
    }
    if (i >= body) env *= 1 - (i - body) / release;
    out[i] = v * env * 0.6;
  }
  return out;
}

module.exports = { WAVES, renderVoice };
