import { executePipeline, hasTurso } from './db';

/**
 * Privacy-friendly visitor counter.
 *
 * Identity = SHA-256(server secret | client IP | User-Agent), truncated to
 * 16 hex chars (64 bits). Raw IPs are never stored or logged, no cookies are
 * set, and no third-party analytics is involved. Only the truncated hash plus
 * first/last seen timestamps (unix seconds, UTC) are kept in Turso.
 *
 * Counting happens only when a real browser runs JS and POSTs /api/visitors,
 * and known bot/crawler/tool User-Agents are dropped server-side.
 */

export interface VisitorCounts {
  current: number;
  today: number;
  week: number;
  month: number;
  total: number;
  since: number | null;
  generatedAt: number;
}

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS visitor_seen (
  hash TEXT PRIMARY KEY,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
)`;
const INDEX_SQL = `CREATE INDEX IF NOT EXISTS idx_visitor_seen_last_seen ON visitor_seen(last_seen)`;

let schemaReady = false;
async function ensureSchema() {
  if (schemaReady) return;
  await executePipeline([{ sql: TABLE_SQL }, { sql: INDEX_SQL }]);
  schemaReady = true;
}

const BOT_UA =
  /bot|crawl|spider|slurp|scrap|curl|wget|python|httpx|aiohttp|go-http|java\/|okhttp|libwww|headless|phantom|puppeteer|playwright|selenium|lighthouse|pagespeed|pingdom|uptime|monitor|preview|facebookexternalhit|embedly|validator|scanner|nikto|nmap|masscan|zgrab|nuclei|sqlmap|censys|shodan/i;

export function isBotUserAgent(ua: string | null): boolean {
  if (!ua || ua.trim().length < 8) return true;
  return BOT_UA.test(ua);
}

export function clientIp(headers: Headers): string {
  return (
    headers.get('cf-connecting-ip') ||
    headers.get('x-real-ip') ||
    (headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
    'unknown'
  );
}

async function visitorHash(ip: string, ua: string): Promise<string> {
  const secret =
    process.env.VISITOR_HASH_SECRET ||
    process.env.CRON_SECRET ||
    process.env.TURSO_AUTH_TOKEN ||
    'shieldedsol-visitors';
  const data = new TextEncoder().encode(`${secret}|${ip}|${ua.slice(0, 256)}`) as BufferSource;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16);
}

/** Records a visit (upsert) and returns fresh counts in one Turso round-trip. */
export async function recordVisit(
  ip: string,
  ua: string
): Promise<VisitorCounts | null> {
  if (!hasTurso()) return null;
  const hash = await visitorHash(ip, ua);
  const now = Math.floor(Date.now() / 1000);
  await ensureSchema();
  const results = await executePipeline([
    {
      sql: `INSERT INTO visitor_seen (hash, first_seen, last_seen) VALUES (?, ?, ?)
            ON CONFLICT(hash) DO UPDATE SET last_seen = excluded.last_seen`,
      args: [hash, now, now],
    },
    countsStatement(now),
  ]);
  return parseCounts(results[1]?.[0], now);
}

function countsStatement(now: number) {
  return {
    sql: `SELECT
        SUM(CASE WHEN last_seen >= ? THEN 1 ELSE 0 END) AS current,
        SUM(CASE WHEN last_seen >= ? THEN 1 ELSE 0 END) AS today,
        SUM(CASE WHEN last_seen >= ? THEN 1 ELSE 0 END) AS week,
        SUM(CASE WHEN last_seen >= ? THEN 1 ELSE 0 END) AS month,
        COUNT(*) AS total,
        MIN(first_seen) AS since
      FROM visitor_seen`,
    args: [now - 300, now - 86400, now - 7 * 86400, now - 30 * 86400],
  };
}

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function parseCounts(
  row: Record<string, string | number | null> | undefined,
  now: number
): VisitorCounts {
  return {
    current: num(row?.current),
    today: num(row?.today),
    week: num(row?.week),
    month: num(row?.month),
    total: num(row?.total),
    since: row?.since == null ? null : num(row.since),
    generatedAt: now,
  };
}

let countsCache: { at: number; value: VisitorCounts } | null = null;
const COUNTS_TTL_MS = 20_000;

export async function getVisitorCounts(): Promise<VisitorCounts | null> {
  if (!hasTurso()) return null;
  if (countsCache && Date.now() - countsCache.at < COUNTS_TTL_MS) {
    return countsCache.value;
  }
  const now = Math.floor(Date.now() / 1000);
  await ensureSchema();
  const results = await executePipeline([countsStatement(now)]);
  const value = parseCounts(results[0]?.[0], now);
  countsCache = { at: Date.now(), value };
  return value;
}
