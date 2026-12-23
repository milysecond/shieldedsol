import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/constants';
import { PROTOCOL_PROFILES } from '@/lib/protocol-profiles';

// Content-only pages change rarely; bump when their copy changes.
const STATIC_LAST_MODIFIED = '2026-11-30';

export const dynamic = 'force-dynamic';

export default function sitemap(): MetadataRoute.Sitemap {
  // Live-data pages: lastmod = today (UTC date) so it is stable within a day.
  const today = new Date().toISOString().slice(0, 10);
  return [
    { url: SITE_URL, lastModified: today, changeFrequency: 'hourly', priority: 1.0 },
    { url: `${SITE_URL}/history`, lastModified: today, changeFrequency: 'daily', priority: 0.8 },
    { url: `${SITE_URL}/compare`, lastModified: today, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${SITE_URL}/shielded-sol-usdc`, lastModified: today, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${SITE_URL}/alerts`, lastModified: today, changeFrequency: 'hourly', priority: 0.7 },
    ...PROTOCOL_PROFILES.map((p) => ({
      url: `${SITE_URL}/p/${p.slug}`,
      lastModified: p.status === 'sunset' ? STATIC_LAST_MODIFIED : today,
      changeFrequency: (p.status === 'sunset' ? 'monthly' : 'daily') as 'monthly' | 'daily',
      priority: p.status === 'sunset' ? 0.4 : 0.8,
    })),
    { url: `${SITE_URL}/lookout`, lastModified: STATIC_LAST_MODIFIED, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${SITE_URL}/developers`, lastModified: STATIC_LAST_MODIFIED, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${SITE_URL}/add`, lastModified: STATIC_LAST_MODIFIED, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/brand`, lastModified: STATIC_LAST_MODIFIED, changeFrequency: 'yearly', priority: 0.3 },
  ];
}
