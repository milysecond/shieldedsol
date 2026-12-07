import { SITE_NAME, SITE_URL } from '@/lib/constants';
import { listAlerts } from '@/lib/alerts';

export const dynamic = 'force-dynamic';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function GET() {
  const alerts = await listAlerts(50);
  const items = alerts
    .map((a) => {
      const link = a.slug ? `${SITE_URL}/p/${a.slug}` : `${SITE_URL}/alerts`;
      return `    <item>
      <title>${esc(a.title)}</title>
      <link>${link}</link>
      <guid isPermaLink="false">shieldedsol-alert-${a.id}</guid>
      <pubDate>${new Date(a.createdAt).toUTCString()}</pubDate>
      <category>${a.kind}</category>
      <description>${esc(a.body)}</description>
    </item>`;
    })
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${SITE_NAME} — Solana privacy flow alerts</title>
    <link>${SITE_URL}/alerts</link>
    <atom:link href="${SITE_URL}/alerts.xml" rel="self" type="application/rss+xml" />
    <description>Large inflows/outflows in Solana privacy pools and total TVL milestones.</description>
    <language>en</language>
${alerts[0] ? `    <lastBuildDate>${new Date(alerts[0].createdAt).toUTCString()}</lastBuildDate>\n` : ''}${items}
  </channel>
</rss>
`;
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=120, s-maxage=300',
    },
  });
}
