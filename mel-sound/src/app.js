// MelSound Studio Client Application Engine
const { MelSoundProject } = require('./project');
const { MelSoundPlayer } = require('./audio');
const { MelFlsWriter, MelFlsReader } = require('./flp');
const { renderSequenceWav } = require('./wav');

const INSTRUMENTS = [
  { name: 'Kick', wave: 'kick', note: 36 }, { name: 'Snare', wave: 'snare', note: 38 },
  { name: 'Hi-hat', wave: 'hat', note: 42 }, { name: 'Clap', wave: 'clap', note: 39 },
  { name: 'Bass', wave: 'bass', note: 36 }, { name: 'Pluck', wave: 'pluck', note: 60 },
  { name: 'Lead (saw)', wave: 'saw', note: 60 }, { name: 'Square', wave: 'square', note: 60 },
  { name: 'Triangle', wave: 'triangle', note: 60 }, { name: 'Sine', wave: 'sine', note: 60 }
];
const ROLL_TOP = 84; // C6
const ROLL_BOTTOM = 36; // C2
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

let currentProject = null;
let player = new MelSoundPlayer();
let selectedPatternId = null;
let selectedTrackId = null;
let playMode = 'pattern';
let activeTab = 'roll';
let rafId = 0;
const meterLevels = {};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const noteName = (m) => NOTE_NAMES[m % 12] + (Math.floor(m / 12) - 1);

function defaultNoteFor(track) {
  const inst = INSTRUMENTS.find((i) => i.wave === track.wave);
  return track.note || (inst ? inst.note : 60);
}

function ensureProject() {
  if (!currentProject) newProject();
  return currentProject;
}

function updateStatus() {
  const el = $('ms-status');
  if (el) el.textContent = currentProject ? 'MelSound | BPM ' + currentProject.bpm + ' | ' + currentProject.tracks.length + ' channels | ' + currentProject.patterns.length + ' patterns' : 'MelSound | No project open';
  const info = $('ms-project-info');
  if (info) {
    info.innerHTML = currentProject
      ? 'Tempo: ' + currentProject.bpm + ' BPM<br>Channels: ' + currentProject.tracks.length + '<br>Patterns: ' + currentProject.patterns.length + '<br>Song length: ' + currentProject.patternChain.length + ' bar(s)'
      : 'No project';
  }
}

function newProject() {
  stopSequence();
  currentProject = new MelSoundProject();
  const kick = currentProject.addTrack('Kick', 'instrumental', { wave: 'kick' });
  const snare = currentProject.addTrack('Snare', 'instrumental', { wave: 'snare' });
  const hat = currentProject.addTrack('Hi-hat', 'instrumental', { wave: 'hat' });
  const lead = currentProject.addTrack('Lead', 'instrumental', { wave: 'saw' });
  kick.note = 36; snare.note = 38; hat.note = 42; lead.note = 60;
  const pat = currentProject.addPattern('Pattern 1');
  [0, 4, 8, 12].forEach((s) => { pat.steps[kick.id][s] = 36; });
  [4, 12].forEach((s) => { pat.steps[snare.id][s] = 38; });
  [2, 6, 10, 14].forEach((s) => { pat.steps[hat.id][s] = 42; });
  selectedPatternId = pat.id;
  selectedTrackId = kick.id;
  syncControls();
  refreshMelSoundGui();
}

function syncControls() {
  if (!currentProject) return;
  $('ms-bpm').value = currentProject.bpm;
  $('ms-gain').value = Math.round(currentProject.masterGain * 100);
  $('ms-swing').value = Math.round(currentProject.swing * 100);
}

function currentPattern() {
  return currentProject && selectedPatternId ? currentProject.getPattern(selectedPatternId) : null;
}

