import { can, partSchema, type Part } from '@apex/shared';
import { partsApi, useReference } from '../../api/resources';
import { Card } from '../../components/data';
import { Ident } from '../../components/status';
import { Badge } from '../../components/ui';
import { formatMoney } from '../../lib/format';
import { useSession } from '../../lib/session';
import { CatalogList } from '../shared/CatalogList';

const StockBadge = ({ p }: { p: Part }) =>
  p.onHand <= 0 ? <Badge tone="red">Out of stock</Badge> : p.onHand <= p.reorderPoint ? <Badge tone="amber">Reorder</Badge> : <Badge tone="green">In stock</Badge>;

export function PartsInventory() {
  const { actor } = useSession();
  const { data } = useReference();
  const categories = [...new Set((data?.parts ?? []).map((p) => p.category))].sort();
  const categoryOptions = categories.map((c) => ({ value: c, label: c }));

  return (
    <CatalogList<Part>
      lockResource="part"
      api={partsApi as never}
      entity="part"
      storageKey="parts"
      defaultSort="partNumber"
      searchPlaceholder="Search part number, description, category…"
      sortOptions={[
        { value: 'partNumber', label: 'Part number' },
        { value: 'description', label: 'Description' },
        { value: 'category', label: 'Category' },
        { value: 'onHand', label: 'On hand' },
        { value: 'unitPrice', label: 'Price' },
      ]}
      filters={[{ key: 'category', label: 'Category', options: categoryOptions }]}
      columns={[
        { key: 'pn', header: 'Part', sortKey: 'partNumber', render: (p) => <div><Ident>{p.partNumber}</Ident><div className="text-[13px] text-muted">{p.description}</div></div> },
        { key: 'cat', header: 'Category', sortKey: 'category', hideBelow: 'md', render: (p) => p.category },
        { key: 'price', header: 'Price', sortKey: 'unitPrice', align: 'right', render: (p) => <span className="tabular">{formatMoney(p.unitPrice)}</span> },
        { key: 'stock', header: 'On hand', sortKey: 'onHand', align: 'right', render: (p) => <span className="tabular">{p.onHand} <span className="text-faint">/ {p.reorderPoint}</span></span> },
        { key: 'state', header: 'Stock', hideBelow: 'sm', render: (p) => <StockBadge p={p} /> },
      ]}
      renderCard={(p, actions, onView) => (
        <Card
          onClick={onView}
          accent={p.onHand <= p.reorderPoint ? 'amber' : 'none'}
          title={<Ident className="text-lg">{p.partNumber}</Ident>}
          subtitle={p.description}
          badges={<StockBadge p={p} />}
          meta={`${p.category} · reorder at ${p.reorderPoint}`}
          actions={actions}
        >
          <div className="flex items-end justify-between">
            <span className="tabular text-lg">{formatMoney(p.unitPrice)}</span>
            <span className="tabular text-muted">{p.onHand} on hand</span>
          </div>
        </Card>
      )}
      fields={[
        { name: 'partNumber', label: 'Part number', placeholder: 'e.g. BRK-4707Q-KIT' },
        { name: 'category', label: 'Category', placeholder: 'e.g. Brakes' },
        { name: 'description', label: 'Description', full: true },
        { name: 'unitPrice', label: 'Unit price ($)', type: 'number', step: '0.01' },
        { name: 'onHand', label: 'On hand', type: 'number', step: '1' },
        { name: 'reorderPoint', label: 'Reorder point', type: 'number', step: '1', hint: 'Flag for reorder at or below this level' },
      ]}
      emptyValues={{ partNumber: '', category: '', description: '', unitPrice: '', onHand: '0', reorderPoint: '0' }}
      toValues={(p) => ({
        partNumber: p.partNumber,
        category: p.category,
        description: p.description,
        unitPrice: String(p.unitPrice),
        onHand: String(p.onHand),
        reorderPoint: String(p.reorderPoint),
      })}
      createSchema={partSchema}
      title={(p) => <Ident className="text-2xl">{p.partNumber}</Ident>}
      details={(p) => [
        {
          items: [
            { label: 'Description', value: p.description, full: true },
            { label: 'Category', value: p.category },
            { label: 'Unit price', value: formatMoney(p.unitPrice) },
            { label: 'On hand', value: p.onHand },
            { label: 'Reorder point', value: p.reorderPoint },
            { label: 'Stock status', value: <StockBadge p={p} /> },
          ],
        },
      ]}
      canManage={can(actor.role, 'catalog:manage')}
      deleteMessage={(p) => <>Remove <strong className="text-fg">{p.partNumber}</strong> from the catalogue? Parts already used on work orders can’t be deleted.</>}
    />
  );
}
