import { NextRequest, NextResponse } from 'next/server';
import {
  clientIp,
  getVisitorCounts,
  isBotUserAgent,
  recordVisit,
} from '@/lib/visitors';

export const dynamic = 'force-dynamic';

const WINDOWS = {
  current: 'unique visitors seen in the last 5 minutes',
  today: 'unique visitors seen in the last 24 hours (rolling)',
  week: 'unique visitors seen in the last 7 days (rolling)',
  month: 'unique visitors seen in the last 30 days (rolling)',
  total: 'all-time unique visitors since counting started',
};

const PRIVACY =
  'No cookies, no raw IPs stored. Visitors are counted by a truncated salted SHA-256 of IP + User-Agent; only JS-enabled browsers are counted and known bots are excluded.';

export async function GET() {
  try {
    const counts = await getVisitorCounts();
    if (!counts) {
      return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    }
    return NextResponse.json(
      { ...counts, windows: WINDOWS, privacy: PRIVACY },
      {
        headers: {
          'Cache-Control': 'public, max-age=20, s-maxage=20',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  } catch (err) {
    console.error('visitor counts failed:', err);
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const ua = req.headers.get('user-agent');
  // Same-origin browser calls only; cross-site posts are ignored.
  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  let crossSite = false;
  if (origin && host) {
    try {
      crossSite = new URL(origin).host !== host;
    } catch {
      crossSite = true;
    }
  }

  if (crossSite || isBotUserAgent(ua)) {
    return new NextResponse(null, {
      status: 204,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  try {
    const counts = await recordVisit(clientIp(req.headers), ua || '');
    if (!counts) {
      return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    }
    return NextResponse.json(
      { ...counts, windows: WINDOWS },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('visitor record failed:', err);
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
