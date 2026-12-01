/**
 * Seeds a Supabase project with the same fictional demo data used in memory mode.
 * Usage: set DEV_SUPABASE_URL + DEV_SUPABASE_SERVICE_ROLE_KEY (or the PROD_ pair) in
 * backend/.env, run the migration, then `npm run db:seed` (dev). For prod, set APP_ENV=production
 * first (PowerShell: `$env:APP_ENV="production"; npm run db:seed`). Refuses to run if data exists.
 */
import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env';
import { buildSeed } from '../data/seed';
import { toSnake } from '../lib/case';

async function main() {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    const p = env.appEnv === 'production' ? 'PROD' : 'DEV';
    throw new Error(`Set ${p}_SUPABASE_URL and ${p}_SUPABASE_SERVICE_ROLE_KEY in backend/.env`);
  }
  const sb = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { persistSession: false },
  });

  const { count, error: countErr } = await sb.from('units').select('id', { count: 'exact', head: true });
  if (countErr) throw countErr;
  if (count && count > 0) {
    console.log('Database already has data — skipping seed.');
    return;
  }

  const seed = buildSeed();
  const insert = async (table: string, rows: object[]) => {
    if (!rows.length) return;
    const { error } = await sb.from(table).insert(rows.map((r) => toSnake(r)));
    if (error) throw new Error(`${table}: ${error.message}`);
    console.log(`  ${table}: ${rows.length}`);
  };

  console.log('Seeding Supabase…');
  await insert('customers', seed.customers);
  await insert('units', seed.units);
  await insert('service_providers', seed.providers);
  await insert('parts', seed.parts);

  // Insert one at a time, oldest first, so the DB sequences assign the same
  // WO-/OTR- numbers as memory mode. `number` is left to the column default.
  const byCreated = <T extends { createdAt: string }>(a: T, b: T) => a.createdAt.localeCompare(b.createdAt);
  const partItems = seed.workOrders.flatMap((w) => w.parts);
  for (const { parts: _p, number: _n, incidentId: _i, ...wo } of [...seed.workOrders].sort(byCreated)) {
    await insert('work_orders', [wo]);
  }
  await insert('work_order_parts', partItems);
  for (const { number: _n, ...inc } of [...seed.incidents].sort(byCreated)) {
    await insert('incidents', [inc]);
  }
  // Link work orders back to their incidents now that both exist.
  for (const wo of seed.workOrders.filter((w) => w.incidentId)) {
    const { error } = await sb.from('work_orders').update({ incident_id: wo.incidentId }).eq('id', wo.id);
    if (error) throw error;
  }
  await insert('incident_events', seed.incidentEvents);
  await insert('rail_alerts', seed.railAlerts);
  await insert('rail_readings', seed.railReadings);
  await insert('activity', seed.activity);
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
