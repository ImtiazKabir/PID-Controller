// Small canvas plotter: grid, axes, line / step series, cursor, scrubbing.

export function niceStep(span, maxTicks = 6) {
  if (!(span > 0)) return 1;
  const raw = span / Math.max(1, maxTicks);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
}

export function ticks(min, max, maxTicks = 6) {
  if (!(max > min)) return { step: 1, list: [min] };
  const step = niceStep(max - min, maxTicks);
  const list = [];
  const start = Math.ceil(min / step - 1e-9);
  for (let i = start; i * step <= max + step * 1e-9; i++) list.push(+(i * step).toFixed(10));
  return { step, list };
}

export function decimals(step) {
  let d = 0;
  while (d < 6 && Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) > 1e-6) d++;
  return d;
}

export function fmt(v, step) {
  const d = decimals(step);
  const s = (Math.abs(v) < step * 1e-6 ? 0 : v).toFixed(d);
  return s.replace('-', '−');
}

const MAXPX = 1e5;
const clampPx = (v) => (v > MAXPX ? MAXPX : v < -MAXPX ? -MAXPX : v);

export class Plot {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.o = { padL: 58, padR: 16, padT: 10, padB: 28, xLabel: 't (s)', fontSize: 13, ...opts };
    this.series = [];
    this.xr = [0, 1];
    this.yr = [-1, 1];
    this.cursor = null; // { x, band:[a,b], dots:[{y,color}] }
    this.onScrub = null;
    this.onHover = null;
    new ResizeObserver(() => this.draw()).observe(canvas);

    let down = false;
    const toX = (ev) => {
      const r = canvas.getBoundingClientRect();
      const pw = r.width - this.o.padL - this.o.padR;
      return this.xr[0] + ((ev.clientX - r.left - this.o.padL) / pw) * (this.xr[1] - this.xr[0]);
    };
    canvas.addEventListener('pointerdown', (ev) => {
      down = true;
      canvas.setPointerCapture(ev.pointerId);
      this.onScrub && this.onScrub(toX(ev));
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (down && this.onScrub) this.onScrub(toX(ev));
      else if (this.onHover) this.onHover(toX(ev));
    });
    canvas.addEventListener('pointerleave', () => { if (this.onHover) this.onHover(null); });
    const up = () => { down = false; };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
  }

  draw() {
    const c = this.canvas;
    const W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    const { padL, padR, padT, padB } = this.o;
    const pw = W - padL - padR, ph = H - padT - padB;
    const [x0, x1] = this.xr;
    const [y0, y1] = this.yr;
    const X = (x) => clampPx(padL + ((x - x0) / (x1 - x0)) * pw);
    const Y = (y) => clampPx(padT + (1 - (y - y0) / (y1 - y0)) * ph);
    this.X = X; this.Y = Y;

    // grid + labels
    ctx.font = `${this.o.fontSize}px system-ui, "Segoe UI", sans-serif`;
    ctx.lineWidth = 1;
    const yt = ticks(y0, y1, Math.max(2, Math.floor(ph / 38)));
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const v of yt.list) {
      const py = Math.round(Y(v)) + 0.5;
      ctx.strokeStyle = v === 0 ? '#8d97a8' : '#e5e9f0';
      ctx.lineWidth = v === 0 ? 1.5 : 1;
      ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(padL + pw, py); ctx.stroke();
      ctx.fillStyle = '#566074';
      ctx.fillText(fmt(v, yt.step), padL - 7, py);
    }
    const xt = ticks(x0, x1, Math.max(2, Math.floor(pw / 70)));
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.lineWidth = 1;
    for (const v of xt.list) {
      const px = Math.round(X(v)) + 0.5;
      ctx.strokeStyle = '#eef1f5';
      ctx.beginPath(); ctx.moveTo(px, padT); ctx.lineTo(px, padT + ph); ctx.stroke();
      ctx.fillStyle = '#566074';
      ctx.fillText(fmt(v, xt.step), px, padT + ph + 6);
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = '#8590a3';
    ctx.fillText(this.o.xLabel, padL - 7, padT + ph + 6);
    ctx.strokeStyle = '#c4cbd7';
    ctx.strokeRect(padL + 0.5, padT + 0.5, pw, ph);

    // current-frame band
    if (this.cursor && this.cursor.band) {
      const [a, b] = this.cursor.band;
      ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
      ctx.fillRect(X(a), padT, Math.max(2, X(b) - X(a)), ph);
    }

    // series
    ctx.save();
    ctx.beginPath(); ctx.rect(padL, padT, pw, ph); ctx.clip();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const s of this.series) {
      if (s.hidden) continue;
      const n = Math.min(s.n ?? s.x.length, s.x.length);
      if (n <= 0) continue;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width || 2;
      ctx.setLineDash(s.dash || []);
      ctx.globalAlpha = s.alpha ?? 1;
      ctx.beginPath();
      if (s.step) {
        let prev = null;
        for (let i = 0; i < n; i++) {
          const px = X(s.x[i]), py = Y(s.y[i]);
          if (prev === null) ctx.moveTo(px, py);
          else { ctx.lineTo(px, prev); ctx.lineTo(px, py); }
          prev = py;
        }
        ctx.lineTo(X(s.x[n - 1] + s.stepW), prev);
      } else {
        for (let i = 0; i < n; i++) {
          const px = X(s.x[i]), py = Y(s.y[i]);
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
      if (s.dots && n <= 400) {
        ctx.setLineDash([]);
        ctx.fillStyle = s.color;
        const r = s.dotR || 3.5;
        for (let i = 0; i < n; i++) {
          ctx.beginPath(); ctx.arc(X(s.x[i]), Y(s.y[i]), r, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.restore();

    // cursor
    if (this.cursor && this.cursor.x != null) {
      const px = X(this.cursor.x);
      ctx.strokeStyle = 'rgba(17, 24, 39, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(px, padT); ctx.lineTo(px, padT + ph); ctx.stroke();
      ctx.setLineDash([]);
      for (const d of this.cursor.dots || []) {
        if (!Number.isFinite(d.y)) continue;
        const py = Y(d.y);
        if (py < padT - 2 || py > padT + ph + 2) continue;
        ctx.beginPath(); ctx.arc(d.x != null ? X(d.x) : px, py, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = d.color; ctx.stroke();
      }
    }
  }
}
