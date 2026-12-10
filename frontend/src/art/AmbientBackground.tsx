import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { drawAmbient } from './drawAmbient';
import { repaintArt, subscribeArt } from './motion';
import './art.css';

export function AmbientBackground() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const unsubscribe = subscribeArt(frame => drawAmbient(canvas, frame));
    const observer = new MutationObserver(repaintArt);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    // The rail enters or leaves when the router switches between login and the shell.
    const root = document.getElementById('root');
    if (root) observer.observe(root, { childList: true });
    return () => {
      observer.disconnect();
      unsubscribe();
    };
  }, []);
  return createPortal(<canvas ref={ref} className="bm-ambient" aria-hidden="true" />, document.body);
}
