import type { Metadata } from 'next';
import { socialMeta } from '@/lib/og-meta';
import { SITE_NAME, SITE_URL } from '@/lib/constants';
import MadeByMilysec from '@/components/MadeByMilysec';
import BrandMark from '@/components/BrandMark';
import AssetCharts from '@/components/AssetCharts';
import {
  getAssetCharts,
  type AssetChartsData,
  type AssetKey,
  type PeriodKey,
} from '@/lib/asset-charts';
import { getServedProtocols, isCounted } from '@/lib/snapshot';
import { getSeoSnapshot, fmtDateTime, fmtUsd } from '@/lib/seo-data';
import { slugifyProtocol } from '@/lib/slug';
import type { FaqItem } from '@/lib/structured-data';
import {
  JsonLd,
  breadcrumbJsonLd,
  datasetJsonLd,
  faqJsonLd,
} from '@/lib/structured-data';

export const dynamic = 'force-dynamic';

const URL = `${SITE_URL}/shielded-sol-usdc`;
const TITLE = 'How Much SOL & USDC Is Shielded on Solana? — Live Totals';

async function load() {
  const [served, snapshot] = await Promise.all([
    getServedProtocols().catch(() => null),
    getSeoSnapshot(),
  ]);
  let assets: AssetChartsData | null = null;
  if (served) {
    try {
      assets = await getAssetCharts(served);
    } catch {
      assets = null;
    }
  }
  return { served, snapshot, assets };
}

