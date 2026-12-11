// Target-function input: presets + graph-paper editor.
import { ticks, fmt } from './plot.js';

// Presets are written for T = 10 s and stretched to the chosen duration.
const lerpPts = (pts) => (t) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const [ta, ya] = pts[i - 1], [tb, yb] = pts[i];
      return ya + ((yb - ya) * (t - ta)) / (tb - ta);
    }
  }
  return pts[pts.length - 1][1];
};
const noise = (k) => {
  const x = Math.sin(k * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};

export const PRESETS = [
  { id: 'const100', name: 'Constant 100', f: () => 100, range: [0, 120] },
  { id: 'step', name: 'Step', f: (t) => (t >= 1 ? 1 : 0) },
  { id: 'square', name: 'Square wave', f: (t) => (t < 1 ? 0 : Math.floor((t - 1) / 3) % 2 === 0 ? 1 : 0) },
  { id: 'pulse', name: 'Pulse', f: (t) => (t >= 1 && t < 2.5 ? 1 : 0) },
  { id: 'stairs', name: 'Staircase', f: (t) => Math.min(1, 0.25 * Math.floor(t / 2)) },
  { id: 'ramphold', name: 'Ramp & hold', f: (t) => Math.min(1, Math.max(0, (t - 1) / 4)) },
  { id: 'ramp', name: 'Ramp', f: (t) => 0.12 * t },
  { id: 'sine', name: 'Sine', f: (t) => 0.5 + 0.5 * Math.sin((2 * Math.PI * t) / 5 - Math.PI / 2) },
  { id: 'noisy', name: 'Noisy step', f: (t, k) => (t >= 1 ? 1 : 0) + 0.08 * noise(k) },
  {
    id: 'traffic', name: 'City traffic 🚦',
    f: lerpPts([[0, 0], [1.5, 0.8], [3, 0.8], [3.8, 0.3], [4.6, 0.3], [5.2, 0], [6.2, 0], [7.4, 1], [10, 1]]),
  },
  { id: 'blank', name: 'Blank (draw your own)', f: () => 0, blank: true },
];

export function effective(samples) {
  const out = new Array(samples.length);
  let last = 0;
  for (let i = 0; i < samples.length; i++) {
    if (samples[i] != null) last = samples[i];
    out[i] = last;
  }
  return out;
}

export class Editor {
  // state: { samples, dt, T, yMin, yMax, snap }; hooks: { begin(), changed() }
  constructor(canvas, state, hooks) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.s = state;
    this.h = hooks;
    this.pad = { l: 58, r: 16, t: 14, b: 30 };
    this.hover = null;
    this.painting = false;
    new ResizeObserver(() => this.draw()).observe(canvas);

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      this.erase = e.button === 2 || e.shiftKey;
      this.painting = true;
      this.last = null;
      this.h.begin();
      this.apply(e);
    });
    canvas.addEventListener('pointermove', (e) => {
      this.hover = this.locate(e);
      this.h.hover?.(this.hover.k);
      if (this.painting) this.apply(e);
      else this.draw();
    });
    const stop = () => { this.painting = false; };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
    canvas.addEventListener('pointerleave', () => { this.hover = null; this.h.hover?.(null); this.draw(); });
    this.ext = null; // frame highlighted from outside (e.g. the table)
  }

  highlight(k) { this.ext = k; this.draw(); }

  geom() {
    const W = this.c.clientWidth, H = this.c.clientHeight;
    const { l, r, t, b } = this.pad;
    return { W, H, pw: W - l - r, ph: H - t - b };
  }

  locate(e) {
    const rect = this.c.getBoundingClientRect();
    const { pw, ph } = this.geom();
    const { dt, T, yMin, yMax, snap, samples } = this.s;
    const t = ((e.clientX - rect.left - this.pad.l) / pw) * T;
    let y = yMax - ((e.clientY - rect.top - this.pad.t) / ph) * (yMax - yMin);
    y = Math.max(yMin, Math.min(yMax, y));
    if (snap > 0) y = Math.round(y / snap) * snap;
    y = +y.toFixed(6);
    const k = Math.max(0, Math.min(samples.length - 1, Math.floor(t / dt + 1e-9)));
    return { k, y };
  }

  apply(e) {
    const { k, y } = this.locate(e);
    const val = this.erase ? null : y;
    const smp = this.s.samples;
    if (this.last && Math.abs(k - this.last.k) > 1) {
      const dir = Math.sign(k - this.last.k);
      for (let j = this.last.k + dir; j !== k; j += dir) {
        const a = (j - this.last.k) / (k - this.last.k);
        let yy = this.last.y + (y - this.last.y) * a;
        if (this.s.snap > 0) yy = Math.round(yy / this.s.snap) * this.s.snap;
        smp[j] = this.erase ? null : +yy.toFixed(6);
      }
    }
    smp[k] = val;
    this.last = { k, y };
    this.hover = { k, y };
    this.h.changed();
  }

  draw() {
    const c = this.c, ctx = this.ctx;
    const { W, H, pw, ph } = this.geom();
    if (!W || !H) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { l, t: pt } = this.pad;
    const { dt, T, yMin, yMax, snap, samples } = this.s;
    const N = samples.length;
    const X = (t) => l + (t / T) * pw;
    const Y = (y) => pt + (1 - (y - yMin) / (yMax - yMin)) * ph;

    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fffdf5'; ctx.fillRect(l, pt, pw, ph);

    // minor grid: one column per dt frame, rows per snap step
    const colW = pw / N;
    ctx.lineWidth = 1;
    if (colW >= 5) {
      ctx.strokeStyle = '#e6eef8';
      ctx.beginPath();
      for (let k = 1; k < N; k++) { const x = Math.round(X(k * dt)) + 0.5; ctx.moveTo(x, pt); ctx.lineTo(x, pt + ph); }
      ctx.stroke();
    }
    if (snap > 0 && ph / ((yMax - yMin) / snap) >= 7) {
      ctx.strokeStyle = '#eef3f9';
      ctx.beginPath();
      for (let v = Math.ceil(yMin / snap) * snap; v <= yMax + 1e-9; v += snap) {
        const y = Math.round(Y(v)) + 0.5; ctx.moveTo(l, y); ctx.lineTo(l + pw, y);
      }
      ctx.stroke();
    }

    // major grid + labels
    ctx.font = '15px system-ui, "Segoe UI", sans-serif';
    const yt = ticks(yMin, yMax, Math.max(2, Math.floor(ph / 45)));
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const v of yt.list) {
      const y = Math.round(Y(v)) + 0.5;
      ctx.strokeStyle = v === 0 ? '#7f8ba0' : '#c8d6ea';
      ctx.lineWidth = v === 0 ? 1.6 : 1;
      ctx.beginPath(); ctx.moveTo(l, y); ctx.lineTo(l + pw, y); ctx.stroke();
      ctx.fillStyle = '#566074'; ctx.fillText(fmt(v, yt.step), l - 7, y);
    }
    // time ticks land on whole dt steps (no 2.5 s ticks when dt = 1)
    let xt = ticks(0, T, Math.max(2, Math.floor(pw / 70)));
    if (Math.abs(xt.step / dt - Math.round(xt.step / dt)) > 1e-6) {
      const st = Math.max(1, Math.ceil(xt.step / dt)) * dt;
      const list = [];
      for (let v = 0; v <= T + 1e-9; v += st) list.push(+v.toFixed(10));
      xt = { step: st, list };
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.lineWidth = 1;
    for (const v of xt.list) {
      const x = Math.round(X(v)) + 0.5;
      ctx.strokeStyle = '#c8d6ea';
      ctx.beginPath(); ctx.moveTo(x, pt); ctx.lineTo(x, pt + ph); ctx.stroke();
      ctx.fillStyle = '#566074'; ctx.fillText(fmt(v, xt.step), x, pt + ph + 7);
    }
    ctx.textAlign = 'right'; ctx.fillStyle = '#8590a3';
    ctx.fillText('t (s)', l - 7, pt + ph + 7);
    ctx.strokeStyle = '#b7c0ce'; ctx.strokeRect(l + 0.5, pt + 0.5, pw, ph);

    // hover column
    if (this.hover || this.ext != null) {
      const k = this.hover ? this.hover.k : this.ext;
      ctx.fillStyle = this.erase && this.painting ? 'rgba(225,29,72,0.12)' : 'rgba(37,99,235,0.10)';
      ctx.fillRect(X(k * dt), pt, Math.max(2, colW), ph);
    }

    // staircase of the effective (held) function
    const eff = effective(samples);
    ctx.save();
    ctx.beginPath(); ctx.rect(l, pt, pw, ph); ctx.clip();
    ctx.lineCap = 'round';
    for (let k = 0; k < N; k++) {
      const x0 = X(k * dt), x1 = X((k + 1) * dt), y = Y(eff[k]);
      if (k > 0 && eff[k] !== eff[k - 1]) {
        ctx.strokeStyle = '#93b4f5'; ctx.lineWidth = 2; ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(x0, Y(eff[k - 1])); ctx.lineTo(x0, y); ctx.stroke();
      }
      const set = samples[k] != null;
      ctx.strokeStyle = set ? '#2563eb' : '#8fb0ee';
      ctx.lineWidth = set ? 3.5 : 2.5;
      ctx.setLineDash(set ? [] : [5, 5]);
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    }
    ctx.setLineDash([]);
    const rDot = Math.max(2, Math.min(5.5, colW * 0.32));
    for (let k = 0; k < N; k++) {
      if (samples[k] == null) continue;
      ctx.beginPath(); ctx.arc(X(k * dt), Y(samples[k]), rDot, 0, Math.PI * 2);
      ctx.fillStyle = '#14213d'; ctx.fill();
    }
    ctx.restore();

    // start value y(0)
    if (this.s.adv && Number.isFinite(this.s.adv.y0)) {
      const y0 = this.s.adv.y0, py = Y(y0);
      if (py >= pt - 2 && py <= pt + ph + 2) {
        ctx.beginPath(); ctx.arc(l, py, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = '#2563eb'; ctx.stroke();
        ctx.font = 'italic 600 16px "STIX Two Text", Cambria, "Times New Roman", serif';
        ctx.fillStyle = '#2563eb'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText('y(0) = ' + (+y0.toFixed(4)), l + 12, py + (py > pt + 20 ? -14 : 14));
      }
    }

    // readout
    if (this.hover) {
      const k = this.hover.k;
      const txt = `k = ${k}   t = ${(k * dt).toFixed(3).replace(/\.?0+$/, '')} s   ` +
        (this.painting && this.erase ? 'erase' : `y = ${this.hover.y}`) +
        `   (now ${samples[k] == null ? 'held ' + (+eff[k].toFixed(4)) : +samples[k].toFixed(4)})`;
      ctx.font = '600 14px system-ui, "Segoe UI", sans-serif';
      const w = ctx.measureText(txt).width + 18;
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.strokeStyle = '#b7c0ce';
      ctx.fillRect(l + pw - w - 8, pt + 8, w, 28);
      ctx.strokeRect(l + pw - w - 8 + 0.5, pt + 8.5, w, 28);
      ctx.fillStyle = '#14213d'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, l + pw - w + 1, pt + 22);
    }
  }
}
