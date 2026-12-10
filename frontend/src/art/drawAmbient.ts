import { fit, pen, poly } from './canvas';
import type { ArtFrame } from './motion';

export function drawAmbient(canvas: HTMLCanvasElement, { elapsed: t, cursor }: ArtFrame) {
  const f = fit(canvas);
  if (!f) return;
  const { ctx: c, w, h } = f;
  c.clearRect(0, 0, w, h);
  const dark = document.documentElement.dataset.theme === 'dark',
    shiftX = cursor.x * 24,
    shiftY = cursor.y * 18,
    phase = t * 0.00018;
  const left =
    w <= 900 ? 0 : (document.querySelector('.app-rail')?.getBoundingClientRect().width ?? 0);
  const x0 = left + (w - left) * 0.54;
  const dx = Math.max(30, (w - left) * 0.045);
  c.save();
  c.translate(shiftX, shiftY); // facade registration lines, sparse and off-centre
  c.strokeStyle = dark ? 'rgba(126,170,205,.11)' : 'rgba(55,94,130,.13)';
  c.lineWidth = 0.75;
  for (let i = 0; i < 15; i++) {
    const x = x0 + i * dx;
    pen(
      c,
      [
        [x, -45],
        [x - 170, h * 0.63],
        [x - 170, h + 35],
      ],
      1,
      c.strokeStyle,
      0.75,
    );
  }
  for (let j = 0; j < 11; j++) {
    const y = h * 0.15 + j * Math.max(38, h * 0.085);
    pen(
      c,
      [
        [x0 - 100, y],
        [w + 90, y - 45],
      ],
      1,
      c.strokeStyle,
      0.65,
    );
  }
  // A slow band of moonlight across the architectural grid. No cursor spotlight.
  const slide = (Math.sin(phase) * 0.5 + 0.5) * (w - left) * 0.26;
  const bx = x0 + slide - 110;
  poly(
    c,
    [
      [bx, -30],
      [bx + 82, -30],
      [bx - 105, h + 40],
      [bx - 187, h + 40],
    ],
    dark ? 'rgba(94,145,190,.065)' : 'rgba(69,119,162,.055)',
  );
  c.restore();
  c.save();
  c.translate(-shiftX * 0.25, shiftY * 0.35);
  for (let i = 0; i < 12; i++) {
    const x = w * 0.52 + i * 31;
    pen(
      c,
      [
        [x, h + 12],
        [x + 120, h - 73],
        [x + 200, h - 73],
      ],
      1,
      dark ? 'rgba(127,166,198,.12)' : 'rgba(64,103,135,.12)',
      0.65,
    );
  }
  c.restore();
}