function refreshMelSoundGui() {
  if (currentProject) {
    // make sure the selection is valid and every track has a row in every pattern
    if (!currentProject.getPattern(selectedPatternId)) selectedPatternId = currentProject.patterns.length ? currentProject.patterns[0].id : null;
    if (!currentProject.tracks.find((t) => t.id === selectedTrackId)) selectedTrackId = currentProject.tracks.length ? currentProject.tracks[0].id : null;
    for (const p of currentProject.patterns) {
      for (const t of currentProject.tracks) if (!Array.isArray(p.steps[t.id])) p.steps[t.id] = new Array(16).fill(0);
    }
  }
  renderInstruments();
  renderPatternsGui();
  renderTracksGui();
  renderChainGui();
  renderRoll();
  renderMixer();
  updateStatus();
}

// ---------- browser ----------
function renderInstruments() {
  const el = $('ms-instruments');
  if (!el || el.dataset.ready) return;
  el.dataset.ready = '1';
  el.innerHTML = INSTRUMENTS.map((i, n) => '<div class="ms-inst" data-i="' + n + '"><span class="ms-inst-dot"></span>' + i.name + '</div>').join('');
  el.addEventListener('click', (ev) => {
    const row = ev.target.closest('.ms-inst');
    if (!row) return;
    const inst = INSTRUMENTS[Number(row.dataset.i)];
    addInstrumentChannel(inst);
  });
}

function addInstrumentChannel(inst) {
  ensureProject();
  const t = currentProject.addTrack(inst.name, 'instrumental', { wave: inst.wave });
  t.note = inst.note;
  selectedTrackId = t.id;
  refreshMelSoundGui();
  try { player.preview(inst.wave, inst.note); } catch (e) { /* audio unavailable */ }
}

// ---------- channel rack ----------
function renderTracksGui() {
  const el = $('ms-tracks');
  if (!el) return;
  const tracks = (currentProject && currentProject.tracks) || [];
  if (tracks.length === 0) {
    el.innerHTML = '<div class="ms-grid-empty">No channels. Pick an instrument from the browser or press + Add.</div>';
    return;
  }
  const pattern = currentPattern();
  const waveOpts = (cur) => ['sine', 'triangle', 'square', 'saw', 'bass', 'pluck', 'kick', 'snare', 'hat', 'clap']
    .map((w) => '<option value="' + w + '"' + (w === cur ? ' selected' : '') + '>' + w + '</option>').join('');
  el.innerHTML = tracks.map((t) => {
    const steps = (pattern && pattern.steps[t.id]) || new Array(16).fill(0);
    const vol = t.volume === undefined ? 1 : t.volume;
    let cells = '';
    for (let s = 0; s < 16; s++) {
      if (s > 0 && s % 4 === 0) cells += '<div class="ms-step-gap"></div>';
      cells += '<button class="ms-step' + (Math.floor(s / 4) % 2 === 0 ? ' ms-beat' : '') + (steps[s] ? ' ms-on' : '') + '" data-track="' + esc(t.id) + '" data-step="' + s + '" title="' + (steps[s] ? noteName(steps[s]) : 'Step ' + (s + 1)) + '"></button>';
    }
    return '<div class="ms-track-row' + (t.id === selectedTrackId ? ' ms-sel' : '') + '" data-id="' + esc(t.id) + '">' +
      '<div class="ms-led ms-mute' + (t.mute ? '' : ' ms-on') + '" data-id="' + esc(t.id) + '" title="Mute / unmute"></div>' +
      '<input type="range" class="ms-track-pan" min="-100" max="100" value="' + Math.round((t.pan || 0) * 100) + '" data-id="' + esc(t.id) + '" title="Pan">' +
      '<input type="range" class="ms-track-vol" min="0" max="200" value="' + Math.round(vol * 100) + '" data-id="' + esc(t.id) + '" title="Volume">' +
      '<div class="ms-track-name" data-id="' + esc(t.id) + '" title="Click to select, double-click to rename">' + esc(t.name || '') + '</div>' +
      '<select class="ms-wave-sel" data-id="' + esc(t.id) + '">' + waveOpts(t.wave || 'triangle') + '</select>' +
      '<div class="ms-steps">' + cells + '</div></div>';
  }).join('');
}

