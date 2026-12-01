import { useCallback, useState } from 'react';

/**
 * Tracks which dialog is open and for which record, e.g.
 *   const dlg = useDialog<'create' | 'edit' | 'delete' | 'view', Part>();
 *   dlg.open('edit', part)  ...  {dlg.is('edit') && <FormModal … />}
 */
export function useDialog<K extends string, T = undefined>() {
  const [state, setState] = useState<{ kind: K; item: T | null } | null>(null);
  const open = useCallback((kind: K, item: T | null = null) => setState({ kind, item }), []);
  const close = useCallback(() => setState(null), []);
  return {
    open,
    close,
    is: (kind: K) => state?.kind === kind,
    item: state?.item ?? null,
  };
}
