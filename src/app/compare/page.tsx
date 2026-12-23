import type { Metadata } from 'next';
import { socialMeta } from '@/lib/og-meta';
import { SITE_NAME, SITE_URL } from '@/lib/constants';
import MadeByMilysec from '@/components/MadeByMilysec';
import BrandMark from '@/components/BrandMark';
import { ChangeTag } from '@/components/Movers';
import { PROTOCOL_PROFILES } from '@/lib/protocol-profiles';
import { getSeoSnapshot, fmtDateTime, fmtUsd, type SeoSnapshot } from '@/lib/seo-data';
import { getMovers, type MoversData } from '@/lib/movers';
import { getServedProtocols } from '@/lib/snapshot';
import type { FaqItem } from '@/lib/structured-data';
import {
  JsonLd,
  breadcrumbJsonLd,
  datasetJsonLd,
  faqJsonLd,
} from '@/lib/structured-data';

export const dynamic = 'force-dynamic';

const URL = `${SITE_URL}/compare`;
const TITLE = 'Solana Privacy Protocols Compared — TVL, 7D/30D Change & Assets';

async function loadAll() {
  const [seoSnap, served] = await Promise.all([
    getSeoSnapshot(),
    getServedProtocols().catch(() => null),
  ]);
  const movers = served ? await getMovers(served).catch(() => null) : null;
  // Fall back to the served snapshot (same source) if the SEO read is empty.
  const snapshot: SeoSnapshot | null =
    seoSnap ??
    (served?.protocols?.length && served.totalTvl > 0
      ? {
          totalTvlUsd: served.totalTvl,
          asOf: served.snapshotAt || served.updatedAt,
          rows: PROTOCOL_PROFILES.map((pr) => {
            const p = served.protocols.find((x) => x.name === pr.name);
            const ok = p && !p.error;
            return {
              name: pr.name,
              slug: pr.slug,
              tvlUsd: ok ? p!.tvl : null,
              asOf: ok ? served.snapshotAt || served.updatedAt : null,
            };
          }),
        }
      : null);
  return { snapshot, served, movers };
}

export async function generateMetadata(): Promise<Metadata> {
  const { snapshot } = await loadAll();
  const live = snapshot ? ` Total shielded TVL ${fmtUsd(snapshot.totalTvlUsd)}.` : '';
  const description =
    `Compare Solana privacy protocols side by side: live TVL, 7-day and 30-day change, share of total shielded value, held assets and how each works — Privacy Cash, Helius Rings, Umbra, Arcium, Cloak and more.${live}`;
  return {
    title: { absolute: `${TITLE} | ${SITE_NAME}` },
    description,
    alternates: { canonical: URL },
    ...socialMeta({ title: `${TITLE} | ${SITE_NAME}`, description, url: URL }),
  };
}

type Served = Awaited<ReturnType<typeof getServedProtocols>> | null;

function heldAssets(served: Served, name: string): string[] {
  const p = served?.protocols.find((x) => x.name === name);
  if (!p) {
    return PROTOCOL_PROFILES.find((x) => x.name === name)?.assets ?? [];
  }
  const seen = new Map<string, number>();
  for (const pool of p.pools || []) {
    const base = pool.asset.replace(/ \(V2\)$/, '');
    const label = base === 'OTHER' ? 'Other tokens' : base;
    seen.set(label, (seen.get(label) || 0) + (pool.usd || 0));
  }
  return [...seen.entries()]
    .filter(([, usd]) => usd > 0.01)
    .sort((a, b) => b[1] - a[1])
    .map(([a]) => a);
}

function pct(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  if (n > 0 && n < 0.1) return '<0.1%';
  return `${n.toFixed(1)}%`;
}

