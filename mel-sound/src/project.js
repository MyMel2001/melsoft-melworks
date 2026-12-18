// MelSound Project Engine - DAW project model with tracks, patterns, instruments and plugins.
class MelSoundProject {
  static trackSeq = 0;
  static patternSeq = 0;
  constructor({ bpm = 120, masterGain = 1, tracks = [], instruments = [], kind = 'instrumental', patterns = [], patternChain = [], swing = 0 } = {}) {
    this.bpm = Math.max(1, Math.min(999, Math.round(Number(bpm) || 120)));
    this.masterGain = Math.max(0, Math.min(10, Number(masterGain) || 1));
    this.tracks = Array.isArray(tracks) ? tracks : [];
    this.instruments = Array.isArray(instruments) ? instruments : [];
    this.kind = kind || 'instrumental';
    this.patterns = Array.isArray(patterns) ? patterns : [];
    this.patternChain = Array.isArray(patternChain) ? patternChain : [];
    this.swing = Math.max(0, Math.min(1, Number(swing) || 0));
    // Keep generated ids unique after loading a project that already contains track-N / pattern-N ids.
    const bump = (list, prefix, key) => {
      for (const item of list) {
        const m = item && typeof item.id === 'string' && item.id.startsWith(prefix) ? Number(item.id.slice(prefix.length)) : NaN;
        if (Number.isFinite(m) && m > MelSoundProject[key]) MelSoundProject[key] = m;
      }
    };
    bump(this.tracks, 'track-', 'trackSeq');
    bump(this.patterns, 'pattern-', 'patternSeq');
  }

  // Summary used by the MCP servers: bpm, kind, counts and total song duration in seconds.
  getSummary() {
    const { buildSequence } = require('./audio');
    return {
      bpm: this.bpm,
      kind: this.kind,
      tracks: this.tracks.length,
      instruments: this.instruments.length,
      patterns: this.patterns.length,
      durationSeconds: this.tracks.length ? buildSequence(this).duration : 0
    };
  }

  static create(kind, bpm) {
    return new MelSoundProject({ bpm, kind: kind || 'instrumental' });
  }

  static deserialize(json) {
    if (!json) throw new Error('Empty project file');
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    const project = new MelSoundProject({
      bpm: data.bpm,
      masterGain: data.masterGain,
      tracks: data.tracks,
      instruments: data.instruments,
      kind: data.kind,
      patterns: data.patterns,
      patternChain: data.patternChain,
      swing: data.swing
    });
    project.meta = data.meta || { source: 'mel-sound' };
    project.patterns = Array.isArray(data.patterns) ? data.patterns : [];
    project.patternChain = Array.isArray(data.patternChain) ? data.patternChain : [];
    project.swing = Math.max(0, Math.min(1, Number(data.swing) || 0));
    return project;
  }

  serialize() {
    return JSON.stringify({
      bpm: this.bpm,
      masterGain: this.masterGain,
      tracks: this.tracks,
      instruments: this.instruments,
      kind: this.kind,
      patterns: this.patterns,
      patternChain: this.patternChain,
      swing: this.swing,
      meta: { source: 'mel-sound' }
    });
  }

  setBpm(bpm) {
    this.bpm = Math.max(1, Math.min(999, Math.round(Number(bpm) || this.bpm)));
    return this.bpm;
  }

  get masterGainValue() {
    return this.masterGain;
  }

  setMasterGain(gain) {
    this.masterGain = Math.max(0, Math.min(10, Number(gain) || 0));
    return this.masterGain;
  }

  setKind(kind) {
    this.kind = kind || 'instrumental';
    return this.kind;
  }

  setSwing(swing) {
    this.swing = Math.max(0, Math.min(1, Number(swing) || 0));
    return this.swing;
  }

  // opts: { wave: 'sine'|'square'|'saw'|'triangle'|'bass'|'pluck'|'kick'|'snare'|'hat'|'clap', pan: -1..1 }
  addTrack(name, kind, opts = {}) {
    const id = 'track-' + (++MelSoundProject.trackSeq);
    const track = {
      id,
      name: name || ('Track ' + (this.tracks.length + 1)),
      kind: kind || 'instrumental',
      lyrics: '',
      steps: new Array(16).fill(0),
      volume: 1,
      mute: false
    };
    if (opts.wave) track.wave = String(opts.wave);
    if (opts.pan !== undefined) track.pan = Math.max(-1, Math.min(1, Number(opts.pan) || 0));
    this.tracks.push(track);
    // existing patterns get an empty row for the new track
    for (const p of this.patterns) {
      if (!Array.isArray(p.steps[id])) p.steps[id] = new Array(16).fill(0);
    }
    return track;
  }

