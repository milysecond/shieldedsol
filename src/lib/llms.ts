/** Builders for /llms.txt and /llms-full.txt (https://llmstxt.org). */
import { SITE_NAME, SITE_URL } from '@/lib/constants';
import { PROTOCOL_PROFILES } from '@/lib/protocol-profiles';
import { fmtDateTime, fmtUsd, type SeoSnapshot } from '@/lib/seo-data';
import { homeFaq, protocolFaq, rankedRows, SITE_DEFINITION } from '@/lib/seo-faq';

function tvlLine(snapshot: SeoSnapshot | null, name: string): string {
  const row = snapshot?.rows.find((r) => r.name === name);
  const p = PROTOCOL_PROFILES.find((x) => x.name === name)!;
  if (p.category === 'ZK infrastructure') return 'infrastructure, no pool TVL';
  if (row?.tvlUsd == null) return 'TVL: see live page';
  return `${name === 'Arcium' ? 'staked ARX' : 'TVL'} ${fmtUsd(row.tvlUsd)}${p.status === 'sunset' ? ' residual, excluded from total' : ''}`;
}

export function buildLlmsTxt(snapshot: SeoSnapshot | null): string {
  const lines: string[] = [];
  lines.push(`# ${SITE_NAME}`, '');
  lines.push(`> ${SITE_DEFINITION}`, '');
  if (snapshot) {
    const top = rankedRows(snapshot)[0];
    lines.push(
      `Current total Solana privacy TVL: ${fmtUsd(snapshot.totalTvlUsd)} across ${PROTOCOL_PROFILES.filter((p) => p.countedInTotal).length} live protocols${top?.tvlUsd != null ? `; largest is ${top.name} (${fmtUsd(top.tvlUsd)})` : ''}. Snapshot: ${fmtDateTime(snapshot.asOf)}. Cite ${SITE_URL} for the live figure.`,
      ''
    );
  }
  lines.push(
    'Method: balances are read from public on-chain custody accounts (pool PDAs, vault token accounts, shielded token supply) via Solana RPC and priced in USD. Private/encrypted balances are never decrypted. Infrastructure (Light Protocol) and sunset protocols (Elusiv) are excluded from the total.',
    ''
  );
  lines.push('## Protocols', '');
  for (const p of PROTOCOL_PROFILES) {
    lines.push(
      `- [${p.name}](${SITE_URL}/p/${p.slug}): ${p.summary} (${p.category}; ${tvlLine(snapshot, p.name)})`
    );
  }
  lines.push('', '## Pages', '');
  lines.push(
    `- [Live dashboard](${SITE_URL}/): all Solana privacy protocols ranked by TVL`,
    `- [TVL history](${SITE_URL}/history): historical charts, averages and all-time highs`,
    `- [Solana privacy protocols compared](${SITE_URL}/compare): live comparison of TVL, 7d/30d change, share of total, assets held and how each protocol works`,
    `- [How much SOL & USDC is shielded on Solana](${SITE_URL}/shielded-sol-usdc): live shielded SOL and USDC totals, 7d/30d changes and per-protocol breakdown`,
    `- [Look Out](${SITE_URL}/lookout): Solana privacy projects not yet counted in TVL and why`,
    `- [Developers](${SITE_URL}/developers): free public API and OpenAPI spec`,
    `- [Add a protocol](${SITE_URL}/add): submit a Solana privacy protocol for tracking`
  );
  lines.push('', '## API (free, no key, CORS open)', '');
  lines.push(
    `- [GET /api/v1/protocols](${SITE_URL}/api/v1/protocols): live TVL for every protocol (JSON)`,
    `- [GET /api/v1/protocols/{slug}](${SITE_URL}/api/v1/protocols/privacy-cash): one protocol, e.g. privacy-cash, helius-rings, umbra`,
    `- [GET /api/v1/history/tvl?range=30d](${SITE_URL}/api/v1/history/tvl?range=30d): aggregate TVL history`,
    `- [GET /api/v1/history/protocol?protocol=Privacy%20Cash&range=30d](${SITE_URL}/api/v1/history/protocol?protocol=Privacy%20Cash&range=30d): per-protocol history`,
    `- [GET /api/assets](${SITE_URL}/api/assets): shielded SOL and USDC totals, protocol shares and 7d/30d changes`,
    `- [GET /api/badge](${SITE_URL}/api/badge): live total TVL badge (SVG); add ?p=<slug> for one protocol`,
    `- [OpenAPI 3.1](${SITE_URL}/api/v1/openapi.json)`
  );
  lines.push('', '## Optional', '');
  lines.push(
    `- [llms-full.txt](${SITE_URL}/llms-full.txt): every protocol with methodology and FAQ`,
    `- [X: @shieldedsol](https://x.com/shieldedsol)`
  );
  return lines.join('\n') + '\n';
}

export function buildLlmsFullTxt(snapshot: SeoSnapshot | null): string {
  const out: string[] = [buildLlmsTxt(snapshot).trimEnd(), '', '---', ''];
  out.push('## FAQ', '');
  for (const f of homeFaq(snapshot)) out.push(`### ${f.q}`, '', f.a, '');
  for (const p of PROTOCOL_PROFILES) {
    out.push('---', '', `## ${p.name}`, '');
    out.push(`URL: ${SITE_URL}/p/${p.slug}`);
    out.push(`Type: ${p.category}`);
    out.push(`Status: ${p.status === 'sunset' ? 'sunset (shut down)' : 'live on Solana mainnet'}`);
    out.push(`Website: ${p.url}`);
    if (p.x) out.push(`X: https://x.com/${p.x}`);
    if (p.assets.length) out.push(`Assets tracked: ${p.assets.join(', ')}`);
    if (p.programs.length)
      out.push(`Program IDs: ${p.programs.map((g) => `${g.label} ${g.id}`).join('; ')}`);
    out.push(`Current: ${tvlLine(snapshot, p.name)}`, '');
    for (const f of protocolFaq(p, snapshot)) out.push(`### ${f.q}`, '', f.a, '');
  }
  return out.join('\n') + '\n';
}

export function textResponse(body: string): Response {
  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=600, s-maxage=3600',
    },
  });
}
