import { clamp, rr, tag, COLORS, norm, mix } from './util.js';

const TMIN = 15, TMAX = 50;
const temp = (pb, v) => TMIN + norm(pb, v) * (TMAX - TMIN);
const COLD = '#3b82f6', HOT = '#ef4444';
const rnd = (i) => { const x = Math.sin(i * 91.7 + 3.1) * 1e4; return x - Math.floor(x); };

function face(ctx, x, y, R, mood, t) {
  // mood: -1 cold, 0 happy, 1 hot
  const shiver = mood < 0 ? Math.sin(t * 70) * 3 : 0;
  x += shiver;
  ctx.save();
  const skin = mood < 0 ? '#cfe3ff' : mood > 0 ? '#fecaca' : '#fde3c4';
  // shoulders
  rr(ctx, x - R * 1.35, y + R * 0.95, R * 2.7, R * 1.6, R * 0.6);
  ctx.fillStyle = skin; ctx.fill();
  // head
  ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2);
  ctx.fillStyle = skin; ctx.fill();
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2; ctx.stroke();
  // hair (wet)
  ctx.fillStyle = '#334155';
  ctx.beginPath(); ctx.arc(x, y - R * 0.15, R * 1.02, Math.PI * 1.08, Math.PI * 1.92); ctx.fill();
  // eyes
  ctx.fillStyle = '#111827'; ctx.strokeStyle = '#111827'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  if (mood === 0) {
    for (const ex of [-0.35, 0.35]) { ctx.beginPath(); ctx.arc(x + ex * R, y - R * 0.1, R * 0.14, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
  } else if (mood < 0) {
    for (const ex of [-0.35, 0.35]) {
      ctx.beginPath(); ctx.moveTo(x + ex * R - R * 0.12, y - R * 0.18); ctx.lineTo(x + ex * R + R * 0.12, y - R * 0.05); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + ex * R - R * 0.12, y - R * 0.05); ctx.lineTo(x + ex * R + R * 0.12, y - R * 0.18); ctx.stroke();
    }
  } else {
    for (const ex of [-0.35, 0.35]) { ctx.beginPath(); ctx.arc(x + ex * R, y - R * 0.1, R * 0.1, 0, Math.PI * 2); ctx.fill(); }
  }
  // mouth
  ctx.beginPath();
  if (mood === 0) ctx.arc(x, y + R * 0.2, R * 0.35, Math.PI * 0.15, Math.PI * 0.85);
  else if (mood < 0) {
    ctx.moveTo(x - R * 0.35, y + R * 0.42);
    for (let i = 1; i <= 6; i++) ctx.lineTo(x - R * 0.35 + (i * R * 0.7) / 6, y + R * 0.42 + (i % 2 ? -R * 0.08 : R * 0.08));
  } else ctx.ellipse(x, y + R * 0.45, R * 0.2, R * 0.16, 0, 0, Math.PI * 2);
  ctx.stroke();
  // cheeks / sweat / steam
  if (mood > 0) {
    ctx.fillStyle = 'rgba(239,68,68,0.35)';
    for (const ex of [-0.6, 0.6]) { ctx.beginPath(); ctx.arc(x + ex * R, y + R * 0.2, R * 0.16, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath(); ctx.ellipse(x + R * 0.9, y - R * 0.35 + ((t * 30) % 20), R * 0.08, R * 0.13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(148,163,184,0.7)'; ctx.lineWidth = 3;
    for (const sx of [-0.6, 0, 0.6]) {
      ctx.beginPath();
      for (let k = 0; k <= 12; k++) {
        const yy = y - R * 1.3 - k * 4, xx = x + sx * R + Math.sin(k * 0.8 + t * 6 + sx) * 5;
        k ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

export default {
  id: 'shower',
  name: 'Shower thermostat',
  icon: '🚿',
  blurb: 'Get the water to the perfect temperature.',
  legend: { r: 'temperature you want', y: 'water temperature', u: 'how far the mixer is turned to hot' },
  draw(ctx, W, H, st, pb) {
    // tiled wall
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, W, H);
    const tile = Math.max(40, H * 0.11);
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x < W; x += tile) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = 0; y < H; y += tile) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();

    const Tr = temp(pb, st.r), Ty = temp(pb, st.y);
    const waterCol = mix(COLD, HOT, norm(pb, st.y));

    // pipe + shower head
    const hx = W * 0.36, hy = H * 0.12, R = clamp(H * 0.13, 30, 90);
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(W * 0.06, hy - 20); ctx.lineTo(hx, hy - 20); ctx.lineTo(hx, hy - 6); ctx.stroke();
    rr(ctx, hx - R * 0.9, hy - 8, R * 1.8, 16, 8); ctx.fillStyle = '#64748b'; ctx.fill();

    // water drops
    const personTop = H * 0.5 - R;
    ctx.strokeStyle = waterCol; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 34; i++) {
      const ph = (st.t * 1.4 + rnd(i)) % 1;
      const x = hx + (rnd(i + 50) - 0.5) * R * 1.6 * (0.6 + ph * 0.6);
      const y = hy + 10 + ph * (personTop - hy);
      ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 12); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // person
    const en = st.e / (pb.hi - pb.lo);
    const mood = en > 0.05 ? -1 : en < -0.05 ? 1 : 0;
    face(ctx, hx, H * 0.55, R, mood, st.t);
    const say = mood < 0 ? 'Brrr! Too cold!' : mood > 0 ? 'Ouch! Too hot!' : 'Ahh, perfect ♪';
    tag(ctx, say, hx - R * 1.3, H * 0.42, { align: 'right', size: 18, color: mood < 0 ? '#1d4ed8' : mood > 0 ? '#b91c1c' : '#15803d' });

    // mixer knob
    const kx = W * 0.6, ky = H * 0.32, kr = clamp(H * 0.1, 26, 60);
    ctx.lineWidth = 10;
    ctx.strokeStyle = COLD; ctx.beginPath(); ctx.arc(kx, ky, kr + 12, Math.PI * 0.75, Math.PI * 1.5); ctx.stroke();
    ctx.strokeStyle = HOT; ctx.beginPath(); ctx.arc(kx, ky, kr + 12, Math.PI * 1.5, Math.PI * 2.25); ctx.stroke();
    ctx.beginPath(); ctx.arc(kx, ky, kr, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.strokeStyle = '#64748b'; ctx.lineWidth = 3; ctx.stroke();
    const ang = -Math.PI / 2 + clamp(st.u / pb.uAbs, -1, 1) * Math.PI * 0.75;
    ctx.strokeStyle = COLORS.ink; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(kx + Math.cos(ang) * kr * 0.85, ky + Math.sin(ang) * kr * 0.85); ctx.stroke();
    tag(ctx, `mixer u = ${st.u.toFixed(2)}`, kx, ky + kr + 34, { size: 14 });
    ctx.font = '700 13px system-ui'; ctx.textAlign = 'center';
    ctx.fillStyle = COLD; ctx.fillText('cold', kx - kr - 28, ky + kr * 0.6);
    ctx.fillStyle = HOT; ctx.fillText('hot', kx + kr + 26, ky + kr * 0.6);

    // thermometer
    const tx = W * 0.82, t0 = H * 0.1, t1 = H * 0.78, tw = clamp(W * 0.025, 16, 30);
    const TY = (T) => t1 - ((T - TMIN) / (TMAX - TMIN)) * (t1 - t0);
    rr(ctx, tx - tw / 2, t0 - 10, tw, t1 - t0 + 20, tw / 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = waterCol;
    const ly = clamp(TY(Ty), t0 - 6, t1 + 10);
    ctx.fillRect(tx - tw / 2 + 5, ly, tw - 10, t1 + 10 - ly);
    ctx.beginPath(); ctx.arc(tx, t1 + 22, tw * 0.9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#94a3b8'; ctx.stroke();
    ctx.font = '12px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = COLORS.muted;
    for (let T = 20; T <= TMAX; T += 10) {
      ctx.fillRect(tx + tw / 2, TY(T), 8, 2);
      ctx.fillText(`${T}°`, tx + tw / 2 + 12, TY(T));
    }
    // target marker
    const ry = TY(Tr);
    ctx.fillStyle = COLORS.r;
    ctx.beginPath(); ctx.moveTo(tx - tw / 2 - 4, ry); ctx.lineTo(tx - tw / 2 - 18, ry - 9); ctx.lineTo(tx - tw / 2 - 18, ry + 9); ctx.closePath(); ctx.fill();
    tag(ctx, `want ${Tr.toFixed(1)}°C`, tx - tw / 2 - 24, ry, { align: 'right', size: 14, color: COLORS.r });
    tag(ctx, `water ${Ty.toFixed(1)}°C`, tx, t1 + 22 + tw + 18, { size: 14, color: '#fff', bg: waterCol, border: null });
  },
};
