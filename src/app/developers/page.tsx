import type { Metadata } from 'next';
import { SITE_NAME, SITE_URL } from '@/lib/constants';
import MadeByMilysec from '@/components/MadeByMilysec';
import BrandMark from '@/components/BrandMark';

export const metadata: Metadata = {
  title: 'Solana Privacy TVL API — Free JSON API & OpenAPI',
  description:
    'Free public JSON API for Solana privacy protocol TVL: live on-chain balances for Privacy Cash, Helius Rings, Umbra, Cloak and more, plus TVL history and an OpenAPI 3.1 spec. No API key, CORS open.',
  alternates: { canonical: `${SITE_URL}/developers` },
  openGraph: {
    title: 'Solana Privacy TVL API — Free JSON API & OpenAPI',
    description:
      'Free public JSON API for Solana privacy protocol TVL: live on-chain balances for Privacy Cash, Helius Rings, Umbra, Cloak and more, plus TVL history and an OpenAPI 3.1 spec. No API key, CORS open.',
    url: `${SITE_URL}/developers`,
  },
  twitter: {
    title: 'Solana Privacy TVL API — Free JSON API & OpenAPI',
    description:
      'Free public JSON API for Solana privacy protocol TVL: live on-chain balances for Privacy Cash, Helius Rings, Umbra, Cloak and more, plus TVL history and an OpenAPI 3.1 spec. No API key, CORS open.',
  },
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
    note: 'Aggregate history',
  },
  {
    method: 'GET',
    path: '/api/v1/history/protocol?protocol=Privacy%20Cash&range=30d',
    note: 'Per-protocol history',
  },
  { method: 'GET', path: '/api/v1/openapi.json', note: 'OpenAPI 3.1' },
  {
    method: 'WEB',
    path: '/p/{slug}',
    note: 'Protocol deeplink (e.g. /p/voidify)',
  },
];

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
        <pre className="dev-code">{`curl -s ${SITE_URL}/api/v1/protocols | jq .totalTvlUsd`}</pre>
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
