'use client';

import { useEffect, useState } from 'react';

/**
 * TEMPORARY diagnostic, never to be merged. Opt-in with `?debug=viewport`.
 *
 * Prints the viewport readings an in-app browser (Telegram, Instagram) reports while its top bar
 * collapses, so we can tell whether the page can see the shift that leaves the sticky mobile header
 * floating below the top edge. A red line is pinned with `position: fixed; top: 0` as a reference:
 * if it floats with the header, the whole layout viewport is offset, not just sticky elements.
 */
type Reading = Record<string, string | number>;

const HEADER_SELECTOR = '[class*="z-(--z-mobile-menu)"]';

function read(safeTopProbe: HTMLElement | null, extremes: Reading): Reading {
  const vv = window.visualViewport;
  const header = document.querySelector(HEADER_SELECTOR);
  const headerTop = header ? Math.round(header.getBoundingClientRect().top * 10) / 10 : 'none';
  const top = document.elementFromPoint(window.innerWidth / 2, 2);
  const vvTop = vv ? Math.round(vv.offsetTop * 10) / 10 : 'n/a';
  if (typeof vvTop === 'number') {
    extremes.vvTopMin = Math.min(Number(extremes.vvTopMin ?? vvTop), vvTop);
    extremes.vvTopMax = Math.max(Number(extremes.vvTopMax ?? vvTop), vvTop);
  }
  if (typeof headerTop === 'number') {
    extremes.hdrTopMin = Math.min(Number(extremes.hdrTopMin ?? headerTop), headerTop);
    extremes.hdrTopMax = Math.max(Number(extremes.hdrTopMax ?? headerTop), headerTop);
  }
  if (vv) {
    extremes.vvHMin = Math.min(Number(extremes.vvHMin ?? vv.height), Math.round(vv.height));
    extremes.vvHMax = Math.max(Number(extremes.vvHMax ?? vv.height), Math.round(vv.height));
  }
  extremes.innerHMin = Math.min(Number(extremes.innerHMin ?? window.innerHeight), window.innerHeight);
  extremes.innerHMax = Math.max(Number(extremes.innerHMax ?? window.innerHeight), window.innerHeight);
  return {
    scrollY: Math.round(window.scrollY),
    innerH: window.innerHeight,
    innerW: window.innerWidth,
    clientH: document.documentElement.clientHeight,
    'vv.offsetTop': vvTop,
    'vv.height': vv ? Math.round(vv.height * 10) / 10 : 'n/a',
    'vv.pageTop': vv ? Math.round(vv.pageTop) : 'n/a',
    'vv.scale': vv ? Math.round(vv.scale * 100) / 100 : 'n/a',
    screenH: window.screen.height,
    safeTop: safeTopProbe ? getComputedStyle(safeTopProbe).paddingTop : 'n/a',
    headerTop,
    atTop: top ? `${top.tagName.toLowerCase()}.${String(top.className).slice(0, 24)}` : 'none',
    ...extremes,
  };
}

export function ViewportProbe() {
  const [enabled, setEnabled] = useState(false);
  const [reading, setReading] = useState<Reading>({});
  const [ua, setUa] = useState('');

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('debug') !== 'viewport') return;
    setEnabled(true);
    setUa(navigator.userAgent);
    const extremes: Reading = {};
    let frame = 0;
    const tick = () => {
      setReading(read(document.getElementById('viewport-probe-safe-top'), extremes));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  if (!enabled) return null;

  return (
    <>
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          height: 3,
          background: 'red',
          zIndex: 2147483647,
          pointerEvents: 'none',
        }}
      />
      <div
        id="viewport-probe-safe-top"
        aria-hidden="true"
        style={{ position: 'fixed', top: 0, width: 0, height: 0, paddingTop: 'env(safe-area-inset-top)' }}
      />
      <pre
        data-testid="viewport-probe"
        style={{
          position: 'fixed',
          top: '30%',
          left: 8,
          right: 8,
          zIndex: 2147483647,
          pointerEvents: 'none',
          margin: 0,
          padding: 8,
          background: 'rgba(0,0,0,0.85)',
          color: 'lime',
          font: '11px/1.35 ui-monospace, monospace',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-all',
        }}
      >
        {Object.entries(reading)
          .map(([key, value]) => `${key}: ${value}`)
          .join('\n')}
        {`\nua: ${ua}`}
      </pre>
    </>
  );
}
