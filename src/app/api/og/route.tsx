import { ImageResponse } from 'next/og';
import { SITE_URL } from '@/lib/constants';
import { getServedProtocols } from '@/lib/snapshot';
import { getMovers } from '@/lib/movers';
import { listAlerts, type AlertEvent } from '@/lib/alerts';
import { cachedResponse } from '@/lib/edge-cache';
import { canonicalProtocolSlug, slugifyProtocol } from '@/lib/slug';
import { getProfileBySlug, PROTOCOL_PROFILES } from '@/lib/protocol-profiles';
import { JBM_400, JBM_700, LOGO_PNG } from './assets';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Proto = {
  name: string;
  tvl: number;
  kind?: string;
  status?: string;
  error?: string;
  pools?: { asset?: string; balance?: number; usd?: number }[];
};

type Change = { usd: number; pct: number | null } | null | undefined;
type ChangeSet = { h24?: Change; d7?: Change; d30?: Change };

type Data = {
  totalTvl: number;
  solPrice: number;
  protocols: Proto[];
  changes: Record<string, ChangeSet>;
  totalChange: ChangeSet;
};

const PURPLE = '#9945FF';
const UP = '#4ade80';
const DOWN = '#f87171';

function fmtUsd(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '$0';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'K';
  if (n >= 10) return '$' + Math.round(n);
  return '$' + n.toFixed(2);
}

function fmtUsdFull(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '$0';
  if (n < 10) return '$' + n.toFixed(2);
  return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

function fmtSol(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(2) + 'K';
  return n.toLocaleString('en-US', { maximumFractionDigits: n >= 100 ? 0 : 2 });
}

function fmtSignedUsd(n: number): string {
  const sign = n > 0 ? '+' : n < 0 ? '-' : '';
  return sign + fmtUsd(Math.abs(n));
}

function nativeSolBalance(p: Proto): number {
  const pools = Array.isArray(p.pools) ? p.pools : [];
  return pools
    .filter((x) => String(x.asset || '').toUpperCase() === 'SOL')
    .reduce((s, x) => s + (Number(x.balance) || 0), 0);
}

function b64ToBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

let fonts: { regular: ArrayBuffer; bold: ArrayBuffer } | null = null;
function loadFonts() {
  if (!fonts) fonts = { regular: b64ToBuffer(JBM_400), bold: b64ToBuffer(JBM_700) };
  return fonts;
}

async function loadData(): Promise<Data> {
  let d: (Awaited<ReturnType<typeof getServedProtocols>> & { totalChange?: ChangeSet }) | null = null;
  try {
    d = await getServedProtocols();
  } catch (err) {
    console.error('OG protocols fetch failed:', err);
    try {
      const apiRes = await fetch(SITE_URL + '/api/protocols', {
        cache: 'no-store',
        signal: AbortSignal.timeout(12000),
      });
      if (apiRes.ok) d = await apiRes.json();
    } catch (e2) {
      console.error('OG SITE_URL fallback failed:', e2);
    }
  }
  const protocols = Array.isArray(d?.protocols) ? (d!.protocols as Proto[]) : [];
  let changes = (d?.changes ?? {}) as Data['changes'];
  let totalChange = (d?.totalChange ?? {}) as ChangeSet;
  if (!Object.keys(changes).length && d) {
    try {
      const mv = await getMovers(d);
      if (mv) {
        changes = mv.changes as Data['changes'];
        totalChange = mv.total as ChangeSet;
      }
    } catch {
      /* optional */
    }
  }
  return {
    totalTvl: Number(d?.totalTvl) || 0,
    solPrice: Number(d?.solPrice) || 0,
    protocols,
    changes,
    totalChange,
  };
}

function livePools(protocols: Proto[]): Proto[] {
  return protocols
    .filter(
      (p) => p.kind !== 'infra' && p.status === 'live' && typeof p.tvl === 'number' && p.tvl > 0
    )
    .sort((a, b) => b.tvl - a.tvl);
}

function totalOf(d: Data): number {
  return d.totalTvl > 0 ? d.totalTvl : livePools(d.protocols).reduce((s, p) => s + p.tvl, 0);
}

/* ---------- shared pieces ---------- */

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        height: '100%',
        width: '100%',
        display: 'flex',
        position: 'relative',
        background: '#07060c',
        fontFamily: 'JetBrains Mono',
        color: '#ededed',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: -100,
          left: -60,
          width: 420,
          height: 420,
          borderRadius: 999,
          background:
            'radial-gradient(circle, rgba(153,69,255,0.42) 0%, rgba(153,69,255,0.08) 45%, transparent 70%)',
          display: 'flex',
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: -140,
          right: -30,
          width: 400,
          height: 400,
          borderRadius: 999,
          background: 'radial-gradient(circle, rgba(56,189,248,0.14) 0%, transparent 65%)',
          display: 'flex',
        }}
      />
      <div
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          height: '100%',
          padding: '40px 48px 36px',
          boxSizing: 'border-box',
        }}
      >
        {children}
      </div>
    </div>
  );
}

