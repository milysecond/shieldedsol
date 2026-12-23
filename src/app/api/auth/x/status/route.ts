import { NextRequest, NextResponse } from 'next/server';
import {
  getXOAuth2Config,
  isCronAuthorized,
  loadTokenRecord,
} from '@/lib/x-oauth2';

export const dynamic = 'force-dynamic';

function hasOAuth1(): boolean {
  return ['X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_TOKEN_SECRET'].every(
    (k) => !!process.env[k]?.trim()
  );
}

/** Connection status for X posting. Never returns token values. */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  const oauth2Configured = !!getXOAuth2Config();
  let rec = null;
  let storageError: string | undefined;
  try {
    rec = await loadTokenRecord();
  } catch (err) {
    storageError = err instanceof Error ? err.message.slice(0, 200) : 'storage error';
  }
  const oauth2Connected = oauth2Configured && !!rec;
  const mode = oauth2Connected ? 'oauth2' : hasOAuth1() ? 'oauth1' : 'none';
  return NextResponse.json(
    {
      connected: oauth2Connected || hasOAuth1(),
      username: rec?.username ?? null,
      expiresAt: rec?.expiresAt != null ? new Date(rec.expiresAt).toISOString() : null,
      hasRefreshToken: !!rec?.refreshToken,
      scope: rec?.scope ?? null,
      oauth2Configured,
      mode,
      ...(storageError ? { storageError } : {}),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
