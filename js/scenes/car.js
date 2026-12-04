import { clamp, rr, arrow, tag, COLORS, fmt2 } from './util.js';
import { niceStep, fmt } from '../plot.js';

function tree(ctx, x, base, s) {
  ctx.fillStyle = '#a16207';
  ctx.fillRect(x - s * 0.06, base - s * 0.5, s * 0.12, s * 0.5);
  ctx.fillStyle = '#86efac';
  ctx.beginPath(); ctx.arc(x, base - s * 0.7, s * 0.32, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4ade80';
  ctx.beginPath(); ctx.arc(x - s * 0.12, base - s * 0.6, s * 0.2, 0, Math.PI * 2); ctx.fill();
}

function drawCar(ctx, x, ground, w, { body, ghost = false, wheelAngle = 0 }) {
  const h = w * 0.42;
  ctx.save();
  // shadow
  ctx.fillStyle = 'rgba(15,23,42,0.13)';
  ctx.beginPath(); ctx.ellipse(x, ground + 2, w * 0.5, h * 0.1, 0, 0, Math.PI * 2); ctx.fill();
  if (ghost) ctx.globalAlpha = 0.55;
  // cabin
  ctx.beginPath();
  ctx.moveTo(x - w * 0.32, ground - h * 0.62);
  ctx.lineTo(x - w * 0.17, ground - h * 1.08);
  ctx.lineTo(x + w * 0.13, ground - h * 1.08);
  ctx.lineTo(x + w * 0.32, ground - h * 0.62);
  ctx.closePath();
  ctx.fillStyle = body; ctx.fill();
  // windows
  ctx.fillStyle = ghost ? '#ffffff' : '#dbeafe';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.26, ground - h * 0.66); ctx.lineTo(x - w * 0.15, ground - h * 0.98);
  ctx.lineTo(x - w * 0.03, ground - h * 0.98); ctx.lineTo(x - w * 0.03, ground - h * 0.66); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + w * 0.01, ground - h * 0.66); ctx.lineTo(x + w * 0.01, ground - h * 0.98);
  ctx.lineTo(x + w * 0.11, ground - h * 0.98); ctx.lineTo(x + w * 0.25, ground - h * 0.66); ctx.closePath(); ctx.fill();
  // body
  rr(ctx, x - w / 2, ground - h * 0.7, w, h * 0.44, h * 0.17);
  ctx.fillStyle = body; ctx.fill();
  if (ghost) {
    ctx.setLineDash([7, 5]); ctx.strokeStyle = '#4b5563'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
    // spooky eyes in the windows
    for (const ex of [x - w * 0.12, x + w * 0.08]) {
      ctx.fillStyle = '#111827';
      ctx.beginPath(); ctx.ellipse(ex + w * 0.015, ground - h * 0.83, w * 0.02, h * 0.07, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  // lights
  ctx.fillStyle = '#fde047'; rr(ctx, x + w * 0.44, ground - h * 0.6, w * 0.06, h * 0.1, 3); ctx.fill();
  ctx.fillStyle = '#f87171'; rr(ctx, x - w * 0.5, ground - h * 0.6, w * 0.05, h * 0.1, 3); ctx.fill();
  // wheels
  const wr = h * 0.23;
  for (const wx of [x - w * 0.3, x + w * 0.3]) {
    ctx.fillStyle = '#1f2937';
    ctx.beginPath(); ctx.arc(wx, ground - wr, wr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e5e7eb';
    ctx.beginPath(); ctx.arc(wx, ground - wr, wr * 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6b7280'; ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const a = wheelAngle + (i * Math.PI * 2) / 3;
      ctx.beginPath(); ctx.moveTo(wx, ground - wr);
      ctx.lineTo(wx + Math.cos(a) * wr * 0.5, ground - wr + Math.sin(a) * wr * 0.5); ctx.stroke();
    }
  }
  ctx.restore();
  return h;
}

function gauge(ctx, cx, cy, R, lo, hi, needles, title) {
  const a0 = Math.PI * 0.8, a1 = Math.PI * 2.2;
  const ang = (v) => a0 + clamp((v - lo) / (hi - lo), -0.03, 1.03) * (a1 - a0);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.strokeStyle = '#cbd2dd'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(cx, cy, R + 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.arc(cx, cy, R, a0, a1); ctx.stroke();
  const st = niceStep(hi - lo, 4);
  ctx.font = `${Math.round(R * 0.2)}px system-ui`; ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2;
  for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) {
    const a = ang(v);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6));
    ctx.lineTo(cx + Math.cos(a) * (R + 4), cy + Math.sin(a) * (R + 4)); ctx.stroke();
    ctx.fillText(fmt(v, st), cx + Math.cos(a) * (R - 20), cy + Math.sin(a) * (R - 20));
  }
  for (const n of needles) {
    const a = ang(n.v);
    ctx.strokeStyle = n.color; ctx.lineWidth = n.width || 4; ctx.lineCap = 'round';
    ctx.setLineDash(n.dash || []);
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * (R - 4), cy + Math.sin(a) * (R - 4)); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = COLORS.ink; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
  ctx.font = `700 ${Math.round(R * 0.22)}px system-ui`; ctx.fillText(title, cx, cy + R * 0.55);
  ctx.restore();
}

export default {
  id: 'car',
  name: 'Ghost car race',
  icon: '🏎️',
  blurb: 'Follow the ghost car’s speed.',
  legend: { r: 'speed of the ghost car', y: 'speed of your car', u: 'gas pedal (+) / brake (−)' },
  draw(ctx, W, H, st, pb) {
    // sky
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#dbeefe'); g.addColorStop(1, '#f8fafc');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    const ppu = Math.min(W * 0.3 / Math.max(pb.maxGap, 1e-6), W * 0.55 / Math.max(pb.maxV, 1e-6), W * 10);
    const camX = st.posY;
    const anchor = W * 0.4;
    const roadTop = H * 0.56, roadBot = H * 0.9;

    // hills (slow parallax)
    ctx.fillStyle = '#dcfce7';
    ctx.beginPath(); ctx.moveTo(0, roadTop);
    for (let x = 0; x <= W + 10; x += 10) {
      const wx = x + camX * ppu * 0.15;
      ctx.lineTo(x, roadTop - H * 0.08 - Math.sin(wx / 170) * H * 0.04 - Math.sin(wx / 63) * H * 0.015);
    }
    ctx.lineTo(W, roadTop); ctx.closePath(); ctx.fill();
    // trees (medium parallax)
    const tp = Math.max(180, W * 0.2);
    const off = ((camX * ppu * 0.5) % tp + tp) % tp;
    for (let x = -off; x < W + tp; x += tp) tree(ctx, x + tp * 0.3, roadTop + 2, H * 0.18);

    // road
    ctx.fillStyle = '#d5d9e0'; ctx.fillRect(0, roadTop, W, roadBot - roadTop);
    ctx.fillStyle = '#9aa3ae'; ctx.fillRect(0, roadTop, W, 4); ctx.fillRect(0, roadBot - 4, W, 4);
    const mid = (roadTop + roadBot) / 2;
    const dash = 60;
    const offD = ((camX * ppu) % (dash * 2) + dash * 2) % (dash * 2);
    ctx.fillStyle = '#ffffff';
    for (let x = -offD; x < W; x += dash * 2) ctx.fillRect(x, mid - 3, dash, 6);
    ctx.fillStyle = '#eef2f6'; ctx.fillRect(0, roadBot, W, H - roadBot);

    // distance markers
    const stepW = niceStep(170 / ppu, 1);
    const wl = camX - anchor / ppu, wr = camX + (W - anchor) / ppu;
    ctx.font = '13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let i = Math.ceil(wl / stepW); i * stepW <= wr; i++) {
      const sx = anchor + (i * stepW - camX) * ppu;
      ctx.fillStyle = '#94a3b8'; ctx.fillRect(sx - 1, roadBot, 2, 8);
      ctx.fillStyle = COLORS.muted; ctx.fillText(fmt(i * stepW, stepW), sx, roadBot + 10);
    }

    // cars
    const carW = clamp(H * 0.3, 70, 200);
    const groundG = roadTop + (roadBot - roadTop) * 0.44;
    const groundY = roadBot - (roadBot - roadTop) * 0.08;
    const gx = anchor + (st.posR - camX) * ppu;
    if (gx > -carW / 2 && gx < W + carW / 2) {
      const h = drawCar(ctx, gx, groundG, carW * 0.9, { body: '#cbd5e1', ghost: true, wheelAngle: (st.posR * ppu) / (carW * 0.09) });
      tag(ctx, 'GHOST', gx, groundG - h * 1.3, { color: '#4b5563', size: 13 });
    } else {
      const right = gx >= W;
      const ax = right ? W - 20 : 20;
      arrow(ctx, right ? W - 90 : 90, groundG - carW * 0.2, ax, groundG - carW * 0.2, { color: '#6b7280', width: 5, head: 18 });
      tag(ctx, `ghost is ${fmt2(Math.abs(st.posR - st.posY))} ${right ? 'ahead' : 'behind'}`, right ? W - 110 : 110, groundG - carW * 0.2, { align: right ? 'right' : 'left', size: 14 });
    }
    const h = drawCar(ctx, anchor, groundY, carW, { body: COLORS.y, wheelAngle: (camX * ppu) / (carW * 0.1) });
    tag(ctx, 'YOU', anchor, groundY - h * 1.3, { color: '#fff', bg: COLORS.y, border: null, size: 13 });

    // HUD: speedometer
    const R = clamp(H * 0.14, 40, 90);
    const lo = Math.min(0, pb.lo), hi = pb.hi;
    gauge(ctx, R + 26, R + 24, R, lo, hi, [
      { v: st.r, color: '#9ca3af', dash: [6, 4], width: 5 },
      { v: st.y, color: COLORS.y, width: 5 },
    ], 'speed');
    ctx.save();
    ctx.font = `600 ${Math.round(clamp(H * 0.035, 13, 20))}px system-ui`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#6b7280'; ctx.fillText(`ghost r = ${fmt2(st.r)}`, 2 * R + 52, 34);
    ctx.fillStyle = COLORS.y; ctx.fillText(`you   y = ${fmt2(st.y)}`, 2 * R + 52, 62);
    ctx.fillStyle = COLORS.e; ctx.fillText(`error e = ${fmt2(st.e)}`, 2 * R + 52, 90);
    ctx.restore();

    // HUD: pedal
    const bw = 30, bh = clamp(H * 0.36, 80, 220), bx = W - 70, by = 22;
    const un = clamp(st.u / pb.uAbs, -1, 1);
    rr(ctx, bx, by, bw, bh, 8); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.strokeStyle = '#cbd2dd'; ctx.lineWidth = 1.5; ctx.stroke();
    const my = by + bh / 2;
    ctx.fillStyle = un >= 0 ? '#22c55e' : '#ef4444';
    if (un >= 0) ctx.fillRect(bx + 4, my - (bh / 2 - 4) * un, bw - 8, (bh / 2 - 4) * un);
    else ctx.fillRect(bx + 4, my, bw - 8, (bh / 2 - 4) * -un);
    ctx.fillStyle = COLORS.ink; ctx.fillRect(bx - 4, my - 1, bw + 8, 2);
    ctx.font = '700 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#15803d'; ctx.fillText('GAS', bx + bw / 2, by - 3 + 0);
    ctx.textBaseline = 'top'; ctx.fillStyle = '#b91c1c'; ctx.fillText('BRAKE', bx + bw / 2, by + bh + 3);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillStyle = COLORS.ink; ctx.font = '600 14px system-ui';
    ctx.fillText(`u = ${fmt2(st.u)}`, bx - 10, my);

    // gap readout
    const gap = st.posR - st.posY;
    tag(ctx, Math.abs(gap) < 0.005 ? 'side by side!' : `gap: ghost ${fmt2(Math.abs(gap))} ${gap > 0 ? 'ahead' : 'behind'}`,
      2 * R + 48, 122, { size: 14, color: COLORS.ink, align: 'left' });
  },
};
