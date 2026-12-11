// Shared app state + a tiny event bus. Every run uses the simple hand rule
// (one update per dt) so the numbers match what students compute on paper.
import { simulate, PLANTS } from './sim.js';
import { effective } from './input.js';

export const state = {
  dt: 1, T: 20, yMin: 0, yMax: 120, snap: 1,
  samples: [],
  gains: { Kp: 0.5, Ki: 0.1, Kd: 0.05 },
  rule: 'integrator',
  ruleParams: Object.fromEntries(
    Object.entries(PLANTS).map(([k, p]) => [k, Object.fromEntries(p.params.map((q) => [q.key, q.value]))]),
  ),
  adv: { y0: 60, clampOn: false, uMin: -50, uMax: 50, antiWindup: true, dOnMeas: false },
  typing: false,
  sim: null,
  screen: 0,
};

const listeners = {};
export const on = (ev, fn) => (listeners[ev] ||= []).push(fn);
export const emit = (ev, ...args) => (listeners[ev] || []).forEach((fn) => fn(...args));

export const nFrames = () => Math.max(1, Math.round(state.T / state.dt));

export function cfg() {
  return {
    dt: state.dt, ...state.gains,
    plantKey: state.rule,
    params: { ...state.ruleParams[state.rule] },
    ...state.adv,
    method: 'euler',
  };
}

export function recompute() {
  state.sim = simulate(effective(state.samples), cfg());
  emit('sim');
}

export const C = { r: '#374151', y: '#2563eb', e: '#e11d48', P: '#ea580c', I: '#16a34a', D: '#9333ea', u: '#111827' };
