/**
 * GET /api/badge            → shields.io-style SVG: "Shielded Sol TVL | $2.60M"
 * GET /api/badge?p=<slug>   → one protocol, e.g. "Helius Rings | $1.12M"
 *
 * Reads the same cron snapshot the site serves. Cached 5 min at the edge.
 */
import { NextRequest, NextResponse } from 'next/server';
import { getServedProtocols } from '@/lib/snapshot';
import { fmtUsd } from '@/lib/seo-data';
import { matchProtocolName, slugifyProtocol } from '@/lib/slug';
import { cachedJson } from '@/lib/edge-cache';
import { SITE_URL } from '@/lib/constants';

export const dynamic = 'force-dynamic';

const CACHE = 'public, max-age=300, s-maxage=300, stale-while-revalidate=600';

function xml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Approximate Verdana 11px text width (shields.io uses the same approach). */
function textWidth(s: string): number {
  let w = 0;
  for (const ch of s) {
    if (/[iljI.,:;'|!]/.test(ch)) w += 3.6;
    else if (ch === ' ') w += 3.6;
    else if (/[A-Z0-9$@%#]/.test(ch)) w += 7.6;
    else if (/[mwMW]/.test(ch)) w += 9;
    else if (/[frt()\-]/.test(ch)) w += 4.6;
    else w += 6.4;
  }
  return Math.ceil(w);
}

function badgeSvg(label: string, value: string, valueColor: string, title: string): string {
  const pad = 10;
  const lw = textWidth(label) + pad;
  const vw = textWidth(value) + pad;
  const w = lw + vw;
  const h = 20;
  const lx = (lw / 2) * 10;
  const vx = (lw + vw / 2) * 10;
  const l = xml(label);
  const v = xml(value);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" role="img" aria-label="${xml(title)}">
  <title>${xml(title)}</title>
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#fff" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <clipPath id="r"><rect width="${w}" height="${h}" rx="3" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${lw}" height="${h}" fill="#141414"/>
    <rect x="${lw}" width="${vw}" height="${h}" fill="${valueColor}"/>
    <rect width="${w}" height="${h}" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" text-rendering="geometricPrecision" font-size="110">
    <text aria-hidden="true" x="${lx}" y="150" fill="#000" fill-opacity=".35" transform="scale(.1)" textLength="${lw * 10 - pad * 10}" lengthAdjust="spacing">${l}</text>
    <text x="${lx}" y="140" transform="scale(.1)" fill="#d8c4ff" textLength="${lw * 10 - pad * 10}" lengthAdjust="spacing">${l}</text>
    <text aria-hidden="true" x="${vx}" y="150" fill="#000" fill-opacity=".35" transform="scale(.1)" textLength="${vw * 10 - pad * 10}" lengthAdjust="spacing">${v}</text>
    <text x="${vx}" y="140" transform="scale(.1)" fill="#fff" textLength="${vw * 10 - pad * 10}" lengthAdjust="spacing">${v}</text>
  </g>
</svg>
`;
}

function svgResponse(body: string, status = 200, cache = CACHE): NextResponse {
  return new NextResponse(body, {
    status,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': cache,
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

type BadgeData = {
  totalTvl: number;
  asOf: string | null;
  protocols: { name: string; tvl: number; error?: string; status: string; kind?: string }[];
};

async function load(): Promise<BadgeData | null> {
  return cachedJson('badge-v1', 60_000, async () => {
    const d = await getServedProtocols();
    return {
      totalTvl: d.totalTvl,
      asOf: d.snapshotAt || d.updatedAt || null,
      protocols: (d.protocols || []).map((p) => ({
        name: p.name,
        tvl: p.tvl,
        error: p.error,
        status: p.status,
        kind: p.kind,
      })),
    };
  });
}

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('p');
  let data: BadgeData | null = null;
  try {
    data = await load();
  } catch (err) {
    console.error('api/badge failed:', err);
  }

  if (slug != null && slug.trim() !== '') {
    const name = data ? matchProtocolName(data.protocols, slug) : null;
    if (data && !name) {
      return svgResponse(
        badgeSvg('Shielded Sol', 'unknown protocol', '#6b7280', 'Unknown Shielded Sol protocol'),
        404,
        'no-store'
      );
    }
    const p = data?.protocols.find((x) => x.name === name);
    const label = p ? p.name : slugifyProtocol(slug).replace(/-/g, ' ');
    const value = p && !p.error && Number.isFinite(p.tvl) ? fmtUsd(p.tvl) : 'unavailable';
    return svgResponse(
      badgeSvg(label, value, '#9945ff', `${label} TVL: ${value} — Shielded Sol`),
      200,
      p && !p.error ? CACHE : 'no-store'
    );
  }

  const value = data && Number.isFinite(data.totalTvl) ? fmtUsd(data.totalTvl) : 'unavailable';
  return svgResponse(
    badgeSvg('Shielded Sol TVL', value, '#9945ff', `Total Solana privacy TVL: ${value} — ${SITE_URL}`),
    200,
    data ? CACHE : 'no-store'
  );
}
