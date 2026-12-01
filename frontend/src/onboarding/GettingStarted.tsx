import { Check, ChevronDown, CircleHelp, Compass, ListChecks, PartyPopper, Play, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui';
import { cn } from '../lib/cn';
import { markMilestone, onMilestone, readMilestones, resetMilestones, type Milestone } from './milestones';
import { useTour } from './TourProvider';
import { TOUR_STEPS } from './tourSteps';

interface Task {
  id: Milestone;
  title: string;
  hint: string;
  /** Where "Show me" goes: a tour step, or a route. */
  showMe: { tourStep: string } | { route: string };
}

const TASKS: Task[] = [
  { id: 'tour_done', title: 'Take the 2-minute tour', hint: 'See where everything is.', showMe: { tourStep: 'welcome' } },
  { id: 'search_used', title: 'Find a unit with Ctrl K', hint: 'Search “TR-204” and press Enter.', showMe: { tourStep: 'search' } },
  { id: 'view_toggled', title: 'Switch a list to cards', hint: 'Use Table / Grid above any list.', showMe: { tourStep: 'view-toggle' } },
  { id: 'incident_created', title: 'Log a roadside breakdown', hint: 'Apex OTR → Log breakdown.', showMe: { tourStep: 'otr' } },
  { id: 'incident_converted', title: 'Send an incident to the shop', hint: 'Open an incident → Send to shop.', showMe: { route: '/otr' } },
  { id: 'part_added', title: 'Add a part item to a work order', hint: 'Edit part items → search a part.', showMe: { tourStep: 'wo-parts' } },
  {
    id: 'collab_seen',
    title: 'See live collaboration',
    hint: 'Open a work order in a 2nd tab as another person, then edit in one tab.',
    showMe: { tourStep: 'wo-details' },
  },
];

const OPEN_KEY = 'apex.onboarding.checklistOpen';
const HIDE_KEY = 'apex.onboarding.checklistHidden';

function readFlag(key: string, fallback: boolean) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}
function writeFlag(key: string, v: boolean) {
  try {
    localStorage.setItem(key, v ? '1' : '0');
  } catch {
    /* ignore */
  }
}

/**
 * Floating "Getting started" checklist. Tasks tick themselves off when the
 * user actually does them (via markMilestone), so people learn by doing.
 */
