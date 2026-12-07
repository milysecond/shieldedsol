/**
 * TVL changes and price-neutral net flows from Turso history.
 *
 * Robust comparisons: the "then" value is the MEDIAN of all history points
 * in a window around t-Δ (not a single point), so one odd reading can't
 * fake a move. History itself is only written from clean cron reads.
 *
 * Net flow (movers + alerts) = Σ (balance_now − median balance_then) ×
 * price_now per pool asset, so SOL price moves alone don't count as flows.
 */
import { executePipeline, hasTurso } from '@/lib/db';
import { cachedJson } from '@/lib/edge-cache';
import type {
  ChangePoint,
  Protocol,
  ProtocolChange,
  ProtocolsResponse,
} from '@/lib/protocols';
import { slugifyProtocol } from '@/lib/slug';
import { isCounted, withTimeout } from '@/lib/snapshot';

const H = 60 * 60 * 1000;

export const WINDOWS = {
  h1: { ago: 1 * H, half: 20 * 60 * 1000 },
  h24: { ago: 24 * H, half: 45 * 60 * 1000 },
  d7: { ago: 7 * 24 * H, half: 3 * H },
  d30: { ago: 30 * 24 * H, half: 6 * H },
} as const;
export type WindowKey = keyof typeof WINDOWS;

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

function range(nowMs: number, w: WindowKey): [string, string] {
  const { ago, half } = WINDOWS[w];
  const c = nowMs - ago;
  return [new Date(c - half).toISOString(), new Date(c + half).toISOString()];
}

/** Median TVL per protocol in each window */
async function loadTvlThen(
  nowMs: number,
  keys: WindowKey[]
): Promise<Record<WindowKey, Map<string, number>>> {
  const res = await executePipeline(
    keys.map((k) => {
      const [a, b] = range(nowMs, k);
      return {
        sql: `SELECT protocol_name, tvl_usd FROM tvl_snapshots
              WHERE timestamp >= ? AND timestamp <= ?`,
        args: [a, b],
      };
    })
  );
  const out = {} as Record<WindowKey, Map<string, number>>;
  keys.forEach((k, i) => {
    const by = new Map<string, number[]>();
    for (const r of res[i] || []) {
      const n = String(r.protocol_name);
      const v = Number(r.tvl_usd);
      if (!Number.isFinite(v)) continue;
      (by.get(n) || by.set(n, []).get(n)!).push(v);
    }
    const med = new Map<string, number>();
    for (const [n, xs] of by) {
      const m = median(xs);
      if (m != null) med.set(n, m);
    }
    out[k] = med;
  });
  return out;
}

type PoolThen = { bal: number; usd: number };

/** Median balance / usd per (protocol, asset, address) in a window */
async function loadPoolsThen(
  nowMs: number,
  k: WindowKey
): Promise<Map<string, Map<string, PoolThen>>> {
  const [a, b] = range(nowMs, k);
  const [rows] = await executePipeline([
    {
      sql: `SELECT protocol_name, asset, address, balance, usd_value FROM pool_balances
            WHERE timestamp >= ? AND timestamp <= ?`,
      args: [a, b],
    },
  ]);
  const acc = new Map<string, Map<string, { bal: number[]; usd: number[] }>>();
  for (const r of rows || []) {
    const p = String(r.protocol_name);
    const key = `${r.asset}|${r.address ?? ''}`;
    const m = acc.get(p) || acc.set(p, new Map()).get(p)!;
    const e = m.get(key) || m.set(key, { bal: [], usd: [] }).get(key)!;
    e.bal.push(Number(r.balance) || 0);
    e.usd.push(Number(r.usd_value) || 0);
  }
  const out = new Map<string, Map<string, PoolThen>>();
  for (const [p, m] of acc) {
    const mm = new Map<string, PoolThen>();
    for (const [key, e] of m) {
      mm.set(key, { bal: median(e.bal) ?? 0, usd: median(e.usd) ?? 0 });
    }
    out.set(p, mm);
  }
  return out;
}

/** Price-neutral net flow for one protocol vs its pools "then" */
export function netFlowUsd(p: Protocol, then: Map<string, PoolThen> | undefined): number | null {
  if (!then || then.size === 0) return null;
  const now = new Map<string, { bal: number; usd: number }>();
  for (const pool of p.pools || []) {
    const key = `${pool.asset}|${pool.address ?? ''}`;
    const e = now.get(key) || { bal: 0, usd: 0 };
    e.bal += pool.balance || 0;
    e.usd += pool.usd || 0;
    now.set(key, e);
  }
  let flow = 0;
  const keys = new Set([...now.keys(), ...then.keys()]);
  for (const key of keys) {
    const n = now.get(key) || { bal: 0, usd: 0 };
    const t = then.get(key) || { bal: 0, usd: 0 };
    if (key.startsWith('OTHER')) {
      // Aggregated long tail has no single balance: use USD delta
      flow += n.usd - t.usd;
      continue;
    }
    const price = n.bal > 0 ? n.usd / n.bal : t.bal > 0 ? t.usd / t.bal : 0;
    flow += (n.bal - t.bal) * price;
  }
  return flow;
}

