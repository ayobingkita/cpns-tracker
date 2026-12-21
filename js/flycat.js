// Kucing terbang melintasi layar saat sebuah kotak dicentang. Hanya Web Animations API, tanpa pustaka.
import { CAT_HTML } from './cat.js';

const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let flying = 0;

export function flyCat() {
  if (reduced() || flying >= 2 || !document.body.animate) return;
  const w = window.innerWidth, h = window.innerHeight;
  const size = w < 600 ? 104 : 140;
  const el = document.createElement('div');
  el.className = 'fly-cat';
  el.setAttribute('aria-hidden', 'true');
  el.style.width = `${size}px`;
  el.innerHTML = CAT_HTML;
  document.body.appendChild(el);
  flying += 1;
  const y0 = h * (0.5 + Math.random() * 0.18);   // tinggi awal acak supaya tidak monoton
  const x0 = w + 20, x1 = -size - 20, mid = (x0 + x1) / 2;
  const a = el.animate([
    { transform: `translate(${x0}px, ${y0}px) rotate(-6deg)`, opacity: 0 },
    { transform: `translate(${x0 + (mid - x0) * 0.25}px, ${y0 - h * 0.08}px) rotate(-10deg)`, opacity: 1, offset: 0.12 },
    { transform: `translate(${mid}px, ${y0 - h * 0.2}px) rotate(2deg)`, opacity: 1, offset: 0.5 },
    { transform: `translate(${x1 + (mid - x1) * 0.25}px, ${y0 - h * 0.1}px) rotate(8deg)`, opacity: 1, offset: 0.88 },
    { transform: `translate(${x1}px, ${y0 - h * 0.02}px) rotate(10deg)`, opacity: 0 },
  ], { duration: 1900, easing: 'ease-in-out', fill: 'forwards' });
  const done = () => { el.remove(); flying -= 1; };
  a.onfinish = done;
  a.oncancel = done;
}
