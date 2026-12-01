import { cn as clsx } from '../lib/cn';
import { Activity, ChevronDown, LayoutGrid, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { ROLE_LABEL } from '@apex/shared';
import { PERSONAS, useSession } from '../lib/session';
import { useRealtime } from '../realtime/RealtimeProvider';
import { GettingStarted, HelpButton, WelcomePrompt } from '../onboarding/GettingStarted';
import { ThemeToggle } from '../lib/theme';
import { CommandPalette } from './CommandPalette';
import { APPS } from './status';

const NAV = [
  { to: '/', label: 'Command Centre', icon: LayoutGrid, end: true },
  ...(['shop', 'otr', 'rail', 'ai'] as const).map((k) => ({ to: APPS[k].href, label: APPS[k].name, icon: APPS[k].icon, end: false })),
  { to: '/fleet', label: 'Fleet & customers', icon: Users, end: false },
  { to: '/activity', label: 'Activity', icon: Activity, end: false },
];

const SIDEBAR_KEY = 'apex.sidebarCollapsed';

/** Desktop sidebar collapsed (icons only)? Remembered across visits. */
function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, c ? '0' : '1');
      } catch {
        /* storage unavailable: preference lasts for this visit */
      }
      return !c;
    });
  return [collapsed, toggle] as const;
}

function Logo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className={clsx('flex items-center gap-2.5', collapsed ? 'justify-center px-0' : 'px-2')}>
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
        <path d="M16 3 29 28H22.5L16 15.2 9.5 28H3z" fill="var(--color-brand)" />
        <path d="M12.2 22.5h7.6l1.6 3H10.6z" fill="var(--color-brand-strong)" />
      </svg>
      <div className={clsx('leading-tight', collapsed && 'sr-only')}>
        <div className="ident text-lg tracking-wide">APEX</div>
        <div className="text-[11px] text-faint">Command Centre</div>
      </div>
    </div>
  );
}

