// Wizard controller: four full-window screens slid horizontally.
import { state, on } from './state.js';
import { $ } from './ui.js';
import { initTarget, enterTarget } from './screens/target.js';
import { initCalc, onSimCalc, enterCalc, next as nextCell, prev as prevCell, toggleAuto, stopAuto, fillAll, isComplete, calcBusyTyping } from './screens/calc.js';
import { initResult, enterResult } from './screens/result.js';
import { initInterpret, enterInterpret, stopInterpret, toggleInterpretPlay } from './screens/interpret.js';

const SCREENS = 4;
const NEXT_LABEL = ['Next: calculate ▶', 'Next: see the result ▶', 'Next: interpret ▶', ''];
let reached = 1; // the target is prefilled, so the lesson opens on Calculate

function go(n) {
  n = Math.max(0, Math.min(SCREENS - 1, n));
  if (n >= 2 && !isComplete()) {
    if (!window.confirm('The table is not finished yet. Fill in the rest automatically?')) return;
    fillAll();
  }
  if (state.screen === 1) stopAuto();
  if (state.screen === 3) stopInterpret();
  state.screen = n;
  reached = Math.max(reached, n);
  $('track').style.transform = `translateX(${-n * 25}%)`;
  $('stage').scrollLeft = 0;
  document.querySelectorAll('.screen').forEach((s, i) => { s.inert = i !== n; });
  document.querySelectorAll('#stepper button').forEach((b) => {
    const i = +b.dataset.s;
    b.classList.toggle('cur', i === n);
    b.classList.toggle('done', i !== n && i <= reached);
  });
  document.querySelectorAll('.ctl').forEach((c) => c.classList.toggle('show', +c.dataset.for === n));
  $('navBack').disabled = n === 0;
  $('navNext').hidden = n === SCREENS - 1;
  $('navNext').textContent = NEXT_LABEL[n];
  [enterTarget, enterCalc, enterResult, enterInterpret][n]();
}

function init() {
  initCalc();
  initResult();
  initInterpret();
  on('sim', () => onSimCalc(state.screen === 1));
  initTarget(); // loads the first preset and runs the first simulation

  $('navBack').onclick = () => go(state.screen - 1);
  $('navNext').onclick = () => go(state.screen + 1);
  $('backToCalc').onclick = () => go(1);
  document.querySelectorAll('#stepper button').forEach((b) => { b.onclick = () => go(+b.dataset.s); });

  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const inField = ['input', 'textarea', 'select'].includes(tag);
    if (e.ctrlKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault(); go(state.screen + (e.key === 'ArrowRight' ? 1 : -1)); return;
    }
    if (inField && !(state.screen === 1 && (e.key === 'PageDown' || e.key === 'PageUp'))) return;
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    const fwd = e.key === 'ArrowRight' || e.key === 'PageDown';
    const back = e.key === 'ArrowLeft' || e.key === 'PageUp';
    if (state.screen === 1) {
      if (fwd || (e.key === 'Enter' && tag !== 'button')) { e.preventDefault(); stopAuto(); nextCell(); }
      else if (back) { e.preventDefault(); stopAuto(); prevCell(); }
      else if (e.key === ' ' && tag !== 'button' && !calcBusyTyping()) { e.preventDefault(); toggleAuto(); }
    } else if (state.screen === 3 && e.key === ' ' && tag !== 'button') {
      e.preventDefault(); toggleInterpretPlay();
    } else if (e.key === 'PageDown') { e.preventDefault(); go(state.screen + 1); }
    else if (e.key === 'PageUp') { e.preventDefault(); go(state.screen - 1); }
  });

  // show the first screen without the slide animation
  const track = $('track');
  track.style.transition = 'none';
  go(1);
  track.getBoundingClientRect();
  requestAnimationFrame(() => { track.style.transition = ''; });
}

init();