function compareFaq(
  snapshot: SeoSnapshot | null,
  movers: MoversData | null,
  rows: { name: string; tvl: number | null; share: number | null }[]
): FaqItem[] {
  const ranked = rows.filter((r) => r.tvl != null);
  const items: FaqItem[] = [];
  const asOf = snapshot ? ` as of ${fmtDateTime(snapshot.asOf)}` : '';
  if (snapshot && ranked[0]) {
    const top = ranked[0];
    const second = ranked[1];
    items.push({
      q: 'What is the largest Solana privacy protocol by TVL?',
      a: `${top.name} is currently the largest Solana privacy protocol by TVL, with about ${fmtUsd(top.tvl!)}${top.share != null ? ` (${top.share.toFixed(1)}% of the ${fmtUsd(snapshot.totalTvlUsd)} total)` : ''}${second?.tvl != null ? `, followed by ${second.name} at about ${fmtUsd(second.tvl)}` : ''}${asOf}.`,
    });
    items.push({
      q: 'How much is shielded across all Solana privacy protocols?',
      a: `Shielded Sol measures about ${fmtUsd(snapshot.totalTvlUsd)} of total value locked across Solana privacy protocols${asOf}. The figure updates from on-chain reads roughly every 10 minutes.`,
    });
  }
  items.push(
    {
      q: 'How does Shielded Sol calculate shielded TVL?',
      a: 'Deposits into a privacy protocol are public even when activity inside the pool is private. Shielded Sol reads each protocol’s on-chain custody accounts (pool PDAs, vault token accounts, or shielded token supply) through Solana RPC and prices every asset in USD. It never decrypts private balances. A cron job stores a snapshot about every 10 minutes; a failed read keeps the last good value for up to 72 hours. Infrastructure (Light Protocol) and sunset protocols (Elusiv) are listed but excluded from the total.',
    },
    {
      q: 'How are the 7-day and 30-day changes calculated?',
      a: 'Each protocol’s current TVL in USD is compared with the median of its recorded TVL readings around 7 or 30 days earlier, so a single odd reading cannot fake a move. These changes include SOL price movements as well as deposits and withdrawals.',
    },
    {
      q: 'What is the difference between Privacy Cash, Helius Rings and Umbra?',
      a: [ 'Privacy Cash', 'Helius Rings', 'Umbra' ]
        .map((n) => PROTOCOL_PROFILES.find((p) => p.name === n)?.summary)
        .filter(Boolean)
        .join(' '),
    },
    {
      q: 'Why is Arcium included if it has no shielded pool?',
      a: PROTOCOL_PROFILES.find((p) => p.name === 'Arcium')
        ? `${PROTOCOL_PROFILES.find((p) => p.name === 'Arcium')!.summary} ${PROTOCOL_PROFILES.find((p) => p.name === 'Arcium')!.measured}`
        : 'Arcium is a confidential-computing network.',
    },
    {
      q: 'Which Solana privacy protocols are excluded from the total?',
      a: `${PROTOCOL_PROFILES.filter((p) => !p.countedInTotal).map((p) => p.name).join(' and ')} are listed for completeness but excluded from total Solana privacy TVL.`,
    }
  );
  void movers;
  return items;
}

