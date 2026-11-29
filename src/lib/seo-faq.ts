/** Shared answer-style copy (HTML FAQ, FAQPage JSON-LD, llms.txt). */
import { PROTOCOL_PROFILES, type ProtocolProfile } from '@/lib/protocol-profiles';
import { fmtDate, fmtUsd, type SeoSnapshot } from '@/lib/seo-data';
import type { FaqItem } from '@/lib/structured-data';

const LIVE_COUNTED = PROTOCOL_PROFILES.filter((p) => p.countedInTotal);

export const SITE_DEFINITION =
  'Shielded Sol is a free, independent dashboard that tracks total value locked (TVL) in Solana privacy protocols in real time. It reads shielded-pool and vault balances directly from Solana mainnet, prices them in USD, and stores the history so you can compare Privacy Cash, Helius Rings, Umbra, Cloak, Arcium and other Solana privacy projects side by side.';

export function rankedRows(snapshot: SeoSnapshot | null) {
  if (!snapshot) return [];
  return snapshot.rows
    .filter((r) => r.tvlUsd != null)
    .filter((r) => LIVE_COUNTED.some((p) => p.name === r.name))
    .sort((a, b) => (b.tvlUsd || 0) - (a.tvlUsd || 0));
}

export function homeFaq(snapshot: SeoSnapshot | null): FaqItem[] {
  const ranked = rankedRows(snapshot);
  const top = ranked[0];
  const items: FaqItem[] = [
    { q: 'What is Shielded Sol?', a: SITE_DEFINITION },
    {
      q: 'What are Solana privacy protocols?',
      a: 'Solana privacy protocols let users move SOL and SPL tokens without exposing the full public link between sender, receiver and amount. Most use shielded pools: you deposit into a shared pool and later withdraw or transfer privately, with zero-knowledge proofs (Privacy Cash, Cloak, Helius Rings, Umbra V2) or encrypted multi-party computation (Arcium, Umbra V1) enforcing correctness.',
    },
  ];
  if (snapshot) {
    items.push({
      q: 'How much TVL is in Solana privacy protocols?',
      a: `As of ${fmtDate(snapshot.asOf)}, Shielded Sol measures about ${fmtUsd(snapshot.totalTvlUsd)} of total value locked across ${LIVE_COUNTED.length} live Solana privacy protocols. The number updates continuously on shieldedsol.com.`,
    });
  }
  if (top && top.tvlUsd != null) {
    const second = ranked[1];
    items.push({
      q: 'Which Solana privacy protocol has the most TVL?',
      a: `${top.name} currently has the most TVL of any Solana privacy protocol tracked by Shielded Sol, at about ${fmtUsd(top.tvlUsd)}${second && second.tvlUsd != null ? `, followed by ${second.name} at about ${fmtUsd(second.tvlUsd)}` : ''} (as of ${fmtDate(snapshot!.asOf)}).`,
    });
  }
  items.push(
    {
      q: 'How does Shielded Sol measure privacy TVL?',
      a: 'Deposits into a privacy protocol are public even when what happens inside the pool is private. Shielded Sol reads the on-chain custody accounts of each protocol (pool PDAs, vault token accounts, or shielded token supply) through Solana RPC and prices each asset in USD. It never decrypts private balances. Infrastructure (Light Protocol) and sunset protocols (Elusiv) are listed but excluded from the total.',
    },
    {
      q: 'Which Solana privacy protocols does Shielded Sol track?',
      a: `${PROTOCOL_PROFILES.map((p) => p.name).join(', ')}. Elusiv is shown as sunset. Projects that are not yet measurable (no public vaults, multi-chain, or pre-launch) are listed on the Look Out page.`,
    },
    {
      q: 'Is there an API for Solana privacy TVL data?',
      a: 'Yes. Shielded Sol has a free public JSON API with no key and open CORS: GET https://www.shieldedsol.com/api/v1/protocols for live TVL, /api/v1/protocols/{slug} for one protocol, and /api/v1/history/tvl?range=30d for history. An OpenAPI 3.1 spec is at /api/v1/openapi.json.',
    },
    {
      q: 'How do I get a new privacy protocol listed?',
      a: 'Submit it at https://www.shieldedsol.com/add with the protocol’s on-chain pool or vault addresses. Protocols are added once their balances can be verified on Solana mainnet.',
    }
  );
  return items;
}

export function protocolFaq(
  p: ProtocolProfile,
  snapshot: SeoSnapshot | null
): FaqItem[] {
  const row = snapshot?.rows.find((r) => r.name === p.name);
  const items: FaqItem[] = [{ q: `What is ${p.name}?`, a: p.summary }];
  if (row?.tvlUsd != null && row.asOf && p.status === 'live' && p.category !== 'ZK infrastructure') {
    const label = p.name === 'Arcium' ? 'staked ARX value' : 'TVL';
    items.push({
      q: `What is ${p.name}'s TVL?`,
      a: `${p.name}'s ${label} is about ${fmtUsd(row.tvlUsd)} as of ${fmtDate(row.asOf)}, measured on-chain by Shielded Sol. Live figures, asset composition and history are at https://www.shieldedsol.com/p/${p.slug}.`,
    });
  }
  items.push({ q: `How is ${p.name} tracked?`, a: p.measured });
  if (p.assets.length) {
    items.push({
      q: `Which assets does ${p.name} support?`,
      a: `Shielded Sol tracks ${p.name} balances in ${p.assets.join(', ')}${p.name === 'Helius Rings' || p.name === 'Umbra' ? ', plus other supported SPL tokens' : ''}.`,
    });
  }
  if (p.status === 'sunset') {
    items.push({
      q: `Is ${p.name} still live?`,
      a: `No. ${p.name} has shut down. Shielded Sol keeps its residual on-chain balances visible but excludes them from total Solana privacy TVL.`,
    });
  }
  return items;
}
