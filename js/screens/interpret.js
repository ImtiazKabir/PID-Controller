// Screen 4: play the run back as a little story.
import { state, C } from '../state.js';
import { Plot } from '../plot.js';
import { buildPlayback, samplePlayback } from '../interp.js';
import { SCENES } from '../scenes/index.js';
import { $, clamp } from '../ui.js';

let pb = null, tPlay = 0, playing = false, speed = 1, dirty = true, sceneId = SCENES[0].id;
let canvas, ctx, plot, last = performance.now();

const scene = () => SCENES.find((s) => s.id === sceneId) || SCENES[0];

function buildCards() {
  const box = $('sceneCards');
  box.innerHTML = '';
  for (const sc of SCENES) {
    const b = document.createElement('button');
    b.className = 'scene-card' + (sc.id === sceneId ? ' active' : '');
    b.innerHTML = `<span class="ic">${sc.icon}</span><span class="nm">${sc.name}</span><span class="bl">${sc.blurb}</span>`;
    b.onclick = () => { sceneId = sc.id; buildCards(); dirty = true; };
    box.appendChild(b);
  }
  const sc = scene();
  $('sceneLegend').innerHTML = `
    <span><i class="sw dash" style="--c:${C.r}"></i><span class="math"><i>r</i></span> = ${sc.legend.r}</span>
    <span><i class="sw" style="--c:${C.y}"></i><span class="math"><i>y</i></span> = ${sc.legend.y}</span>
    <span><i class="sw" style="--c:${C.u}"></i><span class="math"><i>u</i></span> = ${sc.legend.u}</span>`;
}

function setPlaying(on) {
  playing = on;
  $('vizPlay').textContent = on ? '⏸ Pause' : '▶ Play';
}

function draw() {
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (!W || !H || !pb) return;
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const st = samplePlayback(pb, tPlay);
  ctx.save(); scene().draw(ctx, W, H, st, pb); ctx.restore();
  $('vizTime').textContent = `t = ${tPlay.toFixed(2)} / ${pb.T.toFixed(2)} s`;
  $('vizScrub').value = Math.round((tPlay / pb.T) * 1000);
  const s = state.sim;
  plot.xr = [0, pb.T];
  plot.yr = [pb.lo, pb.hi];
  plot.series = [
    { x: s.t, y: s.r, step: true, stepW: s.dt, color: '#9ca3af', width: 1.8, dash: [6, 5] },
    { x: pb.tg, y: pb.r, color: C.r, width: 3 },
    { x: pb.tg, y: pb.y, color: C.y, width: 3.5 },
  ];
  plot.cursor = { x: tPlay, dots: [{ y: st.r, color: C.r }, { y: st.y, color: C.y }] };
  plot.draw();
}

function loop(ts) {
  const d = Math.min(0.1, (ts - last) / 1000);
  last = ts;
  if (state.screen === 3) {
    if (playing && pb) {
      tPlay += d * speed;
      if (tPlay >= pb.T) { tPlay = pb.T; setPlaying(false); }
      dirty = true;
    }
    if (dirty) { dirty = false; draw(); }
  }
  requestAnimationFrame(loop);
}

export function initInterpret() {
  canvas = $('sceneCanvas');
  ctx = canvas.getContext('2d');
  plot = new Plot($('plotSmooth'), { fontSize: 13 });
  plot.onScrub = (t) => { if (!pb) return; setPlaying(false); tPlay = clamp(t, 0, pb.T); dirty = true; };
  new ResizeObserver(() => { dirty = true; }).observe(canvas);
  buildCards();
  $('vizPlay').onclick = () => {
    if (!pb) return;
    if (!playing && tPlay >= pb.T - 1e-6) tPlay = 0;
    setPlaying(!playing);
  };
  $('vizRestart').onclick = () => { tPlay = 0; dirty = true; };
  $('vizScrub').addEventListener('input', () => {
    if (!pb) return;
    setPlaying(false);
    tPlay = (+$('vizScrub').value / 1000) * pb.T;
    dirty = true;
  });
  $('vizSpeed').onchange = () => { speed = +$('vizSpeed').value; };
  $('fs').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else $('sceneStage').requestFullscreen?.();
  };
  requestAnimationFrame(loop);
}

export function enterInterpret() {
  if (!state.sim) return;
  pb = buildPlayback(state.sim);
  tPlay = Math.min(tPlay, pb.T);
  dirty = true;
}
export function stopInterpret() { setPlaying(false); }
export const toggleInterpretPlay = () => $('vizPlay').click();
