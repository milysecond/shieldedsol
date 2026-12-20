import type { Metadata } from 'next';
import { SITE_NAME, SITE_URL } from '@/lib/constants';

/** Bump whenever the OG design changes so X/Telegram/Facebook refetch images. */
export const OG_VERSION = '20261220';
/** Bump whenever public/og.png or public/og.mp4 changes. */
export const OG_STATIC_VERSION = '20261220a';

/**
 * Default social preview (StablesOnSolana technique): a static 1200x630 PNG
 * (frame 0 of the animated preview) plus a 6s looping H.264 MP4 exposed as
 * og:video for platforms that play it.
 */
export const OG_STATIC_IMAGE = `${SITE_URL}/og.png?v=${OG_STATIC_VERSION}`;
export const OG_STATIC_VIDEO = `${SITE_URL}/og.mp4?v=${OG_STATIC_VERSION}`;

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
 *
 * Without `image`, the page gets the default animated preview (og.png + og:video).
 * Protocol and alerts pages pass their own dynamic `image` and get no video.
 */
export function socialMeta(opts: {
  title: string;
  description: string;
  url: string;
  image?: string;
  alt?: string;
}): Pick<Metadata, 'openGraph' | 'twitter'> {
  const isDefault = !opts.image;
  const image = opts.image ?? OG_STATIC_IMAGE;
  const alt =
    opts.alt ??
    (isDefault
      ? `${SITE_NAME} — live Solana privacy pool TVL preview`
      : `${SITE_NAME} — live Solana privacy pool TVL`);
  return {
    openGraph: {
      title: opts.title,
      description: opts.description,
      url: opts.url,
      siteName: SITE_NAME,
      type: 'website',
      images: [{ url: image, secureUrl: image, width: 1200, height: 630, alt, type: 'image/png' }],
      ...(isDefault
        ? {
            videos: [
              {
                url: OG_STATIC_VIDEO,
                secureUrl: OG_STATIC_VIDEO,
                type: 'video/mp4',
                width: 1200,
                height: 630,
              },
            ],
          }
        : {}),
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
