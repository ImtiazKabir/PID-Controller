// Full-screen step-by-step lesson: one dt frame at a time, broken into
// the exact calculations a student does by hand.
import { simulate, PLANTS } from './sim.js';
import { ticks, fmt as fmtTick } from './plot.js';
import { arrow, tag } from './scenes/util.js';

const C = { r: '#374151', y: '#2563eb', e: '#e11d48', P: '#ea580c', I: '#16a34a', D: '#9333ea', u: '#111827' };

const STEPS = [
  { id: 'read', pill: 'Read r, y', title: 'Read the target and the output' },
  { id: 'e', pill: 'e', title: 'Error' },
  { id: 'P', pill: 'P', title: 'Proportional term' },
  { id: 'S', pill: '∫e', title: 'Running area of the error' },
  { id: 'I', pill: 'I', title: 'Integral term' },
  { id: 'dE', pill: 'de/dt', title: 'Slope of the error' },
  { id: 'D', pill: 'D', title: 'Derivative term' },
  { id: 'u', pill: 'u', title: 'Controller output' },
  { id: 'y', pill: 'next y', title: 'The plant reacts: next output' },
];
const NS = STEPS.length;
const SPEEDS = [{ l: 'slow', ms: 4500 }, { l: 'medium', ms: 2500 }, { l: 'fast', ms: 1000 }];

const $ = (id) => document.getElementById(id);
const f = (v, d = 3) => {
  if (!Number.isFinite(v)) return '∞';
  const a = Math.abs(v);
  const s = a >= 1e4 ? a.toExponential(2) : a.toFixed(d);
  return (v < 0 && Number(s) !== 0 ? '−' : '') + s;
};
const p = (v) => (v < 0 && Number(Math.abs(v).toFixed(3)) !== 0 ? `(${f(v)})` : f(v));
const n = (v) => String(+(+v).toFixed(4)).replace('-', '−'); // constants: 2, 0.1, 0.5
const K = (name, sub, col) => `<span class="kc" style="color:${col}">${name}<sub>${sub}</sub></span>`;
const KP = K('K', 'p', C.P), KI = K('K', 'i', C.I), KD = K('K', 'd', C.D);

let W = null; // lesson state
let timer = null;

const L = (k, st) => k * NS + st;
function shown(Lp) {
  const cur = L(W.k, W.step);
  if (Lp < cur) return true;
  if (Lp > cur) return false;
  return W.mode === 'show' || W.answered.has(cur) || STEPS[W.step].id === 'read';
}
// which step produces each value of frame j
const yShown = (j) => (j === 0 ? true : shown(L(j - 1, 8)));
const valShown = (j, id) => shown(L(j, STEPS.findIndex((s) => s.id === id)));

/* ------------------------------------------------------------------ */
/* plant: the simple update rule written out for hand calculation     */
/* ------------------------------------------------------------------ */
function plantInfo() {
  const key = W.cfg.plantKey;
  return {
    car: { extra: null, rule: 'y<sub>new</sub> = y + dt × (u − b × y) ÷ m' },
    tank: { extra: null, rule: 'y<sub>new</sub> = y + dt × g × u' },
    spring: { extra: { name: 'v', idx: 1, label: 'velocity v' }, rule: 'v<sub>new</sub> = v + dt × (u − c·v − k·y) ÷ m ,  y<sub>new</sub> = y + dt × v<sub>new</sub>' },
    heater: { extra: { name: 'h', idx: 0, label: 'element h' }, rule: 'h<sub>new</sub> = h + dt × (u − h) ÷ τ₁ ,  y<sub>new</sub> = y + dt × (h − y) ÷ τ₂' },
  }[key];
}

function plantLines(k) {
  const s = W.sim, c = W.cfg, P = c.params, dt = c.dt;
  const S0 = s.S[k], S1 = s.S[k + 1], u = s.u[k];
  switch (c.plantKey) {
    case 'car': {
      const y = S0[0], dy = S1[0] - y;
      return [
        { lhs: 'Δy', formula: 'dt × (u − b × y) ÷ m', subst: `${n(dt)} × (${f(u)} − ${n(P.b)} × ${p(y)}) ÷ ${n(P.m)}`, value: dy },
        { lhs: 'y<sub>new</sub>', formula: 'y + Δy', subst: `${f(y)} + ${p(dy)}`, value: S1[0] },
      ];
    }
    case 'tank': {
      const y = S0[0], dy = S1[0] - y;
      return [
        { lhs: 'Δy', formula: 'dt × g × u', subst: `${n(dt)} × ${n(P.g)} × ${p(u)}`, value: dy },
        { lhs: 'y<sub>new</sub>', formula: 'y + Δy', subst: `${f(y)} + ${p(dy)}`, value: S1[0] },
      ];
    }
    case 'spring': {
      const [y, v] = S0, a = (u - P.c * v - P.k * y) / P.m;
      return [
        { lhs: 'a', formula: '(u − c × v − k × y) ÷ m', subst: `(${f(u)} − ${n(P.c)} × ${p(v)} − ${n(P.k)} × ${p(y)}) ÷ ${n(P.m)}`, value: a },
        { lhs: 'v<sub>new</sub>', formula: 'v + dt × a', subst: `${f(v)} + ${n(dt)} × ${p(a)}`, value: S1[1] },
        { lhs: 'y<sub>new</sub>', formula: 'y + dt × v<sub>new</sub>', subst: `${f(y)} + ${n(dt)} × ${p(S1[1])}`, value: S1[0] },
      ];
    }
    case 'heater': {
      const [h, y] = S0;
      return [
        { lhs: 'h<sub>new</sub>', formula: 'h + dt × (u − h) ÷ τ₁', subst: `${f(h)} + ${n(dt)} × (${f(u)} − ${p(h)}) ÷ ${n(P.t1)}`, value: S1[0] },
        { lhs: 'y<sub>new</sub>', formula: 'y + dt × (h − y) ÷ τ₂', subst: `${f(y)} + ${n(dt)} × (${f(h)} − ${p(y)}) ÷ ${n(P.t2)}`, value: S1[1] },
      ];
    }
  }
  return [];
}