function bindRack() {
  const el = $('ms-tracks');
  el.addEventListener('click', (ev) => {
    const stepBtn = ev.target.closest('.ms-step');
    if (stepBtn) { toggleStepGui(selectedPatternId, stepBtn.dataset.track, Number(stepBtn.dataset.step)); return; }
    const led = ev.target.closest('.ms-mute');
    if (led) { toggleTrackMuteGui(led.dataset.id); return; }
    const name = ev.target.closest('.ms-track-name');
    if (name) { selectTrack(name.dataset.id); }
  });
  el.addEventListener('dblclick', (ev) => {
    const name = ev.target.closest('.ms-track-name');
    if (!name) return;
    const t = currentProject.tracks.find((x) => x.id === name.dataset.id);
    const v = prompt('Channel name', t.name);
    if (v) { currentProject.renameTrack(t.id, v); refreshMelSoundGui(); }
  });
  el.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.classList.contains('ms-track-vol')) setTrackVolumeGui(t.dataset.id, t.value / 100);
    else if (t.classList.contains('ms-track-pan')) currentProject.setTrackPan(t.dataset.id, t.value / 100);
  });
  el.addEventListener('change', (ev) => {
    if (ev.target.classList.contains('ms-wave-sel')) { currentProject.setTrackWave(ev.target.dataset.id, ev.target.value); refreshMelSoundGui(); }
  });
}

function selectTrack(id) {
  selectedTrackId = id;
  renderTracksGui();
  renderRoll();
  const t = currentProject.tracks.find((x) => x.id === id);
  if (t) { try { player.preview(t.wave, defaultNoteFor(t)); } catch (e) { /* no audio */ } }
}

function updateSwingGui(val) {
  ensureProject().setSwing((parseInt(val, 10) || 0) / 100);
}

function setTrackVolumeGui(trackId, value) {
  if (!currentProject) return;
  currentProject.setTrackVolume(trackId, parseFloat(value) || 0);
  if (activeTab === 'mixer') renderMixer();
}

function toggleTrackMuteGui(trackId) {
  if (!currentProject) return;
  const track = currentProject.tracks.find((t) => t.id === trackId);
  if (!track) return;
  currentProject.setTrackMute(trackId, !track.mute);
  renderTracksGui();
  renderMixer();
}

function toggleStepGui(patternId, trackId, stepIdx) {
  if (!currentProject) return;
  const pattern = currentProject.getPattern(patternId);
  const track = currentProject.tracks.find((t) => t.id === trackId);
  if (!pattern || !track) return;
  if (!Array.isArray(pattern.steps[trackId])) pattern.steps[trackId] = new Array(16).fill(0);
  const steps = pattern.steps[trackId];
  const idx = Math.max(0, Math.min(15, stepIdx));
  steps[idx] = steps[idx] ? 0 : defaultNoteFor(track);
  if (steps[idx]) { try { player.preview(track.wave, steps[idx], track.volume); } catch (e) { /* no audio */ } }
  selectedTrackId = trackId;
  renderTracksGui();
  renderRoll();
}

