'use client';
import { useEffect } from 'react';
/** Telefonda sekme çubuğu yana kayar; açık sekmeyi görünür alana getirir. */
export default function TabScroll() {
  useEffect(() => { const el = document.querySelector('.tabs a.on') as HTMLElement | null; const bar = el?.parentElement; if (el && bar) bar.scrollLeft = el.offsetLeft - (bar.clientWidth - el.clientWidth) / 2; });
  return null;
}
