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
  ctx.fillStyle = light ? '#e8edf0' : '#142432';
  ctx.fillRect(0, 0, w, h);
  if (!light) {
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = '#84a7c3';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect((time * 3 + i * w / 6) % w, h * (0.2 + i * 0.11), w * 0.3, 1);
    }
  }
  for (let i = 0; i < 90; i++) {
    const x = random() * w;
    const y = random() * h;
    const size = 1 + random() * 2;
    const phase = random() * Math.PI * 2;
    ctx.globalAlpha = light ? 0.22 : 0.35 + 0.3 * Math.sin(time * 0.7 + phase);
    ctx.fillStyle = light ? '#284e76' : '#dce4eb';
    ctx.fillRect((x + time * (light ? 2 : 0.4)) % w, y, light ? size * 3 : size, 1);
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
