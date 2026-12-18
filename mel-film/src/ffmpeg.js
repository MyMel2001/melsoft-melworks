// MelFilm Video Engine - FFMPEG backed import/export/render/post processing
const { spawn } = require('child_process');
const { getTransition } = require('./transitions');
const { buildTweenExpressions, sampleKeyframes } = require('./tween');

function MelFilmTimelineLen(clip) {
  const len = Math.max(0, (Number(clip.outPoint) || 0) - (Number(clip.inPoint) || 0));
  const speed = Number(clip.speed) > 0 ? Number(clip.speed) : 1;
  return len / speed;
}

function fmtNum(n) {
  return String(Math.round(Number(n) * 100000) / 100000);
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args);
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) resolve({ code, stdout: '', stderr });
      else reject(new Error('ffmpeg exited with code ' + code + ': ' + stderr));
    });
  });
}

function runFfprobe(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffprobe', args);
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d) => { stdout += d.toString(); });
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) resolve({ code, stdout, stderr });
      else reject(new Error('ffprobe exited with code ' + code + ': ' + stderr));
    });
  });
}

class MelFfmpeg {
  static async probe(inputPath) {
    const res = await runFfprobe([
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height,r_frame_rate,nb_frames',
      '-of', 'json',
      inputPath
    ]);
    const info = JSON.parse(res.stdout);
    const stream = (info && info.streams && info.streams[0]) || { width: 0, height: 0, r_frame_rate: '0/0', nb_frames: '0' };
    return {
      width: parseInt(stream.width, 10) || 0,
      height: parseInt(stream.height, 10) || 0,
      frameRate: parseFloat(stream.r_frame_rate) || 0,
      nbFrames: parseInt(stream.nb_frames, 10) || 0
    };
  }

  static async exportVideo({ inputPath, outputPath, resolution, format, fps }) {
    const args = ['-y', '-i', inputPath];
    if (resolution) {
      const [w, h] = String(resolution).toLowerCase().split('x').map((n) => parseInt(n, 10) || 0);
      if (w > 0 && h > 0) args.push('-vf', 'scale=' + w + ':' + h);
    }
    if (fps) args.push('-r', String(fps));
    args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-f', format || 'mp4', outputPath);
    return await runFfmpeg(args);
  }

  static async capturePoster({ inputPath, outputPath, timeSeconds }) {
    const args = ['-y', '-i', inputPath, '-ss', String(timeSeconds), '-frames:v', '1', '-q:v', '2', outputPath];
    return await runFfmpeg(args);
  }

  static async crossfade({ inputs, outputPath, transition = 'fade', duration = 1 }) {
    if (!Array.isArray(inputs) || inputs.length !== 2) throw new Error('crossfade requires exactly 2 inputs');
    const tr = getTransition(transition);
    const offset = Number((inputs && inputs[0] && inputs[0].duration) || 0) || duration;
    const filter = '[0:v][1:v]xfade=transition=' + tr.filter + ':duration=' + duration + ':offset=' + offset + '[e0];[0:a][1:a]amix=inputs=2:duration=first:dropout_transition=2[e1]';
    const args = ['-y'];
    args.push('-i', inputs[0].inputPath);
    args.push('-i', inputs[1].inputPath);
    args.push('-filter_complex', filter);
    args.push('-map', '[e0]');
    args.push('-map', '[e1]');
    args.push('-c:v', 'libx264');
    args.push('-pix_fmt', 'yuv420p');
    args.push('-c:a', 'aac');
    args.push('-b:a', '128k');
    args.push(outputPath);
    return await runFfmpeg(args);
  }

