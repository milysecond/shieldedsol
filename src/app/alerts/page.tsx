import type { Metadata } from 'next';
import { ogImageUrl, socialMeta } from '@/lib/og-meta';
import { SITE_NAME, SITE_URL } from '@/lib/constants';
import { ALERT_RULES, listAlerts } from '@/lib/alerts';
import { MoversStrip } from '@/components/Movers';
import { getMovers } from '@/lib/movers';
import { getServedProtocols } from '@/lib/snapshot';

export const dynamic = 'force-dynamic';

const TITLE = 'Solana Privacy Flow Alerts — Big Inflows, Outflows & TVL Milestones';
const DESCRIPTION =
  'Live alerts when a Solana privacy pool (Privacy Cash, Helius Rings, Umbra, Cloak…) sees a large net inflow or outflow, or total privacy TVL passes a new milestone. RSS and JSON available.';

export const metadata: Metadata = {
  title: { absolute: `${TITLE} | ${SITE_NAME}` },
  description: DESCRIPTION,
  alternates: {
    canonical: `${SITE_URL}/alerts`,
    types: { 'application/rss+xml': `${SITE_URL}/alerts.xml` },
  },
  ...socialMeta({
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/alerts`,
    image: ogImageUrl({ page: 'alerts' }),
    alt: 'Shielded Sol — Solana privacy flow alerts',
  }),
};

function fmtWhen(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}, ${d.toISOString().slice(11, 16)} UTC`;
}

export default async function AlertsPage() {
  const [alerts, movers] = await Promise.all([
    listAlerts(100),
    getServedProtocols().then((d) => getMovers(d)).catch(() => null),
  ]);
  const k = (n: number) => `$${Math.round(n / 1000)}K`;
  return (
    <main className="alerts-page seo-content">
      <nav className="seo-breadcrumb" aria-label="Breadcrumb">
        <a href="/">Solana privacy protocols</a> <span aria-hidden>›</span> <span>Flow alerts</span>
      </nav>
      <h1 style={{ fontSize: '1.2rem', color: 'var(--text)' }}>Solana privacy flow alerts</h1>
      <p>
        An alert fires when a pool&apos;s price-adjusted net flow over ~1h or ~24h is at least{' '}
        {k(ALERT_RULES.minUsd)} and {Math.round(ALERT_RULES.minPct * 100)}% of its TVL (confirmed on two
        consecutive 10-minute reads, then muted 24h per pool and direction), or when total TVL passes a new{' '}
        {k(ALERT_RULES.milestoneStep)} step. Follow via <a href="/alerts.xml">RSS</a> or{' '}
        <a href="/api/alerts">JSON</a>, or <a href="/#alerts">get flow alerts by email</a>.
      </p>
      <MoversStrip movers={movers} />
      {alerts.length ? (
        <ul className="alert-list">
          {alerts.map((a) => (
            <li key={a.id} className={`alert-item ${a.kind}`}>
              <time dateTime={a.createdAt}>{fmtWhen(a.createdAt)}</time>
              <div className="alert-title">
                {a.slug ? <a href={`/p/${a.slug}`}>{a.title}</a> : <strong>{a.title}</strong>}
              </div>
              <p style={{ margin: 0 }}>{a.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p>No alerts yet. Checks run every 10 minutes against clean on-chain reads.</p>
      )}
    </main>
  );
}