export interface Mover {
  name: string;
  slug: string;
  usd: number;
  pct: number | null;
}

export interface MoversData {
  asOf: string;
  total: { now: number } & ProtocolChange;
  changes: Record<string, ProtocolChange>;
  /** Price-neutral net flow over 24h, counted live pools, by |usd| desc */
  flows24h: Mover[];
  inflows: Mover[];
  outflows: Mover[];
}

function change(now: number, then: number | undefined): ChangePoint | null {
  if (then == null || !Number.isFinite(then)) return null;
  return { usd: now - then, pct: then > 0 ? ((now - then) / then) * 100 : null };
}

/** Minimum |net flow| to list in the movers strip */
const MOVER_MIN_USD = 1_000;

async function computeMovers(data: ProtocolsResponse): Promise<MoversData | null> {
  if (!hasTurso() || !data.protocols?.length) return null;
  const nowMs = Date.parse(data.snapshotAt || data.updatedAt) || Date.now();
  const [tvlThen, pools24] = await Promise.all([
    loadTvlThen(nowMs, ['h24', 'd7', 'd30']),
    loadPoolsThen(nowMs, 'h24'),
  ]);
  const counted = data.protocols.filter((p) => isCounted(p) && !p.error);
  const changes: Record<string, ProtocolChange> = {};
  for (const p of data.protocols) {
    if (p.error || p.kind === 'infra') continue;
    changes[p.name] = {
      h24: change(p.tvl, tvlThen.h24.get(p.name)),
      d7: change(p.tvl, tvlThen.d7.get(p.name)),
      d30: change(p.tvl, tvlThen.d30.get(p.name)),
    };
  }
  // Total change: only when every counted pool has a "then" value
  const totalThen = (k: WindowKey) => {
    let s = 0;
    for (const p of counted) {
      const v = tvlThen[k].get(p.name);
      if (v == null) {
        // pool newer than the window: counts as 0 then (it didn't exist)
        continue;
      }
      s += v;
    }
    return s > 0 ? s : undefined;
  };
  const total = {
    now: data.totalTvl,
    h24: change(data.totalTvl, totalThen('h24')),
    d7: change(data.totalTvl, totalThen('d7')),
    d30: change(data.totalTvl, totalThen('d30')),
  };

  const flows24h: Mover[] = [];
  for (const p of counted) {
    if (p.stale) continue;
    const f = netFlowUsd(p, pools24.get(p.name));
    if (f == null) continue;
    const then = tvlThen.h24.get(p.name);
    flows24h.push({
      name: p.name,
      slug: slugifyProtocol(p.name),
      usd: f,
      pct: then && then > 0 ? (f / then) * 100 : null,
    });
  }
  flows24h.sort((a, b) => Math.abs(b.usd) - Math.abs(a.usd));
  return {
    asOf: data.snapshotAt || data.updatedAt,
    total,
    changes,
    flows24h,
    inflows: flows24h.filter((m) => m.usd >= MOVER_MIN_USD).slice(0, 3),
    outflows: flows24h.filter((m) => m.usd <= -MOVER_MIN_USD).slice(0, 3),
  };
}

/** Cached ~2 min; keyed by snapshot time so a new snapshot recomputes */
export async function getMovers(data: ProtocolsResponse): Promise<MoversData | null> {
  const key = `movers-v1-${data.snapshotAt || data.updatedAt || 'live'}`;
  try {
    return await cachedJson(key, 120_000, () =>
      withTimeout(computeMovers(data), 4000, 'movers')
    );
  } catch (err) {
    console.error('movers failed:', err);
    return null;
  }
}

/** Fresh (uncached) per-protocol net flows for the alert detector */
export async function netFlowsFor(
  data: ProtocolsResponse,
  k: WindowKey
): Promise<{ name: string; flow: number; then: number }[]> {
  const nowMs = Date.parse(data.snapshotAt || data.updatedAt) || Date.now();
  const [tvlThen, pools] = await Promise.all([
    loadTvlThen(nowMs, [k]),
    loadPoolsThen(nowMs, k),
  ]);
  const out: { name: string; flow: number; then: number }[] = [];
  for (const p of data.protocols) {
    if (!isCounted(p) || p.error || p.stale) continue;
    const then = tvlThen[k].get(p.name);
    const flow = netFlowUsd(p, pools.get(p.name));
    if (then == null || flow == null) continue;
    out.push({ name: p.name, flow, then });
  }
  return out;
}

export function fmtSignedUsd(n: number): string {
  const sign = n >= 0 ? '+' : '−';
  const a = Math.abs(n);
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(1)}K`;
  return `${sign}$${Math.round(a)}`;
}

export function fmtPct(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '';
  const sign = n >= 0 ? '+' : '−';
  return `${sign}${Math.abs(n).toFixed(1)}%`;
}
