// Discrete PID controller driving a continuous plant.
// r is held constant inside each dt frame (zero-order hold) and so is u.

export const PLANTS = {
  car: {
    name: 'Car speed (1st order)',
    short: 'car',
    eq: 'm · dv/dt = u − b · v',
    what: 'u is the engine force, y is the car’s speed. Drag b slows the car down when you stop pushing.',
    params: [
      { key: 'm', label: 'mass m', value: 1, min: 0.1, max: 10, step: 0.1 },
      { key: 'b', label: 'drag b', value: 0.5, min: 0, max: 5, step: 0.05 },
    ],
    init: (y0) => [y0],
    deriv: (s, u, p) => [(u - p.b * s[0]) / p.m],
    euler: (s, u, p, dt) => [s[0] + (dt * (u - p.b * s[0])) / p.m],
    out: (s) => s[0],
  },
  tank: {
    name: 'Water tank (integrator)',
    short: 'tank',
    eq: 'dy/dt = g · u',
    what: 'u opens the tap (or the drain if negative), y is the water level. Nothing leaks, so the level only changes while u ≠ 0.',
    params: [{ key: 'g', label: 'tap gain g', value: 1, min: 0.1, max: 5, step: 0.05 }],
    init: (y0) => [y0],
    deriv: (s, u, p) => [p.g * u],
    euler: (s, u, p, dt) => [s[0] + dt * p.g * u],
    out: (s) => s[0],
  },
  spring: {
    name: 'Mass on a spring (2nd order)',
    short: 'spring',
    eq: 'm · ẍ = u − c · ẋ − k · x',
    what: 'u is a force pushing the mass, y is its position. Springy systems love to overshoot and wobble.',
    params: [
      { key: 'm', label: 'mass m', value: 1, min: 0.1, max: 10, step: 0.1 },
      { key: 'c', label: 'damping c', value: 0.4, min: 0, max: 5, step: 0.05 },
      { key: 'k', label: 'spring k', value: 1, min: 0, max: 10, step: 0.1 },
    ],
    init: (y0) => [y0, 0],
    deriv: (s, u, p) => [s[1], (u - p.c * s[1] - p.k * s[0]) / p.m],
    // semi-implicit Euler: new velocity first, then position with the new velocity
    euler: (s, u, p, dt) => {
      const v = s[1] + (dt * (u - p.c * s[1] - p.k * s[0])) / p.m;
      return [s[0] + dt * v, v];
    },
    out: (s) => s[0],
  },
  heater: {
    name: 'Slow heater (two lags)',
    short: 'heater',
    eq: 'τ₁·dh/dt = u − h ,  τ₂·dy/dt = h − y',
    what: 'u powers a heating element h, which then slowly warms the room y. The delay makes it easy to overdo it.',
    params: [
      { key: 't1', label: 'τ₁ element', value: 0.5, min: 0.05, max: 5, step: 0.05 },
      { key: 't2', label: 'τ₂ room', value: 1.5, min: 0.05, max: 10, step: 0.05 },
    ],
    init: (y0) => [y0, y0],
    deriv: (s, u, p) => [(u - s[0]) / p.t1, (s[0] - s[1]) / p.t2],
    euler: (s, u, p, dt) => [s[0] + (dt * (u - s[0])) / p.t1, s[1] + (dt * (s[0] - s[1])) / p.t2],
    out: (s) => s[1],
  },
};

