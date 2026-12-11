// Tiny helpers that build math as HTML (typeset with a serif math font via CSS).
import { C } from './state.js';

export const v = (x) => `<i>${x}</i>`;                                   // italic variable
export const frac = (a, b) => `<span class="frac"><span>${a}</span><span>${b}</span></span>`;
export const M = (html) => `<span class="math">${html}</span>`;
export const Kp = `<span class="kc" style="color:${C.P}">${v('K')}<sub>p</sub></span>`;
export const Ki = `<span class="kc" style="color:${C.I}">${v('K')}<sub>i</sub></span>`;
export const Kd = `<span class="kc" style="color:${C.D}">${v('K')}<sub>d</sub></span>`;
export const dt = v('dt');
export const integ = `∫${v('e')}`;
export const prev = (x) => `${x}<sub>prev</sub>`;
export const deriv = (x) => frac(`d${v(x)}`, `d${v('t')}`);
export const at = (x, arg) => `${v(x)}(${arg})`;                         // y(t+dt)

// numbers: 3 decimals, a real minus sign
export function num(x, d = 3) {
  if (!Number.isFinite(x)) return '∞';
  const a = Math.abs(x);
  let s = a >= 1e5 ? a.toExponential(2) : a.toFixed(d);
  if (!s.includes('e') && s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, ''); // 1.000 → 1, 0.250 → 0.25
  return (x < 0 && Number(s) !== 0 ? '−' : '') + s;
}
// a number that is being substituted: wrap negatives in brackets
export const pn = (x) => (x < 0 && Number(Math.abs(x).toFixed(3)) !== 0 ? `(${num(x)})` : num(x));
// constants as typed by the user: 2, 0.1, 0.5
export const kn = (x) => String(+(+x).toFixed(4)).replace('-', '−');
