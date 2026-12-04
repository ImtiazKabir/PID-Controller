import { Plot, decimals } from './plot.js';
import { Editor, PRESETS, effective } from './input.js';
import { PLANTS, simulate, computeMetrics } from './sim.js';
import { buildPlayback, samplePlayback } from './interp.js';
import { SCENES } from './scenes/index.js';
import { initWalkthrough, openWalkthrough, isOpen as lessonOpen } from './walkthrough.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const C = { r: '#374151', y: '#2563eb', e: '#e11d48', P: '#ea580c', I: '#16a34a', D: '#9333ea', u: '#111827' };

const GAINS = [
  { key: 'Kp', html: 'K<sub>p</sub>', max: 20, step: 0.05, color: C.P, desc: 'Proportional: pushes harder the bigger the error is right now.' },
  { key: 'Ki', html: 'K<sub>i</sub>', max: 20, step: 0.05, color: C.I, desc: 'Integral: remembers past error and keeps pushing until it is gone.' },
  { key: 'Kd', html: 'K<sub>d</sub>', max: 5, step: 0.01, color: C.D, desc: 'Derivative: reacts to how fast the error is changing (a brake on overshoot).' },
];
const GAIN_PRESETS = [
  { name: 'P only', g: { Kp: 2, Ki: 0, Kd: 0 } },
  { name: 'PI', g: { Kp: 2, Ki: 1, Kd: 0 } },
  { name: 'PID (balanced)', g: { Kp: 3, Ki: 1.5, Kd: 0.3 } },
  { name: 'Integral-heavy (wobbly)', g: { Kp: 1, Ki: 8, Kd: 0 } },
  { name: 'Too aggressive', g: { Kp: 18, Ki: 5, Kd: 0 } },
  { name: 'All zero', g: { Kp: 0, Ki: 0, Kd: 0 } },
];

const state = {
  dt: 0.1, T: 10, yMin: -0.5, yMax: 1.5, snap: 0.05,
  samples: [],
  mode: 'graph',
  gains: { Kp: 2, Ki: 1, Kd: 0.1 },
  plantKey: 'car',
  plantParams: Object.fromEntries(Object.entries(PLANTS).map(([k, p]) => [k, Object.fromEntries(p.params.map((q) => [q.key, q.value]))])),
  adv: { y0: 0, clampOn: false, uMin: -5, uMax: 5, antiWindup: true, dOnMeas: false, handRule: false },
  hasRun: false,
  sim: null, metrics: null, ranges: null,
  reveal: 0, cursor: 0, simPlaying: false, simFps: 8,
  hidden: { P: false, I: false, D: false, u: false },
  sceneId: SCENES[0].id, pb: null, tPlay: 0, playing: false, playSpeed: 1,
};
let undoStack = [];

const nFrames = () => Math.max(1, Math.round(state.T / state.dt));

/* =================== number formatting =================== */
function f(v, d = 3) {
  if (!Number.isFinite(v)) return '∞';
  const a = Math.abs(v);
  const s = a >= 1e4 ? a.toExponential(2) : a.toFixed(d);
  return (v < 0 && Number(s) !== 0 ? '−' : '') + s;
}
const p = (v, d) => (v < 0 && Number(Math.abs(v).toFixed(d ?? 3)) !== 0 ? `(${f(v, d)})` : f(v, d));
const g2 = (v) => f(v, 2);

/* =================== 1. target input =================== */
const editor = new Editor($('editor'), state, {
  begin: () => pushUndo(),
  changed: () => onSamplesChanged(),
});

function pushUndo() {
  undoStack.push({ samples: state.samples.slice(), dt: state.dt, T: state.T, yMin: state.yMin, yMax: state.yMax });
  if (undoStack.length > 200) undoStack.shift();
}
function undo() {
  const s = undoStack.pop();
  if (!s) return;
  Object.assign(state, s);
  syncSettingInputs();
  onSamplesChanged();
}

