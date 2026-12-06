import postgres from 'postgres';

export interface Env {
  ASSETS: Fetcher;
  HYPERDRIVE?: Hyperdrive;
  /** IP 해시용 소금 (wrangler secret / .dev.vars) */
  IP_SALT?: string;
}

type Sql = postgres.Sql;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

/** 입력 검사 실패 → 400 과 이유 */
class BadRequest extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

const DINOS = ['trex', 'triceratops', 'apatosaurus', 'stegosaurus'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** 간단한 금칙어(v1): 들어 있으면 거절 */
const BANNED = ['시발', '씨발', 'ㅅㅂ', '병신', 'ㅂㅅ', '개새', '좆', '존나', 'fuck', 'shit', 'bitch'];

function playerId(v: unknown) {
  if (typeof v !== 'string' || !UUID.test(v)) throw new BadRequest('player: UUID 형식이 아닙니다');
  return v.toLowerCase();
}

function text(v: unknown, name: string, min: number, max: number) {
  if (typeof v !== 'string') throw new BadRequest(`${name}: 글자가 필요합니다`);
  const t = v.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const len = [...t].length;
  if (len < min || len > max) throw new BadRequest(`${name}: ${min}~${max}자여야 합니다`);
  const low = t.toLowerCase().replace(/\s/g, '');
  if (BANNED.some((w) => low.includes(w))) throw new BadRequest(`${name}: 쓸 수 없는 말이 들어 있어요`);
  return t;
}

function int(v: unknown, name: string, min: number, max: number) {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new BadRequest(`${name}: ${min}~${max} 사이 정수여야 합니다`);
  return v;
}

async function body(request: Request): Promise<Record<string, unknown>> {
  if (Number(request.headers.get('content-length') ?? 0) > 4096) throw new BadRequest('요청이 너무 큽니다', 413);
  const raw = await request.text();
  if (raw.length > 4096) throw new BadRequest('요청이 너무 큽니다', 413);
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
    return v;
  } catch { throw new BadRequest('JSON 형식이 아닙니다'); }
}

