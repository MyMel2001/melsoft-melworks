// MelFilm non-linear editor: project bin, source/program monitors, multi-track timeline, razor, trim, inspector.
// Relies on app.js globals (MelFfmpeg, MelFilmTimeline, getFilePath, tmpPath, currentVideo, updateStatus).

const ED = {
  fps: 30,
  media: [],
  tl: null,
  sel: null,            // { trackId, clipId }
  playhead: 0,          // frames
  playing: false,
  loop: false,
  zoom: 4,              // px per frame
  tool: 'select',
  snap: true,
  undoStack: [],
  redoStack: [],
  src: { media: null, inF: 0, outF: 0 },
  lastTick: 0,
  drag: null,
  mediaSeq: 0
};

const edEl = (id) => document.getElementById(id);
const edEsc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const IMG_RE = /\.(png|jpe?g|gif|webp|bmp)$/i;
const TRACK_H = 46;
const IMAGE_FRAMES = () => ED.fps * 5;

function edInit() {
  ED.tl = MelFilmTimeline.create('Sequence 1', ED.fps);
  ED.tl.addTrack('V1', 'video');
  ED.tl.addTrack('V2', 'video');
  ED.tl.addTrack('A1', 'audio');
  ED.tl.addTrack('A2', 'audio');
  edBindUi();
  edLeftTab('project');
  edRenderAll();
}

// ---------- helpers ----------
function edTimecode(frames, fps) {
  fps = fps || ED.fps;
  frames = Math.max(0, Math.round(frames));
  const f = frames % fps;
  const s = Math.floor(frames / fps) % 60;
  const m = Math.floor(frames / (fps * 60)) % 60;
  const h = Math.floor(frames / (fps * 3600));
  const p = (n) => String(n).padStart(2, '0');
  return p(h) + ':' + p(m) + ':' + p(s) + ':' + p(f);
}

function edFindClip(trackId, clipId) {
  const t = ED.tl.getTrack(trackId);
  return t ? (t.clips.find((c) => c.id === clipId) || null) : null;
}
function edTrackOf(clipId) { return ED.tl.tracks.find((t) => t.clips.some((c) => c.id === clipId)) || null; }
function edLen(c) { return MelFilmTimeline.clipLength(c); }
function edEnd(c) { return (Number(c.start) || 0) + edLen(c); }
function edSelClip() { return ED.sel ? edFindClip(ED.sel.trackId, ED.sel.clipId) : null; }
function edMediaOf(c) { return ED.media.find((m) => m.id === c.mediaId) || ED.media.find((m) => m.path === c.source || m.url === c.source) || null; }
function edSeqEnd() { return ED.tl.tracks.reduce((m, t) => t.clips.reduce((mm, c) => Math.max(mm, edEnd(c)), m), 0); }
function edLinked(c) { return c.link ? ED.tl.tracks.flatMap((t) => t.clips.filter((x) => x.link === c.link)) : [c]; }

// ---------- undo ----------
function edSnapshot() { return JSON.stringify({ tl: ED.tl.toJSON(), sel: ED.sel }); }
function edPush() { ED.undoStack.push(edSnapshot()); if (ED.undoStack.length > 80) ED.undoStack.shift(); ED.redoStack = []; }
function edRestore(json) {
  const s = JSON.parse(json);
  ED.tl = MelFilmTimeline.fromJSON(s.tl);
  ED.sel = s.sel;
  if (ED.sel && !edFindClip(ED.sel.trackId, ED.sel.clipId)) ED.sel = null;
  edRenderAll();
}
function edUndo() { if (!ED.undoStack.length) return; ED.redoStack.push(edSnapshot()); edRestore(ED.undoStack.pop()); }
function edRedo() { if (!ED.redoStack.length) return; ED.undoStack.push(edSnapshot()); edRestore(ED.redoStack.pop()); }

// ---------- media import ----------
function triggerOpen() { edEl('mf-file-input').click(); }

function handleVideoFile(event) {
  const files = Array.from(event.target.files || []);
  files.forEach(edImportFile);
  event.target.value = '';
}

function edImportFile(file) {
  const kind = /^image\//.test(file.type) || IMG_RE.test(file.name) ? 'image' : (/^audio\//.test(file.type) ? 'audio' : 'video');
  const item = { id: 'media-' + (++ED.mediaSeq), name: file.name, path: getFilePath(file), url: URL.createObjectURL(file), kind, duration: 0, width: 0, height: 0, hasAudio: kind !== 'image', thumb: '' };
  const done = () => { ED.media.push(item); edRenderBin(); if (!ED.src.media) edLoadSource(item.id); edStatus(); };
  if (kind === 'image') {
    const img = new Image();
    img.onload = () => { item.width = img.naturalWidth; item.height = img.naturalHeight; item.duration = 5; item.thumb = edThumb(img, img.naturalWidth, img.naturalHeight); done(); };
    img.onerror = () => { item.duration = 5; done(); };
    img.src = item.url;
    return;
  }
  const el = document.createElement(kind === 'audio' ? 'audio' : 'video');
  el.preload = 'auto';
  el.muted = true;
  el.onloadedmetadata = () => {
    item.duration = isFinite(el.duration) ? el.duration : 0;
    item.width = el.videoWidth || 0; item.height = el.videoHeight || 0;
    if (kind === 'audio') done();
    else { try { el.currentTime = Math.min(0.1, item.duration / 2); } catch (e) { done(); } }
  };
  el.onseeked = () => { item.thumb = edThumb(el, el.videoWidth, el.videoHeight); done(); el.onseeked = null; };
  el.onerror = () => { done(); };
  el.src = item.url;
}