function syncSettingInputs() {
  $('dt').value = state.dt;
  $('T').value = state.T;
  $('ymin').value = state.yMin;
  $('ymax').value = state.yMax;
  $('frameCount').textContent = `${nFrames()} frames of ${state.dt} s`;
}

function fitY() {
  const eff = effective(state.samples);
  let lo = Math.min(...eff), hi = Math.max(...eff);
  const span = Math.max(hi - lo, 1);
  state.yMin = Math.floor((lo - 0.2 * span) * 2) / 2;
  state.yMax = Math.ceil((hi + 0.2 * span) * 2) / 2;
}

let activePreset = 'step';
function loadPreset(pr, { undoable = true } = {}) {
  if (undoable) pushUndo();
  const n = nFrames(), scale = 10 / state.T;
  state.samples = Array.from({ length: n }, (_, k) => +pr.f(k * state.dt * scale, k).toFixed(6));
  if (pr.blank) { state.yMin = -0.5; state.yMax = 1.5; } else fitY();
  activePreset = pr.id;
  syncSettingInputs();
  onSamplesChanged();
}

function buildPresets() {
  const box = $('presets');
  box.innerHTML = '';
  for (const pr of PRESETS) {
    const b = document.createElement('button');
    b.className = 'chip' + (pr.id === activePreset ? ' active' : '');
    b.textContent = pr.name;
    b.onclick = () => { loadPreset(pr); buildPresets(); };
    box.appendChild(b);
  }
}

function onSamplesChanged({ fromTable = false } = {}) {
  editor.draw();
  if (state.mode === 'table') {
    if (fromTable) updatePlaceholders(); else buildTable();
  }
  $('frameCount').textContent = `${nFrames()} frames of ${state.dt} s`;
  if (state.hasRun) rerun();
}

// settings
$('dt').addEventListener('change', () => {
  let v = parseFloat($('dt').value);
  if (!(v > 0)) v = state.dt;
  v = clamp(v, 0.005, state.T / 2);
  if (state.T / v > 5000) v = state.T / 5000;
  v = +v.toFixed(6);
  if (v === state.dt) { syncSettingInputs(); return; }
  pushUndo();
  const old = effective(state.samples), oldDt = state.dt;
  state.dt = v;
  // keep T an exact multiple of dt
  state.T = +(Math.max(1, Math.round(state.T / v)) * v).toFixed(6);
  const n = nFrames();
  state.samples = Array.from({ length: n }, (_, k) => old[Math.min(old.length - 1, Math.floor((k * v) / oldDt + 1e-9))]);
  syncSettingInputs();
  onSamplesChanged();
});
$('T').addEventListener('change', () => {
  let v = parseFloat($('T').value);
  if (!(v > 0)) v = state.T;
  v = clamp(v, Math.max(0.5, state.dt), 600);
  v = Math.min(v, state.dt * 5000);
  v = +(Math.max(1, Math.round(v / state.dt)) * state.dt).toFixed(6);
  if (v === state.T) { syncSettingInputs(); return; }
  pushUndo();
  state.T = v;
  const n = nFrames();
  const s = state.samples.slice(0, n);
  while (s.length < n) s.push(null);
  state.samples = s;
  syncSettingInputs();
  onSamplesChanged();
});
for (const id of ['ymin', 'ymax']) {
  $(id).addEventListener('change', () => {
    let a = parseFloat($('ymin').value), b = parseFloat($('ymax').value);
    if (!Number.isFinite(a)) a = state.yMin;
    if (!Number.isFinite(b)) b = state.yMax;
    if (b <= a) b = a + 1;
    state.yMin = a; state.yMax = b;
    syncSettingInputs();
    editor.draw();
  });
}
$('snap').addEventListener('change', () => { state.snap = parseFloat($('snap').value) || 0; editor.draw(); });
$('undo').onclick = undo;
$('clear').onclick = () => {
  pushUndo();
  state.samples = state.samples.map(() => null);
  state.samples[0] = 0;
  onSamplesChanged();
};

