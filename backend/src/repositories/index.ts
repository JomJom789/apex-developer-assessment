import { createClient } from '@supabase/supabase-js';
import type { Env } from '../config/env';
import { MemoryRepository } from './memoryRepository';
import { SupabaseRepository } from './supabaseRepository';
import type { Repository } from './types';

export type * from './types';

export function createRepository(env: Env): Repository {
  if (env.dataSource === 'supabase') {
    const client = createClient(env.supabaseUrl!, env.supabaseServiceRoleKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return new SupabaseRepository(client);
  }
  return new MemoryRepository();
}
