import { Plus } from 'lucide-react';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { can, ISSUE_TYPE_LABEL, type Incident } from '@apex/shared';
import { useIncidentList, useLookups } from '../../api/resources';
import { Card, DataView, RowActions, useListState } from '../../components/data';
import { PageHeader } from '../../components/PageHeader';
import { APPS, Ident, IncidentStatusBadge, INCIDENT_STATUS_TONE } from '../../components/status';
import { Button, PriorityBadge } from '../../components/ui';
import { formatTime, relativeTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { useDialog } from '../../lib/useDialog';
import { INCIDENT_STATUS_OPTIONS, ISSUE_OPTIONS, PRIORITY_OPTIONS } from '../shared/options';
import { IncidentDrawer } from './IncidentDrawer';
import { IncidentFormModal } from './incidentForms';

export function OtrPage() {
  const { actor } = useSession();
  const l = useLookups();
  const [params, setParams] = useSearchParams();
  const openId = params.get('incident');
  const list = useListState({ storageKey: 'incidents', defaultSort: 'createdAt', filterKeys: ['status', 'priority', 'issueType'] });
  const query = useIncidentList(list.apiParams);
  const dlg = useDialog<'create' | 'edit', Incident>();

  useEffect(() => {
    if (params.get('new') === '1') {
      dlg.open('create');
      params.delete('new');
      setParams(params, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openIncident = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('incident', id);
    else next.delete('incident');
    setParams(next);
  };

  const eta = (i: Incident) => {
    if (!i.etaAt || !['dispatched', 'en_route'].includes(i.status)) return null;
    const late = Date.parse(i.etaAt) < Date.now();
    return <span className={late ? 'text-apex' : 'text-muted'}>ETA {formatTime(i.etaAt)}{late ? ' · overdue' : ''}</span>;
  };

  const actions = (i: Incident) => (
    <RowActions
      onView={() => openIncident(i.id)}
      onEdit={can(actor.role, 'incident:update') ? () => dlg.open('edit', i) : undefined}
      lock={{ resource: 'incident', id: i.id }}
      editDisabled={['resolved', 'sent_to_shop', 'cancelled'].includes(i.status) ? 'Closed incidents cannot be edited' : false}
    />
  );
  const Icon = APPS.otr.icon;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader icon={<Icon className="size-5" />} title="Apex OTR" description="Roadside breakdowns: log, dispatch, track, hand off to the shop." />
      <DataView
        list={list}
        query={query}
        getId={(i) => i.id}
        onRowClick={(i) => openIncident(i.id)}
        rowActions={actions}
        searchPlaceholder="Search number, driver, location…"
        filters={[
          { key: 'status', label: 'Status', options: INCIDENT_STATUS_OPTIONS },
          { key: 'priority', label: 'Priority', options: PRIORITY_OPTIONS },
          { key: 'issueType', label: 'Issue', options: ISSUE_OPTIONS },
        ]}
        sortOptions={[
          { value: 'createdAt', label: 'Logged' },
          { value: 'priority', label: 'Priority' },
          { value: 'updatedAt', label: 'Last updated' },
          { value: 'number', label: 'Number' },
          { value: 'status', label: 'Status' },
        ]}
        columns={[
          {
            key: 'number',
            header: 'Incident',
            sortKey: 'number',
            render: (i) => (
              <span className="flex items-baseline gap-2">
                <Ident>{i.number}</Ident>
                <span className="ident text-[15px] text-muted">{l.unitNumber(i.unitId)}</span>
              </span>
            ),
          },
          {
            key: 'issue',
            header: 'Issue & location',
            hideBelow: 'md',
            render: (i) => (
              <div className="max-w-sm">
                <p className="text-[13px]">{ISSUE_TYPE_LABEL[i.issueType]}</p>
                <p className="truncate text-xs text-faint">{i.location}</p>
              </div>
            ),
          },
          { key: 'status', header: 'Status', sortKey: 'status', render: (i) => <div className="flex flex-col gap-1"><IncidentStatusBadge status={i.status} /><span className="text-xs">{eta(i)}</span></div> },
          { key: 'priority', header: 'Priority', sortKey: 'priority', render: (i) => <PriorityBadge priority={i.priority} /> },
          { key: 'provider', header: 'Provider', hideBelow: 'lg', render: (i) => l.provider(i.providerId)?.name ?? <span className="text-apex">Unassigned</span> },
          { key: 'logged', header: 'Logged', sortKey: 'createdAt', hideBelow: 'lg', render: (i) => <span className="text-[13px] text-muted">{relativeTime(i.createdAt)}</span> },
        ]}
        renderCard={(i) => (
          <Card
            onClick={() => openIncident(i.id)}
            accent={i.priority === 'critical' ? 'red' : (INCIDENT_STATUS_TONE[i.status] === 'neutral' ? 'none' : (INCIDENT_STATUS_TONE[i.status] as 'red'))}
            title={<span className="flex items-baseline gap-2"><Ident className="text-xl">{i.number}</Ident><span className="ident text-base text-muted">{l.unitNumber(i.unitId)}</span></span>}
            subtitle={`${ISSUE_TYPE_LABEL[i.issueType]} · ${i.driverName}`}
            badges={<><IncidentStatusBadge status={i.status} /><PriorityBadge priority={i.priority} /></>}
            meta={<div className="flex justify-between gap-2"><span className="truncate">{l.provider(i.providerId)?.name ?? 'No provider yet'}</span>{eta(i) ?? <span>{relativeTime(i.createdAt)}</span>}</div>}
            actions={actions(i)}
          >
            <p className="line-clamp-2 text-muted">{i.location}</p>
          </Card>
        )}
        toolbarActions={
          can(actor.role, 'incident:create') && (
            <Button data-tour="otr-add" variant="primary" size="sm" icon={<Plus className="size-4" />} onClick={() => dlg.open('create')}>
              <span className="hidden sm:inline">Log breakdown</span>
              <span className="sm:hidden">Log</span>
            </Button>
          )
        }
        empty={{ title: 'No roadside calls', body: 'Log a breakdown when a driver calls in.' }}
      />

      {openId && <IncidentDrawer id={openId} onClose={() => openIncident(null)} />}
      {dlg.is('create') && <IncidentFormModal onClose={dlg.close} onCreated={(i) => openIncident(i.id)} />}
      {dlg.is('edit') && dlg.item && <IncidentFormModal incident={dlg.item} onClose={dlg.close} />}
    </div>
  );
}
