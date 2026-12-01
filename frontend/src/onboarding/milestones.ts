/**
 * "Getting started" milestones. Any part of the app can call markMilestone()
 * when the user does something for the first time; the checklist listens for
 * the event and ticks the task off. Stored in localStorage (per browser).
 */

export type Milestone =
  | 'tour_done'
  | 'search_used'
  | 'view_toggled'
  | 'incident_created'
  | 'incident_converted'
  | 'part_added'
  | 'collab_seen';

const KEY = 'apex.onboarding.milestones';
const EVENT = 'apex:milestone';

export function readMilestones(): Set<Milestone> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as Milestone[]);
  } catch {
    return new Set();
  }
}

export function markMilestone(m: Milestone) {
  const set = readMilestones();
  if (set.has(m)) return;
  set.add(m);
  try {
    localStorage.setItem(KEY, JSON.stringify([...set]));
  } catch {
    /* storage unavailable: progress just won't persist */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: m }));
}

export function resetMilestones() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function onMilestone(cb: (m?: Milestone) => void): () => void {
  const h = (e: Event) => cb((e as CustomEvent<Milestone | undefined>).detail);
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}