// mode tabs
document.querySelectorAll('.seg-btn').forEach((b) => {
  b.onclick = () => {
    state.mode = b.dataset.mode;
    document.querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    $('graphMode').hidden = state.mode !== 'graph';
    $('tableMode').hidden = state.mode !== 'table';
    if (state.mode === 'table') buildTable(); else editor.draw();
  };
});

// table
function buildTable() {
  const eff = effective(state.samples);
  const d = decimals(state.dt);
  $('tbody').innerHTML = state.samples.map((v, k) =>
    `<tr><td>${k}</td><td>${(k * state.dt).toFixed(d)}</td><td><input type="number" step="any" data-k="${k}" value="${v == null ? '' : v}" placeholder="${+eff[k].toFixed(6)} (held)"></td></tr>`
  ).join('');
}
function updatePlaceholders() {
  const eff = effective(state.samples);
  $('tbody').querySelectorAll('input').forEach((inp) => { inp.placeholder = `${+eff[+inp.dataset.k].toFixed(6)} (held)`; });
}
$('tbody').addEventListener('focusin', () => pushUndo());
$('tbody').addEventListener('input', (ev) => {
  const inp = ev.target;
  if (!inp.dataset.k) return;
  const raw = inp.value.trim();
  const v = parseFloat(raw);
  if (raw !== '' && !Number.isFinite(v)) return;
  state.samples[+inp.dataset.k] = raw === '' ? null : v;
  onSamplesChanged({ fromTable: true });
});
$('applyPaste').onclick = () => {
  const txt = $('pasteBox').value.trim();
  if (!txt) return;
  const re = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;
  const lines = txt.split(/\n+/).map((l) => l.match(re) || []).filter((l) => l.length);
  let vals = lines.length > 1 && lines.every((l) => l.length === 2)
    ? lines.map((l) => parseFloat(l[1]))
    : lines.flat().map(parseFloat);
  vals = vals.filter(Number.isFinite);
  if (!vals.length) return;
  pushUndo();
  if (vals.length > nFrames()) state.T = +(vals.length * state.dt).toFixed(6);
  const n = nFrames();
  state.samples = Array.from({ length: n }, (_, k) => (k < vals.length ? vals[k] : null));
  fitY();
  syncSettingInputs();
  onSamplesChanged();
};
$('copyValues').onclick = () => {
  $('pasteBox').value = effective(state.samples).map((v) => +v.toFixed(6)).join(', ');
};

/* =================== 2. controller & plant =================== */
function sliderRow({ html, min = 0, max, step, value, color, desc, small, onInput }) {
  const row = document.createElement('div');
  row.className = 'slider-row' + (small ? ' small' : '');
  row.innerHTML = `<span class="name" style="color:${color || 'inherit'}">${html}</span>
    <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" style="accent-color:${color || 'var(--accent)'}">
    <input type="number" step="${step}" value="${value}">
    ${desc ? `<span class="desc">${desc}</span>` : ''}`;
  const [rng, numIn] = row.querySelectorAll('input');
  rng.addEventListener('input', () => { numIn.value = rng.value; onInput(parseFloat(rng.value)); });
  numIn.addEventListener('input', () => {
    const v = parseFloat(numIn.value);
    if (!Number.isFinite(v)) return;
    rng.value = v;
    onInput(v);
  });
  row.set = (v) => { rng.value = v; numIn.value = v; };
  return row;
}

const gainRows = {};
function buildGains() {
  const box = $('gains');
  for (const g of GAINS) {
    const row = sliderRow({ ...g, value: state.gains[g.key], onInput: (v) => { state.gains[g.key] = v; paramsChanged(); } });
    gainRows[g.key] = row;
    box.appendChild(row);
  }
  const pbox = $('gainPresets');
  for (const pr of GAIN_PRESETS) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = pr.name;
    b.onclick = () => {
      Object.assign(state.gains, pr.g);
      for (const k in pr.g) gainRows[k].set(pr.g[k]);
      paramsChanged();
    };
    pbox.appendChild(b);
  }
}