/* ------------------------------------------------------------------ */
/* what to say for each step                                           */
/* ------------------------------------------------------------------ */
function content(k, st) {
  const s = W.sim, c = W.cfg, dt = c.dt;
  const r = s.r[k], y = s.y[k], e = s.e[k];
  const t0 = n(k * dt), t1 = n((k + 1) * dt);
  const id = STEPS[st].id;
  const prev = k > 0;
  switch (id) {
    case 'read': return {
      why: `Frame k = ${k} runs from t = ${t0} s to t = ${t1} s. The target stays the same for the whole frame.`,
      lines: [
        { lhs: 'r', value: r, plain: true },
        { lhs: 'y', value: y, plain: true },
      ],
      graph: 'The grey dashed line is the target r. The blue dot is the output y at the start of the frame.',
      hand: prev
        ? `r: row ${k} of the target table. y: the “y<sub>new</sub>” you worked out at the end of frame ${k - 1}.`
        : `r: the first row of the target table. y: the start value y(0) = ${n(c.y0)}.`,
      note: k === W.startK && k > 0 ? `Frames 0 to ${k - 1} had no error (r = y), so nothing happened there. They are already filled in below.` : '',
      consts: [],
    };
    case 'e': return {
      why: 'How far is the output from the target?',
      lines: [{ lhs: 'e', formula: 'r − y', subst: `${f(r)} − ${p(y)}`, value: e }],
      graph: 'The red gap between the dashed line and the blue dot. It is also the height of the red bar in the lower graph.',
      hand: 'In this row: r minus y.',
      note: e < 0 ? 'Negative error: the output is above the target, so the controller will push down.' : '',
      consts: [],
    };
    case 'P': return {
      why: 'Push in proportion to how big the error is right now.',
      lines: [{ lhs: 'P', formula: `${KP} × e`, subst: `${n(c.Kp)} × ${p(e)}`, value: s.P[k] }],
      graph: `${KP} times the height of the highlighted error bar. A bigger gap means a bigger push.`,
      hand: `In this row: ${KP} × e.`,
      consts: ['Kp'],
    };
    case 'S': {
      const ip = prev ? s.integ[k - 1] : 0;
      const frozen = s.frozen[k];
      return {
        why: 'Keep a running total of the error × time. Leftover error keeps adding up.',
        lines: [frozen
          ? { lhs: '∫e', formula: '∫e from the last frame (unchanged)', subst: `${f(ip)}`, value: s.integ[k] }
          : { lhs: '∫e', formula: '(∫e of last frame) + e × dt', subst: `${f(ip)} + ${p(e)} × ${n(dt)}`, value: s.integ[k] }],
        graph: 'The total green area of the error bars so far (below zero counts as negative). This frame adds a strip: width dt, height e.',
        hand: prev ? 'The previous row’s ∫e, plus this row’s e × dt.' : 'There is no previous row, so start from 0 and add e × dt.',
        note: frozen ? 'Anti-windup: u is stuck at its limit, so the integral is not increased this frame.' : '',
        consts: ['dt'],
      };
    }
    case 'I': return {
      why: 'The integral term pushes harder the longer an error has been around.',
      lines: [{ lhs: 'I', formula: `${KI} × ∫e`, subst: `${n(c.Ki)} × ${p(s.integ[k])}`, value: s.I[k] }],
      graph: `${KI} times the green area.`,
      hand: `In this row: ${KI} × ∫e.`,
      consts: ['Ki'],
    };
    case 'dE': {
      if (c.dOnMeas) {
        return {
          why: 'How fast is the output changing? (derivative on measurement)',
          lines: prev
            ? [{ lhs: 'dy/dt', formula: '(y − y of last frame) ÷ dt', subst: `(${f(y)} − ${p(s.y[k - 1])}) ÷ ${n(dt)}`, value: s.dY[k] }]
            : [{ lhs: 'dy/dt', formula: '0 (no previous frame yet)', subst: '0', value: 0 }],
          graph: 'The slope of the blue line between the last two dots: rise ÷ run, with run = dt.',
          hand: prev ? '(this row’s y − previous row’s y) ÷ dt.' : 'First frame: there is no previous y, so use 0.',
          consts: ['dt'],
        };
      }
      return {
        why: 'How fast is the error changing?',
        lines: prev
          ? [{ lhs: 'de/dt', formula: '(e − e of last frame) ÷ dt', subst: `(${f(e)} − ${p(s.e[k - 1])}) ÷ ${n(dt)}`, value: s.dE[k] }]
          : [{ lhs: 'de/dt', formula: '0 (no previous error yet)', subst: '0', value: 0 }],
        graph: 'The slope of the purple line joining the tops of the last two error bars: rise Δe ÷ run dt.',
        hand: prev ? '(this row’s e − previous row’s e) ÷ dt.' : 'First frame: there is no previous error, so use 0.',
        note: prev && s.r[k] !== s.r[k - 1]
          ? 'The target just jumped, so the error jumped too. This big slope is the famous “derivative kick”.' : '',
        consts: ['dt'],
      };
    }
    case 'D': return {
      why: c.dOnMeas ? 'Brake against fast changes of the output.' : 'Brake when the error is changing quickly (it damps overshoot).',
      lines: [c.dOnMeas
        ? { lhs: 'D', formula: `−${KD} × dy/dt`, subst: `−${n(c.Kd)} × ${p(s.dY[k])}`, value: s.D[k] }
        : { lhs: 'D', formula: `${KD} × de/dt`, subst: `${n(c.Kd)} × ${p(s.dE[k])}`, value: s.D[k] }],
      graph: `${KD} times the slope of the purple line.`,
      hand: c.dOnMeas ? `In this row: −${KD} × dy/dt.` : `In this row: ${KD} × de/dt.`,
      consts: ['Kd'],
    };
    case 'u': {
      const lines = [{ lhs: s.sat[k] ? 'u<sub>raw</sub>' : 'u', formula: 'P + I + D', subst: `${f(s.P[k])} + ${p(s.I[k])} + ${p(s.D[k])}`, value: s.uRaw[k] }];
      if (s.sat[k]) {
        const lo = Math.min(c.uMin, c.uMax), hi = Math.max(c.uMin, c.uMax);
        lines.push({ lhs: 'u', formula: `limit to [${n(lo)}, ${n(hi)}]`, subst: `limit(${f(s.uRaw[k])})`, value: s.u[k] });
      }
      return {
        why: 'The controller’s total push is the sum of its three parts.',
        lines,
        graph: 'The bars on the right: P, I and D add up to u.',
        hand: 'In this row: P + I + D.',
        note: `u is held constant for this whole frame, from t = ${t0} s to t = ${t1} s.`,
        consts: [],
      };
    }
    case 'y': return {
      why: 'u pushes on the plant for one dt. Rule: new value = old value + dt × (how fast it changes).',
      lines: plantLines(k),
      graph: `The blue arrow: y moves from t = ${t0} s to t = ${t1} s while u is held.`,
      hand: `Use this row’s y and u in the rule. The result goes into the next row as its y.`,
      consts: ['dt', 'plant'],
    };
  }
}

