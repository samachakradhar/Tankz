// Mobile Fullscreen + Automatic Landscape Lock helper.
// Note: Mobile browsers only allow screen.orientation.lock('landscape') inside
// an active user-gesture fullscreen session (Android Chrome) or an installed PWA.
// On Android Chrome, this physically rotates the screen to landscape even when
// the phone's OS Auto-Rotate setting is turned OFF, and hides Chrome's URL bar!

export function isCoarseMobile() {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')
    );
  } catch {
    return false;
  }
}

export function isIOSDevice() {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isFullscreenActive() {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.msFullscreenElement
  );
}

export function canRequestFullscreen() {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement;
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen);
}

export function canLockOrientation() {
  if (typeof screen === 'undefined') return false;
  return Boolean(screen.orientation && typeof screen.orientation.lock === 'function');
}

export async function enterLandscapeFullscreen() {
  if (typeof document === 'undefined') return { fullscreen: false, locked: false };
  let fullscreen = isFullscreenActive();
  let locked = false;

  if (!fullscreen) {
    const el = document.documentElement;
    try {
      if (el.requestFullscreen) {
        try {
          await el.requestFullscreen({ navigationUI: 'hide' });
        } catch {
          await el.requestFullscreen();
        }
        fullscreen = isFullscreenActive();
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
        fullscreen = true;
      } else if (el.msRequestFullscreen) {
        el.msRequestFullscreen();
        fullscreen = true;
      }
    } catch {
      fullscreen = isFullscreenActive();
    }
  }

  if (canLockOrientation()) {
    try {
      await screen.orientation.lock('landscape');
      locked = true;
    } catch {
      try {
        await screen.orientation.lock('landscape-primary');
        locked = true;
      } catch {
        locked = false;
      }
    }
  }

  return { fullscreen, locked };
}

export async function exitFullscreenMode() {
  if (typeof document === 'undefined') return;
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    }
  } catch {
    // Ignore exit errors
  }
}

export function subscribeFullscreen(onChange) {
  if (typeof document === 'undefined') return () => {};
  const notify = () => onChange(isFullscreenActive());
  document.addEventListener('fullscreenchange', notify);
  document.addEventListener('webkitfullscreenchange', notify);
  return () => {
    document.removeEventListener('fullscreenchange', notify);
    document.removeEventListener('webkitfullscreenchange', notify);
  };
}
