// Small UI helpers shared by the screens.

export const $ = (id) => document.getElementById(id);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// slider + number box that stay in sync
export function sliderRow({ html, min = 0, max, step, value, color, onInput, key }) {
  const row = document.createElement('div');
  row.className = 'slider-row';
  if (key) row.dataset.k = key;
  row.innerHTML = `<span class="name" style="color:${color || 'inherit'}">${html}</span>
    <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" style="accent-color:${color || 'var(--accent)'}">
    <input type="number" step="${step}" value="${value}">`;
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

// keep `el` visible inside the scrollable `wrap` without scrolling anything else
export function keepVisible(wrap, el, margin = 40) {
  if (!wrap || !el) return;
  const w = wrap.getBoundingClientRect(), r = el.getBoundingClientRect();
  const head = wrap.querySelector('thead')?.offsetHeight || 0;
  if (r.top < w.top + head + 4) wrap.scrollTop -= w.top + head + 4 - r.top + margin;
  else if (r.bottom > w.bottom - 4) wrap.scrollTop += r.bottom - w.bottom + 4 + margin;
}

export function tDecimals(dt) {
  let d = 0;
  while (d < 6 && Math.abs(Math.round(dt * 10 ** d) - dt * 10 ** d) > 1e-6) d++;
  return d;
}
