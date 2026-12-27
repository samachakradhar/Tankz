import { MISSILES, TANKS } from '../data/gameData';

// Keep decoded Image references alive so Chromium does not evict bitmaps before render.
const preloadedImages = new Map();
let missilesPreloaded = false;
let tankersPreloaded = false;

export function preloadImage(src, priority = 'low') {
  if (!src || typeof Image === 'undefined') return null;
  const existing = preloadedImages.get(src);
  if (existing) return existing;

  const img = new Image();
  img.decoding = 'async';
  if ('fetchPriority' in img) {
    try {
      img.fetchPriority = priority;
    } catch {
      // Ignore browsers rejecting fetchPriority assignment
    }
  }
  img.src = src;
  if (typeof img.decode === 'function') {
    img.decode().catch(() => {
      // Ignore decode failures for aborted or fallback sprites
    });
  }
  preloadedImages.set(src, img);
  return img;
}

export function preloadTankersAssets(selectedTankId) {
  if (tankersPreloaded) {
    // Still ensure the currently selected tank stays prioritized if called later
    const sel = TANKS.find((t) => t.id === selectedTankId);
    if (sel) {
      preloadImage(sel.image, 'high');
      preloadImage(sel.bgImage, 'high');
    }
    return;
  }
  tankersPreloaded = true;

  const selected = TANKS.find((t) => t.id === selectedTankId);
  if (selected) {
    preloadImage(selected.image, 'high');
    preloadImage(selected.bgImage, 'high');
  }
  for (const t of TANKS) {
    const prio = t.id === selectedTankId ? 'high' : 'low';
    preloadImage(t.image, prio);
    preloadImage(t.bgImage, prio);
  }
}

export function preloadMissilesAssets() {
  if (missilesPreloaded) return;
  missilesPreloaded = true;

  preloadImage('/assets/lobby-hangar.webp', 'high');
  MISSILES.forEach((m, idx) => {
    const prio = idx < 6 ? 'high' : 'low';
    if (m.cardArt) preloadImage(m.cardArt, prio);
    if (m.image) preloadImage(m.image, 'low');
  });
}
