import { clamp, arrow, tag, COLORS, norm, fmt2 } from './util.js';
import { ticks, fmt } from '../plot.js';

function drawCat(ctx, x, floor, s, dir, t, speed, happy) {
  ctx.save();
  ctx.translate(x, floor);
  ctx.scale(dir, 1);
  const fur = '#f59e0b', dark = '#b45309';
  // shadow
  ctx.fillStyle = 'rgba(15,23,42,0.12)';
  ctx.beginPath(); ctx.ellipse(0, 2, s * 0.55, s * 0.07, 0, 0, Math.PI * 2); ctx.fill();
  // tail
  ctx.strokeStyle = fur; ctx.lineWidth = s * 0.08; ctx.lineCap = 'round';
  const wag = Math.sin(t * (happy ? 14 : 5)) * s * 0.12;
  ctx.beginPath(); ctx.moveTo(-s * 0.42, -s * 0.42);
  ctx.quadraticCurveTo(-s * 0.75, -s * 0.5, -s * 0.7 + wag, -s * 0.95); ctx.stroke();
  // legs
  const stride = Math.sin(t * 18) * s * 0.12 * clamp(speed, 0, 1);
  ctx.strokeStyle = dark; ctx.lineWidth = s * 0.08;
  for (const [lx, ph] of [[-0.3, 1], [-0.18, -1], [0.22, -1], [0.34, 1]]) {
    ctx.beginPath(); ctx.moveTo(lx * s, -s * 0.3); ctx.lineTo(lx * s + stride * ph, -s * 0.02); ctx.stroke();
  }
  // body
  ctx.fillStyle = fur;
  ctx.beginPath(); ctx.ellipse(0, -s * 0.42, s * 0.48, s * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = s * 0.035;
  for (const sx of [-0.2, -0.05, 0.1]) {
    ctx.beginPath(); ctx.moveTo(sx * s, -s * 0.6); ctx.lineTo(sx * s + s * 0.04, -s * 0.46); ctx.stroke();
  }
  // head
  const hx = s * 0.48, hy = -s * 0.66;
  ctx.fillStyle = fur;
  ctx.beginPath(); ctx.arc(hx, hy, s * 0.2, 0, Math.PI * 2); ctx.fill();
  for (const ex of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(hx + ex * s * 0.15, hy - s * 0.08);
    ctx.lineTo(hx + ex * s * 0.17, hy - s * 0.32);
    ctx.lineTo(hx + ex * s * 0.02, hy - s * 0.17);
    ctx.closePath(); ctx.fill();
  }
  // eyes
  ctx.fillStyle = '#14532d';
  for (const ex of [0.02, 0.12]) { ctx.beginPath(); ctx.ellipse(hx + ex * s, hy - s * 0.03, s * 0.03, s * (happy ? 0.012 : 0.05), 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#f472b6';
  ctx.beginPath(); ctx.arc(hx + s * 0.19, hy + s * 0.04, s * 0.025, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#78350f'; ctx.lineWidth = 1.5;
  for (const wy of [-0.01, 0.03]) {
    ctx.beginPath(); ctx.moveTo(hx + s * 0.15, hy + s * 0.05); ctx.lineTo(hx + s * 0.34, hy + s * wy * 3); ctx.stroke();
  }
  ctx.restore();
}

export default {
  id: 'cat',
  name: 'Cat & laser pointer',
  icon: '🐈',
  blurb: 'The cat chases the red dot.',
  legend: { r: 'position of the laser dot', y: 'position of the cat', u: 'how hard the cat pushes off' },
  draw(ctx, W, H, st, pb) {
    // wall + floor
    ctx.fillStyle = '#fffaf0'; ctx.fillRect(0, 0, W, H);
    const floor = H * 0.8;
    ctx.fillStyle = '#fde9c9'; ctx.fillRect(0, floor, W, H - floor);
    ctx.strokeStyle = '#f2d3a4'; ctx.lineWidth = 2;
    for (let y = floor + 14; y < H; y += 14) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.fillStyle = '#e7c48f'; ctx.fillRect(0, floor - 4, W, 6);
    // window
    const wx = W * 0.62, wy = H * 0.1, ww = W * 0.16, wh = H * 0.32;
    ctx.fillStyle = '#e0f2fe'; ctx.fillRect(wx, wy, ww, wh);
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 6; ctx.strokeRect(wx, wy, ww, wh);
    ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh); ctx.moveTo(wx, wy + wh / 2); ctx.lineTo(wx + ww, wy + wh / 2); ctx.stroke();

    const L = 70, R = W - 70;
    const X = (v) => L + norm(pb, v) * (R - L);

    // ruler
    const tk = ticks(pb.lo, pb.hi, Math.max(3, Math.floor((R - L) / 90)));
    ctx.font = '13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = '#92400e';
    for (const v of tk.list) {
      ctx.fillRect(X(v) - 1, floor + 2, 2, 10);
      ctx.fillText(fmt(v, tk.step), X(v), floor + 14);
    }

    // laser pointer + beam
    const lx = W * 0.05, ly = H * 0.08;
    const dx = X(st.r), dy = floor - 3;
    ctx.strokeStyle = 'rgba(239,68,68,0.35)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(lx + 22, ly + 10); ctx.lineTo(dx, dy); ctx.stroke();
    ctx.save(); ctx.translate(lx, ly); ctx.rotate(Math.atan2(dy - ly, dx - lx));
    ctx.fillStyle = '#475569'; ctx.fillRect(-10, -7, 44, 14); ctx.fillStyle = '#ef4444'; ctx.fillRect(32, -4, 5, 8);
    ctx.restore();
    // dot
    const glow = ctx.createRadialGradient(dx, dy, 0, dx, dy, 26);
    glow.addColorStop(0, 'rgba(239,68,68,0.95)'); glow.addColorStop(0.3, 'rgba(239,68,68,0.6)'); glow.addColorStop(1, 'rgba(239,68,68,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(dx, dy, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.arc(dx, dy, 6, 0, Math.PI * 2); ctx.fill();

    // cat
    const cx = X(st.y);
    const s = clamp(H * 0.34, 70, 220);
    const span = pb.hi - pb.lo;
    const close = Math.abs(st.e) < span * 0.03;
    const dir = Math.abs(st.e) > span * 0.005 ? Math.sign(st.e) : (st.vY >= 0 ? 1 : -1);
    const speed = Math.abs(st.vY) / Math.max(pb.maxV, 1e-6) * 3;
    drawCat(ctx, cx - dir * s * 0.62, floor, s, dir, st.t, speed, close); // nose sits at y

    // error arrow
    if (Math.abs(dx - cx) > 14) {
      arrow(ctx, cx, floor - s * 1.05, dx, floor - s * 1.05, { color: COLORS.e, width: 3, head: 12 });
    }
    tag(ctx, `e = ${fmt2(st.e)}`, (cx + dx) / 2, floor - s * 1.05 - 20, { size: 14, color: COLORS.e });
    // cat's mood
    const overshoot = Math.sign(st.vY) !== Math.sign(st.e) && Math.abs(st.vY) > pb.maxV * 0.1 && Math.abs(st.e) > span * 0.03;
    const say = close ? '♥ got it!' : overshoot ? 'whoa — overshot!' : 'must… catch…';
    tag(ctx, say, cx, floor - s * 1.05 - 52, { size: 16, color: close ? '#be185d' : overshoot ? '#b45309' : COLORS.ink });
    tag(ctx, `cat y = ${fmt2(st.y)}   dot r = ${fmt2(st.r)}   push u = ${fmt2(st.u)}`, W - 16, 24, { align: 'right', size: 14 });
  },
};
