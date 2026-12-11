// Screen 2: the hand-calculation table. Students reveal (or type) one cell at
// a time; the rule that produces the cell is highlighted with the numbers.
import { state, recompute, C } from '../state.js';
import { PLANTS } from '../sim.js';
import { $, sliderRow, keepVisible, tDecimals } from '../ui.js';
import { v, frac, Kp, Ki, Kd, dt as DT, integ, prev as prevOf, deriv, at, num, pn, kn } from '../math.js';

const GAINS = [
  { key: 'Kp', html: Kp, max: 20, step: 0.05, color: C.P },
  { key: 'Ki', html: Ki, max: 20, step: 0.05, color: C.I },
  { key: 'Kd', html: Kd, max: 5, step: 0.01, color: C.D },
];
const GAIN_PRESETS = [
  { name: 'P only', g: { Kp: 2, Ki: 0, Kd: 0 } },
  { name: 'PI', g: { Kp: 2, Ki: 1, Kd: 0 } },
  { name: 'PID', g: { Kp: 2, Ki: 1, Kd: 0.1 } },
  { name: 'One-step (Kₚ = 1/dt)', g: null },
  { name: 'Too aggressive', g: { Kp: 18, Ki: 5, Kd: 0 } },
];
const RULES = {
  integrator: 'y_next = y + u·dt',
  car: 'With drag: y_next = y + dt·(u − b·y)/m',
  spring: 'Mass on a spring: v, then y',
  heater: 'Slow heater: h, then y',
};
const EXTRA = { spring: { name: 'v', idx: 1, color: C.y }, heater: { name: 'h', idx: 0, color: '#b45309' } };
const ROW = ['e', 'P', 'S', 'I', 'dE', 'D', 'u'];
const COLOR = { r: C.r, y: C.y, e: C.e, P: C.P, S: C.I, I: C.I, dE: C.D, D: C.D, u: C.u };

let cells = [], idx = new Map(), G = 8, total = 0, startK = 0;
let pos = -1;
let fresh = true; // just reset: nothing is 'active' yet
const answered = new Set(), hint = new Set(), typed = new Map();
let msg = null, structKey = '', tds = [], autoTimer = null, collapsedOnce = false;
const gainRows = {};

const sim = () => state.sim;
const cf = () => state.sim.cfg;
const ex = () => EXTRA[state.rule];

/* ---------------- structure ---------------- */
function columns() {
  const cols = [{ id: 't', h: v('t') }, { id: 'r', h: v('r') }, { id: 'y', h: v('y') }];
  if (ex()) cols.push({ id: 'x', h: v(ex().name) });
  const d = cf().dOnMeas;
  cols.push(
    { id: 'e', h: v('e'), sep: true }, { id: 'P', h: v('P') }, { id: 'S', h: integ }, { id: 'I', h: v('I') },
    { id: 'dE', h: d ? deriv('y') : deriv('e') }, { id: 'D', h: v('D') }, { id: 'u', h: v('u'), sep: true },
  );
  return cols;
}

function buildCells() {
  const N = sim().N;
  cells = []; idx = new Map();
  for (let k = 0; k < N; k++) {
    for (const c of ROW) cells.push({ k, c });
    if (ex()) cells.push({ k: k + 1, c: 'x' });
    cells.push({ k: k + 1, c: 'y' });
  }
  cells.forEach((cl, i) => idx.set(`${cl.k}:${cl.c}`, i));
  G = ROW.length + (ex() ? 2 : 1);
  total = cells.length;
}

function findStart() {
  const s = sim();
  startK = 0;
  while (startK < s.N - 1 && Math.abs(s.e[startK]) < 1e-12) startK++;
  if (Math.abs(s.e[startK]) < 1e-12) startK = 0;
}

