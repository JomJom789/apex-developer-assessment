import { Activity } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ActivityItem } from '@apex/shared';
import { useActivity, useLookups } from '../../api/resources';
import { PageHeader } from '../../components/PageHeader';
import { APPS } from '../../components/status';
import { EmptyState, ErrorNote, Loading, Panel } from '../../components/ui';
import { formatDateTime } from '../../lib/format';

export function hrefFor(a: ActivityItem): string | null {
  if (a.entityType === 'work_order') return `/shop/work-orders/${a.entityId}`;
  if (a.entityType === 'incident') return `/otr?incident=${a.entityId}`;
  if (a.entityType === 'rail_alert') return a.unitId ? `/rail?unit=${a.unitId}` : '/rail';
  return null;
}

export function ActivityList({ items }: { items: ActivityItem[] }) {
  const l = useLookups();
  if (!items.length) return <EmptyState title="No activity yet" />;
  return (
    <ol className="divide-y divide-line">
      {items.map((a) => {
        const app = a.app === 'platform' ? null : APPS[a.app];
        const Icon = app?.icon ?? Activity;
        const href = hrefFor(a);
        return (
          <li key={a.id} className="flex gap-3 px-4 py-3">
            <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
            <div className="min-w-0 flex-1 text-sm">
              {href ? <Link to={href} className="hover:underline">{a.message}</Link> : <p>{a.message}</p>}
              <p className="text-xs text-faint">
                {a.actor} · {formatDateTime(a.at)}
                {a.unitId && <> · <Link to={`/units/${a.unitId}`} className="ident text-[13px] hover:text-fg">{l.unitNumber(a.unitId)}</Link></>}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function ActivityPage() {
  const { data, isPending, error } = useActivity();
  return (
    <div className="flex flex-col gap-5">
      <PageHeader icon={<Activity className="size-5" />} title="Activity" description="Everything that happened across Shop, Rail, OTR and AI, newest first." />
      <Panel>{isPending ? <Loading /> : error ? <div className="p-4"><ErrorNote error={error} /></div> : <ActivityList items={data ?? []} />}</Panel>
    </div>
  );
}
