// MelFilm Timeline Model - NLE track-based clip editing timeline.
class MelFilmTimeline {
  constructor({ name = 'Timeline', fps = 24, tracks = [] } = {}) {
    this.name = name;
    this.fps = Math.max(1, Math.round(Number(fps) || 24));
    this.tracks = Array.isArray(tracks) ? tracks : [];
  }

  static create(name, fps) {
    return new MelFilmTimeline({ name: name || 'Timeline', fps: fps || 24 });
  }

  addTrack(name, kind) {
    const id = 'track-' + (++MelFilmTimeline.trackSeq);
    const track = { id, name: name || ('Track ' + (this.tracks.length + 1)), kind: kind || 'video', clips: [] };
    this.tracks.push(track);
    return track;
  }

  removeTrack(trackId) {
    const before = this.tracks.length;
    this.tracks = this.tracks.filter((t) => t.id !== trackId);
    return before - this.tracks.length;
  }

  getTrack(trackId) {
    return this.tracks.find((t) => t.id === trackId) || null;
  }

  addClip(trackId, source, inPoint, outPoint) {
    const track = this.getTrack(trackId);
    if (!track) return null;
    const id = 'clip-' + (++MelFilmTimeline.clipSeq);
    const clip = { id, source: source || '', inPoint: Math.round(Number(inPoint) || 0), outPoint: Math.round(Number(outPoint) || 0) };
    track.clips.push(clip);
    return clip;
  }

  removeClip(trackId, clipId) {
    const track = this.getTrack(trackId);
    if (!track) return 0;
    const before = track.clips.length;
    track.clips = track.clips.filter((c) => c.id !== clipId);
    return before - track.clips.length;
  }

  getClips(trackId) {
    const track = this.getTrack(trackId);
    return track ? track.clips.slice() : [];
  }

  setClipRange(trackId, clipId, inPoint, outPoint) {
    const track = this.getTrack(trackId);
    const clip = track && track.clips.find((c) => c.id === clipId);
    if (!clip) return false;
    clip.inPoint = Math.round(Number(inPoint) || 0);
    clip.outPoint = Math.round(Number(outPoint) || 0);
    return true;
  }

  // Length of a clip on the timeline in frames (source range divided by playback speed)
  static clipLength(clip) {
    const len = Math.max(0, (Number(clip.outPoint) || 0) - (Number(clip.inPoint) || 0));
    const speed = Number(clip.speed) > 0 ? Number(clip.speed) : 1;
    return len / speed;
  }

  // Clips without an explicit `start` are laid out back to back (legacy behaviour).
  hasPositionedClips() {
    return this.tracks.some((t) => (t.clips || []).some((c) => c.start !== undefined));
  }

  computeDuration() {
    let maxEnd = 0;
    for (const track of this.tracks) {
      for (const clip of track.clips || []) {
        const end = (Number(clip.start) || 0) + MelFilmTimeline.clipLength(clip);
        maxEnd = Math.max(maxEnd, end);
      }
    }
    return maxEnd / this.fps;
  }

  // Place a clip at a timeline frame position
  moveClip(trackId, clipId, start, newTrackId) {
    const track = this.getTrack(trackId);
    const clip = track && track.clips.find((c) => c.id === clipId);
    if (!clip) return false;
    clip.start = Math.max(0, Math.round(Number(start) || 0));
    if (newTrackId && newTrackId !== trackId) {
      const dest = this.getTrack(newTrackId);
      if (!dest || dest.kind !== track.kind) return false;
      track.clips = track.clips.filter((c) => c !== clip);
      dest.clips.push(clip);
    }
    return true;
  }

  // Razor: split a clip at a timeline frame; returns the new right-hand clip (or null if the cut is outside the clip)
  splitClip(trackId, clipId, atFrame) {
    const track = this.getTrack(trackId);
    const clip = track && track.clips.find((c) => c.id === clipId);
    if (!clip) return null;
    const start = Number(clip.start) || 0;
    const speed = Number(clip.speed) > 0 ? Number(clip.speed) : 1;
    const len = MelFilmTimeline.clipLength(clip);
    const cut = Math.round(Number(atFrame));
    if (!(cut > start && cut < start + len)) return null;
    const srcCut = Math.round((Number(clip.inPoint) || 0) + (cut - start) * speed);
    const right = Object.assign({}, clip, { id: 'clip-' + (++MelFilmTimeline.clipSeq), inPoint: srcCut, start: cut });
    if (right.fadeIn) right.fadeIn = 0;
    if (clip.fadeOut) clip.fadeOut = 0;
    clip.outPoint = srcCut;
    track.clips.push(right);
    return right;
  }

  setClipProps(trackId, clipId, props) {
    const track = this.getTrack(trackId);
    const clip = track && track.clips.find((c) => c.id === clipId);
    if (!clip) return false;
    Object.assign(clip, props);
    return true;
  }

  toJSON() {
    return { name: this.name, fps: this.fps, tracks: this.tracks.map((t) => ({ id: t.id, name: t.name, kind: t.kind, clips: t.clips.map((c) => Object.assign({}, c)) })) };
  }

  static fromJSON(json) {
    const timeline = new MelFilmTimeline({ name: json.name || 'Timeline', fps: json.fps || 24, tracks: json.tracks || [] });
    for (const t of timeline.tracks) {
      t.clips = (t.clips || []).map((c) => Object.assign({}, c, { id: c.id, source: c.source, inPoint: c.inPoint, outPoint: c.outPoint }));
      for (const c of t.clips) {
        const m = /^clip-(\d+)$/.exec(String(c.id));
        if (m) MelFilmTimeline.clipSeq = Math.max(MelFilmTimeline.clipSeq, Number(m[1]));
      }
      const tm = /^track-(\d+)$/.exec(String(t.id));
      if (tm) MelFilmTimeline.trackSeq = Math.max(MelFilmTimeline.trackSeq, Number(tm[1]));
    }
    return timeline;
  }
}

MelFilmTimeline.trackSeq = 0;
MelFilmTimeline.clipSeq = 0;

module.exports = { MelFilmTimeline };