function buildTable() {
  const N = sim().N, cols = columns();
  const d = tDecimals(cf().dt);
  let html = '<thead><tr>' + cols.map((c) =>
    `<th class="${c.sep ? 'sep' : ''}" style="color:${COLOR[c.id] || (c.id === 'x' ? ex().color : 'inherit')}">${c.h}</th>`).join('') + '</tr></thead><tbody>';
  for (let k = 0; k <= N; k++) {
    html += `<tr data-k="${k}">` + cols.map((c) =>
      `<td data-c="${c.id}" class="${c.id === 't' ? 't' : ''}${c.sep ? ' sep' : ''}">${c.id === 't' ? (k * cf().dt).toFixed(d) : ''}</td>`).join('') + '</tr>';
  }
  html += '</tbody>';
  const tbl = $('calcTable');
  tbl.innerHTML = html;
  tds = [...tbl.tBodies[0].rows].map((tr) => {
    const m = {};
    for (const td of tr.cells) { m[td.dataset.c] = td; td._txt = td.textContent; td._cls = td.className; }
    return m;
  });
  fitTable();
}

// make the table as large as possible: scale the font so it fills the width
let fitW = -1;
function fitTable() {
  const wrap = $('calcWrap'), tbl = $('calcTable');
  fitW = wrap.clientWidth;
  const avail = wrap.clientWidth - 2;
  if (avail <= 0 || !tbl.rows.length) return;
  tbl.style.fontSize = '30px';
  tbl.style.width = 'auto'; // measure the natural width, not the 100% one
  const w = tbl.scrollWidth;
  tbl.style.width = '';
  const fs = Math.max(11, Math.min(40, Math.floor((30 * avail) / w * 10) / 10));
  tbl.style.fontSize = `${fs}px`;
}

/* ---------------- values ---------------- */
function val(k, c) {
  const s = sim();
  switch (c) {
    case 'y': return PLANTS[state.rule].out(s.S[k]);
    case 'x': return s.S[k][ex().idx];
    case 'r': return s.r[k];
    case 'e': return s.e[k];
    case 'P': return s.P[k];
    case 'S': return s.integ[k];
    case 'I': return s.I[k];
    case 'dE': return cf().dOnMeas ? s.dY[k] : s.dE[k];
    case 'D': return s.D[k];
    case 'u': return s.u[k];
  }
  return NaN;
}
const shownI = (i) => i < pos || (i === pos && (!state.typing || answered.has(i)));
function shownKC(k, c) {
  if (c === 't') return true;
  if (c === 'r') return k < sim().N;
  if ((c === 'y' || c === 'x') && k === 0) return true;
  const i = idx.get(`${k}:${c}`);
  return i !== undefined && shownI(i);
}

/* ---------------- explanation of one cell ---------------- */
function plantRule(id) {
  const nx = (x) => `${v(x)}<sub>next</sub>`;
  const Y1 = nx('y'), Y0 = v('y');
  switch (state.rule) {
    case 'integrator': return `${Y1} = ${Y0} + ${v('u')} · ${DT}`;
    case 'car': return `${Y1} = ${Y0} + ${DT} · ${frac(`${v('u')} − ${v('b')}·${v('y')}`, v('m'))}`;
    case 'spring': return id === 'x'
      ? `${nx('v')} = ${v('v')} + ${DT} · ${frac(`${v('u')} − ${v('c')}·${v('v')} − ${v('k')}·${v('y')}`, v('m'))}`
      : `${Y1} = ${Y0} + ${nx('v')} · ${DT}`;
    case 'heater': return id === 'x'
      ? `${nx('h')} = ${v('h')} + ${DT} · ${frac(`${v('u')} − ${v('h')}`, 'τ<sub>1</sub>')}`
      : `${Y1} = ${Y0} + ${DT} · ${frac(`${v('h')} − ${v('y')}`, 'τ<sub>2</sub>')}`;
  }
  return '';
}
function ruleMath(id) {
  const d = cf().dOnMeas;
  switch (id) {
    case 'e': return `${v('e')} = ${v('r')} − ${v('y')}`;
    case 'P': return `${v('P')} = ${Kp} · ${v('e')}`;
    case 'S': return `${integ} = ${prevOf(integ)} + ${v('e')} · ${DT}`;
    case 'I': return `${v('I')} = ${Ki} · ${integ}`;
    case 'dE': return d ? `${deriv('y')} = ${frac(`${v('y')} − ${prevOf(v('y'))}`, DT)}` : `${deriv('e')} = ${frac(`${v('e')} − ${prevOf(v('e'))}`, DT)}`;
    case 'D': return d ? `${v('D')} = −${Kd} · ${deriv('y')}` : `${v('D')} = ${Kd} · ${deriv('e')}`;
    case 'u': return `${v('u')} = ${v('P')} + ${v('I')} + ${v('D')}`;
    default: return plantRule(id);
  }
}

