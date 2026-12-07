/**
 * Server-rendered "biggest movers" strip + change helpers. Net flows are
 * price-adjusted (balance change × current price) over 24h.
 */
import type { ChangePoint } from '@/lib/protocols';
import { fmtPct, fmtSignedUsd, type MoversData } from '@/lib/movers';

export function ChangeTag({
  c,
  label,
  showUsd = false,
}: {
  c: ChangePoint | null | undefined;
  label: string;
  showUsd?: boolean;
}) {
  if (!c) return <span className="chg flat">— {label}</span>;
  const dir = c.usd > 0 ? 'up' : c.usd < 0 ? 'down' : 'flat';
  const arrow = dir === 'up' ? '▲' : dir === 'down' ? '▼' : '•';
  return (
    <span className={`chg ${dir}`}>
      {arrow} {c.pct != null ? fmtPct(c.pct) : fmtSignedUsd(c.usd)}
      {showUsd && c.pct != null ? ` (${fmtSignedUsd(c.usd)})` : ''} {label}
    </span>
  );
}

export function MoversStrip({ movers }: { movers: MoversData | null }) {
  if (!movers) return null;
  const items = [...movers.inflows, ...movers.outflows].sort(
    (a, b) => Math.abs(b.usd) - Math.abs(a.usd)
  );
  const t = movers.total;
  return (
    <section className="movers-strip" aria-label="Biggest movers, last 24 hours">
      <div className="movers-head">
        <span className="movers-title">Biggest movers · 24h net flows</span>
        {t.h24 ? <ChangeTag c={t.h24} label="total 24h" /> : null}
      </div>
      {items.length ? (
        <ul className="movers-list">
          {items.map((m) => (
            <li key={m.name}>
              <a href={`/p/${m.slug}`} className={`mover ${m.usd >= 0 ? 'up' : 'down'}`}>
                <span className="mover-name">{m.name}</span>
                <span className="mover-amt num">
                  {m.usd >= 0 ? '▲' : '▼'} {fmtSignedUsd(m.usd)}
                </span>
                <span className="mover-win">24h</span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="movers-quiet">Quiet day: no pool moved more than $1K in 24h.</p>
      )}
      <a className="movers-more" href="/alerts">
        Flow alerts →
      </a>
    </section>
  );
}
