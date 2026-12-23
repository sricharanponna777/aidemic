'use client';

import { Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '@/hooks/useTheme';

/**
 * The switch, drawn only: on is dark. `ThemeSwitch` is the control; a menu row shows this
 * beside its own label, and is itself the control there.
 */
export function ThemeSwitchTrack({ theme }: { theme: ThemeMode }) {
  const dark = theme === 'dark';
  return (
    <span
      aria-hidden
      className={`flex h-7 w-12 shrink-0 items-center rounded-full border px-0.5 transition-colors ${
        dark ? 'border-transparent bg-accent' : 'border-subtle bg-surface-sunken'
      }`}
    >
      <span
        className={`flex h-5.5 w-5.5 items-center justify-center rounded-full bg-surface-raised shadow-card transition-transform duration-200 motion-reduce:transition-none ${
          dark ? 'translate-x-5' : 'translate-x-0'
        }`}
      >
        {dark ? <Moon className="h-3 w-3 text-accent" /> : <Sun className="h-3 w-3 text-content-muted" />}
      </span>
    </span>
  );
}

export function ThemeSwitch({ theme, onToggle, className = '' }: { theme: ThemeMode; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={theme === 'dark'}
      aria-label="Dark mode"
      title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={onToggle}
      className={`flex shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
    >
      <ThemeSwitchTrack theme={theme} />
    </button>
  );
}