export default async function ComparePage() {
  const { snapshot, served, movers } = await loadAll();
  const total = snapshot?.totalTvlUsd ?? served?.totalTvl ?? 0;

  const rows = PROTOCOL_PROFILES.map((pr) => {
    const live = served?.protocols.find((x) => x.name === pr.name);
    const snapRow = snapshot?.rows.find((x) => x.name === pr.name);
    const tvl = live && !live.error ? live.tvl : (snapRow?.tvlUsd ?? null);
    const infra = pr.category === 'ZK infrastructure';
    const share =
      pr.countedInTotal && !infra && tvl != null && total > 0 ? (tvl / total) * 100 : null;
    return { profile: pr, name: pr.name, tvl: infra ? null : tvl, share, infra, stale: !!live?.stale };
  }).sort((a, b) => {
    const rank = (r: typeof a) => (r.profile.countedInTotal ? 0 : 1);
    return rank(a) - rank(b) || (b.tvl ?? -1) - (a.tvl ?? -1);
  });

  const faq = compareFaq(snapshot, movers, rows);
  const asOf = snapshot?.asOf ?? served?.snapshotAt ?? null;

  return (
    <main className="guide-page">
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: 'Solana privacy protocols', url: SITE_URL },
            { name: 'Solana privacy protocols compared', url: URL },
          ]),
          datasetJsonLd({
            name: 'Solana privacy protocols compared by TVL',
            description:
              'Live comparison of TVL, 7-day and 30-day change, share of total and held assets for every Solana privacy protocol tracked by Shielded Sol.',
            url: URL,
            snapshot,
            keywords: [
              'Solana privacy protocols compared',
              'Privacy Cash vs Helius Rings',
              'Umbra TVL',
              'Solana privacy TVL',
            ],
          }),
          faqJsonLd(faq),
        ]}
      />
      <header className="guide-header">
        <BrandMark href="/" size={28} variant="header" />
        <nav className="seo-breadcrumb" aria-label="Breadcrumb">
          <a href="/">Solana privacy protocols</a> <span aria-hidden>›</span>{' '}
          <span>Compared</span>
        </nav>
        <h1>Solana Privacy Protocols Compared</h1>
        <p className="guide-lead">
          Live side-by-side comparison of every Solana privacy protocol tracked by{' '}
          {SITE_NAME}: TVL, 7-day and 30-day change, share of total shielded value,
          assets held on-chain, and how each protocol works.
        </p>
        {snapshot ? (
          <p className="guide-stat">
            <strong>Total Solana privacy TVL: {fmtUsd(snapshot.totalTvlUsd)}</strong>
            {asOf ? (
              <>
                {' '}· last updated{' '}
                <time dateTime={asOf}>{fmtDateTime(asOf)}</time>
              </>
            ) : null}
          </p>
        ) : null}
      </header>

      <section className="guide-section" aria-labelledby="cmp-table">
        <h2 id="cmp-table">Comparison table</h2>
        <div className="seo-table-wrap">
          <table className="seo-table guide-table">
            <caption>
              Solana privacy protocols by TVL
              {asOf ? ` (as of ${fmtDateTime(asOf)})` : ''}
            </caption>
            <thead>
              <tr>
                <th scope="col">Protocol</th>
                <th scope="col">Type</th>
                <th scope="col">TVL (USD)</th>
                <th scope="col">7d</th>
                <th scope="col">30d</th>
                <th scope="col">Share</th>
                <th scope="col">Assets held</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const ch = movers?.changes[r.name];
                const assets = r.infra ? [] : heldAssets(served, r.name);
                return (
                  <tr key={r.profile.slug}>
                    <th scope="row">
                      <a href={`/p/${r.profile.slug}`}>{r.name}</a>
                      {r.profile.status === 'sunset' ? ' · sunset' : ''}
                      {r.stale ? <span className="guide-stale"> · stale</span> : null}
                    </th>
                    <td>{r.profile.category}</td>
                    <td>
                      {r.infra
                        ? 'infra (no pool)'
                        : r.tvl != null
                          ? `${fmtUsd(r.tvl)}${r.profile.status === 'sunset' ? ' (residual)' : ''}`
                          : '—'}
                    </td>
                    <td>{r.infra ? '—' : <ChangeTag c={ch?.d7} label="" />}</td>
                    <td>{r.infra ? '—' : <ChangeTag c={ch?.d30} label="" />}</td>
                    <td>{pct(r.share)}</td>
                    <td className="guide-assets">{assets.join(', ') || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="guide-note">
          Share = protocol TVL ÷ total Solana privacy TVL. 7d and 30d are USD TVL
          changes against the median reading around 7 or 30 days ago, so they include
          SOL price moves. “Stale” marks a last-good value shown while a live read is
          failing.
        </p>
      </section>

      <section className="guide-section" aria-labelledby="cmp-how">
        <h2 id="cmp-how">How each protocol works</h2>
        <div className="guide-cards">
          {rows.map((r) => (
            <article key={r.profile.slug} className="guide-card">
              <h3>
                <a href={`/p/${r.profile.slug}`}>{r.name}</a>{' '}
                <span className="guide-tag">{r.profile.category}</span>
              </h3>
              <p>{r.profile.summary}</p>
              <p className="guide-measured">{r.profile.measured}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="guide-section" aria-labelledby="cmp-faq">
        <h2 id="cmp-faq">Frequently asked questions</h2>
        {faq.map((f) => (
          <details key={f.q} className="seo-faq-item">
            <summary>
              <h3>{f.q}</h3>
            </summary>
            <p>{f.a}</p>
          </details>
        ))}
      </section>

      <section className="guide-section">
        <h2>Methodology</h2>
        <p className="guide-note">
          Balances are read from public on-chain custody accounts via Solana RPC and
          priced in USD; private balances are never decrypted. See{' '}
          <a href="/shielded-sol-usdc">how much SOL and USDC is shielded</a>,{' '}
          <a href="/history">TVL history</a>, <a href="/alerts">flow alerts</a> and the{' '}
          <a href="/developers">free API</a>.
        </p>
      </section>

      <GuideFooter />
    </main>
  );
}

function GuideFooter() {
  return (
    <footer className="lookout-footer">
      <BrandMark href="/" size={20} variant="footer" />
      <a href="/">dashboard</a>
      <a href="/shielded-sol-usdc">shielded SOL &amp; USDC</a>
      <a href="/history">history</a>
      <a href="/alerts">alerts</a>
      <a href="/developers">developers</a>
      <MadeByMilysec height={24} />
    </footer>
  );
}
