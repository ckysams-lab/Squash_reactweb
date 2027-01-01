// src/components/CountUpNumber.jsx — React Bits 風格零依賴數字平滑滾動元件（自動尊重 prefers-reduced-motion）
import React, { useEffect, useState } from 'react';

export default function CountUpNumber({ value = 0, duration = 650, className = '' }) {
  const target = Number.isFinite(Number(value)) ? Math.round(Number(value)) : 0;
  const [displayValue, setDisplayValue] = useState(target);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || duration <= 0) {
      setDisplayValue(target);
      return undefined;
    }

    let frameId = 0;
    const startTime = performance.now();
    const startValue = Math.max(0, Math.round(target * 0.45));

    const tick = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(startValue + (target - startValue) * eased));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [target, duration]);

  return <span className={`tabular-nums ${className}`}>{displayValue}</span>;
}