/* ------------------------------------------------------------------ */
/* drawing                                                              */
/* ------------------------------------------------------------------ */
function prep(cv) {
  const Wd = cv.clientWidth, Hd = cv.clientHeight;
  if (!Wd || !Hd) return null;
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(Wd * dpr) || cv.height !== Math.round(Hd * dpr)) {
    cv.width = Math.round(Wd * dpr); cv.height = Math.round(Hd * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, Wd, Hd);
  return { ctx, W: Wd, H: Hd };
}

function axes(ctx, Wd, Hd, xr, yr) {
  const pad = { l: 62, r: 24, t: 16, b: 32 };
  const pw = Wd - pad.l - pad.r, ph = Hd - pad.t - pad.b;
  const X = (x) => pad.l + ((x - xr[0]) / (xr[1] - xr[0])) * pw;
  const Y = (y) => pad.t + (1 - (y - yr[0]) / (yr[1] - yr[0])) * ph;
  ctx.font = '15px system-ui, "Segoe UI", sans-serif';
  const yt = ticks(yr[0], yr[1], Math.max(2, Math.floor(ph / 45)));
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (const v of yt.list) {
    const py = Math.round(Y(v)) + 0.5;
    ctx.strokeStyle = v === 0 ? '#6b7280' : '#e8ebf0'; ctx.lineWidth = v === 0 ? 1.6 : 1;
    ctx.beginPath(); ctx.moveTo(pad.l, py); ctx.lineTo(pad.l + pw, py); ctx.stroke();
    ctx.fillStyle = '#566074'; ctx.fillText(fmtTick(v, yt.step), pad.l - 8, py);
  }
  // one vertical grid line per frame, labelled with t
  const dt = W.cfg.dt;
  const every = Math.max(1, Math.ceil((45 / pw) * ((xr[1] - xr[0]) / dt)));
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let j = Math.ceil(xr[0] / dt - 1e-9); j * dt <= xr[1] + 1e-9; j++) {
    const px = Math.round(X(j * dt)) + 0.5;
    ctx.strokeStyle = '#eef1f5'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(px, pad.t); ctx.lineTo(px, pad.t + ph); ctx.stroke();
    if (j % every === 0) { ctx.fillStyle = '#566074'; ctx.fillText(n(j * dt), px, pad.t + ph + 7); }
  }
  ctx.textAlign = 'right'; ctx.fillStyle = '#8590a3'; ctx.fillText('t (s)', pad.l - 8, pad.t + ph + 7);
  ctx.strokeStyle = '#c4cbd7'; ctx.strokeRect(pad.l + 0.5, pad.t + 0.5, pw, ph);
  return { X, Y, pad, pw, ph };
}

function windowOf(k) {
  const N = W.sim.N;
  const span = Math.min(12, N + 1);
  const w0 = Math.max(0, Math.min(k - 8, N + 1 - span));
  return { w0, w1: w0 + span - 1 };
}

function rangeOf(vals, pad = 0.15, minSpan = 0.2) {
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < minSpan) { const m = (hi + lo) / 2; lo = m - minSpan / 2; hi = m + minSpan / 2; }
  const d = (hi - lo) * pad;
  return [lo - d, hi + d];
}

function dot(ctx, x, y, col, r = 6, ring = false) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = ring ? '#fff' : col; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.stroke();
}

