const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });

export const formatMoney = (n: number) => money.format(n);

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = formatTime(iso);
  if (sameDay) return `Today ${time}`;
  return `${d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })} ${time}`;
}

/** "5 min ago", "in 20 min", "3 h ago". */
export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const diffMin = Math.round((Date.parse(iso) - now) / 60000);
  const abs = Math.abs(diffMin);
  let value: string;
  if (abs < 1) return 'just now';
  if (abs < 60) value = `${abs} min`;
  else if (abs < 60 * 24) value = `${Math.round(abs / 60)} h`;
  else value = `${Math.round(abs / 1440)} d`;
  return diffMin < 0 ? `${value} ago` : `in ${value}`;
}

/** Value for <input type="datetime-local"> from ISO and back. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

export function greeting(date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}
