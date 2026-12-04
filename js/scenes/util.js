// Drawing helpers shared by the scenes.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const COLORS = { r: '#374151', y: '#2563eb', e: '#e11d48', u: '#111827', ink: '#14213d', muted: '#566074' };

export const norm = (pb, v) => (v - pb.lo) / (pb.hi - pb.lo);

export function rr(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function mix(a, b, t) {
  t = clamp(t, 0, 1);
  const A = hex(a), B = hex(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}

export function arrow(ctx, x1, y1, x2, y2, { color = '#14213d', width = 3, head = 12, dash = [] } = {}) {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.hypot(x2 - x1, y2 - y1);
  const hd = Math.min(head, len * 0.6);
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  ctx.setLineDash(dash);
  ctx.beginPath(); ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - Math.cos(ang) * hd * 0.8, y2 - Math.sin(ang) * hd * 0.8); ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - hd * Math.cos(ang - 0.45), y2 - hd * Math.sin(ang - 0.45));
  ctx.lineTo(x2 - hd * Math.cos(ang + 0.45), y2 - hd * Math.sin(ang + 0.45));
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

// Text with a rounded white pill behind it.
export function tag(ctx, text, x, y, { color = '#14213d', bg = 'rgba(255,255,255,0.92)', border = '#cbd2dd', size = 15, align = 'center', bold = true } = {}) {
  ctx.save();
  ctx.font = `${bold ? '700 ' : ''}${size}px system-ui, "Segoe UI", sans-serif`;
  const w = ctx.measureText(text).width + size * 0.9;
  const h = size * 1.7;
  let x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  rr(ctx, x0, y - h / 2, w, h, h / 2);
  ctx.fillStyle = bg; ctx.fill();
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = 1.2; ctx.stroke(); }
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x0 + w / 2, y + 1);
  ctx.restore();
  return w;
}

export const fmt2 = (v) => (Math.abs(v) < 0.005 ? '0.00' : v.toFixed(2)).replace('-', '−');
