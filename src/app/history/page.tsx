import type { Metadata } from 'next';
import { socialMeta } from '@/lib/og-meta';
import HistoryView from '@/components/HistoryView';
import { SITE_NAME, SITE_URL } from '@/lib/constants';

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

export default function HistoryPage() {
  return <HistoryView />;
}
