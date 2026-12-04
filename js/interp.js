// Smooth interpolation (monotone cubic, so it never invents overshoot)
// and a dense playback table used by the visual scenes.

export function monotoneCubic(xs, ys) {
  const n = xs.length;
  if (n < 2) return () => ys[0] || 0;
  const dx = [], m = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = xs[i + 1] - xs[i];
    m[i] = (ys[i + 1] - ys[i]) / dx[i];
  }
  const c1 = [m[0]];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) c1.push(0);
    else {
      const common = dx[i - 1] + dx[i];
      c1.push((3 * common) / ((common + dx[i]) / m[i - 1] + (common + dx[i - 1]) / m[i]));
    }
  }
  c1.push(m[n - 2]);
  const c2 = [], c3 = [];
  for (let i = 0; i < n - 1; i++) {
    const inv = 1 / dx[i], common = c1[i] + c1[i + 1] - 2 * m[i];
    c2.push((m[i] - c1[i] - common) * inv);
    c3.push(common * inv * inv);
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let lo = 0, hi = n - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (xs[mid] <= x) lo = mid; else hi = mid - 1;
    }
    const d = x - xs[lo];
    return ys[lo] + c1[lo] * d + c2[lo] * d * d + c3[lo] * d * d * d;
  };
}

export function buildPlayback(sim) {
  const { N, dt, r, yf, u, sub } = sim;
  const T = N * dt;
  const M = Math.min(5000, Math.max(800, N * 12));
  const xs = [], ys = [];
  for (let k = 0; k < N; k++) { xs.push(k * dt); ys.push(r[k]); }
  xs.push(T); ys.push(r[N - 1]);
  const rs = monotoneCubic(xs, ys);

  let rMin = Infinity, rMax = -Infinity;
  for (let k = 0; k < N; k++) { rMin = Math.min(rMin, r[k]); rMax = Math.max(rMax, r[k]); }
  const span = Math.max(rMax - rMin, 0.5);
  const capLo = rMin - 2 * span, capHi = rMax + 2 * span;

  const F = () => new Float64Array(M);
  const pb = { T, M, N, dt, tg: F(), r: F(), y: F(), u: F(), e: F(), cumR: F(), cumY: F() };
  const h = T / (M - 1);
  let lo = Infinity, hi = -Infinity, uAbs = 0, maxV = 0, maxGap = 0;
  for (let i = 0; i < M; i++) {
    const t = i * h;
    pb.tg[i] = t;
    pb.r[i] = rs(t);
    const fi = (t / dt) * sub;
    const j = Math.min(Math.floor(fi), N * sub - 1);
    const a = fi - j;
    let y = yf[j] + (yf[j + 1] - yf[j]) * a;
    y = Math.max(capLo, Math.min(capHi, y));
    pb.y[i] = y;
    pb.u[i] = u[Math.min(N - 1, Math.floor(t / dt + 1e-9))];
    pb.e[i] = pb.r[i] - y;
    if (i > 0) {
      pb.cumR[i] = pb.cumR[i - 1] + ((pb.r[i] + pb.r[i - 1]) / 2) * h;
      pb.cumY[i] = pb.cumY[i - 1] + ((pb.y[i] + pb.y[i - 1]) / 2) * h;
    }
    lo = Math.min(lo, pb.r[i], y); hi = Math.max(hi, pb.r[i], y);
    uAbs = Math.max(uAbs, Math.abs(pb.u[i]));
    maxV = Math.max(maxV, Math.abs(pb.r[i]), Math.abs(y));
    maxGap = Math.max(maxGap, Math.abs(pb.cumR[i] - pb.cumY[i]));
  }
  if (hi - lo < 1e-6) { lo -= 0.5; hi += 0.5; }
  const pad = (hi - lo) * 0.06;
  pb.lo = lo - pad; pb.hi = hi + pad;
  pb.uAbs = uAbs || 1;
  pb.maxV = maxV || 1;
  pb.maxGap = maxGap;
  return pb;
}

export function samplePlayback(pb, t) {
  t = Math.max(0, Math.min(pb.T, t));
  const f = (t / pb.T) * (pb.M - 1);
  const i = Math.min(pb.M - 2, Math.floor(f));
  const a = f - i;
  const L = (arr) => arr[i] + (arr[i + 1] - arr[i]) * a;
  const hstep = pb.tg[1] - pb.tg[0];
  return {
    t,
    r: L(pb.r),
    y: L(pb.y),
    e: L(pb.r) - L(pb.y),
    u: pb.u[Math.min(pb.M - 1, Math.round(f))],
    posR: L(pb.cumR),
    posY: L(pb.cumY),
    vY: (pb.y[i + 1] - pb.y[i]) / hstep,
  };
}
