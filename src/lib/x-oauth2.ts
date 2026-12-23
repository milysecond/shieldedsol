// X API OAuth 2.0 Authorization Code + PKCE (S256) for @ShieldedSol.
// Tokens and short-lived PKCE state live in Turso (tables auto-created).
// Never log or return token values from this module's callers.

import { executePipeline, hasTurso } from '@/lib/db';

export const X_OAUTH2_ACCOUNT = 'shieldedsol';
export const X_OAUTH2_AUTHORIZE_URL = 'https://x.com/i/oauth2/authorize';
export const X_OAUTH2_TOKEN_URL = 'https://api.x.com/2/oauth2/token';
export const X_API_BASE = 'https://api.x.com';
export const DEFAULT_X_OAUTH2_REDIRECT_URI =
  'https://www.shieldedsol.com/api/auth/x/callback';
// `media` is the current scope for v2 media upload (`media.write` is a
// deprecated alias that still works on existing tokens).
export const X_OAUTH2_SCOPES =
  'tweet.read tweet.write users.read media offline.access';
const STATE_TTL_MS = 15 * 60 * 1000;
const REFRESH_SKEW_MS = 5 * 60 * 1000;

const TOKENS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS x_oauth_tokens (
  account TEXT PRIMARY KEY,
  access_token TEXT NOT NULL,
  refresh_token TEXT,
  expires_at INTEGER,
  scope TEXT,
  username TEXT,
  updated_at INTEGER NOT NULL
)`;

const STATES_TABLE_SQL = `CREATE TABLE IF NOT EXISTS x_oauth_states (
  state TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  created_at INTEGER NOT NULL
)`;

export interface XOAuth2Config {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface XOAuth2TokenRecord {
  account: string;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number | null;
  scope: string | null;
  username: string | null;
  updatedAt: number;
}

export function getXOAuth2Config(): XOAuth2Config | null {
  const clientId = process.env.X_OAUTH2_CLIENT_ID?.trim();
  const clientSecret = process.env.X_OAUTH2_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  const redirectUri =
    process.env.X_OAUTH2_REDIRECT_URI?.trim() || DEFAULT_X_OAUTH2_REDIRECT_URI;
  return { clientId, clientSecret, redirectUri };
}

export function isXOAuth2Configured(): boolean {
  return !!process.env.X_OAUTH2_CLIENT_ID?.trim();
}

export function expectedXUsername(): string {
  return (
    process.env.X_EXPECTED_USERNAME?.trim() || 'ShieldedSol'
  ).replace(/^@/, '');
}

/** Secret values that must be redacted from any error surfaced to callers. */
export function xOAuth2Secrets(): string[] {
  return [
    process.env.X_OAUTH2_CLIENT_ID?.trim() || '',
    process.env.X_OAUTH2_CLIENT_SECRET?.trim() || '',
  ].filter(Boolean);
}

export function redact(value: string, secrets: string[]): string {
  let out = value;
  for (const s of secrets) {
    if (s && s.length >= 4) out = out.split(s).join('[redacted]');
  }
  return out.slice(0, 500);
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomUrlSafe(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

export async function pkceChallengeS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier) as BufferSource
  );
  return base64Url(new Uint8Array(digest));
}

/** Constant-time-ish string compare for the gate secret. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Accepts Authorization: Bearer, x-cron-secret header, or ?secret=. */
export function isCronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = request.headers.get('authorization') || '';
  if (auth.startsWith('Bearer ') && safeEqual(auth.slice(7).trim(), secret)) {
    return true;
  }
  const header = request.headers.get('x-cron-secret');
  if (header && safeEqual(header.trim(), secret)) return true;
  const q = new URL(request.url).searchParams.get('secret');
  if (q && safeEqual(q, secret)) return true;
  return false;
}

async function ensureTables(kind: 'tokens' | 'states' | 'both') {
  const stmts: { sql: string }[] = [];
  if (kind !== 'states') stmts.push({ sql: TOKENS_TABLE_SQL });
  if (kind !== 'tokens') stmts.push({ sql: STATES_TABLE_SQL });
  await executePipeline(stmts);
}

function str(v: unknown): string | null {
  return v == null ? null : String(v);
}
function num(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export async function loadTokenRecord(
  account = X_OAUTH2_ACCOUNT
): Promise<XOAuth2TokenRecord | null> {
  if (!hasTurso()) return null;
  await ensureTables('tokens');
  const results = await executePipeline([
    {
      sql: 'SELECT account, access_token, refresh_token, expires_at, scope, username, updated_at FROM x_oauth_tokens WHERE account = ?',
      args: [account],
    },
  ]);
  const row = results[0]?.[0];
  if (!row || !row.access_token) return null;
  return {
    account: String(row.account),
    accessToken: String(row.access_token),
    refreshToken: str(row.refresh_token),
    expiresAt: num(row.expires_at),
    scope: str(row.scope),
    username: str(row.username),
    updatedAt: num(row.updated_at) ?? 0,
  };
}

export async function saveTokenRecord(rec: {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number | null;
  scope: string | null;
  username: string | null;
  account?: string;
}): Promise<void> {
  await ensureTables('tokens');
  await executePipeline([
    {
      sql: `INSERT INTO x_oauth_tokens (account, access_token, refresh_token, expires_at, scope, username, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(account) DO UPDATE SET
          access_token = excluded.access_token,
          refresh_token = excluded.refresh_token,
          expires_at = excluded.expires_at,
          scope = excluded.scope,
          username = COALESCE(excluded.username, x_oauth_tokens.username),
          updated_at = excluded.updated_at`,
      args: [
        rec.account ?? X_OAUTH2_ACCOUNT,
        rec.accessToken,
        rec.refreshToken,
        rec.expiresAt,
        rec.scope,
        rec.username,
        Date.now(),
      ],
    },
  ]);
}

export async function saveOAuthState(
  state: string,
  codeVerifier: string
): Promise<void> {
  await ensureTables('states');
  const now = Date.now();
  await executePipeline([
    {
      sql: 'DELETE FROM x_oauth_states WHERE created_at < ?',
      args: [now - STATE_TTL_MS],
    },
    {
      sql: 'INSERT INTO x_oauth_states (state, code_verifier, created_at) VALUES (?, ?, ?)',
      args: [state, codeVerifier, now],
    },
  ]);
}

/** Returns the code_verifier for a valid, unexpired state and deletes it (single use). */
export async function consumeOAuthState(state: string): Promise<string | null> {
  if (!hasTurso() || !state) return null;
  await ensureTables('states');
  const results = await executePipeline([
    {
      sql: 'SELECT code_verifier, created_at FROM x_oauth_states WHERE state = ?',
      args: [state],
    },
    { sql: 'DELETE FROM x_oauth_states WHERE state = ?', args: [state] },
    {
      sql: 'DELETE FROM x_oauth_states WHERE created_at < ?',
      args: [Date.now() - STATE_TTL_MS],
    },
  ]);
  const row = results[0]?.[0];
  if (!row) return null;
  const createdAt = num(row.created_at) ?? 0;
  if (Date.now() - createdAt > STATE_TTL_MS) return null;
  return str(row.code_verifier);
}

export function buildAuthorizeUrl(
  config: XOAuth2Config,
  state: string,
  codeChallenge: string
): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: X_OAUTH2_SCOPES,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
  return `${X_OAUTH2_AUTHORIZE_URL}?${params.toString()}`;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
}

export class XOAuth2Error extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'XOAuth2Error';
    this.status = status;
  }
}

async function tokenRequest(
  config: XOAuth2Config,
  body: Record<string, string>
): Promise<TokenResponse> {
  const basic = btoa(`${config.clientId}:${config.clientSecret}`);
  const res = await fetch(X_OAUTH2_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams(body).toString(),
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = { error_description: text };
  }
  if (!res.ok || typeof json.access_token !== 'string') {
    const detail = String(
      json.error_description ?? json.error ?? json.detail ?? ''
    );
    throw new XOAuth2Error(
      `X token endpoint failed (HTTP ${res.status})${
        detail ? `: ${redact(detail, [...xOAuth2Secrets(), ...Object.values(body)])}` : ''
      }`,
      res.status
    );
  }
  return json as TokenResponse;
}

export async function exchangeAuthorizationCode(
  config: XOAuth2Config,
  code: string,
  codeVerifier: string
): Promise<TokenResponse> {
  return tokenRequest(config, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.redirectUri,
    code_verifier: codeVerifier,
    client_id: config.clientId,
  });
}

export async function refreshAccessToken(
  config: XOAuth2Config,
  refreshToken: string
): Promise<TokenResponse> {
  return tokenRequest(config, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: config.clientId,
  });
}

export function expiresAtFrom(expiresIn: unknown): number | null {
  const n = Number(expiresIn);
  return Number.isFinite(n) && n > 0 ? Date.now() + n * 1000 : null;
}

export async function fetchMe(
  accessToken: string
): Promise<{ id: string; username: string; name?: string } | null> {
  const res = await fetch(`${X_API_BASE}/2/users/me`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new XOAuth2Error(`GET /2/users/me failed (HTTP ${res.status})`, res.status);
  }
  const json = (await res.json()) as { data?: { id?: string; username?: string; name?: string } };
  if (!json.data?.id || !json.data?.username) return null;
  return { id: json.data.id, username: json.data.username, name: json.data.name };
}

/**
 * Returns a usable OAuth 2.0 user access token, refreshing (and persisting the
 * rotated refresh token) when it is expired or within 5 minutes of expiry.
 * Returns null when OAuth 2.0 isn't configured or no token is stored.
 */
export async function getValidXAccessToken(): Promise<string | null> {
  const config = getXOAuth2Config();
  if (!config || !hasTurso()) return null;
  const rec = await loadTokenRecord();
  if (!rec) return null;

  const now = Date.now();
  const needsRefresh =
    rec.expiresAt != null && rec.expiresAt - now <= REFRESH_SKEW_MS;
  if (!needsRefresh) return rec.accessToken;
  if (!rec.refreshToken) {
    // Can't refresh; use it if it hasn't actually expired yet.
    return rec.expiresAt != null && rec.expiresAt > now ? rec.accessToken : null;
  }

  try {
    const refreshed = await refreshAccessToken(config, rec.refreshToken);
    const accessToken = refreshed.access_token!;
    await saveTokenRecord({
      accessToken,
      // X rotates refresh tokens; keep the old one only if none was returned.
      refreshToken: refreshed.refresh_token || rec.refreshToken,
      expiresAt: expiresAtFrom(refreshed.expires_in),
      scope: refreshed.scope ?? rec.scope,
      username: rec.username,
    });
    return accessToken;
  } catch (err) {
    // A concurrent request may have rotated the refresh token already.
    const latest = await loadTokenRecord().catch(() => null);
    if (
      latest &&
      latest.updatedAt > rec.updatedAt &&
      (latest.expiresAt == null || latest.expiresAt > Date.now())
    ) {
      return latest.accessToken;
    }
    if (rec.expiresAt != null && rec.expiresAt > Date.now()) return rec.accessToken;
    console.error(
      'X OAuth2 refresh failed:',
      err instanceof Error ? err.message : 'unknown error'
    );
    return null;
  }
}
