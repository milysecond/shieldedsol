import type { Metadata } from 'next';
import { socialMeta } from '@/lib/og-meta';
import HistoryView from '@/components/HistoryView';
import { SITE_NAME, SITE_URL } from '@/lib/constants';
import AssetCharts from '@/components/AssetCharts';
import { getAssetCharts } from '@/lib/asset-charts';
import { getServedProtocols } from '@/lib/snapshot';

export const dynamic = 'force-dynamic';

const TITLE = 'Solana Privacy TVL History — Charts & All-Time Highs';
const DESCRIPTION =
  'Historical TVL for Solana privacy protocols — Privacy Cash, Helius Rings, Umbra, Cloak and more. Daily charts, protocol breakdowns, averages and all-time highs from on-chain data.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/history` },
  ...socialMeta({
    title: `${TITLE} | ${SITE_NAME}`,
    description: DESCRIPTION,
    url: `${SITE_URL}/history`,
    alt: 'Shielded Sol — live Solana privacy pool TVL with SOL and USD totals',
  }),
};

export default async function HistoryPage() {
  let assets = null;
  try {
    assets = await getAssetCharts(await getServedProtocols());
  } catch {
    assets = null;
  }
  return (
    <>
      <HistoryView
        assetsSection={
          assets ? (
            <div className="history-asset-charts">
              <AssetCharts data={assets} />
            </div>
          ) : null
        }
      />
    </>
  );
}