export function GettingStarted() {
  const tour = useTour();
  const navigate = useNavigate();
  const [done, setDone] = useState(readMilestones);
  const [open, setOpen] = useState(() => readFlag(OPEN_KEY, false));
  const [hidden, setHidden] = useState(() => readFlag(HIDE_KEY, false));
  const [justDone, setJustDone] = useState<Milestone | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(
    () =>
      onMilestone((m) => {
        setDone(readMilestones());
        if (m) {
          setJustDone(m);
          setHidden(false);
          writeFlag(HIDE_KEY, false);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setJustDone(null), 2500);
        }
      }),
    [],
  );

  // The help button can re-open the checklist.
  useEffect(() => {
    const h = () => {
      setHidden(false);
      setOpen(true);
      writeFlag(HIDE_KEY, false);
      writeFlag(OPEN_KEY, true);
    };
    window.addEventListener('apex:open-checklist', h);
    return () => window.removeEventListener('apex:open-checklist', h);
  }, []);

  if (tour.active || (hidden && !tour.showResumeCard)) return null;

  const count = TASKS.filter((t) => done.has(t.id)).length;
  const all = count === TASKS.length;
  const pct = Math.round((count / TASKS.length) * 100);

  const toggle = (v: boolean) => {
    setOpen(v);
    writeFlag(OPEN_KEY, v);
  };
  const showMe = (t: Task) => {
    if ('tourStep' in t.showMe) tour.start(t.showMe.tourStep);
    else navigate(t.showMe.route);
    if (window.innerWidth < 640) toggle(false);
  };

  return (
    <div className="fixed bottom-4 left-4 z-40 flex w-[min(340px,calc(100vw-2rem))] flex-col gap-2 lg:left-64">
      {tour.showResumeCard && <ResumeTourCard />}
      {hidden ? null : open ? (
        <section aria-label="Getting started" className="modal-in rounded-xl border border-line-strong bg-panel shadow-2xl">
          <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                {all ? <PartyPopper className="size-4 text-green" aria-hidden /> : <ListChecks className="size-4 text-brand-strong" aria-hidden />}
                {all ? 'You’ve got the hang of it' : 'Getting started'}
              </h2>
              <p className="text-xs text-faint">
                {count} of {TASKS.length} done
              </p>
            </div>
            <button onClick={() => toggle(false)} className="rounded p-1 text-muted hover:bg-raised hover:text-fg" aria-label="Minimise checklist">
              <ChevronDown className="size-4" />
            </button>
          </header>
          <div className="px-4 pt-3">
            <div className="h-1.5 overflow-hidden rounded-full bg-line-strong" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-green transition-[width] duration-500" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <ul className="scrollbar-thin flex max-h-[50vh] flex-col gap-1 overflow-y-auto p-2">
            {TASKS.map((t) => {
              const isDone = done.has(t.id);
              return (
                <li
                  key={t.id}
                  className={cn('flex items-start gap-3 rounded-lg px-2 py-2', justDone === t.id && 'bg-green-soft', !isDone && 'hover:bg-raised/60')}
                >
                  <span
                    className={cn(
                      'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border',
                      isDone ? 'border-green bg-green text-white' : 'border-line-strong',
                    )}
                    aria-hidden
                  >
                    {isDone && <Check className="size-3" strokeWidth={3} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-sm', isDone && 'text-muted line-through decoration-faint')}>{t.title}</p>
                    {!isDone && <p className="text-xs text-faint">{t.hint}</p>}
                  </div>
                  {!isDone && (
                    <button onClick={() => showMe(t)} className="shrink-0 rounded px-2 py-1 text-xs text-brand-strong hover:bg-brand-soft">
                      Show me
                    </button>
                  )}
                  <span className="sr-only">{isDone ? 'Done' : 'Not done yet'}</span>
                </li>
              );
            })}
          </ul>
          <footer className="flex items-center justify-between border-t border-line px-4 py-2">
            <button onClick={resetMilestones} className="flex items-center gap-1 text-xs text-faint hover:text-fg">
              <RotateCcw className="size-3" /> Reset progress
            </button>
            <button
              onClick={() => {
                setHidden(true);
                writeFlag(HIDE_KEY, true);
              }}
              className="text-xs text-faint hover:text-fg"
            >
              Hide (reopen from ?)
            </button>
          </footer>
        </section>
      ) : (
        <div>
        <button
          onClick={() => toggle(true)}
          className={cn(
            'flex items-center gap-3 rounded-full border border-line-strong bg-panel py-2 pr-4 pl-2 text-sm shadow-xl hover:border-faint',
            justDone && 'ring-2 ring-green',
          )}
          aria-label={`Getting started, ${count} of ${TASKS.length} done`}
        >
          <span className="relative flex size-8 items-center justify-center">
            <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden>
              <circle cx="18" cy="18" r="15" fill="none" stroke="var(--color-line-strong)" strokeWidth="3" />
              <circle
                cx="18"
                cy="18"
                r="15"
                fill="none"
                stroke="var(--color-green)"
                strokeWidth="3"
                strokeDasharray={`${(pct / 100) * 94.2} 94.2`}
                strokeLinecap="round"
                className="transition-[stroke-dasharray] duration-500"
              />
            </svg>
            <ListChecks className="size-4" aria-hidden />
          </span>
          {justDone ? <span className="text-green">Nice — task done!</span> : <span>Getting started</span>}
          <span className="tabular text-xs text-faint">
            {count}/{TASKS.length}
          </span>
        </button>
        </div>
      )}
    </div>
  );
}