function explain(cell) {
  const s = sim(), c = cf(), { k } = cell, P = c.params;
  const e = s.e[k], dtv = kn(c.dt);
  switch (cell.c) {
    case 'e': return {
      subst: `${num(s.r[k])} − ${pn(s.y[k])}`, value: e, refs: [[k, 'r'], [k, 'y']], consts: [],
      say: 'This row: <b>r minus y</b>. How far the output is from the target.',
      note: e < 0 ? 'Negative: y is above the target, so the controller will push down.' : '',
    };
    case 'P': return {
      subst: `${kn(c.Kp)} · ${pn(e)}`, value: s.P[k], refs: [[k, 'e']], consts: ['Kp'],
      say: `${Kp} times this row’s <i>e</i>. Bigger error, bigger push.`,
    };
    case 'S': {
      const Sp = k > 0 ? s.integ[k - 1] : 0;
      return {
        subst: s.frozen[k] ? num(Sp) : `${num(Sp)} + ${pn(e)} · ${dtv}`, value: s.integ[k],
        refs: [[k - 1, 'S'], [k, 'e']], consts: ['dt'],
        say: k > 0 ? 'The row above’s ∫<i>e</i>, plus this row’s <i>e</i> × <i>dt</i>: the area of one more thin strip.' : 'First row: start from 0 and add <i>e</i> × <i>dt</i>.',
        note: s.frozen[k] ? 'Anti-windup: u is at its limit, so ∫e is not increased.' : '',
      };
    }
    case 'I': return {
      subst: `${kn(c.Ki)} · ${pn(s.integ[k])}`, value: s.I[k], refs: [[k, 'S']], consts: ['Ki'],
      say: `${Ki} times this row’s ∫<i>e</i>. Grows as long as error is left over.`,
    };
    case 'dE': {
      const d = c.dOnMeas, a = d ? s.y : s.e, name = d ? 'y' : 'e';
      return {
        subst: k > 0 ? frac(`${num(a[k])} − ${pn(a[k - 1])}`, dtv) : '0',
        value: d ? s.dY[k] : s.dE[k],
        refs: k > 0 ? [[k - 1, name], [k, name]] : [], consts: ['dt'],
        say: k > 0 ? `(this row’s <i>${name}</i> − the row above’s <i>${name}</i>) ÷ <i>dt</i>: how fast it is changing.` : '',
        note: k === 0 ? `First row: there is no previous ${name}, so we use 0.`
          : (!d && s.r[k] !== s.r[k - 1] ? 'r just jumped, so e jumped: a big slope (the “derivative kick”).' : ''),
      };
    }
    case 'D': return c.dOnMeas
      ? { subst: `−${kn(c.Kd)} · ${pn(s.dY[k])}`, value: s.D[k], refs: [[k, 'dE']], consts: ['Kd'], say: `−${Kd} times the slope of <i>y</i>: brakes fast changes.` }
      : { subst: `${kn(c.Kd)} · ${pn(s.dE[k])}`, value: s.D[k], refs: [[k, 'dE']], consts: ['Kd'], say: `${Kd} times the slope of <i>e</i>: brakes when the error changes fast.` };
    case 'u': {
      const lo = Math.min(c.uMin, c.uMax), hi = Math.max(c.uMin, c.uMax);
      return {
        subst: `${num(s.P[k])} + ${pn(s.I[k])} + ${pn(s.D[k])}`, value: s.u[k],
        pre: s.sat[k] ? num(s.uRaw[k]) : null,
        refs: [[k, 'P'], [k, 'I'], [k, 'D']], consts: [],
        say: 'Add the three pushes. This <i>u</i> is held for the whole step.',
        note: s.sat[k] ? `Limited to the range ${kn(lo)} to ${kn(hi)}.` : '',
      };
    }
  }
  // plant update: cell is in row k, computed from row j = k − 1
  const j = k - 1, S0 = s.S[j], S1 = s.S[k], u = s.u[j];
  const base = { consts: ['dt', 'plant'], value: val(k, cell.c) };
  switch (state.rule) {
    case 'integrator': return { ...base,
      subst: `${num(S0[0])} + ${pn(u)} · ${dtv}`, refs: [[j, 'y'], [j, 'u']],
      say: '<i>u</i> is how fast <i>y</i> changes, so <i>y</i> moves by <i>u</i> × <i>dt</i>. The result is the next row’s <i>y</i>.' };
    case 'car': return { ...base,
      subst: `${num(S0[0])} + ${dtv} · ${frac(`${num(u)} − ${kn(P.b)} · ${pn(S0[0])}`, kn(P.m))}`, refs: [[j, 'y'], [j, 'u']],
      say: 'Like adding <i>u</i> × <i>dt</i>, but drag <i>b</i>·<i>y</i> holds it back and mass <i>m</i> makes it sluggish.' };
    case 'spring': return cell.c === 'x'
      ? { ...base, subst: `${num(S0[1])} + ${dtv} · ${frac(`${num(u)} − ${kn(P.c)} · ${pn(S0[1])} − ${kn(P.k)} · ${pn(S0[0])}`, kn(P.m))}`,
        refs: [[j, 'x'], [j, 'u'], [j, 'y']], say: 'First the velocity: push minus damping minus spring force, divided by mass.' }
      : { ...base, subst: `${num(S0[0])} + ${pn(S1[1])} · ${dtv}`, refs: [[j, 'y'], [k, 'x']],
        say: 'Then the position moves by the new velocity × <i>dt</i>.' };
    case 'heater': return cell.c === 'x'
      ? { ...base, subst: `${num(S0[0])} + ${dtv} · ${frac(`${num(u)} − ${pn(S0[0])}`, kn(P.t1))}`, refs: [[j, 'x'], [j, 'u']],
        say: 'First the heating element <i>h</i> warms up towards <i>u</i>.' }
      : { ...base, subst: `${num(S0[1])} + ${dtv} · ${frac(`${num(S0[0])} − ${pn(S0[1])}`, kn(P.t2))}`, refs: [[j, 'y'], [j, 'x']],
        say: 'Then the room <i>y</i> slowly follows the element <i>h</i>.' };
  }
  return base;
}

