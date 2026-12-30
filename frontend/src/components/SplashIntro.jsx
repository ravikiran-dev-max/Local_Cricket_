import React, { useEffect, useState } from 'react';
import BrandLogo from './BrandLogo';

const SESSION_KEY = 'lc_intro_seen_v1';

function shouldSkipIntro(forceShow) {
  if (forceShow) return false;
  if (typeof window === 'undefined') return true;
  // Skip during Vitest / automated headless verification unless explicitly requested
  if (import.meta.env?.MODE === 'test' || navigator.webdriver) return true;
  try {
    if (sessionStorage.getItem(SESSION_KEY) === '1') return true;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
  } catch {
    return false;
  }
  return false;
}

export default function SplashIntro({ forceShow = false, durationMs = 1750, onDone }) {
  const [visible, setVisible] = useState(() => !shouldSkipIntro(forceShow));
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (!visible) return undefined;
    try {
      sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }

    const fadeTimer = setTimeout(() => setExiting(true), Math.max(400, durationMs - 380));
    const closeTimer = setTimeout(() => {
      setVisible(false);
      if (onDone) onDone();
    }, durationMs);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(closeTimer);
    };
  }, [visible, durationMs, onDone]);

  const dismissNow = () => {
    setExiting(true);
    setTimeout(() => {
      setVisible(false);
      if (onDone) onDone();
    }, 240);
  };

  if (!visible) return null;

  return (
    <div
      className={`lc-splash-overlay ${exiting ? 'exiting' : ''}`}
      role="status"
      aria-label="Loading LOCAL CRICKET platform"
    >
      <div className="lc-splash-glow" aria-hidden="true" />
      <div className="lc-splash-inner">
        <div className="lc-splash-logo-ring">
          <div className="lc-splash-ring-spinner" aria-hidden="true" />
          <BrandLogo size={76} animated />
        </div>
        <h1 className="lc-splash-title">LOCAL CRICKET</h1>
        <p className="lc-splash-subtitle">LIVE SCORING · VERIFIED SQUADS · VIRTUAL AUCTIONS</p>
        <div className="lc-splash-loader" aria-hidden="true">
          <div className="lc-splash-loader-fill" />
        </div>
        <button type="button" className="lc-splash-skip" onClick={dismissNow}>
          Enter Arena →
        </button>
      </div>
    </div>
  );
}
