import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {auditReplyTone} from '../deployment/worker/reply-tone.js';

const root = new URL('../', import.meta.url);
const choices = JSON.parse(readFileSync(new URL('data/public_reply_tones.json', root), 'utf8'));
const clock = new Date('2026-12-09T06:30:00Z');
const key = 'fixture-key-not-a-credential';
const endpoint = 'https://demo.example/api/final-tone';

function storage() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('deployment/migrations/0002_public_tone.sql', root), 'utf8'));
  return {
    db,
    prepare(sql) {
      return {bind(...params) {
        const statement = db.prepare(sql);
        return {first: async () => statement.get(...params), run: async () => statement.run(...params)};
      }};
    },
  };
}

function request(voice, origin = 'https://demo.example') {
  return new Request(endpoint, {
    method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json'},
    body: JSON.stringify({voice}),
  });
}

function provider(value) {
  return new Response(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify(value)}]}}]}));
}

test('a server-side Gemini call uses the secret only in its header and identical voice results are cached', async () => {
  const env = {DB:storage(), DARKOPS_PUBLIC_GEMINI_KEY:key};
  const expected = {opening:'アイテム交換の案内内容を共有します。', closing:'案内にあたっては公式ガイドを確認してください。'};
  let calls = 0;
  const mock = async (url, options) => {
    calls += 1;
    assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\//);
    assert.equal(options.headers['x-goog-api-key'],key);
    assert.ok(!url.includes(key) && !options.body.includes(key));
    assert.match(JSON.parse(options.body).contents[0].parts[0].text,/internal operations teammate/);
    return provider(expected);
  };
  let response = await auditReplyTone(request('ops'),env,choices,clock,mock);
  const first = await response.json();
  assert.equal(first.source,'gemini');
  assert.equal(first.opening,expected.opening);
  assert.ok(!choices.ops.opening.includes(first.opening));
  assert.ok(!JSON.stringify(first).includes(key));
  response = await auditReplyTone(request('ops'),env,choices,clock,mock);
  assert.equal((await response.json()).source,'gemini_cache');
  assert.equal(calls,1);
});

test('finished quota and invalid phrasing fall back to a fixed local version', async () => {
  const env = {DB:storage(), DARKOPS_PUBLIC_GEMINI_KEY:key};
  const limited = await auditReplyTone(request('cx'),env,choices,clock, async () => new Response('opaque',{status:429}));
  assert.deepEqual(await limited.json(), {
    voice:'cx', opening:choices.cx.opening[0], closing:choices.cx.closing[0],
    source:'local_fallback', reason:'provider_limit',
  });
  const invalid = await auditReplyTone(request('notice'),env,choices,clock, async () =>
    provider({opening:'全額を返金します。',closing:choices.notice.closing[0]}));
  const outcome = await invalid.json();
  assert.equal(outcome.source,'local_fallback');
  assert.equal(outcome.reason,'invalid_output');
  assert.ok(!outcome.opening.includes('返金'));
  for (const opening of ['https://example.org。','一行目の挨拶です。\n二行目の挨拶です。','三営業日以内に補償します。']) {
    const response = await auditReplyTone(request('notice'),env,choices,clock, async () =>
      provider({opening,closing:choices.notice.closing[0]}));
    assert.equal((await response.json()).reason,'invalid_output');
  }
});

test('daily cap prevents outbound requests and foreign origins or arbitrary inputs cannot spend quota', async () => {
  const db = storage(), env = {DB:db,DARKOPS_PUBLIC_GEMINI_KEY:key};
  db.db.prepare("INSERT INTO public_tone_daily(day, calls) VALUES('2026-12-09', 30)").run();
  const unavailable = () => assert.fail('outbound provider call must be blocked');
  const capped = await auditReplyTone(request('cx'),env,choices,clock,unavailable);
  assert.equal((await capped.json()).reason,'public_limit');
  assert.equal((await auditReplyTone(request('cx','https://foreign.example'),env,choices,clock,unavailable)).status,403);
  assert.equal((await auditReplyTone(request('unregistered'),env,choices,clock,unavailable)).status,400);
});

test('the default fetch transport preserves the Worker global receiver', async () => {
  const realFetch = globalThis.fetch;
  const env = {DB:storage(), DARKOPS_PUBLIC_GEMINI_KEY:key};
  const expected = {opening:choices.cx.opening[0],closing:choices.cx.closing[0]};
  globalThis.fetch = function (url, options) {
    if (this !== globalThis) throw new TypeError('Illegal invocation: function called with incorrect this reference');
    assert.match(url,/generativelanguage\.googleapis\.com/);
    assert.equal(options.redirect,'manual');
    assert.equal(options.headers['x-goog-api-key'],key);
    return provider(expected);
  };
  try {
    const response = await auditReplyTone(request('cx'),env,choices,clock);
    assert.equal((await response.json()).source,'gemini');
  } finally {
    globalThis.fetch = realFetch;
  }
});
