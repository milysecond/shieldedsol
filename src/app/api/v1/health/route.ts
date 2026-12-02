import { hasTurso, tursoHealth } from '@/lib/db';
import { cachedJson } from '@/lib/edge-cache';
import { jsonOk, optionsOk } from '@/lib/api-v1';

export async function OPTIONS() {
  return optionsOk();
}

const HEALTH_TTL_MS = 60_000;

export async function GET() {
  const db = await cachedJson('turso-health-v1', HEALTH_TTL_MS, async () => {
    return tursoHealth();
  });
  return jsonOk(
    {
      ok: true,
      version: 'v1',
      service: 'shieldedsol-api',
      time: new Date().toISOString(),
      turso: {
        configured: hasTurso(),
        ...(db || { ok: false, error: 'unavailable' }),
      },
      endpoints: [
        'GET /api/v1/protocols',
        'GET /api/v1/protocols/{id}',
        'GET /api/v1/history/tvl?range=7d',
        'GET /api/v1/history/protocol?protocol=Privacy%20Cash&range=7d',
        'GET /api/v1/health',
        'GET /api/v1/openapi.json',
      ],
    },
    { cache: 'public, max-age=30, s-maxage=60, stale-while-revalidate=120' }
  );
}