function NavItems({ onNavigate, tour, collapsed = false }: { onNavigate?: () => void; tour?: string; collapsed?: boolean }) {
  return (
    <nav className="flex flex-col gap-0.5" aria-label="Main" data-tour={tour}>
      {NAV.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          aria-label={collapsed ? label : undefined}
          className={({ isActive }) =>
            clsx(
              'group relative flex items-center gap-3 rounded-md py-2 text-sm',
              collapsed ? 'justify-center px-0' : 'px-3',
              isActive ? 'bg-brand-soft font-medium text-brand-strong before:absolute before:inset-y-1.5 before:-left-3 before:w-[3px] before:rounded-r before:bg-brand' : 'text-muted hover:bg-raised hover:text-fg',
            )
          }
        >
          <Icon className="size-4 shrink-0" aria-hidden />
          {collapsed ? (
            // Icon-only: show the name in a tooltip on hover / keyboard focus.
            <span
              role="tooltip"
              className="pointer-events-none absolute top-1/2 left-full z-50 ml-3 origin-left -translate-y-1/2 scale-95 rounded-md bg-fg px-2 py-1 text-xs font-medium whitespace-nowrap text-ink opacity-0 shadow-xl transition-[opacity,transform] duration-150 ease-[var(--ease-out)] group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100"
            >
              {label}
            </span>
          ) : (
            <span className="truncate">{label}</span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

function ConnectionDot() {
  const { status } = useRealtime();
  const map = {
    live: ['bg-green', 'Live'],
    connecting: ['bg-amber', 'Connecting'],
    offline: ['bg-apex', 'Offline'],
  } as const;
  const [color, label] = map[status];
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted" title={`Real-time updates: ${label.toLowerCase()}`}>
      <span className={clsx('size-2 rounded-full', color)} aria-hidden />
      <span className="hidden sm:inline">{label}</span>
    </span>
  );
}

function UserMenu() {
  const { actor, setActor, mode, signOut } = useSession();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const initials = actor.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-md py-1 pr-2 pl-1 hover:bg-raised"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-strong ring-1 ring-brand/20">{initials}</span>
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-sm">{actor.name}</span>
          <span className="block text-xs text-faint">{ROLE_LABEL[actor.role]}</span>
        </span>
        <ChevronDown className="size-4 text-faint" aria-hidden />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 z-40 mt-2 w-64 origin-top-right rounded-xl border border-line bg-panel p-1 shadow-xl">
            {mode === 'supabase' ? (
              <>
                <div className="px-3 pt-2 pb-2">
                  <p className="truncate text-sm font-medium">{actor.name}</p>
                  <p className="truncate text-xs text-muted">{actor.email}</p>
                  <p className="mt-1 text-xs text-faint">Role: {ROLE_LABEL[actor.role]}</p>
                </div>
                <div className="my-1 border-t border-line" />
                <button
                  role="menuitem"
                  disabled={signingOut}
                  onClick={async () => {
                    setSigningOut(true);
                    await signOut();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted hover:bg-raised hover:text-fg"
                >
                  <LogOut className="size-4" aria-hidden />
                  {signingOut ? 'Signing out…' : 'Sign out'}
                </button>
              </>
            ) : (
            <>
            <p className="px-3 pt-2 pb-1 text-xs text-faint">Demo sign-in (this tab only)</p>
            {PERSONAS.map((p) => (
              <button
                key={p.name}
                role="menuitemradio"
                aria-checked={p.name === actor.name}
                onClick={() => {
                  setActor(p);
                  setOpen(false);
                }}
                className={clsx('flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-raised', p.name === actor.name && 'bg-brand-soft text-brand-strong')}
              >
                <span>{p.name}</span>
                <span className="text-xs text-muted">{ROLE_LABEL[p.role]}</span>
              </button>
            ))}
            <p className="px-3 py-2 text-xs text-faint">Tip: open a second tab as another person to try live collaboration.</p>
            </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function AppShell() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();
  const location = useLocation();

  useEffect(() => setDrawerOpen(false), [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={clsx('min-h-dvh transition-[padding] duration-200 ease-[var(--ease-out)]', collapsed ? 'lg:pl-[68px]' : 'lg:pl-60')}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded focus:bg-fg focus:px-3 focus:py-2 focus:text-ink">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      {/* Desktop sidebar (lg+). Collapsible to icons; below lg the drawer is used instead. */}
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-30 hidden flex-col gap-6 border-r border-line bg-panel py-5 transition-[width] duration-200 ease-[var(--ease-out)] lg:flex',
          collapsed ? 'w-[68px] px-2.5' : 'w-60 px-3',
        )}
      >
        <Logo collapsed={collapsed} />
        <NavItems tour="nav" collapsed={collapsed} />
        <div className="mt-auto flex flex-col gap-3">
          {!collapsed && (
            <p className="rounded-lg bg-raised px-3 py-2.5 text-xs leading-relaxed text-muted">Prototype · fictional sample data. Rail telemetry and AI are simulated.</p>
          )}
          <button
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Show sidebar' : 'Hide sidebar'}
            title={collapsed ? 'Show sidebar' : 'Hide sidebar'}
            className={clsx(
              'press flex h-9 items-center gap-3 rounded-md text-sm text-muted hover:bg-raised hover:text-fg',
              collapsed ? 'justify-center' : 'px-3',
            )}
          >
            {collapsed ? <PanelLeftOpen className="size-4 shrink-0" aria-hidden /> : <PanelLeftClose className="size-4 shrink-0" aria-hidden />}
            {!collapsed && <span>Hide sidebar</span>}
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 bg-scrim backdrop-blur-[2px] lg:hidden" onClick={() => setDrawerOpen(false)}>
          <aside className="drawer-in flex h-full w-72 flex-col gap-6 border-r border-line bg-panel px-3 py-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <Logo />
              <button onClick={() => setDrawerOpen(false)} className="rounded p-2 text-muted hover:bg-raised" aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            <NavItems onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-panel/85 px-4 backdrop-blur sm:px-6">
        <button data-tour="menu-button" onClick={() => setDrawerOpen(true)} className="-ml-2 rounded p-2 text-muted hover:bg-raised lg:hidden" aria-label="Open menu">
          <Menu className="size-5" />
        </button>
        <button
          data-tour="search"
          onClick={() => setPaletteOpen(true)}
          className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line-strong bg-ink px-3 text-sm text-faint transition-colors hover:border-brand/40 sm:max-w-md"
        >
          <Search className="size-4 shrink-0" aria-hidden />
          <span className="truncate">Search units, work orders, incidents…</span>
          <kbd className="ml-auto hidden rounded border border-line-strong px-1.5 text-[11px] sm:inline">Ctrl K</kbd>
        </button>
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <ConnectionDot />
          <ThemeToggle />
          <HelpButton />
          <div data-tour="persona">
            <UserMenu />
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
        <Outlet />
      </main>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <GettingStarted />
      <WelcomePrompt />
    </div>
  );
}
