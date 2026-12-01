import { Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { cn as clsx } from './cn';

/**
 * Light / dark theme. The choice ("light" | "dark" | "system") is stored in
 * localStorage; "system" follows the OS setting live. index.html applies the
 * stored theme before first paint (no flash); this module keeps it in sync.
 */
export type ThemeChoice = 'light' | 'dark' | 'system';
const KEY = 'apex.theme';
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

function readChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

function apply(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'system' && media().matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#121214' : '#ffffff');
}

/* Tiny store so every toggle on screen stays in sync. */
let current: ThemeChoice = typeof window === 'undefined' ? 'system' : readChoice();
const listeners = new Set<() => void>();
function setChoice(next: ThemeChoice) {
  current = next;
  try {
    if (next === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
  } catch {
    /* storage unavailable: theme still applies for this visit */
  }
  apply(next);
  listeners.forEach((l) => l());
}

export function useTheme() {
  const choice = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
  );
  // Follow OS changes while on "system".
  useEffect(() => {
    if (choice !== 'system') return;
    const m = media();
    const onChange = () => apply('system');
    m.addEventListener('change', onChange);
    return () => m.removeEventListener('change', onChange);
  }, [choice]);
  return { choice, setChoice };
}

const OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

/** Compact icon button with a small Light / Dark / System menu. */
export function ThemeToggle({ className }: { className?: string }) {
  const { choice, setChoice: choose } = useTheme();
  const [open, setOpen] = useState(false);
  const isDark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
  const Icon = choice === 'system' ? Monitor : isDark ? Moon : Sun;

  return (
    <div className={clsx('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Theme: ${choice}`}
        title="Theme"
        className="press flex size-9 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-fg"
      >
        <Icon className="size-[18px]" aria-hidden />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 z-40 mt-2 w-40 origin-top-right rounded-xl border border-line bg-panel p-1 shadow-xl">
            {OPTIONS.map(({ value, label, icon: OptIcon }) => (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={choice === value}
                onClick={() => {
                  choose(value);
                  setOpen(false);
                }}
                className={clsx(
                  'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-raised',
                  choice === value ? 'bg-brand-soft font-medium text-brand-strong' : 'text-fg',
                )}
              >
                <OptIcon className="size-4" aria-hidden />
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
