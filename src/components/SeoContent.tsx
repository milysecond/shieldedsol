/**
 * Server-rendered, answer-style content below the live dashboard. Gives
 * crawlers and answer engines real HTML (definitions, a TVL table, FAQ,
 * methodology, internal links) — the dashboard above it is client-rendered.
 */
import { programWatchUrl } from '@/lib/constants';
import { ChangeTag } from '@/components/Movers';
import type { MoversData } from '@/lib/movers';
import {
  PROTOCOL_PROFILES,
  type ProtocolProfile,
} from '@/lib/protocol-profiles';
import {
  fmtDateTime,
  fmtUsd,
  type SeoSnapshot,
} from '@/lib/seo-data';
import { homeFaq, protocolFaq, rankedRows, SITE_DEFINITION } from '@/lib/seo-faq';
import {
  homepageTweetIntent,
  protocolTweetIntent,
} from '@/lib/share';

function Faq({ items }: { items: { q: string; a: string }[] }) {
  return (
    <section className="seo-block" aria-labelledby="seo-faq">
      <h2 id="seo-faq">Frequently asked questions</h2>
      {items.map((f) => (
        <details key={f.q} className="seo-faq-item">
          <summary>
            <h3>{f.q}</h3>
          </summary>
          <p>{f.a}</p>
        </details>
      ))}
    </section>
  );
}

