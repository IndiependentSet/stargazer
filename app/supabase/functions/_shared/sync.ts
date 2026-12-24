import { database } from './database.ts';
import { json, reason, setting, type Deps } from './deps.ts';
import { refreshUser } from './refresh.ts';

/** What supabase-js sends with `functions.invoke`. */
const ALLOWED_HEADERS = 'authorization, x-client-info, apikey, content-type';
/** The database allows 10 calls in any 10 minutes. */
const RETRY_AFTER_S = 600;

/** A signed-in player asking for their own purchases to be read again, right after paying or from "Restore". Who they
    are comes from the session token alone: the body is never read. */
export async function handleSync(request: Request, deps: Deps): Promise<Response> {
  const origins = setting(deps, 'BILLING_ALLOWED_ORIGINS').split(',').map(o => o.trim().replace(/\/$/, '')).filter(Boolean);
  const key = setting(deps, 'REVENUECAT_SECRET_KEY');
  const db = database(deps);
  const origin = request.headers.get('Origin');
  const cors: Record<string, string> = { Vary: 'Origin' };
  if (origin !== null && origins.includes(origin)) {
    cors['Access-Control-Allow-Origin'] = origin;
    cors['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    cors['Access-Control-Allow-Headers'] = ALLOWED_HEADERS;
    cors['Access-Control-Expose-Headers'] = 'Retry-After';
  }
  const refuse = (status: number, error: string, headers: Record<string, string> = {}) =>
    json(status, { ok: false, error }, { ...cors, ...headers });

  if (origins.length === 0 || origins.includes('*') || !key || !db) {
    deps.log('error', 'sync refused: a setting is missing, or the allowed origins have a wildcard (see supabase/functions/README.md)');
    return refuse(500, 'not_configured');
  }
  if (origin !== null && !origins.includes(origin)) return refuse(403, 'origin_not_allowed');
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return refuse(405, 'method_not_allowed', { Allow: 'POST, OPTIONS' });

  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token) return refuse(401, 'signed_out');
  try {
    const user = await db.userOfToken(token);
    if (!user) return refuse(401, 'signed_out');
    const claim = await db.claimSync(user);
    if (claim === 'no_profile') return refuse(409, 'no_profile');
    if (claim === 'refused') return refuse(429, 'too_many_requests', { 'Retry-After': String(RETRY_AFTER_S) });
    const result = await refreshUser(deps, db, key, user);
    if (result === 'deleted') return refuse(401, 'signed_out');
    if (result === 'no_profile') return refuse(409, 'no_profile');
    return json(200, { ok: true }, cors);
  } catch (error) {
    deps.log('error', `sync failed: ${reason(error)}`);
    return refuse(503, 'try_again');
  }
}
