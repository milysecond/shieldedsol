import type { Metadata } from 'next';
import { socialMeta } from '@/lib/og-meta';
import Dashboard from '@/components/Dashboard';
import { HomeSeoContent } from '@/components/SeoContent';
import { SITE_NAME, SITE_URL } from '@/lib/constants';
import { PROTOCOL_PROFILES } from '@/lib/protocol-profiles';
import { getSeoSnapshot } from '@/lib/seo-data';
import { MoversStrip } from '@/components/Movers';
import AssetCharts from '@/components/AssetCharts';
import { getAssetCharts } from '@/lib/asset-charts';
import VisitorCounter from '@/components/VisitorCounter';
import { getMovers, type MoversData } from '@/lib/movers';
import { getServedProtocols } from '@/lib/snapshot';
import { homeFaq } from '@/lib/seo-faq';
import {
  JsonLd,
  datasetJsonLd,
  faqJsonLd,
  protocolItemListJsonLd,
} from '@/lib/structured-data';

// Live numbers in the server-rendered copy
export const dynamic = 'force-dynamic';

const TITLE = 'Solana Privacy Protocols — Live TVL Tracker';
const DESCRIPTION =
  'Live TVL of every Solana privacy protocol: Privacy Cash, Helius Rings, Umbra, Cloak, Arcium, MagicBlock, Mixoor and more. On-chain shielded pool balances, history, rankings and a free API.';

export const metadata: Metadata = {
  title: { absolute: `${TITLE} | ${SITE_NAME}` },
  description: DESCRIPTION,
  alternates: { canonical: SITE_URL },
  ...socialMeta({
    title: `${TITLE} | ${SITE_NAME}`,
    description: DESCRIPTION,
    url: SITE_URL,
    alt: 'Shielded Sol — live Solana privacy pool TVL with SOL and USD totals',
  }),
};

async function loadMovers(): Promise<MoversData | null> {
  try {
    return await getMovers(await getServedProtocols());
  } catch {
    return null;
  }
}

async function loadAssetCharts() {
  try {
    return await getAssetCharts(await getServedProtocols());
  } catch {
    return null;
  }
}

export default async function HomePage() {
  const [snapshot, movers, assets] = await Promise.all([
    getSeoSnapshot(),
    loadMovers(),
    loadAssetCharts(),
  ]);
  return (
    <>
      <JsonLd
        data={[
          datasetJsonLd({
            name: 'Solana privacy protocol TVL',
            description:
              'Live and historical total value locked (TVL) for Solana privacy protocols, measured from on-chain shielded pool and vault balances.',
            url: SITE_URL,
            snapshot,
            keywords: [
              'Solana privacy',
              'privacy protocols',
              'shielded pools',
              'TVL',
              ...PROTOCOL_PROFILES.map((p) => p.name),
            ],
          }),
          protocolItemListJsonLd(PROTOCOL_PROFILES),
          faqJsonLd(homeFaq(snapshot)),
        ]}
      />
      <Dashboard
        top={
          <>
            <MoversStrip movers={movers} />
            <AssetCharts data={assets} />
          </>
        }
      >
        <HomeSeoContent snapshot={snapshot} movers={movers} />
        <VisitorCounter />
      </Dashboard>
    </>
  );
}