function edThumb(src, w, h) {
  try {
    const c = document.createElement('canvas');
    c.width = 96; c.height = 54;
    const cx = c.getContext('2d');
    cx.fillStyle = '#000'; cx.fillRect(0, 0, 96, 54);
    const s = Math.min(96 / (w || 96), 54 / (h || 54));
    cx.drawImage(src, (96 - w * s) / 2, (54 - h * s) / 2, w * s, h * s);
    return c.toDataURL('image/jpeg', 0.7);
  } catch (e) { return ''; }
}

function edStatus() {
  const el = edEl('mf-status');
  if (el) el.textContent = 'MelFilm | ' + ED.media.length + ' media | ' + edTimecode(edSeqEnd()) + ' sequence';
}

function edRenderBin() {
  const host = edEl('ed-bin');
  if (!ED.media.length) { host.innerHTML = '<div class="ed-empty">Project is empty.<br>Use <b>Import Media…</b> to add video, audio or images.</div>'; return; }
  host.innerHTML = ED.media.map((m) => '<div class="ed-media' + (ED.src.media && ED.src.media.id === m.id ? ' ed-on' : '') + '" draggable="true" data-id="' + m.id + '" title="' + edEsc(m.name) + '">' +
    '<div class="ed-thumb">' + (m.thumb ? '<img src="' + m.thumb + '" alt="">' : '<span>' + (m.kind === 'audio' ? '♪' : '▶') + '</span>') + '</div>' +
    '<div class="ed-media-info"><div class="ed-media-name">' + edEsc(m.name) + '</div><div class="ed-dim">' + m.kind + ' · ' + (m.kind === 'image' ? 'still' : edTimecode(Math.round(m.duration * ED.fps))) + (m.width ? ' · ' + m.width + '×' + m.height : '') + '</div></div></div>').join('');
}

// ---------- effects panel ----------
const ED_EFFECTS = [
  { group: 'Video Transitions', name: 'Fade In (1s)', apply: (c) => { c.fadeIn = 1; } },
  { group: 'Video Transitions', name: 'Fade Out (1s)', apply: (c) => { c.fadeOut = 1; } },
  { group: 'Video Transitions', name: 'Dip to Black', apply: (c) => { c.fadeIn = 0.5; c.fadeOut = 0.5; } },
  { group: 'Audio Transitions', name: 'Audio Fade In', apply: (c) => { c.fadeIn = 1; } },
  { group: 'Audio Transitions', name: 'Audio Fade Out', apply: (c) => { c.fadeOut = 1; } },
  { group: 'Color', name: 'Black & White', apply: (c) => { c.saturation = -100; } },
  { group: 'Color', name: 'Vivid', apply: (c) => { c.saturation = 40; c.contrast = 15; } },
  { group: 'Color', name: 'Faded', apply: (c) => { c.saturation = -30; c.contrast = -15; c.brightness = 5; } },
  { group: 'Color', name: 'Brighten', apply: (c) => { c.brightness = 15; } },
  { group: 'Color', name: 'Darken', apply: (c) => { c.brightness = -15; } },
  { group: 'Time', name: 'Slow Motion 50%', apply: (c) => { edSetSpeed(c, 0.5); } },
  { group: 'Time', name: 'Fast Forward 200%', apply: (c) => { edSetSpeed(c, 2); } },
  { group: 'Time', name: 'Reset Speed', apply: (c) => { edSetSpeed(c, 1); } }
];

function edRenderEffects() {
  let html = '', g = '';
  ED_EFFECTS.forEach((e, i) => {
    if (e.group !== g) { g = e.group; html += '<div class="ed-fx-group">' + g + '</div>'; }
    html += '<div class="ed-fx" data-i="' + i + '" title="Double-click to apply to the selected clip">' + edEsc(e.name) + '</div>';
  });
  edEl('ed-effects').innerHTML = html + '<div class="ed-empty">Select a clip, then double-click an effect.</div>';
}

function edApplyEffect(i) {
  const c = edSelClip();
  if (!c) { alert('Select a clip on the timeline first.'); return; }
  edPush();
  edLinked(c).forEach((x) => ED_EFFECTS[i].apply(x));
  edRenderAll();
}

function edSetSpeed(c, speed) {
  // keep the clip's start, change the effective duration
  c.speed = speed;
}

function edLeftTab(tab) {
  edEl('ed-tab-project').classList.toggle('ed-on', tab === 'project');
  edEl('ed-tab-effects').classList.toggle('ed-on', tab === 'effects');
  edEl('ed-bin').style.display = tab === 'project' ? '' : 'none';
  edEl('ed-effects').style.display = tab === 'effects' ? '' : 'none';
  if (tab === 'effects') edRenderEffects(); else edRenderBin();
}

// ---------- source monitor ----------
function edLoadSource(mediaId) {
  const m = ED.media.find((x) => x.id === mediaId);
  if (!m) return;
  ED.src = { media: m, inF: 0, outF: Math.max(1, Math.round(m.duration * ED.fps)) };
  const v = edEl('ed-src-video'), im = edEl('ed-src-img');
  edEl('ed-src-name').textContent = m.name;
  currentVideo = { name: m.name, path: m.path, url: m.url };
  updateStatus(); edStatus();
  if (m.kind === 'image') { v.style.display = 'none'; im.style.display = ''; im.src = m.url; }
  else { im.style.display = 'none'; v.style.display = ''; v.src = m.url; v.currentTime = 0; }
  const scrub = edEl('ed-src-scrub');
  scrub.max = String(m.kind === 'image' ? 0 : Math.round(m.duration * ED.fps));
  scrub.value = '0';
  edSrcUpdate();
  edRenderBin();
}

