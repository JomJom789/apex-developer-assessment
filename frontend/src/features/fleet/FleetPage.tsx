import { Users } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { can, customerSchema, unitSchema, UNIT_TYPE_LABEL, type Customer, type Unit } from '@apex/shared';
import { customersApi, unitsApi, useLookups } from '../../api/resources';
import { Card } from '../../components/data';
import { PageHeader } from '../../components/PageHeader';
import { Ident } from '../../components/status';
import { Badge, Tabs } from '../../components/ui';
import { useSession } from '../../lib/session';
import { CatalogList } from '../shared/CatalogList';
import { UNIT_TYPE_OPTIONS } from '../shared/options';

type Tab = 'units' | 'customers';

export function FleetPage() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'customers' ? 'customers' : 'units';
  return (
    <div className="flex flex-col gap-5">
      <PageHeader icon={<Users className="size-5" />} title="Fleet & customers" description="Trailers, rail reefers and the customers who own them. Shared by every Apex app." />
      <Tabs<Tab>
        value={tab}
        onChange={(t) => setParams(t === 'customers' ? { tab: 'customers' } : {})}
        items={[
          { value: 'units', label: 'Units' },
          { value: 'customers', label: 'Customers' },
        ]}
      />
      {tab === 'units' ? <UnitsList /> : <CustomersList />}
    </div>
  );
}

function UnitsList() {
  const { actor } = useSession();
  const l = useLookups();
  const customerOptions = (l.data?.customers ?? []).map((c) => ({ value: c.id, label: c.name }));
  return (
    <CatalogList<Unit>
      lockResource="unit"
      api={unitsApi as never}
      entity="unit"
      storageKey="units"
      defaultSort="unitNumber"
      searchPlaceholder="Search unit number, VIN, make…"
      sortOptions={[
        { value: 'unitNumber', label: 'Unit number' },
        { value: 'type', label: 'Type' },
        { value: 'year', label: 'Year' },
        { value: 'make', label: 'Make' },
      ]}
      filters={[
        { key: 'type', label: 'Type', options: UNIT_TYPE_OPTIONS },
        { key: 'customerId', label: 'Customer', options: customerOptions },
      ]}
      columns={[
        { key: 'unit', header: 'Unit', sortKey: 'unitNumber', render: (u) => <Link to={`/units/${u.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline"><Ident>{u.unitNumber}</Ident></Link> },
        { key: 'type', header: 'Type', sortKey: 'type', render: (u) => <Badge>{UNIT_TYPE_LABEL[u.type]}</Badge> },
        { key: 'cust', header: 'Customer', hideBelow: 'md', render: (u) => l.customer(u.customerId)?.name },
        { key: 'make', header: 'Make / model', sortKey: 'make', hideBelow: 'lg', render: (u) => `${u.year} ${u.make} ${u.model}` },
        { key: 'vin', header: 'VIN / mark', hideBelow: 'lg', render: (u) => <span className="font-mono text-xs text-muted">{u.vin}</span> },
      ]}
      renderCard={(u, actions, onView) => (
        <Card
          onClick={onView}
          title={<Ident className="text-2xl">{u.unitNumber}</Ident>}
          subtitle={l.customer(u.customerId)?.name}
          badges={<Badge>{UNIT_TYPE_LABEL[u.type]}</Badge>}
          meta={u.vin}
          actions={actions}
        >
          <p className="text-muted">{u.year} {u.make} {u.model}</p>
          <Link to={`/units/${u.id}`} onClick={(e) => e.stopPropagation()} className="mt-1 inline-block text-[13px] text-brand-strong hover:underline">
            Service timeline
          </Link>
        </Card>
      )}
      fields={[
        { name: 'unitNumber', label: 'Unit number', placeholder: 'e.g. TR-512' },
        { name: 'type', label: 'Type', type: 'select', options: UNIT_TYPE_OPTIONS },
        { name: 'customerId', label: 'Customer', type: 'select', options: customerOptions, full: true },
        { name: 'make', label: 'Make' },
        { name: 'model', label: 'Model' },
        { name: 'year', label: 'Year', type: 'number', step: '1' },
        { name: 'vin', label: 'VIN / reporting mark' },
      ]}
      emptyValues={{ unitNumber: '', type: 'dry_van', customerId: '', make: '', model: '', year: String(new Date().getFullYear()), vin: '' }}
      toValues={(u) => ({ unitNumber: u.unitNumber, type: u.type, customerId: u.customerId, make: u.make, model: u.model, year: String(u.year), vin: u.vin })}
      createSchema={unitSchema}
      title={(u) => <Ident className="text-2xl">{u.unitNumber}</Ident>}
      details={(u) => [
        {
          items: [
            { label: 'Type', value: UNIT_TYPE_LABEL[u.type] },
            { label: 'Customer', value: l.customer(u.customerId)?.name },
            { label: 'Make / model', value: `${u.year} ${u.make} ${u.model}` },
            { label: 'VIN / reporting mark', value: u.vin },
            { label: 'History', value: <Link className="text-brand-strong hover:underline" to={`/units/${u.id}`}>Open service timeline</Link> },
          ],
        },
      ]}
      canManage={can(actor.role, 'catalog:manage')}
      deleteMessage={(u) => <>Delete <strong className="text-fg">{u.unitNumber}</strong>? Units with service history (work orders, incidents, alerts) can’t be deleted.</>}
    />
  );
}

function CustomersList() {
  const { actor } = useSession();
  return (
    <CatalogList<Customer>
      lockResource="customer"
      api={customersApi as never}
      entity="customer"
      storageKey="customers"
      defaultSort="name"
      searchPlaceholder="Search company, contact, email…"
      sortOptions={[
        { value: 'name', label: 'Company' },
        { value: 'contactName', label: 'Contact' },
      ]}
      columns={[
        { key: 'name', header: 'Company', sortKey: 'name', render: (c) => <span className="font-medium">{c.name}</span> },
        { key: 'contact', header: 'Contact', sortKey: 'contactName', render: (c) => c.contactName },
        { key: 'phone', header: 'Phone', hideBelow: 'md', render: (c) => <a href={`tel:${c.phone}`} onClick={(e) => e.stopPropagation()} className="text-brand-strong hover:underline">{c.phone}</a> },
        { key: 'email', header: 'Email', hideBelow: 'lg', render: (c) => <span className="text-muted">{c.email}</span> },
      ]}
      renderCard={(c, actions, onView) => (
        <Card onClick={onView} title={<span className="font-semibold">{c.name}</span>} subtitle={c.contactName} meta={c.email} actions={actions}>
          <a href={`tel:${c.phone}`} onClick={(e) => e.stopPropagation()} className="text-brand-strong hover:underline">{c.phone}</a>
        </Card>
      )}
      fields={[
        { name: 'name', label: 'Company name', full: true },
        { name: 'contactName', label: 'Contact name' },
        { name: 'phone', label: 'Phone', type: 'tel' },
        { name: 'email', label: 'Email', type: 'email', full: true },
      ]}
      emptyValues={{ name: '', contactName: '', phone: '', email: '' }}
      toValues={(c) => ({ name: c.name, contactName: c.contactName, phone: c.phone, email: c.email })}
      createSchema={customerSchema}
      title={(c) => c.name}
      details={(c) => [{ items: [
        { label: 'Contact', value: c.contactName },
        { label: 'Phone', value: c.phone },
        { label: 'Email', value: c.email, full: true },
      ] }]}
      canManage={can(actor.role, 'catalog:manage')}
      deleteMessage={(c) => <>Delete <strong className="text-fg">{c.name}</strong>? Customers who still have units can’t be deleted.</>}
    />
  );
}