function drawA() {
  const P = prep($('wtA')); if (!P) return;
  const { ctx, W: Wd, H: Hd } = P;
  const s = W.sim, k = W.k, st = STEPS[W.step].id, dt = W.cfg.dt, N = s.N;
  const { w0, w1 } = windowOf(k);
  const yOf = (j) => W.plant.out(s.S[j]);
  const vals = [];
  for (let j = w0; j <= w1; j++) { if (j < N) vals.push(s.r[j]); if (j <= N) vals.push(yOf(j)); }
  const A = axes(ctx, Wd, Hd, [w0 * dt, w1 * dt], rangeOf(vals));
  const { X, Y } = A;

  // current frame band
  ctx.fillStyle = 'rgba(250, 204, 21, 0.18)';
  ctx.fillRect(X(k * dt), A.pad.t, X((k + 1) * dt) - X(k * dt), A.ph);

  ctx.save(); ctx.beginPath(); ctx.rect(A.pad.l, A.pad.t, A.pw, A.ph); ctx.clip();
  // target staircase
  ctx.strokeStyle = C.r; ctx.lineWidth = 3; ctx.setLineDash([10, 7]);
  ctx.beginPath();
  for (let j = w0; j < Math.min(w1, N); j++) {
    if (j > w0) ctx.lineTo(X(j * dt), Y(s.r[j]));
    else ctx.moveTo(X(j * dt), Y(s.r[j]));
    ctx.lineTo(X((j + 1) * dt), Y(s.r[j]));
  }
  ctx.stroke(); ctx.setLineDash([]);

  // output so far
  let last = 0;
  for (let j = 0; j <= Math.min(N, k + 1); j++) if (yShown(j)) last = j;
  ctx.strokeStyle = C.y; ctx.lineWidth = 3.5;
  ctx.beginPath();
  for (let j = Math.max(0, w0 - 1); j <= last; j++) {
    j === Math.max(0, w0 - 1) ? ctx.moveTo(X(j * dt), Y(yOf(j))) : ctx.lineTo(X(j * dt), Y(yOf(j)));
  }
  ctx.stroke();
  for (let j = w0; j <= last; j++) dot(ctx, X(j * dt), Y(yOf(j)), C.y, j === k ? 7 : 4.5);
  ctx.restore();

  const xk = X(k * dt), yk = Y(s.y[k]), rk = Y(s.r[k]);
  if (st === 'read') {
    dot(ctx, xk, rk, C.r, 9, true);
    dot(ctx, xk, yk, C.y, 9, true);
    tag(ctx, `r = ${f(s.r[k])}`, xk - 14, rk, { align: 'right', size: 16, color: C.r });
    tag(ctx, `y = ${f(s.y[k])}`, xk - 14, yk, { align: 'right', size: 16, color: C.y });
  }
  if (['e', 'P', 'S', 'I', 'dE', 'D', 'u'].includes(st) && valShown(k, 'e') && Math.abs(rk - yk) > 1) {
    const strong = st === 'e' || st === 'P';
    ctx.globalAlpha = strong ? 1 : 0.35;
    const bx = xk + 14;
    ctx.strokeStyle = C.e; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(bx, yk); ctx.lineTo(bx, rk);
    ctx.moveTo(bx - 7, yk); ctx.lineTo(bx + 7, yk); ctx.moveTo(bx - 7, rk); ctx.lineTo(bx + 7, rk); ctx.stroke();
    ctx.globalAlpha = 1;
    if (strong) sideTag(ctx, `e = ${f(s.e[k])}`, bx + 14, xk - 10, (yk + rk) / 2, { size: 16, color: C.e });
  }
  if (st === 'e' && !valShown(k, 'e')) tag(ctx, 'e = ?', xk + 14, (yk + rk) / 2, { align: 'left', size: 16, color: C.e });
  if ((st === 'dE' || st === 'D') && W.cfg.dOnMeas && k > 0) {
    const xa = X((k - 1) * dt), ya = Y(s.y[k - 1]);
    slopeTriangle(ctx, xa, ya, xk, yk, 'Δy', C.y);
  }
  if (st === 'y') {
    const x1 = X((k + 1) * dt), y1v = yOf(k + 1), y1 = Y(y1v);
    if (yShown(k + 1)) {
      ctx.setLineDash([6, 5]); ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(xk, yk); ctx.lineTo(x1, yk); ctx.stroke(); ctx.setLineDash([]);
      if (Math.abs(y1 - yk) > 6) arrow(ctx, x1, yk, x1, y1, { color: C.y, width: 4, head: 14 });
      tag(ctx, `Δy = ${f(y1v - s.y[k])}`, x1 - 12, (yk + y1) / 2, { align: 'right', size: 15, color: C.y });
      dot(ctx, x1, y1, C.y, 9, true);
      sideTag(ctx, `y new = ${f(y1v)}`, x1 + 14, x1 - 14, y1 + (y1 < yk ? -24 : 24), { size: 15, color: '#fff', bg: C.y, border: null });
    } else {
      ctx.setLineDash([6, 5]); ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(xk, yk); ctx.lineTo(x1, yk); ctx.stroke(); ctx.setLineDash([]);
      tag(ctx, 'y new = ?', x1 + 12, yk, { align: 'left', size: 16, color: C.y });
    }
    tag(ctx, `u = ${f(s.u[k])} held`, (xk + x1) / 2, A.pad.t + 14, { size: 13, color: C.u });
  }
}

// put a label right of xr, or left of xl if it would run off the canvas
function sideTag(ctx, text, xr, xl, y, opts) {
  const size = opts.size || 15;
  ctx.save(); ctx.font = `700 ${size}px system-ui, "Segoe UI", sans-serif`;
  const w = ctx.measureText(text).width + size * 0.9;
  ctx.restore();
  const fits = xr + w < ctx.canvas.clientWidth - 6;
  tag(ctx, text, fits ? xr : xl, y, { ...opts, align: fits ? 'left' : 'right' });
}

