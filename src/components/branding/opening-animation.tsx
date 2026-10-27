"use client";

import Image from "next/image";
import { useEffect, useState, type AnimationEvent } from "react";

const OPENING_DURATION_MS = 2200;

export function OpeningAnimation() {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) {
      const frame = window.requestAnimationFrame(() => setVisible(false));
      return () => window.cancelAnimationFrame(frame);
    }

    const fallback = window.setTimeout(() => setVisible(false), OPENING_DURATION_MS);
    return () => window.clearTimeout(fallback);
  }, []);

  function finish(event: AnimationEvent<HTMLDivElement>) {
    if (event.currentTarget === event.target) setVisible(false);
  }

  if (!visible) return null;

  return (
    <div className="app-opening" aria-hidden="true" onAnimationEnd={finish}>
      <div className="app-opening-glow" />
      <div className="app-opening-content">
        <div className="app-opening-mark">
          <Image
            src="/peso_logo.jpeg"
            alt=""
            width={512}
            height={512}
            sizes="(max-width: 640px) 152px, 184px"
            preload
          />
          <span className="app-opening-pulse" />
        </div>
        <div className="app-opening-copy">
          <p>e-PESO Mercedes</p>
          <span>Public Employment Service Office</span>
        </div>
        <span className="app-opening-progress" />
      </div>
    </div>
  );
}
