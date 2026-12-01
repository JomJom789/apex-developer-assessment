import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ZodType } from 'zod';
import type { LockResource } from '@apex/shared';
import { EntityLockBadges, LockBadge } from '../../realtime/LockBadge';
import { useEditSession, useLockedByOther } from '../../realtime/useWorkOrderLock';
import type { createResource } from '../../api/createResource';
import { DataView, RowActions, useListState, type Column, type FilterConfig, type SortOption } from '../../components/data';
import { ConfirmModal, DetailsModal, FormModal, type DetailSection, type FormField, type FormValues } from '../../components/modal';
import { Button } from '../../components/ui';
import { useDialog } from '../../lib/useDialog';

type Resource<T extends { id: string }> = ReturnType<typeof createResource<T, never, never>>;

export interface CatalogListProps<T extends { id: string }> {
  /** Generic CRUD hooks from createResource(). */
  api: Resource<T>;
  entity: string;
  /** Which edit lock protects these rows while someone edits one. */
  lockResource: Extract<LockResource, 'part' | 'unit' | 'customer'>;
  storageKey: string;
  defaultSort: string;
  defaultOrder?: 'asc' | 'desc';
  sortOptions: SortOption[];
  filters?: FilterConfig[];
  searchPlaceholder: string;
  columns: Column<T>[];
  renderCard: (row: T, actions: ReactNode, onView: () => void) => ReactNode;
  /** Form shared by Create and Edit. */
  fields: FormField[];
  emptyValues: FormValues;
  toValues: (row: T) => FormValues;
  createSchema: ZodType;
  title: (row: T) => ReactNode;
  details: (row: T) => DetailSection[];
  canManage: boolean;
  deleteMessage?: (row: T) => ReactNode;
}

/**
 * Complete CRUD screen for simple master data (parts, units, customers):
 * DataView (table/grid, search, sort, filter, pagination) + FormModal for
 * create/edit + DetailsModal + ConfirmModal for delete, with toasts.
 */
export function CatalogList<T extends { id: string }>(p: CatalogListProps<T>) {
  const list = useListState({
    storageKey: p.storageKey,
    defaultSort: p.defaultSort,
    defaultOrder: p.defaultOrder ?? 'asc',
    filterKeys: p.filters?.map((f) => f.key),
  });
  const query = p.api.useList(list.apiParams);
  const create = p.api.useCreate();
  const update = p.api.useUpdate();
  const remove = p.api.useRemove();
  const dlg = useDialog<'create' | 'edit' | 'view' | 'delete', T>();

  const actions = (row: T) => (
    <RowActions
      onView={() => dlg.open('view', row)}
      onEdit={p.canManage ? () => dlg.open('edit', row) : undefined}
      onDelete={p.canManage ? () => dlg.open('delete', row) : undefined}
      lock={{ resource: p.lockResource, id: row.id }}
    />
  );

  return (
    <>
      <DataView
        list={list}
        query={query}
        getId={(r) => r.id}
        columns={p.columns}
        renderCard={(r) => p.renderCard(r, actions(r), () => dlg.open('view', r))}
        rowActions={actions}
        onRowClick={(r) => dlg.open('view', r)}
        sortOptions={p.sortOptions}
        filters={p.filters}
        searchPlaceholder={p.searchPlaceholder}
        toolbarActions={
          p.canManage && (
            <Button variant="primary" size="sm" icon={<Plus className="size-4" />} onClick={() => dlg.open('create')}>
              <span className="hidden sm:inline">Add {p.entity}</span>
              <span className="sm:hidden">Add</span>
            </Button>
          )
        }
        empty={{ title: `No ${p.entity}s yet`, action: p.canManage && <Button size="sm" onClick={() => dlg.open('create')}>Add {p.entity}</Button> }}
      />

      {dlg.is('create') && (
        <FormModal
          mode="create"
          entity={p.entity}
          fields={p.fields}
          initialValues={p.emptyValues}
          schema={p.createSchema}
          onSubmit={(values) => create.mutateAsync(values as never)}
          onClose={dlg.close}
        />
      )}
      {dlg.is('edit') && dlg.item && (
        <LockedEditModal
          resource={p.lockResource}
          row={dlg.item}
          entity={p.entity}
          label={p.title(dlg.item)}
          fields={p.fields}
          initialValues={p.toValues(dlg.item)}
          schema={p.createSchema}
          onSubmit={(input) => update.mutateAsync({ id: dlg.item!.id, input: input as never })}
          onClose={dlg.close}
        />
      )}
      {dlg.is('view') && dlg.item && (
        <CatalogDetails
          resource={p.lockResource}
          id={dlg.item.id}
          title={p.title(dlg.item)}
          sections={p.details(dlg.item)}
          canManage={p.canManage}
          onClose={dlg.close}
          onEdit={() => dlg.open('edit', dlg.item!)}
          onDelete={() => dlg.open('delete', dlg.item!)}
        />
      )}
      {dlg.is('delete') && dlg.item && (
        <ConfirmModal
          title={`Delete this ${p.entity}?`}
          message={p.deleteMessage?.(dlg.item) ?? <>This permanently removes the {p.entity}. This can’t be undone.</>}
          confirmLabel={`Delete ${p.entity}`}
          onConfirm={() => remove.mutateAsync(dlg.item!.id)}
          onClose={dlg.close}
        />
      )}
    </>
  );
}

/** Edit form that holds the item's lock while open; others see a badge and cannot edit it. */
function LockedEditModal<T extends { id: string }>(p: {
  resource: Extract<LockResource, 'part' | 'unit' | 'customer'>;
  row: T;
  entity: string;
  label: ReactNode;
  fields: FormField[];
  initialValues: FormValues;
  schema: ZodType;
  onSubmit: (input: Record<string, unknown>) => Promise<unknown>;
  onClose: () => void;
}) {
  const session = useEditSession(p.resource, p.row.id, {
    label: typeof p.label === 'string' ? p.label : `this ${p.entity}`,
    onDenied: p.onClose,
  });
  if (!session.ready) return null;
  return (
    <FormModal
      mode="edit"
      entity={p.entity}
      subtitle="Locked for others while you edit"
      headerExtra={session.lock.lock && <LockBadge lock={session.lock.lock} />}
      fields={p.fields}
      initialValues={p.initialValues}
      schema={p.schema}
      onSubmit={async (values, changed) => {
        const input = Object.fromEntries(changed.map((k) => [k, (values as Record<string, unknown>)[k]]));
        return p.onSubmit(input);
      }}
      onClose={p.onClose}
    />
  );
}

/** Details view: shows who is editing, and disables Edit/Delete while it is locked. */
function CatalogDetails(p: {
  resource: Extract<LockResource, 'part' | 'unit' | 'customer'>;
  id: string;
  title: ReactNode;
  sections: DetailSection[];
  canManage: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const lockedBy = useLockedByOther(p.resource, p.id);
  const why = lockedBy ? `${lockedBy.userName} is editing this. It unlocks when they save.` : undefined;
  return (
    <DetailsModal
      title={
        <span className="flex flex-wrap items-center gap-2">
          {p.title}
          <EntityLockBadges resource={p.resource} id={p.id} compact={false} />
        </span>
      }
      sections={p.sections}
      onClose={p.onClose}
      footer={
        p.canManage && (
          <>
            <Button variant="ghost" onClick={p.onDelete} disabled={!!lockedBy} title={why}>
              Delete
            </Button>
            <Button variant="primary" onClick={p.onEdit} disabled={!!lockedBy} title={why}>
              Edit
            </Button>
          </>
        )
      }
    />
  );
}