function slopeTriangle(ctx, xa, ya, xb, yb, riseLabel, col) {
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
  ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, ya); ctx.stroke(); ctx.setLineDash([]);
  if (Math.abs(yb - ya) > 6) arrow(ctx, xb, ya, xb, yb, { color: col, width: 3, head: 11 });
  ctx.strokeStyle = C.D; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, yb); ctx.stroke();
  dot(ctx, xa, ya, C.D, 6); dot(ctx, xb, yb, C.D, 6);
  tag(ctx, 'run = dt', (xa + xb) / 2, ya + (yb < ya ? 20 : -20), { size: 14, color: '#475569' });
  tag(ctx, `rise = ${riseLabel}`, xb + 12, (ya + yb) / 2, { align: 'left', size: 14, color: col });
}

function drawB() {
  const P = prep($('wtB')); if (!P) return;
  const { ctx, W: Wd, H: Hd } = P;
  const s = W.sim, k = W.k, st = STEPS[W.step].id, dt = W.cfg.dt, N = s.N;
  const { w0, w1 } = windowOf(k);
  const vals = [0];
  for (let j = w0; j < Math.min(w1, N); j++) vals.push(s.e[j]);
  const A = axes(ctx, Wd, Hd, [w0 * dt, w1 * dt], rangeOf(vals, 0.18));
  const { X, Y } = A;
  const area = st === 'S' || st === 'I';
  ctx.save(); ctx.beginPath(); ctx.rect(A.pad.l, A.pad.t, A.pw, A.ph); ctx.clip();
  for (let j = w0; j < Math.min(w1, N) && j <= k; j++) {
    if (!valShown(j, 'e')) continue;
    const cur = j === k;
    const x0 = X(j * dt), x1 = X((j + 1) * dt), y0 = Y(0), ye = Y(s.e[j]);
    let fill = '#fde2e7', stroke = '#f9a8b8';
    if (area) {
      const included = cur ? valShown(k, 'S') || st === 'S' : true;
      fill = included ? (cur ? '#4ade80' : '#bbf7d0') : '#f1f5f9';
      stroke = included ? '#16a34a' : '#cbd5e1';
    } else if (cur) { fill = '#fb7185'; stroke = C.e; }
    ctx.fillStyle = fill; ctx.fillRect(x0 + 1, Math.min(y0, ye), x1 - x0 - 2, Math.abs(ye - y0));
    ctx.strokeStyle = stroke; ctx.lineWidth = cur ? 2.5 : 1.5;
    ctx.strokeRect(x0 + 1, Math.min(y0, ye), x1 - x0 - 2, Math.abs(ye - y0));
    if (cur && st === 'P') {
      ctx.strokeStyle = C.P; ctx.lineWidth = 4;
      ctx.strokeRect(x0 + 1, Math.min(y0, ye), x1 - x0 - 2, Math.abs(ye - y0));
    }
  }
  ctx.restore();

  const xk = X(k * dt), xk1 = X((k + 1) * dt), ek = Y(s.e[k]), z = Y(0);
  const top = Math.min(ek, z), bottom = Math.max(ek, z);
  if (st === 'e' && valShown(k, 'e')) sideTag(ctx, `e = ${f(s.e[k])}`, xk1 + 10, xk - 10, (top + bottom) / 2, { size: 16, color: C.e });
  if (st === 'P') sideTag(ctx, `P = Kp × bar height = ${n(W.cfg.Kp)} × ${p(s.e[k])}`, xk1 + 10, xk - 10, (top + bottom) / 2, { size: 15, color: C.P });
  if (area) {
    sideTag(ctx, `this strip: ${p(s.e[k])} × ${n(dt)} = ${f(s.e[k] * dt)}`, xk1 + 10, xk - 10, (top + bottom) / 2, { size: 15, color: C.I });
    const tot = valShown(k, 'S') ? f(s.integ[k]) : '?';
    tag(ctx, `green area so far: ∫e = ${tot}`, A.pad.l + 12, A.pad.t + 18, { align: 'left', size: 16, color: C.I });
  }
  if ((st === 'dE' || st === 'D') && !W.cfg.dOnMeas) {
    if (k > 0) slopeTriangle(ctx, X((k - 1) * dt), Y(s.e[k - 1]), xk, ek, 'Δe', C.e);
    else sideTag(ctx, 'no previous bar → slope taken as 0', xk1 + 10, xk - 10, A.pad.t + 18, { size: 15, color: C.D });
  }
}

