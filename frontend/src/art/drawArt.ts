import { fit, grain, pen, poly, seeded, smooth, type Point } from './canvas';
import type { ArtFrame } from './motion';

const blocks = [
  { x: 76, y: 248, w: 126, h: 146, d: 30, cols: 4, rows: 5, front: '#36526a', side: '#1c3245' },
  { x: 224, y: 119, w: 146, h: 275, d: 38, cols: 5, rows: 10, front: '#537894', side: '#263f54' },
  { x: 402, y: 175, w: 163, h: 219, d: 40, cols: 6, rows: 8, front: '#42647e', side: '#22384c' },
  { x: 579, y: 265, w: 86, h: 129, d: 23, cols: 3, rows: 4, front: '#344e65', side: '#203344' },
];
export function drawArt(canvas: HTMLCanvasElement, { elapsed, cursor, moving }: ArtFrame) {
  const f = fit(canvas);
  if (!f) return;
  const { ctx: c, w, h } = f;
  c.clearRect(0, 0, w, h);
  c.fillStyle = '#142432';
  c.fillRect(0, 0, w, h);
  const mobile = w <= 680 && h < 420;
  const top = mobile ? 49 : 78,
    bottom = mobile ? 82 : 225;
  const aw = w - (mobile ? 12 : 28),
    ah = Math.max(100, h - top - bottom);
  const scale = Math.min(aw / 760, ah / 500),
    ox = (w - 760 * scale) / 2,
    oy = top + (ah - 500 * scale) / 2;
  const sec = moving ? elapsed / 1000 : 12;
  const ink = smooth(sec / 2.1),
    wash = smooth((sec - 1.25) / 2.3),
    detail = smooth((sec - 2.7) / 2.2),
    life = smooth((sec - 4.1) / 1.6);
  const time = sec;
  const mx = cursor.x * 7,
    my = cursor.y * 4;
  c.save();
  c.translate(ox, oy);
  c.scale(scale, scale);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  // Background wash: a large off-centre moon, quiet sky and hand-printed paper texture.
  c.save();
  c.translate(mx * 0.5, my * 0.5);
  c.globalAlpha = wash;
  c.fillStyle = '#84a7c3';
  c.beginPath();
  c.arc(501, 146, 118, 0, Math.PI * 2);
  c.fill();
  c.save();
  c.clip();
  const r = seeded(764);
  for (let i = 0; i < 520; i++) {
    const y = 28 + r() * 236,
      x = 383 + r() * 236;
    c.fillStyle = i % 3 ? 'rgba(30,62,87,.09)' : 'rgba(221,232,232,.16)';
    c.fillRect(x, y, 1 + r() * 12, 0.7 + r() * 2);
  }
  for (let j = 0; j < 22; j++) {
    const y = 52 + j * 9;
    pen(
      c,
      [
        [380, y],
        [615, y + 2],
      ],
      1,
      'rgba(46,82,110,.13)',
      0.8,
    );
  }
  c.restore();
  c.restore();
  // Crescent registration marks and a horizon drawn by a virtual pen.
  c.save();
  c.translate(mx * 0.5, my * 0.5);
  c.beginPath();
  c.arc(501, 146, 124, -Math.PI * 0.65, -Math.PI * 0.65 + Math.PI * 2 * ink);
  c.strokeStyle = '#9dbbd0';
  c.lineWidth = 0.8;
  c.stroke();
  c.restore();
  for (let i = 0; i < 5; i++) {
    const y = 397 + i * 8;
    pen(
      c,
      [
        [16 + i * 12, y],
        [745 - i * 14, y],
      ],
      smooth(ink * 1.6 - i * 0.11),
      '#607f96',
      i === 0 ? 1.6 : 0.6,
    );
  }
  // Distant roof silhouettes, then inked blocks and screenprinted colour washes.
  c.save();
  c.globalAlpha = wash * 0.9;
  poly(
    c,
    [
      [15, 394],
      [15, 335],
      [42, 335],
      [42, 305],
      [63, 305],
      [63, 394],
    ],
    '#263c4f',
  );
  poly(
    c,
    [
      [680, 394],
      [680, 315],
      [710, 315],
      [710, 289],
      [737, 289],
      [737, 394],
    ],
    '#263c4f',
  );
  c.restore();
  blocks.forEach((b, i) => {
    const { x, y, w: ww, h: hh, d, cols, rows } = b;
    const p = smooth((sec - i * 0.18) / 1.85),
      a = smooth((sec - 1.15 - i * 0.16) / 2.1),
      dp = smooth((sec - 2.3 - i * 0.15) / 2.2);
    const outline: Point[] = [
      [x, y],
      [x + d, y - 18],
      [x + ww + d, y - 18],
      [x + ww + d, y + hh - 18],
      [x + ww, y + hh],
      [x, y + hh],
      [x, y],
    ];
    c.save();
    c.beginPath();
    c.rect(x - 2, y - 38, ww + d + 4, (hh + 42) * a);
    c.clip();
    poly(
      c,
      [
        [x, y],
        [x + ww, y],
        [x + ww, y + hh],
        [x, y + hh],
      ],
      b.front,
    );
    poly(
      c,
      [
        [x + ww, y],
        [x + ww + d, y - 18],
        [x + ww + d, y + hh - 18],
        [x + ww, y + hh],
      ],
      b.side,
    );
    poly(
      c,
      [
        [x, y],
        [x + d, y - 18],
        [x + ww + d, y - 18],
        [x + ww, y],
      ],
      '#7795aa',
    );
    c.restore();
    pen(c, outline, p, '#b1cadb', 1.35);
    pen(
      c,
      [
        [x, y],
        [x + ww, y],
        [x + ww + d, y - 18],
      ],
      p,
      '#c0d0db',
      1.25,
    );
    pen(
      c,
      [
        [x + ww, y],
        [x + ww, y + hh],
      ],
      p,
      '#b0c3d0',
      1.15,
    );
    const gap = ww / cols,
      rh = (hh - 16) / rows,
      r = seeded(300 + i * 97);
    c.save();
    c.globalAlpha = dp;
    for (let j = 0; j < rows; j++) {
      const yy = y + 8 + j * rh;
      pen(
        c,
        [
          [x + 2, yy + rh - 2],
          [x + ww - 2, yy + rh - 2],
          [x + ww + d - 2, yy + rh - 20],
        ],
        1,
        '#182e40',
        0.8,
      );
      for (let k = 0; k < cols; k++) {
        const xx = x + k * gap + 5,
          wwin = gap - 10;
        const lit = r() > 0.72,
          variation = r();
        const glow = smooth((sec - 3.9 - variation * 1.5) / 0.7),
          litNow = lit && glow > 0.02;
        const wave = 0.84 + 0.16 * Math.sin(time * 0.7 + i + j * 0.6 + k);
        c.fillStyle = litNow ? `rgba(221,213,174,${glow * wave})` : '#1e384c';
        c.fillRect(xx, yy + 2, wwin, Math.max(3, rh * 0.58));
        c.strokeStyle = '#91adbf';
        c.lineWidth = 0.55;
        c.strokeRect(xx, yy + 2, wwin, Math.max(3, rh * 0.58));
        if (variation > 0.58)
          pen(
            c,
            [
              [xx + wwin * 0.5, yy + 2],
              [xx + wwin * 0.5, yy + 2 + rh * 0.58],
            ],
            1,
            '#adc0cd',
            0.55,
          );
      }
      for (let k = 0; k < 2; k++) {
        const xx = x + ww + 5 + k * (d * 0.44);
        const yy2 = yy - 2 - k * 8;
        poly(
          c,
          [
            [xx, yy2],
            [xx + d * 0.28, yy2 - 4],
            [xx + d * 0.28, yy2 + rh * 0.48 - 4],
            [xx, yy2 + rh * 0.48],
          ],
          '#122b3e',
        );
      }
    }
    for (let k = 0; k <= cols; k++)
      pen(
        c,
        [
          [x + k * gap, y + 2],
          [x + k * gap, y + hh],
        ],
        1,
        'rgba(181,204,217,.38)',
        0.65,
      );
    c.restore();
    // Roof access, aerial and thin printmaker hatch on the shadowed side.
    if (i === 1 || i === 2) {
      const tx = x + ww * 0.45,
        ty = y - 18;
      const pts: Point[] = [
        [tx, ty],
        [tx, ty - 19],
        [tx + 29, ty - 19],
        [tx + 29, ty],
        [tx, ty],
      ];
      c.save();
      c.globalAlpha = a;
      poly(c, pts, '#324e63');
      c.restore();
      pen(c, pts, p, '#b1c6d6', 0.9);
      pen(
        c,
        [
          [tx + 18, ty - 19],
          [tx + 18, ty - 35],
          [tx + 29, ty - 35],
        ],
        p,
        '#a0bacd',
        0.8,
      );
    }
    c.save();
    c.globalAlpha = dp * 0.36;
    for (let j = 0; j < Math.floor(hh / 7); j++)
      pen(
        c,
        [
          [x + ww + 2, y + j * 7 + 2],
          [x + ww + d - 1, y + j * 7 - 16],
        ],
        1,
        '#9ab4c7',
        0.65,
      );
    c.restore();
  });
  // Foreground, trees and the courtyard — organic pen marks instead of digital particles.
  c.save();
  c.globalAlpha = wash;
  poly(
    c,
    [
      [20, 398],
      [741, 398],
      [699, 414],
      [62, 414],
    ],
    '#304a5d',
  );
  poly(
    c,
    [
      [60, 416],
      [700, 416],
      [650, 431],
      [108, 431],
    ],
    '#203a4c',
  );
  c.restore();
  const trees = [
    [52, 398, 38],
    [199, 401, 53],
    [385, 403, 46],
    [568, 400, 49],
    [697, 398, 32],
  ];
  trees.forEach(([x, y, r], i) => {
    const p = detail,
      dx = Math.sin(time * 0.85 + i) * 1.6 * life + mx * 0.13;
    pen(
      c,
      [
        [x, y],
        [x + dx, y - r],
      ],
      p,
      '#9eb5c4',
      1.3,
    );
    const rand = seeded(800 + i);
    c.save();
    c.globalAlpha = detail;
    for (let j = 0; j < 37; j++) {
      const a = rand() * Math.PI * 2,
        rr = Math.sqrt(rand()) * r * 0.42;
      const xx = x + Math.cos(a) * rr + dx,
        yy = y - r * 0.65 + Math.sin(a) * rr;
      pen(
        c,
        [
          [xx - 3, yy + 3],
          [xx + 4, yy - 3],
        ],
        1,
        j % 4 === 0 ? '#86a7b9' : '#577b8e',
        0.8 + rand() * 0.6,
      );
    }
    c.restore();
  });
  // Living details: silhouettes walking through the courtyard, not a looping hero object.
  c.save();
  c.globalAlpha = life * 0.9;
  for (let j = 0; j < 2; j++) {
    const xx = 235 + ((time * 8 + j * 158) % 285),
      yy = 419 + j * 3;
    const step = Math.sin(time * 5 + j);
    c.fillStyle = '#b4c5cc';
    c.beginPath();
    c.arc(xx, yy - 10, 2, 0, Math.PI * 2);
    c.fill();
    pen(
      c,
      [
        [xx, yy - 8],
        [xx, yy - 2],
        [xx - 2 - step * 2, yy + 3],
      ],
      1,
      '#b4c5cc',
      1.1,
    );
    pen(
      c,
      [
        [xx, yy - 2],
        [xx + 2 + step * 2, yy + 3],
      ],
      1,
      '#b4c5cc',
      1.1,
    );
  }
  c.restore();
  // The ground becomes a soft moving reflection: horizontal printed ink, not neon.
  c.save();
  c.globalAlpha = life * 0.8;
  const rr = seeded(270);
  for (let i = 0; i < 92; i++) {
    const y = 439 + rr() * 47,
      x = 50 + rr() * 650,
      len = 3 + rr() * 35,
      drift = Math.sin(time * 0.5 + y * 0.17) * 4 + mx * 0.2;
    pen(
      c,
      [
        [x + drift, y],
        [x + len + drift, y],
      ],
      1,
      i % 8 === 0 ? '#b7b79e' : '#4e7088',
      i % 8 === 0 ? 1.15 : 0.65,
    );
  }
  c.restore();
  c.globalAlpha = 0.7;
  const texture = grain();
  if (texture) c.drawImage(texture, 0, 0);
  c.globalAlpha = 1;
  c.restore();
}
