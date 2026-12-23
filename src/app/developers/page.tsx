import type { Metadata } from 'next';
import { socialMeta } from '@/lib/og-meta';
import { SITE_NAME, SITE_URL } from '@/lib/constants';
import MadeByMilysec from '@/components/MadeByMilysec';
import BrandMark from '@/components/BrandMark';
import CopySnippet from '@/components/CopySnippet';

export const metadata: Metadata = {
  title: 'Solana Privacy TVL API — Free JSON API, Badge & OpenAPI',
  description:
    'Free public JSON API for Solana privacy protocol TVL: live on-chain balances for Privacy Cash, Helius Rings, Umbra, Cloak and more, plus TVL history, shielded SOL/USDC data, an embeddable live TVL badge and an OpenAPI 3.1 spec. No API key, CORS open.',
  alternates: { canonical: `${SITE_URL}/developers` },
  ...socialMeta({
    title: 'Solana Privacy TVL API — Free JSON API, Badge & OpenAPI',
    description: 'Free public JSON API for Solana privacy protocol TVL: live on-chain balances for Privacy Cash, Helius Rings, Umbra, Cloak and more, plus TVL history, shielded SOL/USDC data, an embeddable live TVL badge and an OpenAPI 3.1 spec. No API key, CORS open.',
    url: `${SITE_URL}/developers`,
  }),
};

const endpoints = [
  { method: 'GET', path: '/api/v1/health', note: 'Health + index' },
  { method: 'GET', path: '/api/v1/protocols', note: 'Live TVL all protocols' },
  {
    method: 'GET',
    path: '/api/v1/protocols/{id}',
    note: 'One protocol (slug or name)',
  },
  {
    method: 'GET',
    path: '/api/v1/history/tvl?range=7d',
    note: 'Aggregate TVL history',
  },
  {
    method: 'GET',
    path: '/api/v1/history/protocol?protocol=Privacy%20Cash&range=30d',
    note: 'Per-protocol history',
  },
  {
    method: 'GET',
    path: '/api/assets',
    note: 'Shielded SOL & USDC: totals, protocol shares, 7d/30d changes',
  },
  { method: 'GET', path: '/api/alerts', note: 'Recent flow and milestone alerts (JSON)' },
  { method: 'GET', path: '/alerts.xml', note: 'Flow and milestone alerts (RSS)' },
  { method: 'GET', path: '/api/badge', note: 'Live total TVL badge (SVG)' },
  { method: 'GET', path: '/api/badge?p={slug}', note: 'Live protocol TVL badge (SVG)' },
  { method: 'GET', path: '/api/v1/openapi.json', note: 'OpenAPI 3.1' },
  {
    method: 'WEB',
    path: '/p/{slug}',
    note: 'Protocol deeplink (e.g. /p/voidify)',
  },
];

const BADGE = `${SITE_URL}/api/badge`;
const BADGE_P = `${SITE_URL}/api/badge?p=privacy-cash`;

export default function DevelopersPage() {
  return (
    <main className="dev-page">
      <header className="dev-header">
        <BrandMark href="/" size={28} variant="header" />
        <h1>Developers</h1>
        <p className="dev-lead">
          Free public JSON API for Solana privacy protocol TVL — no API key, CORS open.
        </p>
      </header>

      <section className="dev-section">
        <h2>REST API</h2>
        <p>
          Base:{' '}
          <code>
            {SITE_URL}
          </code>
          · CORS open · no key required
        </p>
        <ul className="dev-list">
          {endpoints.map((e) => (
            <li key={e.path}>
              <code>
                {e.method} {e.path}
              </code>
              <span>{e.note}</span>
            </li>
          ))}
        </ul>
        <CopySnippet label="Total TVL" code={`curl -s ${SITE_URL}/api/v1/protocols | jq .totalTvlUsd`} />
        <CopySnippet label="One protocol" code={`curl -s ${SITE_URL}/api/v1/protocols/helius-rings | jq '.protocol | {name, tvlUsd}'`} />
        <CopySnippet label="Shielded SOL and USDC" code={`curl -s ${SITE_URL}/api/assets | jq .totals`} />
      </section>

      <section className="dev-section" aria-labelledby="dev-badge">
        <h2 id="dev-badge">Embeddable live TVL badge</h2>
        <p>
          A shields.io-style SVG badge with the live total Solana privacy TVL, or one
          protocol’s TVL with <code>?p=&lt;slug&gt;</code>. It refreshes about every 5
          minutes and works in GitHub READMEs, docs and websites.
        </p>
        <div className="dev-badge-row">
          <div className="dev-badge-item">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/api/badge" alt="Shielded Sol total TVL badge" height={20} />
            <code>/api/badge</code>
          </div>
          <div className="dev-badge-item">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/api/badge?p=privacy-cash" alt="Privacy Cash TVL badge" height={20} />
            <code>/api/badge?p=privacy-cash</code>
          </div>
          <div className="dev-badge-item">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/api/badge?p=helius-rings" alt="Helius Rings TVL badge" height={20} />
            <code>/api/badge?p=helius-rings</code>
          </div>
        </div>
        <CopySnippet
          label="Markdown — total TVL"
          code={`[![Shielded Sol TVL](${BADGE})](${SITE_URL})`}
        />
        <CopySnippet
          label="Markdown — one protocol"
          code={`[![Privacy Cash TVL](${BADGE_P})](${SITE_URL}/p/privacy-cash)`}
        />
        <CopySnippet
          label="HTML — total TVL"
          code={`<a href="${SITE_URL}"><img src="${BADGE}" alt="Shielded Sol TVL" height="20"></a>`}
        />
        <CopySnippet
          label="HTML — one protocol"
          code={`<a href="${SITE_URL}/p/privacy-cash"><img src="${BADGE_P}" alt="Privacy Cash TVL" height="20"></a>`}
        />
        <p>
          Protocol slugs match the <a href="/compare">comparison page</a> and{' '}
          <code>/p/&#123;slug&#125;</code> URLs, e.g. <code>privacy-cash</code>,{' '}
          <code>helius-rings</code>, <code>umbra</code>, <code>arcium</code>,{' '}
          <code>cloak</code>. An unknown slug returns HTTP 404 with a grey
          “unknown protocol” badge.
        </p>
      </section>

      <section className="dev-section">
        <h2>For agents and LLMs</h2>
        <p>
          Machine-readable context lives at{' '}
          <a href="/llms.txt">
            <code>/llms.txt</code>
          </a>{' '}
          and{' '}
          <a href="/llms-full.txt">
            <code>/llms-full.txt</code>
          </a>
          , following the llms.txt convention. Use the REST API above, or the{' '}
          <a href="/api/v1/openapi.json">OpenAPI 3.1 spec</a>, rather than an
          npm package — a TypeScript client and MCP server exist in the{' '}
          <a href="https://github.com/milysecond/shieldedsol">GitHub repo</a>
          {' '}(<code>packages/sdk</code>, <code>packages/mcp</code>) but are
          not published to npm.
        </p>
      </section>

      <footer className="dev-footer">
        <BrandMark href="/" size={20} variant="footer" />
        <a href="/brand">Brand</a>
        <a href="/compare">Compare</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="/api/v1/openapi.json">OpenAPI</a>
        <a href="https://github.com/milysecond/shieldedsol">GitHub</a>
        <a href="/lookout">Lookout</a>
        <a href="/">Dashboard</a>
        <MadeByMilysec height={26} />
      </footer>
    </main>
  );
}