function drawBars() {
  const P = prep($('wtBars')); if (!P) return;
  const { ctx, W: Wd, H: Hd } = P;
  const s = W.sim, k = W.k;
  const items = [
    { id: 'P', v: s.P[k], c: C.P }, { id: 'I', v: s.I[k], c: C.I },
    { id: 'D', v: s.D[k], c: C.D }, { id: 'u', v: s.u[k], c: C.u },
  ];
  const m = Math.max(1e-9, ...items.map((i) => Math.abs(i.v)));
  const padT = 22, padB = 26, mid = padT + (Hd - padT - padB) / 2, half = (Hd - padT - padB) / 2;
  const bw = Math.min(70, Wd / 7), gap = (Wd - 4 * bw) / 5;
  ctx.strokeStyle = '#6b7280'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(8, mid); ctx.lineTo(Wd - 8, mid); ctx.stroke();
  ctx.font = '700 15px system-ui'; ctx.textAlign = 'center';
  items.forEach((it, i) => {
    const x = gap + i * (bw + gap);
    const vis = valShown(k, it.id);
    const h = (it.v / m) * half;
    if (vis) {
      ctx.fillStyle = it.c; ctx.globalAlpha = it.id === 'u' ? 1 : 0.85;
      ctx.fillRect(x, h >= 0 ? mid - h : mid, bw, Math.abs(h));
      ctx.globalAlpha = 1;
      ctx.fillStyle = it.c; ctx.textBaseline = h >= 0 ? 'bottom' : 'top';
      ctx.fillText(f(it.v, 2), x + bw / 2, h >= 0 ? mid - h - 3 : mid - h + 3);
    } else {
      ctx.setLineDash([5, 4]); ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2;
      ctx.strokeRect(x, mid - half * 0.4, bw, half * 0.4); ctx.setLineDash([]);
      ctx.fillStyle = '#94a3b8'; ctx.textBaseline = 'bottom'; ctx.fillText('?', x + bw / 2, mid - half * 0.4 - 3);
    }
    ctx.fillStyle = it.c; ctx.textBaseline = 'bottom';
    ctx.fillText(it.id === 'u' ? 'u' : it.id, x + bw / 2, Hd - 4);
    if (i < 3) {
      ctx.fillStyle = '#566074';
      ctx.fillText(i < 2 ? '+' : '=', x + bw + gap / 2, Hd - 4);
    }
  });
}

/* ------------------------------------------------------------------ */
/* worksheet table                                                      */
/* ------------------------------------------------------------------ */
function columns() {
  const ex = plantInfo().extra;
  const cols = [
    { id: 'k', h: 'k' }, { id: 't', h: 't (s)' }, { id: 'r', h: 'r', c: C.r }, { id: 'y', h: 'y', c: C.y },
  ];
  if (ex) cols.push({ id: 'x', h: ex.name, c: C.y });
  cols.push(
    { id: 'e', h: 'e', c: C.e },
    { id: 'P', h: 'P', c: C.P },
    { id: 'S', h: '∫e', c: C.I },
    { id: 'I', h: 'I', c: C.I },
    { id: 'dE', h: W.cfg.dOnMeas ? 'dy/dt' : 'de/dt', c: C.D },
    { id: 'D', h: 'D', c: C.D },
    { id: 'u', h: 'u', c: C.u },
  );
  return cols;
}

function cellValue(j, id) {
  const s = W.sim, N = s.N;
  const ex = plantInfo().extra;
  switch (id) {
    case 'k': return String(j);
    case 't': return n(j * W.cfg.dt);
    case 'r': return j < N && valShown(j, 'read') ? f(s.r[j]) : '';
    case 'y': return yShown(j) ? f(W.plant.out(s.S[j])) : '';
    case 'x': return yShown(j) ? f(s.S[j][ex.idx]) : '';
  }
  if (j >= N || !valShown(j, id)) return '';
  const map = { e: s.e, P: s.P, S: s.integ, I: s.I, dE: W.cfg.dOnMeas ? s.dY : s.dE, D: s.D, u: s.u };
  return f(map[id][j]);
}

function highlights() {
  const k = W.k, id = STEPS[W.step].id, d = W.cfg.dOnMeas;
  const ex = plantInfo().extra ? ['x'] : [];
  const H = {
    read: { refs: [], outs: [[k, 'r'], [k, 'y']] },
    e: { refs: [[k, 'r'], [k, 'y']], outs: [[k, 'e']] },
    P: { refs: [[k, 'e']], outs: [[k, 'P']] },
    S: { refs: [[k - 1, 'S'], [k, 'e']], outs: [[k, 'S']] },
    I: { refs: [[k, 'S']], outs: [[k, 'I']] },
    dE: { refs: d ? [[k - 1, 'y'], [k, 'y']] : [[k - 1, 'e'], [k, 'e']], outs: [[k, 'dE']] },
    D: { refs: [[k, 'dE']], outs: [[k, 'D']] },
    u: { refs: [[k, 'P'], [k, 'I'], [k, 'D']], outs: [[k, 'u']] },
    y: { refs: [[k, 'y'], [k, 'u'], ...ex.map((c) => [k, c])], outs: [[k + 1, 'y'], ...ex.map((c) => [k + 1, c])] },
  }[id];
  const key = (a) => `${a[0]}:${a[1]}`;
  return { refs: new Set(H.refs.map(key)), outs: new Set(H.outs.map(key)) };
}

function renderTable() {
  const cols = columns();
  const hl = highlights();
  const k = W.k, N = W.sim.N;
  const lastRow = yShown(k + 1) && k + 1 <= N ? k + 1 : k;
  let html = '<thead><tr>' + cols.map((c) => `<th style="${c.c ? `color:${c.c}` : ''}">${c.h}</th>`).join('') + '</tr></thead><tbody>';
  for (let j = 0; j <= lastRow; j++) {
    html += `<tr class="${j === k ? 'cur' : ''}">` + cols.map((c) => {
      const key = `${j}:${c.id}`;
      const cls = hl.outs.has(key) ? 'out' : hl.refs.has(key) ? 'ref' : '';
      let v = cellValue(j, c.id);
      if (cls === 'out' && v === '') v = '?';
      return `<td class="${cls}">${v}</td>`;
    }).join('') + '</tr>';
  }
  html += '</tbody>';
  const tbl = $('wtTable');
  tbl.innerHTML = html;
  const cur = tbl.querySelector('tr.cur');
  if (cur) {
    const wrap = $('wtSheet');
    const rowTop = cur.offsetTop, rowH = cur.offsetHeight;
    const head = tbl.querySelector('thead').offsetHeight;
    if (rowTop - head < wrap.scrollTop || rowTop + rowH * 2 > wrap.scrollTop + wrap.clientHeight) {
      wrap.scrollTop = Math.max(0, rowTop + rowH * 2 - wrap.clientHeight);
    }
  }
}

