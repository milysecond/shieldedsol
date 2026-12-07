// Raw fetch client for Turso /v2/pipeline — works on CF Workers / edge
// (unlike @libsql/client which requires Node.js APIs)

interface TursoRow {
  [key: string]: string | number | null;
}

interface TursoCell {
  type?: string;
  value?: string | number | null;
  base64?: string;
}

interface TursoResult {
  results: {
    type: string;
    response?: {
      type: string;
      result?: {
        cols: { name: string }[];
        rows: (TursoCell | string | number | null)[][];
      };
    };
    error?: { message?: string };
  }[];
}

function getTursoConfig() {
  const url = process.env.TURSO_DATABASE_URL;
  const token = process.env.TURSO_AUTH_TOKEN;
  if (!url || !token) {
    throw new Error('TURSO_DATABASE_URL and TURSO_AUTH_TOKEN must be set');
  }
  // Convert libsql:// to https:// if needed
  const httpUrl = url.replace('libsql://', 'https://');
  return { url: httpUrl, token };
}

function unwrapCell(cell: TursoCell | string | number | null): string | number | null {
  if (cell == null) return null;
  if (typeof cell !== 'object') return cell;
  const t = cell.type;
  const v = cell.value;
  if (v == null && cell.base64 == null) return null;
  if (t === 'null') return null;
  if (t === 'integer' || t === 'float') {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  }
  // text / blob / default
  return v == null ? null : String(v);
}

type TursoArg =
  | { type: 'null' }
  | { type: 'integer'; value: string }
  | { type: 'float'; value: number }
  | { type: 'text'; value: string };

function toArg(a: string | number | null): TursoArg {
  if (a === null) return { type: 'null' };
  if (typeof a === 'number') {
    if (!Number.isFinite(a)) return { type: 'null' };
    // Whole numbers as integer strings; floats as JSON numbers (Turso rejects string f64)
    if (Number.isInteger(a) && Math.abs(a) <= Number.MAX_SAFE_INTEGER) {
      return { type: 'integer', value: String(Math.trunc(a)) };
    }
    return { type: 'float', value: a };
  }
  return { type: 'text', value: String(a) };
}

export async function executePipeline(
  statements: { sql: string; args?: (string | number | null)[] }[]
): Promise<TursoRow[][]> {
  const { url, token } = getTursoConfig();

  const requests = [
    ...statements.map((stmt) => ({
      type: 'execute' as const,
      stmt: {
        sql: stmt.sql,
        args: (stmt.args || []).map(toArg),
      },
    })),
    { type: 'close' as const },
  ];

  const res = await fetch(`${url}/v2/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ requests }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Turso pipeline error ${res.status}: ${text}`);
  }

  const data = (await res.json()) as TursoResult;

  // Surface first SQL error if present
  for (const r of data.results || []) {
    if (r.type === 'error') {
      throw new Error(r.error?.message || 'Turso execute error');
    }
  }

  return data.results
    .filter((r) => r.type === 'ok' && r.response?.type === 'execute')
    .map((r) => {
      const result = r.response!.result!;
      const cols = result.cols.map((c) => c.name);
      return (result.rows || []).map((row) => {
        const obj: TursoRow = {};
        cols.forEach((col, i) => {
          obj[col] = unwrapCell(row[i] as TursoCell);
        });
        return obj;
      });
    });
}

async function execute(
  sql: string,
  args: (string | number | null)[] = []
): Promise<TursoRow[]> {
  const results = await executePipeline([{ sql, args }]);
  return results[0] || [];
}

export function hasTurso(): boolean {
  return !!(process.env.TURSO_DATABASE_URL && process.env.TURSO_AUTH_TOKEN);
}

// Write operations
export async function saveTvlSnapshot(
  timestamp: string,
  protocolName: string,
  tvlUsd: number
) {
  if (!hasTurso()) return;
  await execute(
    'INSERT INTO tvl_snapshots (timestamp, protocol_name, tvl_usd) VALUES (?, ?, ?)',
    [timestamp, protocolName, tvlUsd]
  );
}

export async function savePoolBalance(
  timestamp: string,
  protocolName: string,
  asset: string,
  address: string | null,
  balance: number,
  usdValue: number
) {
  if (!hasTurso()) return;
  await execute(
    'INSERT INTO pool_balances (timestamp, protocol_name, asset, address, balance, usd_value) VALUES (?, ?, ?, ?, ?, ?)',
    [timestamp, protocolName, asset, address, balance, usdValue]
  );
}

export async function saveTokenPrice(
  timestamp: string,
  symbol: string,
  usdPrice: number
) {
  if (!hasTurso()) return;
  await execute(
    'INSERT INTO token_prices (timestamp, symbol, usd_price) VALUES (?, ?, ?)',
    [timestamp, symbol, usdPrice]
  );
}

/* ---- Helius Rings public flow index (single-row cursor + totals) ---- */

const RINGS_FLOW_TABLE_SQL = `CREATE TABLE IF NOT EXISTS helius_rings_flow_index (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  state TEXT NOT NULL,
  version INTEGER NOT NULL,
  updated_at TEXT NOT NULL
)`;

