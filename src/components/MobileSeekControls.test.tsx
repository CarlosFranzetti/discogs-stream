import { skipDirect } from './directSkip';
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

  function setup() {
    const onSeek = vi.fn();
    const timeline = (trackId: string) => (
      <MobileTimeline currentTime={0} duration={200} trackId={trackId} onSeek={onSeek} />
    );
    const view = render(timeline('A'));
    const area = view.container.querySelector('.cursor-pointer') as HTMLElement;
    area.setPointerCapture = vi.fn();
    const send = (type: string, clientX: number, pointerId = 1, button = 0) => {
      const event = new MouseEvent(type, { bubbles: true, clientX, button });
      fireEvent(area, Object.assign(event, { pointerId, isPrimary: pointerId === 1, pointerType: 'touch' }));
    };
    return { area, send, onSeek, change: () => view.rerender(timeline('B')), unmount: view.unmount };
  }

  it('captures the drag and seeks once at release despite compatibility mouse events', () => {
    const { area, send, onSeek } = setup();
    expect(area.classList.contains('touch-none')).toBe(true);
    send('pointerdown', 10);
    expect(area.setPointerCapture).toHaveBeenCalledWith(1);
    send('pointermove', 30);
    send('pointermove', 40);
    expect(onSeek).not.toHaveBeenCalled();
    send('pointerup', 50);
    fireEvent.mouseDown(area, { clientX: 50 });
    fireEvent.mouseUp(area, { clientX: 50 });
    fireEvent.click(area);
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(100);
  });

  it('ignores secondary input and clamps an outside release', () => {
    const { send, onSeek } = setup();
    send('pointerdown', 10, 1, 2);
    send('pointerup', 10, 1, 2);
    send('pointerdown', 20, 2);
    send('pointerup', 20, 2);
    send('pointerdown', 30);
    send('pointerdown', 90, 2);
    send('pointerup', 90, 2);
    send('pointercancel', 90, 2);
    expect(onSeek).not.toHaveBeenCalled();
    send('pointerup', 120);
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(200);
  });

  it.each(['pointercancel', 'lostpointercapture', 'blur', 'track change', 'unmount'])(
    'abandons a drag on %s', reason => {
      const { send, change, unmount, onSeek } = setup();
      send('pointerdown', 10);
      send('pointermove', 30);
      if (reason === 'blur') fireEvent.blur(window);
      else if (reason === 'track change') change();
      else if (reason === 'unmount') unmount();
      else send(reason, 30);
      send('pointerup', 60);
      expect(onSeek).not.toHaveBeenCalled();
    },
  );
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

  it.each(['Rewind', 'Fast forward'])('steps once per pointer or keyboard activation of %s', label => {
    const p = props();
    const { getByRole } = render(<MobileTransportControls {...p} />);
    const button = getByRole('button', { name: label });
    const step = label === 'Rewind' ? p.onSkipBackward : p.onSkipForward;
    fireEvent.pointerDown(button);
    fireEvent.pointerUp(button);
    fireEvent.click(button, { detail: 1 });
    expect(step.mock.calls).toEqual([[5]]);
    fireEvent.click(button, { detail: 0 });
    act(() => { vi.advanceTimersByTime(600); });
    expect(step.mock.calls).toEqual([[5], [5]]);
    expect(getByRole('slider', { name: 'Volume' })).toBeTruthy();
  });

  it.each(['track', 'engine', 'blur', 'capture'] as const)('ends a scan on %s change', reason => {
    const p = props();
    const { getByLabelText, rerender } = render(<MobileTransportControls {...p} trackId="a" direct />);
    const button = getByLabelText('Fast forward');
    fireEvent.pointerDown(button);
    act(() => { vi.advanceTimersByTime(500); });
    expect(p.onSkipForward).toHaveBeenCalledWith(1);
    if (reason === 'track') rerender(<MobileTransportControls {...p} trackId="b" direct />);
    if (reason === 'engine') rerender(<MobileTransportControls {...p} trackId="a" direct={false} />);
    if (reason === 'blur') window.dispatchEvent(new Event('blur'));
    if (reason === 'capture') fireEvent.lostPointerCapture(button);
    const count = p.onSkipForward.mock.calls.length;
    act(() => { vi.advanceTimersByTime(500); });
    expect(p.onSkipForward).toHaveBeenCalledTimes(count);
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

describe('direct audio scan', () => {
  it('reads each live position and bounds both directions to the media', () => {
    let position = 7;
    const player = { getCurrentTime: () => position, getDuration: () => 13,
      seekTo: (time: number) => { position = time; } };
    const setTime = vi.fn();
    for (const delta of [5, 1, 1, -5, -10]) skipDirect(player, delta, setTime);
    expect(setTime.mock.calls).toEqual([[12], [13], [13], [8], [0]]);
  });

  it('leaves the clock alone during handoff or missing metadata', () => {
    const setTime = vi.fn();
    const seekTo = vi.fn();
    skipDirect(null, 5, setTime);
    skipDirect({ getCurrentTime: () => 4, getDuration: () => NaN, seekTo }, 5, setTime);
    expect(seekTo).not.toHaveBeenCalled();
    expect(setTime).not.toHaveBeenCalled();
  });
});