/* ------------------------------------------------------------------ */
/* step card                                                            */
/* ------------------------------------------------------------------ */
function renderCard() {
  const k = W.k, st = W.step, id = STEPS[st].id;
  const c = content(k, st);
  W.cur = c;
  const Lc = L(k, st);
  const try_ = W.mode === 'try' && id !== 'read';
  const answered = !try_ || W.answered.has(Lc);
  const hint = answered || W.hint.has(Lc);
  const typed = W.typed.get(Lc) || [];

  let lines = '';
  c.lines.forEach((ln, i) => {
    if (ln.plain) {
      lines += `<div class="wt-eq big"><span class="lhs">${ln.lhs}</span> = <b>${f(ln.value)}</b></div>`;
      return;
    }
    lines += `<div class="wt-block">
      <div class="wt-eq"><span class="lhs">${ln.lhs}</span> = ${ln.formula}</div>
      ${hint ? `<div class="wt-eq sub">= ${ln.subst}</div>` : ''}
      <div class="wt-eq res">= ${answered
        ? `<b>${f(ln.value)}</b>`
        : `<input class="wt-in" data-i="${i}" type="text" inputmode="decimal" autocomplete="off" placeholder="your answer" value="${typed[i] ?? ''}">`}</div>
    </div>`;
  });

  const tryRow = try_ && !answered
    ? `<div class="wt-try"><button class="btn primary" id="wtCheck">Check ✓</button>
       ${hint ? '' : '<button class="btn" id="wtHint">Hint</button>'}
       <button class="btn" id="wtReveal">Show answer</button>
       <span class="wt-msg ${W.msg?.ok ? 'ok' : 'bad'}">${W.msg?.L === Lc ? W.msg.text : ''}</span></div>`
    : (try_ && W.msg?.L === Lc && W.msg.ok ? `<div class="wt-try"><span class="wt-msg ok">${W.msg.text}</span></div>` : '');

  const end = k === W.sim.N - 1 && st === NS - 1 && shown(Lc);
  $('wtCard').innerHTML = `
    <div class="wt-head"><span class="wt-no">Step ${st + 1} of ${NS}</span><h3>${STEPS[st].title}</h3></div>
    <p class="wt-why">${c.why}</p>
    ${c.rule ? `<div class="wt-rule">${c.rule}</div>` : ''}
    <div class="wt-lines">${lines}</div>
    ${tryRow}
    <div class="wt-where">
      <div><span class="ic">📈</span><span><b>On the graph:</b> ${c.graph}</span></div>
      <div><span class="ic">✏️</span><span><b>By hand:</b> ${c.hand}</span></div>
    </div>
    ${c.note ? `<div class="wt-note">${c.note}</div>` : ''}
    ${end ? '<div class="wt-note done">🎉 That was the last frame. Close the lesson or jump back to any frame.</div>' : ''}`;

  if (try_ && !answered) {
    const ins = [...$('wtCard').querySelectorAll('.wt-in')];
    ins.forEach((inp) => inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); check(); } }));
    ins.forEach((inp) => inp.addEventListener('input', () => {
      W.typed.set(Lc, ins.map((x) => x.value));
    }));
    $('wtCheck').onclick = check;
    if ($('wtHint')) $('wtHint').onclick = () => { W.hint.add(Lc); render(); };
    $('wtReveal').onclick = () => { reveal(); };
    const first = ins.find((x) => !x.value) || ins[0];
    if (first && W.focusInput) { first.focus(); W.focusInput = false; }
  }
}

function parseNum(str) {
  const v = parseFloat(String(str).replace(/[−–]/g, '-').replace(',', '.').trim());
  return Number.isFinite(v) ? v : null;
}

function check() {
  const Lc = L(W.k, W.step);
  const ins = [...$('wtCard').querySelectorAll('.wt-in')];
  W.typed.set(Lc, ins.map((x) => x.value));
  let allOk = true;
  W.cur.lines.forEach((ln, i) => {
    const inp = ins.find((x) => +x.dataset.i === i);
    if (!inp) return;
    const v = parseNum(inp.value);
    const ok = v !== null && Math.abs(v - ln.value) <= Math.max(0.006, 0.02 * Math.abs(ln.value));
    if (!ok) allOk = false;
  });
  if (allOk) {
    W.answered.add(Lc);
    W.msg = { L: Lc, ok: true, text: '✓ Correct!' };
  } else {
    W.hint.add(Lc);
    W.msg = { L: Lc, ok: false, text: 'Not quite. Use the numbers in the hint line and try again.' };
    W.focusInput = true;
  }
  render();
}

function reveal() {
  const Lc = L(W.k, W.step);
  W.answered.add(Lc);
  W.msg = null;
  render();
}

/* ------------------------------------------------------------------ */
/* navigation                                                           */
/* ------------------------------------------------------------------ */
function next() {
  const Lc = L(W.k, W.step);
  if (!shown(Lc)) { reveal(); return; }
  if (W.step < NS - 1) W.step++;
  else if (W.k < W.sim.N - 1) { W.k++; W.step = 0; }
  else { stopAuto(); return; }
  W.msg = null; W.focusInput = true;
  render();
}
function back() {
  if (W.step > 0) W.step--;
  else if (W.k > 0) { W.k--; W.step = NS - 1; }
  W.msg = null;
  render();
}
function jumpFrame(k) {
  W.k = Math.max(0, Math.min(W.sim.N - 1, k | 0));
  W.step = 0;
  W.msg = null;
  render();
}