function buildPlant() {
  const sel = $('plant');
  sel.innerHTML = Object.entries(PLANTS).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join('');
  sel.value = state.plantKey;
  sel.onchange = () => { state.plantKey = sel.value; renderPlantParams(); paramsChanged(); };
  renderPlantParams();
}
function renderPlantParams() {
  const pl = PLANTS[state.plantKey];
  $('plantEq').textContent = pl.eq;
  $('plantWhat').textContent = pl.what;
  $('diagPlant').textContent = pl.short;
  const box = $('plantParams');
  box.innerHTML = '';
  const vals = state.plantParams[state.plantKey];
  for (const q of pl.params) {
    box.appendChild(sliderRow({
      html: q.label, min: q.min, max: q.max, step: q.step, value: vals[q.key], small: true,
      onInput: (v) => { vals[q.key] = Math.max(v, q.min > 0 ? q.min : -Infinity); paramsChanged(); },
    }));
  }
}

function bindAdvanced() {
  const num = (id, key) => $(id).addEventListener('input', () => {
    const v = parseFloat($(id).value);
    if (Number.isFinite(v)) { state.adv[key] = v; paramsChanged(); }
  });
  const chk = (id, key) => $(id).addEventListener('change', () => { state.adv[key] = $(id).checked; paramsChanged(); });
  num('y0', 'y0'); num('uMin', 'uMin'); num('uMax', 'uMax');
  chk('clampOn', 'clampOn'); chk('antiWindup', 'antiWindup'); chk('dOnMeas', 'dOnMeas'); chk('handRule', 'handRule');
}

function paramsChanged() { if (state.hasRun) rerun(); }

/* =================== 3. simulation =================== */
const plotY = new Plot($('plotY'));
const plotE = new Plot($('plotE'));
const plotU = new Plot($('plotU'));
const plotSmooth = new Plot($('plotSmooth'));

function cfg() {
  return {
    dt: state.dt, ...state.gains, plantKey: state.plantKey,
    params: { ...state.plantParams[state.plantKey] }, ...state.adv,
    method: state.adv.handRule ? 'euler' : 'rk4',
  };
}

