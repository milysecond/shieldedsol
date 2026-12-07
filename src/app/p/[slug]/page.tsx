import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import Dashboard from '@/components/Dashboard';
import { ProtocolSeoContent } from '@/components/SeoContent';
import { SITE_NAME, SITE_URL } from '@/lib/constants';
import { getProfileBySlug } from '@/lib/protocol-profiles';
import { fmtUsd, getSeoSnapshot } from '@/lib/seo-data';
import { getMovers } from '@/lib/movers';
import { getServedProtocols } from '@/lib/snapshot';
import { protocolFaq } from '@/lib/seo-faq';
import {
  JsonLd,
  breadcrumbJsonLd,
  datasetJsonLd,
  faqJsonLd,
} from '@/lib/structured-data';
import { canonicalProtocolSlug } from '@/lib/slug';

// Live numbers in the server-rendered copy
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

function decode(slug: string): string {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

/** Resolve to a profile; redirect non-canonical spellings to the canonical slug. */
function resolve(rawSlug: string) {
  const raw = decode(rawSlug).trim();
  const canonical = canonicalProtocolSlug(raw);
  const profile = getProfileBySlug(canonical) || getProfileBySlug(raw);
  if (!profile) notFound();
  if (rawSlug !== profile.slug) permanentRedirect(`/p/${profile.slug}`);
  return profile;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = resolve(slug);
  const snapshot = await getSeoSnapshot();
  const row = snapshot?.rows.find((r) => r.name === p.name);
  const tvlBit =
    row?.tvlUsd != null && p.category !== 'ZK infrastructure'
      ? ` ${p.name === 'Arcium' ? 'Staked ARX' : 'TVL'} ${fmtUsd(row.tvlUsd)}.`
      : '';
  const title =
    p.status === 'sunset'
      ? `${p.name} (Sunset) — Solana Privacy Protocol Residual TVL`
      : p.category === 'ZK infrastructure'
        ? `${p.name} — Solana ZK Privacy Infrastructure`
        : `${p.name} TVL — Live Solana Privacy Pool Stats`;
  const description = `${p.summary}${tvlBit} Live on-chain balances, assets and history on ${SITE_NAME}.`.slice(
    0,
    300
  );
  const url = `${SITE_URL}/p/${p.slug}`;
  return {
    title: { absolute: `${title} | ${SITE_NAME}` },
    description,
    alternates: { canonical: url },
    openGraph: {
      title: `${title} | ${SITE_NAME}`,
      description,
      url,
      siteName: SITE_NAME,
      type: 'website',
      images: [{ url: `${SITE_URL}/api/og?v=20261203b`, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      site: '@shieldedsol',
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [`${SITE_URL}/api/og?v=20261203b`],
    },
  };
}

export default async function ProtocolPage({ params }: Props) {
  const { slug } = await params;
  const p = resolve(slug);
  const [snapshot, movers] = await Promise.all([
    getSeoSnapshot(),
    getServedProtocols()
      .then((d) => getMovers(d))
      .catch(() => null),
  ]);
  const url = `${SITE_URL}/p/${p.slug}`;
  return (
    <>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: 'Solana privacy protocols', url: SITE_URL },
            { name: p.name, url },
          ]),
          datasetJsonLd({
            name: `${p.name} TVL on Solana`,
            description: `${p.summary} ${p.measured}`,
            url,
            snapshot,
            keywords: [p.name, `${p.name} TVL`, 'Solana privacy', p.category],
          }),
          faqJsonLd(protocolFaq(p, snapshot)),
        ]}
      />
      <Dashboard initialProtocolSlug={p.slug}>
        <ProtocolSeoContent profile={p} snapshot={snapshot} movers={movers} />
      </Dashboard>
    </>
  );
}
