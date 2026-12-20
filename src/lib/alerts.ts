/**
 * Flow + milestone alerts, run by the cron after each snapshot.
 *
 * Rules (clean history + clean current read only):
 * - Flow: a pool's price-neutral net flow vs ~1h ago or ~24h ago (median of
 *   history around that time) exceeds max($25K, 10% of its TVL then).
 * - Debounce: the condition must hold on 2 consecutive cron runs, then the
 *   same pool + direction is muted for 24h (one move → one alert).
 * - Milestone: total TVL crosses a new $250K step (highest step ever seen),
 *   confirmed by the previous clean total too.
 * Events live in Turso `alert_events`; /alerts, /alerts.xml, /api/alerts.
 */
import { Resend } from 'resend';
import { executePipeline, hasTurso } from '@/lib/db';
import { flowAlertDigestEmail } from '@/lib/email-templates';
import { fmtPct, fmtSignedUsd, netFlowsFor } from '@/lib/movers';
import type { CollectResult } from '@/lib/snapshot';
import { ensureSchema } from '@/lib/snapshot';
import { slugifyProtocol } from '@/lib/slug';

export const ALERT_RULES = {
  minUsd: 25_000,
  minPct: 0.1,
  confirmRuns: 2,
  cooldownMs: 24 * 60 * 60 * 1000,
  milestoneStep: 250_000,
  emailMaxPerDay: 3,
  emailMinGapMs: 3 * 60 * 60 * 1000,
  emailMaxEventAgeMs: 6 * 60 * 60 * 1000,
} as const;

export interface AlertEvent {
  id: number;
  createdAt: string;
  kind: 'inflow' | 'outflow' | 'milestone';
  protocol: string | null;
  slug: string | null;
  window: string | null;
  amountUsd: number | null;
  pct: number | null;
  tvlUsd: number | null;
  totalUsd: number | null;
  title: string;
  body: string;
}

type Stmt = { sql: string; args?: (string | number | null)[] };

function fmtUsd(n: number): string {
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${Math.round(n)}`;
}

const upsertState = (key: string, value: string, now: string): Stmt => ({
  sql: `INSERT INTO site_state (key, value, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  args: [key, value, now],
});

