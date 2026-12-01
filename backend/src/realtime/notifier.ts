import type { DataChangedEvent } from '@apex/shared';

/**
 * Controllers publish data changes through this interface. The Socket.io
 * implementation broadcasts them; tests use the no-op version.
 */
export interface Notifier {
  dataChanged(e: DataChangedEvent): void;
}

export const noopNotifier: Notifier = { dataChanged: () => {} };
