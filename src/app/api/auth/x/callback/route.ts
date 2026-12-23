import { NextRequest, NextResponse } from 'next/server';
import {
  consumeOAuthState,
  exchangeAuthorizationCode,
  expectedXUsername,
  expiresAtFrom,
  fetchMe,
  getXOAuth2Config,
  saveTokenRecord,
} from '@/lib/x-oauth2';

export const dynamic = 'force-dynamic';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string
  );
}

function page(title: string, body: string, status: number) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>body{font-family:Inter,system-ui,sans-serif;background:#0b0b0f;color:#eee;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}main{max-width:32rem;padding:2rem;border:1px solid #2a2a33;border-radius:12px;background:#14141a}h1{font-size:1.3rem;margin-top:0}p{line-height:1.5;color:#bbb}</style></head><body><main><h1>${esc(title)}</h1>${body}</main></body></html>`;
  return new NextResponse(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function fail(message: string, status: number) {
  return page('X connection failed', `<p>${esc(message)}</p>`, status);
}

/** OAuth 2.0 redirect target registered in the X Developer Console. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const state = params.get('state') || '';
  const code = params.get('code') || '';
  const oauthError = params.get('error');

  if (!state) return fail('Missing or invalid state. Start again from /api/auth/x/start.', 400);

  let codeVerifier: string | null = null;
  try {
    codeVerifier = await consumeOAuthState(state);
  } catch (err) {
    console.error('X OAuth2 state lookup failed:', err instanceof Error ? err.message : err);
    return fail('Could not validate the login state.', 500);
  }
  if (!codeVerifier) {
    return fail('Missing, expired or already-used state. Start again from /api/auth/x/start.', 400);
  }
  if (oauthError) {
    return fail(`X returned an error: ${oauthError.slice(0, 80)}`, 400);
  }
  if (!code) return fail('Missing authorization code.', 400);

  const config = getXOAuth2Config();
  if (!config) return fail('X OAuth 2.0 client is not configured on the server.', 503);

  try {
    const tokens = await exchangeAuthorizationCode(config, code, codeVerifier);
    const accessToken = tokens.access_token!;
    const me = await fetchMe(accessToken);
    if (!me) return fail('X did not return the authorized account.', 502);

    const expected = expectedXUsername();
    if (me.username.toLowerCase() !== expected.toLowerCase()) {
      return fail(
        `Authorized account @${me.username} is not the expected @${expected}. Nothing was saved. Sign in to X as @${expected} and try again.`,
        403
      );
    }

    await saveTokenRecord({
      accessToken,
      refreshToken: tokens.refresh_token ?? null,
      expiresAt: expiresAtFrom(tokens.expires_in),
      scope: tokens.scope ?? null,
      username: me.username,
    });

    const refreshNote = tokens.refresh_token
      ? 'Automatic token refresh is enabled.'
      : 'No refresh token was issued (offline.access scope missing); reconnect when it expires.';
    return page(
      `@${me.username} is connected`,
      `<p>ShieldedSol can now post to X as <strong>@${esc(me.username)}</strong> using OAuth 2.0.</p><p>${esc(refreshNote)}</p><p>Granted scopes: ${esc(tokens.scope || 'unknown')}</p>`,
      200
    );
  } catch (err) {
    console.error('X OAuth2 callback failed:', err instanceof Error ? err.message : err);
    return fail(err instanceof Error ? err.message : 'Token exchange failed.', 502);
  }
}