export async function detectAlerts(res: CollectResult): Promise<{
  created: number;
  checked: number;
  pending: string[];
}> {
  const data = res.data;
  if (res.status !== 'ok' || !data || !res.historyWritten) {
    return { created: 0, checked: 0, pending: [] };
  }
  const now = res.takenAt || new Date().toISOString();
  const nowMs = Date.parse(now);
  const [f1, f24, [stateRows]] = await Promise.all([
    netFlowsFor(data, 'h1'),
    netFlowsFor(data, 'h24'),
    executePipeline([
      {
        sql: `SELECT key, value, updated_at FROM site_state
              WHERE key LIKE 'alert:%' OR key = 'milestone_max'`,
      },
    ]),
  ]);
  const state = new Map<string, { value: string; at: string }>();
  for (const r of stateRows) {
    state.set(String(r.key), { value: String(r.value), at: String(r.updated_at) });
  }

  const stmts: Stmt[] = [];
  const events: Omit<AlertEvent, 'id' | 'slug'>[] = [];
  const pending: string[] = [];
  const names = new Set([...f1.map((x) => x.name), ...f24.map((x) => x.name)]);
  const tvlNow = new Map(data.protocols.map((p) => [p.name, p.tvl]));

  for (const name of names) {
    const hit = (x?: { flow: number; then: number }) =>
      !!x &&
      Math.abs(x.flow) >= Math.max(ALERT_RULES.minUsd, ALERT_RULES.minPct * x.then);
    const a1 = f1.find((x) => x.name === name);
    const a24 = f24.find((x) => x.name === name);
    const pick = hit(a1) ? { ...a1!, window: '1h' } : hit(a24) ? { ...a24!, window: '24h' } : null;

    for (const dir of ['inflow', 'outflow'] as const) {
      const pKey = `alert:pending:${name}:${dir}`;
      const cKey = `alert:cooldown:${name}:${dir}`;
      const active = pick && (dir === 'inflow' ? pick.flow > 0 : pick.flow < 0);
      if (!active) {
        if (state.has(pKey)) stmts.push({ sql: 'DELETE FROM site_state WHERE key = ?', args: [pKey] });
        continue;
      }
      const cd = state.get(cKey);
      if (cd && nowMs - Date.parse(cd.at) < ALERT_RULES.cooldownMs) continue;
      const prev = state.get(pKey);
      // consecutive = previous pending marker from the last ~25 min
      const n =
        prev && nowMs - Date.parse(prev.at) < 25 * 60 * 1000 ? Number(prev.value) + 1 : 1;
      if (n < ALERT_RULES.confirmRuns) {
        stmts.push(upsertState(pKey, String(n), now));
        pending.push(`${name}:${dir}`);
        continue;
      }
      stmts.push({ sql: 'DELETE FROM site_state WHERE key = ?', args: [pKey] });
      stmts.push(upsertState(cKey, String(pick!.flow), now));
      const pct = pick!.then > 0 ? (pick!.flow / pick!.then) * 100 : null;
      const tvl = tvlNow.get(name) ?? null;
      const verb = dir === 'inflow' ? 'inflow' : 'outflow';
      events.push({
        createdAt: now,
        kind: dir,
        protocol: name,
        window: pick!.window,
        amountUsd: pick!.flow,
        pct,
        tvlUsd: tvl,
        totalUsd: data.totalTvl,
        title: `${name} ${fmtSignedUsd(pick!.flow)} ${verb} in ${pick!.window}`,
        body:
          `Net ${dir === 'inflow' ? 'deposits into' : 'withdrawals from'} ${name} pools of ` +
          `${fmtSignedUsd(pick!.flow)}${pct != null ? ` (${fmtPct(pct)})` : ''} over the last ` +
          `${pick!.window === '1h' ? 'hour' : '24 hours'}, price-adjusted.` +
          (tvl != null ? ` ${name} TVL is now ${fmtUsd(tvl)}.` : ''),
      });
    }
  }

  // Milestones: confirmed by the previous clean total too
  const step = ALERT_RULES.milestoneStep;
  const confirmed = Math.min(data.totalTvl, res.prevCleanTotal ?? data.totalTvl);
  const level = Math.floor(confirmed / step);
  const mm = state.get('milestone_max');
  if (!mm) {
    stmts.push(upsertState('milestone_max', String(level), now)); // seed, no alert
  } else if (level > Number(mm.value) && level > 0) {
    stmts.push(upsertState('milestone_max', String(level), now));
    const mark = level * step;
    events.push({
      createdAt: now,
      kind: 'milestone',
      protocol: null,
      window: null,
      amountUsd: mark,
      pct: null,
      tvlUsd: null,
      totalUsd: data.totalTvl,
      title: `Solana privacy TVL passes ${fmtUsd(mark)}`,
      body: `Total value locked across Solana privacy protocols is now ${fmtUsd(data.totalTvl)}, a new high above ${fmtUsd(mark)}.`,
    });
  }

  for (const e of events) {
    stmts.push({
      sql: `INSERT INTO alert_events
            (created_at, kind, protocol, win, amount_usd, pct, tvl_usd, total_usd, title, body)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [e.createdAt, e.kind, e.protocol, e.window, e.amountUsd, e.pct, e.tvlUsd, e.totalUsd, e.title, e.body],
    });
  }
  if (stmts.length) await executePipeline(stmts);
  return { created: events.length, checked: names.size, pending };
}

function rowToEvent(r: Record<string, unknown>): AlertEvent {
  const num = (v: unknown) => (v == null ? null : Number(v));
  const protocol = r.protocol == null ? null : String(r.protocol);
  return {
    id: Number(r.id),
    createdAt: String(r.created_at),
    kind: String(r.kind) as AlertEvent['kind'],
    protocol,
    slug: protocol ? slugifyProtocol(protocol) : null,
    window: r.win == null ? null : String(r.win),
    amountUsd: num(r.amount_usd),
    pct: num(r.pct),
    tvlUsd: num(r.tvl_usd),
    totalUsd: num(r.total_usd),
    title: String(r.title),
    body: String(r.body),
  };
}

export async function listAlerts(limit = 50): Promise<AlertEvent[]> {
  if (!hasTurso()) return [];
  try {
    const [rows] = await executePipeline([
      {
        sql: `SELECT id, created_at, kind, protocol, win, amount_usd, pct, tvl_usd, total_usd, title, body
              FROM alert_events ORDER BY id DESC LIMIT ?`,
        args: [Math.max(1, Math.min(200, Math.floor(limit)))],
      },
    ]);
    return rows.map(rowToEvent);
  } catch (err) {
    // Table not created yet (before first cron run) → no alerts
    if (!String(err).includes('no such table')) console.error('listAlerts failed:', err);
    return [];
  }
}

/** Subscriber emails are OFF unless ALERT_EMAILS_ENABLED=1 */
export function alertEmailsEnabled(): boolean {
  return process.env.ALERT_EMAILS_ENABLED === '1';
}

const FROM = 'Shielded Sol <noreply@shieldedsol.com>';

async function countAudience(
  resend: Resend,
  audienceId: string
): Promise<{ total: number; unsubscribed: number; subscribed: number }> {
  let after: string | undefined;
  let total = 0;
  let unsubscribed = 0;
  for (let page = 0; page < 50; page++) {
    const { data, error } = await resend.contacts.list({
      audienceId,
      limit: 100,
      ...(after ? { after } : {}),
    });
    if (error) {
      // Newer Resend accounts call these "segments"
      const retry = await resend.contacts.list({
        segmentId: audienceId,
        limit: 100,
        ...(after ? { after } : {}),
      });
      if (retry.error || !retry.data) {
        throw new Error(error.message || retry.error?.message || 'contacts.list failed');
      }
      const rows = retry.data.data || [];
      total += rows.length;
      unsubscribed += rows.filter((c) => c.unsubscribed).length;
      if (!retry.data.has_more || !rows.length) break;
      after = rows[rows.length - 1].id;
      continue;
    }
    const rows = data?.data || [];
    total += rows.length;
    unsubscribed += rows.filter((c) => c.unsubscribed).length;
    if (!data?.has_more || !rows.length) break;
    after = rows[rows.length - 1].id;
  }
  return { total, unsubscribed, subscribed: total - unsubscribed };
}

const TEST_EVENT = {
  title: 'Flow alert delivery check',
  body:
    'This is a one-off test sent only to the site admin. The subscriber audience was not emailed. Real flow alerts will look like this (big inflows/outflows and $250K TVL milestones), at most 3 emails a day.',
  slug: null as string | null,
};

/**
 * Email unsent recent events to the Resend audience as one broadcast.
 * Resend skips unsubscribed contacts and fills the unsubscribe link.
 * Rate limit: ≤3 alert emails per rolling 24h, ≥3h apart (digest).
 *
 * On the first run after enable, also sends one transactional preview to
 * NOTIFY_EMAIL (gm@metasal.xyz) so we can confirm the from-domain works
 * without touching the real audience.
 */
export async function maybeEmailAlerts(): Promise<{
  status: string;
  sent?: number;
  audience?: { total: number; subscribed: number; unsubscribed: number };
  test?: { status: string };
}> {
  if (!alertEmailsEnabled()) return { status: 'disabled' };
  const apiKey = process.env.RESEND_API_KEY;
  const audienceId = process.env.RESEND_AUDIENCE_ID;
  if (!apiKey || !audienceId) return { status: 'not-configured' };
  await ensureSchema();
  const now = new Date();
  const nowIso = now.toISOString();
  const resend = new Resend(apiKey);

  let audience: { total: number; subscribed: number; unsubscribed: number } | undefined;
  try {
    audience = await countAudience(resend, audienceId);
    await executePipeline([
      upsertState(
        'email:audience',
        JSON.stringify({ ...audience, checkedAt: nowIso }),
        nowIso
      ),
    ]);
  } catch (err) {
    console.error('audience check failed:', err);
    await executePipeline([
      upsertState(
        'email:audience',
        JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'unknown', checkedAt: nowIso }),
        nowIso
      ),
    ]);
    return { status: 'audience-invalid' };
  }

  // One-time admin delivery check — never a broadcast.
  const [testRows] = await executePipeline([
    { sql: "SELECT value FROM site_state WHERE key = 'email:test_sent'" },
  ]);
  let test: { status: string } | undefined;
  if (!testRows[0]) {
    const to = process.env.NOTIFY_EMAIL || 'gm@metasal.xyz';
    const mail = flowAlertDigestEmail([TEST_EVENT], { test: true });
    const { data, error } = await resend.emails.send({
      from: FROM,
      to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    });
    if (error || !data?.id) {
      console.error('admin test email failed:', error);
      test = { status: 'send-failed' };
      await executePipeline([
        upsertState(
          'email:test_sent',
          JSON.stringify({ status: 'send-failed', at: nowIso, error: error?.message || 'no id' }),
          nowIso
        ),
      ]);
    } else {
      test = { status: 'sent' };
      await executePipeline([
        upsertState(
          'email:test_sent',
          JSON.stringify({ status: 'sent', at: nowIso, id: data.id }),
          nowIso
        ),
      ]);
    }
  }

  const since = new Date(now.getTime() - ALERT_RULES.emailMaxEventAgeMs).toISOString();
  const [rows, logRows] = await executePipeline([
    {
      sql: `SELECT id, created_at, kind, protocol, win, amount_usd, pct, tvl_usd, total_usd, title, body
            FROM alert_events WHERE emailed_at IS NULL AND created_at >= ? ORDER BY id ASC LIMIT 10`,
      args: [since],
    },
    { sql: "SELECT value FROM site_state WHERE key = 'email:sends'" },
  ]);
  if (!rows.length) {
    return { status: 'nothing-to-send', audience, test };
  }
  let sends: string[] = [];
  try {
    sends = JSON.parse(String(logRows[0]?.value ?? '[]'));
  } catch {
    sends = [];
  }
  const dayAgo = now.getTime() - 24 * 60 * 60 * 1000;
  sends = sends.filter((t) => Date.parse(t) > dayAgo);
  const last = sends.length ? Math.max(...sends.map((t) => Date.parse(t))) : 0;
  if (sends.length >= ALERT_RULES.emailMaxPerDay || now.getTime() - last < ALERT_RULES.emailMinGapMs) {
    return { status: 'rate-limited', audience, test };
  }
  const events = rows.map(rowToEvent);
  const mail = flowAlertDigestEmail(events);
  const { data, error } = await resend.broadcasts.create({
    segmentId: audienceId,
    from: FROM,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    name: `Flow alert ${now.toISOString().slice(0, 16)}Z`,
    send: true,
  });
  if (error || !data?.id) {
    console.error('alert broadcast failed:', error);
    // Make delivery failures visible in Turso (site_state) and weekly reports.
    const errInfo = error as { message?: string; name?: string; statusCode?: number | null } | null;
    await executePipeline([
      upsertState(
        'email:last_error',
        JSON.stringify({
          at: nowIso,
          status: 'send-failed',
          statusCode: errInfo?.statusCode ?? null,
          name: errInfo?.name ?? null,
          message: errInfo?.message ?? 'broadcast create returned no id',
          eventIds: events.map((e) => e.id),
        }),
        nowIso
      ),
    ]).catch((e) => console.error('recording email:last_error failed:', e));
    return { status: 'send-failed', audience, test };
  }
  sends.push(nowIso);
  await executePipeline([
    {
      sql: `UPDATE alert_events SET emailed_at = ? WHERE id IN (${events.map(() => '?').join(',')})`,
      args: [nowIso, ...events.map((e) => e.id)],
    },
    upsertState('email:sends', JSON.stringify(sends), nowIso),
    { sql: "DELETE FROM site_state WHERE key = 'email:last_error'" },
  ]);
  return { status: 'sent', sent: events.length, audience, test };
}