function Logo({ size = 78 }: { size?: number }) {
  return (
    <div
      style={{
        display: 'flex',
        width: size + 10,
        height: size + 10,
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
      }}
    >
      <div
        style={{
          position: 'absolute',
          width: size + 32,
          height: size + 32,
          borderRadius: 999,
          background: 'radial-gradient(circle, rgba(153,69,255,0.55) 0%, transparent 70%)',
          display: 'flex',
        }}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={LOGO_PNG} width={size} height={size} alt="" style={{ position: 'relative' }} />
    </div>
  );
}

function Header({ subtitle, badge }: { subtitle: string; badge: string }) {
  const sunset = badge === 'sunset';
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 20,
        flexShrink: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <Logo />
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              display: 'flex',
              fontSize: 40,
              fontWeight: 700,
              letterSpacing: -1,
              color: '#f5f3ff',
              lineHeight: 1.1,
            }}
          >
            Shielded Sol
          </div>
          <div style={{ display: 'flex', fontSize: 18, color: '#a78bfa', marginTop: 6 }}>
            {subtitle}
          </div>
        </div>
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 16px',
          borderRadius: 999,
          border: sunset ? '1px solid rgba(148,163,184,0.35)' : '1px solid rgba(34,197,94,0.35)',
          background: sunset ? 'rgba(148,163,184,0.08)' : 'rgba(34,197,94,0.08)',
          color: sunset ? '#cbd5e1' : '#86efac',
          fontSize: 17,
        }}
      >
        <div
          style={{
            width: 10,
            height: 10,
            borderRadius: 999,
            background: sunset ? '#94a3b8' : '#22c55e',
            display: 'flex',
          }}
        />
        {badge}
      </div>
    </div>
  );
}

function Footer({ right }: { right: string }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingTop: 14,
        borderTop: '1px solid rgba(153,69,255,0.18)',
        flexShrink: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          fontSize: 20,
          color: PURPLE,
          fontWeight: 700,
          letterSpacing: 0.4,
        }}
      >
        shieldedsol.com
      </div>
      <div style={{ display: 'flex', fontSize: 15, color: '#6b6478' }}>{right}</div>
    </div>
  );
}

/** Up/down triangle drawn with borders: the triangle glyphs are not in the font. */
function Tri({ up, color, size = 14 }: { up: boolean; color: string; size?: number }) {
  const half = Math.round(size * 0.6);
  return (
    <div
      style={{
        display: 'flex',
        width: 0,
        height: 0,
        borderLeft: half + 'px solid transparent',
        borderRight: half + 'px solid transparent',
        ...(up
          ? { borderBottom: size + 'px solid ' + color }
          : { borderTop: size + 'px solid ' + color }),
      }}
    />
  );
}

function ChangePill({ label, c, size = 18 }: { label: string; c: Change; size?: number }) {
  if (!c || c.pct == null || !Number.isFinite(c.pct)) return null;
  const up = c.pct >= 0;
  const color = up ? UP : DOWN;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 12px',
        borderRadius: 10,
        border: '1px solid ' + (up ? 'rgba(74,222,128,0.3)' : 'rgba(248,113,113,0.3)'),
        background: up ? 'rgba(74,222,128,0.07)' : 'rgba(248,113,113,0.07)',
        fontSize: size,
        color,
        fontWeight: 700,
      }}
    >
      <Tri up={up} color={color} size={Math.round(size * 0.7)} />
      <span style={{ display: 'flex' }}>{Math.abs(c.pct).toFixed(1)}%</span>
      <span style={{ display: 'flex', color: '#8b8498', fontWeight: 400 }}>{label}</span>
    </div>
  );
}

