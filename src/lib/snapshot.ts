/**
 * Authoritative protocols snapshot.
 *
 * One writer: the Cloudflare cron (/api/cron/tick) takes a full read, guards
 * it, and stores it in Turso. Every reader (/api/protocols, pages, OG, tweet
 * text) serves that snapshot instead of recomputing on cold requests, so
 * totals are identical across isolates and refreshes.
 *
 * Fail-safe rules
 * - A pool whose read failed (or collapsed vs its last good value) is served
 *   from its last good Turso value, marked stale. Never a fake $0.
 * - A big single-run jump (> SUSPECT_PCT) must repeat on the next run before
 *   it is accepted.
 * - History (tvl_snapshots / pool_balances / token_prices) is only written
 *   from a clean read: every counted pool fresh, prices OK.
 */
import { executePipeline, hasTurso } from '@/lib/db';
import { cachedJson } from '@/lib/edge-cache';
import {
  fetchProtocolsData,
  fetchProtocolsFresh,
  type Protocol,
  type ProtocolsResponse,
} from '@/lib/protocols';

type Stmt = { sql: string; args?: (string | number | null)[] };

const SCHEMA: Stmt[] = [
  {
    sql: `CREATE TABLE IF NOT EXISTS protocols_snapshot (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      json TEXT NOT NULL,
      quality TEXT NOT NULL,
      taken_at TEXT NOT NULL
    )`,
  },
  {
    sql: `CREATE TABLE IF NOT EXISTS protocol_last_good (
      name TEXT PRIMARY KEY,
      json TEXT NOT NULL,
      at TEXT NOT NULL
    )`,
  },
  {
    sql: `CREATE TABLE IF NOT EXISTS site_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
  },
  {
    sql: `CREATE TABLE IF NOT EXISTS alert_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      kind TEXT NOT NULL,
      protocol TEXT,
      win TEXT,
      amount_usd REAL,
      pct REAL,
      tvl_usd REAL,
      total_usd REAL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      emailed_at TEXT
    )`,
  },
  {
    sql: `CREATE INDEX IF NOT EXISTS idx_alert_events_created ON alert_events(created_at)`,
  },
  {
    sql: `CREATE INDEX IF NOT EXISTS idx_tvl_timestamp ON tvl_snapshots(timestamp)`,
  },
  {
    sql: `CREATE INDEX IF NOT EXISTS idx_pool_timestamp ON pool_balances(timestamp)`,
  },
];

let schemaReady: Promise<void> | null = null;
export function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = executePipeline(SCHEMA)
      .then(() => undefined)
      .catch((err) => {
        schemaReady = null;
        throw err;
      });
  }
  return schemaReady;
}

export function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timeout`)), ms)
    ),
  ]);
}

/** Pools that count toward the headline total */
export function isCounted(p: Protocol): boolean {
  return p.status === 'live' && p.kind !== 'infra';
}

export function sumTotal(protocols: Protocol[]): number {
  return protocols.reduce(
    (s, p) => (isCounted(p) && !p.error ? s + (p.tvl || 0) : s),
    0
  );
}

const LAST_GOOD_MAX_AGE_MS = 72 * 60 * 60 * 1000;
/** Single-run move vs last good that needs a confirming second run */
const SUSPECT_PCT = 0.2;
const SUSPECT_MIN_USD = 5_000;
/** Max share of total that may be carried stale in a history point */
const STALE_HISTORY_MAX_SHARE = 0.05;

type LastGood = Map<string, { p: Protocol; at: string }>;

function parseLastGood(rows: Record<string, unknown>[]): LastGood {
  const out: LastGood = new Map();
  for (const r of rows) {
    try {
      const p = JSON.parse(String(r.json)) as Protocol;
      out.set(String(r.name), { p, at: String(r.at) });
    } catch {
      /* skip corrupt row */
    }
  }
  return out;
}

function hhmm(iso: string): string {
  return iso.slice(11, 16);
}

function staleFrom(lg: { p: Protocol; at: string }): Protocol {
  const base = (lg.p.stats || '').replace(/ · stale \(last [^)]*\)$/, '');
  return {
    ...lg.p,
    error: undefined,
    stale: true,
    stats: `${base ? `${base} · ` : ''}stale (last good read ${hhmm(lg.at)} UTC)`,
  };
}

function isSuspectMove(p: Protocol, lg: { p: Protocol; at: string } | undefined) {
  if (!lg || !isCounted(p) || p.error || p.stale) return false;
  const prev = lg.p.tvl || 0;
  if (prev < SUSPECT_MIN_USD && (p.tvl || 0) < SUSPECT_MIN_USD) return false;
  const base = Math.max(prev, 1);
  return Math.abs((p.tvl || 0) - prev) / base > SUSPECT_PCT;
}