function ProtocolTable({
  snapshot,
  movers,
}: {
  snapshot: SeoSnapshot | null;
  movers?: MoversData | null;
}) {
  const byName = new Map(snapshot?.rows.map((r) => [r.name, r]) || []);
  const ranked = rankedRows(snapshot).map((r) => r.name);
  const order = [
    ...ranked,
    ...PROTOCOL_PROFILES.map((p) => p.name).filter((n) => !ranked.includes(n)),
  ];
  return (
    <div className="seo-table-wrap">
      <table className="seo-table">
        <caption>
          Solana privacy protocols by TVL
          {snapshot ? ` (as of ${fmtDateTime(snapshot.asOf)})` : ''}
        </caption>
        <thead>
          <tr>
            <th scope="col">Protocol</th>
            <th scope="col">Type</th>
            <th scope="col">Assets</th>
            <th scope="col">TVL (USD)</th>
            <th scope="col">24h</th>
            <th scope="col">7d</th>
          </tr>
        </thead>
        <tbody>
          {order.map((name) => {
            const p = PROTOCOL_PROFILES.find((x) => x.name === name)!;
            const row = byName.get(name);
            const tvl =
              p.category === 'ZK infrastructure'
                ? 'infra (no pool)'
                : row?.tvlUsd != null
                  ? `${fmtUsd(row.tvlUsd)}${p.status === 'sunset' ? ' (residual)' : ''}`
                  : '—';
            return (
              <tr key={name}>
                <th scope="row">
                  <a href={`/p/${p.slug}`}>{p.name}</a>
                  {p.status === 'sunset' ? ' · sunset' : ''}
                </th>
                <td>{p.category}</td>
                <td>{p.assets.join(', ') || '—'}</td>
                <td>{tvl}</td>
                <td>
                  {p.category === 'ZK infrastructure' ? '—' : (
                    <ChangeTag c={movers?.changes[name]?.h24} label="" />
                  )}
                </td>
                <td>
                  {p.category === 'ZK infrastructure' ? '—' : (
                    <ChangeTag c={movers?.changes[name]?.d7} label="" />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const NAV = (
  <nav className="seo-links" aria-label="Explore Shielded Sol">
    <a href="/history">TVL history</a>
    <a href="/compare">Compare protocols</a>
    <a href="/shielded-sol-usdc">Shielded SOL &amp; USDC</a>
    <a href="/alerts">Flow alerts</a>
    <a href="/lookout">Projects to look out for</a>
    <a href="/developers">Free API &amp; OpenAPI</a>
    <a href="/add">Add a protocol</a>
    <a href="/llms.txt">llms.txt</a>
  </nav>
);

export function HomeSeoContent({
  snapshot,
  movers,
}: {
  snapshot: SeoSnapshot | null;
  movers?: MoversData | null;
}) {
  const ranked = rankedRows(snapshot);
  return (
    <section className="seo-content" aria-label="About Solana privacy TVL">
      <div className="seo-block">
        <h2>Solana privacy protocols: live TVL tracker</h2>
        <p>{SITE_DEFINITION}</p>
        {snapshot ? (
          <p>
            <strong>
              Total Solana privacy TVL: {fmtUsd(snapshot.totalTvlUsd)}
            </strong>{' '}
            across {PROTOCOL_PROFILES.filter((p) => p.countedInTotal).length}{' '}
            live protocols
            {ranked[0]?.tvlUsd != null
              ? `, led by ${ranked[0].name} (${fmtUsd(ranked[0].tvlUsd)})`
              : ''}
            . Last updated{' '}
            <time dateTime={snapshot.asOf}>{fmtDateTime(snapshot.asOf)}</time>.
          </p>
        ) : null}
        <p>
          <a
            className="seo-share-x"
            href={homepageTweetIntent(
              snapshot ? snapshot.totalTvlUsd : null,
              ranked
                .filter((r) => r.tvlUsd != null)
                .map((r) => ({ name: r.name, tvl: r.tvlUsd as number }))
            )}
            target="_blank"
            rel="noopener noreferrer"
          >
            Share Solana privacy TVL on X
          </a>
        </p>
      </div>

      <div className="seo-block">
        <ProtocolTable snapshot={snapshot} movers={movers} />
      </div>

      <div className="seo-block">
        <h2>Protocols tracked</h2>
        <ul className="seo-protocol-list">
          {PROTOCOL_PROFILES.map((p) => (
            <li key={p.slug}>
              <a href={`/p/${p.slug}`}>
                <strong>{p.name}</strong>
              </a>{' '}
              — {p.summary}
            </li>
          ))}
        </ul>
      </div>

      <Faq items={homeFaq(snapshot)} />
      {NAV}
    </section>
  );
}

export function ProtocolSeoContent({
  profile: p,
  snapshot,
  movers,
}: {
  profile: ProtocolProfile;
  snapshot: SeoSnapshot | null;
  movers?: MoversData | null;
}) {
  const row = snapshot?.rows.find((r) => r.name === p.name);
  const ch = movers?.changes[p.name];
  const flow = movers?.flows24h.find((m) => m.name === p.name);
  const others = PROTOCOL_PROFILES.filter((x) => x.slug !== p.slug);
  return (
    <section className="seo-content" aria-label={`About ${p.name}`}>
      <nav className="seo-breadcrumb" aria-label="Breadcrumb">
        <a href="/">Solana privacy protocols</a> <span aria-hidden>›</span>{' '}
        <span>{p.name}</span>
      </nav>
      <div className="seo-block">
        <h2>
          {p.name} TVL{p.status === 'sunset' ? ' (sunset)' : ''}
        </h2>
        <p>{p.summary}</p>
        <p>
          <a
            className="seo-share-x"
            href={protocolTweetIntent({
              name: p.name,
              tvlLabel:
                p.category === 'ZK infrastructure'
                  ? '—'
                  : row?.tvlUsd != null
                    ? fmtUsd(row.tvlUsd)
                    : 'see live page',
            })}
            target="_blank"
            rel="noopener noreferrer"
          >
            Share {p.name} on X
          </a>
        </p>
        {row?.tvlUsd != null && row.asOf && p.category !== 'ZK infrastructure' ? (
          <p>
            <strong>
              {p.name === 'Arcium' ? 'Staked ARX value' : 'TVL'}:{' '}
              {fmtUsd(row.tvlUsd)}
            </strong>
            {p.status === 'sunset' ? ' residual (excluded from total)' : ''}
            {snapshot && p.countedInTotal && snapshot.totalTvlUsd > 0
              ? ` — ${((row.tvlUsd / snapshot.totalTvlUsd) * 100).toFixed(1)}% of all Solana privacy TVL (${fmtUsd(snapshot.totalTvlUsd)})`
              : ''}
            . Last updated{' '}
            <time dateTime={row.asOf}>{fmtDateTime(row.asOf)}</time>.
          </p>
        ) : null}
        {ch && p.category !== 'ZK infrastructure' ? (
          <div className="change-grid" aria-label={`${p.name} TVL change`}>
            <ChangeTag c={ch.h24} label="24h" showUsd />
            <ChangeTag c={ch.d7} label="7d" showUsd />
            <ChangeTag c={ch.d30} label="30d" showUsd />
            {flow ? (
              <ChangeTag
                c={{ usd: flow.usd, pct: null }}
                label="net flow 24h (price-adjusted)"
              />
            ) : null}
          </div>
        ) : null}
        <dl className="seo-facts">
          <dt>Type</dt>
          <dd>{p.category}</dd>
          <dt>Status</dt>
          <dd>{p.status === 'sunset' ? 'Sunset (shut down)' : 'Live on Solana mainnet'}</dd>
          {p.assets.length ? (
            <>
              <dt>Assets tracked</dt>
              <dd>{p.assets.join(', ')}</dd>
            </>
          ) : null}
          <dt>Website</dt>
          <dd>
            <a href={p.url} target="_blank" rel="noopener noreferrer">
              {p.linkText}
            </a>
          </dd>
          {p.x ? (
            <>
              <dt>X</dt>
              <dd>
                <a href={`https://x.com/${p.x}`} target="_blank" rel="noopener noreferrer">
                  @{p.x}
                </a>
              </dd>
            </>
          ) : null}
          {p.programs.length ? (
            <>
              <dt>Program IDs</dt>
              <dd>
                {p.programs.map((g, i) => (
                  <span key={g.id}>
                    {i > 0 ? ' · ' : ''}
                    {g.label}:{' '}
                    <a href={programWatchUrl(g.id)} target="_blank" rel="noopener noreferrer">
                      <code>{g.id.slice(0, 4)}…{g.id.slice(-4)}</code>
                    </a>
                  </span>
                ))}
              </dd>
            </>
          ) : null}
        </dl>
      </div>

      <div className="seo-block">
        <h2>How Shielded Sol measures {p.name}</h2>
        <p>{p.measured}</p>
      </div>

      <Faq items={protocolFaq(p, snapshot)} />

      <div className="seo-block">
        <h2>Compare other Solana privacy protocols</h2>
        <ul className="seo-inline-list">
          {others.map((o) => (
            <li key={o.slug}>
              <a href={`/p/${o.slug}`}>{o.name} TVL</a>
            </li>
          ))}
        </ul>
      </div>
      {NAV}
    </section>
  );
}
