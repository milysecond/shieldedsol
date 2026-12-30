'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import DonationWallet from './DonationWallet';
import LoadOrb from './LoadOrb';
import MadeByMilysec from './MadeByMilysec';
import BeamShell from './BeamShell';
import BrandMark from './BrandMark';
import { SITE_URL, programWatchUrl, solAddressUrl } from '@/lib/constants';
import {
  fmtShareUsd,
  homepageShareText,
  protocolShareText,
  tweetIntentUrl,
} from '@/lib/share';
import { prepareTvlSeries, seriesChange } from '@/lib/tvl-chart';
import TvlHistoryChart from './TvlHistoryChart';
import {
  matchProtocolName,
  protocolDeepLink,
  slugifyProtocol,
} from '@/lib/slug';

interface Pool {
  asset: string;
  balance: number;
  usd: number;
  address: string | null;
}
interface Protocol {
  name: string;
  status: string;
  url: string;
  linkText?: string;
  tvl: number;
  pools: Pool[];
  stats?: string;
  kind?: 'pool' | 'infra';
  programs?: { id: string; label: string }[];
  /** Live data unavailable — tvl is not a real reading */
  error?: string;
  stale?: boolean;
  /** Public deposit/withdraw flows (e.g. Helius Rings) */
  flows?: {
    status: 'complete' | 'indexing' | 'unavailable';
    since: string | null;
    depositVolumeUsd: number | null;
    withdrawVolumeUsd: number | null;
    txCount: number | null;
    depositTxCount: number | null;
    withdrawTxCount: number | null;
    note?: string;
  };
}
interface ProtocolsResponse {
  solPrice: number;
  bonkPrice: number;
  orePrice: number;
  totalTvl: number;
  protocols: Protocol[];
  cached?: boolean;
  timestamp?: string;
  updatedAt?: string;
  changes?: Record<string, { h24?: ChangePt | null; d7?: ChangePt | null; d30?: ChangePt | null }>;
}
interface ChangePt {
  usd: number;
  pct: number | null;
}

function chgText(c: ChangePt | null | undefined, label: string, withUsd = false): {
  text: string;
  cls: string;
} | null {
  if (!c) return null;
  const cls = c.usd > 0 ? 'up' : c.usd < 0 ? 'down' : 'flat';
  const arrow = c.usd > 0 ? '▲' : c.usd < 0 ? '▼' : '•';
  const abs = Math.abs(c.usd);
  const usd =
    (c.usd >= 0 ? '+' : '−') +
    '$' +
    (abs >= 1e6 ? (abs / 1e6).toFixed(2) + 'M' : abs >= 1e3 ? (abs / 1e3).toFixed(1) + 'K' : Math.round(abs));
  const pct = c.pct != null ? `${c.pct >= 0 ? '+' : '−'}${Math.abs(c.pct).toFixed(1)}%` : usd;
  return { text: `${arrow} ${pct}${withUsd && c.pct != null ? ` (${usd})` : ''} ${label}`, cls };
}

type DisplayUnit = 'sol' | 'usd';

type DashboardProps = {
  /** From /p/[slug] route */
  initialProtocolSlug?: string;
  /** Server-rendered SEO/AEO content shown above the footer */
  children?: React.ReactNode;
  /** Server-rendered strip under the hero (biggest movers) */
  top?: React.ReactNode;
  /** False on /p/[slug], where the protocol heading is the page H1 */
  brandAsHeading?: boolean;
};


interface HistoryPoint {
  timestamp: string;
  totalTvl: number;
}
interface ProtocolHistoryPoint {
  timestamp: string;
  tvl: number;
}