function rk4(f, s, u, p, h) {
  const add = (a, k, m) => a.map((v, i) => v + m * k[i]);
  const k1 = f(s, u, p);
  const k2 = f(add(s, k1, h / 2), u, p);
  const k3 = f(add(s, k2, h / 2), u, p);
  const k4 = f(add(s, k3, h), u, p);
  return s.map((v, i) => v + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

const LIM = 1e6;

export function simulate(r, cfg) {
  const {
    dt, Kp, Ki, Kd, plantKey, params, y0 = 0,
    clampOn = false, uMin = -Infinity, uMax = Infinity,
    antiWindup = true, dOnMeas = false, method = 'rk4',
  } = cfg;
  // 'euler' = one simple update per dt (what students can do by hand)
  const euler = method === 'euler';
  const sub = euler ? 1 : (cfg.sub || 20);
  const plant = PLANTS[plantKey];
  const N = r.length;
  const A = () => new Float64Array(N);
  const sim = {
    N, dt, sub, cfg: { ...cfg }, plant,
    t: A(), r: Float64Array.from(r), y: A(), e: A(), integ: A(), dE: A(), dY: A(),
    P: A(), I: A(), D: A(), uRaw: A(), u: A(), sat: new Uint8Array(N), frozen: new Uint8Array(N),
    tf: new Float64Array(N * sub + 1), yf: new Float64Array(N * sub + 1),
    unstable: false,
    S: [], // plant state at the start of each frame (and after the last one)
  };
  const lo = clampOn ? Math.min(uMin, uMax) : -Infinity;
  const hi = clampOn ? Math.max(uMin, uMax) : Infinity;
  const clamp = (v) => (v < lo ? lo : v > hi ? hi : v);

  let s = plant.init(y0);
  let integ = 0, ePrev = null, yPrev = null;
  sim.tf[0] = 0;
  sim.yf[0] = plant.out(s);
  sim.S.push(s.slice());
  let rAbs = 1;
  for (let k = 0; k < N; k++) rAbs = Math.max(rAbs, Math.abs(r[k]));

  const h = dt / sub;
  for (let k = 0; k < N; k++) {
    const y = plant.out(s);
    const e = r[k] - y;
    const dE = ePrev === null ? 0 : (e - ePrev) / dt;
    const dY = yPrev === null ? 0 : (y - yPrev) / dt;
    let integNew = integ + e * dt;
    const P = Kp * e;
    let I = Ki * integNew;
    const D = dOnMeas ? -Kd * dY : Kd * dE;
    let uRaw = P + I + D;
    let u = clamp(uRaw);
    let frozen = 0;
    if (antiWindup && u !== uRaw && Math.sign(e) === Math.sign(uRaw - u)) {
      integNew = integ; // conditional integration: don't wind up further
      I = Ki * integNew;
      uRaw = P + I + D;
      u = clamp(uRaw);
      frozen = 1;
    }
    integ = integNew;

    sim.t[k] = k * dt; sim.y[k] = y; sim.e[k] = e;
    sim.integ[k] = integ; sim.dE[k] = dE; sim.dY[k] = dY;
    sim.P[k] = P; sim.I[k] = I; sim.D[k] = D;
    sim.uRaw[k] = uRaw; sim.u[k] = u;
    sim.sat[k] = u !== uRaw ? 1 : 0; sim.frozen[k] = frozen;

    for (let j = 1; j <= sub; j++) {
      s = euler ? plant.euler(s, u, params, dt) : rk4(plant.deriv, s, u, params, h);
      for (let i = 0; i < s.length; i++) {
        if (!Number.isFinite(s[i]) || Math.abs(s[i]) > LIM) {
          s[i] = Number.isFinite(s[i]) ? Math.sign(s[i]) * LIM : LIM;
          sim.unstable = true;
        }
      }
      const idx = k * sub + j;
      sim.tf[idx] = k * dt + j * h;
      sim.yf[idx] = plant.out(s);
      if (Math.abs(sim.yf[idx]) > 200 * rAbs) sim.unstable = true;
    }
    sim.S.push(s.slice());
    ePrev = e; yPrev = y;
  }
  return sim;
}

export function computeMetrics(sim) {
  const { N, dt, r, e, yf, u } = sim;
  let iae = 0, rMin = Infinity, rMax = -Infinity, peakU = 0;
  for (let k = 0; k < N; k++) {
    iae += Math.abs(e[k]) * dt;
    rMin = Math.min(rMin, r[k]); rMax = Math.max(rMax, r[k]);
    peakU = Math.max(peakU, Math.abs(u[k]));
  }
  let yMin = Infinity, yMax = -Infinity;
  for (let i = 0; i < yf.length; i++) { yMin = Math.min(yMin, yf[i]); yMax = Math.max(yMax, yf[i]); }
  const span = rMax - rMin > 1e-9 ? rMax - rMin : Math.max(Math.abs(rMax), 1);
  const overshoot = Math.max(0, yMax - rMax, rMin - yMin) / span * 100;
  const tail = Math.max(1, Math.round(N * 0.05));
  let fe = 0;
  for (let k = N - tail; k < N; k++) fe += e[k];
  fe /= tail;
  const band = 0.05 * span;
  let lastOut = -1;
  for (let k = 0; k < N; k++) if (Math.abs(e[k]) > band) lastOut = k;
  const settle = lastOut === N - 1 ? null : (lastOut + 1) * dt;
  return { iae, overshoot, finalErr: fe, settle, peakU, span, rMin, rMax };
}
