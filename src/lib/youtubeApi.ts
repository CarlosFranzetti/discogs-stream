/**
 * Shared loader for the YouTube IFrame API. Safe to call many times; the
 * promise is cached. Chains any existing `onYouTubeIframeAPIReady` callback
 * (YouTubePlayer.tsx assigns one) and polls as a fallback in case another
 * component overwrites it afterwards.
 */
let apiPromise: Promise<typeof YT> | null = null;

export function loadYouTubeApi(): Promise<typeof YT> {
  if (apiPromise) return apiPromise;

  apiPromise = new Promise<typeof YT>((resolve) => {
    let done = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const finish = () => {
      if (done || !window.YT?.Player) return;
      done = true;
      if (timer) clearInterval(timer);
      resolve(window.YT);
    };

    if (window.YT?.Player) {
      finish();
      return;
    }

    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previous === 'function') previous();
      finish();
    };

    timer = setInterval(finish, 100);

    const src = 'https://www.youtube.com/iframe_api';
    const hasScript = Array.from(document.getElementsByTagName('script')).some(
      (s) => s.src === src,
    );
    if (!hasScript) {
      const tag = document.createElement('script');
      tag.src = src;
      document.head.appendChild(tag);
    }
  });

  return apiPromise;
}
