// Shared request, cookie, and body handling used by the published exercise.
const COOKIE = '__Host-cx-review';
const encoder = new TextEncoder();

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

async function hash(text) {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function getVisitor(request) {
  const cookie = (request.headers.get('Cookie') || '').split(';')
    .map(part => part.trim()).find(part => part.startsWith(COOKIE + '='));
  const value = cookie && cookie.slice(COOKIE.length + 1);
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value || '') ? value : null;
}

function output(body, status, mime, newVisitor) {
  const headers = new Headers({
    'Content-Type': mime,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow'
  });
  if (newVisitor) {
    headers.set('Set-Cookie', COOKIE + '=' + newVisitor + '; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=1209600');
  }
  return new Response(body, { status, headers });
}

const asJson = (value, status = 200, newVisitor = null) =>
  output(JSON.stringify(value), status, 'application/json; charset=utf-8', newVisitor);

async function parseBody(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) {
    fail(415, 'application/json 형식이 필요합니다.');
  }
  if (!request.body || Number(request.headers.get('Content-Length')) > 16384) fail(413, '입력 길이를 확인하세요.');
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 16384) {
      await reader.cancel();
      fail(413, '입력 길이를 확인하세요.');
    }
    chunks.push(value);
  }
  let fields;
  try { fields = JSON.parse(await new Blob(chunks).text()); } catch { fail(400, 'JSON 요청 값을 확인하세요.'); }
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) fail(400, '요청 형식을 확인하세요.');
  return fields;
}

