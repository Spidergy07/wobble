import { LINES } from './lines.js';
let ctx; const clips = new Map();

// Call inside a tap: phones only allow sound after one.
export async function unlock() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
  if (navigator.audioSession) navigator.audioSession.type = 'playback';   // iPhone: play even with the silent switch on
  await ctx.resume();
  await Promise.all(Object.keys(LINES).map(async id => {
    if (clips.has(id)) return;
    try {
      const r = await fetch(`voice/${id}.wav`);
      if (r.ok) clips.set(id, await ctx.decodeAudioData(await r.arrayBuffer()));
    } catch { /* no clip: the phone's own voice reads it */ }
  }));
}

export function hush() { window.speechSynthesis?.cancel(); playing?.stop(); playing = null; }
let playing = null;

export function say(id) {
  const text = LINES[id];
  return new Promise(done => {
    const guard = setTimeout(done, 2500 + text.length * 90);   // never let a stuck voice stop the check
    const end = () => { clearTimeout(guard); done(); };
    if (clips.has(id)) {
      playing = ctx.createBufferSource(); playing.buffer = clips.get(id);
      playing.connect(ctx.destination); playing.onended = end; playing.start();
    } else if (window.speechSynthesis) {
      const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = 0.95; u.onend = u.onerror = end;
      speechSynthesis.speak(u);
    } else end();
  });
}

export function beep(hz = 660, s = 0.18) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.frequency.value = hz; g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + s);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + s);
}
