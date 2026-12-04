/**
 * Shared loader for the YouTube IFrame API. Safe to call many times: one
 * attempt is shared by every caller while it is pending, and chains any
 * existing `onYouTubeIframeAPIReady` callback. A failed attempt (script error
 * or timeout) rejects, is forgotten, and removes its dead script tag, so the
 * next call starts a fresh attempt with a fresh tag.
 */
const SRC = 'https://www.youtube.com/iframe_api';

export const YT_API_TIMEOUT_MS = 10_000;
const POLL_MS = 100;

let apiPromise: Promise<typeof YT> | null = null;

function removeDeadScripts() {
  for (const s of Array.from(document.getElementsByTagName('script'))) {
    if (s.src === SRC) s.remove();
  }
}

export function loadYouTubeApi(): Promise<typeof YT> {
  if (apiPromise) return apiPromise;

  const attempt = new Promise<typeof YT>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    let deadline: ReturnType<typeof setTimeout> | null = null;

    const previous = window.onYouTubeIframeAPIReady;
    const wrapper = () => {
      if (typeof previous === 'function') previous();
      finish();
    };

    const settle = () => {
      settled = true;
      if (timer) clearInterval(timer);
      if (deadline) clearTimeout(deadline);
      timer = null;
      deadline = null;
    };

    function finish() {
      if (settled || !window.YT?.Player) return;
      settle();
      resolve(window.YT);
    }

    const fail = (message: string) => {
      if (settled) return;
      settle();
      if (window.onYouTubeIframeAPIReady === wrapper) window.onYouTubeIframeAPIReady = previous;
      removeDeadScripts();
      reject(new Error(message));
    };

    if (window.YT?.Player) {
      finish();
      return;
    }

    window.onYouTubeIframeAPIReady = wrapper;
    timer = setInterval(finish, POLL_MS);
    deadline = setTimeout(() => fail('YouTube API timed out'), YT_API_TIMEOUT_MS);

    const hasScript = Array.from(document.getElementsByTagName('script')).some((s) => s.src === SRC);
    if (!hasScript) {
      const tag = document.createElement('script');
      tag.src = SRC;
      tag.onerror = () => fail('YouTube API failed to load');
      document.head.appendChild(tag);
    }
  });

  apiPromise = attempt;
  attempt.catch(() => {
    if (apiPromise === attempt) apiPromise = null;
  });
  return attempt;
}
