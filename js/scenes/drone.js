import { clamp, rr, arrow, tag, COLORS, norm, fmt2 } from './util.js';
import { ticks, fmt } from '../plot.js';

function drawDrone(ctx, x, y, s, t, ghost) {
  ctx.save();
  if (ghost) ctx.globalAlpha = 0.45;
  const body = ghost ? '#94a3b8' : '#1e3a8a';
  // legs
  ctx.strokeStyle = body; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - s * 0.15, y + s * 0.08); ctx.lineTo(x - s * 0.22, y + s * 0.24);
  ctx.moveTo(x + s * 0.15, y + s * 0.08); ctx.lineTo(x + s * 0.22, y + s * 0.24);
  ctx.moveTo(x - s * 0.3, y + s * 0.24); ctx.lineTo(x - s * 0.14, y + s * 0.24);
  ctx.moveTo(x + s * 0.14, y + s * 0.24); ctx.lineTo(x + s * 0.3, y + s * 0.24);
  ctx.stroke();
  // arms
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x - s * 0.5, y - s * 0.08); ctx.lineTo(x + s * 0.5, y - s * 0.08); ctx.stroke();
  // body
  rr(ctx, x - s * 0.22, y - s * 0.14, s * 0.44, s * 0.22, s * 0.08);
  ctx.fillStyle = body; ctx.fill();
  if (ghost) { ctx.setLineDash([5, 4]); ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]); }
  // camera eye / LED
  ctx.fillStyle = ghost ? '#fff' : (Math.floor(t * 3) % 2 ? '#22c55e' : '#bbf7d0');
  ctx.beginPath(); ctx.arc(x, y - s * 0.03, s * 0.05, 0, Math.PI * 2); ctx.fill();
  // motors + spinning rotors
  for (const [i, sx] of [[0, -1], [1, 1]]) {
    const mx = x + sx * s * 0.5;
    ctx.fillStyle = '#334155';
    ctx.fillRect(mx - s * 0.04, y - s * 0.17, s * 0.08, s * 0.1);
    const spin = 0.35 + 0.65 * Math.abs(Math.sin(t * 38 + i * 1.3));
    ctx.fillStyle = 'rgba(100,116,139,0.45)';
    ctx.beginPath(); ctx.ellipse(mx, y - s * 0.18, s * 0.26 * spin, s * 0.035, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export default {
  id: 'drone',
  name: 'Drone hover',
  icon: '🚁',
  blurb: 'Hold the drone at the target altitude.',
  legend: { r: 'target altitude', y: 'drone altitude', u: 'rotor thrust (blue down-wash)' },
  draw(ctx, W, H, st, pb) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#e0f2fe'); g.addColorStop(1, '#f8fafc');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // clouds
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [cx, cy, s] of [[0.18, 0.18, 1], [0.55, 0.12, 0.8], [0.85, 0.24, 1.1]]) {
      const x = ((cx * W + st.t * 12 * s) % (W + 200)) - 100;
      for (const [dx, dy, r] of [[0, 0, 26], [28, -10, 22], [52, 2, 20], [-26, 6, 18]]) {
        ctx.beginPath(); ctx.arc(x + dx * s, cy * H + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
      }
    }
    const ground = H - Math.max(26, H * 0.07);
    ctx.fillStyle = '#bbf7d0'; ctx.fillRect(0, ground, W, H - ground);
    ctx.fillStyle = '#4ade80'; ctx.fillRect(0, ground, W, 4);

    const size = clamp(H * 0.24, 60, 170);
    const top = 30 + size * 0.25, bottom = ground - size * 0.3;
    const Y = (v) => bottom - norm(pb, v) * (bottom - top);

    // altitude scale
    const tk = ticks(pb.lo, pb.hi, Math.max(3, Math.floor((bottom - top) / 50)));
    ctx.font = '13px system-ui'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const v of tk.list) {
      const y = Y(v);
      ctx.strokeStyle = 'rgba(100,116,139,0.18)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(56, y); ctx.lineTo(W, y); ctx.stroke();
      ctx.fillStyle = COLORS.muted; ctx.fillText(fmt(v, tk.step), 48, y);
    }
    ctx.save(); ctx.translate(16, (top + bottom) / 2); ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center'; ctx.fillStyle = COLORS.muted; ctx.fillText('altitude', 0, 0); ctx.restore();

    // target line + ghost drone
    const xr = W * 0.4, xg = W * 0.7;
    const yr = Y(st.r), yy = Y(st.y);
    ctx.strokeStyle = COLORS.r; ctx.lineWidth = 2.5; ctx.setLineDash([10, 7]);
    ctx.beginPath(); ctx.moveTo(56, yr); ctx.lineTo(W, yr); ctx.stroke(); ctx.setLineDash([]);
    drawDrone(ctx, xg, yr, size * 0.85, st.t, true);
    tag(ctx, `target r = ${fmt2(st.r)}`, xg + size * 0.6, yr - size * 0.32, { align: 'left', size: 14, color: COLORS.r });

    // thrust
    const un = clamp(st.u / pb.uAbs, -1, 1);
    const len = 8 + Math.abs(un) * size * 0.7;
    for (const sx of [-0.5, 0.5]) {
      const x = xr + sx * size;
      if (un >= 0) {
        for (let k = 0; k < 2; k++) {
          const ph = (st.t * 4 + k * 0.5) % 1;
          ctx.globalAlpha = 1 - ph * 0.7;
          arrow(ctx, x, yy - size * 0.12 + ph * 10, x, yy - size * 0.12 + len + ph * 10, { color: '#38bdf8', width: 4, head: 12 });
        }
        ctx.globalAlpha = 1;
      } else {
        arrow(ctx, x, yy - size * 0.25, x, yy - size * 0.25 - len, { color: '#f97316', width: 4, head: 12 });
      }
    }
    drawDrone(ctx, xr, yy, size, st.t, false);

    // error bracket
    const ex = xr - size * 0.85;
    if (Math.abs(yr - yy) > 8) arrow(ctx, ex, yy, ex, yr, { color: COLORS.e, width: 3.5, head: 12 });
    tag(ctx, `e = ${fmt2(st.e)}`, ex - 10, (yr + yy) / 2, { align: 'right', size: 14, color: COLORS.e });

    tag(ctx, `drone y = ${fmt2(st.y)}`, xr, Math.min(ground - 14, yy + size * 0.42), { size: 14, color: '#fff', bg: COLORS.y, border: null });
    tag(ctx, `thrust u = ${fmt2(st.u)}`, W - 16, 26, { align: 'right', size: 15 });
  },
};
