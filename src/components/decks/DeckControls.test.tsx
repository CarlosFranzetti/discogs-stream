import { fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HoldButton } from './DeckControls';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function setup() {
  const step = vi.fn();
  const button = (track: object, disabled = false) => (
    <HoldButton label="Nudge" track={track} disabled={disabled} onStep={step}>+</HoldButton>
  );
  const view = render(button({}));
  return { ...view, step, button, control: view.getByRole('button') };
}

it.each(['Enter', ' '])('uses one timer while holding %s and stops on release', key => {
  const { control, step } = setup();
  fireEvent.keyDown(control, { key });
  fireEvent.keyDown(control, { key, repeat: true });
  fireEvent.pointerLeave(control);
  expect(step).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(240);
  expect(step).toHaveBeenCalledTimes(3);
  fireEvent.keyUp(control, { key });
  vi.advanceTimersByTime(240);
  expect(step).toHaveBeenCalledTimes(3);
});

it('ignores repeat after track replacement and focus loss until a fresh press', () => {
  const { control, step, button, rerender } = setup();
  const key = 'Enter';
  fireEvent.keyDown(control, { key });
  rerender(button({}));
  fireEvent.keyDown(control, { key, repeat: true });
  vi.advanceTimersByTime(240);
  expect(step).toHaveBeenCalledOnce();
  fireEvent.keyUp(control, { key });
  fireEvent.keyDown(control, { key });
  fireEvent.blur(control);
  fireEvent.keyDown(control, { key, repeat: true });
  vi.advanceTimersByTime(240);
  expect(step).toHaveBeenCalledTimes(2);
});

it('supports click-only activation without doubling pointer clicks', () => {
  const { control, step } = setup();
  fireEvent.click(control, { detail: 0 });
  expect(step).toHaveBeenCalledOnce();
  fireEvent.click(control, { detail: 1 });
  expect(step).toHaveBeenCalledOnce();
});
