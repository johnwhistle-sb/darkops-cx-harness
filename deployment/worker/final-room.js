// A read link contains only the random room ID. Writes are scoped to the browser cookie.
const ROOM_BASE = 19;
const ROOM_LIMIT = 400;
const ROOM_ACTIONS = new Set(['APPROVED', 'EDITED', 'INTERIM_APPROVED']);
const ROOM_SERVICES = new Set(['', 'ENSAPIA', 'HelloKittySweetDays', 'LivlyIsland', 'Pokecolo', 'PokecoloTwin']);
const ROOM_LANGS = new Set(['', 'KO', 'JA', 'EN', 'ES', 'ZH-TW']);

function roomObject(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !keys.includes(key))) {
    fail(400, '공유 집계에 허용된 항목만 입력하세요.');
  }
}

function roomStamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
      !Number.isFinite(Date.parse(value))) fail(400, '기록 시각을 확인하세요.');
  return new Date(value).toISOString();
}

function normalizeRoomBatch(input) {
  roomObject(input, ['events', 'last_run']);
  if (!Array.isArray(input.events) || input.events.length > 40) fail(400, '한 번에 최대 40건을 동기화할 수 있습니다.');
  const events = input.events.map(e => {
    roomObject(e, ['sample_key', 'event_key', 'event', 'service', 'lang', 'created_at']);
    if (typeof e.sample_key !== 'string' || !/^[a-f0-9]{24}$/.test(e.sample_key) ||
        typeof e.event_key !== 'string' || !/^[a-f0-9]{24,64}$/.test(e.event_key) ||
        !ROOM_ACTIONS.has(e.event) || !ROOM_SERVICES.has(e.service) || !ROOM_LANGS.has(e.lang)) {
      fail(400, '표본 식별자·행동·서비스·언어를 확인하세요.');
    }
    return { sample_key:e.sample_key, event_key:e.event_key, event:e.event, service:e.service, lang:e.lang,
      created_at:roomStamp(e.created_at) };
  });
  let lastRun = null;
  if (input.last_run != null) {
    const r = input.last_run;
    roomObject(r, ['total', 'passed', 'failed', 'created_at']);
    if (![r.total,r.passed,r.failed].every(n => Number.isSafeInteger(n) && n >= 0) ||
        r.total < ROOM_BASE || r.total > ROOM_BASE + ROOM_LIMIT || r.passed + r.failed !== r.total) {
      fail(400, '재실행 건수와 통과·실패 합계를 확인하세요.');
    }
    lastRun = { total:r.total, passed:r.passed, failed:r.failed,
      created_at:r.created_at == null ? null : roomStamp(r.created_at) };
  }
  return { events, lastRun };
}

function roomData(row) {
  return { entries:JSON.parse(row.entries), run:row.last_run ? JSON.parse(row.last_run) : null };
}

function roomResponse(row) {
  const {entries,run} = roomData(row);
  const ordinals = new Map();
  const events = entries.map(e => {
    if (!ordinals.has(e.sample_key)) ordinals.set(e.sample_key, ROOM_BASE + ordinals.size + 1);
    return {sample_no:ordinals.get(e.sample_key), event:e.event, service:e.service, lang:e.lang, created_at:e.created_at};
  });
  return {room:row.room, live:{base_count:ROOM_BASE, added_count:ordinals.size, sample_count:ROOM_BASE + ordinals.size,
    event_count:events.length,
    revision:row.revision, events:events.slice(-100).reverse(), last_run_count:run?.total || 0,
    last_run:run || {total:0,passed:0,failed:0,created_at:null}}};
}

async function readFinalRoom(db, room) {
  const row = await db.prepare('SELECT room,revision,entries,last_run FROM final_eval_rooms WHERE room=?').bind(room).first();
  if (!row) fail(404, '공유 집계를 찾을 수 없습니다.');
  return roomResponse(row);
}

function mergeRoom(row, batch) {
  const {entries,run} = roomData(row);
  const byEvent = new Map(entries.map(e => [e.event_key,e]));
  const bySample = new Map(entries.map(e => [e.sample_key,e]));
  let changed = false;
  for (const e of batch.events) {
    const old = byEvent.get(e.event_key);
    if (old) {
      if (JSON.stringify(old) !== JSON.stringify(e)) fail(409, '이미 기록된 행동의 내용이 달라졌습니다.');
      continue;
    }
    const sameSample = bySample.get(e.sample_key);
    if (sameSample && (sameSample.service !== e.service || sameSample.lang !== e.lang)) {
      fail(409, '동일 표본의 서비스나 언어가 달라졌습니다.');
    }
    if (entries.length >= ROOM_LIMIT) fail(429, '이 시연 방의 행동 저장 한도에 도달했습니다.');
    entries.push(e);
    byEvent.set(e.event_key,e);
    bySample.set(e.sample_key,e);
    changed = true;
  }
  let lastRun = run;
  const incoming = batch.lastRun;
  if (incoming) {
    if (incoming.total > ROOM_BASE + bySample.size) fail(409, '표본을 먼저 동기화한 뒤 재실행 결과를 저장하세요.');
    const newer = !run || incoming.total > run.total ||
      (incoming.total === run.total && incoming.created_at && incoming.created_at > run.created_at);
    if (newer) {
      lastRun = {...incoming,created_at:incoming.created_at || new Date().toISOString()};
      changed = true;
    }
  }
  return changed ? { ...row, revision:row.revision + 1, entries:JSON.stringify(entries), last_run:JSON.stringify(lastRun) } : null;
}

async function writeFinalRoom(db, visitor, input) {
  const batch = normalizeRoomBatch(input);
  const writer = await hash('cx-eval-writer:' + visitor);
  // A bounded snapshot and compare-and-swap keep an entire submitted batch atomic,
  // including duplicate delivery, simultaneous tabs, and a run summary submitted with samples.
  await db.prepare('INSERT INTO final_eval_rooms(writer_hash,room) VALUES(?,?) ON CONFLICT(writer_hash) DO NOTHING')
    .bind(writer,crypto.randomUUID().replaceAll('-','')).run();
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await db.prepare('SELECT room,revision,entries,last_run FROM final_eval_rooms WHERE writer_hash=?').bind(writer).first();
    const next = mergeRoom(row,batch);
    if (!next) return roomResponse(row);
    const saved = await db.prepare('UPDATE final_eval_rooms SET revision=?,entries=?,last_run=? WHERE writer_hash=? AND revision=?')
      .bind(next.revision,next.entries,next.last_run,writer,row.revision).run();
    if (saved.meta.changes === 1) return roomResponse(next);
  }
  fail(409,'다른 창에서 집계를 갱신했습니다. 같은 행동을 다시 동기화하세요.');
}

async function finalRoomRoute(request, url, env, visitor) {
  const db = env.DB.withSession('first-primary');
  if (url.pathname === '/api/final-room/batch') {
    if (request.method !== 'POST') fail(405,'집계 동기화는 POST로 요청하세요.');
    if (request.headers.get('Origin') !== url.origin || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
      fail(403,'같은 시연 화면에서 집계를 동기화하세요.');
    }
    const writer = visitor || crypto.randomUUID();
    return asJson(await writeFinalRoom(db,writer,await parseBody(request)),200,visitor ? null : writer);
  }
  const match = /^\/api\/final-room\/([a-f0-9]{32})$/.exec(url.pathname);
  if (!match) fail(404,'공유 집계 주소를 확인하세요.');
  if (request.method !== 'GET') fail(405,'공유 링크는 읽기 전용입니다.');
  return asJson(await readFinalRoom(db,match[1]));
}
