// Screen 1: draw / pick the target. Graph and t,r table stay in sync.
import { state, nFrames, recompute } from '../state.js';
import { Editor, PRESETS, effective } from '../input.js';
import { $, clamp, keepVisible, tDecimals } from '../ui.js';
import { num } from '../math.js';

let editor;
const undoStack = [];
let activePreset = 'const100';
let hlRow = null;

function pushUndo() {
  undoStack.push({ samples: state.samples.slice(), dt: state.dt, T: state.T, yMin: state.yMin, yMax: state.yMax });
  if (undoStack.length > 200) undoStack.shift();
}
function undo() {
  const s = undoStack.pop();
  if (!s) return;
  Object.assign(state, s);
  syncInputs();
  changed();
}

function syncInputs() {
  $('dt').value = state.dt;
  $('T').value = state.T;
  $('y0').value = state.adv.y0;
  $('ymin').value = state.yMin;
  $('ymax').value = state.yMax;
  $('frameCount').textContent = `${nFrames()} steps of ${state.dt} s`;
}

function fitY() {
  const eff = effective(state.samples);
  const lo = Math.min(...eff, state.adv.y0), hi = Math.max(...eff, state.adv.y0); // keep y(0) visible too
  const span = Math.max(hi - lo, 1);
  state.yMin = Math.floor((lo - 0.2 * span) * 2) / 2;
  state.yMax = Math.ceil((hi + 0.2 * span) * 2) / 2;
}

export function loadPreset(pr, undoable = true) {
  if (undoable) pushUndo();
  const n = nFrames(), scale = 10 / state.T;
  state.samples = Array.from({ length: n }, (_, k) => +pr.f(k * state.dt * scale, k).toFixed(6));
  if (pr.range) [state.yMin, state.yMax] = pr.range;
  else if (pr.blank) { state.yMin = Math.min(-0.5, state.adv.y0 - 0.5); state.yMax = Math.max(1.5, state.adv.y0 + 0.5); }
  else fitY();
  activePreset = pr.id;
  syncInputs();
  buildPresets();
  changed();
}

function buildPresets() {
  const box = $('presets');
  box.innerHTML = '';
  for (const pr of PRESETS) {
    const b = document.createElement('button');
    b.className = 'chip' + (pr.id === activePreset ? ' active' : '');
    b.textContent = pr.name;
    b.onclick = () => loadPreset(pr);
    box.appendChild(b);
  }
}

/* ---------- table ---------- */
let builtN = -1, builtDt = -1;
function buildTable() {
  const d = tDecimals(state.dt);
  const rows = state.samples.map((_, k) =>
    `<tr data-k="${k}"><td class="t">${(k * state.dt).toFixed(d)}</td><td><input data-k="${k}" type="text" inputmode="decimal" autocomplete="off"></td></tr>`,
  ).join('');
  $('trTable').innerHTML = `<thead><tr><th><i>t</i></th><th><i>r</i></th></tr></thead><tbody>${rows}</tbody>`;
  builtN = state.samples.length; builtDt = state.dt;
  hlRow = null;
}
function fillTable(skipFocused) {
  if (builtN !== state.samples.length || builtDt !== state.dt) buildTable();
  const eff = effective(state.samples);
  const focused = document.activeElement;
  $('trTable').querySelectorAll('input').forEach((inp) => {
    if (skipFocused && inp === focused) return;
    const k = +inp.dataset.k, v = state.samples[k];
    inp.value = v == null ? '' : String(+v.toFixed(6)).replace('-', '−');
    inp.placeholder = v == null ? num(eff[k], 2).replace(/\.?0+$/, '') : '';
  });
}
function highlightRow(k, scroll = true) {
  const tb = $('trTable');
  if (hlRow != null) tb.querySelector(`tr[data-k="${hlRow}"]`)?.classList.remove('hl');
  hlRow = k;
  if (k == null) return;
  const tr = tb.querySelector(`tr[data-k="${k}"]`);
  tr?.classList.add('hl');
  if (scroll) keepVisible($('trWrap'), tr);
}

function changed(fromTable = false) {
  editor.draw();
  fillTable(fromTable);
  recompute();
}

const parseNum = (s) => parseFloat(String(s).replace(/[−–]/g, '-').replace(',', '.'));