/** 원본 IP는 저장하지 않고, 소금을 친 SHA-256 앞부분만 쓴다 */
async function ipHash(request: Request, env: Env) {
  const ip = request.headers.get('cf-connecting-ip') ?? '0.0.0.0';
  const data = new TextEncoder().encode(`${env.IP_SALT ?? ''}|${ip}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return [...digest.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function ensurePlayer(sql: Sql, id: string) {
  await sql`insert into players (id) values (${id}) on conflict (id) do nothing`;
}

/** '한 사람'(익명 ID 또는 IP 해시)이 기간 안에 쓴 횟수 — DB 로 센다 */
async function recentCount(sql: Sql, table: 'scores' | 'guestbook', id: string, ip: string, interval: string) {
  const [row] = table === 'scores'
    ? await sql`select count(*)::int as n from scores where (player_id = ${id} or ip_hash = ${ip}) and created_at > now() - ${interval}::interval`
    : await sql`select count(*)::int as n from guestbook where (player_id = ${id} or ip_hash = ${ip}) and created_at > now() - ${interval}::interval`;
  return row.n as number;
}

async function api(request: Request, env: Env, sql: Sql, path: string): Promise<Response> {
  const method = request.method;
  const url = new URL(request.url);

  // 친밀도·도감·기록 불러오기
  if (path === '/api/save' && method === 'GET') {
    const id = playerId(url.searchParams.get('player'));
    const [p] = await sql`select visits, play_seconds, festival_at from players where id = ${id}`;
    const bonds = await sql`select dino, affection, registered_at from bonds where player_id = ${id}`;
    return json({
      player: p ? { visits: p.visits, playSeconds: p.play_seconds, festivalAt: p.festival_at } : null,
      bonds: bonds.map((b) => ({ dino: b.dino, affection: b.affection, registeredAt: b.registered_at })),
    });
  }

  // 친밀도 저장: 한 번에 +2 이하만 (줄어드는 값은 무시)
  if (path === '/api/bond' && method === 'POST') {
    const b = await body(request);
    const id = playerId(b.player);
    if (typeof b.dino !== 'string' || !(DINOS as readonly string[]).includes(b.dino)) throw new BadRequest('dino: 공룡 이름이 아닙니다');
    const a = b.affection;
    if (typeof a !== 'number' || !Number.isFinite(a) || a < 0 || a > 5 || Math.round(a * 2) !== a * 2) throw new BadRequest('affection: 0~5, 0.5 단위여야 합니다');
    await ensurePlayer(sql, id);
    const [prev] = await sql`select affection from bonds where player_id = ${id} and dino = ${b.dino}`;
    const before = prev ? Number(prev.affection) : 0;
    if (a - before > 2) throw new BadRequest('affection: 한 번에 2보다 많이 오를 수 없습니다');
    if (a <= before && prev) return json({ ok: true, affection: before });
    const [row] = await sql`
      insert into bonds (player_id, dino, affection, registered_at)
      values (${id}, ${b.dino}, ${a}, ${a >= 3 ? sql`now()` : null})
      on conflict (player_id, dino) do update set
        affection = excluded.affection,
        registered_at = coalesce(bonds.registered_at, case when excluded.affection >= 3 then now() end),
        updated_at = now()
      returning affection, registered_at`;
    return json({ ok: true, affection: row.affection, registeredAt: row.registered_at });
  }

  // 방문 수·플레이 시간 누적
  if (path === '/api/visit' && method === 'POST') {
    const b = await body(request);
    const id = playerId(b.player);
    const seconds = int(b.seconds, 'seconds', 0, 3600);
    const newVisit = b.newVisit === true ? 1 : 0;
    const [row] = await sql`
      insert into players (id, visits, play_seconds) values (${id}, ${newVisit}, ${seconds})
      on conflict (id) do update set
        visits = players.visits + ${newVisit},
        play_seconds = players.play_seconds + ${seconds},
        updated_at = now()
      returning visits, play_seconds`;
    return json({ ok: true, visits: row.visits, playSeconds: row.play_seconds });
  }

  // 축제 시작: 네 마리 모두 ♡3 이면 그 순간의 서버 플레이 시간을 기록(한 번만)
  if (path === '/api/festival' && method === 'POST') {
    const b = await body(request);
    const id = playerId(b.player);
    const [f] = await sql`select count(*)::int as n from bonds where player_id = ${id} and affection >= 3`;
    if (f.n < DINOS.length) throw new BadRequest('아직 네 마리 모두 친구가 아니에요');
    const [row] = await sql`
      update players set festival_at = coalesce(festival_at, now()), festival_seconds = coalesce(festival_seconds, play_seconds)
      where id = ${id} returning festival_seconds`;
    if (!row) throw new BadRequest('플레이 기록이 없습니다');
    return json({ ok: true, seconds: row.festival_seconds });
  }

  // 랭킹: 한 사람당 가장 좋은 기록으로 상위 20
  if (path === '/api/ranking' && method === 'GET') {
    const rows = await sql`
      select nickname, seconds, created_at from (
        select distinct on (player_id) nickname, seconds, created_at from scores order by player_id, seconds asc, created_at desc
      ) best order by seconds asc, created_at asc limit 20`;
    return json({ ranking: rows.map((r) => ({ nickname: r.nickname, seconds: r.seconds, createdAt: r.created_at })) });
  }

  // 랭킹 제출: 시간은 서버가 축제 때 기록한 값(festival_seconds)을 쓴다. 한 사람당 1시간 5회
  if (path === '/api/ranking' && method === 'POST') {
    const b = await body(request);
    const id = playerId(b.player);
    const nickname = text(b.nickname, 'nickname', 1, 12);
    const [p] = await sql`select festival_seconds from players where id = ${id}`;
    if (!p || p.festival_seconds === null) throw new BadRequest('아직 축제를 열지 않았어요(네 마리 모두 친구가 되어야 해요)');
    const seconds = int(Math.max(60, p.festival_seconds), 'seconds', 60, 36000);
    const ip = await ipHash(request, env);
    if ((await recentCount(sql, 'scores', id, ip, '1 hour')) >= 5) throw new BadRequest('랭킹은 한 시간에 5번까지 올릴 수 있어요', 429);
    await sql`insert into scores (player_id, ip_hash, nickname, seconds) values (${id}, ${ip}, ${nickname}, ${seconds})`;
    const [rank] = await sql`
      select count(*)::int + 1 as r from (select player_id, min(seconds) as s from scores where player_id <> ${id} group by player_id) best where s < ${seconds}`;
    return json({ ok: true, rank: rank.r, seconds });
  }

  // 방명록: 최근 30개
  if (path === '/api/guestbook' && method === 'GET') {
    const rows = await sql`select nickname, message, created_at from guestbook where not hidden order by created_at desc limit 30`;
    return json({ entries: rows.map((r) => ({ nickname: r.nickname, message: r.message, createdAt: r.created_at })) });
  }

  // 방명록 쓰기: 한 사람당 하루 3회
  if (path === '/api/guestbook' && method === 'POST') {
    const b = await body(request);
    const id = playerId(b.player);
    const nickname = text(b.nickname, 'nickname', 1, 12);
    const message = text(b.message, 'message', 1, 100);
    const ip = await ipHash(request, env);
    await ensurePlayer(sql, id);
    if ((await recentCount(sql, 'guestbook', id, ip, '1 day')) >= 3) throw new BadRequest('방명록은 하루에 3번까지 쓸 수 있어요', 429);
    await sql`insert into guestbook (player_id, ip_hash, nickname, message) values (${id}, ${ip}, ${nickname}, ${message})`;
    return json({ ok: true });
  }

  return json({ error: 'Not found' }, 404);
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/api/health') return json({ ok: true, db: Boolean(env.HYPERDRIVE) });
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (!env.HYPERDRIVE) return json({ error: 'DB 연결이 설정되지 않았습니다' }, 503);

    const sql = postgres(env.HYPERDRIVE.connectionString, { max: 5, fetch_types: false });
    try {
      return await api(request, env, sql, path);
    } catch (e) {
      if (e instanceof BadRequest) return json({ error: e.message }, e.status);
      console.error('api error', path, e);
      return json({ error: '서버 오류' }, 500);
    } finally {
      ctx.waitUntil(sql.end());
    }
  },
} satisfies ExportedHandler<Env>;
