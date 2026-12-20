'use client';

import { useEffect, useState } from 'react';

interface Counts {
  current: number;
  today: number;
  week: number;
  month: number;
  total: number;
  since: number | null;
}

const HEARTBEAT_MS = 60_000;

function fmt(n: number | undefined) {
  return typeof n === 'number' ? n.toLocaleString('en-US') : '—';
}

/** Compact, privacy-friendly visitor counter for the homepage. */
export default function VisitorCounter() {
  const [counts, setCounts] = useState<Counts | null>(null);

  useEffect(() => {
    let cancelled = false;

    const apply = (data: unknown) => {
      const d = data as Partial<Counts> | null;
      if (!cancelled && d && typeof d.total === 'number') {
        setCounts(d as Counts);
      }
    };

    const ping = async () => {
      try {
        const res = await fetch('/api/visitors', {
          method: 'POST',
          cache: 'no-store',
          keepalive: true,
        });
        if (res.ok && res.status !== 204) apply(await res.json());
      } catch {
        /* ignore */
      }
    };

    const read = async () => {
      try {
        const res = await fetch('/api/visitors', { cache: 'no-store' });
        if (res.ok) apply(await res.json());
      } catch {
        /* ignore */
      }
    };

    void ping();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void ping();
      else void read();
    }, HEARTBEAT_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void ping();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const sinceLabel =
    counts?.since != null
      ? new Date(counts.since * 1000).toLocaleDateString('en-AU', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : null;

  const items: { key: keyof Counts; label: string; title: string }[] = [
    { key: 'current', label: 'current', title: 'Unique visitors in the last 5 minutes' },
    { key: 'today', label: 'today', title: 'Unique visitors in the last 24 hours' },
    { key: 'week', label: 'this week', title: 'Unique visitors in the last 7 days' },
    { key: 'month', label: 'this month', title: 'Unique visitors in the last 30 days' },
    { key: 'total', label: 'total', title: sinceLabel ? `All-time unique visitors since ${sinceLabel}` : 'All-time unique visitors' },
  ];

  return (
    <section
      className="visitor-counter"
      aria-label="Visitor counter"
      title="Privacy-friendly: no cookies, no stored IPs. Today = last 24h, week = last 7 days, month = last 30 days."
    >
      <span className="visitor-counter-title">visitors</span>
      {items.map((it) => (
        <span className="visitor-stat" key={it.key} title={it.title}>
          {it.key === 'current' && <span className="live-dot visitor-dot" aria-hidden="true" />}
          <span className="visitor-label">{it.label}</span>
          <span className="visitor-value">{fmt(counts?.[it.key] as number | undefined)}</span>
        </span>
      ))}
      <span className="visitor-note">no cookies · no stored IPs</span>
    </section>
  );
}