  static async renderTimeline({ timeline, outputPath, resolution, fps, format, transition = 'none', transitionDuration = 1, grade = null }) {
    const tl = timeline;
    const clips = [];
    for (const t of (tl && Array.isArray(tl.tracks) ? tl.tracks : [])) {
      if (!t || t.kind !== 'video') continue;
      for (const c of (Array.isArray(t.clips) ? t.clips : [])) {
        if (c && c.source) clips.push(c);
      }
    }
    clips.sort((a, b) => (Number(a.inPoint) || 0) - (Number(b.inPoint) || 0));
    if (clips.length === 0) throw new Error('renderTimeline requires at least one clip with a source');

    if (tl && typeof tl.hasPositionedClips === 'function' && tl.hasPositionedClips()) {
      return await MelFfmpeg.renderComposite({ timeline: tl, outputPath, resolution, fps, format, grade });
    }

    const tr = transition && transition !== 'none' ? getTransition(transition) : { name: 'none', label: 'None', filter: 'fade' };
    const fpsNum = Number(fps) > 0 ? Number(fps) : (tl && tl.fps) || 24;
    let size = '1920x1080';
    if (resolution) {
      const [w, h] = String(resolution).toLowerCase().split('x').map((n) => parseInt(n, 10) || 0);
      if (w > 0 && h > 0) size = w + 'x' + h;
    }
    const durs = clips.map((c) => Math.max(0.04, ((Number(c.outPoint) || 0) - (Number(c.inPoint) || 0)) / fpsNum));
    const T = Math.max(0, Number(transitionDuration) || 0);

    const IMG = /\.(png|jpe?g|gif|webp|bmp)$/i;
    const args = ['-y'];
    clips.forEach((c, i) => {
      if (IMG.test(c.source)) args.push('-loop', '1', '-framerate', String(fpsNum), '-t', fmtNum(durs[i]));
      args.push('-i', c.source);
    });
    const segments = [];
    clips.forEach((c, i) => {
      const hasRange = (Number(c.outPoint) || 0) > (Number(c.inPoint) || 0) && !IMG.test(c.source);
      const trim = hasRange ? 'trim=start=' + fmtNum((Number(c.inPoint) || 0) / fpsNum) + ':end=' + fmtNum((Number(c.outPoint) || 0) / fpsNum) + ',setpts=PTS-STARTPTS,' : '';
      segments.push('[' + i + ':v]' + trim + 'scale=' + size + '[v' + i + ']');
    });
    let finalLabel = '[v0]';
    if (clips.length > 1) {
      let cur = '[v0]';
      let dur = durs[0];
      for (let i = 1; i < clips.length; i++) {
        const t = Math.min(T, dur, durs[i]);
        const out = '[x' + (i - 1) + ']';
        segments.push(cur + '[v' + i + ']xfade=transition=' + tr.filter + ':duration=' + fmtNum(t) + ':offset=' + fmtNum(Math.max(0, dur - t)) + '[' + out.slice(1, -1) + ']');
        dur = dur + durs[i] - t;
        cur = out;
      }
      finalLabel = cur;
    } else {
      segments.push(finalLabel);
    }
    const gradeVals = grade || {};
    const hasGrade = Number.isFinite(Number(gradeVals.brightness)) || Number.isFinite(Number(gradeVals.contrast)) || Number.isFinite(Number(gradeVals.saturation)) || Number.isFinite(Number(gradeVals.hue));
    if (hasGrade) {
      const parts = ['eq=brightness=' + fmtNum(Number(gradeVals.brightness) || 0) + ':contrast=' + fmtNum(Number(gradeVals.contrast) || 1) + ':saturation=' + fmtNum(Number(gradeVals.saturation) === undefined ? 1 : Number(gradeVals.saturation))];
      if (Number.isFinite(Number(gradeVals.hue)) && Number(gradeVals.hue) !== 0) parts.push('hue=h=' + fmtNum(Number(gradeVals.hue) || 0));
      segments.push(finalLabel + parts.join(',') + '[vout]');
      finalLabel = '[vout]';
    }
    const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp)$/i;
    const audioIdxs = [];
    clips.forEach((c, i) => { if (c && c.source && !IMAGE_EXT.test(c.source)) audioIdxs.push(i); });
    let audioOutLabel = null;
    if (audioIdxs.length > 0) {
      if (audioIdxs.length === 1) {
        audioOutLabel = '[aout]';
        segments.push('[' + audioIdxs[0] + ':a]anull[' + 'aout' + ']');
      } else {
        let acc = '[' + audioIdxs[0] + ':a]';
        for (let k = 1; k < audioIdxs.length; k++) {
          const nextLabel = 'am' + k;
          segments.push(acc + '[' + audioIdxs[k] + ':a]amix=inputs=2[' + nextLabel + ']');
          acc = '[' + nextLabel + ']';
        }
        audioOutLabel = acc;
      }
    }
    args.push('-filter_complex', segments.join(';') + ';');
    args.push('-map', finalLabel);
    if (audioOutLabel) args.push('-map', audioOutLabel);
    else args.push('-map', '0:a?');
    if (fps) args.push('-r', String(fps));
    args.push('-c:v', 'libx264');
    args.push('-pix_fmt', 'yuv420p');
    args.push('-c:a', 'aac');
    args.push('-b:a', '128k');
    args.push('-f', format || 'mp4');
    args.push(outputPath);
    return await runFfmpeg(args);
  }

  // Probe duration / streams of a media file
  static async probeMedia(inputPath) {
    const res = await runFfprobe(['-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate:format=duration', '-of', 'json', inputPath]);
    const info = JSON.parse(res.stdout || '{}');
    const streams = info.streams || [];
    const v = streams.find((s) => s.codec_type === 'video');
    return {
      hasVideo: !!v,
      hasAudio: streams.some((s) => s.codec_type === 'audio'),
      width: v ? parseInt(v.width, 10) || 0 : 0,
      height: v ? parseInt(v.height, 10) || 0 : 0,
      frameRate: v ? parseFloat(v.r_frame_rate) || 0 : 0,
      duration: parseFloat(info.format && info.format.duration) || 0
    };
  }

  static atempoChain(speed) {
    const parts = [];
    let s = speed;
    while (s > 2) { parts.push('atempo=2'); s /= 2; }
    while (s < 0.5) { parts.push('atempo=0.5'); s *= 2; }
    parts.push('atempo=' + fmtNum(s));
    return parts.join(',');
  }

  // Multi-track compositing render: clips are positioned by `start` (frames); later tracks overlay earlier ones.
  static async renderComposite({ timeline, outputPath, resolution, fps, format, grade = null }) {
    const IMG = /\.(png|jpe?g|gif|webp|bmp)$/i;
    const fpsNum = Number(fps) > 0 ? Number(fps) : (timeline.fps || 24);
    const tlFps = timeline.fps || fpsNum;
    let W = 1280, H = 720;
    if (resolution) {
      const [w, h] = String(resolution).toLowerCase().split('x').map((n) => parseInt(n, 10) || 0);
      if (w > 0 && h > 0) { W = w - (w % 2); H = h - (h % 2); }
    }
    const items = [];
    for (const track of timeline.tracks) {
      for (const clip of track.clips || []) {
        if (clip && clip.source && !clip.disabled) items.push({ clip, kind: track.kind });
      }
    }
    if (!items.some((i) => i.kind === 'video')) throw new Error('renderTimeline requires at least one clip with a source');
    const sec = (frames) => (Number(frames) || 0) / tlFps;
    const lenSec = (c) => Math.max(0.04, sec(MelFilmTimelineLen(c)));
    const total = Math.max(0.1, items.reduce((m, i) => Math.max(m, sec(i.clip.start) + lenSec(i.clip)), 0));

    const media = new Map();
    for (const it of items) {
      if (!media.has(it.clip.source)) {
        try { media.set(it.clip.source, IMG.test(it.clip.source) ? { hasAudio: false, hasVideo: true } : await MelFfmpeg.probeMedia(it.clip.source)); }
        catch (e) { media.set(it.clip.source, { hasAudio: it.kind === 'audio', hasVideo: it.kind === 'video' }); }
      }
    }

    const args = ['-y'];
    const filters = [];
    const inputIdx = new Map();
    items.forEach((it, n) => {
      if (IMG.test(it.clip.source)) args.push('-loop', '1', '-framerate', String(fpsNum), '-t', fmtNum(lenSec(it.clip)));
      args.push('-i', it.clip.source);
      inputIdx.set(it, n);
    });

    filters.push('color=c=black:s=' + W + 'x' + H + ':r=' + fpsNum + ':d=' + fmtNum(total) + '[base0]');
    let cur = 'base0';
    let layer = 0;
    const audioLabels = [];
    items.forEach((it) => {
      const c = it.clip;
      const i = inputIdx.get(it);
      const speed = Number(c.speed) > 0 ? Number(c.speed) : 1;
      const inS = sec(c.inPoint), outS = sec(c.outPoint);
      const startS = sec(c.start);
      const len = lenSec(c);
      const isImage = IMG.test(c.source);
      const info = media.get(c.source) || {};
      if (it.kind === 'video' && info.hasVideo !== false) {
        const f = [];
        if (!isImage) f.push('trim=start=' + fmtNum(inS) + ':end=' + fmtNum(outS > inS ? outS : inS + len));
        f.push(speed !== 1 ? 'setpts=(PTS-STARTPTS)/' + fmtNum(speed) : 'setpts=PTS-STARTPTS');
        f.push('fps=' + fpsNum);
        f.push('scale=' + W + ':' + H + ':force_original_aspect_ratio=decrease');
        f.push('format=rgba');
        f.push('pad=' + W + ':' + H + ':(ow-iw)/2:(oh-ih)/2:color=black@0');
        const eq = [];
        if (Number(c.brightness)) eq.push('brightness=' + fmtNum(Number(c.brightness) / 100));
        if (Number(c.contrast)) eq.push('contrast=' + fmtNum(1 + Number(c.contrast) / 100));
        if (Number(c.saturation)) eq.push('saturation=' + fmtNum(1 + Number(c.saturation) / 100));
        if (eq.length) f.push('eq=' + eq.join(':'));
        if (c.opacity !== undefined && Number(c.opacity) < 100) f.push('colorchannelmixer=aa=' + fmtNum(Math.max(0, Number(c.opacity)) / 100));
        if (Number(c.fadeIn) > 0) f.push('fade=t=in:st=0:d=' + fmtNum(Number(c.fadeIn)) + ':alpha=1');
        if (Number(c.fadeOut) > 0) f.push('fade=t=out:st=' + fmtNum(Math.max(0, len - Number(c.fadeOut))) + ':d=' + fmtNum(Number(c.fadeOut)) + ':alpha=1');
        f.push('setpts=PTS+' + fmtNum(startS) + '/TB');
        filters.push('[' + i + ':v]' + f.join(',') + '[cv' + layer + ']');
        filters.push('[' + cur + '][cv' + layer + ']overlay=0:0:eof_action=pass:repeatlast=0[base' + (layer + 1) + ']');
        cur = 'base' + (layer + 1);
        layer++;
      }
      const wantsAudio = info.hasAudio !== false && !isImage && (it.kind === 'audio' || (c.muted !== true));
      if (wantsAudio && info.hasAudio) {
        const a = ['atrim=start=' + fmtNum(inS) + ':end=' + fmtNum(outS > inS ? outS : inS + len), 'asetpts=PTS-STARTPTS'];
        if (speed !== 1) a.push(MelFfmpeg.atempoChain(speed));
        if (c.volume !== undefined && Number(c.volume) !== 100) a.push('volume=' + fmtNum(Math.max(0, Number(c.volume)) / 100));
        if (Number(c.fadeIn) > 0) a.push('afade=t=in:st=0:d=' + fmtNum(Number(c.fadeIn)));
        if (Number(c.fadeOut) > 0) a.push('afade=t=out:st=' + fmtNum(Math.max(0, len - Number(c.fadeOut))) + ':d=' + fmtNum(Number(c.fadeOut)));
        const ms = Math.round(startS * 1000);
        if (ms > 0) a.push('adelay=' + ms + '|' + ms);
        const label = 'ca' + audioLabels.length;
        filters.push('[' + i + ':a]' + a.join(',') + '[' + label + ']');
        audioLabels.push(label);
      }
    });

    let vfinal = cur;
    const g = grade || {};
    const gradeParts = [];
    if (Number(g.brightness) || Number(g.contrast) !== undefined && Number.isFinite(Number(g.contrast)) && Number(g.contrast) !== 1 || (Number.isFinite(Number(g.saturation)) && Number(g.saturation) !== 1)) {
      gradeParts.push('eq=brightness=' + fmtNum(Number(g.brightness) || 0) + ':contrast=' + fmtNum(Number.isFinite(Number(g.contrast)) ? Number(g.contrast) : 1) + ':saturation=' + fmtNum(Number.isFinite(Number(g.saturation)) ? Number(g.saturation) : 1));
    }
    if (Number.isFinite(Number(g.hue)) && Number(g.hue) !== 0) gradeParts.push('hue=h=' + fmtNum(Number(g.hue)));
    gradeParts.push('format=yuv420p');
    filters.push('[' + vfinal + ']' + gradeParts.join(',') + '[vout]');

    let aout = null;
    if (audioLabels.length === 1) aout = audioLabels[0];
    else if (audioLabels.length > 1) {
      filters.push(audioLabels.map((l) => '[' + l + ']').join('') + 'amix=inputs=' + audioLabels.length + ':duration=longest:normalize=0[amixed]');
      aout = 'amixed';
    }
    args.push('-filter_complex', filters.join(';'));
    args.push('-map', '[vout]');
    if (aout) args.push('-map', '[' + aout + ']');
    args.push('-t', fmtNum(total), '-r', String(fpsNum), '-c:v', 'libx264', '-pix_fmt', 'yuv420p');
    if (aout) args.push('-c:a', 'aac', '-b:a', '160k');
    args.push('-f', format || 'mp4', outputPath);
    return await runFfmpeg(args);
  }

  static async applyGrade({ inputPath, outputPath, grade = {} }) {
    const brightness = Number(grade.brightness) || 0;
    const contrast = Number(grade.contrast);
    const saturation = Number(grade.saturation);
    const hue = Number(grade.hue);
    const parts = ['eq=brightness=' + fmtNum(brightness) + ':contrast=' + fmtNum(Number.isFinite(contrast) ? contrast : 1) + ':saturation=' + fmtNum(Number.isFinite(saturation) ? saturation : 1)];
    if (Number.isFinite(hue) && hue !== 0) parts.push('hue=h=' + fmtNum(hue));
    const filter = parts.join(',');
    const args = ['-y', '-i', inputPath, '-vf', filter, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', outputPath];
    return await runFfmpeg(args);
  }

  static async renderTween({ inputPath, outputPath, keyframes, frameRate = 24, fps, width, height }) {
    if (!Array.isArray(keyframes) || keyframes.length === 0) {
      throw new Error('renderTween requires a non-empty keyframes array');
    }
    const exprs = buildTweenExpressions({ keyframes }, frameRate);
    const info = await MelFfmpeg.probe(inputPath);
    const inRate = info.frameRate || frameRate || 24;
    const lastFrame = keyframes.reduce((m, k) => Math.max(m, Number(k.frame) || 0), 0);
    const duration = info.nbFrames > 0 && inRate > 0 ? info.nbFrames / inRate : (lastFrame + 1) / (frameRate > 0 ? frameRate : 24);
    const props = sampleKeyframes(keyframes, 0); // constants for props that never change
    const outW = width || info.width;
    const outH = height || info.height;
    const rate = fps || inRate || 24;

    let chain = 'format=rgba';
    if (exprs.scale) {
      chain += ",scale=w='max(1,iw*(" + exprs.scale + "))':h='max(1,ih*(" + exprs.scale + "))':eval=frame";
    } else if (props.scale !== 1) {
      chain += ",scale=w='max(1,iw*" + fmtNum(props.scale) + ")':h='max(1,ih*" + fmtNum(props.scale) + ")'";
    }
    if (exprs.rotation) {
      chain += ",rotate=a='" + exprs.rotation + "':fillcolor=none";
    } else if (props.rotation !== 0) {
      chain += ',rotate=a=' + fmtNum(props.rotation) + ':fillcolor=none';
    }
    const alpha = exprs.opacity || (props.opacity !== 1 ? fmtNum(props.opacity) : null);
    if (alpha) {
      // geq reads time as T, all other filters use t.
      chain += ",geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*(" + alpha.replace(/\bt\b/g, 'T') + ")'";
    }
    const xExpr = exprs.x || (props.x !== 0 ? fmtNum(props.x) : null);
    const yExpr = exprs.y || (props.y !== 0 ? fmtNum(props.y) : null);
    const overlay = '[1:v][v0]overlay=x=\'(W-w)/2' + (xExpr ? '+(' + xExpr + ')' : '') +
      '\':y=\'(H-h)/2' + (yExpr ? '+(' + yExpr + ')' : '') + '\':eval=frame[vout]';
    const filter = '[0:v]' + chain + '[v0];' + overlay;

    const args = ['-y', '-i', inputPath];
    args.push('-f', 'lavfi', '-i', 'color=c=black:s=' + outW + 'x' + outH + ':r=' + rate + ':d=' + fmtNum(duration));
    args.push('-filter_complex', filter);
    args.push('-map', '[vout]');
    args.push('-map', '0:a?');
    if (fps) args.push('-r', String(fps));
    args.push('-c:v', 'libx264');
    args.push('-pix_fmt', 'yuv420p');
    args.push('-c:a', 'aac');
    args.push('-b:a', '128k');
    args.push(outputPath);
    return await runFfmpeg(args);
  }
}

module.exports = { MelFfmpeg, runFfmpeg, runFfprobe };
