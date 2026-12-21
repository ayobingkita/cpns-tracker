// Suara kucing saat diklik: 14 klip pendek (audio/cat-01..14.mp3), diambil satu per satu saat dibutuhkan.
// Web Audio supaya latensinya kecil; klip baru memotong klip lama dengan fade out cepat; tidak pernah mengulang klip yang sama berturut-turut.
const COUNT = 14;
const buffers = new Map();
let ctx = null, current = null, last = -1, upcoming = -1;

const url = (i) => `audio/cat-${String(i + 1).padStart(2, '0')}.mp3`;

function pick() {
  let i;
  do { i = Math.floor(Math.random() * COUNT); } while (i === last && COUNT > 1);
  return i;
}

function load(i) {
  if (buffers.has(i)) return buffers.get(i);
  const p = fetch(url(i))
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
    .then((buf) => new Promise((ok, fail) => ctx.decodeAudioData(buf, ok, fail)))
    .catch(() => { buffers.delete(i); return null; });
  buffers.set(i, p);
  return p;
}

export function playCatSound() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume();
    const i = upcoming >= 0 && upcoming !== last ? upcoming : pick();
    last = i;
    upcoming = pick();
    load(upcoming);   // siapkan klip berikutnya agar klik selanjutnya langsung bunyi
    load(i).then((buf) => {
      if (!buf || last !== i) return;
      if (current) {  // potong yang masih berbunyi dengan fade out 40 ms
        const { gain, src } = current;
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.04);
        src.stop(ctx.currentTime + 0.05);
      }
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = buf;
      gain.gain.value = 0.9;
      src.connect(gain).connect(ctx.destination);
      src.onended = () => { if (current && current.src === src) current = null; };
      src.start();
      current = { src, gain };
    });
  } catch (e) { /* suara hanya hiasan: gagal diam-diam */ }
}
