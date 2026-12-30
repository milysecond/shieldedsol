/**
 * Shielded SOL / USDC analytics: asset mix, protocol shares, and 7d / 30d
 * changes in native units, from Turso pool_balances history.
 *
 * "Then" values are medians of all readings in a window around t-7d / t-30d
 * (same approach as movers.ts), so one odd reading can't fake a change.
 * Pools are keyed by protocol + asset + address, so pools that share an
 * asset name (e.g. Voidify's two SOL pools) are tracked separately.
 *
 * Native SOL = asset "SOL" / "SOL (V2)". USDC = "USDC" / "USDC (V2)".
 * Liquid-staked SOL (ZSOL) is counted with the other tokens in the mix.
 */
import { executePipeline, hasTurso } from '@/lib/db';
import { cachedJson } from '@/lib/edge-cache';
import type { Protocol, ProtocolsResponse } from '@/lib/protocols';
import { slugifyProtocol } from '@/lib/slug';
import { isCounted, withTimeout } from '@/lib/snapshot';

const H = 60 * 60 * 1000;
const DAY = 24 * H;

export type AssetKey = 'SOL' | 'USDC';
export type PeriodKey = 'd7' | 'd30';

const WINDOWS: Record<PeriodKey, { ago: number; half: number }> = {
  d7: { ago: 7 * DAY, half: 3 * H },
  d30: { ago: 30 * DAY, half: 6 * H },
};