function edSrcFrame() { const v = edEl('ed-src-video'); return Math.round((v.currentTime || 0) * ED.fps); }
function edSrcSeek(f) { const v = edEl('ed-src-video'); v.currentTime = Number(f) / ED.fps; edSrcUpdate(); }
function edSrcStep(d) { const v = edEl('ed-src-video'); v.pause(); v.currentTime = Math.max(0, (edSrcFrame() + d) / ED.fps); setTimeout(edSrcUpdate, 30); }
function edSrcPlay() { const v = edEl('ed-src-video'); if (!ED.src.media || ED.src.media.kind === 'image') return; if (v.paused) v.play(); else v.pause(); }
function edSrcMark(which) {
  if (!ED.src.media) return;
  const f = edSrcFrame();
  if (which === 'in') { ED.src.inF = Math.min(f, ED.src.outF - 1); } else { ED.src.outF = Math.max(f, ED.src.inF + 1); }
  edSrcUpdate();
}
function edSrcUpdate() {
  const f = edSrcFrame();
  edEl('ed-src-tc').textContent = edTimecode(f);
  edEl('ed-src-scrub').value = String(f);
  const m = ED.src.media;
  edEl('ed-src-range').textContent = m ? 'In ' + edTimecode(ED.src.inF) + '  Out ' + edTimecode(ED.src.outF) : '';
  edEl('ed-src-play').textContent = edEl('ed-src-video').paused ? 'Play' : 'Pause';
}

// Add the marked source range to the timeline at the playhead (insert = ripple later clips)
function edInsertSource(ripple) {
  const m = ED.src.media;
  if (!m) { alert('Import media and select it in the Project panel first.'); return; }
  edPush();
  edPlaceMedia(m, ED.playhead, ED.src.inF, ED.src.outF, ripple, null);
  edRenderAll();
}

function edNewClip(m, start, inF, outF, extra) {
  return Object.assign({ id: 'clip-' + (++MelFilmTimeline.clipSeq), source: m.path || m.url, name: m.name, mediaId: m.id, inPoint: inF, outPoint: outF, start, speed: 1, opacity: 100, volume: 100, fadeIn: 0, fadeOut: 0, brightness: 0, contrast: 0, saturation: 0, muted: false, disabled: false }, extra || {});
}

function edFirstTrack(kind, preferId) {
  const list = ED.tl.tracks.filter((t) => t.kind === kind);
  return (preferId && list.find((t) => t.id === preferId)) || list[0] || null;
}

// Place a media item on its tracks (video + linked audio when it has sound)
function edPlaceMedia(m, start, inF, outF, ripple, preferTrackId) {
  const len = m.kind === 'image' ? IMAGE_FRAMES() : Math.max(1, outF - inF);
  const inP = m.kind === 'image' ? 0 : inF, outP = m.kind === 'image' ? len : outF;
  const link = m.kind === 'video' ? 'link-' + (++MelFilmTimeline.clipSeq) : null;
  const placements = [];
  if (m.kind !== 'audio') placements.push({ track: edFirstTrack('video', preferTrackId), c: edNewClip(m, start, inP, outP, link ? { link, muted: true } : {}) });
  if (m.kind === 'audio' || (m.kind === 'video' && m.hasAudio)) placements.push({ track: edFirstTrack('audio', m.kind === 'audio' ? preferTrackId : null), c: edNewClip(m, start, inP, outP, link ? { link } : {}) });
  placements.forEach((p) => {
    if (!p.track) return;
    if (ripple) p.track.clips.forEach((c) => { if ((Number(c.start) || 0) >= start) c.start += len; else if (edEnd(c) > start) { /* straddling clip is split */ const r = ED.tl.splitClip(p.track.id, c.id, start); if (r) r.start += len; } });
    else edClearRange(p.track, start, start + len, []);
    p.track.clips.push(p.c);
  });
  const first = placements.find((p) => p.track);
  if (first) ED.sel = { trackId: first.track.id, clipId: first.c.id };
}

// Remove / trim whatever occupies [s, e) on a track (overwrite edit), ignoring the clips in `keepIds`
function edClearRange(track, s, e, keepIds) {
  const out = [];
  for (const c of track.clips) {
    if (keepIds.includes(c.id)) { out.push(c); continue; }
    const cs = Number(c.start) || 0, ce = edEnd(c);
    if (ce <= s || cs >= e) { out.push(c); continue; }
    const speed = Number(c.speed) > 0 ? Number(c.speed) : 1;
    if (cs >= s && ce <= e) continue;                      // swallowed
    if (cs < s && ce > e) {                                // spans: keep both sides
      const right = Object.assign({}, c, { id: 'clip-' + (++MelFilmTimeline.clipSeq), start: e, inPoint: Math.round(c.inPoint + (e - cs) * speed) });
      c.outPoint = Math.round(c.inPoint + (s - cs) * speed);
      out.push(c, right);
    } else if (cs < s) { c.outPoint = Math.round(c.inPoint + (s - cs) * speed); out.push(c); }
    else { c.inPoint = Math.round(c.inPoint + (e - cs) * speed); c.start = e; out.push(c); }
  }
  track.clips = out;
}

// ---------- editing commands ----------
function edTool(t) {
  ED.tool = t;
  edEl('ed-tool-select').classList.toggle('ed-on', t === 'select');
  edEl('ed-tool-razor').classList.toggle('ed-on', t === 'razor');
  edEl('ed-tracks').style.cursor = t === 'razor' ? 'crosshair' : '';
}
function edToggleSnap() { ED.snap = !ED.snap; edEl('ed-snap').classList.toggle('ed-on', ED.snap); }
function edAddTrack(kind) {
  edPush();
  const n = ED.tl.tracks.filter((t) => t.kind === kind).length + 1;
  ED.tl.addTrack((kind === 'video' ? 'V' : 'A') + n, kind);
  edRenderAll();
}

