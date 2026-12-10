//-----------------------------------------------------------------------
// <copyright company="Microsoft Corporation">
//        Copyright (c) Microsoft Corporation.  All rights reserved.
//        Licensed under the MIT license. See LICENSE file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

import { useState, useEffect } from 'react';

export type Appearance = 'light' | 'dark' | 'system';
export type AccentPalette = 'emerald' | 'ocean' | 'violet';
const appearances: readonly Appearance[] = ['light', 'dark', 'system'];
const palettes: readonly AccentPalette[] = ['emerald', 'ocean', 'violet'];
const themeKey = 'md-synclens-theme';
const paletteKey = 'md-synclens-palette';

function storedChoice<T extends string>(key: string, choices: readonly T[]): T | undefined {
  try {
    const value = localStorage.getItem(key);
    const choice = choices.find(choice => choice === value);
    if (value !== null && !choice) console.warn('An invalid appearance preference was ignored.');
    return choice;
  } catch {
    console.warn('Appearance preferences could not be read. Using the current document appearance.');
    return undefined;
  }
}

function saveChoice(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
    return '';
  } catch {
    const error = 'Appearance preferences could not be saved. Changes apply to this page only.';
    console.warn(error);
    return error;
  }
}

function explicitTheme(): boolean | undefined {
  for (const attribute of ['data-theme', 'data-appearance']) {
    const value = document.documentElement.getAttribute(attribute);
    if (value === 'dark') return true;
    if (value === 'light') return false;
  }
  return undefined;
}

function resolveTheme(choice: Appearance | undefined) {
  if (choice === 'light' || choice === 'dark') return choice === 'dark';
  if (choice === 'system') {
    const host = document.documentElement.getAttribute('data-appearance');
    return host === 'dark' ? true : host === 'light' ? false : window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return explicitTheme() ?? false;
}

/**
 * Defaults to light unless the app or host explicitly chooses a theme.
 * A saved choice overrides host appearance; System follows the host, then the OS.
 */
export function useAppTheme() {
  const [initial] = useState(() => ({
    appearance: storedChoice(themeKey, appearances)
      ?? appearances.find(choice => choice === document.documentElement.getAttribute('data-theme')),
    palette: storedChoice(paletteKey, palettes)
      ?? palettes.find(choice => choice === document.documentElement.getAttribute('data-palette')) ?? 'emerald',
  }));
  const [appearance, setAppearance] = useState(initial.appearance);
  const [palette, setPaletteState] = useState(initial.palette);
  const [preferenceError, setPreferenceError] = useState('');
  const [isDark, setIsDark] = useState(
    () => initial.appearance ? resolveTheme(initial.appearance) : explicitTheme() ?? document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    if (initial.appearance) document.documentElement.setAttribute('data-theme', initial.appearance);
    document.documentElement.setAttribute('data-palette', initial.palette);
  }, [initial]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    const observer = new MutationObserver(changes => {
      if (changes.some(change => change.attributeName !== 'data-palette')) {
        const choice = appearances.find(choice => choice === document.documentElement.getAttribute('data-theme'));
        setAppearance(choice);
        setIsDark(resolveTheme(choice));
      }
      if (changes.some(change => change.attributeName === 'data-palette')) {
        setPaletteState(palettes.find(choice => choice === document.documentElement.getAttribute('data-palette')) ?? 'emerald');
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-appearance', 'data-palette'],
    });

    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (appearance !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setIsDark(resolveTheme('system'));
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [appearance]);

  const setTheme = (choice: Appearance) => {
    document.documentElement.setAttribute('data-theme', choice);
    setAppearance(choice);
    setIsDark(resolveTheme(choice));
    setPreferenceError(saveChoice(themeKey, choice));
  };
  const setPalette = (choice: AccentPalette) => {
    document.documentElement.setAttribute('data-palette', choice);
    setPaletteState(choice);
    setPreferenceError(saveChoice(paletteKey, choice));
  };

  return { isDark, toggleTheme: () => setTheme(isDark ? 'light' : 'dark'),
    appearance: appearance ?? (isDark ? 'dark' : 'light'), setTheme, palette, setPalette, preferenceError };
}
