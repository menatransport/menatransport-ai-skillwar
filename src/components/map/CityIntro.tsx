"use client";

import { useState } from "react";
import type { PaddingOptions } from "maplibre-gl";

/**
 * One-shot city title over the map on first load. Decorative only (aria-hidden, no pointer events);
 * unmounts when its exit animation ends. Static facts: 50 districts, 1,569 sq km.
 * `padding` is the same panel padding the map uses, so the title sits on Bangkok's on-screen centre.
 */
export function CityIntro({ padding }: { padding: PaddingOptions }) {
  const [done, setDone] = useState(false);
  if (done) return null;
  return (
    <div
      aria-hidden="true"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) setDone(true);
      }}
      className="city-intro pointer-events-none absolute inset-0 z-[5]"
    >
      <div className="city-intro-veil absolute inset-0" />
      <div
        className="absolute flex items-center justify-center transition-[inset] duration-300"
        style={{ top: padding.top ?? 0, right: padding.right ?? 0, bottom: padding.bottom ?? 0, left: padding.left ?? 0 }}
      >
        <div className="city-intro-glow absolute size-[38rem] max-w-full rounded-full" />
        <div className="relative flex flex-col items-center gap-3 px-4 text-center">
          <span className="city-intro-eyebrow font-mono text-[0.72rem] font-semibold uppercase tracking-[0.42em] text-[rgb(30_58_95/0.7)]">
            Bangkok Metropolis
          </span>
          <span className="city-intro-title text-[clamp(2.6rem,6.5vw,4.6rem)] font-bold leading-[1.15] text-[#14284A]">
            กรุงเทพมหานคร
          </span>
          <span className="city-intro-rule h-px w-40" />
          <span className="city-intro-sub text-[0.85rem] font-medium tracking-[0.08em] text-ink-3">
            50 เขต · 1,569 ตร.กม.
          </span>
        </div>
      </div>
    </div>
  );
}
