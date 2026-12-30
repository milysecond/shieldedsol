/**
 * Static, crawlable descriptions for every tracked protocol. Rendered
 * server-side on /, /p/[slug], and in /llms.txt so search engines and answer
 * engines (Google AI Overviews, ChatGPT, Perplexity, Grok) get plain-HTML
 * answers instead of a client-rendered shell.
 *
 * Keep every claim here factual and tied to how src/lib/protocols.ts actually
 * measures the protocol. No marketing numbers.
 */
import {
  PROTOCOL_DEFINITIONS,
  PROTOCOL_PROGRAMS,
  PROTOCOL_X_HANDLES,
} from '@/lib/constants';
import { slugifyProtocol } from '@/lib/slug';

export type ProtocolCategory =
  | 'Shielded pool'
  | 'Mixer'
  | 'Confidential compute'
  | 'ZK infrastructure'
  | 'Private vaults';

export interface ProtocolProfile {
  name: string;
  slug: string;
  status: 'live' | 'sunset';
  /** counted in the headline privacy TVL total */
  countedInTotal: boolean;
  category: ProtocolCategory;
  url: string;
  linkText: string;
  /** One-sentence answer to "What is <name>?" */
  summary: string;
  /** Meta description for /p/<slug>, kept to about 160 characters */
  metaDescription?: string;
  /** How Shielded Sol measures it (methodology, plain English) */
  measured: string;
  assets: string[];
  programs: { id: string; label: string }[];
  x?: string;
}

const COPY: Record<
  string,
  Pick<ProtocolProfile, 'category' | 'summary' | 'measured' | 'metaDescription'> & {
    countedInTotal?: boolean;
  }
