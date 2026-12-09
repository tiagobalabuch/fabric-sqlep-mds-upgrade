import { useId } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Moon, Palette, Sun } from 'lucide-react';
import { useAppTheme, type AccentPalette, type Appearance } from '@/hooks/use-theme';

const trigger = 'inline-flex min-h-control min-w-control items-center justify-center rounded-lg px-200 text-rail-muted hover:bg-rail-active hover:text-rail-foreground focus-visible:outline-rail-accent';
const option = 'flex min-h-control cursor-pointer items-center gap-200 rounded-lg border border-input px-300 py-200 text-200 has-checked:border-primary has-checked:bg-accent has-focus-visible:outline-2 has-focus-visible:outline-ring';
const modes: { value: Appearance; label: string }[] = [
  { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'System' },
];
const palettes: { value: AccentPalette; label: string }[] = [
  { value: 'emerald', label: 'Emerald' }, { value: 'ocean', label: 'Ocean' }, { value: 'violet', label: 'Violet' },
];

export function AppearanceSettings() {
  const id = useId();
  const { isDark, toggleTheme, appearance, setTheme, palette, setPalette, preferenceError } = useAppTheme();
  return <div className="flex items-center gap-100">
    <button className={trigger} aria-label="Toggle color theme" onClick={toggleTheme}>
      {isDark ? <Sun aria-hidden="true" className="icon-size-200" /> : <Moon aria-hidden="true" className="icon-size-200" />}
    </button>
    <Popover.Root>
      <Popover.Trigger className={trigger} aria-label="Appearance settings" title="Appearance settings">
        <Palette aria-hidden="true" className="icon-size-300" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content aria-label="Appearance settings" align="end" collisionPadding={16} sideOffset={4}
          className="filter-popover space-y-400 overflow-y-auto rounded-xl border border-input bg-popover bg-popover-sheen p-400 text-popover-foreground shadow-elevated">
          <h2 className="font-heading text-400 font-semibold">Appearance</h2>
          <fieldset className="space-y-200">
            <legend className="mb-200 text-200 font-semibold">Color mode</legend>
            <div className="grid grid-cols-3 gap-200">
              {modes.map(mode => <label key={mode.value} className={`${option} flex-col justify-center`}>
                <input type="radio" name={`${id}-mode`} value={mode.value} checked={appearance === mode.value} onChange={() => setTheme(mode.value)} />
                {mode.label}
              </label>)}
            </div>
          </fieldset>
          <fieldset className="space-y-200">
            <legend className="mb-200 text-200 font-semibold">Accent palette</legend>
            {palettes.map(item => <label key={item.value} className={option}>
              <input type="radio" name={`${id}-palette`} value={item.value} checked={palette === item.value} onChange={() => setPalette(item.value)} />
              <span aria-hidden="true" data-palette={item.value} className="palette-swatch icon-size-200 rounded-md" />
              {item.label}
            </label>)}
          </fieldset>
          <p className="text-200 text-muted-foreground">Preferences are local to this browser. System follows host appearance when provided, otherwise your device. Status colors keep their meaning.</p>
          {preferenceError && <p role="alert" className="text-200 text-warning">{preferenceError}</p>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  </div>;
}