function edSplitAtPlayhead() {
  const cuts = [];
  const sel = edSelClip();
  ED.tl.tracks.forEach((t) => t.clips.forEach((c) => { if (ED.playhead > c.start && ED.playhead < edEnd(c) && (!sel || edLinked(sel).includes(c) || !ED.sel)) cuts.push([t.id, c.id]); }));
  if (!sel) { ED.tl.tracks.forEach((t) => t.clips.forEach((c) => { if (ED.playhead > c.start && ED.playhead < edEnd(c) && !cuts.some((x) => x[1] === c.id)) cuts.push([t.id, c.id]); })); }
  if (!cuts.length) return;
  edPush();
  cuts.forEach(([tid, cid]) => ED.tl.splitClip(tid, cid, ED.playhead));
  edRenderAll();
}

function edSplitClipAt(clip, frame) {
  edPush();
  const targets = edLinked(clip);
  targets.forEach((c) => { const t = edTrackOf(c.id); if (t) ED.tl.splitClip(t.id, c.id, frame); });
  edRenderAll();
}

function edDeleteSelected(ripple) {
  const c = edSelClip();
  if (!c) return;
  edPush();
  edLinked(c).forEach((x) => {
    const t = edTrackOf(x.id);
    if (!t) return;
    const s = x.start, len = edLen(x);
    t.clips = t.clips.filter((y) => y !== x);
    if (ripple) t.clips.forEach((y) => { if (y.start >= s) y.start = Math.max(0, y.start - len); });
  });
  ED.sel = null;
  edRenderAll();
}

// ---------- program monitor / playback ----------
function edActiveClip(kind, frame) {
  const tracks = ED.tl.tracks.filter((t) => t.kind === kind);
  for (let i = tracks.length - 1; i >= 0; i--) {
    for (const c of tracks[i].clips) {
      if (!c.disabled && frame >= c.start && frame < edEnd(c)) return c;
    }
  }
  return null;
}

function edSeek(frame) {
  ED.playhead = Math.max(0, Math.round(frame));
  edUpdateMonitor(false);
  edPlayheadView();
}
function edStep(d) { edPause(); edSeek(ED.playhead + d); }

function edClipTime(c, frame) { return ((Number(c.inPoint) || 0) + (frame - c.start) * (Number(c.speed) > 0 ? Number(c.speed) : 1)) / ED.fps; }

function edUpdateMonitor(playing) {
  const v = edEl('mf-video'), im = edEl('ed-prog-img'), au = edEl('ed-prog-audio');
  const vc = edActiveClip('video', ED.playhead);
  if (!vc) { v.style.visibility = 'hidden'; im.style.display = 'none'; if (!v.paused) v.pause(); }
  else {
    const m = edMediaOf(vc);
    const filter = 'brightness(' + (1 + (vc.brightness || 0) / 100) + ') contrast(' + (1 + (vc.contrast || 0) / 100) + ') saturate(' + (1 + (vc.saturation || 0) / 100) + ')';
    let fade = 1;
    const local = ED.playhead - vc.start, len = edLen(vc);
    if (vc.fadeIn > 0 && local < vc.fadeIn * ED.fps) fade = Math.min(fade, local / (vc.fadeIn * ED.fps));
    if (vc.fadeOut > 0 && len - local < vc.fadeOut * ED.fps) fade = Math.min(fade, (len - local) / (vc.fadeOut * ED.fps));
    const opacity = Math.max(0, Math.min(1, (vc.opacity === undefined ? 100 : vc.opacity) / 100 * fade));
    if (m && m.kind === 'image') {
      v.style.visibility = 'hidden';
      if (!v.paused) v.pause();
      if (im.dataset.src !== m.url) { im.src = m.url; im.dataset.src = m.url; }
      im.style.display = ''; im.style.filter = filter; im.style.opacity = opacity;
    } else if (m) {
      im.style.display = 'none';
      v.style.visibility = 'visible'; v.style.filter = filter; v.style.opacity = opacity;
      if (v.dataset.clip !== vc.id || v.dataset.src !== m.url) {
        v.dataset.clip = vc.id;
        if (v.dataset.src !== m.url) { v.src = m.url; v.dataset.src = m.url; }
        try { v.currentTime = edClipTime(vc, ED.playhead); } catch (e) { /* not ready */ }
        if (playing) v.play().catch(() => {});
      } else if (!playing) { v.pause(); try { v.currentTime = edClipTime(vc, ED.playhead); } catch (e) { /* ignore */ } }
      else if (Math.abs(v.currentTime - edClipTime(vc, ED.playhead)) > 0.35) { try { v.currentTime = edClipTime(vc, ED.playhead); } catch (e) { /* ignore */ } }
      v.playbackRate = Number(vc.speed) > 0 ? Number(vc.speed) : 1;
      v.muted = true;   // audio comes from the audio element so linked/unlinked clips behave the same
      if (playing && v.paused) v.play().catch(() => {});
    }
  }
  // audio
  const ac = edActiveClip('audio', ED.playhead) || (vc && !vc.muted && vc.mediaId && (edMediaOf(vc) || {}).hasAudio ? vc : null);
  const am = ac ? edMediaOf(ac) : null;
  if (!ac || !am || am.kind === 'image') { if (!au.paused) au.pause(); au.dataset.clip = ''; }
  else {
    if (au.dataset.src !== am.url) { au.src = am.url; au.dataset.src = am.url; au.dataset.clip = ''; }
    au.volume = Math.max(0, Math.min(1, (ac.volume === undefined ? 100 : ac.volume) / 100));
    au.playbackRate = Number(ac.speed) > 0 ? Number(ac.speed) : 1;
    const tt = edClipTime(ac, ED.playhead);
    if (au.dataset.clip !== ac.id) { au.dataset.clip = ac.id; try { au.currentTime = tt; } catch (e) { /* ignore */ } if (playing) au.play().catch(() => {}); }
    else if (!playing) { au.pause(); try { au.currentTime = tt; } catch (e) { /* ignore */ } }
    else if (Math.abs(au.currentTime - tt) > 0.35) { try { au.currentTime = tt; } catch (e) { /* ignore */ } }
    if (playing && au.paused) au.play().catch(() => {});
  }
  edEl('ed-tc').textContent = edTimecode(ED.playhead);
}