export async function getRingsFlowState(): Promise<{
  state: string | null;
  version: number;
} | null> {
  if (!hasTurso()) return null;
  const results = await executePipeline([
    { sql: RINGS_FLOW_TABLE_SQL },
    { sql: 'SELECT state, version FROM helius_rings_flow_index WHERE id = 1' },
  ]);
  const row = results[1]?.[0];
  if (!row) return { state: null, version: 0 };
  return {
    state: (row.state as string) || null,
    version: Number(row.version) || 0,
  };
}

/**
 * Optimistic write: only replaces the row if nobody else advanced it since
 * we read `prevVersion` (two isolates syncing at once can't double-count).
 */
export async function saveRingsFlowState(
  state: string,
  prevVersion: number
): Promise<boolean> {
  if (!hasTurso()) return false;
  const now = new Date().toISOString();
  const results = await executePipeline([
    { sql: RINGS_FLOW_TABLE_SQL },
    prevVersion === 0
      ? {
          sql: 'INSERT OR IGNORE INTO helius_rings_flow_index (id, state, version, updated_at) VALUES (1, ?, 1, ?)',
          args: [state, now],
        }
      : {
          sql: 'UPDATE helius_rings_flow_index SET state = ?, version = version + 1, updated_at = ? WHERE id = 1 AND version = ?',
          args: [state, now, prevVersion],
        },
    { sql: 'SELECT state, version FROM helius_rings_flow_index WHERE id = 1' },
  ]);
  const row = results[2]?.[0];
  return !!row && row.state === state && Number(row.version) === prevVersion + 1;
}

// Read operations
export async function getTvlHistory(
  protocolName: string,
  startDate: string,
  endDate: string
) {
  return execute(
    `SELECT timestamp, tvl_usd FROM tvl_snapshots
     WHERE protocol_name = ? AND timestamp >= ? AND timestamp <= ?
     ORDER BY timestamp ASC`,
    [protocolName, startDate, endDate]
  );
}

export async function getAllProtocolsTvlHistory(
  startDate: string,
  endDate: string
) {
  return execute(
    `SELECT timestamp, protocol_name, tvl_usd FROM tvl_snapshots
     WHERE timestamp >= ? AND timestamp <= ?
     ORDER BY timestamp ASC`,
    [startDate, endDate]
  );
}

export async function getPoolHistory(
  protocolName: string,
  asset: string,
  startDate: string,
  endDate: string
) {
  return execute(
    `SELECT timestamp, balance, usd_value FROM pool_balances
     WHERE protocol_name = ? AND asset = ? AND timestamp >= ? AND timestamp <= ?
     ORDER BY timestamp ASC`,
    [protocolName, asset, startDate, endDate]
  );
}

export async function getLatestTvlByProtocol() {
  return execute(
    `SELECT t.protocol_name, t.tvl_usd, t.timestamp
     FROM tvl_snapshots t
     INNER JOIN (
       SELECT protocol_name, MAX(timestamp) AS mx
       FROM tvl_snapshots
       GROUP BY protocol_name
     ) m ON m.protocol_name = t.protocol_name AND m.mx = t.timestamp
     ORDER BY t.tvl_usd DESC`
  );
}

/** Health probe for ops. Avoids COUNT(*) on the hot path (that was a multi-second scan). */
let cachedRowCount: { at: number; rows: number } | null = null;
const ROW_COUNT_TTL_MS = 10 * 60 * 1000;

export async function tursoHealth(): Promise<{
  ok: boolean;
  rows?: number;
  latest?: string | null;
  error?: string;
}> {
  try {
    if (!hasTurso()) return { ok: false, error: 'missing env' };
    const latest = await getLatestSnapshotTime();
    if (!cachedRowCount || Date.now() - cachedRowCount.at > ROW_COUNT_TTL_MS) {
      // Refresh in the background; don't block this health check on a table scan.
      void execute(`SELECT COUNT(*) AS c FROM tvl_snapshots`)
        .then((rows) => {
          cachedRowCount = {
            at: Date.now(),
            rows: Number(rows[0]?.c || 0),
          };
        })
        .catch((err) => console.error('turso row count failed:', err));
    }
    return { ok: true, rows: cachedRowCount?.rows, latest };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * Latest TVL snapshot per protocol within a recent window.
 * Uses the existing (protocol_name, timestamp) index: one LIMIT 1 lookup
 * per protocol, issued in a single pipeline round-trip.
 */
export async function getLatestTvlSnapshots(
  sinceIso: string,
  protocolNames: string[]
) {
  if (protocolNames.length === 0) return [];
  const batches = await executePipeline(
    protocolNames.map((name) => ({
      sql: `SELECT protocol_name, tvl_usd, timestamp FROM tvl_snapshots
            WHERE protocol_name = ? AND timestamp >= ?
            ORDER BY timestamp DESC
            LIMIT 1`,
      args: [name, sinceIso],
    }))
  );
  return batches.flat();
}

/** Health probe pieces: latest timestamp only (avoids COUNT(*) over the full table). */
export async function getLatestSnapshotTime() {
  const rows = await execute(
    `SELECT MAX(timestamp) AS latest FROM tvl_snapshots`
  );
  return (rows[0]?.latest as string) || null;
}

/**
 * @deprecated Prefer getLatestTvlSnapshots — this scans a 48h window.
 */
export async function getRecentTvlSnapshots(sinceIso: string) {
  return execute(
    `SELECT protocol_name, tvl_usd, timestamp FROM tvl_snapshots
     WHERE timestamp >= ?
     ORDER BY timestamp DESC
     LIMIT 600`,
    [sinceIso]
  );
}
