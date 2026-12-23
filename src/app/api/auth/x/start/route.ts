import { NextRequest, NextResponse } from 'next/server';
import {
  buildAuthorizeUrl,
  getXOAuth2Config,
  isCronAuthorized,
  pkceChallengeS256,
  randomUrlSafe,
  saveOAuthState,
} from '@/lib/x-oauth2';
import { hasTurso } from '@/lib/db';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** Begins the X OAuth 2.0 PKCE flow. Gated by CRON_SECRET. */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE });
  }
  const config = getXOAuth2Config();
  if (!config) {
    return NextResponse.json(
      { error: 'X OAuth 2.0 not configured', missing: ['X_OAUTH2_CLIENT_ID', 'X_OAUTH2_CLIENT_SECRET'].filter((k) => !process.env[k]?.trim()) },
      { status: 503, headers: NO_STORE }
    );
  }
  if (!hasTurso()) {
    return NextResponse.json({ error: 'Turso is not configured' }, { status: 503, headers: NO_STORE });
  }

  const state = randomUrlSafe(32);
  const codeVerifier = randomUrlSafe(64);
  const challenge = await pkceChallengeS256(codeVerifier);
  await saveOAuthState(state, codeVerifier);

  return NextResponse.redirect(buildAuthorizeUrl(config, state, challenge), {
    status: 302,
    headers: NO_STORE,
  });
}
