import { useEffect, useRef } from 'react';

interface KeyboardShortcutsProps {
  onTogglePlay: () => void;
  onSkipPrev: () => void;
  onSkipNext: () => void;
  onTogglePlaylist?: () => void;
  onToggleShuffle?: () => void;
  onToggleOptions?: () => void;
  onVolumeUp?: () => void;
  onVolumeDown?: () => void;
  onToggleMute?: () => void;
  onSkipNextRelease?: () => void;
  onSkipPrevRelease?: () => void;
}

export function useKeyboardShortcuts(handlers: KeyboardShortcutsProps) {
  // The listener is registered once and calls the latest handlers through
  // this ref, so a re-render of the caller never re-subscribes it.
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;

      switch (e.key) {
        case ' ':
          e.preventDefault();
          handlersRef.current.onTogglePlay();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          handlersRef.current.onSkipPrev();
          break;
        case 'ArrowRight':
          e.preventDefault();
          handlersRef.current.onSkipNext();
          break;
        case 'ArrowUp':
          e.preventDefault();
          handlersRef.current.onSkipNextRelease?.();
          break;
        case 'ArrowDown':
          e.preventDefault();
          handlersRef.current.onSkipPrevRelease?.();
          break;
        case '+':
        case '=':
          e.preventDefault();
          handlersRef.current.onVolumeUp?.();
          break;
        case '-':
          e.preventDefault();
          handlersRef.current.onVolumeDown?.();
          break;
        case 'm':
        case 'M':
          e.preventDefault();
          handlersRef.current.onToggleMute?.();
          break;
        case 'p':
        case 'P':
          e.preventDefault();
          handlersRef.current.onTogglePlaylist?.();
          break;
        case 's':
        case 'S':
          e.preventDefault();
          handlersRef.current.onToggleShuffle?.();
          break;
        case 'o':
        case 'O':
          e.preventDefault();
          handlersRef.current.onToggleOptions?.();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}