/* ---------------- rendering ---------------- */
function renderConsts() {
  const c = cf(), pl = PLANTS[state.rule];
  const sym = { t1: 'τ<sub>1</sub>', t2: 'τ<sub>2</sub>' };
  const params = pl.params.map((q) => `${sym[q.key] || v(q.key)} = ${kn(c.params[q.key])}`).join(', ');
  $('calcConsts').innerHTML = `
    <span class="kchip math" data-k="Kp">${Kp} = ${kn(c.Kp)}</span>
    <span class="kchip math" data-k="Ki">${Ki} = ${kn(c.Ki)}</span>
    <span class="kchip math" data-k="Kd">${Kd} = ${kn(c.Kd)}</span>
    <span class="kchip math" data-k="dt">${DT} = ${kn(c.dt)}</span>
    <span class="kchip math">${at('y', '0')} = ${kn(c.y0)}</span>
    ${params ? `<span class="kchip math" data-k="plant">${params}</span>` : ''}`;
}

function setTd(td, txt, cls) {
  if (td._txt !== txt || td.querySelector('input')) { td.textContent = txt; td._txt = txt; }
  if (td._cls !== cls) { td.className = cls; td._cls = cls; }
}

const activeCell = () => (pos >= 0 && !fresh ? cells[pos] : null);

