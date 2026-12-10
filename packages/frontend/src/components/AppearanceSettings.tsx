import { useId, useRef, useState, type ReactNode } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Check, Monitor, Moon, Palette, Sun, type LucideIcon } from 'lucide-react';
import { useAppTheme, type AccentPalette, type Appearance } from '@/hooks/use-theme';

const trigger = 'inline-flex min-h-control min-w-control items-center justify-center rounded-lg px-200 text-rail-muted hover:bg-rail-active hover:text-rail-foreground data-[state=open]:bg-rail-active data-[state=open]:text-rail-foreground focus-visible:outline-rail-accent';
const option = 'flex min-h-control cursor-pointer flex-col items-center justify-center gap-200 rounded-lg border border-input p-300 text-200 hover:bg-muted has-checked:border-primary has-checked:bg-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring';
const modes: { value: Appearance; label: string; icon: LucideIcon }[] = [
  { value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }, { value: 'system', label: 'System', icon: Monitor },
];
const palettes: { value: AccentPalette; label: string }[] = [
  { value: 'emerald', label: 'Emerald' }, { value: 'ocean', label: 'Ocean' }, { value: 'violet', label: 'Violet' },
];

function AppearanceMenu({ label, title, icon: Icon, open, onOpenChange, children }: {
  label: string; title: string; icon: LucideIcon; open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const anchor = useRef({
    getBoundingClientRect() {
      if (!button.current) return new DOMRect();
      const rect = button.current.getBoundingClientRect();
      // Include header padding in the anchor so the menu clears the header seam.
      const bottom = button.current.closest('header')?.getBoundingClientRect().bottom ?? rect.bottom;
      return new DOMRect(rect.x, rect.y, rect.width, bottom - rect.y);
    },
  });
  return <Popover.Root open={open} onOpenChange={onOpenChange}>
    <Popover.Trigger ref={button} className={trigger} aria-label={`${label} settings`} title={title}>
      <Icon aria-hidden="true" className="icon-size-200" />
    </Popover.Trigger>
    {/* Register last so the trigger's initial fallback anchor cannot replace this one. */}
    <Popover.Anchor virtualRef={anchor} />
    <Popover.Portal>
      <Popover.Content aria-label={`${label} settings`} align="end" collisionPadding={16} sideOffset={8}
        className="filter-popover space-y-300 overflow-y-auto rounded-xl border border-input bg-popover bg-popover-sheen p-400 text-popover-foreground shadow-soft">
        <h2 className="font-heading text-400 font-semibold">{label}</h2>
        {children}
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}

export function AppearanceSettings() {
  const id = useId();
  const [menu, setMenu] = useState<'theme' | 'accent' | null>(null);
  const { appearance, setTheme, palette, setPalette, preferenceError } = useAppTheme();
  const currentMode = modes.find(mode => mode.value === appearance)!;
  const footer = <>
    <p className="border-t border-border pt-300 text-200 text-muted-foreground">Saved locally in this browser.</p>
    {preferenceError && <p role="alert" className="text-200 text-warning">{preferenceError}</p>}
  </>;
  function changeMenu(target: 'theme' | 'accent', open: boolean) {
    setMenu(current => open ? target : current === target ? null : current);
  }
  return <div className="flex items-center gap-100">
    <AppearanceMenu label="Theme" title={`Theme: ${currentMode.label}`} icon={currentMode.icon}
      open={menu === 'theme'} onOpenChange={open => changeMenu('theme', open)}>
      <fieldset>
        <legend className="sr-only">Theme</legend>
        <div className="grid grid-cols-3 gap-200">
          {modes.map(mode => <label key={mode.value} className={option}
            title={mode.value === 'system' ? 'Follow your host appearance, otherwise your device theme.' : undefined}>
            <input className="sr-only" type="radio" name={`${id}-mode`} value={mode.value} checked={appearance === mode.value}
              aria-describedby={mode.value === 'system' ? `${id}-system-help` : undefined} onChange={() => setTheme(mode.value)} />
            <mode.icon aria-hidden="true" className="icon-size-200" />
            {mode.label}
          </label>)}
        </div>
        <p id={`${id}-system-help`} className="sr-only">Follow your host appearance, otherwise your device theme.</p>
      </fieldset>
      {footer}
    </AppearanceMenu>
    <AppearanceMenu label="Accent color" title={`Accent color: ${palettes.find(item => item.value === palette)!.label}`} icon={Palette}
      open={menu === 'accent'} onOpenChange={open => changeMenu('accent', open)}>
      <fieldset>
        <legend className="sr-only">Accent palette</legend>
        <div className="grid grid-cols-3 gap-200">
          {palettes.map(item => <label key={item.value} className={option}>
            <input className="sr-only" type="radio" name={`${id}-palette`} value={item.value} checked={palette === item.value} onChange={() => setPalette(item.value)} />
            <span aria-hidden="true" data-palette={item.value} className="palette-swatch flex icon-size-300 items-center justify-center rounded-md text-primary-foreground">
              {palette === item.value && <Check className="icon-size-200" />}
            </span>
            {item.label}
          </label>)}
        </div>
      </fieldset>
      {footer}
    </AppearanceMenu>
  </div>;
}