function edTogglePlay() { if (ED.playing) edPause(); else edPlay(); }
function edPlay() {
  const end = edSeqEnd();
  if (end <= 0) return;
  if (ED.playhead >= end) ED.playhead = 0;
  ED.playing = true;
  ED.lastTick = performance.now();
  edEl('ed-play').textContent = 'Pause';
  requestAnimationFrame(edTick);
}
function edPause() {
  if (!ED.playing) return;
  ED.playing = false;
  edEl('ed-play').textContent = 'Play';
  edEl('mf-video').pause(); edEl('ed-prog-audio').pause();
  edUpdateMonitor(false);
}
function edLoop() { ED.loop = !ED.loop; edEl('ed-loop').classList.toggle('ed-on', ED.loop); }

function edTick(now) {
  if (!ED.playing) return;
  const dt = (now - ED.lastTick) / 1000;
  ED.lastTick = now;
  ED.playhead += dt * ED.fps;
  const end = edSeqEnd();
  if (ED.playhead >= end) {
    if (ED.loop) ED.playhead = 0; else { ED.playhead = end; edPause(); edPlayheadView(); return; }
  }
  edUpdateMonitor(true);
  edPlayheadView();
  requestAnimationFrame(edTick);
}

// ---------- timeline rendering ----------
function edRenderAll() {
  edRenderTimeline();
  edRenderInspector();
  edUpdateMonitor(false);
  edStatus();
  edEl('ed-total').textContent = edTimecode(edSeqEnd());
}

function edWidth() {
  const sc = edEl('ed-scroll');
  return Math.max((sc ? sc.clientWidth : 800), (edSeqEnd() + ED.fps * 20) * ED.zoom);
}

function edRenderTimeline() {
  const heads = edEl('ed-heads'), tracks = edEl('ed-tracks'), inner = edEl('ed-inner');
  const w = edWidth();
  inner.style.width = w + 'px';
  const order = ED.tl.tracks.slice().sort((a, b) => (a.kind === b.kind ? (a.kind === 'video' ? ED.tl.tracks.indexOf(b) - ED.tl.tracks.indexOf(a) : ED.tl.tracks.indexOf(a) - ED.tl.tracks.indexOf(b)) : (a.kind === 'video' ? -1 : 1)));
  heads.innerHTML = '<div class="ed-head-spacer"></div>' + order.map((t) => '<div class="ed-head ed-head-' + t.kind + '" style="height:' + TRACK_H + 'px"><b>' + edEsc(t.name) + '</b><span class="ed-dim">' + (t.kind === 'video' ? 'Video' : 'Audio') + '</span></div>').join('');
  tracks.innerHTML = order.map((t) => '<div class="ed-lane ed-lane-' + t.kind + '" data-track="' + t.id + '" style="height:' + TRACK_H + 'px">' + t.clips.map((c) => edClipHtml(t, c)).join('') + '</div>').join('');
  edDrawRuler(w);
  edPlayheadView();
}

function edClipHtml(t, c) {
  const left = (Number(c.start) || 0) * ED.zoom, width = Math.max(4, edLen(c) * ED.zoom);
  const sel = ED.sel && ED.sel.clipId === c.id;
  const m = edMediaOf(c);
  const fx = [c.speed && c.speed !== 1 ? Math.round(c.speed * 100) + '%' : '', c.fadeIn > 0 || c.fadeOut > 0 ? 'fade' : '', c.saturation || c.brightness || c.contrast ? 'fx' : '', c.muted ? 'muted' : '', c.disabled ? 'off' : ''].filter(Boolean).join(' ');
  return '<div class="ed-clip ed-clip-' + t.kind + (sel ? ' ed-sel' : '') + (c.disabled ? ' ed-off' : '') + '" data-clip="' + c.id + '" data-track="' + t.id + '" style="left:' + left + 'px;width:' + width + 'px"' + (m && m.thumb && t.kind === 'video' ? '' : '') + '>' +
    '<span class="ed-trim ed-trim-l"></span><span class="ed-clip-label">' + edEsc(c.name || (m ? m.name : 'clip')) + (fx ? ' <i>' + fx + '</i>' : '') + '</span><span class="ed-trim ed-trim-r"></span></div>';
}

function edDrawRuler(w) {
  const cv = edEl('ed-ruler');
  cv.width = w; cv.style.width = w + 'px';
  const cx = cv.getContext('2d');
  cx.fillStyle = '#1e1e1e'; cx.fillRect(0, 0, w, 24);
  cx.strokeStyle = '#777'; cx.fillStyle = '#aaa'; cx.font = '10px sans-serif';
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
  let stepSec = steps.find((s) => s * ED.fps * ED.zoom >= 70) || 3600;
  const stepF = stepSec * ED.fps;
  for (let f = 0; f * ED.zoom < w; f += stepF) {
    const x = Math.round(f * ED.zoom) + 0.5;
    cx.beginPath(); cx.moveTo(x, 12); cx.lineTo(x, 24); cx.stroke();
    cx.fillText(edTimecode(f), x + 3, 10);
    for (let k = 1; k < 5; k++) { const xm = Math.round((f + stepF * k / 5) * ED.zoom) + 0.5; cx.beginPath(); cx.moveTo(xm, 19); cx.lineTo(xm, 24); cx.stroke(); }
  }
}

function edPlayheadView() {
  const ph = edEl('ed-playhead');
  ph.style.left = (ED.playhead * ED.zoom) + 'px';
  edEl('ed-tc').textContent = edTimecode(ED.playhead);
  if (ED.playing) {
    const sc = edEl('ed-scroll'), x = ED.playhead * ED.zoom;
    if (x > sc.scrollLeft + sc.clientWidth - 30 || x < sc.scrollLeft) sc.scrollLeft = Math.max(0, x - 60);
  }
}