function renderTable() {
  const N = sim().N, cols = columns();
  const active = activeCell();
  const ex_ = active ? explain(active) : null;
  const refs = new Set((ex_?.refs || []).map(([a, b]) => `${a}:${b}`));
  const actKey = active ? `${active.k}:${active.c}` : '';
  const curRow = active ? (active.c === 'y' || active.c === 'x' ? active.k - 1 : active.k) : -1;
  for (let k = 0; k <= N; k++) {
    const row = tds[k];
    row.t.parentElement.classList.toggle('cur', k === curRow);
    for (const col of cols) {
      const td = row[col.id];
      if (col.id === 't') continue;
      const key = `${k}:${col.id}`;
      let cls = col.sep ? 'sep' : '';
      let txt = shownKC(k, col.id) ? num(val(k, col.id)) : '';
      if (key === actKey) { cls += ' act'; if (!txt) { txt = '?'; } }
      else if (refs.has(key)) cls += ' ref';
      if (k === N && col.id !== 'y' && col.id !== 'x') txt = '';
      setTd(td, txt, cls.trim());
    }
  }
  // typing box in the active cell
  if (active && state.typing && !answered.has(pos)) {
    const td = tds[active.k][active.c];
    td.innerHTML = `<input class="cellin${msg?.i === pos && !msg.ok ? ' bad' : ''}" type="text" inputmode="decimal" autocomplete="off" value="${typed.get(pos) ?? ''}" aria-label="your value">`;
    td._txt = null;
    const inp = td.firstChild;
    inp.addEventListener('input', () => typed.set(pos, inp.value));
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); check(); }
      if (e.key === 'Escape') inp.blur();
    });
    if (state.screen === 1) setTimeout(() => inp.focus({ preventScroll: true }), 0);
  }
  const wrap = $('calcWrap');
  // refit if the space changed (panel folded) or a long number widened a column
  if (wrap.clientWidth !== fitW || wrap.scrollWidth > wrap.clientWidth + 1) fitTable();
  if (active) keepVisible(wrap, tds[active.k][active.c], 60);
}

function renderRules() {
  const active = activeCell();
  const ids = [...ROW, ...(ex() ? ['x'] : []), 'y'];
  const d = tDecimals(cf().dt);
  let html = '<p class="rhead">How each cell is computed</p>';
  if (!active) {
    html += `<div class="intro">${startK > 0 && pos === startK * G - 1
      ? `Rows 0 to ${startK - 1} are already filled in: there <span class="math">${v('r')} = ${v('y')}</span>, so every term is 0.<br>`
      : ''}Press <b>Next cell ▶</b> to compute the next value.</div>`;
  }
  for (const id of ids) {
    const isAct = active && active.c === id;
    html += `<div class="rule${isAct ? ' act' : ''}"><span class="math">${ruleMath(id)}</span>`;
    if (isAct) {
      const x = explain(active);
      const ans = !state.typing || answered.has(pos);
      const showSub = ans || hint.has(pos);
      const rowk = active.c === 'y' || active.c === 'x' ? active.k - 1 : active.k;
      html += `<div class="calc math">${showSub ? `= ${x.subst}<br>` : ''}${x.pre && ans ? `= ${x.pre} → ` : ''}= ${ans ? `<span class="res">${num(x.value)}</span>` : '?'}</div>`;
      html += `<div class="say">Row ${rowk} (<i>t</i> = ${(rowk * cf().dt).toFixed(d)} s). ${x.say || ''}</div>`;
      if (x.note) html += `<div class="note">${x.note}</div>`;
      if (!ans) {
        html += `<div class="tryrow"><button class="btn primary" data-a="check">Check</button>
          ${hint.has(pos) ? '' : '<button class="btn" data-a="hint">Hint</button>'}
          <button class="btn" data-a="show">Show answer</button>
          ${msg?.i === pos ? `<span class="msg ${msg.ok ? 'ok' : 'bad'}">${msg.text}</span>` : ''}</div>`;
      } else if (msg?.i === pos && msg.ok) html += `<div class="tryrow"><span class="msg ok">${msg.text}</span></div>`;
    }
    html += '</div>';
  }
  const box = $('rules');
  box.innerHTML = html;
  box.querySelectorAll('[data-a]').forEach((b) => {
    b.onclick = () => ({ check, hint: () => { hint.add(pos); render(); }, show: reveal })[b.dataset.a]();
  });
  const act = box.querySelector('.rule.act');
  if (act) keepVisible(box, act, 10);
  // highlight constants in use
  const hot = new Set(active ? explain(active).consts : []);
  document.querySelectorAll('#calcConsts .kchip').forEach((el) => el.classList.toggle('hot', hot.has(el.dataset.k)));
  document.querySelectorAll('#gains .slider-row').forEach((el) => el.classList.toggle('hot', hot.has(el.dataset.k)));
}

