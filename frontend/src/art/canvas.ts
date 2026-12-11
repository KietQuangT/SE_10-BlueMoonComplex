export type Point = [number, number];

export function fit(c: HTMLCanvasElement) {
  if (!c || !c.isConnected) return null;
  const rect = c.getBoundingClientRect();
  const d = Math.min(devicePixelRatio || 1, 1.6),
    w = Math.round(rect.width),
    h = Math.round(rect.height);
  if (!w || !h) return null;
  if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
    c.width = Math.round(w * d);
    c.height = Math.round(h * d);
  }
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  return { ctx, w, h };
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
export const smooth = (n: number) => {
  n = clamp01(n);
  return n * n * (3 - 2 * n);
};
export function seeded(seed: number) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const printGrain: Partial<Record<'light' | 'dark', HTMLCanvasElement>> = {};
export function poly(
  c: CanvasRenderingContext2D,
  points: Point[],
  fill: string,
  stroke?: string,
  width = 1,
) {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke();
  }
}
export function pen(
  c: CanvasRenderingContext2D,
  points: Point[],
  p = 1,
  color = '#9bbad0',
  width = 1.1,
) {
  if (p <= 0) return;
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    lengths.push(d);
    total += d;
  }
  let remain = total * clamp01(p);
  c.beginPath();
  c.moveTo(...points[0]);
  for (let i = 1; i < points.length && remain > 0; i++) {
    const d = lengths[i - 1],
      q = Math.min(1, remain / (d || 1));
    c.lineTo(
      points[i - 1][0] + (points[i][0] - points[i - 1][0]) * q,
      points[i - 1][1] + (points[i][1] - points[i - 1][1]) * q,
    );
    remain -= d;
  }
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke();
}
export function grain(light = false) {
  const theme = light ? 'light' : 'dark';
  if (printGrain[theme]) return printGrain[theme];
  const a = document.createElement('canvas');
  a.width = 760;
  a.height = 500;
  const c = a.getContext('2d'),
    r = seeded(194);
  if (!c) return null;
  for (let i = 0; i < 12500; i++) {
    c.fillStyle = light
      ? (i % 3 ? 'rgba(83,120,148,.06)' : 'rgba(40,78,118,.08)')
      : (i % 3 ? 'rgba(220,235,240,.10)' : 'rgba(3,12,22,.22)');
    c.fillRect(r() * 760, r() * 500, 0.4 + r() * 1.5, 0.4 + r() * 0.8);
  }
  printGrain[theme] = a;
  return a;
}