function edSetZoom(z) {
  ED.zoom = parseFloat(z) || 4;
  edRenderTimeline();
}

// ---------- inspector ----------
const ED_PROPS = [
  ['start', 'Position (f)', 0, 100000, 1], ['inPoint', 'Source in (f)', 0, 1000000, 1], ['outPoint', 'Source out (f)', 1, 1000000, 1],
  ['speed', 'Speed (×)', 0.1, 8, 0.05], ['opacity', 'Opacity %', 0, 100, 1], ['volume', 'Volume %', 0, 300, 1],
  ['fadeIn', 'Fade in (s)', 0, 30, 0.1], ['fadeOut', 'Fade out (s)', 0, 30, 0.1],
  ['brightness', 'Brightness', -100, 100, 1], ['contrast', 'Contrast', -100, 100, 1], ['saturation', 'Saturation', -100, 100, 1]
];

function edRenderInspector() {
  const host = edEl('ed-inspector');
  const c = edSelClip();
  if (!c) { host.innerHTML = '<div class="ed-empty">Select a clip in the timeline to edit its motion, opacity, audio and color.</div>'; return; }
  host.innerHTML = '<div class="ed-insp-name">' + edEsc(c.name || 'clip') + '</div>' +
    ED_PROPS.map((p) => '<label class="ed-prop"><span>' + p[1] + '</span><input type="number" data-prop="' + p[0] + '" min="' + p[2] + '" max="' + p[3] + '" step="' + p[4] + '" value="' + (c[p[0]] === undefined ? (p[0] === 'speed' ? 1 : p[0] === 'opacity' || p[0] === 'volume' ? 100 : 0) : Math.round(c[p[0]] * 1000) / 1000) + '"></label>').join('') +
    '<label class="ed-prop"><span>Mute audio</span><input type="checkbox" data-flag="muted"' + (c.muted ? ' checked' : '') + '></label>' +
    '<label class="ed-prop"><span>Disable clip</span><input type="checkbox" data-flag="disabled"' + (c.disabled ? ' checked' : '') + '></label>' +
    '<div class="ed-insp-actions"><button class="ed-icon" onclick="edResetClipFx()">Reset effects</button></div>';
}

function edResetClipFx() {
  const c = edSelClip();
  if (!c) return;
  edPush();
  edLinked(c).forEach((x) => Object.assign(x, { speed: 1, opacity: 100, volume: 100, fadeIn: 0, fadeOut: 0, brightness: 0, contrast: 0, saturation: 0 }));
  edRenderAll();
}

function edPropChange(prop, value) {
  const c = edSelClip();
  if (!c) return;
  const num = parseFloat(value);
  if (!Number.isFinite(num)) return;
  edPush();
  const targets = (prop === 'start' || prop === 'inPoint' || prop === 'outPoint' || prop === 'speed') ? edLinked(c) : [c];
  targets.forEach((x) => { x[prop] = prop === 'speed' ? Math.max(0.1, num) : num; if (prop === 'outPoint' && x.outPoint <= x.inPoint) x.outPoint = x.inPoint + 1; });
  const t = edTrackOf(c.id);
  if (prop === 'start' && t) edClearRange(t, c.start, edEnd(c), [c.id].concat(edLinked(c).map((l) => l.id)));
  edRenderAll();
}

// ---------- timeline mouse interaction ----------
function edFrameAtX(clientX) {
  const r = edEl('ed-inner').getBoundingClientRect();
  return (clientX - r.left) / ED.zoom;
}

function edSnapFrame(frame, ignoreIds) {
  if (!ED.snap) return frame;
  const pts = [0, ED.playhead];
  ED.tl.tracks.forEach((t) => t.clips.forEach((c) => { if (!ignoreIds.includes(c.id)) { pts.push(c.start, edEnd(c)); } }));
  let best = frame, bd = 8 / ED.zoom;
  pts.forEach((p) => { const d = Math.abs(p - frame); if (d <= bd) { bd = d; best = p; } });
  return best;
}

