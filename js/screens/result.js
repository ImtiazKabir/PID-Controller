// Screen 3: the computed output y drawn over the target r, with a t, r, y table.
import { state, C } from '../state.js';
import { PLANTS } from '../sim.js';
import { Plot } from '../plot.js';
import { $, keepVisible, tDecimals } from '../ui.js';
import { v, Kp, Ki, Kd, dt as DT, at, num, kn } from '../math.js';

let plot, hl = null;

function yRange(s) {
  let lo = Infinity, hi = -Infinity, rlo = Infinity, rhi = -Infinity;
  for (let k = 0; k < s.N; k++) { rlo = Math.min(rlo, s.r[k]); rhi = Math.max(rhi, s.r[k]); }
  for (const y of s.yf) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
  lo = Math.min(lo, rlo); hi = Math.max(hi, rhi);
  const span = Math.max(rhi - rlo, 0.5);
  lo = Math.max(lo, rlo - 3 * span); hi = Math.min(hi, rhi + 3 * span); // keep runaway runs readable
  if (hi - lo < 1e-6) { lo -= 0.5; hi += 0.5; }
  const pad = (hi - lo) * 0.08;
  return [lo - pad, hi + pad];
}

function setCursor(k) {
  const s = state.sim;
  if (hl != null) $('resTable').querySelector(`tr[data-k="${hl}"]`)?.classList.remove('hl');
  hl = k;
  if (k == null) { plot.cursor = null; plot.draw(); return; }
  const tr = $('resTable').querySelector(`tr[data-k="${k}"]`);
  tr?.classList.add('hl');
  keepVisible($('resWrap'), tr);
  const dots = [{ y: s.yf[k], color: C.y }];
  if (k < s.N) dots.unshift({ y: s.r[k], color: C.r });
  plot.cursor = { x: k * s.dt, dots };
  plot.draw();
}

export function initResult() {
  plot = new Plot($('resultPlot'), { fontSize: 15, padL: 64, padB: 34 });
  plot.onHover = (t) => {
    if (t == null || !state.sim) return setCursor(null);
    setCursor(Math.max(0, Math.min(state.sim.N, Math.round(t / state.sim.dt))));
  };
  $('resTable').addEventListener('mouseover', (e) => {
    const tr = e.target.closest('tr[data-k]');
    if (tr) setCursor(+tr.dataset.k);
  });
  $('resTable').addEventListener('mouseleave', () => setCursor(null));
}

export function enterResult() {
  const s = state.sim;
  if (!s) return;
  plot.xr = [0, s.N * s.dt];
  plot.yr = yRange(s);
  plot.series = [
    { x: s.t, y: s.r, step: true, stepW: s.dt, color: C.r, width: 3, dash: [10, 7] },
    { x: s.tf, y: s.yf, color: C.y, width: 3.5, dots: true, dotR: 3.5 },
  ];
  plot.cursor = null;
  plot.draw();

  const d = tDecimals(s.dt), out = PLANTS[state.rule].out;
  let rows = '';
  for (let k = 0; k <= s.N; k++) {
    rows += `<tr data-k="${k}"><td class="t">${(k * s.dt).toFixed(d)}</td><td>${k < s.N ? num(s.r[k]) : ''}</td><td>${num(out(s.S[k]))}</td></tr>`;
  }
  $('resTable').innerHTML = `<thead><tr><th>${v('t')}</th><th style="color:${C.r}">${v('r')}</th><th style="color:${C.y}">${v('y')}</th></tr></thead><tbody>${rows}</tbody>`;
  hl = null;

  const c = s.cfg, pl = PLANTS[state.rule];
  const sym = { t1: 'τ<sub>1</sub>', t2: 'τ<sub>2</sub>' };
  const params = pl.params.map((q) => `${sym[q.key] || v(q.key)} = ${kn(c.params[q.key])}`).join(', ');
  $('resultSummary').innerHTML = `<div class="summary">
    ${Kp} = ${kn(c.Kp)}, ${Ki} = ${kn(c.Ki)}, ${Kd} = ${kn(c.Kd)}<br>
    ${DT} = ${kn(c.dt)}, ${at('y', '0')} = ${kn(c.y0)}${params ? `<br>${params}` : ''}</div>
    ${s.unstable ? '<p class="note-bad">The output runs away: this controller is unstable. Try smaller gains.</p>' : ''}`;
}
