import { NextRequest, NextResponse } from 'next/server';
import { ALERT_RULES, listAlerts } from '@/lib/alerts';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const limit = Number(req.nextUrl.searchParams.get('limit') || 50) || 50;
  const alerts = await listAlerts(limit);
  return NextResponse.json(
    {
      rules: {
        flow: `price-adjusted net flow over ~1h or ~24h >= max($${ALERT_RULES.minUsd}, ${ALERT_RULES.minPct * 100}% of TVL then); confirmed on ${ALERT_RULES.confirmRuns} consecutive runs; 24h cooldown per pool+direction`,
        milestone: `total TVL passes a new $${ALERT_RULES.milestoneStep} step`,
        cadence: 'every 10 minutes',
      },
      count: alerts.length,
      alerts,
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=60, s-maxage=120',
        'Access-Control-Allow-Origin': '*',
      },
    }
  );
}