/** First visit: offer the tour instead of dropping people into a busy dashboard. */
export function WelcomePrompt() {
  const tour = useTour();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (tour.seen) return;
    const t = setTimeout(() => setShow(true), 600);
    return () => clearTimeout(t);
  }, [tour.seen]);
  if (!show || tour.seen || tour.active) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-scrim p-0 backdrop-blur-[2px] sm:items-center sm:p-6">
      <div role="dialog" aria-modal="true" aria-labelledby="welcome-title" className="modal-in w-full max-w-md rounded-t-2xl border border-line-strong bg-panel p-6 shadow-2xl sm:rounded-xl">
        <span className="flex size-11 items-center justify-center rounded-full bg-brand-soft text-brand-strong">
          <Compass className="size-5" aria-hidden />
        </span>
        <h2 id="welcome-title" className="mt-4 text-lg font-semibold">
          Welcome to the Apex Command Centre
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Shop, Rail, OTR and AI work together here. Take a quick guided tour (about 2 minutes) so you know where everything is, or explore on your own. A checklist in the corner will help either way.
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => { setShow(false); tour.stop(); }}>
            Explore on my own
          </Button>
          <Button variant="primary" onClick={() => { setShow(false); tour.start(); }} data-autofocus>
            Take the tour
          </Button>
        </div>
      </div>
    </div>
  );
}

/** "?" button in the header: replay the tour or open the checklist. */
export function HelpButton() {
  const tour = useTour();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        data-tour="help-button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex size-9 items-center justify-center rounded-full text-muted hover:bg-raised hover:text-fg"
        aria-label="Help and tour"
        title="Help and tour"
      >
        <CircleHelp className="size-5" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 z-40 mt-2 w-60 rounded-lg border border-line-strong bg-panel p-1 shadow-xl">
            {tour.resumeIndex !== null && (
              <button
                role="menuitem"
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-raised"
                onClick={() => {
                  setOpen(false);
                  tour.resume();
                }}
              >
                <Play className="size-4 text-brand-strong" />
                <span>
                  Resume the tour
                  <span className="block text-xs text-faint">
                    From step {tour.resumeIndex + 1} of {TOUR_STEPS.length}
                  </span>
                </span>
              </button>
            )}
            <button
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-raised"
              onClick={() => {
                setOpen(false);
                tour.start();
              }}
            >
              <Compass className="size-4 text-brand-strong" /> {tour.resumeIndex !== null ? 'Restart the tour from the beginning' : 'Replay the guided tour'}
            </button>
            <button
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-raised"
              onClick={() => {
                setOpen(false);
                window.dispatchEvent(new Event('apex:open-checklist'));
              }}
            >
              <ListChecks className="size-4 text-green" /> Getting started checklist
            </button>
            <p className="px-3 py-2 text-xs text-faint">Shortcuts: Ctrl K or / to search · Esc closes dialogs</p>
          </div>
        </>
      )}
    </div>
  );
}

/** Shown after leaving the tour part-way: pick up from the saved step. */
function ResumeTourCard() {
  const tour = useTour();
  if (tour.resumeIndex === null) return null;
  const step = TOUR_STEPS[tour.resumeIndex];
  const pct = Math.round((tour.resumeIndex / TOUR_STEPS.length) * 100);
  return (
    <section aria-label="Resume the guided tour" className="modal-in rounded-xl border border-line-strong bg-panel p-4 shadow-2xl">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-strong">
          <Compass className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Tour paused</p>
          <p className="mt-0.5 truncate text-xs text-muted">
            Step {tour.resumeIndex + 1} of {TOUR_STEPS.length}: {step.title}
          </p>
        </div>
        <button onClick={tour.dismissResumeCard} className="-m-1 rounded p-1 text-faint hover:bg-raised hover:text-fg" aria-label="Dismiss (resume later from the ? menu)" title="Resume later from the ? menu">
          <X className="size-4" />
        </button>
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-line-strong" aria-hidden>
        <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <button onClick={() => tour.start()} className="text-[13px] text-muted hover:text-fg">
          Start over
        </button>
        <Button size="sm" variant="primary" icon={<Play className="size-3.5" />} onClick={tour.resume}>
          Resume tour
        </Button>
      </div>
    </section>
  );
}

export { markMilestone };