function png(el: React.ReactElement) {
  const f = loadFonts();
  return new ImageResponse(el, {
    width: 1200,
    height: 630,
    fonts: [
      { name: 'JetBrains Mono', data: f.regular, weight: 400, style: 'normal' },
      { name: 'JetBrains Mono', data: f.bold, weight: 700, style: 'normal' },
    ],
    headers: {
      'Cache-Control': 'public, max-age=14400, s-maxage=120, stale-while-revalidate=60',
      'CDN-Cache-Control': 'public, s-maxage=120, stale-while-revalidate=60',
    },
  });
}

/* ---------- site-wide card ---------- */

async function siteCard(d: Data) {
  const live = livePools(d.protocols);
  const liveTotal = totalOf(d);
  const top = live.slice(0, 3);
  const denom = liveTotal > 0 ? liveTotal : 1;
  const nativeSolTotal = live.reduce((s, p) => s + nativeSolBalance(p), 0);
  const h24 = d.totalChange?.h24;
  const showChange =
    h24 && h24.pct != null && Number.isFinite(h24.pct) && Math.abs(h24.pct) <= 80 ? h24 : null;
  const up = showChange ? showChange.pct! >= 0 : true;

  return png(
    <Frame>
      <Header subtitle="Solana privacy pool TVL" badge="live" />
      <div style={{ display: 'flex', flexDirection: 'column', marginBottom: 18, flexShrink: 0 }}>
        <div
          style={{
            display: 'flex',
            fontSize: 14,
            letterSpacing: 3,
            color: '#7c7394',
            marginBottom: 8,
          }}
        >
          TOTAL VALUE LOCKED
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, flexWrap: 'nowrap' }}>
          <div
            style={{
              display: 'flex',
              fontSize: 72,
              fontWeight: 700,
              letterSpacing: -2,
              color: '#ffffff',
              lineHeight: 1,
            }}
          >
            {fmtUsdFull(liveTotal)}
          </div>
          {nativeSolTotal > 0 ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                gap: 8,
                fontSize: 26,
                color: '#c4b5fd',
                fontWeight: 700,
              }}
            >
              {fmtSol(nativeSolTotal)}
              <span style={{ fontSize: 18, color: PURPLE }}>SOL</span>
            </div>
          ) : null}
        </div>
        <div
          style={{
            display: 'flex',
            gap: 16,
            marginTop: 12,
            alignItems: 'center',
            color: '#8b8498',
            fontSize: 18,
          }}
        >
          {showChange ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                color: up ? UP : DOWN,
              }}
            >
              <Tri up={up} color={up ? UP : DOWN} size={13} />
              <span style={{ display: 'flex' }}>{Math.abs(showChange.pct!).toFixed(1)}% 24h</span>
            </div>
          ) : null}
          {top[0] ? (
            <span style={{ display: 'flex' }}>
              {((top[0].tvl / denom) * 100).toFixed(1)}% {top[0].name}
            </span>
          ) : null}
          {d.solPrice > 0 ? (
            <span style={{ display: 'flex' }}>1 SOL = ${d.solPrice.toFixed(2)}</span>
          ) : null}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          width: '100%',
          height: 12,
          borderRadius: 999,
          overflow: 'hidden',
          background: '#16131f',
          marginBottom: 16,
          border: '1px solid rgba(153,69,255,0.15)',
          flexShrink: 0,
        }}
      >
        {top.map((p, i) => (
          <div
            key={p.name}
            style={{
              display: 'flex',
              width: Math.max(3, (p.tvl / denom) * 100) + '%',
              height: '100%',
              background: 'rgba(153, 69, 255, ' + ([0.95, 0.7, 0.48][i] || 0.3) + ')',
            }}
          />
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%', flexShrink: 0 }}>
        {top.map((p, i) => {
          const share = (p.tvl / denom) * 100;
          const alpha = [0.95, 0.7, 0.48][i] || 0.3;
          const solBal = nativeSolBalance(p);
          return (
            <div
              key={p.name}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 18px',
                borderRadius: 14,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(153,69,255,0.12)',
                height: 58,
                boxSizing: 'border-box',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: 999,
                    background: 'rgba(153, 69, 255, ' + alpha + ')',
                    display: 'flex',
                    flexShrink: 0,
                  }}
                />
                <div style={{ display: 'flex', fontSize: 22, color: '#f5f3ff', fontWeight: 700 }}>
                  {p.name}
                </div>
                <div style={{ display: 'flex', fontSize: 16, color: '#8b8498' }}>
                  {share.toFixed(1)}%
                </div>
              </div>
              <div
                style={{
                  display: 'flex',
                  gap: 14,
                  alignItems: 'baseline',
                  fontSize: 22,
                  color: '#f5f3ff',
                  fontWeight: 700,
                }}
              >
                <span style={{ display: 'flex' }}>{fmtUsd(p.tvl)}</span>
                {solBal >= 0.005 ? (
                  <span style={{ display: 'flex', color: '#a78bfa', fontWeight: 600, fontSize: 17 }}>
                    {fmtSol(solBal)} SOL
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', flex: 1, minHeight: 12 }} />
      <Footer right="@shieldedsol · real-time Solana privacy TVL" />
    </Frame>
  );
}

/* ---------- per-protocol card ---------- */

const ASSET_COLORS = ['#9945FF', '#14F195', '#38bdf8', '#f59e0b', '#f472b6'];

async function protocolCard(d: Data, slug: string) {
  const profile = getProfileBySlug(slug);
  if (!profile) return null;
  const row = d.protocols.find((p) => slugifyProtocol(p.name) === profile.slug);
  const live = livePools(d.protocols);
  const liveTotal = totalOf(d);
  const tvl = Number(row?.tvl) || 0;
  const isInfra = profile.category === 'ZK infrastructure' || row?.kind === 'infra';
  const sunset = profile.status === 'sunset';
  const rankIdx = live.findIndex((p) => p.name === profile.name);
  const share =
    liveTotal > 0 && rankIdx >= 0 && profile.countedInTotal ? (tvl / liveTotal) * 100 : null;
  const ch = d.changes[profile.name] ?? {};
  const solBal = row ? nativeSolBalance(row) : 0;

  const byAsset = new Map<string, { usd: number; bal: number }>();
  for (const pool of row?.pools ?? []) {
    // Merge V1/V2 rows of the same asset (e.g. 'USDC (V2)') into one slice
    const a =
      String(pool.asset || 'OTHER')
        .toUpperCase()
        .replace(/\s*\((V1|V2)\)\s*$/, '')
        .trim() || 'OTHER';
    const cur = byAsset.get(a) ?? { usd: 0, bal: 0 };
    cur.usd += Number(pool.usd) || 0;
    cur.bal += Number(pool.balance) || 0;
    byAsset.set(a, cur);
  }
  const assets = [...byAsset.entries()]
    .filter(([, v]) => v.usd > 0)
    .sort((a, b) => b[1].usd - a[1].usd);
  const assetTotal = assets.reduce((s, [, v]) => s + v.usd, 0) || 1;
  const shownAssets = assets.slice(0, 4);
  const rest = assets.slice(4);
  const restUsd = rest.reduce((s, [, v]) => s + v.usd, 0);
  if (rest.length === 1) shownAssets.push(rest[0]);
  else if (restUsd > 0) {
    const existing = shownAssets.find(([a]) => a === 'OTHER');
    if (existing) existing[1] = { usd: existing[1].usd + restUsd, bal: 0 };
    else shownAssets.push(['OTHER', { usd: restUsd, bal: 0 }]);
  }

  const label = isInfra
    ? 'ZK INFRASTRUCTURE'
    : profile.name === 'Arcium'
      ? 'STAKED ARX (USD)'
      : sunset
        ? 'RESIDUAL TVL'
        : 'TOTAL VALUE LOCKED';
  const statusText = sunset ? 'sunset' : row?.error ? 'stale' : 'live';
  const summary =
    profile.summary.length > 230
      ? profile.summary.slice(0, 227).replace(/\s+\S*$/, '') + '...'
      : profile.summary;

  return png(
    <Frame>
      <Header subtitle={'shieldedsol.com/p/' + profile.slug} badge={statusText} />

      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 6 }}>
        <div
          style={{
            display: 'flex',
            fontSize: 46,
            fontWeight: 700,
            letterSpacing: -1,
            color: '#f5f3ff',
            lineHeight: 1.1,
          }}
        >
          {profile.name}
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: 16,
            color: '#c4b5fd',
            padding: '5px 12px',
            borderRadius: 999,
            border: '1px solid rgba(153,69,255,0.4)',
            background: 'rgba(153,69,255,0.1)',
          }}
        >
          {profile.category}
        </div>
        {rankIdx >= 0 && !sunset ? (
          <div style={{ display: 'flex', fontSize: 16, color: '#8b8498' }}>
            #{rankIdx + 1} of {live.length} by TVL
          </div>
        ) : null}
      </div>

      {isInfra ? (
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 18, gap: 14 }}>
          <div style={{ display: 'flex', fontSize: 14, letterSpacing: 3, color: '#7c7394' }}>
            {label}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: 30,
              color: '#e9e4f5',
              lineHeight: 1.35,
              maxWidth: 1040,
            }}
          >
            {summary}
          </div>
          <div style={{ display: 'flex', fontSize: 18, color: '#8b8498' }}>
            Not counted in privacy pool TVL. Site total {fmtUsd(liveTotal)}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
          <div
            style={{
              display: 'flex',
              fontSize: 14,
              letterSpacing: 3,
              color: '#7c7394',
              marginTop: 10,
              marginBottom: 8,
            }}
          >
            {label}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 18 }}>
            <div
              style={{
                display: 'flex',
                fontSize: 76,
                fontWeight: 700,
                letterSpacing: -2,
                color: '#ffffff',
                lineHeight: 1,
              }}
            >
              {fmtUsdFull(tvl)}
            </div>
            {solBal >= 0.005 ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 8,
                  fontSize: 26,
                  color: '#c4b5fd',
                  fontWeight: 700,
                }}
              >
                {fmtSol(solBal)}
                <span style={{ fontSize: 18, color: PURPLE }}>SOL</span>
              </div>
            ) : null}
          </div>
          <div style={{ display: 'flex', gap: 12, marginTop: 16, alignItems: 'center' }}>
            <ChangePill label="24h" c={ch.h24} />
            <ChangePill label="7d" c={ch.d7} />
            <ChangePill label="30d" c={ch.d30} />
            {share != null ? (
              <div style={{ display: 'flex', fontSize: 18, color: '#8b8498', marginLeft: 6 }}>
                {share.toFixed(1)}% of {fmtUsd(liveTotal)} total
              </div>
            ) : null}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flex: 1, minHeight: 10 }} />

      {!isInfra && shownAssets.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', marginBottom: 18, flexShrink: 0 }}>
          <div
            style={{
              display: 'flex',
              fontSize: 13,
              letterSpacing: 3,
              color: '#7c7394',
              marginBottom: 8,
            }}
          >
            ASSET MIX
          </div>
          <div
            style={{
              display: 'flex',
              width: '100%',
              height: 14,
              borderRadius: 999,
              overflow: 'hidden',
              background: '#16131f',
              marginBottom: 12,
            }}
          >
            {shownAssets.map(([a, v], i) => (
              <div
                key={a}
                style={{
                  display: 'flex',
                  width: Math.max(1, (v.usd / assetTotal) * 100) + '%',
                  height: '100%',
                  background: ASSET_COLORS[i % ASSET_COLORS.length],
                }}
              />
            ))}
          </div>
          <div style={{ display: 'flex', gap: 26, flexWrap: 'wrap' }}>
            {shownAssets.map(([a, v], i) => (
              <div key={a} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17 }}>
                <div
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: 3,
                    background: ASSET_COLORS[i % ASSET_COLORS.length],
                    display: 'flex',
                  }}
                />
                <span style={{ display: 'flex', color: '#f5f3ff', fontWeight: 700 }}>{a}</span>
                <span style={{ display: 'flex', color: '#8b8498' }}>
                  {((v.usd / assetTotal) * 100).toFixed(1)}% · {fmtUsd(v.usd)}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <Footer right={'@shieldedsol · ' + profile.name + ' on Shielded Sol'} />
    </Frame>
  );
}

