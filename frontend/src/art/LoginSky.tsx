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
  ctx.fillStyle = light ? '#f8fafb' : '#142432';
  ctx.fillRect(0, 0, w, h);

  // Clouds wrap at both edges, so their drift has no visible reset.
  for (let i = 0; i < 4; i++) {
    const x = (w * (0.15 + i * 0.28) + time * (3 + i)) % w;
    const y = h * (0.12 + i * 0.24);
    const radius = Math.max(w * 0.3, 90);
    for (const offset of [-w, 0, w]) {
      ctx.save();
      ctx.translate(x + offset, y);
      ctx.scale(1, 0.33);
      const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      cloud.addColorStop(0, light ? 'rgba(95,131,168,.16)' : 'rgba(132,167,195,.15)');
      cloud.addColorStop(1, light ? 'rgba(95,131,168,0)' : 'rgba(132,167,195,0)');
      ctx.fillStyle = cloud;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const moonX = w * (0.82 + 0.06 * Math.sin(time / 25));
  const moonY = h * (0.14 + 0.035 * Math.cos(time / 29));
  const glow = ctx.createRadialGradient(moonX, moonY, 0, moonX, moonY, Math.max(w, h) * 0.35);
  glow.addColorStop(0, light ? 'rgba(95,131,168,.12)' : 'rgba(132,167,195,.18)');
  glow.addColorStop(1, light ? 'rgba(95,131,168,0)' : 'rgba(132,167,195,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 120; i++) {
    const x = random() * w;
    const y = random() * h;
    const radius = 0.6 + random() * 1.8;
    const phase = random() * Math.PI * 2;
    const quiet = x > w * 0.12 && x < w * 0.88 ? 0.3 : 1;
    const twinkle = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 1.5 + phase));
    ctx.globalAlpha = quiet * twinkle * (light ? 0.62 : 0.85);
    ctx.fillStyle = light ? '#284e76' : '#dce4eb';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    if (i < 10) {
      const halo = ctx.createRadialGradient(x, y, 0, x, y, 10);
      halo.addColorStop(0, light ? 'rgba(40,78,118,.45)' : 'rgba(220,228,235,.55)');
      halo.addColorStop(1, light ? 'rgba(40,78,118,0)' : 'rgba(220,228,235,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = light ? '#284e76' : '#dce4eb';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x - 6, y);
      ctx.lineTo(x + 6, y);
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x, y + 6);
      ctx.stroke();
    }
  }

  // Two staggered tracks create occasional simultaneous meteors outside the form.
  if (moving) for (let i = 0; i < 2; i++) {
    const cycle = (time + i * 2.7) % (i ? 8 : 3.5);
    if (cycle >= 1.2) continue;
    const progress = cycle / 1.2;
    const x = w * (0.15 + progress * 0.7);
    const y = h * (i ? 0.9 : 0.08) + progress * 25;
    const length = i ? 110 : 150;
    const tail = ctx.createLinearGradient(x - length, y - length * 0.32, x, y);
    tail.addColorStop(0, light ? 'rgba(40,78,118,0)' : 'rgba(220,228,235,0)');
    tail.addColorStop(1, light ? 'rgba(40,78,118,.7)' : 'rgba(220,228,235,.9)');
    ctx.globalAlpha = Math.sin(progress * Math.PI);
    ctx.strokeStyle = tail;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - length, y - length * 0.32);
    ctx.lineTo(x, y);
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
