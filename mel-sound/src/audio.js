// MelSound Audio Engine - WebAudio-backed playback of 16-step patterns.
function noteToFrequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function collectPatternEvents(pattern, tracks, stepDuration, swing) {
  const events = [];
  const patternSteps = pattern ? (pattern.steps || {}) : {};
  for (const track of tracks) {
    if (track.mute) continue;
    const steps = pattern ? (patternSteps[track.id] || new Array(16).fill(0)) : (track.steps || new Array(16).fill(0));
    for (let s = 0; s < 16; s++) {
      const note = steps[s];
      if (!note) continue;
      const shiftedStep = s + (s % 2 === 1 ? swing : 0);
      events.push({ trackId: track.id, patternId: pattern ? pattern.id : null, step: s, shiftedStep, time: shiftedStep * stepDuration, duration: stepDuration * 0.9, midi: note, volume: track.volume === undefined ? 1 : track.volume, wave: track.wave, pan: track.pan || 0 });
    }
  }
  return events;
}

function buildSequence(project) {
  const bpm = (project && project.bpm) ? project.bpm : 120;
  const stepDuration = 60 / (bpm * 4); // 16 steps per bar
  const swing = (project && project.swing) ? project.swing : 0;
  const events = [];
  const tracks = (project && project.tracks) || [];
  const patterns = (project && project.patterns) || [];
  const chain = (project && project.patternChain) || [];
  const passes = chain.length > 0 ? chain.map((id) => patterns.find((p) => p.id === id) || null) : [null];
  let cursor = 0; // song timeline position in steps
  for (const pattern of passes) {
    const patEvents = collectPatternEvents(pattern, tracks, stepDuration, swing);
    for (const e of patEvents) {
      e.time = (cursor + e.shiftedStep) * stepDuration;
      events.push(e);
    }
    cursor += 16;
  }
  let lastEnd = 0;
  for (const e of events) lastEnd = Math.max(lastEnd, e.time + e.duration);
  return { events, stepDuration, bpm, duration: Math.max(lastEnd, cursor * stepDuration), patternCount: passes.length, patterns: passes.filter(Boolean) };
}

class MelSoundPlayer {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sources = [];
    this.voiceCache = new Map();
    this.startTime = 0;
    this.seq = null;
    this.looping = false;
    this.playing = false;
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = (typeof window !== 'undefined') ? (window.AudioContext || window.webkitAudioContext) : null;
      if (!AC) throw new Error('AudioContext unavailable in this environment');
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.8;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  setMasterGain(g) {
    if (this.masterGain) this.masterGain.gain.value = Math.max(0, Math.min(2, g)) * 0.8;
  }

  // Pre-rendered voice buffer (same synth as the WAV exporter)
  voiceBuffer(wave, midi, duration) {
    const { renderVoice } = require('./synth');
    const ctx = this.ctx;
    const key = wave + '|' + midi + '|' + Math.round(duration * 1000);
    let buf = this.voiceCache.get(key);
    if (!buf) {
      const data = renderVoice(wave, noteToFrequency(midi), duration, ctx.sampleRate);
      buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buf.copyToChannel(data, 0);
      this.voiceCache.set(key, buf);
    }
    return buf;
  }

  // Schedule one pass of the project. options.loop repeats the pass until stop().
  play(project, options = {}) {
    const ctx = this.ensureContext();
    this.stop(true);
    const seq = buildSequence(project);
    this.seq = seq;
    this.looping = !!options.loop;
    this.playing = true;
    const lead = 0.05;
    this.startTime = ctx.currentTime + lead;
    this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
    this.masterGain.gain.value = 0.8 * Math.max(0, Math.min(2, (project && project.masterGain) || 1));
    this.scheduleEvents(seq, this.startTime);
    if (this.looping) {
      this.loopTimer = setInterval(() => {
        if (!this.playing) return;
        const passLen = seq.duration;
        const elapsed = ctx.currentTime - this.startTime;
        if (elapsed >= passLen - 0.2) {
          this.startTime += passLen;
          this.scheduleEvents(buildSequence(project), this.startTime);
        }
      }, 50);
    }
    return seq;
  }

  scheduleEvents(seq, at) {
    const ctx = this.ctx;
    for (const e of seq.events) {
      const t0 = at + e.time;
      if (t0 < ctx.currentTime - 0.01) continue;
      let src;
      let outNode;
      const gain = ctx.createGain();
      if (e.wave) {
        src = ctx.createBufferSource();
        src.buffer = this.voiceBuffer(e.wave, e.midi, e.duration);
        gain.gain.value = 0.8 * (e.volume === undefined ? 1 : e.volume);
        src.connect(gain);
        outNode = gain;
      } else {
        // legacy: triangle + sawtooth blend
        src = ctx.createOscillator();
        src.type = 'triangle';
        src.frequency.value = noteToFrequency(e.midi);
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(0.8 * (e.volume || 1), t0 + 0.01);
        gain.gain.linearRampToValueAtTime(0, t0 + e.duration);
        src.connect(gain);
        outNode = gain;
      }
      if (e.pan && ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = Math.max(-1, Math.min(1, e.pan));
        outNode.connect(pan);
        pan.connect(this.masterGain);
      } else {
        outNode.connect(this.masterGain);
      }
      src.start(t0);
      if (!e.wave) src.stop(t0 + e.duration);
      this.sources.push(src);
      src.onended = () => {
        const i = this.sources.indexOf(src);
        if (i >= 0) this.sources.splice(i, 1);
      };
    }
  }

  // Audition a single note (piano roll / channel click)
  preview(wave, midi, volume = 1) {
    const ctx = this.ensureContext();
    const gain = ctx.createGain();
    gain.gain.value = 0.8 * volume;
    const src = ctx.createBufferSource();
    src.buffer = this.voiceBuffer(wave || 'triangle', midi || 60, 0.25);
    src.connect(gain);
    gain.connect(this.masterGain);
    src.start();
  }

  // Current song position in seconds / 16th steps (null when stopped)
  position() {
    if (!this.playing || !this.ctx || !this.seq) return null;
    let t = Math.max(0, this.ctx.currentTime - this.startTime);
    if (!this.looping && t > this.seq.duration) return null;
    if (this.seq.duration > 0) t = t % this.seq.duration;
    return { time: t, step: Math.floor(t / this.seq.stepDuration), stepsPerPass: Math.round(this.seq.duration / this.seq.stepDuration) };
  }

  stop(silent) {
    this.playing = false;
    if (this.loopTimer) { clearInterval(this.loopTimer); this.loopTimer = null; }
    for (const s of this.sources.splice(0)) {
      try { s.onended = null; s.stop(); } catch (e) { /* already stopped */ }
    }
    if (!silent && this.ctx && this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
    }
  }
}

module.exports = { MelSoundPlayer, buildSequence, noteToFrequency };