function edBindUi() {
  const tracks = edEl('ed-tracks');
  const scroll = edEl('ed-scroll');

  edEl('ed-ruler').addEventListener('mousedown', (ev) => {
    edPause();
    const move = (e) => edSeek(edSnapFrame(edFrameAtX(e.clientX), []));
    move(ev);
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  });

  tracks.addEventListener('mousedown', (ev) => {
    const clipEl = ev.target.closest('.ed-clip');
    if (!clipEl) { ED.sel = null; if (ED.tool === 'select') { edRenderAll(); } return; }
    const clip = edFindClip(clipEl.dataset.track, clipEl.dataset.clip);
    if (!clip) return;
    if (ED.tool === 'razor') { edSplitClipAt(clip, Math.round(edFrameAtX(ev.clientX))); return; }
    ED.sel = { trackId: clipEl.dataset.track, clipId: clip.id };
    const rect = clipEl.getBoundingClientRect();
    const mode = ev.target.classList.contains('ed-trim-l') || ev.clientX - rect.left < 5 ? 'trimL' : (ev.target.classList.contains('ed-trim-r') || rect.right - ev.clientX < 5 ? 'trimR' : 'move');
    const group = edLinked(clip);
    ED.drag = { mode, clip, group, startX: ev.clientX, orig: group.map((c) => ({ c, start: c.start, inPoint: c.inPoint, outPoint: c.outPoint, trackId: edTrackOf(c.id).id })), moved: false, snapshot: edSnapshot(), trackId: clipEl.dataset.track };
    edRenderInspector();
    tracks.querySelectorAll('.ed-clip').forEach((e) => e.classList.toggle('ed-sel', e.dataset.clip === clip.id));
    ev.preventDefault();
  });

  window.addEventListener('mousemove', (ev) => {
    const d = ED.drag;
    if (!d) return;
    const df = Math.round((ev.clientX - d.startX) / ED.zoom);
    if (!d.moved && Math.abs(ev.clientX - d.startX) < 3) return;
    d.moved = true;
    const ids = d.group.map((c) => c.id);
    if (d.mode === 'move') {
      let ns = Math.max(0, d.orig[0].start + df);
      const len = edLen(d.clip);
      const s1 = edSnapFrame(ns, ids), s2 = edSnapFrame(ns + len, ids) - len;
      ns = Math.abs(s1 - ns) <= Math.abs(s2 - ns) ? s1 : s2;
      ns = Math.max(0, ns);
      const delta = ns - d.orig[0].start;
      d.orig.forEach((o) => { o.c.start = o.start + delta; });
      // vertical track change for the dragged clip only (same kind)
      const lane = document.elementFromPoint(ev.clientX, ev.clientY);
      const laneEl = lane && lane.closest ? lane.closest('.ed-lane') : null;
      d.targetTrack = null;
      if (laneEl && !d.clip.link) {
        const tt = ED.tl.getTrack(laneEl.dataset.track);
        const cur = edTrackOf(d.clip.id);
        if (tt && cur && tt.kind === cur.kind && tt.id !== cur.id) d.targetTrack = tt.id;
      }
    } else if (d.mode === 'trimL') {
      d.orig.forEach((o) => {
        const speed = Number(o.c.speed) > 0 ? Number(o.c.speed) : 1;
        const maxD = (o.outPoint - o.inPoint) / speed - 1;
        let dd = Math.max(-o.start, Math.min(df, maxD));
        dd = Math.max(dd, -o.inPoint / speed);
        const edge = edSnapFrame(o.start + dd, ids);
        dd = Math.max(-o.start, Math.min(edge - o.start, maxD));
        o.c.start = o.start + dd;
        o.c.inPoint = Math.max(0, Math.round(o.inPoint + dd * speed));
      });
    } else {
      d.orig.forEach((o) => {
        const speed = Number(o.c.speed) > 0 ? Number(o.c.speed) : 1;
        const m = edMediaOf(o.c);
        const maxOut = m && m.kind !== 'image' && m.duration ? Math.round(m.duration * ED.fps) : Infinity;
        const endF = edSnapFrame(o.start + (o.outPoint - o.inPoint) / speed + df, ids);
        const out = Math.round(o.inPoint + (endF - o.start) * speed);
        o.c.outPoint = Math.max(o.inPoint + 1, Math.min(out, maxOut));
      });
    }
    // live DOM update
    d.group.forEach((c) => {
      const el = tracks.querySelector('[data-clip="' + c.id + '"]');
      if (el) { el.style.left = (c.start * ED.zoom) + 'px'; el.style.width = Math.max(4, edLen(c) * ED.zoom) + 'px'; }
    });
  });

  window.addEventListener('mouseup', () => {
    const d = ED.drag;
    if (!d) return;
    ED.drag = null;
    if (!d.moved) return;
    ED.undoStack.push(d.snapshot); ED.redoStack = [];
    if (d.mode === 'move' && d.targetTrack) {
      const from = edTrackOf(d.clip.id), to = ED.tl.getTrack(d.targetTrack);
      if (from && to) { from.clips = from.clips.filter((c) => c !== d.clip); to.clips.push(d.clip); ED.sel = { trackId: to.id, clipId: d.clip.id }; }
    }
    if (d.mode === 'move') d.group.forEach((c) => { const t = edTrackOf(c.id); if (t) edClearRange(t, c.start, edEnd(c), d.group.map((g) => g.id)); });
    else d.group.forEach((c) => { const t = edTrackOf(c.id); if (t) edClearRange(t, c.start, edEnd(c), d.group.map((g) => g.id)); });
    edRenderAll();
  });

  // drag media from the bin onto a lane
  edEl('ed-bin').addEventListener('dragstart', (ev) => {
    const el = ev.target.closest('.ed-media');
    if (el) ev.dataTransfer.setData('text/mel-media', el.dataset.id);
  });
  edEl('ed-bin').addEventListener('click', (ev) => { const el = ev.target.closest('.ed-media'); if (el) edLoadSource(el.dataset.id); });
  edEl('ed-bin').addEventListener('dblclick', (ev) => {
    const el = ev.target.closest('.ed-media');
    if (!el) return;
    const m = ED.media.find((x) => x.id === el.dataset.id);
    edPush(); edPlaceMedia(m, ED.playhead, 0, Math.round(m.duration * ED.fps), false, null); edRenderAll();
  });
  tracks.addEventListener('dragover', (ev) => { if (ev.dataTransfer.types.includes('text/mel-media')) ev.preventDefault(); });
  tracks.addEventListener('drop', (ev) => {
    const id = ev.dataTransfer.getData('text/mel-media');
    const lane = ev.target.closest('.ed-lane');
    const m = ED.media.find((x) => x.id === id);
    if (!m || !lane) return;
    ev.preventDefault();
    const frame = Math.max(0, edSnapFrame(Math.round(edFrameAtX(ev.clientX)), []));
    edPush();
    edPlaceMedia(m, frame, 0, Math.round(m.duration * ED.fps), false, lane.dataset.track);
    edRenderAll();
  });

  edEl('ed-effects').addEventListener('dblclick', (ev) => { const el = ev.target.closest('.ed-fx'); if (el) edApplyEffect(Number(el.dataset.i)); });

  edEl('ed-inspector').addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.dataset.prop) edPropChange(t.dataset.prop, t.value);
    else if (t.dataset.flag) { const c = edSelClip(); if (c) { edPush(); c[t.dataset.flag] = t.checked; edRenderAll(); } }
  });

  edEl('ed-src-video').addEventListener('timeupdate', edSrcUpdate);
  edEl('ed-src-video').addEventListener('play', edSrcUpdate);
  edEl('ed-src-video').addEventListener('pause', edSrcUpdate);

  scroll.addEventListener('wheel', (ev) => {
    if (!(ev.ctrlKey || ev.metaKey)) return;
    ev.preventDefault();
    const z = Math.max(0.5, Math.min(24, ED.zoom * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)));
    edEl('ed-zoom').value = z;
    edSetZoom(z);
  }, { passive: false });

  document.addEventListener('keydown', (ev) => {
    const tag = ev.target && ev.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (edEl('mf-panel-edit').classList.contains('mf-hidden')) return;
    const k = ev.key.toLowerCase();
    if ((ev.ctrlKey || ev.metaKey) && k === 'z') { ev.preventDefault(); if (ev.shiftKey) edRedo(); else edUndo(); }
    else if ((ev.ctrlKey || ev.metaKey) && k === 'k') { ev.preventDefault(); edSplitAtPlayhead(); }
    else if (ev.key === ' ') { ev.preventDefault(); edTogglePlay(); }
    else if (k === 'arrowleft') { ev.preventDefault(); edStep(ev.shiftKey ? -ED.fps : -1); }
    else if (k === 'arrowright') { ev.preventDefault(); edStep(ev.shiftKey ? ED.fps : 1); }
    else if (k === 'home') edSeek(0);
    else if (k === 'end') edSeek(edSeqEnd());
    else if (k === 'delete' || k === 'backspace') { ev.preventDefault(); edDeleteSelected(ev.shiftKey); }
    else if (k === 'v') edTool('select');
    else if (k === 'c') edTool('razor');
    else if (k === 's') edSplitAtPlayhead();
    else if (k === 'n') edToggleSnap();
    else if (k === 'i') edSrcMark('in');
    else if (k === 'o') edSrcMark('out');
    else if (k === ',') edInsertSource(true);
    else if (k === '.') edInsertSource(false);
  });
}

