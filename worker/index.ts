import postgres from 'postgres';

export interface Env {
  ASSETS: Fetcher;
  HYPERDRIVE?: Hyperdrive;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return json({ ok: true, db: Boolean(env.HYPERDRIVE) });
    }

    if (url.pathname === '/api/db/time') {
      if (!env.HYPERDRIVE) return json({ error: 'Hyperdrive binding not configured' }, 503);
      const sql = postgres(env.HYPERDRIVE.connectionString, { max: 5, fetch_types: false });
      try {
        const [row] = await sql`select now() as now`;
        return json({ now: row.now });
      } finally {
        ctx.waitUntil(sql.end());
      }
    }

    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
