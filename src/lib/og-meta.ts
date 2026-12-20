import type { Metadata } from 'next';
import { SITE_NAME, SITE_URL } from '@/lib/constants';

/** Bump whenever the OG design changes so X/Telegram/Facebook refetch images. */
export const OG_VERSION = '20261220';

export type OgVariant = { protocol?: string; page?: 'alerts' };

export function ogImageUrl(v: OgVariant = {}): string {
  const u = new URL(`${SITE_URL}/api/og`);
  if (v.protocol) u.searchParams.set('p', v.protocol);
  else if (v.page) u.searchParams.set('page', v.page);
  u.searchParams.set('v', OG_VERSION);
  return u.toString();
}

/**
 * Next.js replaces (does not merge) `openGraph` / `twitter` when a page defines
 * them, so every page must carry the image itself. This builds a complete,
 * consistent set for both.
 */
export function socialMeta(opts: {
  title: string;
  description: string;
  url: string;
  image?: string;
  alt?: string;
}): Pick<Metadata, 'openGraph' | 'twitter'> {
  const image = opts.image ?? ogImageUrl();
  const alt = opts.alt ?? `${SITE_NAME} — live Solana privacy pool TVL`;
  return {
    openGraph: {
      title: opts.title,
      description: opts.description,
      url: opts.url,
      siteName: SITE_NAME,
      type: 'website',
      images: [{ url: image, secureUrl: image, width: 1200, height: 630, alt, type: 'image/png' }],
    },
    twitter: {
      card: 'summary_large_image',
      site: '@shieldedsol',
      creator: '@shieldedsol',
      title: opts.title,
      description: opts.description,
      images: [{ url: image, width: 1200, height: 630, alt }],
    },
  };
}
