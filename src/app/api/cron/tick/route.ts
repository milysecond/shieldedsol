import { NextRequest, NextResponse } from 'next/server';
import { RPC_URLS } from '@/lib/protocols';
import { syncHeliusRingsFlows } from '@/lib/helius-rings';
import { collectSnapshot, getServedProtocols, type CollectResult } from '@/lib/snapshot';
import { detectAlerts, maybeEmailAlerts } from '@/lib/alerts';
import { precomputeAssetCharts } from '@/lib/asset-charts';

export const dynamic = 'force-dynamic';

/**
 * The single writer. Invoked every 10 min by the Worker's scheduled handler
 * (wrangler.toml [triggers]); also callable with the CRON_SECRET bearer.
 * Never posts anything to X.
 */
export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const auth = request.headers.get('authorization');
  if (!cronSecret || auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const started = Date.now();
  let collected: CollectResult | null = null;
  const out: Record<string, unknown> = {};

  // Advance the Helius Rings public flow index once an hour (first run of
  // the hour). Failure is non-fatal.
  if (new Date().getUTCMinutes() < 10) {
    try {
      const st = await syncHeliusRingsFlows(RPC_URLS, { maxTx: 1500, timeMs: 15_000 });
      out.ringsFlowTxs = st.txCount;
    } catch (err) {
      console.error('Helius Rings flow sync failed:', err);
      out.ringsFlowTxs = null;
    }
  }

  try {
    const res = await collectSnapshot();
    collected = res;
    out.snapshot = {
      status: res.status,
      reason: res.reason,
      quality: res.quality,
      takenAt: res.takenAt,
      totalTvl: res.totalTvl,
      failed: res.failed,
      held: res.held,
      substituted: res.substituted,
      historyWritten: res.historyWritten,
    };
    try {
      out.alerts = await detectAlerts(res);
    } catch (err) {
      console.error('alert detection failed:', err);
      out.alerts = { error: String(err) };
    }
    try {
      out.email = await maybeEmailAlerts();
    } catch (err) {
      console.error('alert email failed:', err);
      out.email = { status: 'error' };
    }
  } catch (err) {
    console.error('cron tick failed:', err);
    out.error = err instanceof Error ? err.message : String(err);
  }
  // Precompute shielded SOL / USDC charts for this snapshot. Non-fatal.
  try {
    out.assetCharts = await precomputeAssetCharts(
      collected?.data ?? (await getServedProtocols())
    );
  } catch (err) {
    console.error('asset charts precompute failed:', err);
    out.assetCharts = 'error';
  }
  out.ms = Date.now() - started;
  console.log('cron tick', JSON.stringify(out));
  return NextResponse.json(out, { headers: { 'Cache-Control': 'no-store' } });
}