  setTrackWave(trackId, wave) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return false;
    track.wave = String(wave);
    return true;
  }

  setTrackPan(trackId, pan) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return false;
    track.pan = Math.max(-1, Math.min(1, Number(pan) || 0));
    return track.pan;
  }

  renameTrack(trackId, name) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return false;
    track.name = String(name || track.name);
    return true;
  }

  removeTrack(trackId) {
    this.tracks = this.tracks.filter((t) => t.id !== trackId);
    for (const p of this.patterns) delete p.steps[trackId];
  }

  setLyrics(trackId, lyrics) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return false;
    track.lyrics = lyrics || '';
    return true;
  }

  setStep(trackId, step, note) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return false;
    const idx = Math.max(0, Math.min(15, Math.round(step)));
    track.steps[idx] = Math.max(0, Math.min(127, Math.round(Number(note) || 0)));
    return true;
  }

  getStep(trackId, step) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return 0;
    const idx = Math.max(0, Math.min(15, Math.round(step)));
    return track.steps[idx] || 0;
  }

  setStepOnPattern(patternId, trackId, step, note) {
    const pattern = this.getPattern(patternId);
    const track = this.tracks.find((t) => t.id === trackId);
    if (!pattern || !track) return false;
    const steps = pattern.steps[trackId];
    if (!Array.isArray(steps)) return false;
    const idx = Math.max(0, Math.min(15, Math.round(step)));
    steps[idx] = Math.max(0, Math.min(127, Math.round(Number(note) || 0)));
    return true;
  }

  getStepOnPattern(patternId, trackId, step) {
    const pattern = this.getPattern(patternId);
    const track = this.tracks.find((t) => t.id === trackId);
    if (!pattern || !track) return 0;
    const steps = pattern.steps[trackId];
    if (!Array.isArray(steps)) return 0;
    const idx = Math.max(0, Math.min(15, Math.round(step)));
    return steps[idx] || 0;
  }

  setTrackVolume(trackId, volume) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return false;
    track.volume = Math.max(0, Math.min(4, Number(volume) || 0));
    return track.volume;
  }

  setTrackMute(trackId, mute) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return false;
    track.mute = !!mute;
    return track.mute;
  }

  addInstrument(name, type, pluginName, params) {
    const id = 'inst-' + Date.now();
    const instrument = {
      id,
      name: name || 'Instrument',
      type: type || 'synth',
      pluginName: pluginName || '',
      params: params || { cutoff: 2000, resonance: 1, level: 0.8 }
    };
    this.instruments.push(instrument);
    return instrument;
  }

  addPattern(name) {
    const id = 'pattern-' + (++MelSoundProject.patternSeq);
    const pattern = {
      id,
      name: name || ('Pattern ' + (this.patterns.length + 1)),
      steps: {}
    };
    for (const track of this.tracks) {
      pattern.steps[track.id] = new Array(16).fill(0);
    }
    this.patterns.push(pattern);
    return pattern;
  }

  removePattern(patternId) {
    const before = this.patterns.length;
    this.patterns = this.patterns.filter((p) => p.id !== patternId);
    this.patternChain = this.patternChain.filter((id) => id !== patternId);
    return before - this.patterns.length;
  }

  getPattern(patternId) {
    return this.patterns.find((p) => p.id === patternId) || null;
  }

  selectPattern(patternId) {
    const pattern = this.getPattern(patternId);
    return pattern ? pattern.id : null;
  }

  // Playlist semantics: pass { allowRepeat: true } to place the same pattern several times.
  addPatternToChain(patternId, opts = {}) {
    const pattern = this.getPattern(patternId);
    if (!pattern) return false;
    if (!opts.allowRepeat && this.patternChain.indexOf(patternId) !== -1) return false;
    this.patternChain.push(patternId);
    return true;
  }

  removePatternFromChain(patternId) {
    const before = this.patternChain.length;
    this.patternChain = this.patternChain.filter((id) => id !== patternId);
    return before - this.patternChain.length;
  }

  removeChainAt(index) {
    if (index < 0 || index >= this.patternChain.length) return false;
    this.patternChain.splice(index, 1);
    return true;
  }

  moveChainEntry(from, to) {
    const n = this.patternChain.length;
    if (from < 0 || from >= n || to < 0 || to >= n) return false;
    const [id] = this.patternChain.splice(from, 1);
    this.patternChain.splice(to, 0, id);
    return true;
  }

  getPatternChain() {
    return this.patternChain.slice();
  }
}

module.exports = { MelSoundProject };
