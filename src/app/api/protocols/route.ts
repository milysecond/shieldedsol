import { NextResponse } from 'next/server';
import { getServedProtocols } from '@/lib/snapshot';
import { getMovers } from '@/lib/movers';

/**
 * Serves the cron-written snapshot (identical across isolates). This route
 * never writes history — only /api/cron/tick does, from clean reads.
 */
export async function GET() {
  try {
    const data = await getServedProtocols();
    const movers = await getMovers(data);
    return NextResponse.json(
      {
        ...data,
        ...(movers
          ? {
              changes: movers.changes,
              totalChange: { h24: movers.total.h24, d7: movers.total.d7, d30: movers.total.d30 },
              movers: { inflows: movers.inflows, outflows: movers.outflows },
            }
          : {}),
      },
      {
        headers: {
          'Cache-Control': 'public, max-age=30, s-maxage=45, stale-while-revalidate=120',
        },
      }
    );
  } catch (err) {
    console.error('protocols API failed:', err);
    return NextResponse.json(
      { error: 'Failed to fetch protocol data', message: err instanceof Error ? err.message : 'unknown' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
