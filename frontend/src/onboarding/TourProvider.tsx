import { ArrowLeft, ArrowRight, Hand, X } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui';
import { cn } from '../lib/cn';
import { markMilestone } from './milestones';
import { TOUR_STEPS, type TourStep } from './tourSteps';

/**
 * Guided spotlight tour. Each step can open a route, highlights an element
 * marked with data-tour="…" and explains it in a popover. Works on desktop
 * and mobile (popover becomes a bottom sheet), with keyboard support.
 */

const SEEN_KEY = 'apex.onboarding.tourSeen';

interface TourValue {
  active: boolean;
  start: (fromStepId?: string) => void;
  stop: () => void;
  /** True once the user finished or skipped the tour on this browser. */
  seen: boolean;
}

const TourContext = createContext<TourValue | null>(null);

function readSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return true; // no storage: don't nag
  }
}

/** First matching element that is actually visible (e.g. sidebar on desktop, menu button on mobile). */
function findTarget(ids: string[] | undefined): HTMLElement | null {
  for (const id of ids ?? []) {
    const els = document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`);
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

export function TourProvider({ children }: { children: ReactNode }) {
  const [index, setIndex] = useState<number | null>(null);
  const [seen, setSeen] = useState(readSeen);

  const markSeen = useCallback(() => {
    setSeen(true);
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo<TourValue>(
    () => ({
      active: index !== null,
      seen,
      start: (fromStepId) => {
        const i = fromStepId ? TOUR_STEPS.findIndex((s) => s.id === fromStepId) : 0;
        setIndex(Math.max(0, i));
      },
      stop: () => {
        setIndex(null);
        markSeen();
      },
    }),
    [index, seen, markSeen],
  );

  return (
    <TourContext.Provider value={value}>
      {children}
      {index !== null && (
        <TourOverlay
          step={TOUR_STEPS[index]}
          index={index}
          total={TOUR_STEPS.length}
          onBack={() => setIndex((i) => Math.max(0, (i ?? 0) - 1))}
          onNext={() => {
            if (index >= TOUR_STEPS.length - 1) {
              markMilestone('tour_done');
              value.stop();
            } else setIndex(index + 1);
          }}
          onClose={value.stop}
        />
      )}
    </TourContext.Provider>
  );
}

export function useTour(): TourValue {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error('useTour must be used inside TourProvider');
  return ctx;
}

/* ------------------------------------------------------------------------ */

const PAD = 8; // spotlight padding around the target
const GAP = 14; // distance between target and popover
const POPOVER_W = 360;

function TourOverlay({
  step,
  index,
  total,
  onBack,
  onNext,
  onClose,
}: {
  step: TourStep;
  index: number;
  total: number;
  onBack: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [ready, setReady] = useState(false);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });
  const popRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const [popH, setPopH] = useState(220);
  const targetRef = useRef<HTMLElement | null>(null);

  // 1) Navigate if the step lives on another page, then 2) wait for its element.
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setRect(null);
    targetRef.current = null;

    (async () => {
      if (step.route) {
        const path = typeof step.route === 'string' ? step.route : await step.route();
        if (cancelled) return;
        const current = location.pathname + location.search;
        // Dynamic routes (work order) are fine to stay on if we're already on one.
        const onSameKind = typeof step.route !== 'string' && location.pathname.startsWith('/shop/work-orders/');
        if (current !== path && location.pathname !== path && !onSameKind) navigate(path);
      }
      if (!step.target) {
        setReady(true);
        return;
      }
      const started = Date.now();
      const poll = () => {
        if (cancelled) return;
        const el = findTarget(step.target);
        if (el) {
          targetRef.current = el;
          if (window.innerWidth < 640) {
            // Mobile: the step is a bottom sheet, so put the target near the top (below the header).
            const y = el.getBoundingClientRect().top + window.scrollY - 72;
            window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
          } else {
            el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          }
          setTimeout(() => {
            if (cancelled) return;
            setRect(el.getBoundingClientRect());
            setReady(true);
          }, 250);
        } else if (Date.now() - started < 4000) setTimeout(poll, 120);
        else setReady(true); // element not found: show the step centred instead of getting stuck
      };
      poll();
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.id]);

  // Keep the spotlight on the element while scrolling / resizing.
  useEffect(() => {
    const update = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      if (targetRef.current) setRect(targetRef.current.getBoundingClientRect());
    };
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, []);

  // Keyboard: ← → to move, Esc to leave.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') onNext();
      else if (e.key === 'ArrowLeft' && index > 0) onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, onBack, onNext, onClose]);

  useLayoutEffect(() => {
    if (popRef.current) setPopH(popRef.current.offsetHeight);
    if (ready) nextRef.current?.focus({ preventScroll: true });
  }, [ready, step.id]);

  const mobile = viewport.w < 640;
  const centred = !rect || step.placement === 'center';

  // Popover position: below the target if it fits, else above, else beside; clamped to the viewport.
  let pop: React.CSSProperties = {};
  if (!mobile && !centred && rect) {
    const w = Math.min(POPOVER_W, viewport.w - 24);
    const below = rect.bottom + PAD + GAP;
    const above = rect.top - PAD - GAP - popH;
    let top: number;
    let left = rect.left + rect.width / 2 - w / 2;
    if (below + popH <= viewport.h - 12) top = below;
    else if (above >= 12) top = above;
    else {
      // Beside the target (tall elements like the sidebar).
      top = Math.min(Math.max(12, rect.top), viewport.h - popH - 12);
      left = rect.right + PAD + GAP + w <= viewport.w - 12 ? rect.right + PAD + GAP : rect.left - PAD - GAP - w;
    }
    left = Math.min(Math.max(12, left), viewport.w - w - 12);
    pop = { top, left, width: w };
  }

  const spot = rect && !centred
    ? {
        top: rect.top - PAD,
        left: rect.left - PAD,
        width: rect.width + PAD * 2,
        height: rect.height + PAD * 2,
      }
    : null;

  return createPortal(
    <div className="fixed inset-0 z-[80]" aria-live="polite">
      {/* Dim layer with a cut-out spotlight. Clicks on the dim layer are blocked. */}
      {spot ? (
        <div
          className="tour-spot pointer-events-none fixed rounded-lg ring-2 ring-brand"
          style={{ ...spot, boxShadow: '0 0 0 9999px var(--color-scrim)' }}
        />
      ) : (
        <div className="fixed inset-0 bg-scrim" />
      )}
      {/* Block interaction outside the spotlight, but let the user click the highlighted element. */}
      {spot ? (
        <>
          <div className="fixed inset-x-0 top-0" style={{ height: Math.max(0, spot.top) }} />
          <div className="fixed inset-x-0 bottom-0" style={{ top: spot.top + spot.height }} />
          <div className="fixed left-0" style={{ top: spot.top, height: spot.height, width: Math.max(0, spot.left) }} />
          <div className="fixed right-0" style={{ top: spot.top, height: spot.height, left: spot.left + spot.width }} />
        </>
      ) : (
        <div className="fixed inset-0" />
      )}

      <div
        ref={popRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`tour-${step.id}`}
        className={cn(
          'fixed z-[81] flex flex-col gap-3 border border-line-strong bg-panel p-5 shadow-2xl transition-opacity',
          ready ? 'opacity-100' : 'opacity-0',
          mobile
            ? 'inset-x-0 bottom-0 rounded-t-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]'
            : centred
              ? 'top-1/2 left-1/2 w-[min(440px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 rounded-xl'
              : 'rounded-xl',
        )}
        style={!mobile && !centred ? pop : undefined}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-faint">
              Step {index + 1} of {total}
            </p>
            <h2 id={`tour-${step.id}`} className="mt-0.5 text-base font-semibold">
              {step.title}
            </h2>
          </div>
          <button onClick={onClose} className="rounded p-1 text-muted hover:bg-raised hover:text-fg" aria-label="Close tour">
            <X className="size-4" />
          </button>
        </div>

        <p className="text-sm leading-relaxed text-muted">{step.body}</p>

        {step.tryIt && (
          <p className="flex items-start gap-2 rounded-md border border-brand/30 bg-brand-soft px-3 py-2 text-[13px] text-brand-strong">
            <Hand className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{step.tryIt}</span>
          </p>
        )}

        {/* Progress */}
        <div className="flex gap-1" aria-hidden>
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={cn('h-1 flex-1 rounded-full', i <= index ? 'bg-brand' : 'bg-line-strong')} />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <button onClick={onClose} className="text-[13px] text-muted hover:text-fg">
            {index === 0 ? 'Not now' : 'Skip tour'}
          </button>
          <div className="flex gap-2">
            {index > 0 && (
              <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-3.5" />} onClick={onBack}>
                Back
              </Button>
            )}
            <Button ref={nextRef} size="sm" variant="primary" onClick={onNext}>
              {index === 0 ? 'Start tour' : index === total - 1 ? 'Finish' : 'Next'}
              {index < total - 1 && <ArrowRight className="size-3.5" />}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
