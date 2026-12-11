import { useEffect, useRef } from 'react';
import { drawArt } from './drawArt';
import { repaintArt, subscribeArt } from './motion';
import './art.css';

export function LoginArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    let start: number | undefined;
    const unsubscribe = subscribeArt(frame => {
      start ??= frame.elapsed;
      // After the complete static print, resume with the courtyard already alive.
      if (!frame.moving) start = Math.min(start, frame.elapsed - 6500);
      drawArt(canvas, { ...frame, elapsed: frame.elapsed - start });
    });
    const themeObserver = new MutationObserver(repaintArt);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(repaintArt) : null;
    observer?.observe(canvas);
    return () => {
      observer?.disconnect();
      themeObserver.disconnect();
      unsubscribe();
    };
  }, []);
  return <canvas ref={ref} className="bm-login-art" aria-hidden="true" />;
}