export function initTarget() {
  editor = new Editor($('editor'), state, {
    begin: pushUndo,
    changed: () => changed(),
    hover: (k) => highlightRow(k),
  });

  $('dt').addEventListener('change', () => {
    let v = parseFloat($('dt').value);
    if (!(v > 0)) v = state.dt;
    v = clamp(v, 0.005, state.T / 2);
    if (state.T / v > 2000) v = state.T / 2000;
    v = +v.toFixed(6);
    if (v === state.dt) { syncInputs(); return; }
    pushUndo();
    const old = effective(state.samples), oldDt = state.dt;
    state.dt = v;
    state.T = +(Math.max(1, Math.round(state.T / v)) * v).toFixed(6);
    state.samples = Array.from({ length: nFrames() }, (_, k) => old[Math.min(old.length - 1, Math.floor((k * v) / oldDt + 1e-9))]);
    syncInputs();
    changed();
  });
  $('T').addEventListener('change', () => {
    let v = parseFloat($('T').value);
    if (!(v > 0)) v = state.T;
    v = clamp(v, Math.max(0.5, state.dt), Math.min(600, state.dt * 2000));
    v = +(Math.max(1, Math.round(v / state.dt)) * state.dt).toFixed(6);
    if (v === state.T) { syncInputs(); return; }
    pushUndo();
    state.T = v;
    const s = state.samples.slice(0, nFrames());
    while (s.length < nFrames()) s.push(null);
    state.samples = s;
    syncInputs();
    changed();
  });
  for (const id of ['ymin', 'ymax']) {
    $(id).addEventListener('change', () => {
      let a = parseFloat($('ymin').value), b = parseFloat($('ymax').value);
      if (!Number.isFinite(a)) a = state.yMin;
      if (!Number.isFinite(b)) b = state.yMax;
      if (b <= a) b = a + 1;
      state.yMin = a; state.yMax = b;
      syncInputs();
      editor.draw();
    });
  }
  $('y0').addEventListener('input', () => {
    const x = parseFloat($('y0').value);
    if (!Number.isFinite(x)) return;
    state.adv.y0 = x;
    if (x < state.yMin || x > state.yMax) { fitY(); syncInputs(); }
    editor.draw();
    recompute();
  });
  $('snap').addEventListener('change', () => { state.snap = parseFloat($('snap').value) || 0; editor.draw(); });
  $('undo').onclick = undo;
  $('clear').onclick = () => {
    pushUndo();
    state.samples = state.samples.map(() => null);
    state.samples[0] = 0;
    changed();
  };

  // table <-> graph
  const tb = $('trTable');
  tb.addEventListener('focusin', (e) => {
    if (!e.target.dataset.k) return;
    pushUndo();
    editor.highlight(+e.target.dataset.k);
    highlightRow(+e.target.dataset.k, false);
  });
  tb.addEventListener('input', (e) => {
    const inp = e.target;
    if (!inp.dataset.k) return;
    const raw = inp.value.trim();
    const v = parseNum(raw);
    if (raw !== '' && !Number.isFinite(v)) return;
    state.samples[+inp.dataset.k] = raw === '' ? null : v;
    if (raw !== '' && (v < state.yMin || v > state.yMax)) { fitY(); syncInputs(); }
    changed(true);
  });
  tb.addEventListener('keydown', (e) => {
    if (!e.target.dataset.k || (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    const k = +e.target.dataset.k + (e.key === 'ArrowUp' ? -1 : 1);
    const nx = tb.querySelector(`input[data-k="${k}"]`);
    if (nx) { nx.focus({ preventScroll: true }); nx.select(); keepVisible($('trWrap'), nx); }
  });
  tb.addEventListener('mouseover', (e) => {
    const tr = e.target.closest('tr[data-k]');
    if (tr) { editor.highlight(+tr.dataset.k); highlightRow(+tr.dataset.k, false); }
  });
  tb.addEventListener('mouseleave', () => { editor.highlight(null); highlightRow(null); });

  // paste
  $('applyPaste').onclick = () => {
    const txt = $('pasteBox').value.trim();
    if (!txt) return;
    const re = /[-−]?\d*\.?\d+(?:e[-+]?\d+)?/gi;
    const lines = txt.split(/\n+/).map((l) => l.match(re) || []).filter((l) => l.length);
    let vals = lines.length > 1 && lines.every((l) => l.length === 2) ? lines.map((l) => parseNum(l[1])) : lines.flat().map(parseNum);
    vals = vals.filter(Number.isFinite);
    if (!vals.length) return;
    pushUndo();
    if (vals.length > nFrames()) state.T = +(vals.length * state.dt).toFixed(6);
    state.samples = Array.from({ length: nFrames() }, (_, k) => (k < vals.length ? vals[k] : null));
    fitY();
    syncInputs();
    changed();
  };
  $('copyValues').onclick = () => { $('pasteBox').value = effective(state.samples).map((v) => +v.toFixed(6)).join(', '); };

  buildPresets();
  loadPreset(PRESETS[0], false);
}

export function enterTarget() { editor.draw(); }