// ---------- piano roll ----------
function renderRoll() {
  const el = $('ms-roll');
  if (!el) return;
  const track = currentProject && currentProject.tracks.find((t) => t.id === selectedTrackId);
  const pattern = currentPattern();
  if (!track || !pattern) {
    el.innerHTML = '<div class="ms-grid-empty">Select a channel and a pattern to edit notes.</div>';
    return;
  }
  const steps = pattern.steps[track.id] || new Array(16).fill(0);
  let keys = '', rows = '';
  for (let m = ROLL_TOP; m >= ROLL_BOTTOM; m--) {
    const black = [1, 3, 6, 8, 10].includes(m % 12);
    keys += '<div class="ms-key ' + (black ? 'ms-key-black' : 'ms-key-white') + '" data-midi="' + m + '">' + (m % 12 === 0 ? noteName(m) : '') + '</div>';
    let cells = '';
    for (let s = 0; s < 16; s++) {
      cells += '<div class="ms-cell' + (s % 4 === 3 ? ' ms-q' : '') + (steps[s] === m ? ' ms-note' : '') + '" data-step="' + s + '" data-midi="' + m + '"></div>';
    }
    rows += '<div class="ms-roll-row ' + (black ? 'ms-black' : 'ms-white') + (m % 12 === 0 ? ' ms-c' : '') + '">' + cells + '</div>';
  }
  let head = '';
  for (let s = 0; s < 16; s++) head += '<div>' + (s % 4 === 0 ? (s / 4 + 1) : '') + '</div>';
  const prevScroll = el.scrollTop;
  el.innerHTML = '<div class="ms-roll-head">' + head + '</div><div class="ms-roll"><div class="ms-keys">' + keys + '</div><div class="ms-roll-grid" id="ms-roll-grid">' + rows + '<div class="ms-playhead" id="ms-roll-playhead" style="display:none"></div></div></div>';
  el.scrollTop = prevScroll || ((ROLL_TOP - 72) * 16);
}

function bindRoll() {
  const el = $('ms-roll');
  el.addEventListener('mousedown', (ev) => {
    const key = ev.target.closest('.ms-key');
    const track = currentProject && currentProject.tracks.find((t) => t.id === selectedTrackId);
    if (key && track) { try { player.preview(track.wave, Number(key.dataset.midi), track.volume); } catch (e) { /* no audio */ } return; }
    const cell = ev.target.closest('.ms-cell');
    const pattern = currentPattern();
    if (!cell || !track || !pattern) return;
    const s = Number(cell.dataset.step), m = Number(cell.dataset.midi);
    const steps = pattern.steps[track.id];
    if (ev.button === 2 || steps[s] === m) steps[s] = 0; else { steps[s] = m; track.note = m; try { player.preview(track.wave, m, track.volume); } catch (e) { /* no audio */ } }
    renderRoll();
    renderTracksGui();
  });
  el.addEventListener('contextmenu', (ev) => ev.preventDefault());
}

// ---------- mixer ----------
function renderMixer() {
  const el = $('ms-mixer');
  if (!el || !currentProject) return;
  const strips = currentProject.tracks.map((t) => {
    return '<div class="ms-strip" data-id="' + esc(t.id) + '"><div class="ms-strip-name">' + esc(t.name) + '</div>' +
      '<input type="range" class="ms-pan-knob" min="-100" max="100" value="' + Math.round((t.pan || 0) * 100) + '" data-pan="' + esc(t.id) + '" title="Pan">' +
      '<div class="ms-fader-wrap"><input type="range" class="ms-fader" orient="vertical" min="0" max="200" value="' + Math.round((t.volume === undefined ? 1 : t.volume) * 100) + '" data-vol="' + esc(t.id) + '"><div class="ms-meter"><div id="ms-meter-' + esc(t.id) + '"></div></div></div>' +
      '<div class="ms-led ms-mute' + (t.mute ? '' : ' ms-on') + '" data-id="' + esc(t.id) + '" title="Mute"></div></div>';
  }).join('');
  el.innerHTML = '<div class="ms-mixer">' + strips +
    '<div class="ms-strip ms-master"><div class="ms-strip-name">Master</div><div class="ms-fader-wrap"><input type="range" class="ms-fader" orient="vertical" min="0" max="150" value="' + Math.round(currentProject.masterGain * 100) + '" data-master="1"><div class="ms-meter"><div id="ms-meter-master"></div></div></div></div></div>';
}