/* ---------- alerts card ---------- */

function alertColor(kind: AlertEvent['kind']) {
  return kind === 'inflow' ? UP : kind === 'outflow' ? DOWN : '#c4b5fd';
}

function timeAgo(iso: string): string {
  const s = String(iso || '');
  const t = Date.parse(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  if (!Number.isFinite(t)) return '';
  const mins = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (mins < 60) return mins + 'm ago';
  const h = Math.round(mins / 60);
  if (h < 48) return h + 'h ago';
  return Math.round(h / 24) + 'd ago';
}

async function alertsCard(d: Data) {
  let alerts: AlertEvent[] = [];
  try {
    alerts = (await listAlerts(3)) ?? [];
  } catch {
    alerts = [];
  }
  const live = livePools(d.protocols);
  const liveTotal = totalOf(d);

  return png(
    <Frame>
      <Header subtitle="Solana privacy flow alerts" badge="live" />
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          marginBottom: 16,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              display: 'flex',
              fontSize: 40,
              fontWeight: 700,
              color: '#f5f3ff',
              letterSpacing: -1,
            }}
          >
            Flow Alerts
          </div>
          <div style={{ display: 'flex', fontSize: 18, color: '#8b8498', marginTop: 4 }}>
            Big inflows, outflows &amp; TVL milestones
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <span style={{ display: 'flex', fontSize: 16, color: '#7c7394', letterSpacing: 2 }}>
            TOTAL TVL
          </span>
          <span style={{ display: 'flex', fontSize: 32, fontWeight: 700, color: '#ffffff' }}>
            {fmtUsd(liveTotal)}
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0 }}>
        {alerts.length === 0 ? (
          <div
            style={{
              display: 'flex',
              padding: '22px 20px',
              borderRadius: 14,
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(153,69,255,0.12)',
              fontSize: 22,
              color: '#c4b5fd',
            }}
          >
            No large flows detected recently. Watching {live.length} live privacy pools.
          </div>
        ) : (
          alerts.slice(0, 3).map((a) => {
            const color = alertColor(a.kind);
            const title = a.title.length > 64 ? a.title.slice(0, 61) + '...' : a.title;
            return (
              <div
                key={a.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 20px',
                  height: 74,
                  borderRadius: 14,
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(153,69,255,0.12)',
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <div
                    style={{
                      display: 'flex',
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'rgba(153,69,255,0.12)',
                      border: '1px solid ' + color,
                    }}
                  >
                    {a.kind === 'milestone' ? (
                      <div
                        style={{
                          display: 'flex',
                          width: 14,
                          height: 14,
                          borderRadius: 999,
                          background: color,
                        }}
                      />
                    ) : (
                      <Tri up={a.kind === 'inflow'} color={color} size={14} />
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', fontSize: 22, fontWeight: 700, color: '#f5f3ff' }}>
                      {title}
                    </div>
                    <div style={{ display: 'flex', fontSize: 15, color: '#8b8498', marginTop: 3 }}>
                      {a.kind}
                      {a.window ? ' · ' + a.window : ''} · {timeAgo(a.createdAt)}
                    </div>
                  </div>
                </div>
                {a.amountUsd != null && a.kind !== 'milestone' ? (
                  <div style={{ display: 'flex', fontSize: 24, fontWeight: 700, color }}>
                    {fmtSignedUsd(
                      a.kind === 'outflow' ? -Math.abs(a.amountUsd) : Math.abs(a.amountUsd)
                    )}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <div style={{ display: 'flex', flex: 1, minHeight: 10 }} />
      <Footer right="@shieldedsol · RSS at shieldedsol.com/alerts.xml" />
    </Frame>
  );
}

/* ---------- routing ---------- */

const OG_TTL_MS = 120_000;
const KNOWN_SLUGS = new Set(PROTOCOL_PROFILES.map((p) => p.slug));

export async function GET(req: Request) {
  const url = new URL(req.url);
  const rawP = (url.searchParams.get('p') || '').trim().toLowerCase();
  const page = (url.searchParams.get('page') || '').trim().toLowerCase();

  if (rawP) {
    const slug = canonicalProtocolSlug(rawP);
    if (KNOWN_SLUGS.has(slug)) {
      return cachedResponse('og-proto-' + slug + '-v20261220', OG_TTL_MS, async () => {
        const d = await loadData();
        return (await protocolCard(d, slug)) ?? siteCard(d);
      });
    }
  }
  if (page === 'alerts') {
    return cachedResponse('og-alerts-v20261220', OG_TTL_MS, async () => alertsCard(await loadData()));
  }
  return cachedResponse('og-png-v20261220', OG_TTL_MS, async () => siteCard(await loadData()));
}