function renderStatus() {
  const done = pos + 1;
  $('cStatus').textContent = `${Math.max(0, done)} / ${total} cells`;
  $('cPrev').disabled = pos < 0;
  const end = pos >= total - 1 && shownI(total - 1);
  $('cNext').disabled = end;
  $('cNext').textContent = pos >= 0 && !shownI(pos) ? 'Show answer ▶' : 'Next cell ▶';
}

function render() {
  if (!state.sim) return;
  renderTable();
  renderRules();
  renderStatus();
}

/* ---------------- actions ---------------- */
const parseNum = (s) => { const x = parseFloat(String(s).replace(/[−–]/g, '-').replace(',', '.').trim()); return Number.isFinite(x) ? x : null; };

function check() {
  const want = explain(cells[pos]).value;
  const got = parseNum(typed.get(pos) ?? '');
  const ok = got !== null && Math.abs(got - want) <= Math.max(0.006, 0.02 * Math.abs(want));
  if (ok) { answered.add(pos); msg = { i: pos, ok: true, text: '✓ Correct!' }; }
  else { hint.add(pos); msg = { i: pos, ok: false, text: got === null ? 'Type a number first.' : 'Not quite. Use the numbers in the hint line.' }; }
  render();
}
function reveal() { answered.add(pos); msg = null; render(); }

export function next() {
  if (fresh) { fresh = false; }
  else if (pos >= 0 && !shownI(pos)) { reveal(); return; }
  if (pos >= total - 1) { stopAuto(); render(); return; }
  pos++;
  msg = null;
  autoCollapse();
  render();
}
export function prev() {
  if (pos < 0) return;
  if (fresh) { fresh = false; }
  pos--;
  msg = null;
  render();
}
// the first time students start filling, fold the settings away to give the table room
function autoCollapse() {
  if (!collapsedOnce && window.innerWidth < 1700) { collapsedOnce = true; setCollapsed(true); }
}
function fillTo(p) {
  fresh = false;
  autoCollapse();
  for (let i = pos; i <= p; i++) answered.add(i);
  pos = Math.min(total - 1, p);
  answered.add(pos);
  msg = null;
  render();
}
function fillRow() {
  const g = Math.floor(Math.max(0, pos) / G);
  let end = (g + 1) * G - 1;
  if (pos === end && shownI(pos)) end += G;
  fillTo(Math.min(total - 1, end));
}
export function fillAll() { stopAuto(); fillTo(total - 1); }
export const isComplete = () => total > 0 && pos >= total - 1 && shownI(total - 1);
function clearAll() {
  stopAuto();
  pos = -1; fresh = true;
  answered.clear(); hint.clear(); typed.clear(); msg = null;
  render();
}
function resetToStart() {
  pos = startK * G - 1; fresh = true;
  answered.clear(); hint.clear(); typed.clear(); msg = null;
}

export function toggleAuto() { autoTimer ? stopAuto() : startAuto(); }
function startAuto() {
  stopAuto();
  if (state.typing) return;
  autoTimer = setInterval(() => { if (isComplete()) stopAuto(); else next(); }, +$('cSpeed').value);
  $('cAuto').textContent = '⏸ Pause';
}
export function stopAuto() {
  clearInterval(autoTimer); autoTimer = null;
  $('cAuto').textContent = '▶ Auto';
}

function setCollapsed(on) {
  document.querySelector('.s-calc').classList.toggle('collapsed', on);
  requestAnimationFrame(fitTable);
}

