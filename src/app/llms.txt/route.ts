import { buildLlmsTxt, textResponse } from '@/lib/llms';
import { getSeoSnapshot } from '@/lib/seo-data';

export const dynamic = 'force-dynamic';

export async function GET() {
  return textResponse(buildLlmsTxt(await getSeoSnapshot()));
}
