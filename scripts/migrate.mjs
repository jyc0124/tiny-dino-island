// migrations/NNNN_*.sql 을 순서대로 한 번씩만 적용한다.
// 연결 문자열은 환경 변수에서만 읽는다(.dev.vars 를 셸로 읽어 넘김: npm run db:migrate).
import { readdir, readFile } from 'node:fs/promises';
import postgres from 'postgres';

const url = process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE;
if (!url) { console.error('연결 문자열 환경 변수가 없습니다(.dev.vars 확인)'); process.exit(1); }
const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  const done = new Set((await sql`select name from schema_migrations`).map((r) => r.name));
  const files = (await readdir(new URL('../migrations/', import.meta.url))).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  for (const f of files) {
    if (done.has(f)) { console.log(`= ${f} (이미 적용)`); continue; }
    const body = await readFile(new URL(`../migrations/${f}`, import.meta.url), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into schema_migrations (name) values (${f})`;
    });
    console.log(`+ ${f}`);
  }
} finally {
  await sql.end();
}
