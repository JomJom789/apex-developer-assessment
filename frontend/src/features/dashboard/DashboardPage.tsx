import clsx from 'clsx';
import { ChevronRight, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { WORK_ORDER_SOURCE_LABEL, type AppTile, type AttentionItem } from '@apex/shared';
import { useBriefing, useDashboard } from '../../api/resources';
import { APPS, Ident } from '../../components/status';
import { Badge, Dot, EmptyState, ErrorNote, Loading, Panel, PriorityBadge, type Tone } from '../../components/ui';
import { formatTime, greeting, relativeTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { ActivityList } from '../activity/ActivityPage';

const TILE_TONE: Record<AppTile['status'], Tone> = { ok: 'green', attention: 'amber', critical: 'red', offline: 'neutral' };

function AppTileCard({ tile }: { tile: AppTile }) {
  const app = APPS[tile.app];
  const Icon = app.icon;
  return (
    <Link
      to={app.href}
      className={clsx(
        'group flex flex-col gap-4 rounded-xl border bg-panel p-4 shadow-card transition-[border-color,box-shadow] hover:border-brand/40 hover:shadow-xl',
        tile.status === 'critical' ? 'border-apex/50' : 'border-line',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-lg bg-brand-soft text-brand-strong"><Icon className="size-5" aria-hidden /></span>
          <span>
            <span className="block font-semibold">{app.name}</span>
            <span className="flex items-center gap-1.5 text-[13px] text-muted"><Dot tone={TILE_TONE[tile.status]} />{tile.headline}</span>
          </span>
        </span>
        <ChevronRight className="size-4 text-faint transition-transform group-hover:translate-x-0.5" aria-hidden />
      </div>
      <dl className="grid grid-cols-3 gap-2 border-t border-line pt-3">
        {tile.metrics.slice(0, 3).map((m) => (
          <div key={m.label}>
            <dt className="truncate text-[11px] text-faint">{m.label}</dt>
            <dd className="ident text-xl tabular">{m.value}</dd>
          </div>
        ))}
      </dl>
    </Link>
  );
}

function AttentionRow({ item }: { item: AttentionItem }) {
  const Icon = APPS[item.app].icon;
  return (
    <li>
      <Link to={item.href} className="flex items-center gap-3 px-4 py-3 hover:bg-raised/60">
        <span className={clsx('flex size-9 shrink-0 items-center justify-center rounded-full bg-raised', item.severity === 'critical' && 'text-apex')}>
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{item.title}</span>
          <span className="block truncate text-[13px] text-muted">{item.detail}</span>
        </span>
        <PriorityBadge priority={item.severity} />
        <ChevronRight className="hidden size-4 text-faint sm:block" aria-hidden />
      </Link>
    </li>
  );
}

export function DashboardPage() {
  const { actor } = useSession();
  const { data, isPending, error } = useDashboard();
  const briefing = useBriefing();

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Command Centre</h1>
        <p className="text-muted">
          {greeting()}, {actor.name.split(' ')[0]}.{' '}
          {data && <span className="text-faint">Updated {formatTime(data.generatedAt)} · live</span>}
        </p>
      </header>

      {isPending ? (
        <Loading label="Loading operations" />
      ) : error ? (
        <ErrorNote error={error} />
      ) : (
        <>
          <section aria-label="Applications" data-tour="app-tiles" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {data.tiles.map((t) => <AppTileCard key={t.app} tile={t} />)}
          </section>

          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-3">
            <Panel
              className="xl:col-span-2"
              tour="attention"
              title="Needs your attention"
              actions={<Badge>{data.attention.length}</Badge>}
            >
              {data.attention.length === 0 ? (
                <EmptyState title="All clear">Nothing needs action right now.</EmptyState>
              ) : (
                <ul className="divide-y divide-line">{data.attention.map((a) => <AttentionRow key={a.id} item={a} />)}</ul>
              )}
            </Panel>

            <Panel
              title={<span className="flex items-center gap-2"><Sparkles className="size-4 text-brand-strong" aria-hidden />Apex AI briefing</span>}
              actions={<Link to="/ai" className="text-xs text-brand-strong hover:underline">Open</Link>}
              bodyClassName="p-4"
            >
              {briefing.data ? (
                <>
                  <p className="font-medium">{briefing.data.headline}</p>
                  <ul className="mt-3 flex flex-col gap-2 text-[13px] text-muted">
                    {briefing.data.bullets.slice(0, 4).map((b, i) => (
                      <li key={i} className="flex gap-2"><span className="text-faint">–</span>{b.href ? <Link to={b.href} className="hover:text-fg">{b.text}</Link> : b.text}</li>
                    ))}
                  </ul>
                  <p className="mt-3 text-[11px] text-faint">Simulated, rule-based assistant</p>
                </>
              ) : (
                <Loading />
              )}
            </Panel>
          </div>

          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-3">
            <Panel className="xl:col-span-2" title="Incoming units" actions={<Link to="/shop?status=open" className="text-xs text-brand-strong hover:underline">All open work orders</Link>}>
              {data.incoming.length === 0 ? (
                <EmptyState title="No units inbound">OTR tow-ins and rail repairs appear here.</EmptyState>
              ) : (
                <div className="scrollbar-thin overflow-x-auto">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs text-faint">
                        <th className="px-4 py-2 font-medium">Unit</th>
                        <th className="px-4 py-2 font-medium">From</th>
                        <th className="px-4 py-2 font-medium">Customer</th>
                        <th className="px-4 py-2 font-medium">Expected</th>
                        <th className="px-4 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {data.incoming.map((u) => {
                        const late = u.expectedAt && Date.parse(u.expectedAt) < Date.now();
                        return (
                          <tr key={u.workOrderId} className="border-b border-line/70 last:border-0">
                            <td className="px-4 py-3"><Ident>{u.unitNumber}</Ident></td>
                            <td className="px-4 py-3">{WORK_ORDER_SOURCE_LABEL[u.source]}</td>
                            <td className="px-4 py-3 text-muted">{u.customerName}</td>
                            <td className={clsx('px-4 py-3 tabular', late && 'text-amber')}>
                              {formatTime(u.expectedAt)} <span className="text-xs text-faint">({relativeTime(u.expectedAt)})</span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <Link to={`/shop/work-orders/${u.workOrderId}`} className="text-brand-strong hover:underline">{u.workOrderNumber}</Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
            <Panel title="Recent activity" actions={<Link to="/activity" className="text-xs text-brand-strong hover:underline">View all</Link>}>
              <ActivityList items={data.recentActivity.slice(0, 6)} />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