function rangeOf(arrs, cap) {
  let lo = Infinity, hi = -Infinity;
  for (const a of arrs) for (let i = 0; i < a.length; i++) {
    const v = a[i];
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (cap) { lo = Math.max(lo, cap[0]); hi = Math.min(hi, cap[1]); }
  if (!(hi > lo)) { lo -= 0.5; hi += 0.5; }
  const pad = (hi - lo) * 0.08;
  return [lo - pad, hi + pad];
}

function rerun() {
  const wasComplete = state.sim && state.reveal >= state.sim.N;
  const sim = simulate(effective(state.samples), cfg());
  state.sim = sim;
  state.metrics = computeMetrics(sim);
  const { rMin, rMax } = state.metrics;
  const span = Math.max(rMax - rMin, 0.5);
  const capY = sim.unstable ? [rMin - 3 * span, rMax + 3 * span] : null;
  const capE = sim.unstable ? [-4 * span, 4 * span] : null;
  let capU = null;
  if (sim.unstable) {
    const m = 30 * span * Math.max(1, state.gains.Kp, state.gains.Ki, state.gains.Kd);
    capU = [-m, m];
  }
  const uArrs = ['P', 'I', 'D', 'u'].filter((k) => !state.hidden[k]).map((k) => sim[k]);
  state.ranges = {
    y: rangeOf([sim.r, sim.yf], capY),
    e: rangeOf([sim.e, [0]], capE),
    u: rangeOf(uArrs.length ? [...uArrs, [0]] : [[0]], capU),
  };
  state.reveal = wasComplete || !state.reveal ? sim.N : Math.min(state.reveal, sim.N);
  state.cursor = Math.min(state.cursor, state.reveal - 1);
  state.pb = buildPlayback(sim);
  state.tPlay = Math.min(state.tPlay, state.pb.T);
  renderSim();
  renderMetrics();
  sceneDirty = true;
}

function runInstant() {
  stopSimAnim();
  state.hasRun = true;
  state.reveal = 0;
  state.sim = null;
  rerun();
  state.reveal = state.sim.N;
  state.cursor = state.sim.N - 1;
  renderSim();
}
function runAnim() {
  state.hasRun = true;
  state.sim = null;
  rerun();
  state.reveal = 1;
  state.cursor = 0;
  renderSim();
  startSimAnim();
  $('s-sim').scrollIntoView({ behavior: 'smooth' });
}

let simLast = 0, simAcc = 0;
function startSimAnim() {
  if (!state.sim) return;
  if (state.reveal >= state.sim.N) { state.reveal = 1; state.cursor = 0; }
  state.simPlaying = true;
  simLast = performance.now(); simAcc = 0;
  $('simPlay').textContent = '⏸ Pause';
  requestAnimationFrame(simLoop);
}
function stopSimAnim() {
  state.simPlaying = false;
  $('simPlay').textContent = '▶ Play';
}
function simLoop(ts) {
  if (!state.simPlaying || !state.sim) return;
  simAcc += ((ts - simLast) / 1000) * state.simFps;
  simLast = ts;
  const adv = Math.floor(simAcc);
  if (adv > 0) {
    simAcc -= adv;
    state.reveal = Math.min(state.sim.N, state.reveal + adv);
    state.cursor = state.reveal - 1;
    renderSim();
    if (state.reveal >= state.sim.N) { stopSimAnim(); return; }
  }
  requestAnimationFrame(simLoop);
}
function stepSim(d) {
  if (!state.sim) return;
  stopSimAnim();
  if (state.cursor < state.reveal - 1 && d > 0) state.cursor++;
  else {
    state.reveal = clamp(state.reveal + d, 1, state.sim.N);
    state.cursor = state.reveal - 1;
  }
  renderSim();
}

function renderSim() {
  const s = state.sim;
  if (!s) return;
  const n = state.reveal, k = clamp(state.cursor, 0, n - 1);
  const T = s.N * s.dt;
  const tk = k * s.dt;
  const band = [tk, tk + s.dt];

  plotY.xr = plotE.xr = plotU.xr = [0, T];
  plotY.yr = state.ranges.y;
  plotY.series = [
    { x: s.t, y: s.r, n, step: true, stepW: s.dt, color: C.r, width: 2.5, dash: [9, 6] },
    { x: s.tf, y: s.yf, n: n * s.sub + 1, color: C.y, width: 3.5 },
  ];
  plotY.cursor = { x: tk, band, dots: [{ y: s.r[k], color: C.r }, { y: s.y[k], color: C.y }] };

  plotE.yr = state.ranges.e;
  plotE.series = [{ x: s.t, y: s.e, n, step: true, stepW: s.dt, color: C.e, width: 3 }];
  plotE.cursor = { x: tk, band, dots: [{ y: s.e[k], color: C.e }] };

  plotU.yr = state.ranges.u;
  plotU.series = ['P', 'I', 'D'].map((key) => ({
    x: s.t, y: s[key], n, step: true, stepW: s.dt, color: C[key], width: 2.2, hidden: state.hidden[key],
  }));
  plotU.series.push({ x: s.t, y: s.u, n, step: true, stepW: s.dt, color: C.u, width: 3.5, hidden: state.hidden.u });
  plotU.cursor = {
    x: tk, band,
    dots: ['P', 'I', 'D', 'u'].filter((key) => !state.hidden[key]).map((key) => ({ y: s[key][k], color: C[key] })),
  };

  plotY.draw(); plotE.draw(); plotU.draw();
  $('simFrame').textContent = `frame ${k} / ${s.N - 1} · t = ${tk.toFixed(decimals(s.dt))} s`;
  renderCalc(k);
}

function renderCalc(k) {
  const s = state.sim, c = s.cfg, dt = s.dt;
  const d = decimals(dt);
  const r = s.r[k], y = s.y[k], e = s.e[k];
  const integPrev = k > 0 ? s.integ[k - 1] : 0;
  const ePrev = k > 0 ? s.e[k - 1] : null;
  const yPrev = k > 0 ? s.y[k - 1] : null;

  let dRow;
  if (c.dOnMeas) {
    dRow = k === 0
      ? `dy/dt = 0 <i>(first frame)</i><br>D = −K<sub>d</sub>·dy/dt = <b>${f(s.D[k])}</b>`
      : `dy/dt = (${f(y)} − ${p(yPrev)}) / ${dt} = ${f(s.dY[k])}<br>D = −K<sub>d</sub>·dy/dt = −${g2(c.Kd)} × ${p(s.dY[k])} = <b>${f(s.D[k])}</b>`;
  } else {
    dRow = k === 0
      ? `de/dt = 0 <i>(first frame)</i><br>D = K<sub>d</sub>·de/dt = <b>${f(s.D[k])}</b>`
      : `de/dt = (${f(e)} − ${p(ePrev)}) / ${dt} = ${f(s.dE[k])}<br>D = K<sub>d</sub>·de/dt = ${g2(c.Kd)} × ${p(s.dE[k])} = <b>${f(s.D[k])}</b>`;
  }
  const iNote = s.frozen[k] ? '<span class="note">anti-windup: u is at its limit, so ∫e is not increased this frame</span>' : '';
  const uNote = s.sat[k] ? `<span class="note">limited from ${f(s.uRaw[k])} to the range [${f(Math.min(c.uMin, c.uMax), 2)}, ${f(Math.max(c.uMin, c.uMax), 2)}]</span>` : '';

  $('calc').innerHTML = `
    <h3>Frame k = ${k} <span class="when">t ∈ [${(k * dt).toFixed(d)}, ${((k + 1) * dt).toFixed(d)}) s</span></h3>
    <div class="crow" style="--c:${C.r}"><span class="lbl">MEASURE</span>target r = <b style="color:${C.r}">${f(r)}</b> &nbsp; output y = <b style="color:${C.y}">${f(y)}</b></div>
    <div class="crow" style="--c:${C.e}"><span class="lbl">ERROR</span>e = r − y = ${f(r)} − ${p(y)} = <b>${f(e)}</b></div>
    <div class="crow" style="--c:${C.P}"><span class="lbl">PROPORTIONAL</span>P = K<sub>p</sub>·e = ${g2(c.Kp)} × ${p(e)} = <b>${f(s.P[k])}</b></div>
    <div class="crow" style="--c:${C.I}"><span class="lbl">INTEGRAL</span>∫e dt = ${f(integPrev)} + ${p(e)} × ${dt} = ${f(s.integ[k])}<br>I = K<sub>i</sub>·∫e dt = ${g2(c.Ki)} × ${p(s.integ[k])} = <b>${f(s.I[k])}</b>${iNote}</div>
    <div class="crow" style="--c:${C.D}"><span class="lbl">DERIVATIVE</span>${dRow}</div>
    <div class="crow total" style="--c:${C.u}"><span class="lbl">CONTROL OUTPUT (held for this whole frame)</span>u = P + I + D = ${f(s.P[k])} + ${p(s.I[k])} + ${p(s.D[k])} = <b>${f(s.u[k])}</b>${uNote}</div>`;
}

function renderMetrics() {
  const m = state.metrics, s = state.sim;
  const warn = s.unstable ? '<div class="warn">⚠ Unstable! The output is running away. Try smaller gains or a smaller dt.</div>' : '';
  $('metrics').innerHTML = `${warn}<h3>How well did it track?</h3>
    <div class="metrics-grid">
      <div class="metric"><div class="v">${f(m.iae, 3)}</div><div class="k">Total error ∫|e| dt (lower is better)</div></div>
      <div class="metric"><div class="v">${f(m.overshoot, 1)}%</div><div class="k">Overshoot beyond the target range</div></div>
      <div class="metric"><div class="v">${m.settle == null ? 'never' : f(m.settle, 2) + ' s'}</div><div class="k">Settling time (stays within ±5%)</div></div>
      <div class="metric"><div class="v">${f(m.finalErr, 3)}</div><div class="k">Error at the end (steady-state)</div></div>
      <div class="metric"><div class="v">${f(m.peakU, 2)}</div><div class="k">Peak effort |u|</div></div>
      <div class="metric"><div class="v">${s.N}</div><div class="k">Frames simulated (dt = ${s.dt} s)</div></div>
    </div>`;
}

function scrubTo(t) {
  if (!state.sim) return;
  stopSimAnim();
  state.cursor = clamp(Math.floor(t / state.sim.dt), 0, state.reveal - 1);
  renderSim();
}
plotY.onScrub = plotE.onScrub = plotU.onScrub = scrubTo;

document.querySelectorAll('.tog input').forEach((cb) => {
  cb.addEventListener('change', () => {
    state.hidden[cb.dataset.s] = !cb.checked;
    if (state.sim) rerun();
  });
});

$('simPlay').onclick = () => (state.simPlaying ? stopSimAnim() : startSimAnim());
$('simBack').onclick = () => stepSim(-1);
$('simFwd').onclick = () => stepSim(1);
$('simReset').onclick = () => { if (!state.sim) return; stopSimAnim(); state.reveal = 1; state.cursor = 0; renderSim(); };
$('simAll').onclick = () => { if (!state.sim) return; stopSimAnim(); state.reveal = state.sim.N; state.cursor = state.sim.N - 1; renderSim(); };
const speedLbl = () => { $('simSpeedLbl').textContent = `${state.simFps} frames/s`; };
$('simSpeed').addEventListener('input', () => { state.simFps = +$('simSpeed').value; speedLbl(); });

$('runInstant').onclick = () => { runInstant(); $('s-sim').scrollIntoView({ behavior: 'smooth' }); };
$('runAnim').onclick = runAnim;
const openLesson = () => { stopSimAnim(); openWalkthrough(effective(state.samples), cfg()); };
$('openLesson').onclick = openLesson;
$('openLesson2').onclick = openLesson;

/* =================== 4. interpretation =================== */
let sceneDirty = true;
const sceneCanvas = $('sceneCanvas');
const sctx = sceneCanvas.getContext('2d');
new ResizeObserver(() => { sceneDirty = true; }).observe(sceneCanvas);

function currentScene() { return SCENES.find((s) => s.id === state.sceneId) || SCENES[0]; }

function buildSceneCards() {
  const box = $('sceneCards');
  box.innerHTML = '';
  for (const sc of SCENES) {
    const b = document.createElement('button');
    b.className = 'scene-card' + (sc.id === state.sceneId ? ' active' : '');
    b.innerHTML = `<span class="ic">${sc.icon}</span><span class="nm">${sc.name}</span><span class="bl">${sc.blurb}</span>`;
    b.onclick = () => { state.sceneId = sc.id; buildSceneCards(); sceneDirty = true; };
    box.appendChild(b);
  }
  const sc = currentScene();
  $('sceneLegend').innerHTML = `
    <span><i class="sw dash" style="--c:${C.r}"></i><b>r</b> = ${sc.legend.r}</span>
    <span><i class="sw" style="--c:${C.y}"></i><b>y</b> = ${sc.legend.y}</span>
    <span><i class="sw" style="--c:${C.u}"></i><b>u</b> = ${sc.legend.u}</span>`;
}

function drawScene() {
  const W = sceneCanvas.clientWidth, H = sceneCanvas.clientHeight;
  if (!W || !H) return;
  const dpr = window.devicePixelRatio || 1;
  if (sceneCanvas.width !== Math.round(W * dpr) || sceneCanvas.height !== Math.round(H * dpr)) {
    sceneCanvas.width = Math.round(W * dpr); sceneCanvas.height = Math.round(H * dpr);
  }
  sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  sctx.clearRect(0, 0, W, H);
  if (!state.pb) {
    sctx.fillStyle = '#566074'; sctx.font = '20px system-ui'; sctx.textAlign = 'center';
    sctx.fillText('Run a simulation first (step 2)', W / 2, H / 2);
    return;
  }
  const st = samplePlayback(state.pb, state.tPlay);
  sctx.save();
  currentScene().draw(sctx, W, H, st, state.pb);
  sctx.restore();

  const pb = state.pb, s = state.sim;
  $('vizTime').textContent = `t = ${state.tPlay.toFixed(2)} / ${pb.T.toFixed(2)} s`;
  $('vizScrub').value = Math.round((state.tPlay / pb.T) * 1000);

  plotSmooth.xr = [0, pb.T];
  plotSmooth.yr = [pb.lo, pb.hi];
  plotSmooth.series = [
    { x: s.t, y: s.r, step: true, stepW: s.dt, color: '#9ca3af', width: 1.8, dash: [6, 5] },
    { x: pb.tg, y: pb.r, color: C.r, width: 3 },
    { x: pb.tg, y: pb.y, color: C.y, width: 3.5 },
  ];
  plotSmooth.cursor = { x: state.tPlay, dots: [{ y: st.r, color: C.r }, { y: st.y, color: C.y }] };
  plotSmooth.draw();
}
plotSmooth.onScrub = (t) => { if (!state.pb) return; setPlaying(false); state.tPlay = clamp(t, 0, state.pb.T); sceneDirty = true; };

function setPlaying(on) {
  state.playing = on;
  $('vizPlay').textContent = on ? '⏸ Pause' : '▶ Play';
}
$('vizPlay').onclick = () => {
  if (!state.pb) return;
  if (!state.playing && state.tPlay >= state.pb.T - 1e-6) state.tPlay = 0;
  setPlaying(!state.playing);
};
$('vizRestart').onclick = () => { state.tPlay = 0; sceneDirty = true; };
$('vizScrub').addEventListener('input', () => {
  if (!state.pb) return;
  setPlaying(false);
  state.tPlay = (+$('vizScrub').value / 1000) * state.pb.T;
  sceneDirty = true;
});
$('vizSpeed').addEventListener('change', () => { state.playSpeed = +$('vizSpeed').value; });
$('fs').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else $('stage').requestFullscreen?.();
};

