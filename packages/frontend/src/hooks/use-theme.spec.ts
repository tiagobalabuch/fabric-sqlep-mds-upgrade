import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useAppTheme } from './use-theme';

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-appearance');
  document.documentElement.removeAttribute('data-palette');
  document.documentElement.classList.remove('dark');
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('app theme', () => {
  it('defaults to light even when the system prefers dark', () => {
    const matchMedia = vi.fn(() => ({ matches: true }));
    vi.stubGlobal('matchMedia', matchMedia);
    const { result } = renderHook(useAppTheme);

    expect(result.current.isDark).toBe(false);
    expect(document.documentElement).not.toHaveClass('dark');
    expect(matchMedia).not.toHaveBeenCalled();
  });

  it.each(['data-theme', 'data-appearance'])(
    'honors an explicit %s theme',
    (attribute) => {
      document.documentElement.setAttribute(attribute, 'dark');
      const { result } = renderHook(useAppTheme);
      expect(result.current.isDark).toBe(true);
      expect(document.documentElement).toHaveClass('dark');
    }
  );

  it('honors a dark class supplied before mounting', () => {
    document.documentElement.classList.add('dark');
    const { result } = renderHook(useAppTheme);
    expect(result.current.isDark).toBe(true);
  });

  it('tracks host appearance changes and returns to light when the override is removed', async () => {
    const { result } = renderHook(useAppTheme);
    await act(async () =>
      document.documentElement.setAttribute('data-appearance', 'dark')
    );
    expect(result.current.isDark).toBe(true);
    await act(async () =>
      document.documentElement.removeAttribute('data-appearance')
    );
    expect(result.current.isDark).toBe(false);
  });

  it('keeps a manual light choice when the host is dark', async () => {
    document.documentElement.setAttribute('data-appearance', 'dark');
    const { result } = renderHook(useAppTheme);
    await act(async () => result.current.toggleTheme());
    expect(result.current.isDark).toBe(false);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(document.documentElement).not.toHaveClass('dark');
    await act(async () =>
      document.documentElement.setAttribute('data-appearance', 'dark')
    );
    expect(result.current.isDark).toBe(false);
    await act(async () => result.current.toggleTheme());
    expect(result.current.isDark).toBe(true);
  });

  it('restores explicit appearance and accent choices after remounting', () => {
    const first = renderHook(useAppTheme);
    act(() => {
      first.result.current.setTheme('dark');
      first.result.current.setPalette('violet');
    });
    first.unmount();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-palette');
    document.documentElement.classList.remove('dark');
    const second = renderHook(useAppTheme);
    expect(second.result.current.isDark).toBe(true);
    expect(second.result.current.palette).toBe('violet');
    expect(document.documentElement).toHaveAttribute('data-palette', 'violet');
  });

  it('synchronizes mounted consumers without changing a host dark class on palette changes', async () => {
    document.documentElement.classList.add('dark');
    const root = renderHook(useAppTheme);
    const settings = renderHook(useAppTheme);
    await act(async () => settings.result.current.setPalette('ocean'));
    expect(root.result.current.palette).toBe('ocean');
    expect(root.result.current.isDark).toBe(true);
    expect(settings.result.current.isDark).toBe(true);
    expect(document.documentElement).toHaveClass('dark');
    await act(async () => settings.result.current.setTheme('light'));
    expect(root.result.current.appearance).toBe('light');
    expect(root.result.current.isDark).toBe(false);
    await act(async () => root.result.current.toggleTheme());
    expect(settings.result.current.appearance).toBe('dark');
    expect(settings.result.current.isDark).toBe(true);
  });

  it('follows device changes only in System mode, with explicit host appearance taking precedence', async () => {
    let prefersDark = true;
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: prefersDark,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    })));
    const { result, unmount } = renderHook(useAppTheme);
    act(() => result.current.setTheme('system'));
    expect(result.current.isDark).toBe(true);
    act(() => { prefersDark = false; listeners.forEach(listener => listener()); });
    expect(result.current.isDark).toBe(false);
    await act(async () => document.documentElement.setAttribute('data-appearance', 'dark'));
    expect(result.current.appearance).toBe('system');
    expect(result.current.isDark).toBe(true);
    await act(async () => document.documentElement.removeAttribute('data-appearance'));
    expect(result.current.isDark).toBe(false);
    act(() => result.current.setTheme('dark'));
    expect(listeners.size).toBe(0);
    expect(result.current.isDark).toBe(true);
    unmount();
    expect(listeners.size).toBe(0);
  });

  it('reports a blocked preference write without losing the current document choice', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Storage blocked', 'SecurityError'); });
    const { result } = renderHook(useAppTheme);
    act(() => result.current.setPalette('ocean'));
    expect(result.current.palette).toBe('ocean');
    expect(result.current.preferenceError).toContain('could not be saved');
    expect(warning).toHaveBeenCalled();
  });
});