/* ---------------- left pane ---------------- */
function buildLeft() {
  const box = $('gains');
  for (const g of GAINS) {
    const row = sliderRow({ ...g, value: state.gains[g.key], onInput: (x) => { state.gains[g.key] = x; recompute(); } });
    gainRows[g.key] = row;
    box.appendChild(row);
  }
  const pbox = $('gainPresets');
  for (const pr of GAIN_PRESETS) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = pr.name;
    b.onclick = () => {
      const g = pr.g || { Kp: +(1 / state.dt).toFixed(4), Ki: 0, Kd: 0 };
      Object.assign(state.gains, g);
      for (const k in g) gainRows[k].set(g[k]);
      recompute();
    };
    pbox.appendChild(b);
  }
  const sel = $('rule');
  sel.innerHTML = Object.keys(PLANTS).map((k) => `<option value="${k}">${RULES[k] || PLANTS[k].name}</option>`).join('');
  sel.value = state.rule;
  sel.onchange = () => { state.rule = sel.value; renderRuleBox(); recompute(); };
  renderRuleBox();

  const numIn = (id, key) => $(id).addEventListener('input', () => {
    const x = parseFloat($(id).value);
    if (Number.isFinite(x)) { state.adv[key] = x; recompute(); }
  });
  const chk = (id, key) => $(id).addEventListener('change', () => { state.adv[key] = $(id).checked; recompute(); });
  numIn('uMin', 'uMin'); numIn('uMax', 'uMax');
  chk('clampOn', 'clampOn'); chk('antiWindup', 'antiWindup'); chk('dOnMeas', 'dOnMeas');
  $('typing').addEventListener('change', () => {
    state.typing = $('typing').checked;
    if (state.typing) { stopAuto(); for (let i = 0; i <= pos; i++) answered.add(i); } // keep what is already shown
    msg = null;
    render();
  });
  $('collapseLeft').onclick = () => setCollapsed(true);
  $('expandLeft').onclick = () => setCollapsed(false);
}

function renderRuleBox() {
  const pl = PLANTS[state.rule];
  const ids = ex() ? ['x', 'y'] : ['y'];
  $('ruleMath').innerHTML = ids.map((id) => `<div class="math">${plantRule(id)}</div>`).join('');
  const box = $('ruleParams');
  box.innerHTML = '';
  const vals = state.ruleParams[state.rule];
  const sym = { t1: 'τ<sub>1</sub>', t2: 'τ<sub>2</sub>' };
  for (const q of pl.params) {
    const row = sliderRow({
      html: sym[q.key] || v(q.key), min: q.min, max: q.max, step: q.step, value: vals[q.key], key: 'plant',
      onInput: (x) => { vals[q.key] = Math.max(x, q.min > 0 ? q.min : -Infinity); recompute(); },
    });
    row.title = q.label;
    box.appendChild(row);
  }
}

/* ---------------- lifecycle ---------------- */
export function initCalc() {
  buildLeft();
  $('cNext').onclick = () => { stopAuto(); next(); };
  $('cPrev').onclick = () => { stopAuto(); prev(); };
  $('cRow').onclick = () => { stopAuto(); fillRow(); };
  $('cAll').onclick = fillAll;
  $('cAuto').onclick = toggleAuto;
  $('cSpeed').onchange = () => { if (autoTimer) startAuto(); };
  $('cClear').onclick = clearAll;
  let lastW = 0;
  new ResizeObserver(() => {
    const w = $('calcWrap').clientWidth;
    if (Math.abs(w - lastW) > 1) { lastW = w; fitTable(); }
  }).observe($('calcWrap'));
}

// called whenever the simulation was recomputed (any parameter or target change)
export function onSimCalc(active) {
  const key = `${sim().N}|${state.rule}|${cf().dOnMeas}`;
  findStart();
  if (key !== structKey) {
    structKey = key;
    buildCells();
    buildTable();
    resetToStart();
  }
  pos = Math.min(pos, total - 1);
  renderConsts();
  if (active) render();
  else dirty = true;
}
let dirty = true;
export function enterCalc() { if (dirty) { dirty = false; } render(); }
export const calcBusyTyping = () => state.typing && pos >= 0 && !answered.has(pos);
