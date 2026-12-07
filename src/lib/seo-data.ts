/**
 * Server-only snapshot of current TVL for crawlable copy (/, /p/[slug],
 * /llms.txt, JSON-LD). Reads the latest Turso snapshots written by the live
 * /api/protocols path and the daily cron. Cached ~90s so SSR TTFB stays low
 * while "last updated" remains within a couple of minutes of live data.
 */
import { cache } from 'react';
import { getLatestTvlSnapshots, hasTurso } from '@/lib/db';
import { cachedJson } from '@/lib/edge-cache';
import { PROTOCOL_PROFILES } from '@/lib/protocol-profiles';
import { getServedProtocols, withTimeout } from '@/lib/snapshot';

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
/** Short enough that "last updated" stays within a few minutes of live. */
export const SEO_SNAPSHOT_TTL_MS = 90_000;

/** Preferred: the cron snapshot every other reader serves */
async function loadFromServed(): Promise<SeoSnapshot | null> {
  const data = await withTimeout(getServedProtocols(), 3000, 'served snapshot');
  if (!data?.protocols?.length || !data.snapshotAt) return null;
  const byName = new Map(data.protocols.map((p) => [p.name, p]));
  const asOf = data.snapshotAt;
  const rows: SeoProtocolRow[] = PROTOCOL_PROFILES.map((pr) => {
    const p = byName.get(pr.name);
    const ok = p && !p.error;
    return { name: pr.name, slug: pr.slug, tvlUsd: ok ? p!.tvl : null, asOf: ok ? asOf : null };
  });
  return { totalTvlUsd: data.totalTvl, asOf, rows };
}

async function loadSeoSnapshot(timeoutMs = 2000): Promise<SeoSnapshot | null> {
  if (!hasTurso()) return null;
  try {
    const since = new Date(Date.now() - WINDOW_MS).toISOString();
    const names = PROTOCOL_PROFILES.map((p) => p.name);
    const rows = await Promise.race([
      getLatestTvlSnapshots(since, names),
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

async function loadSeoSnapshotCached(): Promise<SeoSnapshot | null> {
  return cachedJson('seo-snapshot-v2', SEO_SNAPSHOT_TTL_MS, async () => {
    try {
      const s = await loadFromServed();
      if (s) return s;
    } catch (err) {
      console.error('seo from served snapshot failed:', err);
    }
    return loadSeoSnapshot();
  });
}

/** Request-deduped (metadata + page share one read) + 90s edge cache */
export const getSeoSnapshot = cache(() => loadSeoSnapshotCached());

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
