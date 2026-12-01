/**
 * Creates one confirmed sample login per role in the DEV Supabase project.
 * Usage (from repo root): `npm run db:seed-users -w backend`
 *
 * - Refuses to run against production.
 * - Passwords are random and written ONLY to backend/seed-users.local.md (gitignored).
 * - Safe to re-run: existing sample users get a fresh password and their role re-applied.
 */
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import type { Role } from '@apex/shared';
import { env } from '../config/env';

const SAMPLE_USERS: { email: string; fullName: string; role: Role }[] = [
  { email: 'owner@apex-demo.test', fullName: 'Olivia Owner', role: 'owner' },
  { email: 'dispatcher@apex-demo.test', fullName: 'Dana Dispatcher', role: 'dispatcher' },
  { email: 'technician@apex-demo.test', fullName: 'Theo Technician', role: 'technician' },
];

const OUT_FILE = 'seed-users.local.md';

function generatePassword(): string {
  // 18 random bytes -> 24 URL-safe chars, plus a fixed suffix so it meets any complexity rule.
  return `${randomBytes(18).toString('base64url')}-Aa1`;
}

async function main() {
  if (env.appEnv === 'production') {
    throw new Error('Refusing to create sample users in production.');
  }
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw new Error('Set DEV_SUPABASE_URL and DEV_SUPABASE_SERVICE_ROLE_KEY in backend/.env');
  }
  const sb = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, { auth: { persistSession: false } });

  // Find existing sample users (small project: one page is enough).
  const { data: list, error: listErr } = await sb.auth.admin.listUsers({ perPage: 1000 });
  if (listErr) throw listErr;
  const existing = new Map(list.users.map((u) => [u.email?.toLowerCase(), u.id]));

  const rows: string[] = [];
  for (const u of SAMPLE_USERS) {
    const password = generatePassword();
    let id = existing.get(u.email);
    if (id) {
      const { error } = await sb.auth.admin.updateUserById(id, { password, email_confirm: true });
      if (error) throw new Error(`${u.email}: ${error.message}`);
      console.log(`  updated  ${u.email}`);
    } else {
      const { data, error } = await sb.auth.admin.createUser({
        email: u.email,
        password,
        email_confirm: true,
        user_metadata: { full_name: u.fullName },
      });
      if (error) throw new Error(`${u.email}: ${error.message}`);
      id = data.user.id;
      console.log(`  created  ${u.email}`);
    }
    // The sign-up trigger creates the profile as technician; set the intended role.
    const { error: roleErr } = await sb
      .from('profiles')
      .upsert({ id, email: u.email, full_name: u.fullName, role: u.role }, { onConflict: 'id' });
    if (roleErr) throw new Error(`${u.email} role: ${roleErr.message}`);
    rows.push(`| ${u.role} | ${u.email} | \`${password}\` |`);
  }

  writeFileSync(
    OUT_FILE,
    [
      '# Sample logins (DEV only — do not commit)',
      '',
      `Project: ${env.supabaseUrl}`,
      'Sign in at https://apex-command-centre-dev-h87z.onrender.com or http://localhost:5173',
      '',
      '| Role | Email | Password |',
      '| --- | --- | --- |',
      ...rows,
      '',
      'Re-run `npm run db:seed-users -w backend` to rotate these passwords.',
      '',
    ].join('\n'),
  );
  console.log(`Done. Credentials written to backend/${OUT_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
