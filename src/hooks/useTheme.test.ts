import { afterEach, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { restoreTheme, useTheme } from './useTheme';

const root = document.documentElement;
const original = root.className;

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem('app_theme');
  root.className = original;
});

it.each([
  ['theme-midnight', 'theme-midnight'],
  ['theme-vintage', 'theme-neon-orange'],
  ['theme-neon-yellow', 'theme-cyberpunk'],
])('restores %s before Settings mounts', (stored, expected) => {
  root.className = 'dark theme-vintage';
  localStorage.setItem('app_theme', stored);
  restoreTheme();
  expect(root.className).toBe('dark ' + expected);
});

it('rejects unknown classes and clears previous theme colors', () => {
  root.className = 'dark theme-midnight';
  localStorage.setItem('app_theme', 'other-class');
  restoreTheme();
  expect(root.className).toBe('dark');
});

it('survives blocked storage and still changes colors', () => {
  const denied = () => { throw new Error('storage disabled'); };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
  restoreTheme();
  const { result, unmount } = renderHook(() => useTheme());
  expect(result.current.theme).toBe('dark');
  act(() => result.current.setTheme('theme-midnight'));
  expect(root.classList.contains('theme-midnight')).toBe(true);
  unmount();
});
