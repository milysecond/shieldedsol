/** JSON-LD builders (schema.org) for SEO + answer engines. */
import { SITE_NAME, SITE_URL } from '@/lib/constants';
import type { ProtocolProfile } from '@/lib/protocol-profiles';
import type { SeoSnapshot } from '@/lib/seo-data';

export type FaqItem = { q: string; a: string };

export function faqJsonLd(items: FaqItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

export function breadcrumbJsonLd(trail: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((t, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: t.name,
      item: t.url,
    })),
  };
}

const PUBLISHER = {
  '@type': 'Organization',
  name: SITE_NAME,
  url: SITE_URL,
};

export function datasetJsonLd(opts: {
  name: string;
  description: string;
  url: string;
  snapshot: SeoSnapshot | null;
  keywords: string[];
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: opts.name,
    description: opts.description,
    url: opts.url,
    keywords: opts.keywords,
    isAccessibleForFree: true,
    creator: PUBLISHER,
    publisher: PUBLISHER,
    spatialCoverage: 'Solana mainnet',
    measurementTechnique:
      'On-chain vault and pool account balances read via Solana RPC, priced in USD',
    variableMeasured: 'Total value locked (TVL) in USD',
    ...(opts.snapshot ? { dateModified: opts.snapshot.asOf } : {}),
    distribution: [
      {
        '@type': 'DataDownload',
        encodingFormat: 'application/json',
        contentUrl: `${SITE_URL}/api/v1/protocols`,
      },
      {
        '@type': 'DataDownload',
        encodingFormat: 'application/json',
        contentUrl: `${SITE_URL}/api/v1/history/tvl?range=30d`,
      },
    ],
  };
}

export function protocolItemListJsonLd(profiles: ProtocolProfile[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Solana privacy protocols tracked by Shielded Sol',
    numberOfItems: profiles.length,
    itemListElement: profiles.map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: p.name,
      url: `${SITE_URL}/p/${p.slug}`,
    })),
  };
}

export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, '\\u003c'),
      }}
    />
  );
}