function fmt(n: number | null | undefined, d = 2): string {
  if (n == null || isNaN(n)) return '--';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(2) + 'K';
  return n.toLocaleString('en-US', {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
}

function fmtUsd(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return '--';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(2) + 'K';
  return '$' + fmt(n);
}

function fmtUsdFull(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return '--';
  return n.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

function usdToSol(usd: number | null | undefined, solPrice: number): number | null {
  if (usd == null || isNaN(usd) || !solPrice || solPrice <= 0) return null;
  return usd / solPrice;
}

/** True SOL balances only — never invent SOL from ARX/USDC USD */
function nativeSolBalance(p: { pools?: Pool[] }): number {
  const pools = Array.isArray(p.pools) ? p.pools : [];
  return pools
    .filter((x) => String(x.asset || '').toUpperCase() === 'SOL')
    .reduce((s, x) => s + (Number(x.balance) || 0), 0);
}

function fmtSol(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return '--';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(2) + 'K';
  if (n >= 100) return n.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtSolFull(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return '--';
  if (n >= 1000) {
    return n.toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
  }
  return n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Native token amount for pool chips (not unit-toggle value) */
function fmtPoolNative(balance: number, asset: string): string {
  if (balance == null || isNaN(balance)) return '--';
  const stable = ['USDC', 'USDT', 'USD1', 'CASH', 'USD'];
  if (stable.includes(asset.toUpperCase())) {
    return balance.toLocaleString('en-US', {
      minimumFractionDigits: balance < 100 ? 2 : 0,
      maximumFractionDigits: 2,
    });
  }
  if (asset.toUpperCase() === 'BONK') {
    if (balance >= 1e9) return (balance / 1e9).toFixed(2) + 'B';
    if (balance >= 1e6) return (balance / 1e6).toFixed(2) + 'M';
    if (balance >= 1e3) return (balance / 1e3).toFixed(1) + 'K';
    return balance.toLocaleString('en-US', { maximumFractionDigits: 0 });
  }
  return fmtSol(balance);
}

const DOT_ALPHAS = [0.95, 0.78, 0.62, 0.5, 0.4, 0.32, 0.26, 0.2, 0.16, 0.12];
function segmentColor(i: number, _accent = false): string {
  const a = DOT_ALPHAS[Math.min(i, DOT_ALPHAS.length - 1)];
  // Purple segments read on both dark and light
  return `rgba(124, 44, 255, ${a})`;
}

export default function Dashboard({
  initialProtocolSlug = '',
  children,
  top,
  brandAsHeading = true,
}: DashboardProps) {
  const [data, setData] = useState<ProtocolsResponse | null>(null);
  const [chartHistory, setChartHistory] = useState<HistoryPoint[]>([]);
  const [chartPeriod, setChartPeriod] = useState(7);
  const [lightMode, setLightMode] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [openCharts, setOpenCharts] = useState<
    Record<string, ProtocolHistoryPoint[]>
  >({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [focusName, setFocusName] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState<string | null>(null);
  const deeplinkApplied = useRef(false);
  const [unit, setUnit] = useState<DisplayUnit>('sol');
  const [unitKey, setUnitKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [subscribeState, setSubscribeState] = useState<
    'idle' | 'loading' | 'success' | 'error'
  >('idle');
  const [subscribeError, setSubscribeError] = useState<string | null>(null);
  const lastTvlRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const dataRef = useRef<ProtocolsResponse | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem('theme');
    if (saved === 'light') {
      setLightMode(true);
      document.body.classList.add('light');
      document.body.dataset.theme = 'light';
    } else {
      document.body.dataset.theme = 'dark';
    }
    setAlertsEnabled(localStorage.getItem('tvl-alerts') === 'true');
    const savedUnit =
      localStorage.getItem('display-unit') ||
      localStorage.getItem('displayUnit');
    if (savedUnit === 'usd' || savedUnit === 'sol') setUnit(savedUnit);
  }, []);

  const setDisplayUnit = useCallback((next: DisplayUnit) => {
    setUnit((prev) => {
      if (prev !== next) setUnitKey((k) => k + 1);
      return next;
    });
    localStorage.setItem('display-unit', next);
    localStorage.setItem('displayUnit', next);
  }, []);

  const toggleTheme = useCallback(() => {
    setLightMode((prev) => {
      const next = !prev;
      document.body.classList.toggle('light', next);
      document.body.dataset.theme = next ? 'light' : 'dark';
      localStorage.setItem('theme', next ? 'light' : 'dark');
      return next;
    });
  }, []);

  const fetchData = useCallback(async () => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    let timedOut = false;
    // Client cap — server should answer faster; ignore non-timeout aborts
    const timer = setTimeout(() => {
      timedOut = true;
      ac.abort();
    }, 18000);

    try {
      setError(null);
      const res = await fetch('/api/protocols', {
        signal: ac.signal,
        cache: 'no-store',
      });
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`API ${res.status}: ${body.slice(0, 120)}`);
      }
      const json: ProtocolsResponse = await res.json();
      // Prefer keeping previous good data over empty timeout shells
      if (!json?.protocols?.length) {
        if (abortRef.current !== ac) return;
        if (!dataRef.current) throw new Error('Empty protocols payload');
        return;
      }
      // Ignore if a newer request already started
      if (abortRef.current !== ac) return;
      dataRef.current = json;
      setData(json);
      setError(null);

      const tvl = json.totalTvl;
      if (
        alertsEnabled &&
        lastTvlRef.current > 0 &&
        tvl > 0 &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        const change = ((tvl - lastTvlRef.current) / lastTvlRef.current) * 100;
        if (Math.abs(change) >= 10) {
          const arrow = change > 0 ? '\u2191' : '\u2193';
          new Notification('Shielded Sol TVL Alert', {
            body: `TVL ${arrow} ${Math.abs(change).toFixed(1)}% to ${fmtUsd(tvl)}`,
            icon: '/api/icon?size=192',
            tag: 'tvl-alert',
          });
        }
      }
      localStorage.setItem('lastTvl', String(tvl));
      lastTvlRef.current = tvl;
    } catch (e) {
      if (abortRef.current !== ac) return; // superseded
      if ((e as Error)?.name === 'AbortError') {
        if (timedOut) setError('Request timed out. Tap refresh.');
        // cleanup/unmount abort → silent
      } else {
        console.error('Fetch error:', e);
        setError(e instanceof Error ? e.message : 'Failed to load data');
      }
    } finally {
      clearTimeout(timer);
      if (abortRef.current === ac) setLoading(false);
    }
  }, [alertsEnabled]);

  const fetchChart = useCallback(async (days: number) => {
    try {
      const rangeMap: Record<number, string> = {
        7: '7d',
        30: '30d',
        90: '90d',
      };
      const res = await fetch(
        `/api/history/tvl?range=${rangeMap[days] || '7d'}`,
        { signal: AbortSignal.timeout(12000) }
      );
      if (!res.ok) {
        setChartHistory([]);
        return;
      }
      const json = await res.json();
      setChartHistory(json.history || []);
    } catch (e) {
      console.error('Chart fetch error:', e);
      setChartHistory([]);
    }
  }, []);

  useEffect(() => {
    fetchData();
    fetchChart(chartPeriod);
    const interval = setInterval(() => {
      fetchData();
      fetchChart(chartPeriod);
    }, 5 * 60 * 1000);
    return () => {
      clearInterval(interval);
      abortRef.current?.abort();
    };
  }, [fetchData, fetchChart, chartPeriod]);

  const handleSetChartPeriod = useCallback(
    (days: number) => {
      setChartPeriod(days);
      fetchChart(days);
    },
    [fetchChart]
  );

  const toggleAlerts = useCallback(async () => {
    if (!alertsEnabled) {
      if ('Notification' in window) {
        const perm = await Notification.requestPermission();
        if (perm === 'granted') {
          setAlertsEnabled(true);
          localStorage.setItem('alerts', 'true');
          new Notification('Shielded Sol', {
            body: "TVL alerts enabled! You'll be notified of 10%+ changes.",
            icon: '/api/icon?size=192',
          });
        }
      }
    } else {
      setAlertsEnabled(false);
      localStorage.setItem('alerts', 'false');
    }
  }, [alertsEnabled]);

  const toggleProtocolChart = useCallback(
    async (protocolName: string) => {
      if (openCharts[protocolName]) {
        setOpenCharts((prev) => {
          const next = { ...prev };
          delete next[protocolName];
          return next;
        });
      } else {
        try {
          const res = await fetch(
            `/api/history/protocol?protocol=${encodeURIComponent(protocolName)}&range=7d`,
            { signal: AbortSignal.timeout(10000) }
          );
          const json = await res.json();
          setOpenCharts((prev) => ({
            ...prev,
            [protocolName]: json.history || [],
          }));
        } catch (e) {
          console.error('Protocol chart error:', e);
          setOpenCharts((prev) => ({ ...prev, [protocolName]: [] }));
        }
      }
    },
    [openCharts]
  );

  const toggleExpanded = useCallback((protocolName: string) => {
      setExpanded((prev) => {
        const nextOpen = !prev[protocolName];
        const next = { ...prev, [protocolName]: nextOpen };
        return next;
      });
    }, []);

    const setUrlForProtocol = useCallback((name: string | null) => {
      if (typeof window === 'undefined') return;
      try {
        const url = new URL(window.location.href);
        if (name) {
          const slug = slugifyProtocol(name);
          // Prefer clean /p/slug when already on deep path or home
          if (
            url.pathname === '/' ||
            url.pathname === '' ||
            url.pathname.startsWith('/p/')
          ) {
            url.pathname = `/p/${slug}`;
            url.searchParams.delete('p');
            url.searchParams.delete('protocol');
          } else {
            url.searchParams.set('p', slug);
          }
        } else if (url.pathname.startsWith('/p/')) {
          url.pathname = '/';
          url.searchParams.delete('p');
          url.searchParams.delete('protocol');
        } else {
          url.searchParams.delete('p');
          url.searchParams.delete('protocol');
        }
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      } catch {
        /* ignore */
      }
    }, []);

    const focusProtocol = useCallback(
      (name: string, opts?: { scroll?: boolean; updateUrl?: boolean }) => {
        setExpanded((prev) => ({ ...prev, [name]: true }));
        setFocusName(name);
        if (opts?.updateUrl !== false) setUrlForProtocol(name);
        if (opts?.scroll !== false) {
          requestAnimationFrame(() => {
            const el = document.querySelector(
              `[data-protocol-slug="${slugifyProtocol(name)}"]`
            );
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        }
      },
      [setUrlForProtocol]
    );

    // Deep link: /p/slug, ?p=, ?protocol=
    useEffect(() => {
      if (!data?.protocols?.length || deeplinkApplied.current) return;
      let key = initialProtocolSlug || '';
      if (!key && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        key =
          params.get('p') ||
          params.get('protocol') ||
          window.location.pathname.match(/^\/p\/([^/?#]+)/)?.[1] ||
          '';
      }
      if (!key) {
        deeplinkApplied.current = true;
        return;
      }
      const name = matchProtocolName(data.protocols, key);
      deeplinkApplied.current = true;
      if (name) focusProtocol(name, { updateUrl: true, scroll: true });
    }, [data, initialProtocolSlug, focusProtocol]);

    const getShareText = useCallback(
      (kind: 'x' | 'telegram' | 'copy' = 'copy') => {
        const live = (data?.protocols || [])
          .filter(
            (p) => p.kind !== 'infra' && p.status === 'live' && p.tvl > 0
          )
          .sort((a, b) => b.tvl - a.tvl)
          .map((p) => ({ name: p.name, tvl: p.tvl }));
        const text = homepageShareText(data ? data.totalTvl : null, live);
        if (kind === 'x') return text;
        return `${text}\n\n${SITE_URL}`;
      },
      [data]
    );

    const getProtocolShareText = useCallback(
      (protocol: Protocol, kind: 'x' | 'telegram' | 'copy' = 'copy') => {
        const tvl =
          protocol.kind === 'infra' ? '—' : fmtShareUsd(protocol.tvl || 0);
        const text = protocolShareText({
          name: protocol.name,
          tvlLabel: tvl,
          stats: protocol.stats,
        });
        if (kind === 'x') return text;
        const link = protocolDeepLink(protocol.name, SITE_URL);
        return `${text}\n\n${link}`;
      },
      []
    );

    const shareUrl = SITE_URL;

    const openShare = useCallback(
      async (kind: 'x' | 'telegram' | 'copy') => {
        const text = getShareText(kind);
        if (kind === 'x') {
          window.open(
            tweetIntentUrl(text, shareUrl),
            '_blank',
            'width=550,height=420'
          );
          return;
        }
        if (kind === 'telegram') {
          window.open(
            `https://t.me/share/url?url=${encodeURIComponent(
              shareUrl
            )}&text=${encodeURIComponent(text)}`,
            '_blank',
            'width=550,height=420'
          );
          return;
        }
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        } catch {
          setCopied(false);
        }
      },
      [getShareText]
    );

    const openProtocolShare = useCallback(
      async (protocol: Protocol, kind: 'x' | 'telegram' | 'copy' | 'link') => {
        const link = protocolDeepLink(protocol.name, SITE_URL);
        if (kind === 'link') {
          try {
            await navigator.clipboard.writeText(link);
            setLinkCopied(protocol.name);
            window.setTimeout(() => setLinkCopied(null), 1800);
          } catch {
            setLinkCopied(null);
          }
          return;
        }
        const text = getProtocolShareText(protocol, kind);
        if (kind === 'x') {
          window.open(
            tweetIntentUrl(text, link),
            '_blank',
            'width=550,height=420'
          );
          return;
        }
        if (kind === 'telegram') {
          window.open(
            `https://t.me/share/url?url=${encodeURIComponent(
              link
            )}&text=${encodeURIComponent(text)}`,
            '_blank',
            'width=550,height=420'
          );
          return;
        }
        try {
          await navigator.clipboard.writeText(text);
          setLinkCopied(protocol.name);
          window.setTimeout(() => setLinkCopied(null), 1800);
        } catch {
          setLinkCopied(null);
        }
      },
      [getProtocolShareText]
    );

  const handleSubscribe = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!email || subscribeState === 'loading') return;
      setSubscribeState('loading');
      try {
        const res = await fetch('/api/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        if (!res.ok && res.status === 400) {
          const data = (await res.json().catch(() => null)) as { error?: string } | null;
          setSubscribeError(data?.error || null);
        } else {
          setSubscribeError(null);
        }
        setSubscribeState(res.ok ? 'success' : 'error');
      } catch {
        setSubscribeState('error');
      }
    },
    [email, subscribeState]
  );

  const refresh = useCallback(() => {
    setLoading(true);
    setError(null);
    fetchData();
    fetchChart(chartPeriod);
  }, [fetchData, fetchChart, chartPeriod]);

  const protocols = data?.protocols || [];

  const chartSeries = useMemo(
    () => prepareTvlSeries(chartHistory, chartPeriod, data?.totalTvl),
    [chartHistory, chartPeriod, data?.totalTvl]
  );

  let tvlChangeText = '';
  let tvlChangeClass = '';
  const change = seriesChange(chartSeries);
  if (change && change.pct != null) {
    const arrow = change.pct >= 0 ? '\u2191' : '\u2193';
    tvlChangeText = `${arrow} ${Math.abs(change.pct).toFixed(2)}% (${chartPeriod}D)`;
    tvlChangeClass = change.pct >= 0 ? 'up' : 'down';
  }

  const updatedLabel = useMemo(() => {
    if (!data?.updatedAt) return '--';
    try {
      return new Date(data.updatedAt).toLocaleTimeString();
    } catch {
      return '--';
    }
  }, [data?.updatedAt]);

  // Pool TVL only for composition bar (exclude infra like Arcium)
  const poolProtocols = useMemo(
    () =>
      protocols.filter(
        (p) => p.kind !== 'infra' && p.status === 'live' && p.tvl > 0
      ),
    [protocols]
  );
  const poolTvlSum = useMemo(
    () => poolProtocols.reduce((s, p) => s + (p.tvl || 0), 0),
    [poolProtocols]
  );
  const topShare =
    poolTvlSum > 0 && poolProtocols[0]
      ? (poolProtocols[0].tvl / poolTvlSum) * 100
      : 0;

  const solPrice = data?.solPrice || 0;
  const fmtValue = useCallback(
    (usd: number | null | undefined) => {
      if (unit === 'usd') return fmtUsd(usd);
      return fmtSol(usdToSol(usd, solPrice));
    },
    [unit, solPrice]
  );
  const fmtValueFull = useCallback(
    (usd: number | null | undefined) => {
      if (unit === 'usd') return fmtUsdFull(usd);
      return fmtSolFull(usdToSol(usd, solPrice));
    },
    [unit, solPrice]
  );
  const heroTotalSol = useMemo(() => {
    const total = poolProtocols.reduce((s, p) => s + nativeSolBalance(p), 0);
    return total > 0 ? total : null;
  }, [poolProtocols]);

  const placeholders = [
    'Privacy Cash',
    'Umbra',
    'Cloak',
    'Arcium',
    'MagicBlock',
    'Helius Rings',
    'Vanish Trade',
    'Turbine',
    'Voidify',
    'Mixoor',
    'Light Protocol',
    'Elusiv',
  ];

  return (
    <div className="app-shell">
      {copied && (
        <div className="copy-toast" role="status">
          <svg
            className="copy-toast-check"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            aria-hidden
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
          Copied
        </div>
      )}
      <header className="topbar">
        <BrandMark href="/" size={28} variant="header" withWordmark />
        <div className="topbar-right">
          <div className="header-actions" aria-label="Actions">
            <button
              className="action-btn"
              onClick={toggleTheme}
              title="Toggle Theme"
              type="button"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="5" />
                <line x1="12" y1="1" x2="12" y2="3" />
                <line x1="12" y1="21" x2="12" y2="23" />
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                <line x1="1" y1="12" x2="3" y2="12" />
                <line x1="21" y1="12" x2="23" y2="12" />
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
              </svg>
            </button>
            <button
              className={`action-btn${alertsEnabled ? ' active' : ''}`}
              onClick={toggleAlerts}
              title="TVL Alerts"
              type="button"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
            </button>
            <button
              className="action-btn"
              onClick={() => openShare('x')}
              title="Share TVL on X"
              type="button"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </button>
            <button
              className="action-btn"
              onClick={() => openShare('telegram')}
              title="Share on Telegram"
              type="button"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
              </svg>
            </button>
            <button
              className={`action-btn${copied ? ' active' : ''}`}
              onClick={() => openShare('copy')}
              title={copied ? 'Copied!' : 'Copy TVL stats'}
              type="button"
              aria-label={copied ? 'Copied' : 'Copy TVL stats'}
            >
              {copied ? (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
              )}
            </button>
          </div>
          {loading ? (
            <span className="live-pill is-loading">
              <LoadOrb
                state="connecting"
                size={20}
                theme={lightMode ? 'light' : 'dark'}
                label="Updating"
              />
              sync
            </span>
          ) : (
            <BeamShell
              size="sm"
              colorVariant="ocean"
              theme={lightMode ? 'light' : 'dark'}
              duration={3.2}
              borderRadius={999}
              strength={1.15}
              className="live-beam"
            >
              <span className="live-pill live-pill-solid">
                <span className="live-dot" />
                live
              </span>
            </BeamShell>
          )}
        </div>
      </header>

      <main className="hero-main">
        <div className="hero">
          <div className="hero-logo">
            <div className="hero-glow" aria-hidden="true" />
            <img
              src="/logo.svg"
              alt="Shielded Sol"
              className="logo hero-logo-img"
              width={88}
              height={88}
            />
          </div>
          {brandAsHeading ? (
            <h1 className="hero-title">Shielded Sol</h1>
          ) : (
            <p className="hero-title">Shielded Sol</p>
          )}
          <div
            className={`hero-tvl${loading && !data ? ' loading-tvl' : ' revealed'}`}
          >
            {data ? (
              <span key={`${unit}-${unitKey}`} className="hero-tvl-value flip-in">
                {unit === 'usd' ? (
                  <span className="hero-currency">$</span>
                ) : null}
                {fmtValueFull(data.totalTvl)}
                {unit === 'sol' ? (
                  <span className="hero-unit">SOL</span>
                ) : null}
              </span>
            ) : loading ? (
              <LoadOrb
                state="searching"
                size={64}
                theme={lightMode ? 'light' : 'dark'}
                label="Loading TVL"
                className="hero-load-orb"
              />
            ) : (
              '--'
            )}
          </div>

          <div
            className="unit-toggle"
            role="group"
            aria-label="Display unit"
          >
            <button
              type="button"
              className={`unit-btn${unit === 'sol' ? ' active' : ''}`}
              onClick={() => setDisplayUnit('sol')}
              aria-pressed={unit === 'sol'}
            >
              SOL
            </button>
            <button
              type="button"
              className={`unit-btn${unit === 'usd' ? ' active' : ''}`}
              onClick={() => setDisplayUnit('usd')}
              aria-pressed={unit === 'usd'}
            >
              USD
            </button>
            <span
              className={`unit-thumb${unit === 'usd' ? ' right' : ''}`}
              aria-hidden
            />
          </div>

          <div className="comp-bar-wrap">
            <div className="comp-bar" role="img" aria-label="TVL composition">
              {loading && !data
                ? [55, 25, 12, 5, 3].map((w, i) => (
                    <div
                      key={i}
                      className="comp-seg"
                      style={{
                        width: `${w}%`,
                        backgroundColor: segmentColor(i, true),
                        opacity: 0.35,
                      }}
                    />
                  ))
                : poolProtocols.map((p, i) => {
                    const w =
                      poolTvlSum > 0 ? (p.tvl / poolTvlSum) * 100 : 0;
                    if (w < 0.05) return null;
                    return (
                      <div
                        key={p.name}
                        className="comp-seg"
                        title={`${p.name} ${w.toFixed(1)}%`}
                        style={{
                          width: `${w}%`,
                          backgroundColor: segmentColor(i, true),
                        }}
                      />
                    );
                  })}
            </div>
            <p className="comp-meta">
              {data ? (
                <>
                  {topShare.toFixed(1)}% {poolProtocols[0]?.name || ''}
                  {data.solPrice
                    ? unit === 'sol'
                      ? ` · 1 SOL = $${data.solPrice.toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}`
                      : ` · ${fmtSol(heroTotalSol)} SOL`
                    : ''}
                  {tvlChangeText ? (
                    <span className={`tvl-change ${tvlChangeClass}`}>
                      {' '}
                      · {tvlChangeText}
                    </span>
                  ) : null}
                </>
              ) : (
                'loading composition…'
              )}
            </p>
          </div>
        </div>

        {top}

        {error && (
          <div className="error-banner">
            <div>{error}</div>
            <button className="refresh" onClick={refresh}>
              retry
            </button>
          </div>
        )}

        <div className="proto-table">
          <div className="proto-head">
            <span />
            <span>Protocol</span>
            <span className="num">Status</span>
            <span className="num">{unit === 'sol' ? 'SOL' : 'USD'}</span>
          </div>
          {(loading && !data ? placeholders : protocols).map((p, idx) => {
            const isPlaceholder = typeof p === 'string';
            const name = isPlaceholder ? p : p.name;
            const protocol = isPlaceholder ? null : p;
            const isInfra = protocol?.kind === 'infra';
            const status = protocol?.status || 'live';
            const statusText = isInfra
              ? 'INFRA'
              : status === 'live'
                ? 'LIVE'
                : status === 'upcoming'
                  ? 'SOON'
                  : 'SUNSET';
            const tvl = protocol?.tvl;
            const share =
              data &&
              protocol &&
              poolTvlSum > 0 &&
              !isInfra &&
              protocol.tvl > 0
                ? (protocol.tvl / poolTvlSum) * 100
                : null;
            const isChartOpen = name in openCharts;
            const chartData = openCharts[name] || [];
            const isOpen = !!expanded[name];
            const protoChartMax =
              chartData.length > 0
                ? Math.max(...chartData.map((d) => d.tvl))
                : 0;
            const pools = protocol?.pools || [];
            const stats = protocol?.stats;
            const dotI = isInfra
              ? 4
              : Math.max(
                  0,
                  poolProtocols.findIndex((x) => x.name === name)
                );
            const hasDetails =
              !isPlaceholder &&
              (!!stats || pools.length > 0 || !!protocol);

            return (
              <div
                key={name}
                id={`protocol-${slugifyProtocol(name)}`}
                data-protocol-slug={slugifyProtocol(name)}
                className={`proto-block${isOpen ? ' open' : ''}${
                  focusName === name ? ' focused' : ''
                }`}
              >
                <button
                  type="button"
                  className={`proto-row${isPlaceholder ? ' muted' : ''}`}
                  onClick={() => {
                    if (isPlaceholder) return;
                    const willOpen = !expanded[name];
                    toggleExpanded(name);
                    if (willOpen) {
                      setFocusName(name);
                      setUrlForProtocol(name);
                    } else if (focusName === name) {
                      setFocusName(null);
                      setUrlForProtocol(null);
                    }
                  }}
                  aria-expanded={isOpen}
                  disabled={isPlaceholder}
                >
                  <span
                    className="proto-dot"
                    style={{
                      backgroundColor: segmentColor(
                        dotI < 0 ? idx : dotI,
                        true
                      ),
                    }}
                  />
                  <span className="proto-name">
                    {name}
                    {share != null && share >= 0.5 && (
                      <span className="proto-pct">{share.toFixed(1)}%</span>
                    )}
                    {(() => {
                      const c = chgText(data?.changes?.[name]?.h24, '24h');
                      return c && !protocol?.error ? (
                        <span className={`chg proto-chg ${c.cls}`}>{c.text}</span>
                      ) : null;
                    })()}
                  </span>
                  <span
                    className={`proto-status num status-${isInfra ? 'infra' : status}`}
                  >
                    {loading && !protocol ? '···' : statusText}
                  </span>
                  <span className="proto-usd num">
                    {isInfra || protocol?.error
                      ? '—'
                      : tvl != null
                        ? fmtValue(tvl)
                        : loading
                          ? '···'
                          : '—'}
                    {hasDetails && (
                      <span
                        className={`proto-chevron${isOpen ? ' open' : ''}`}
                        aria-hidden
                      >
                        ▾
                      </span>
                    )}
                  </span>
                </button>
                {isOpen && !isPlaceholder && protocol && (
                  <div className="proto-details">
                    {stats && <div className="proto-stats">{stats}</div>}
                    {(() => {
                      const ch = data?.changes?.[name];
                      const parts = [
                        chgText(ch?.h24, '24h', true),
                        chgText(ch?.d7, '7d', true),
                      ].filter(Boolean) as { text: string; cls: string }[];
                      return parts.length ? (
                        <div className="proto-stats change-grid">
                          {parts.map((x) => (
                            <span key={x.text} className={`chg ${x.cls}`}>{x.text}</span>
                          ))}
                        </div>
                      ) : null;
                    })()}
                    <a
                      className="proto-page-link"
                      href={`/p/${slugifyProtocol(name)}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {name} TVL history &amp; 30d change →
                    </a>
                    {protocol.flows?.status === 'complete' && (
                      <div className="proto-stats">
                        Public flows
                        {protocol.flows.since
                          ? ` since ${protocol.flows.since.slice(0, 10)}`
                          : ''}
                        : {fmtValue(protocol.flows.depositVolumeUsd)} deposited
                        · {fmtValue(protocol.flows.withdrawVolumeUsd)} withdrawn
                        · {protocol.flows.txCount?.toLocaleString()} txs
                      </div>
                    )}
                    {protocol.flows?.status === 'indexing' && (
                      <div className="proto-stats">
                        Public deposit/withdraw volumes: indexing on-chain
                        history…
                      </div>
                    )}
                    {pools.length > 0 && (
                      <div className="proto-pools">
                        {pools.map((pool) => (
                          <div
                            key={`${pool.asset}-${pool.address || 'na'}`}
                            className="proto-pool-chip"
                          >
                            <span className="pool-native">
                              {fmtPoolNative(pool.balance, pool.asset)}{' '}
                              {pool.asset}
                            </span>
                            <span className="pool-equiv num">
                              ≈{' '}
                              {unit === 'sol'
                                ? `${fmtSol(usdToSol(pool.usd, solPrice))} SOL`
                                : fmtUsd(pool.usd)}
                            </span>
                            {pool.address ? (
                              <a
                                className="pool-link"
                                href={solAddressUrl(pool.address)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                              >
                                Orb ↗
                              </a>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}
                    {protocol.programs && protocol.programs.length > 0 && (
                      <div className="proto-programs">
                        <span className="proto-programs-label">Programs</span>
                        <div className="proto-program-chips">
                          {protocol.programs.map((prog) => (
                            <a
                              key={prog.id}
                              className="proto-program-chip"
                              href={programWatchUrl(prog.id)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={prog.id}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <span className="proto-program-name">
                                {prog.label}
                              </span>
                              <span className="proto-program-id">
                                {prog.id.slice(0, 4)}…{prog.id.slice(-4)}
                              </span>
                              <span className="proto-program-ext">watch ↗</span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="proto-actions">
                      {protocol.url && (
                        <a
                          href={protocol.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="protocol-link"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {protocol.linkText ||
                            protocol.url.replace(/^https?:\/\//, '')}{' '}
                          ↗
                        </a>
                      )}
                      <div className="proto-share-actions" role="group" aria-label={`Share ${name}`}>
                        <button
                          type="button"
                          className={`proto-share-btn icon${
                            linkCopied === name ? ' done' : ''
                          }`}
                          title={
                            linkCopied === name ? 'Copied deeplink' : 'Copy deeplink'
                          }
                          aria-label={
                            linkCopied === name
                              ? `Copied deeplink for ${name}`
                              : `Copy deeplink for ${name}`
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            openProtocolShare(protocol, 'link');
                          }}
                        >
                          {linkCopied === name ? (
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              aria-hidden
                            >
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          ) : (
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              aria-hidden
                            >
                              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                            </svg>
                          )}
                        </button>
                        <button
                          type="button"
                          className="proto-share-btn icon"
                          title="Share on X"
                          aria-label={`Share ${name} on X`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openProtocolShare(protocol, 'x');
                          }}
                        >
                          <svg
                            width="13"
                            height="13"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                            aria-hidden
                          >
                            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className="proto-share-btn icon"
                          title="Share on Telegram"
                          aria-label={`Share ${name} on Telegram`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openProtocolShare(protocol, 'telegram');
                          }}
                        >
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                            aria-hidden
                          >
                            <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
                          </svg>
                        </button>
                      </div>
                      <button
                        type="button"
                        className={`protocol-chart-toggle${isChartOpen ? ' open' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleProtocolChart(name);
                        }}
                      >
                        {isChartOpen ? 'Hide history' : 'View history'}
                      </button>
                      {isChartOpen && (
                        <div className="protocol-chart open">
                          <div className="protocol-chart-container">
                            {chartData.length > 0 ? (
                              chartData.map((d, i) => {
                                const h =
                                  protoChartMax > 0
                                    ? (d.tvl / protoChartMax) * 100
                                    : 0;
                                return (
                                  <div
                                    key={i}
                                    className="protocol-chart-bar revealed"
                                    style={{
                                      height: `${h}%`,
                                      animationDelay: `${i * 0.02}s`,
                                    }}
                                    title={fmtValue(d.tvl)}
                                  />
                                );
                              })
                            ) : (
                              <div className="empty-note">
                                No historical data yet
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="chart chart-panel">
          <div className="chart-header">
            <div className="chart-title">TVL History</div>
            <div className="chart-tabs">
              {[7, 30, 90].map((d) => (
                <button
                  key={d}
                  className={`chart-tab${chartPeriod === d ? ' active' : ''}`}
                  onClick={() => handleSetChartPeriod(d)}
                >
                  {d}D
                </button>
              ))}
            </div>
          </div>
          {chartHistory.length > 0 ? (
            <TvlHistoryChart
              points={chartHistory}
              rangeDays={chartPeriod}
              currentTvl={data?.totalTvl}
              unit={unit}
              solPrice={solPrice}
              formatValue={(v) => (unit === 'sol' ? fmtSol(v) : fmtUsd(v))}
            />
          ) : loading ? (
            <div className="chart-container chart-container--loading">
              <div className="chart-loading">
                <LoadOrb
                  state="working"
                  size={64}
                  theme={lightMode ? 'light' : 'dark'}
                  label="Loading TVL history"
                />
              </div>
            </div>
          ) : (
            <div className="empty-note">No history yet</div>
          )}
        </div>

        <div className="follow-row">
          <div className="share-row" aria-label="Share">
            <button
              type="button"
              className="share-chip icon-only"
              onClick={() => openShare('x')}
              title="Share on X"
              aria-label="Share on X"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </button>
            <button
              type="button"
              className="share-chip icon-only"
              onClick={() => openShare('telegram')}
              title="Share on Telegram"
              aria-label="Share on Telegram"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
              </svg>
            </button>
            <button
              type="button"
              className={`share-chip icon-only${copied ? ' done' : ''}`}
              onClick={() => openShare('copy')}
              title={copied ? 'Copied' : 'Copy stats'}
              aria-label={copied ? 'Copied' : 'Copy stats'}
            >
              {copied ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
              )}
            </button>
          </div>
          <a
            className="follow-btn"
            href="https://x.com/shieldedsol"
            target="_blank"
            rel="noopener noreferrer me"
            title="Follow @shieldedsol on X"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
            <span>@shieldedsol</span>
          </a>
        </div>

        <div className="subscribe-panel prominent" id="alerts">
          <p className="subscribe-title">Get flow alerts</p>
          <p className="subscribe-sub">
            Big inflows/outflows (≥ $25K and ≥ 10%) and new $250K TVL milestones, at most
            3 emails a day. Live now on <a href="/alerts">/alerts</a> and <a href="/alerts.xml">RSS</a>.
          </p>
          {subscribeState === 'success' ? (
            <p className="subscribe-ok">Subscribed — we&apos;ll email big flows and milestones.</p>
          ) : (
            <form onSubmit={handleSubscribe} className="subscribe-form">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="your@email.com"
                required
              />
              <button type="submit" disabled={subscribeState === 'loading'}>
                {subscribeState === 'loading' ? (
                  <span className="subscribe-loading">
                    <LoadOrb
                      state="working"
                      size={20}
                      theme={lightMode ? 'light' : 'dark'}
                      label="Subscribing"
                    />
                  </span>
                ) : (
                  'Get flow alerts'
                )}
              </button>
            </form>
          )}
          {subscribeState === 'error' && (
            <p className="subscribe-err">{subscribeError || 'Something went wrong. Try again.'}</p>
          )}
        </div>

        <DonationWallet />
      </main>

      {children}

      <footer className="site-footer">
        <div className="footer-left">
          <BrandMark href="/" size={22} variant="footer" withWordmark />
          <button
            className={`refresh${loading ? ' is-loading' : ''}`}
            onClick={refresh}
            disabled={loading}
            type="button"
          >
            {loading ? (
              <LoadOrb
                state="connecting"
                size={20}
                theme={lightMode ? 'light' : 'dark'}
                label="Refreshing"
              />
            ) : null}
            {loading ? 'refreshing' : 'refresh'}
          </button>
          <span>
            {updatedLabel}
            {data?.cached ? ' · cached' : ''}
          </span>
        </div>
        <div className="footer-right">
          <a href="/history">history</a>
          <a href="/compare">compare</a>
          <a href="/shielded-sol-usdc">SOL &amp; USDC</a>
          <a href="/lookout">lookout</a>
          <a href="/brand">brand</a>
          <a href="/developers">developers</a>
          <a href="/add">+ add protocol</a>
          <MadeByMilysec height={26} />
        </div>
      </footer>
    </div>
  );
}