let sceneLast = performance.now();
function sceneLoop(ts) {
  const dtReal = Math.min(0.1, (ts - sceneLast) / 1000);
  sceneLast = ts;
  if (state.playing && state.pb) {
    state.tPlay += dtReal * state.playSpeed;
    if (state.tPlay >= state.pb.T) { state.tPlay = state.pb.T; setPlaying(false); }
    sceneDirty = true;
  }
  if (sceneDirty) { sceneDirty = false; drawScene(); }
  requestAnimationFrame(sceneLoop);
}

/* =================== keyboard =================== */
document.addEventListener('keydown', (e) => {
  if (lessonOpen()) return;
  const tag = (e.target.tagName || '').toLowerCase();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && tag !== 'input' && tag !== 'textarea') {
    e.preventDefault(); undo(); return;
  }
  if (['input', 'textarea', 'select'].includes(tag) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); stepSim(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); stepSim(-1); }
  else if (e.key === ' ' && tag !== 'button') { e.preventDefault(); state.simPlaying ? stopSimAnim() : startSimAnim(); }
});

/* =================== init =================== */
initWalkthrough();
buildGains();
buildPlant();
bindAdvanced();
speedLbl();
loadPreset(PRESETS[0], { undoable: false });
buildPresets();
buildSceneCards();
runInstant();
requestAnimationFrame(sceneLoop);