function bindMixer() {
  const el = $('ms-mixer');
  el.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.dataset.vol) { currentProject.setTrackVolume(t.dataset.vol, t.value / 100); renderTracksGui(); }
    else if (t.dataset.pan) { currentProject.setTrackPan(t.dataset.pan, t.value / 100); }
    else if (t.dataset.master) { updateGain(t.value / 100); $('ms-gain').value = t.value; }
  });
  el.addEventListener('click', (ev) => {
    const led = ev.target.closest('.ms-mute');
    if (led) toggleTrackMuteGui(led.dataset.id);
  });
}

function showTab(name) {
  activeTab = name;
  $('ms-roll').style.display = name === 'roll' ? '' : 'none';
  $('ms-mixer').style.display = name === 'mixer' ? '' : 'none';
  $('ms-tab-roll').classList.toggle('ms-tab-on', name === 'roll');
  $('ms-tab-mixer').classList.toggle('ms-tab-on', name === 'mixer');
  if (name === 'mixer') renderMixer(); else renderRoll();
}

// ---------- patterns & playlist ----------
function renderPatternsGui() {
  const sel = $('ms-pattern-select');
  if (!sel) return;
  const patterns = (currentProject && currentProject.patterns) || [];
  sel.innerHTML = patterns.length === 0
    ? '<option value="">No patterns</option>'
    : patterns.map((p) => '<option value="' + esc(p.id) + '"' + (p.id === selectedPatternId ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('');
}

function onPatternSelectGui(value) {
  selectedPatternId = value || null;
  renderTracksGui();
  renderRoll();
}

function addPattern() {
  ensureProject();
  const pattern = currentProject.addPattern('Pattern ' + (currentProject.patterns.length + 1));
  selectedPatternId = pattern.id;
  refreshMelSoundGui();
  return pattern;
}

function clonePatternGui() {
  const src = currentPattern();
  if (!src) return;
  const copy = currentProject.addPattern(src.name + ' copy');
  for (const id of Object.keys(src.steps)) copy.steps[id] = src.steps[id].slice();
  selectedPatternId = copy.id;
  refreshMelSoundGui();
}

function deletePatternGui() {
  if (!currentProject || !selectedPatternId) return;
  currentProject.removePattern(selectedPatternId);
  selectedPatternId = null;
  refreshMelSoundGui();
}

function renderChainGui() {
  const listEl = $('ms-chain-list');
  if (!listEl) return;
  const chainIds = (currentProject && currentProject.patternChain) || [];
  if (chainIds.length === 0) {
    listEl.innerHTML = '<div class="ms-chain-hint">Song is empty. Use "Place pattern" to arrange patterns, then switch to SONG mode and press play.</div>';
    return;
  }
  listEl.innerHTML = chainIds.map((id, i) => {
    const p = currentProject.patterns.find((x) => x.id === id);
    return '<div class="ms-chain-row" data-idx="' + i + '" id="ms-chain-' + i + '"><span>' + (i + 1) + '. ' + esc(p ? p.name : id) + '</span><button class="ms-chain-del" data-idx="' + i + '" title="Remove">&times;</button></div>';
  }).join('');
}

function addSelectedPatternToChain() {
  if (!currentProject) return;
  if (!selectedPatternId) { alert('Select a pattern first.'); return; }
  currentProject.addPatternToChain(selectedPatternId, { allowRepeat: true });
  renderChainGui();
  updateStatus();
}

function removePatternFromChainGui(patternId) {
  if (!currentProject) return;
  if (patternId) currentProject.removePatternFromChain(patternId);
  renderChainGui();
  updateStatus();
}

function removeLastChainEntry() {
  if (!currentProject) return;
  currentProject.removeChainAt(currentProject.patternChain.length - 1);
  renderChainGui();
  updateStatus();
}

function bindChain() {
  $('ms-chain-list').addEventListener('click', (ev) => {
    const del = ev.target.closest('.ms-chain-del');
    if (del) { currentProject.removeChainAt(Number(del.dataset.idx)); renderChainGui(); updateStatus(); return; }
    const row = ev.target.closest('.ms-chain-row');
    if (row) { selectedPatternId = currentProject.patternChain[Number(row.dataset.idx)]; renderPatternsGui(); renderTracksGui(); renderRoll(); }
  });
}

// ---------- tempo / master ----------
function setBpm() {
  const bpm = parseInt($('ms-bpm').value, 10) || 120;
  ensureProject().setBpm(bpm);
  updateStatus();
}

function updateBpm(val) {
  ensureProject().setBpm(parseInt(val, 10) || 120);
  updateStatus();
}

function updateGain(val) {
  ensureProject().setMasterGain(parseFloat(val) || 0);
  player.setMasterGain(currentProject.masterGain);
}

// ---------- tracks ----------
function addTrack() {
  ensureProject();
  const t = currentProject.addTrack('Channel ' + (currentProject.tracks.length + 1), 'instrumental', { wave: 'triangle' });
  t.note = 60;
  selectedTrackId = t.id;
  refreshMelSoundGui();
}

function removeTrack() {
  if (!currentProject || currentProject.tracks.length === 0) return;
  const id = selectedTrackId && currentProject.tracks.find((t) => t.id === selectedTrackId) ? selectedTrackId : currentProject.tracks[currentProject.tracks.length - 1].id;
  currentProject.removeTrack(id);
  selectedTrackId = null;
  refreshMelSoundGui();
}

// ---------- files ----------
function triggerOpen() { $('ms-file-input').click(); }

function handleProjectFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      stopSequence();
      currentProject = MelSoundProject.deserialize(e.target.result);
      if (currentProject.patterns.length === 0) {
        // legacy project without patterns: turn the per-track steps into Pattern 1
        const pat = currentProject.addPattern('Pattern 1');
        for (const t of currentProject.tracks) pat.steps[t.id] = (t.steps || new Array(16).fill(0)).slice(0, 16);
      }
      selectedPatternId = currentProject.patterns[0].id;
      selectedTrackId = currentProject.tracks.length ? currentProject.tracks[0].id : null;
      syncControls();
      refreshMelSoundGui();
    } catch (err) {
      alert('Failed to load MelSound project: ' + err.message);
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function saveProject() {
  if (!currentProject) { alert('Create or open a project first.'); return; }
  downloadBlob(new Blob([currentProject.serialize()], { type: 'application/json' }), 'mel-sound-project.json');
}

function saveFls() {
  if (!currentProject) { alert('Create or open a project first.'); return; }
  const writer = new MelFlsWriter();
  writer.addTempo(currentProject.bpm);
  writer.addKind(currentProject.kind);
  writer.addName('MelSound Project');
  currentProject.instruments.forEach((i) => writer.addInstrument(i));
  currentProject.patterns.forEach((p) => writer.addPattern(p));
  downloadBlob(new Blob([writer.build()], { type: 'application/octet-stream' }), 'mel-sound-project.flp');
}

function openFls(event) {
  const file = event.target.files[0];
  if (!file) return;
  file.arrayBuffer().then((ab) => {
    const parsed = MelFlsReader.parse(new Uint8Array(ab));
    const project = new MelSoundProject({
      bpm: parsed.bpm,
      kind: parsed.kind,
      instruments: (parsed.pluginStates || []).map((i) => ({ id: i.id, name: i.name, type: i.type, params: i.params || {} })),
      patterns: (parsed.patterns || []).map((p) => ({ id: p.id, name: p.name, steps: p.steps || {} })),
      patternChain: []
    });
    // pattern rows reference channels by id: recreate any channel the file mentions
    const ids = new Set();
    project.patterns.forEach((p) => Object.keys(p.steps).forEach((k) => ids.add(k)));
    ids.forEach((id, n) => project.tracks.push({ id, name: 'Channel ' + (n + 1), kind: 'instrumental', lyrics: '', steps: new Array(16).fill(0), volume: 1, mute: false, wave: 'triangle', note: 60 }));
    stopSequence();
    currentProject = project;
    selectedPatternId = project.patterns.length ? project.patterns[0].id : null;
    selectedTrackId = project.tracks.length ? project.tracks[0].id : null;
    syncControls();
    refreshMelSoundGui();
  }).catch((err) => alert('Failed to import FLP: ' + err.message));
  event.target.value = '';
}

// What actually plays: the selected pattern in PAT mode, the playlist in SONG mode
function playbackView() {
  const p = ensureProject();
  let chain = p.patternChain.slice();
  if (playMode === 'pattern' || chain.length === 0) chain = selectedPatternId ? [selectedPatternId] : [];
  return Object.assign({}, p, { patternChain: chain });
}

function saveWav() {
  if (!currentProject) { alert('Create or open a project first.'); return; }
  const wav = renderSequenceWav(playbackView(), 44100);
  downloadBlob(new Blob([wav], { type: 'audio/wav' }), 'mel-sound-export.wav');
}

// ---------- transport ----------
function setPlayMode(mode) {
  playMode = mode;
  $('ms-mode-pat').classList.toggle('ms-mode-on', mode === 'pattern');
  $('ms-mode-song').classList.toggle('ms-mode-on', mode === 'song');
}

function playSequence() {
  const view = playbackView();
  const seq = player.play(view, { loop: playMode === 'pattern' });
  $('ms-btn-play').classList.add('ms-on');
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(tick);
  updateStatus();
  return seq;
}

function stopSequence() {
  player.stop();
  cancelAnimationFrame(rafId);
  const btn = $('ms-btn-play');
  if (btn) btn.classList.remove('ms-on');
  clearPlayhead();
  updateStatus();
}

function clearPlayhead() {
  document.querySelectorAll('.ms-now').forEach((n) => n.classList.remove('ms-now'));
  const ph = $('ms-roll-playhead');
  if (ph) ph.style.display = 'none';
  const time = $('ms-time');
  if (time) time.textContent = '1:01';
}

function tick() {
  const pos = player.position();
  if (!pos) { stopSequence(); return; }
  const step = pos.step;
  const stepInPattern = step % 16;
  const bar = Math.floor(step / 16) + 1;
  $('ms-time').textContent = bar + ':' + String(stepInPattern + 1).padStart(2, '0');
  document.querySelectorAll('.ms-step.ms-now').forEach((n) => n.classList.remove('ms-now'));
  document.querySelectorAll('.ms-step[data-step="' + stepInPattern + '"]').forEach((n) => n.classList.add('ms-now'));
  document.querySelectorAll('.ms-chain-row.ms-now').forEach((n) => n.classList.remove('ms-now'));
  if (playMode === 'song') { const row = $('ms-chain-' + (bar - 1)); if (row) row.classList.add('ms-now'); }
  const ph = $('ms-roll-playhead');
  if (ph && activeTab === 'roll') { ph.style.display = ''; ph.style.left = (stepInPattern * 34 + (pos.time / player.seq.stepDuration - step) * 34) + 'px'; }
  // channel meters: light up when the channel has a note on this step
  if (currentProject) {
    const pattern = playMode === 'song' ? currentProject.getPattern(currentProject.patternChain[bar - 1]) : currentPattern();
    for (const t of currentProject.tracks) {
      const hit = pattern && pattern.steps[t.id] && pattern.steps[t.id][stepInPattern] && !t.mute;
      meterLevels[t.id] = hit ? (t.volume === undefined ? 1 : t.volume) : (meterLevels[t.id] || 0) * 0.88;
      const m = $('ms-meter-' + t.id);
      if (m) m.style.height = Math.min(100, meterLevels[t.id] * 70) + '%';
    }
  }
  rafId = requestAnimationFrame(tick);
}

document.addEventListener('keydown', (ev) => {
  const tag = ev.target && ev.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (ev.code === 'Space') { ev.preventDefault(); if (player.playing) stopSequence(); else playSequence(); }
});

window.addEventListener('DOMContentLoaded', () => {
  bindRack();
  bindRoll();
  bindMixer();
  bindChain();
  newProject();
});