/**
 * Replace failed / collapsed rows with last good values (marked stale).
 * Read-only: used by the request-path fallback.
 */
function applyLastGood(
  data: ProtocolsResponse,
  lastGood: LastGood,
  hold: (p: Protocol) => boolean
): { protocols: Protocol[]; substituted: string[] } {
  const substituted: string[] = [];
  const now = Date.now();
  const protocols = data.protocols.map((p) => {
    const lg = lastGood.get(p.name);
    const fresh = lg && now - Date.parse(lg.at) < LAST_GOOD_MAX_AGE_MS;
    if ((p.error || hold(p)) && fresh && lg) {
      substituted.push(p.name);
      return staleFrom(lg);
    }
    return p;
  });
  return { protocols, substituted };
}

export interface CollectResult {
  status: 'ok' | 'skipped';
  reason?: string;
  quality?: 'clean' | 'degraded';
  takenAt?: string;
  totalTvl?: number;
  substituted?: string[];
  held?: string[];
  failed?: string[];
  historyWritten?: boolean;
  data?: ProtocolsResponse;
  prevCleanTotal?: number | null;
}

/** Cron-only: full read → guard → persist. */
export async function collectSnapshot(): Promise<CollectResult> {
  if (!hasTurso()) return { status: 'skipped', reason: 'no turso' };
  await ensureSchema();
  const fresh = await fetchProtocolsFresh(25_000);
  const [lgRows, suspectRows, stateRows] = await executePipeline([
    { sql: 'SELECT name, json, at FROM protocol_last_good' },
    { sql: "SELECT key, value FROM site_state WHERE key LIKE 'suspect:%'" },
    { sql: "SELECT key, value FROM site_state WHERE key = 'last_clean_total'" },
  ]);
  const lastGood = parseLastGood(lgRows);
  const prevCleanTotal = stateRows[0] ? Number(stateRows[0].value) : null;

  if (!fresh.priceOk) {
    return { status: 'skipped', reason: 'price feeds failed', prevCleanTotal };
  }

  const suspects = new Map<string, { tvl: number; n: number }>();
  for (const r of suspectRows) {
    try {
      suspects.set(String(r.key).slice('suspect:'.length), JSON.parse(String(r.value)));
    } catch {
      /* ignore */
    }
  }

  const now = new Date().toISOString();
  const stmts: Stmt[] = [];
  const held: string[] = [];
  const failed = fresh.protocols.filter((p) => p.error).map((p) => p.name);

  const hold = (p: Protocol): boolean => {
    if (!isSuspectMove(p, lastGood.get(p.name))) {
      if (suspects.has(p.name)) {
        stmts.push({ sql: 'DELETE FROM site_state WHERE key = ?', args: [`suspect:${p.name}`] });
      }
      return false;
    }
    const prev = suspects.get(p.name);
    const same =
      prev && Math.abs(prev.tvl - p.tvl) <= 0.1 * Math.max(prev.tvl, p.tvl, 1);
    const n = same ? prev!.n + 1 : 1;
    if (n >= 2) {
      // Confirmed on a second consecutive run: accept as real.
      stmts.push({ sql: 'DELETE FROM site_state WHERE key = ?', args: [`suspect:${p.name}`] });
      return false;
    }
    stmts.push({
      sql: `INSERT INTO site_state (key, value, updated_at) VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      args: [`suspect:${p.name}`, JSON.stringify({ tvl: p.tvl, n }), now],
    });
    held.push(p.name);
    return true;
  };

  const { protocols, substituted } = applyLastGood(fresh, lastGood, hold);
  const totalTvl = sumTotal(protocols);
  const degraded = protocols.some((p) => isCounted(p) && (p.error || p.stale));
  const quality: 'clean' | 'degraded' = degraded ? 'degraded' : 'clean';

  const snapshot: ProtocolsResponse = {
    ...fresh,
    protocols,
    totalTvl,
    updatedAt: now,
    cached: false,
    quality,
    snapshotAt: now,
  };

  // Last good per protocol: only genuinely fresh rows
  for (const p of fresh.protocols) {
    if (p.error || p.stale || substituted.includes(p.name)) continue;
    stmts.push({
      sql: `INSERT INTO protocol_last_good (name, json, at) VALUES (?, ?, ?)
            ON CONFLICT(name) DO UPDATE SET json = excluded.json, at = excluded.at`,
      args: [p.name, JSON.stringify(p), now],
    });
  }

  stmts.push({
    sql: `INSERT INTO protocols_snapshot (id, json, quality, taken_at) VALUES (1, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET json = excluded.json, quality = excluded.quality, taken_at = excluded.taken_at`,
    args: [JSON.stringify(snapshot), quality, now],
  });

  // History: clean reads, or reads where only small pools (<5% of total
  // combined) are carried at their last good value and none are missing.
  // A persistently broken tiny pool must not freeze history for everyone.
  const staleUsd = protocols
    .filter((p) => isCounted(p) && p.stale)
    .reduce((s, p) => s + (p.tvl || 0), 0);
  const anyMissing = protocols.some((p) => isCounted(p) && p.error);
  const historyWritten =
    quality === 'clean' ||
    (!anyMissing && totalTvl > 0 && staleUsd / totalTvl < STALE_HISTORY_MAX_SHARE);
  if (historyWritten) {
    for (const [sym, price] of [
      ['SOL', snapshot.solPrice],
      ['BONK', snapshot.bonkPrice],
      ['ORE', snapshot.orePrice],
    ] as const) {
      stmts.push({
        sql: 'INSERT INTO token_prices (timestamp, symbol, usd_price) VALUES (?, ?, ?)',
        args: [now, sym, price],
      });
    }
    for (const p of protocols) {
      if (p.error) continue;
      stmts.push({
        sql: 'INSERT INTO tvl_snapshots (timestamp, protocol_name, tvl_usd) VALUES (?, ?, ?)',
        args: [now, p.name, p.tvl],
      });
      for (const pool of p.pools) {
        stmts.push({
          sql: `INSERT INTO pool_balances (timestamp, protocol_name, asset, address, balance, usd_value)
                VALUES (?, ?, ?, ?, ?, ?)`,
          args: [now, p.name, pool.asset, pool.address, pool.balance, pool.usd],
        });
      }
    }
    stmts.push({
      sql: `INSERT INTO site_state (key, value, updated_at) VALUES ('last_clean_total', ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      args: [String(totalTvl), now],
    });
  }

  await executePipeline(stmts);
  servedMemo = null;

  return {
    status: 'ok',
    quality,
    takenAt: now,
    totalTvl,
    substituted,
    held,
    failed,
    historyWritten,
    data: snapshot,
    prevCleanTotal,
  };
}

/** Snapshot older than this → live fallback (cron runs every 10 min) */
const SNAPSHOT_MAX_AGE_MS = 35 * 60 * 1000;
const SERVED_TTL_MS = 30_000;
let servedMemo: { at: number; data: ProtocolsResponse } | null = null;

async function readSnapshot(): Promise<ProtocolsResponse | null> {
  const [rows] = await withTimeout(
    executePipeline([
      { sql: 'SELECT json, quality, taken_at FROM protocols_snapshot WHERE id = 1' },
    ]),
    2500,
    'snapshot read'
  );
  const r = rows?.[0];
  if (!r) return null;
  const data = JSON.parse(String(r.json)) as ProtocolsResponse;
  const takenAt = String(r.taken_at);
  if (Date.now() - Date.parse(takenAt) > SNAPSHOT_MAX_AGE_MS) return null;
  return { ...data, cached: true, snapshotAt: takenAt, updatedAt: takenAt };
}

async function liveFallback(): Promise<ProtocolsResponse | null> {
  const live = await fetchProtocolsData();
  if (!live.protocols.length) return null;
  let lastGood: LastGood = new Map();
  try {
    const [rows] = await withTimeout(
      executePipeline([{ sql: 'SELECT name, json, at FROM protocol_last_good' }]),
      2500,
      'last good read'
    );
    lastGood = parseLastGood(rows);
  } catch (err) {
    console.error('last good read failed:', err);
  }
  const { protocols } = applyLastGood(live, lastGood, (p) => {
    const lg = lastGood.get(p.name);
    // Request path: no confirmation state, so only hold collapses (>80% drop)
    return !!lg && isCounted(p) && !p.error && lg.p.tvl > SUSPECT_MIN_USD && p.tvl < 0.2 * lg.p.tvl;
  });
  const degraded = !live.priceOk || protocols.some((p) => isCounted(p) && (p.error || p.stale));
  return {
    ...live,
    protocols,
    totalTvl: sumTotal(protocols),
    quality: degraded ? 'degraded' : 'clean',
  };
}

/**
 * What every reader serves. Cron snapshot first (≤35 min old); otherwise a
 * live read with last-good substitution. Never writes.
 */
export async function getServedProtocols(): Promise<ProtocolsResponse> {
  if (servedMemo && Date.now() - servedMemo.at < SERVED_TTL_MS) {
    return servedMemo.data;
  }
  const v = await cachedJson<ProtocolsResponse>('protocols-served-v2', SERVED_TTL_MS, async () => {
    if (hasTurso()) {
      try {
        const snap = await readSnapshot();
        if (snap) return snap;
      } catch (err) {
        console.error('snapshot read failed:', err);
      }
    }
    return liveFallback();
  });
  if (v && v.protocols?.length) {
    servedMemo = { at: Date.now(), data: v };
    return v;
  }
  return fetchProtocolsData();
}