function startAuto() {
  if (W.mode === 'try') return;
  stopAuto();
  W.auto = true;
  timer = setInterval(() => {
    if (W.k === W.sim.N - 1 && W.step === NS - 1) { stopAuto(); return; }
    next();
  }, SPEEDS[W.speed].ms);
  $('wtAuto').textContent = '⏸ Pause';
}
function stopAuto() {
  clearInterval(timer); timer = null;
  if (W) W.auto = false;
  $('wtAuto').textContent = '▶ Auto';
}

/* ------------------------------------------------------------------ */
function render() {
  const k = W.k, dt = W.cfg.dt;
  $('wtFrame').textContent = `Frame k = ${k}  ·  t = ${n(k * dt)} → ${n((k + 1) * dt)} s`;
  $('wtGo').value = k;
  $('wtGo').max = W.sim.N - 1;
  // constants: highlight the ones used in this step
  const hot = new Set(content(k, W.step).consts);
  document.querySelectorAll('#wtConsts .kchip').forEach((el) => el.classList.toggle('hot', hot.has(el.dataset.k)));
  // pills
  $('wtSteps').innerHTML = STEPS.map((s, i) => {
    const Li = L(k, i);
    const state = i === W.step ? 'cur' : shown(Li) ? 'done' : '';
    return `<li><button class="pill ${state}" data-i="${i}">${i + 1}. ${s.pill}</button></li>`;
  }).join('');
  $('wtSteps').querySelectorAll('button').forEach((b) => { b.onclick = () => { W.step = +b.dataset.i; W.msg = null; render(); }; });
  // next button label
  const Lc = L(k, W.step);
  $('wtNext').textContent = shown(Lc) ? 'Next ▶' : 'Show answer ▶';
  $('wtBack').disabled = k === 0 && W.step === 0;
  $('wtAuto').hidden = W.mode === 'try';
  $('wtSpeed').hidden = W.mode === 'try';
  renderCard();
  drawA(); drawB(); drawBars();
  renderTable();
}

function renderConsts() {
  const c = W.cfg, pl = PLANTS[c.plantKey];
  const sym = { t1: 'τ₁', t2: 'τ₂' };
  const params = pl.params.map((q) => `${sym[q.key] || q.key} = ${n(c.params[q.key])}`).join(', ');
  $('wtConsts').innerHTML = `
    <span class="kchip" data-k="Kp">${KP} = ${n(c.Kp)}</span>
    <span class="kchip" data-k="Ki">${KI} = ${n(c.Ki)}</span>
    <span class="kchip" data-k="Kd">${KD} = ${n(c.Kd)}</span>
    <span class="kchip" data-k="dt">dt = ${n(c.dt)} s</span>
    <span class="kchip" data-k="plant" title="${pl.name}">${pl.short}: ${params}</span>`;
}

export function isOpen() { return !$('wt').hidden; }

export function openWalkthrough(r, cfg) {
  const c = { ...cfg, method: 'euler', clampOn: !!cfg.clampOn };
  const sim = simulate(r, c);
  let startK = 0;
  while (startK < sim.N - 1 && Math.abs(sim.e[startK]) < 1e-12) startK++;
  if (startK >= sim.N - 1 && Math.abs(sim.e[startK]) < 1e-12) startK = 0;
  W = {
    sim, cfg: c, plant: PLANTS[c.plantKey], startK,
    k: startK, step: 0, mode: W?.mode || 'show', speed: W?.speed ?? 0,
    answered: new Set(), hint: new Set(), typed: new Map(), msg: null, focusInput: true, auto: false,
  };
  document.querySelectorAll('#wtMode .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === W.mode));
  $('wtSpeed').value = W.speed;
  renderConsts();
  $('wt').hidden = false;
  document.body.style.overflow = 'hidden';
  $('wt').requestFullscreen?.().catch(() => {});
  render();
}

function close() {
  stopAuto();
  $('wt').hidden = true;
  document.body.style.overflow = '';
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

export function initWalkthrough() {
  $('wtSpeed').innerHTML = SPEEDS.map((s, i) => `<option value="${i}">${s.l}</option>`).join('');
  $('wtNext').onclick = () => { stopAuto(); next(); };
  $('wtBack').onclick = () => { stopAuto(); back(); };
  $('wtAuto').onclick = () => (W.auto ? stopAuto() : startAuto());
  $('wtSpeed').onchange = () => { W.speed = +$('wtSpeed').value; if (W.auto) startAuto(); };
  $('wtSkip').onclick = () => { stopAuto(); if (W.k < W.sim.N - 1) jumpFrame(W.k + 1); };
  $('wtGo').addEventListener('change', () => { stopAuto(); jumpFrame(+$('wtGo').value); });
  $('wtClose').onclick = close;
  $('wtFs').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else $('wt').requestFullscreen?.().catch(() => {});
  };
  document.querySelectorAll('#wtMode .seg-btn').forEach((b) => {
    b.onclick = () => {
      W.mode = b.dataset.mode;
      if (W.mode === 'try') stopAuto();
      document.querySelectorAll('#wtMode .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      W.focusInput = true;
      render();
    };
  });
  document.addEventListener('keydown', (e) => {
    if (!W || !isOpen()) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === 'Enter') { e.preventDefault(); stopAuto(); next(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); stopAuto(); back(); }
    else if (e.key === ' ') { e.preventDefault(); W.auto ? stopAuto() : startAuto(); }
    else if (e.key === 'Escape' && !document.fullscreenElement) close();
  });
  const ro = new ResizeObserver(() => { if (W && isOpen()) { drawA(); drawB(); drawBars(); } });
  ['wtA', 'wtB', 'wtBars'].forEach((id) => ro.observe($(id)));
}
