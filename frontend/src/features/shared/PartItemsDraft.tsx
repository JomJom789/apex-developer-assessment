import { Plus, Trash2 } from 'lucide-react';
import type { Part, PartItemInput } from '@apex/shared';
import { lineTotal } from '@apex/shared';
import { formatMoney } from '../../lib/format';
import { Input } from '../../components/ui';
import { PartPicker } from './PartPicker';

/**
 * Editable list of part items BEFORE a work order exists (hand-off from OTR or
 * Rail, or a new walk-in). Saved together with the new work order.
 */
export function PartItemsDraft({
  items,
  onChange,
  parts,
}: {
  items: PartItemInput[];
  onChange: (items: PartItemInput[]) => void;
  parts: Part[];
}) {
  const update = (i: number, patch: Partial<PartItemInput>) => onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const add = (p: Part) => {
    const existing = items.findIndex((it) => it.partId === p.id);
    if (existing >= 0) return update(existing, { quantity: Number(items[existing].quantity) + 1 });
    onChange([...items, { partId: p.id, description: p.description, quantity: 1, unitPrice: p.unitPrice }]);
  };

  return (
    <div className="flex flex-col gap-2">
      {items.length > 0 && (
        <ul className="divide-y divide-line rounded-md border border-line">
          {items.map((it, i) => {
            const part = parts.find((p) => p.id === it.partId);
            const short = part && part.onHand < Number(it.quantity);
            return (
              <li key={`${it.partId}-${i}`} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="ident text-[15px]">{part?.partNumber ?? 'Non-stock'}</div>
                  <div className="truncate text-xs text-muted">
                    {it.description}
                    {short && <span className="text-amber"> · only {part.onHand} in stock</span>}
                  </div>
                </div>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  aria-label="Quantity"
                  className="h-8 w-16"
                  value={String(it.quantity)}
                  onChange={(e) => update(i, { quantity: Number(e.target.value) })}
                />
                <span className="w-20 text-right text-sm tabular">{formatMoney(lineTotal({ quantity: Number(it.quantity), unitPrice: Number(it.unitPrice) }))}</span>
                <button
                  type="button"
                  onClick={() => onChange(items.filter((_, j) => j !== i))}
                  className="rounded p-1.5 text-muted hover:bg-raised hover:text-apex"
                  aria-label={`Remove ${it.description}`}
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <PartPicker parts={parts} onPick={add} placeholder="Add a part from inventory…" icon={<Plus className="size-4" />} />
    </div>
  );
}
