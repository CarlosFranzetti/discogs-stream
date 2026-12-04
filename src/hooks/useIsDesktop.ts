import { useEffect, useState } from 'react';

/**
 * Width at which the desktop workspace (docked playlist views, decks)
 * appears. It is the same breakpoint as Tailwind's `lg:`, which the layout's
 * CSS uses, so the two can never disagree about which layout is showing.
 * Crossing it only shows or hides the workspace: MobilePlayer keeps loaded
 * decks mounted either way, so a resize or a zoom cannot cut a mix.
 */
export const DESKTOP_MIN_WIDTH = 1024;

const QUERY = `(min-width: ${DESKTOP_MIN_WIDTH}px)`;

/** True on a viewport wide enough for the desktop workspace. Updates on resize. */
export function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches,
  );

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(QUERY);
    const onChange = () => setIsDesktop(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}