> = {
  'Privacy Cash': {
    metaDescription:
      'Privacy Cash is a Solana shielded-pool privacy protocol for private deposits and withdrawals. Live on-chain TVL, balances, assets and history.',
    category: 'Shielded pool',
    summary:
      'Privacy Cash is a Solana shielded-pool privacy protocol: users deposit SOL or supported SPL tokens into a shared pool and withdraw to a fresh address, breaking the public on-chain link between sender and receiver.',
    measured:
      'Shielded Sol reads the SOL balance of the Privacy Cash SOL pool and the token balances of its SPL vault (USDC, USDT, ORE and ZEC) directly from Solana RPC, then prices them in USD.',
  },
  Umbra: {
    metaDescription:
      'Umbra is a Solana privacy protocol with encrypted Arcium MPC pools (V1) and a zero-knowledge shielded pool (V2). Live on-chain TVL, assets and history.',
    category: 'Shielded pool',
    summary:
      'Umbra is a Solana privacy protocol. Umbra V1 runs encrypted pools on the Arcium MPC network, and Umbra V2 is a zero-knowledge shielded pool powered by Nimbus.',
    measured:
      'Shielded Sol adds the on-chain custody balances of every Umbra V1 (Arcium MPC) pool and every Umbra V2 (Nimbus) shielded-pool mint, including the UMBRA token. USDC and USDT are valued at $1 and SOL at the shared site price. When a live read fails, a recent last-good reading is shown and marked stale. Robinhood Chain balances are not included.',
  },
  Cloak: {
    metaDescription:
      'Cloak (cloak.ag) is private financial infrastructure on Solana: zero-knowledge UTXO shielded pools for private SOL, USDC and USDT transfers and swaps.',
    category: 'Shielded pool',
    summary:
      'Cloak (cloak.ag) is private financial infrastructure on Solana: zero-knowledge UTXO shielded pools for private SOL, USDC and USDT transfers, swaps and treasury operations.',
    measured:
      'Shielded Sol reads the SOL pool PDA and the USDC and USDT vault balances of the Cloak shield-pool program on-chain and prices them in USD.',
  },
  Arcium: {
    metaDescription:
      'Arcium is a confidential-computing (encrypted MPC) network on Solana and the compute layer behind Umbra V1. Live staked ARX value and history.',
    category: 'Confidential compute',
    summary:
      'Arcium is a confidential-computing (encrypted MPC) network on Solana. It is the compute layer behind Umbra V1 rather than a deposit pool.',
    measured:
      'Arcium has no shielded deposit pool, so Shielded Sol reports the ARX staked to Arcium node operators (read from the Arcium staking program) as its value.',
  },
  MagicBlock: {
    metaDescription:
      'MagicBlock One offers private SOL and USDC vaults on Solana, built on MagicBlock ephemeral-rollup infrastructure. Live on-chain TVL, assets and history.',
    category: 'Private vaults',
    summary:
      'MagicBlock One offers private SOL and USDC vaults on Solana, built on MagicBlock’s ephemeral-rollup infrastructure.',
    measured:
      'Shielded Sol reads the SOL and USDC balances of the MagicBlock private vaults on-chain and prices them in USD.',
  },
  'Helius Rings': {
    metaDescription:
      'Helius Rings is a confidential shielded pool from Helius, live on Solana mainnet since 9 November 2026. Live on-chain TVL, balances, assets and history.',
    category: 'Shielded pool',
    summary:
      'Helius Solana Privacy Rings is a confidential shielded pool from Helius. The permissionless Ring has been live on Solana mainnet since 9 November 2026; balances inside the Ring are encrypted.',
    measured:
      'Shielded Sol never decrypts private state. It reads the public custody of the Ring (the SOL interface PDA plus every canonical SPL interface vault), values USDC and USDT at $1 and SOL at the shared site price, and indexes public deposit and withdrawal flows from vault balance changes.',
  },
  'Light Protocol': {
    metaDescription:
      'Light Protocol is zero-knowledge compression infrastructure for Solana. It was acquired by Helius in 2026 and feeds Helius Privacy Rings.',
    category: 'ZK infrastructure',
    countedInTotal: false,
    summary:
      'Light Protocol is zero-knowledge compression infrastructure for Solana. It was acquired by Helius in 2026 and feeds Helius Privacy Rings.',
    measured:
      'Light Protocol is infrastructure, not a deposit pool, so it is listed for completeness with no pool TVL and is excluded from the total.',
  },
  Turbine: {
    category: 'Shielded pool',
    summary:
      'Turbine is a Solana privacy protocol whose shielded SOL is represented by the zSOL token.',
    measured:
      'Shielded Sol uses the total on-chain supply of zSOL, valued at the SOL price, as Turbine’s TVL.',
  },
  'Vanish Trade': {
    category: 'Private vaults',
    summary:
      'Vanish (vanish.trade) is a compliance-focused private trading protocol on Solana.',
    measured:
      'Shielded Sol reads the SOL balance of the Vanish on-chain vault and prices it in USD.',
  },
  Voidify: {
    category: 'Mixer',
    summary:
      'Voidify is a zero-knowledge mixer on Solana with “classic” and “nova” treasuries.',
    measured:
      'Shielded Sol sums the SOL in the Voidify classic and nova treasuries plus the nova USDC treasury, read on-chain.',
  },
  Mixoor: {
    metaDescription:
      'Mixoor (mixoor.fun) is a non-custodial Solana privacy tool using zero-knowledge proofs to break the on-chain link between wallets. Live TVL and history.',
    category: 'Mixer',
    summary:
      'Mixoor (mixoor.fun) is a non-custodial Solana privacy tool that uses zero-knowledge proofs to break the on-chain link between wallets for SOL and stablecoin transfers.',
    measured:
      'Shielded Sol reads the SOL, USDC and USD1 balances held by the Mixoor pool on-chain.',
  },
  Elusiv: {
    metaDescription:
      'Elusiv was one of the first zero-knowledge privacy protocols on Solana. It has shut down (sunset). Residual TVL and history on Shielded Sol.',
    category: 'Shielded pool',
    countedInTotal: false,
    summary:
      'Elusiv was one of the first zero-knowledge privacy protocols on Solana. It has shut down (sunset).',
    measured:
      'Residual balances still sitting in the Elusiv pool are shown for transparency but excluded from the total Solana privacy TVL.',
  },
};

export const PROTOCOL_PROFILES: ProtocolProfile[] = PROTOCOL_DEFINITIONS.map(
  (d) => {
    const copy = COPY[d.name];
    const status = d.status === 'sunset' ? 'sunset' : 'live';
    return {
      name: d.name,
      slug: slugifyProtocol(d.name),
      status,
      countedInTotal: status === 'live' && copy?.countedInTotal !== false,
      category: copy?.category || 'Shielded pool',
      url: d.url,
      linkText:
        ('linkText' in d && d.linkText) ||
        d.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''),
      metaDescription: copy?.metaDescription,
      summary:
        copy?.summary || `${d.name} is a privacy protocol on Solana.`,
      measured:
        copy?.measured ||
        `Shielded Sol reads ${d.name} pool balances directly from Solana RPC.`,
      assets: d.pools.filter((a) => a !== 'OTHER'),
      programs: PROTOCOL_PROGRAMS[d.name] || [],
      x: PROTOCOL_X_HANDLES[d.name],
    };
  }
);

export function getProfileBySlug(slug: string): ProtocolProfile | null {
  const key = slug.trim().toLowerCase();
  return (
    PROTOCOL_PROFILES.find(
      (p) => p.slug === key || p.name.toLowerCase() === key
    ) || null
  );
}