// ---------- sequence save / load ----------
function edSaveSequence() {
  const payload = { app: 'mel-film', version: 2, fps: ED.fps, timeline: ED.tl.toJSON(), media: ED.media.map((m) => ({ id: m.id, name: m.name, path: m.path, kind: m.kind, duration: m.duration, width: m.width, height: m.height, hasAudio: m.hasAudio })) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 1)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'mel-film-sequence.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function edOpenSequence(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const p = JSON.parse(e.target.result);
      if (!p.timeline) throw new Error('Not a MelFilm sequence');
      ED.fps = p.fps || 30;
      ED.tl = MelFilmTimeline.fromJSON(p.timeline);
      ED.media = (p.media || []).map((m) => Object.assign({ thumb: '' }, m, { url: m.path ? 'file://' + m.path : '' }));
      ED.mediaSeq = ED.media.reduce((n, m) => Math.max(n, parseInt(String(m.id).replace('media-', ''), 10) || 0), 0);
      ED.sel = null; ED.undoStack = []; ED.redoStack = []; ED.playhead = 0;
      ED.src = { media: null, inF: 0, outF: 0 };
      edEl('ed-seq-name').textContent = ED.tl.name;
      edRenderBin(); edRenderAll();
      if (ED.media.length) edLoadSource(ED.media[0].id);
    } catch (err) { alert('Failed to open sequence: ' + err.message); }
  };
  reader.readAsText(file);
}

// ---------- export ----------
function edHasClips() { return ED.tl.tracks.some((t) => t.clips.length > 0); }

async function exportSequence() {
  if (!edHasClips()) { alert('The sequence is empty. Import media and add clips to the timeline first.'); return; }
  const missing = ED.tl.tracks.some((t) => t.clips.some((c) => !c.source || /^blob:/.test(c.source)));
  if (missing) { alert('Some clips have no file path (run MelFilm in the desktop app to render).'); return; }
  const format = edEl('mf-format').value;
  const outputPath = tmpPath('mel-film-sequence-' + Date.now() + '.' + format);
  const status = edEl('mf-status');
  try {
    if (status) status.textContent = 'MelFilm | Rendering sequence…';
    const res = await MelFfmpeg.renderTimeline({
      timeline: ED.tl, outputPath,
      resolution: edEl('mf-resolution').value,
      fps: parseInt(edEl('mf-fps').value, 10) || ED.fps,
      format, grade: readMfGrade()
    });
    if (status) status.textContent = 'MelFilm | Rendered ' + outputPath;
    alert('Render complete: ' + outputPath + ' (' + res.code + ')');
  } catch (err) {
    if (status) status.textContent = 'MelFilm | Render failed';
    alert('Render failed: ' + (err && err.message ? err.message : err));
  }
}

async function exportVideo() {
  if (edHasClips()) return exportSequence();
  if (!currentVideo || !currentVideo.path) { alert('Import media and add it to the timeline first.'); return; }
  const format = edEl('mf-format').value;
  const outputPath = tmpPath('mel-film-render-' + Date.now() + '.' + format);
  try {
    const res = await MelFfmpeg.exportVideo({ inputPath: currentVideo.path, outputPath, resolution: edEl('mf-resolution').value, format, fps: parseInt(edEl('mf-fps').value, 10) || 30 });
    alert('Render complete: ' + outputPath + ' (' + res.code + ')');
  } catch (err) { alert('Render failed: ' + err.message); }
}

async function capturePoster() {
  if (!currentVideo || !currentVideo.path) { alert('Select a media item with a file path in the Project panel first.'); return; }
  const outputPath = tmpPath('mel-film-poster-' + Date.now() + '.png');
  try {
    await MelFfmpeg.capturePoster({ inputPath: currentVideo.path, outputPath, timeSeconds: edSrcFrame() / ED.fps });
    alert('Poster saved: ' + outputPath);
  } catch (err) { alert('Poster failed: ' + err.message); }
}

window.addEventListener('DOMContentLoaded', edInit);
