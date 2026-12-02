/** Share-text and X intent URL helpers. Handles come from PROTOCOL_X_HANDLES. */
import { PROTOCOL_X_HANDLES, SITE_URL } from '@/lib/constants';
import { protocolDeepLink } from '@/lib/slug';

export const SHIELDED_SOL_HANDLE = 'shieldedsol';

export function officialHandle(protocolName: string): string | null {
  return PROTOCOL_X_HANDLES[protocolName] || null;
}

/** Unique @mentions: @shieldedsol first, then each verified protocol handle. */
export function mentionTags(protocolNames: string[]): string {
  const seen = new Set<string>();
  const tags: string[] = [];
  const push = (handle: string | null | undefined) => {
    if (!handle) return;
    const key = handle.replace(/^@/, '').toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    tags.push(`@${handle.replace(/^@/, '')}`);
  };
  push(SHIELDED_SOL_HANDLE);
  for (const name of protocolNames) push(officialHandle(name));
  return tags.join(' ');
}

export function fmtShareUsd(n: number): string {
  if (!n || n <= 0) return '$--';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'K';
  if (n >= 10) return '$' + Math.round(n);
  return '$' + n.toFixed(2);
}

export function buildHomepageShare(
  totalTvl: number | null,
  top: { name: string; tvl: number }[]
): { text: string; tvlFormatted: string; topBlock: string; tags: string } {
  const tvlFormatted = totalTvl == null ? '--' : fmtShareUsd(totalTvl);
  const topBlock = top
    .slice(0, 3)
    .map((p) => `${p.name}  ${fmtShareUsd(p.tvl)}`)
    .join('\n');
  const tags = mentionTags(top.slice(0, 3).map((p) => p.name));
  const text = [`Solana privacy pool TVL: ${tvlFormatted}`, topBlock || null, tags || null]
    .filter(Boolean)
    .join('\n\n');
  return { text, tvlFormatted, topBlock, tags };
}

export function homepageShareText(
  totalTvl: number | null,
  top: { name: string; tvl: number }[]
): string {
  return buildHomepageShare(totalTvl, top).text;
}

export function protocolShareText(opts: {
  name: string;
  tvlLabel: string;
  stats?: string | null;
}): string {
  const tags = mentionTags([opts.name]);
  return [`${opts.name} on Shielded Sol: ${opts.tvlLabel}`, opts.stats || null, tags || null]
    .filter(Boolean)
    .join('\n\n');
}

export function tweetIntentUrl(text: string, url: string): string {
  const params = new URLSearchParams({ text, url });
  return `https://twitter.com/intent/tweet?${params.toString()}`;
}

export function protocolTweetIntent(opts: {
  name: string;
  tvlLabel: string;
  stats?: string | null;
}): string {
  const text = protocolShareText(opts);
  const url = protocolDeepLink(opts.name, SITE_URL);
  return tweetIntentUrl(text, url);
}

export function homepageTweetIntent(
  totalTvl: number | null,
  top: { name: string; tvl: number }[]
): string {
  return tweetIntentUrl(homepageShareText(totalTvl, top), SITE_URL);
}
