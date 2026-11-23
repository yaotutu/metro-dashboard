import { connection } from 'next/server';
import { readDashboardConfig } from '@/lib/server/dashboard-config';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

/**
 * The wall's source list — what the player should display, resolved from
 * dashboard.config.json. `connection()` keeps this request-time (never baked
 * into the build) so config edits reach open pages.
 */
export async function GET() {
  await connection();
  const { title, sources } = readDashboardConfig();
  return Response.json({
    title,
    sources: sources.map(({ id, format, name, tone, size, tiles }) => ({ id, format, name, tone, size, tiles })),
  }, { headers: NO_STORE });
}