export function assetKey(asset: string): AssetKey | null {
  const base = asset.replace(/ \(V2\)$/, '');
  if (base === 'SOL') return 'SOL';
  if (base === 'USDC') return 'USDC';
  return null;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

export interface ShareSlice {
  name: string;
  slug?: string;
  usd: number;
  /** native units (SOL / USDC); omitted for mixed groups */
  amount?: number;
  pct: number;
}

export interface ProtocolAssetChange {
  name: string;
  slug: string;
  now: number;
  then: number;
  change: number;
}

export interface AssetPeriod {
  now: number;
  then: number;
  change: number;
  pct: number | null;
  /** change valued at the current price */
  changeUsd: number;
  byProtocol: ProtocolAssetChange[];
}

export interface SeriesPoint {
  /** YYYY-MM-DD (UTC) */
  day: string;
  sol: number | null;
  usdc: number | null;
}

export interface AssetChartsData {
  asOf: string;
  solPrice: number;
  mix: ShareSlice[];
  totalUsd: number;
  totals: Record<AssetKey, { amount: number; usd: number }>;
  shares: Record<AssetKey, ShareSlice[]>;
  periods: Record<PeriodKey, Record<AssetKey, AssetPeriod> | null>;
  series: SeriesPoint[];
}

const ASSET_SQL = `(asset IN ('SOL', 'SOL (V2)', 'USDC', 'USDC (V2)'))`;

type PoolEntry = { protocol: string; asset: AssetKey; bal: number };

async function loadThen(nowMs: number, k: PeriodKey): Promise<Map<string, PoolEntry>> {
  const { ago, half } = WINDOWS[k];
  const c = nowMs - ago;
  const [rows] = await executePipeline([
    {
      sql: `SELECT protocol_name, asset, address, balance FROM pool_balances
            WHERE timestamp >= ? AND timestamp <= ? AND ${ASSET_SQL}`,
      args: [new Date(c - half).toISOString(), new Date(c + half).toISOString()],
    },
  ]);
  const acc = new Map<string, { protocol: string; asset: AssetKey; xs: number[] }>();
  for (const r of rows || []) {
    const asset = assetKey(String(r.asset));
    if (!asset) continue;
    const protocol = String(r.protocol_name);
    const key = `${protocol}|${r.asset}|${r.address ?? ''}`;
    const e = acc.get(key) || acc.set(key, { protocol, asset, xs: [] }).get(key)!;
    e.xs.push(Number(r.balance) || 0);
  }
  const out = new Map<string, PoolEntry>();
  for (const [key, e] of acc) {
    out.set(key, { protocol: e.protocol, asset: e.asset, bal: median(e.xs) ?? 0 });
  }
  return out;
}

/** Daily median per asset of per-timestamp totals, computed in Turso.
 * Returning ~31 daily rows instead of one row per timestamp, protocol and
 * asset keeps this query fast as history grows. */
async function loadDaily(nowMs: number, counted: Set<string>): Promise<SeriesPoint[]> {
  if (!counted.size) return [];
  const start = new Date(nowMs - 30 * DAY - 12 * H).toISOString();
  const names = [...counted];
  const placeholders = names.map(() => '?').join(', ');
  const [rows] = await executePipeline([
    {
      sql: `
            WITH per_ts AS (
              SELECT timestamp,
                SUM(CASE WHEN asset IN ('SOL', 'SOL (V2)') THEN balance ELSE 0 END) AS sol,
                SUM(CASE WHEN asset IN ('USDC', 'USDC (V2)') THEN balance ELSE 0 END) AS usdc
              FROM pool_balances
              WHERE timestamp >= ? AND ${ASSET_SQL}
                AND protocol_name IN (${placeholders})
              GROUP BY timestamp
            ), vals AS (
              SELECT substr(timestamp, 1, 10) AS day, 'SOL' AS asset, sol AS v FROM per_ts WHERE sol > 0
              UNION ALL
              SELECT substr(timestamp, 1, 10) AS day, 'USDC' AS asset, usdc AS v FROM per_ts WHERE usdc > 0
            ), ranked AS (
              SELECT day, asset, v,
                ROW_NUMBER() OVER (PARTITION BY day, asset ORDER BY v) AS rn,
                COUNT(*) OVER (PARTITION BY day, asset) AS n
              FROM vals
            ), med AS (
              SELECT day, asset, AVG(v) AS median FROM ranked
              WHERE rn IN ((n + 1) / 2, (n + 2) / 2)
              GROUP BY day, asset
            )
            SELECT day,
              MAX(CASE WHEN asset = 'SOL' THEN median END) AS sol,
              MAX(CASE WHEN asset = 'USDC' THEN median END) AS usdc
            FROM med GROUP BY day ORDER BY day
            `,
      args: [start, ...names],
    },
  ]);
  return (rows || [])
    .map((r) => ({
      day: String(r.day),
      sol: r.sol == null ? null : Number(r.sol),
      usdc: r.usdc == null ? null : Number(r.usdc),
    }))
    .slice(-31);
}

function pct(part: number, total: number): number {
  return total > 0 ? (part / total) * 100 : 0;
}

async function compute(data: ProtocolsResponse): Promise<AssetChartsData | null> {
  const protocols: Protocol[] = (data.protocols || []).filter(
    (p) => isCounted(p) && !p.error
  );
  if (!protocols.length) return null;
  const solPrice = data.solPrice || 0;
  const nowMs = Date.parse(data.snapshotAt || data.updatedAt) || Date.now();

  // ---- current composition from the served snapshot ----
  const mixUsd = new Map<string, { usd: number; amount: number }>();
  const nowPools = new Map<string, PoolEntry>();
  const shareBy: Record<AssetKey, Map<string, { usd: number; amount: number }>> = {
    SOL: new Map(),
    USDC: new Map(),
  };
  let totalUsd = 0;
  for (const p of protocols) {
    for (const pool of p.pools || []) {
      const usd = pool.usd || 0;
      totalUsd += usd;
      const k = assetKey(pool.asset);
      const mixName = k ?? (pool.asset.startsWith('OTHER') ? 'Other tokens' : pool.asset.replace(/ \(V2\)$/, ''));
      const m = mixUsd.get(mixName) || mixUsd.set(mixName, { usd: 0, amount: 0 }).get(mixName)!;
      m.usd += usd;
      m.amount += pool.balance || 0;
      if (!k) continue;
      const key = `${p.name}|${pool.asset}|${pool.address ?? ''}`;
      const e = nowPools.get(key) || nowPools.set(key, { protocol: p.name, asset: k, bal: 0 }).get(key)!;
      e.bal += pool.balance || 0;
      const s = shareBy[k].get(p.name) || shareBy[k].set(p.name, { usd: 0, amount: 0 }).get(p.name)!;
      s.usd += usd;
      s.amount += pool.balance || 0;
    }
  }

  // Asset mix: SOL, USDC, USDT, then everything else folded into "Other tokens"
  const mixOrder = ['SOL', 'USDC', 'USDT'];
  const mix: ShareSlice[] = [];
  let rest = 0;
  for (const name of mixOrder) {
    const m = mixUsd.get(name);
    if (m && m.usd > 0) mix.push({ name, usd: m.usd, amount: m.amount, pct: pct(m.usd, totalUsd) });
  }
  for (const [name, m] of mixUsd) {
    if (!mixOrder.includes(name)) rest += m.usd;
  }
  if (rest > 0) mix.push({ name: 'Other tokens', usd: rest, pct: pct(rest, totalUsd) });

  const shares = {} as Record<AssetKey, ShareSlice[]>;
  const totals = {} as Record<AssetKey, { amount: number; usd: number }>;
  for (const k of ['SOL', 'USDC'] as AssetKey[]) {
    const entries = [...shareBy[k].entries()].filter(([, v]) => v.amount > 0);
    const amount = entries.reduce((s, [, v]) => s + v.amount, 0);
    const usd = entries.reduce((s, [, v]) => s + v.usd, 0);
    totals[k] = { amount, usd };
    const sorted = entries.sort((a, b) => b[1].amount - a[1].amount);
    const top = sorted.slice(0, 5);
    const tail = sorted.slice(5);
    shares[k] = top.map(([name, v]) => ({
      name,
      slug: slugifyProtocol(name),
      usd: v.usd,
      amount: v.amount,
      pct: pct(v.amount, amount),
    }));
    if (tail.length) {
      const amt = tail.reduce((s, [, v]) => s + v.amount, 0);
      shares[k].push({
        name: `${tail.length} smaller pool${tail.length > 1 ? 's' : ''}`,
        usd: tail.reduce((s, [, v]) => s + v.usd, 0),
        amount: amt,
        pct: pct(amt, amount),
      });
    }
  }

  // ---- history ----
  const periods: AssetChartsData['periods'] = { d7: null, d30: null };
  let series: SeriesPoint[] = [];
  if (hasTurso()) {
    const counted = new Set(protocols.map((p) => p.name));
    const [t7, t30, daily] = await Promise.all([
      loadThen(nowMs, 'd7').catch(() => null),
      loadThen(nowMs, 'd30').catch(() => null),
      loadDaily(nowMs, counted).catch(() => [] as SeriesPoint[]),
    ]);
    series = daily;
    for (const [pk, then] of [['d7', t7], ['d30', t30]] as [PeriodKey, typeof t7][]) {
      if (!then || then.size === 0) continue;
      const res = {} as Record<AssetKey, AssetPeriod>;
      for (const k of ['SOL', 'USDC'] as AssetKey[]) {
        const byP = new Map<string, { now: number; then: number }>();
        for (const e of nowPools.values()) {
          if (e.asset !== k) continue;
          const x = byP.get(e.protocol) || byP.set(e.protocol, { now: 0, then: 0 }).get(e.protocol)!;
          x.now += e.bal;
        }
        for (const e of then.values()) {
          if (e.asset !== k || !counted.has(e.protocol)) continue;
          const x = byP.get(e.protocol) || byP.set(e.protocol, { now: 0, then: 0 }).get(e.protocol)!;
          x.then += e.bal;
        }
        const byProtocol: ProtocolAssetChange[] = [...byP.entries()]
          .map(([name, v]) => ({
            name,
            slug: slugifyProtocol(name),
            now: v.now,
            then: v.then,
            change: v.now - v.then,
          }))
          .filter((r) => r.now > 0.0001 || r.then > 0.0001)
          .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
        const now = byProtocol.reduce((s, r) => s + r.now, 0);
        const thenSum = byProtocol.reduce((s, r) => s + r.then, 0);
        const change = now - thenSum;
        const price = k === 'SOL' ? solPrice : 1;
        res[k] = {
          now,
          then: thenSum,
          change,
          pct: thenSum > 0 ? (change / thenSum) * 100 : null,
          changeUsd: change * price,
          byProtocol,
        };
      }
      periods[pk] = res;
    }
  }

  return {
    asOf: data.snapshotAt || data.updatedAt,
    solPrice,
    mix,
    totalUsd,
    totals,
    shares,
    periods,
    series,
  };
}

const STORE_KEY = 'asset_charts_v1';
/** A stored result older than this is not served as a fallback */
const STORED_MAX_AGE_MS = 6 * 60 * 60 * 1000;

type StoredAssetCharts = { savedAt: string; data: AssetChartsData };

/** Last result saved by the cron (one small primary-key read). */
async function readStored(): Promise<StoredAssetCharts | null> {
  if (!hasTurso()) return null;
  try {
    const [rows] = await executePipeline([
      { sql: 'SELECT value FROM site_state WHERE key = ?', args: [STORE_KEY] },
    ]);
    const raw = rows?.[0]?.value;
    if (!raw) return null;
    const parsed = JSON.parse(String(raw)) as StoredAssetCharts;
    if (!parsed?.data || !parsed.savedAt) return null;
    return parsed;
  } catch (err) {
    console.error('asset charts stored read failed:', err);
    return null;
  }
}

async function writeStored(data: AssetChartsData): Promise<void> {
  if (!hasTurso()) return;
  const now = new Date().toISOString();
  const value: StoredAssetCharts = { savedAt: now, data };
  await executePipeline([
    {
      sql: "INSERT INTO site_state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
      args: [STORE_KEY, JSON.stringify(value), now],
    },
  ]);
}

function storedIsUsable(s: StoredAssetCharts | null): s is StoredAssetCharts {
  if (!s) return false;
  const age = Date.now() - Date.parse(s.savedAt);
  return Number.isFinite(age) && age < STORED_MAX_AGE_MS;
}

/**
 * Cron: compute the asset charts once per snapshot and save them in Turso,
 * so page and API requests read one small row instead of scanning
 * pool_balances history on every cold cache. Never throws.
 */
export async function precomputeAssetCharts(
  data: ProtocolsResponse
): Promise<'saved' | 'empty' | 'error'> {
  try {
    const fresh = await withTimeout(compute(data), 20_000, 'asset-charts-cron');
    if (!fresh) return 'empty';
    await writeStored(fresh);
    return 'saved';
  } catch (err) {
    console.error('asset charts precompute failed:', err);
    return 'error';
  }
}

/**
 * Cached ~5 min per snapshot. On a cold cache, use the result the cron saved
 * for this snapshot; otherwise compute (8 s cap) and fall back to the last
 * saved result (up to 6 h old) instead of returning nothing.
 */
export async function getAssetCharts(
  data: ProtocolsResponse
): Promise<AssetChartsData | null> {
  const asOf = data.snapshotAt || data.updatedAt || 'live';
  const key = 'asset-charts-v1-' + asOf;
  try {
    return await cachedJson(key, 300_000, async () => {
      const stored = await readStored();
      if (stored && stored.data.asOf === asOf) return stored.data;
      try {
        const fresh = await withTimeout(compute(data), 8000, 'asset-charts');
        if (fresh) {
          if (!storedIsUsable(stored)) {
            try {
              await writeStored(fresh);
            } catch (err) {
              console.error('asset charts store failed:', err);
            }
          }
          return fresh;
        }
      } catch (err) {
        console.error('asset charts compute failed:', err);
      }
      return storedIsUsable(stored) ? stored.data : null;
    });
  } catch (err) {
    console.error('asset charts failed:', err);
    return null;
  }
}
