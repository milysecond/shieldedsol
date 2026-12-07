import { NextRequest, NextResponse } from 'next/server';
import { collectSnapshot } from '@/lib/snapshot';

/**
 * Legacy entry point (Vercel cron). Delegates to the guarded collector so
 * there is exactly one write path. The Cloudflare cron uses /api/cron/tick.
 */
export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');
  const isVercelCron = request.headers.get('x-vercel-cron') === '1';
  const isAuthorized = cronSecret && authHeader === `Bearer ${cronSecret}`;
  if (!isVercelCron && !isAuthorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const res = await collectSnapshot();
    return NextResponse.json({
      success: res.status === 'ok',
      status: res.status,
      reason: res.reason,
      quality: res.quality,
      timestamp: res.takenAt,
      totalTvl: res.totalTvl,
      historyWritten: res.historyWritten,
    });
  } catch (error) {
    console.error('Cron collect-daily error:', error);
    return NextResponse.json(
      { error: 'Failed to collect', message: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
