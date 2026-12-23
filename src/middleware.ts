import { NextRequest, NextResponse } from 'next/server';

/**
 * HTML for the dashboard and protocol pages is force-dynamic (live numbers)
 * but the Turso snapshot itself is cached ~90s. Allow the edge to reuse the
 * rendered HTML for a short window, and serve stale while a new one renders.
 */
const HTML_CACHE =
  'public, s-maxage=60, stale-while-revalidate=300, stale-if-error=600';

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const res = NextResponse.next();
  if (
    pathname === '/' ||
    pathname.startsWith('/p/') ||
    pathname === '/compare' ||
    pathname === '/shielded-sol-usdc' ||
    pathname === '/llms.txt' ||
    pathname === '/llms-full.txt' ||
    pathname === '/sitemap.xml'
  ) {
    res.headers.set('Cache-Control', HTML_CACHE);
    res.headers.set('CDN-Cache-Control', HTML_CACHE);
  }
  return res;
}

export const config = {
  matcher: ['/', '/p/:path*', '/compare', '/shielded-sol-usdc', '/llms.txt', '/llms-full.txt', '/sitemap.xml'],
};
