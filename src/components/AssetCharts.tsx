'use client';

import { useMemo, useState } from 'react';
import type {
  AssetChartsData,
  AssetKey,
  AssetPeriod,
  PeriodKey,
  SeriesPoint,
  ShareSlice,
} from '@/lib/asset-charts';

/* ---------- formatting ---------- */

function compact(n: number, d = 1): string {
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e5 ? 0 : d) + 'K';
  return n.toLocaleString('en-US', { maximumFractionDigits: a < 10 ? 2 : 0 });
}
function usd(n: number): string {
  return (n < 0 ? '−$' : '$') + compact(Math.abs(n));
}
function signed(n: number, digits = 0): string {
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return (
    sign +
    Math.abs(n).toLocaleString('en-US', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
  );
}
function signedCompact(n: number): string {
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return sign + compact(Math.abs(n));
}
function signedUsd(n: number): string {
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return sign + '$' + compact(Math.abs(n));
}
function pctStr(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return '';
  return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(1) + '%';
}
function native(k: AssetKey, n: number): string {
  return k === 'SOL' ? `${signed(n)} SOL` : `${signedCompact(n)} USDC`;
}
function nativeAbs(k: AssetKey, n: number): string {
  return k === 'SOL'
    ? `${n.toLocaleString('en-US', { maximumFractionDigits: 0 })} SOL`
    : `${compact(n)} USDC`;
}
function dayLabel(day: string): string {
  const d = new Date(day + 'T00:00:00Z');
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/* ---------- colours (brand: Solana purple + green) ---------- */

const SOL_COLOR = '#9945ff';
const USDC_COLOR = '#14f195';
const MIX_COLORS: Record<string, string> = {
  SOL: SOL_COLOR,
  USDC: USDC_COLOR,
  USDT: '#6b7280',
  'Other tokens': '#3f3f46',
};
const SHARE_ALPHAS = [1, 0.72, 0.5, 0.34, 0.22, 0.13];

function shareColor(k: AssetKey, i: number): string {
  const a = SHARE_ALPHAS[Math.min(i, SHARE_ALPHAS.length - 1)];
  return k === 'SOL' ? `rgba(153, 69, 255, ${a})` : `rgba(20, 241, 149, ${a})`;
}

/* ---------- ring ---------- */

function Ring({
  slices,
  colors,
  centerTop,
  centerMain,
  centerSub,
  label,
  asset,
}: {
  slices: ShareSlice[];
  colors: string[];
  centerTop: string;
  centerMain: string;
  centerSub: string;
  label: string;
  asset?: AssetKey;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const R = 54;
  const C = 2 * Math.PI * R;
  const gap = slices.length > 1 ? 2.2 : 0;
  let offset = 0;
  const total = slices.reduce((s, x) => s + (asset ? x.amount ?? 0 : x.usd), 0);
  const h = hover != null ? slices[hover] : null;
  return (
    <div className="ac-ring-card">
      <div className="ac-ring-title">{label}</div>
      <div className="ac-ring-wrap">
        <svg
          viewBox="0 0 140 140"
          className="ac-ring"
          role="img"
          aria-label={`${label}: ${slices
            .map((s) => `${s.name} ${s.pct.toFixed(1)}%`)
            .join(', ')}`}
        >
          <circle cx="70" cy="70" r={R} className="ac-ring-track" />
          {slices.map((s, i) => {
            const frac = total > 0 ? (asset ? s.amount ?? 0 : s.usd) / total : 0;
            const len = Math.max(0, frac * C - gap);
            const el = (
              <circle
                key={s.name}
                cx="70"
                cy="70"
                r={R}
                className={`ac-ring-seg${hover != null && hover !== i ? ' dim' : ''}`}
                stroke={colors[i]}
                strokeDasharray={`${len} ${C - len}`}
                strokeDashoffset={-offset - gap / 2}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              >
                <title>{`${s.name}: ${s.pct.toFixed(1)}% · ${usd(s.usd)}${
                  asset && s.amount != null ? ` · ${nativeAbs(asset, s.amount)}` : ''
                }`}</title>
              </circle>
            );
            offset += frac * C;
            return el;
          })}
        </svg>
        <div className="ac-ring-center" aria-hidden="true">
          <span className="ac-ring-top">{h ? h.name : centerTop}</span>
          <span className="ac-ring-main num">
            {h
              ? `${h.pct.toFixed(1)}%`
              : centerMain}
          </span>
          <span className="ac-ring-sub num">
            {h
              ? asset && h.amount != null
                ? nativeAbs(asset, h.amount)
                : usd(h.usd)
              : centerSub}
          </span>
        </div>
      </div>
      <ul className="ac-legend">
        {slices.map((s, i) => (
          <li
            key={s.name}
            className={hover === i ? 'hot' : ''}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <span className="ac-swatch" style={{ background: colors[i] }} />
            <span className="ac-legend-name">
              {s.slug ? <a href={`/p/${s.slug}`}>{s.name}</a> : s.name}
            </span>
            <span className="ac-legend-amt num">
              {asset && s.amount != null ? nativeAbs(asset, s.amount) : usd(s.usd)}
            </span>
            <span className="ac-legend-pct num">{s.pct.toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- diverging bars by protocol ---------- */

function ProtocolBars({ k, p, period, solPrice }: { k: AssetKey; p: AssetPeriod; period: string; solPrice: number }) {
  const rows = p.byProtocol.filter((r) => Math.abs(r.change) >= (k === 'SOL' ? 0.01 : 1));
  const shown = rows.slice(0, 6);
  const max = Math.max(...shown.map((r) => Math.abs(r.change)), 1e-9);
  return (
    <div className="ac-bars-card">
      <div className="ac-bars-head">
        <span className="ac-dot" style={{ background: k === 'SOL' ? SOL_COLOR : USDC_COLOR }} />
        <span className="ac-bars-title">Shielded {k}</span>
        <span className={`ac-change num ${p.change >= 0 ? 'up' : 'down'}`}>
          {p.change >= 0 ? '▲' : '▼'} {native(k, p.change)}
        </span>
      </div>
      <div className="ac-bars-sub num">
        {pctStr(p.pct)} · {signedUsd(p.changeUsd)} over {period} · now {nativeAbs(k, p.now)} (
        {usd(k === 'SOL' ? p.now * solPrice : p.now)})
      </div>
      {shown.length ? (
        <ul className="ac-dbars" aria-label={`${k} change by protocol over ${period}`}>
          {shown.map((r) => {
            const w = (Math.abs(r.change) / max) * 50;
            const up = r.change >= 0;
            return (
              <li key={r.name} title={`${r.name}: ${nativeAbs(k, r.then)} → ${nativeAbs(k, r.now)} (${native(k, r.change)})`}>
                <a className="ac-dbar-name" href={`/p/${r.slug}`}>
                  {r.name}
                </a>
                <span className="ac-dbar-track" aria-hidden="true">
                  <span className="ac-dbar-axis" />
                  <span
                    className={`ac-dbar-fill ${up ? 'up' : 'down'}`}
                    style={up ? { left: '50%', width: `${w}%` } : { right: '50%', width: `${w}%` }}
                  />
                </span>
                <span className={`ac-dbar-val num ${up ? 'up' : 'down'}`}>
                  {k === 'SOL' ? signed(r.change) : signedCompact(r.change)}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="ac-quiet">No change in this period.</p>
      )}
    </div>
  );
}

/* ---------- daily columns ---------- */

function DailyColumns({ k, series, days }: { k: AssetKey; series: SeriesPoint[]; days: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const pts = series.slice(-(days + 1));
  const vals = pts.map((p) => (k === 'SOL' ? p.sol : p.usdc));
  const nums = vals.filter((v): v is number => v != null);
  if (nums.length < 2) return null;
  const max = Math.max(...nums);
  const min = Math.min(...nums);
  const base = 0;
  void min;
  const W = 320;
  const Hh = 96;
  const n = pts.length;
  const bw = W / n;
  const color = k === 'SOL' ? SOL_COLOR : USDC_COLOR;
  const first = nums[0];
  const last = nums[nums.length - 1];
  const hv = hover != null ? pts[hover] : null;
  const hvVal = hover != null ? vals[hover] : null;
  const prevVal = hover != null && hover > 0 ? vals[hover - 1] : null;
  return (
    <div className="ac-cols-card">
      <div className="ac-cols-head">
        <span className="ac-cols-title">Daily shielded {k}</span>
        <span className="ac-cols-tip num">
          {hv && hvVal != null
            ? `${dayLabel(hv.day)} · ${nativeAbs(k, hvVal)}${
                prevVal != null ? ` (${k === 'SOL' ? signed(hvVal - prevVal) : signedCompact(hvVal - prevVal)} d/d)` : ''
              }`
            : `${nativeAbs(k, first)} → ${nativeAbs(k, last)}`}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${Hh + 16}`}
        className="ac-cols"
        role="img"
        aria-label={`Daily shielded ${k} over the last ${days} days, from ${nativeAbs(k, first)} to ${nativeAbs(k, last)}`}
        onMouseLeave={() => setHover(null)}
      >
        {pts.map((p, i) => {
          const v = vals[i];
          const hgt = v == null ? 0 : ((v - base) / Math.max(max - base, 1e-9)) * (Hh - 6);
          const isEnd = i === n - 1;
          return (
            <g key={p.day} onMouseEnter={() => setHover(i)}>
              <rect x={i * bw} y={0} width={bw} height={Hh} fill="transparent" />
              <rect
                x={i * bw + bw * 0.18}
                y={Hh - hgt}
                width={bw * 0.64}
                height={Math.max(hgt, 1)}
                rx={Math.min(2, bw * 0.2)}
                fill={color}
                opacity={hover === i ? 1 : isEnd ? 0.95 : 0.55}
              />
            </g>
          );
        })}
        <line x1={0} x2={W} y1={Hh + 0.5} y2={Hh + 0.5} className="ac-cols-base" />
        <text x={0} y={Hh + 13} className="ac-cols-lbl">{dayLabel(pts[0].day)}</text>
        <text x={W} y={Hh + 13} textAnchor="end" className="ac-cols-lbl">
          {dayLabel(pts[n - 1].day)}
        </text>
      </svg>
    </div>
  );
}

/* ---------- section ---------- */

export default function AssetCharts({ data }: { data: AssetChartsData | null }) {
  const [period, setPeriod] = useState<PeriodKey>('d7');
  const active = data?.periods[period] ?? data?.periods[period === 'd7' ? 'd30' : 'd7'] ?? null;
  const activeKey: PeriodKey = data?.periods[period] ? period : period === 'd7' ? 'd30' : 'd7';
  const periodLabel = activeKey === 'd7' ? 'the week' : 'the month';
  const days = activeKey === 'd7' ? 7 : 30;

  const mixColors = useMemo(
    () => (data ? data.mix.map((s) => MIX_COLORS[s.name] || '#3f3f46') : []),
    [data]
  );
  if (!data) return null;

  return (
    <section className="asset-charts" aria-labelledby="asset-charts-title">
      <div className="ac-head">
        <div>
          <h2 id="asset-charts-title" className="ac-title">Shielded SOL &amp; USDC</h2>
          <p className="ac-sub">What is shielded, where it sits, and how it changed</p>
        </div>
      </div>

      <div className="ac-rings">
        <Ring
          label="Asset mix · by USD"
          slices={data.mix}
          colors={mixColors}
          centerTop="Total shielded"
          centerMain={usd(data.totalUsd)}
          centerSub={`${compact(data.totals.SOL.amount)} SOL · ${compact(data.totals.USDC.amount)} USDC`}
        />
        <Ring
          label="Shielded SOL · by protocol"
          asset="SOL"
          slices={data.shares.SOL}
          colors={data.shares.SOL.map((_, i) => shareColor('SOL', i))}
          centerTop="Shielded SOL"
          centerMain={compact(data.totals.SOL.amount, 1)}
          centerSub={usd(data.totals.SOL.usd)}
        />
        <Ring
          label="Shielded USDC · by protocol"
          asset="USDC"
          slices={data.shares.USDC}
          colors={data.shares.USDC.map((_, i) => shareColor('USDC', i))}
          centerTop="Shielded USDC"
          centerMain={compact(data.totals.USDC.amount)}
          centerSub={usd(data.totals.USDC.usd)}
        />
      </div>

      {active ? (
        <div className="ac-changes">
          <div className="ac-changes-head">
            <span className="ac-changes-title">
              Change over {periodLabel}
            </span>
            <div className="chart-tabs" role="tablist" aria-label="Change period">
              {(['d7', 'd30'] as PeriodKey[]).map((pk) => (
                <button
                  key={pk}
                  role="tab"
                  aria-selected={activeKey === pk}
                  className={`chart-tab${activeKey === pk ? ' active' : ''}`}
                  onClick={() => setPeriod(pk)}
                  disabled={!data.periods[pk]}
                >
                  {pk === 'd7' ? '7D · WEEK' : '30D · MONTH'}
                </button>
              ))}
            </div>
          </div>

          <div className="ac-summary">
            {(['SOL', 'USDC'] as AssetKey[]).map((k) => {
              const p = active[k];
              const up = p.change >= 0;
              return (
                <div key={k} className={`ac-sum ${up ? 'up' : 'down'}`}>
                  <span className="ac-sum-label">
                    <span className="ac-dot" style={{ background: k === 'SOL' ? SOL_COLOR : USDC_COLOR }} />
                    {k} {up ? 'grew' : 'shrank'}
                  </span>
                  <span className="ac-sum-val num">
                    {up ? '▲' : '▼'} {native(k, p.change)}
                  </span>
                  <span className="ac-sum-sub num">
                    {pctStr(p.pct)}
                    {k === 'SOL' ? ` · ${signedUsd(p.changeUsd)}` : ''} · {nativeAbs(k, p.then)} → {nativeAbs(k, p.now)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="ac-bars">
            <ProtocolBars k="SOL" p={active.SOL} period={periodLabel} solPrice={data.solPrice} />
            <ProtocolBars k="USDC" p={active.USDC} period={periodLabel} solPrice={data.solPrice} />
          </div>

          {data.series.length > 1 ? (
            <div className="ac-cols-grid">
              <DailyColumns k="SOL" series={data.series} days={days} />
              <DailyColumns k="USDC" series={data.series} days={days} />
            </div>
          ) : null}
          <p className="ac-note">
            Native token amounts from on-chain pool balances. Earlier values are medians of
            readings around {days} days ago, so SOL price moves don&apos;t count as deposits or withdrawals.
          </p>
        </div>
      ) : null}
    </section>
  );
}
