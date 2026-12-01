import { http } from '../lib/api';
import type { Paginated, WorkOrder } from '@apex/shared';
import { AUTH_MODE } from '../lib/config';

export type Placement = 'auto' | 'center';

export interface TourStep {
  id: string;
  /** Route to open before showing the step (string or resolved at run time). */
  route?: string | (() => Promise<string>);
  /** data-tour ids to highlight; the first visible one wins (desktop vs mobile). */
  target?: string[];
  title: string;
  body: string;
  /** Optional "Try it" prompt — something the user can do right now. */
  tryIt?: string;
  placement?: Placement;
}

/** Opens the first in-progress work order so the collaboration steps have a real record. */
async function firstWorkOrder(): Promise<string> {
  try {
    const res = await http.get<Paginated<WorkOrder>>('/work-orders', { status: 'in_progress', pageSize: 10, page: 1, sort: 'createdAt', order: 'desc' });
    const wo = res.items[0];
    return wo ? `/shop/work-orders/${wo.id}` : '/shop';
  } catch {
    return '/shop';
  }
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    route: '/',
    placement: 'center',
    title: 'Welcome to the Apex Command Centre',
    body: 'One place for Shop, Rail, OTR and AI. This 2-minute tour shows where everything is and how the apps work together. Use the arrow keys or the buttons below, and press Esc to leave at any time.',
  },
  {
    id: 'nav',
    route: '/',
    target: ['nav', 'menu-button'],
    title: 'Every app, one menu',
    body: 'Jump between Apex Shop, OTR, Rail and AI. You always come back here, to the Command Centre. Fleet & customers holds the units and companies all apps share.',
  },
  {
    id: 'tiles',
    route: '/',
    target: ['app-tiles'],
    title: 'Live status of each app',
    body: 'Each tile shows how its app is doing right now. A red border means something critical is waiting. Click a tile to open that app.',
  },
  {
    id: 'attention',
    route: '/',
    target: ['attention'],
    title: 'Start your day here',
    body: 'Everything that needs action, from every app, ranked by urgency: unassigned breakdowns, overdue ETAs, rail alerts, incoming units, jobs ready to invoice. Each row opens the exact record.',
    tryIt: 'Click any row later to jump straight to it.',
  },
  {
    id: 'search',
    route: '/',
    target: ['search'],
    title: 'Find anything with Ctrl K',
    body: 'Search units, work orders and incidents across all apps. Type a unit number like TR-204, press Enter, and you are there.',
    tryIt: 'Press Ctrl K (or /) anywhere in the app.',
  },
  {
    id: 'persona',
    route: '/',
    target: ['persona'],
    title: 'Your role shapes the screen',
    body:
      AUTH_MODE === 'demo'
        ? 'Owners see everything, dispatchers see OTR and Rail first, and technicians see shop work without pricing. In this demo you can switch person here. Each browser tab can be a different person.'
        : 'Owners see everything, dispatchers see OTR and Rail first, and technicians see shop work without pricing. Your role is set by an owner. Open this menu to see it or to sign out.',
  },
  {
    id: 'shop-list',
    route: '/shop',
    target: ['list-toolbar'],
    title: 'Every list works the same way',
    body: 'Search, filter, sort and pick rows per page (10, 20, 40 or 50). Learn it once in Apex Shop and you know it in OTR, Parts and Fleet too.',
  },
  {
    id: 'view-toggle',
    route: '/shop',
    target: ['view-toggle'],
    title: 'Table or cards, your choice',
    body: 'Switch between a dense table and cards. Cards are easier on a phone or tablet. Each list remembers your choice.',
    tryIt: 'Click Grid to see the cards.',
  },
  {
    id: 'wo-actions',
    route: firstWorkOrder,
    target: ['wo-actions'],
    title: 'Move the job forward',
    body: 'These buttons only offer the valid next steps: check the unit in, start work, wait on parts, complete, invoice. The system blocks steps that would break the workflow.',
  },
  {
    id: 'wo-details',
    route: firstWorkOrder,
    target: ['wo-details'],
    title: 'Details: one editor at a time',
    body: 'When you click Edit details, the description, price and status are locked for everyone else, and they see a badge saying you are editing. The lock is released as soon as you save.',
  },
  {
    id: 'wo-parts',
    route: firstWorkOrder,
    target: ['wo-parts'],
    title: 'Part items: work side by side',
    body: 'Part items have their own lock. A technician can add or remove parts while someone else edits the details, and nobody overwrites anyone. Click Done when finished so the badge clears for others.',
    tryIt: 'Open this work order in a second tab as another person and try both at once.',
  },
  {
    id: 'otr',
    route: '/otr',
    target: ['otr-add'],
    title: 'Roadside breakdowns',
    body: 'Log a call, assign the best-matched provider, track the ETA, then Send to shop. The work order arrives pre-filled with the unit, job description, labour and suggested parts.',
    tryIt: 'Log a breakdown and send it to the shop.',
  },
  {
    id: 'rail',
    route: '/rail',
    target: ['rail-board'],
    title: 'Rail reefers at a glance',
    body: 'Temperature, fuel and battery for each railcar, with alerts on top. From an alert you can dispatch roadside help or schedule a shop repair, and both stay linked on the unit timeline.',
  },
  {
    id: 'finish',
    route: '/',
    target: ['help-button'],
    title: 'You are ready',
    body: 'Use the Getting started checklist (bottom left) to try the key tasks. Come back to this ? button any time to replay the tour.',
  },
];