function sol(n: number): string {
  return `${n.toLocaleString('en-US', { maximumFractionDigits: 0 })} SOL`;
}
function usdc(n: number): string {
  return `${Math.round(n).toLocaleString('en-US')} USDC`;
}
function amount(k: AssetKey, n: number): string {
  return k === 'SOL' ? sol(n) : usdc(n);
}
function signedAmount(k: AssetKey, n: number): string {
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return sign + amount(k, Math.abs(n));
}
function pctStr(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}%`;
}
function dir(n: number): string {
  return n > 0 ? 'up' : n < 0 ? 'down' : 'flat';
}

export async function generateMetadata(): Promise<Metadata> {
  const { assets } = await load();
  const live = assets
    ? ` Currently ${sol(assets.totals.SOL.amount)} (${fmtUsd(assets.totals.SOL.usd)}) and ${usdc(assets.totals.USDC.amount)}.`
    : '';
  const description =
    `Live totals of SOL and USDC held in Solana privacy pools, with USD value, 7-day and 30-day changes, and a protocol-by-protocol breakdown.${live}`;
  return {
    title: { absolute: `${TITLE} | ${SITE_NAME}` },
    description,
    alternates: { canonical: URL },
    ...socialMeta({ title: `${TITLE} | ${SITE_NAME}`, description, url: URL }),
  };
}

type Breakdown = { name: string; slug: string; amount: number; usd: number; pct: number };

/** Full per-protocol breakdown (the chart data folds small pools together). */
function breakdown(
  served: Awaited<ReturnType<typeof getServedProtocols>> | null,
  k: AssetKey
): Breakdown[] {
  if (!served) return [];
  const by = new Map<string, { amount: number; usd: number }>();
  for (const p of served.protocols || []) {
    if (!isCounted(p) || p.error) continue;
    for (const pool of p.pools || []) {
      const base = pool.asset.replace(/ \(V2\)$/, '');
      if (base !== k) continue;
      const e = by.get(p.name) || by.set(p.name, { amount: 0, usd: 0 }).get(p.name)!;
      e.amount += pool.balance || 0;
      e.usd += pool.usd || 0;
    }
  }
  const total = [...by.values()].reduce((s, v) => s + v.amount, 0);
  return [...by.entries()]
    .filter(([, v]) => v.amount > 0.0001)
    .sort((a, b) => b[1].amount - a[1].amount)
    .map(([name, v]) => ({
      name,
      slug: slugifyProtocol(name),
      ...v,
      pct: total > 0 ? (v.amount / total) * 100 : 0,
    }));
}

function changeOf(assets: AssetChartsData | null, pk: PeriodKey, k: AssetKey) {
  return assets?.periods[pk]?.[k] ?? null;
}

function protocolChange(
  assets: AssetChartsData | null,
  pk: PeriodKey,
  k: AssetKey,
  name: string
): number | null {
  const row = changeOf(assets, pk, k)?.byProtocol.find((r) => r.name === name);
  return row ? row.change : null;
}

function faq(assets: AssetChartsData | null): FaqItem[] {
  const items: FaqItem[] = [];
  if (assets) {
    const asOf = fmtDateTime(assets.asOf);
    const s7 = changeOf(assets, 'd7', 'SOL');
    const s30 = changeOf(assets, 'd30', 'SOL');
    const u7 = changeOf(assets, 'd7', 'USDC');
    const u30 = changeOf(assets, 'd30', 'USDC');
    const chg = (c: typeof s7, k: AssetKey) =>
      c ? `${signedAmount(k, c.change)} (${pctStr(c.pct)})` : null;
    items.push({
      q: 'How much SOL is shielded on Solana?',
      a: `About ${sol(assets.totals.SOL.amount)}, worth about ${fmtUsd(assets.totals.SOL.usd)} at $${assets.solPrice.toFixed(2)} per SOL, is held in the Solana privacy pools tracked by Shielded Sol as of ${asOf}.${s7 ? ` That is ${chg(s7, 'SOL')} over 7 days` : ''}${s30 ? `${s7 ? ' and' : ' That is'} ${chg(s30, 'SOL')} over 30 days` : ''}${s7 || s30 ? '.' : ''}`,
    });
    items.push({
      q: 'How much USDC is shielded on Solana?',
      a: `About ${usdc(assets.totals.USDC.amount)} is held in the Solana privacy pools tracked by Shielded Sol as of ${asOf}.${u7 ? ` That is ${chg(u7, 'USDC')} over 7 days` : ''}${u30 ? `${u7 ? ' and' : ' That is'} ${chg(u30, 'USDC')} over 30 days` : ''}${u7 || u30 ? '.' : ''}`,
    });
  }
  items.push(
    {
      q: 'What counts as shielded SOL or USDC?',
      a: 'Shielded Sol counts native SOL and USDC sitting in the public on-chain custody accounts of live Solana privacy protocols: pool PDAs, vault token accounts and shielded token supply. Only the deposited amounts are public; who owns what inside a pool stays private and is never decrypted. Liquid-staked SOL (such as zSOL) and other tokens are not counted in the SOL total.',
    },
    {
      q: 'How are the 7-day and 30-day changes measured?',
      a: 'Current pool balances are compared with the median of recorded balances around 7 or 30 days earlier, in native units (SOL or USDC), so SOL price moves do not change the SOL or USDC amounts and a single odd reading cannot fake a change.',
    },
    {
      q: 'Where can I get this data as JSON?',
      a: `The same figures are available from the free public API at ${SITE_URL}/api/assets (no key, CORS open).`,
    }
  );
  return items;
}

export default async function ShieldedAssetsPage() {
  const { served, snapshot, assets } = await load();
  const solRows = breakdown(served, 'SOL');
  const usdcRows = breakdown(served, 'USDC');
  const items = faq(assets);
  if (assets && solRows[0]) {
    items.splice(2, 0, {
      q: 'Which protocol holds the most shielded SOL?',
      a: `${solRows[0].name} holds the most shielded SOL, about ${sol(solRows[0].amount)} (${solRows[0].pct.toFixed(1)}% of all shielded SOL)${solRows[1] ? `, followed by ${solRows[1].name} with about ${sol(solRows[1].amount)}` : ''}.`,
    });
  }
  if (assets && usdcRows[0]) {
    items.splice(3, 0, {
      q: 'Which protocol holds the most shielded USDC?',
      a: `${usdcRows[0].name} holds the most shielded USDC, about ${usdc(usdcRows[0].amount)} (${usdcRows[0].pct.toFixed(1)}% of all shielded USDC)${usdcRows[1] ? `, followed by ${usdcRows[1].name} with about ${usdc(usdcRows[1].amount)}` : ''}.`,
    });
  }

  return (
    <main className="guide-page">
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: 'Solana privacy protocols', url: SITE_URL },
            { name: 'Shielded SOL and USDC', url: URL },
          ]),
          {
            ...datasetJsonLd({
              name: 'Shielded SOL and USDC on Solana',
              description:
                'Live amounts of SOL and USDC held in Solana privacy pools, with 7-day and 30-day changes and per-protocol breakdowns.',
              url: URL,
              snapshot,
              keywords: ['shielded SOL', 'shielded USDC', 'Solana privacy pools', 'private SOL'],
            }),
            variableMeasured: ['Shielded SOL (native units and USD)', 'Shielded USDC'],
            distribution: [
              {
                '@type': 'DataDownload',
                encodingFormat: 'application/json',
                contentUrl: `${SITE_URL}/api/assets`,
              },
            ],
          },
          faqJsonLd(items),
        ]}
      />
      <header className="guide-header">
        <BrandMark href="/" size={28} variant="header" />
        <nav className="seo-breadcrumb" aria-label="Breadcrumb">
          <a href="/">Solana privacy protocols</a> <span aria-hidden>›</span>{' '}
          <span>Shielded SOL &amp; USDC</span>
        </nav>
        <h1>How Much SOL &amp; USDC Is Shielded on Solana?</h1>
        <p className="guide-lead">
          Live amounts of SOL and USDC held in Solana privacy pools, measured
          on-chain by {SITE_NAME}, with 7-day and 30-day changes and a
          protocol-by-protocol breakdown.
        </p>
        {assets ? (
          <p className="guide-stat">
            Last updated <time dateTime={assets.asOf}>{fmtDateTime(assets.asOf)}</time> ·
            SOL price ${assets.solPrice.toFixed(2)}
          </p>
        ) : null}
      </header>

      {assets ? (
        <section className="guide-section guide-stats" aria-label="Headline totals">
          {(['SOL', 'USDC'] as AssetKey[]).map((k) => {
            const t = assets.totals[k];
            const c7 = changeOf(assets, 'd7', k);
            const c30 = changeOf(assets, 'd30', k);
            return (
              <div key={k} className={`guide-stat-card ${k === 'SOL' ? 'is-sol' : 'is-usdc'}`}>
                <div className="guide-stat-label">Shielded {k}</div>
                <div className="guide-stat-value">{amount(k, t.amount)}</div>
                {k === 'SOL' ? (
                  <div className="guide-stat-sub">≈ {fmtUsd(t.usd)}</div>
                ) : (
                  <div className="guide-stat-sub">
                    {assets.totalUsd > 0
                      ? `${((t.usd / assets.totalUsd) * 100).toFixed(1)}% of shielded value`
                      : ''}
                  </div>
                )}
                <div className="guide-stat-changes">
                  {([['7d', c7], ['30d', c30]] as const).map(([label, c]) => (
                    <span key={label} className={`chg ${c ? dir(c.change) : 'flat'}`}>
                      {label}: {c ? `${signedAmount(k, c.change)} (${pctStr(c.pct)})` : '—'}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <p className="guide-note">Live asset data is temporarily unavailable.</p>
      )}

      {(['SOL', 'USDC'] as AssetKey[]).map((k) => {
        const rows = k === 'SOL' ? solRows : usdcRows;
        if (!rows.length) return null;
        return (
          <section key={k} className="guide-section" aria-labelledby={`bd-${k}`}>
            <h2 id={`bd-${k}`}>Shielded {k} by protocol</h2>
            <div className="seo-table-wrap">
              <table className="seo-table guide-table">
                <caption>Shielded {k} held by each Solana privacy protocol</caption>
                <thead>
                  <tr>
                    <th scope="col">Protocol</th>
                    <th scope="col">{k}</th>
                    {k === 'SOL' ? <th scope="col">USD</th> : null}
                    <th scope="col">Share</th>
                    <th scope="col">7d change</th>
                    <th scope="col">30d change</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const d7 = protocolChange(assets, 'd7', k, r.name);
                    const d30 = protocolChange(assets, 'd30', k, r.name);
                    return (
                      <tr key={r.slug}>
                        <th scope="row">
                          <a href={`/p/${r.slug}`}>{r.name}</a>
                        </th>
                        <td>{amount(k, r.amount)}</td>
                        {k === 'SOL' ? <td>{fmtUsd(r.usd)}</td> : null}
                        <td>{r.pct < 0.1 && r.pct > 0 ? '<0.1%' : `${r.pct.toFixed(1)}%`}</td>
                        <td className={`chg ${d7 != null ? dir(d7) : 'flat'}`}>
                          {d7 != null ? signedAmount(k, d7) : '—'}
                        </td>
                        <td className={`chg ${d30 != null ? dir(d30) : 'flat'}`}>
                          {d30 != null ? signedAmount(k, d30) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      {assets ? (
        <section className="guide-section" aria-label="Shielded SOL and USDC charts">
          <AssetCharts data={assets} />
        </section>
      ) : null}

      <section className="guide-section" aria-labelledby="sa-faq">
        <h2 id="sa-faq">Frequently asked questions</h2>
        {items.map((f) => (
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
          SOL and USDC balances are read from the public custody accounts of each
          live, counted privacy protocol (Umbra V1 and V2 pools combined) and summed.
          Changes compare current balances with the median of readings around 7 or 30
          days earlier. See the{' '}
          <a href="/compare">Solana privacy protocol comparison</a>,{' '}
          <a href="/history">TVL history</a> and <a href="/alerts">flow alerts</a>.
        </p>
      </section>

      <footer className="lookout-footer">
        <BrandMark href="/" size={20} variant="footer" />
        <a href="/">dashboard</a>
        <a href="/compare">compare protocols</a>
        <a href="/history">history</a>
        <a href="/alerts">alerts</a>
        <a href="/developers">developers</a>
        <MadeByMilysec height={24} />
      </footer>
    </main>
  );
}
