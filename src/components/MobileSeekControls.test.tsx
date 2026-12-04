import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, act } from '@testing-library/react';
import { MobileTimeline } from './MobileTimeline';
import { MobileTransportControls } from './MobileTransportControls';

describe('MobileTimeline drag', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0, right: 100, width: 100, top: 0, bottom: 26, height: 26, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
  });
  afterEach(() => vi.restoreAllMocks());

  const area = (c: HTMLElement) => c.querySelector('.cursor-pointer') as HTMLElement;

  it('seeks once on release, not on every move', () => {
    const onSeek = vi.fn();
    const { container } = render(<MobileTimeline currentTime={0} duration={200} onSeek={onSeek} />);
    fireEvent.mouseDown(area(container), { clientX: 10 });
    fireEvent.mouseMove(document, { clientX: 30 });
    fireEvent.mouseMove(document, { clientX: 50 });
    expect(onSeek).not.toHaveBeenCalled();
    fireEvent.mouseUp(document);
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(100);
    fireEvent.mouseMove(document, { clientX: 90 });
    fireEvent.mouseUp(document);
    expect(onSeek).toHaveBeenCalledTimes(1);
  });

  it('abandons a touch drag on touchcancel without seeking', () => {
    const onSeek = vi.fn();
    const { container } = render(<MobileTimeline currentTime={0} duration={200} onSeek={onSeek} />);
    fireEvent.touchStart(area(container), { touches: [{ clientX: 20 }] });
    fireEvent.touchMove(document, { touches: [{ clientX: 60 }] });
    fireEvent.touchCancel(document);
    fireEvent.touchEnd(document);
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('removes its document listeners on unmount mid-drag', () => {
    const onSeek = vi.fn();
    const { container, unmount } = render(<MobileTimeline currentTime={0} duration={200} onSeek={onSeek} />);
    fireEvent.mouseDown(area(container), { clientX: 10 });
    unmount();
    fireEvent.mouseUp(document);
    expect(onSeek).not.toHaveBeenCalled();
  });
});

describe('MobileTransportControls hold-to-scan', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // The Radix volume slider measures itself; jsdom has no ResizeObserver.
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const props = () => ({
    isPlaying: true, isLiked: false, isDisliked: false,
    onTogglePlay: vi.fn(), onPrevious: vi.fn(), onNext: vi.fn(),
    onSkipBackward: vi.fn(), onSkipForward: vi.fn(), onLike: vi.fn(), onDislike: vi.fn(),
  });

  it('calls the latest skip prop on each tick and stops on release', () => {
    const p1 = props();
    const { getByLabelText, rerender } = render(<MobileTransportControls {...p1} />);
    fireEvent.pointerDown(getByLabelText('Fast forward'));
    expect(p1.onSkipForward).toHaveBeenCalledWith(5);
    const p2 = props();
    rerender(<MobileTransportControls {...p2} />);
    act(() => { vi.advanceTimersByTime(300 + 300); });
    expect(p1.onSkipForward).toHaveBeenCalledTimes(1);
    expect(p2.onSkipForward.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(p2.onSkipForward.mock.calls.every(c => c[0] === 1)).toBe(true);
    fireEvent.pointerUp(getByLabelText('Fast forward'));
    const n = p2.onSkipForward.mock.calls.length;
    act(() => { vi.advanceTimersByTime(1000); });
    expect(p2.onSkipForward.mock.calls.length).toBe(n);
  });

  it.each(['pointerLeave', 'pointerCancel'] as const)('stops on %s and on unmount', (evt) => {
    const p = props();
    const { getByLabelText, unmount } = render(<MobileTransportControls {...p} />);
    fireEvent.pointerDown(getByLabelText('Rewind'));
    act(() => { vi.advanceTimersByTime(500); });
    fireEvent[evt](getByLabelText('Rewind'));
    const n = p.onSkipBackward.mock.calls.length;
    act(() => { vi.advanceTimersByTime(1000); });
    expect(p.onSkipBackward.mock.calls.length).toBe(n);

    fireEvent.pointerDown(getByLabelText('Rewind'));
    act(() => { vi.advanceTimersByTime(500); });
    unmount();
    const m = p.onSkipBackward.mock.calls.length;
    act(() => { vi.advanceTimersByTime(1000); });
    expect(p.onSkipBackward.mock.calls.length).toBe(m);
  });
});
