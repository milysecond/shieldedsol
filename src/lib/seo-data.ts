/**
 * Server-only snapshot of current TVL for crawlable copy (/, /p/[slug],
 * /llms.txt, JSON-LD). Reads the latest Turso snapshots written by the live
 * /api/protocols path and the daily cron. Never blocks a page for long: on
 * timeout or error it returns null and pages render without numbers.
 */
import { cache } from 'react';
import { getRecentTvlSnapshots, hasTurso } from '@/lib/db';
import { PROTOCOL_PROFILES } from '@/lib/protocol-profiles';

export interface SeoProtocolRow {
  name: string;
  slug: string;
  tvlUsd: number | null;
  asOf: string | null;
}

export interface SeoSnapshot {
  /** sum of live, counted protocols with a fresh reading */
  totalTvlUsd: number;
  /** newest snapshot timestamp (ISO, UTC) */
  asOf: string;
  rows: SeoProtocolRow[];
}

const WINDOW_MS = 48 * 60 * 60 * 1000;

async function loadSeoSnapshot(timeoutMs = 2500): Promise<SeoSnapshot | null> {
  if (!hasTurso()) return null;
  try {
    const since = new Date(Date.now() - WINDOW_MS).toISOString();
    const rows = await Promise.race([
      getRecentTvlSnapshots(since),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('seo snapshot timeout')), timeoutMs)
      ),
    ]);
    const latest = new Map<string, { tvl: number; ts: string }>();
    for (const r of rows) {
      const name = String(r.protocol_name ?? '');
      const ts = String(r.timestamp ?? '');
      const tvl = Number(r.tvl_usd);
      if (!name || !ts || !Number.isFinite(tvl)) continue;
      const cur = latest.get(name);
      if (!cur || ts > cur.ts) latest.set(name, { tvl, ts });
    }
    if (latest.size === 0) return null;

    let total = 0;
    let asOf = '';
    const out: SeoProtocolRow[] = PROTOCOL_PROFILES.map((p) => {
      const hit = latest.get(p.name);
      if (hit && p.countedInTotal) total += hit.tvl;
      if (hit && hit.ts > asOf) asOf = hit.ts;
      return {
        name: p.name,
        slug: p.slug,
        tvlUsd: hit ? hit.tvl : null,
        asOf: hit ? hit.ts : null,
      };
    });
    if (!asOf) return null;
    return { totalTvlUsd: total, asOf, rows: out };
  } catch (err) {
    console.error('getSeoSnapshot failed:', err);
    return null;
  }
}

/** Request-deduped (metadata + page share one Turso read) */
export const getSeoSnapshot = cache(() => loadSeoSnapshot());

export function fmtUsd(n: number): string {
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  if (n >= 10) return `$${Math.round(n).toLocaleString('en-US')}`;
  return `$${n.toFixed(2)}`;
}

/** e.g. "30 Nov 2026" (UTC date of the snapshot) */
export function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** e.g. "30 Nov 2026, 09:39 UTC" */
export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  const date = fmtDate(iso);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${date}, ${hh}:${mm} UTC`;
}
