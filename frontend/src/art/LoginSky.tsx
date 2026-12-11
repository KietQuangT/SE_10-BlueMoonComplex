import { useEffect, useRef } from 'react';
import { fit, seeded } from './canvas';
import { repaintArt, subscribeArt, type ArtFrame } from './motion';
import './art.css';

export function drawLoginSky(canvas: HTMLCanvasElement, { elapsed, moving }: ArtFrame) {
  const fitted = fit(canvas);
  if (!fitted) return;
  const { ctx, w, h } = fitted;
  const light = document.documentElement.dataset.theme === 'light';
  const time = moving ? elapsed / 1000 : 0;
  const random = seeded(412);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = light ? '#f8fafb' : '#101419';
  ctx.fillRect(0, 0, w, h);

  // A soft moon wash and drifting cloud bands stay subdued behind the form.
  const moonX = w * (0.78 + 0.08 * Math.sin(time / 25));
  const moonY = h * (0.18 + 0.04 * Math.cos(time / 29));
  const glow = ctx.createRadialGradient(moonX, moonY, 0, moonX, moonY, Math.max(w, h) * 0.45);
  glow.addColorStop(0, light ? 'rgba(40,78,118,.13)' : 'rgba(132,167,195,.23)');
  glow.addColorStop(1, light ? 'rgba(40,78,118,0)' : 'rgba(132,167,195,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 12; i++) {
    const x = (i * w / 12 + time * (3 + i % 3)) % w;
    const y = h * (0.08 + i * 0.075);
    const length = w * (0.22 + (i % 3) * 0.06);
    ctx.globalAlpha = light ? 0.055 : 0.08;
    ctx.fillStyle = light ? '#284e76' : '#84a7c3';
    // Draw a wrapped copy so the band never jumps at the edge.
    ctx.fillRect(x, y, length, 2 + i % 3);
    ctx.fillRect(x - w, y, length, 2 + i % 3);
  }

  for (let i = 0; i < 160; i++) {
    const x = random() * w;
    const y = random() * h;
    const size = 1 + random() * 2.8;
    const phase = random() * Math.PI * 2;
    const quiet = x > w * 0.18 && x < w * 0.82 ? 0.35 : 1;
    ctx.globalAlpha = quiet * (light ? 0.12 + 0.06 * Math.sin(time + phase) : 0.12 + 0.10 * Math.sin(time + phase));
    ctx.fillStyle = light ? '#284e76' : '#dce4eb';
    ctx.fillRect((x + time * (light ? 2 : 0.4)) % w, y, light ? size * 2 : size, size);
  }

  // Brief meteors stay near the top edge, away from form text.
  const meteor = (time % 12) / 1.5;
  if (meteor < 1) {
    ctx.globalAlpha = (light ? 0.16 : 0.22) * Math.sin(meteor * Math.PI);
    ctx.strokeStyle = light ? '#284e76' : '#dce4eb';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * (0.2 + meteor * 0.6), h * (0.05 + meteor * 0.09));
    ctx.lineTo(w * (0.2 + meteor * 0.6) - 45, h * (0.05 + meteor * 0.09) - 15);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export function LoginSky() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const unsubscribe = subscribeArt(frame => drawLoginSky(canvas, frame));
    const theme = new MutationObserver(repaintArt);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(repaintArt) : null;
    resize?.observe(canvas);
    return () => {
      theme.disconnect();
      resize?.disconnect();
      unsubscribe();
    };
  }, []);
  return <canvas ref={ref} className="bm-login-sky" aria-hidden="true" />;
}
