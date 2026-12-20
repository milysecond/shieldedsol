import { NextResponse } from 'next/server';
import { getAssetCharts } from '@/lib/asset-charts';
import { getServedProtocols } from '@/lib/snapshot';

export const dynamic = 'force-dynamic';

/** Shielded SOL / USDC mix, protocol shares and 7d / 30d changes */
export async function GET() {
  try {
    const data = await getAssetCharts(await getServedProtocols());
    if (!data) {
      return NextResponse.json({ error: 'No data' }, { status: 503 });
    }
    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'public, max-age=120, s-maxage=300',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err) {
    console.error('api/assets failed:', err);
    return NextResponse.json({ error: 'Failed to load asset data' }, { status: 500 });
  }
}
