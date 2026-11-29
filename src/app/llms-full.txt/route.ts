import { buildLlmsFullTxt, textResponse } from '@/lib/llms';
import { getSeoSnapshot } from '@/lib/seo-data';

export const dynamic = 'force-dynamic';

export async function GET() {
  return textResponse(buildLlmsFullTxt(await getSeoSnapshot()));
}
