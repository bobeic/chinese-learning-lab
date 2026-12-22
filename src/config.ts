import type { SyncServer } from './lib/sync'

/**
 * The Supabase project used for sync. Both values are public by design: the key is
 * the "publishable" (or legacy "anon") key, and the database only answers to the two
 * functions in supabase/setup.sql, which need your private sync code.
 * Never put the secret / service_role key here.
 */
const SUPABASE_URL = ''
const SUPABASE_KEY = ''

export const SYNC_SERVER: SyncServer | null = SUPABASE_URL && SUPABASE_KEY ? { url: SUPABASE_URL, key: SUPABASE_KEY } : null
