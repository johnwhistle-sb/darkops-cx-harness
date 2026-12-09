const MAX_TONE_REQUESTS_PER_DAY = 30;
const TONE_MODEL = 'gemini-3.5-flash-lite';
const TONE_VERSION = 'livly-ja-framing-v1';

function toneJson(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status, headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'},
  });
}

async function toneRequestBody(request) {
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json') || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let length = 0, text = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > 384) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(chunk.value,{stream:true});
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function toneValid(option, suggestion) {
  return typeof suggestion?.opening === 'string' && typeof suggestion?.closing === 'string'
    && option.opening.includes(suggestion.opening) && option.closing.includes(suggestion.closing);
}

export async function auditReplyTone(request, env, voices, now = new Date(), outbound = fetch) {
  if (request.method !== 'POST') return toneJson({error:'method_not_allowed'},405);
  if (request.headers.get('Origin') !== new URL(request.url).origin) return toneJson({error:'origin_required'},403);
  const body = await toneRequestBody(request);
  if (!body || typeof body.voice !== 'string' || Object.keys(body).length !== 1 || !Object.hasOwn(voices,body.voice)) {
    return toneJson({error:'invalid_voice'},400);
  }

  const voice = body.voice, option = voices[voice];
  const fallback = reason => toneJson({voice,opening:option.opening[0],closing:option.closing[0],
                                       source:'local_fallback',reason});
  const day = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0,10);
  const cacheKey = [TONE_VERSION,day,voice].join(':');
  const key = typeof env.DARKOPS_PUBLIC_GEMINI_KEY === 'string' ? env.DARKOPS_PUBLIC_GEMINI_KEY.trim() : '';
  if (!key) return fallback('provider_unconfigured');
  if (!env.DB) return fallback('budget_unavailable');

  try {
    const cached = await env.DB.prepare('SELECT opening, closing FROM public_tone_cache WHERE cache_key = ?')
                               .bind(cacheKey).first();
    if (toneValid(option,cached)) return toneJson({voice,...cached,source:'gemini_cache',reason:null});
    const reserved = await env.DB.prepare(
      'INSERT INTO public_tone_daily(day,calls) VALUES(?,1) ' +
      'ON CONFLICT(day) DO UPDATE SET calls=calls+1 WHERE calls < ? RETURNING calls',
    ).bind(day,MAX_TONE_REQUESTS_PER_DAY).first();
    if (!reserved) return fallback('public_limit');
  } catch {
    return fallback('budget_unavailable');
  }

  let response;
  const prompt = 'Select a natural Japanese opening and closing for this type of speaker (' + voice +
    ') framing an existing official trade-function draft. Use one exact opening and one exact closing ' +
    'from these approved options. Do not add policy, terms, promises, claims, or URLs. ' +
    'Return only a JSON object with exactly opening and closing. Approved options: ' + JSON.stringify(option);
  try {
    response = await outbound(
      'https://generativelanguage.googleapis.com/v1beta/models/' + TONE_MODEL + ':generateContent',
      {method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
       headers:{'Content-Type':'application/json','x-goog-api-key':key},
       body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],
                            generationConfig:{responseMimeType:'application/json',maxOutputTokens:256}})},
    );
  } catch {
    return fallback('provider_unavailable');
  }
  if (!response.ok) return fallback(response.status === 429 ? 'provider_limit' : 'provider_unavailable');

  let suggestion;
  try {
    const data = await response.json();
    const text = data.candidates[0].content.parts.filter(part => !part.thought).map(part => part.text).join('');
    suggestion = JSON.parse(text);
  } catch {
    return fallback('invalid_output');
  }
  if (!toneValid(option,suggestion)) return fallback('invalid_output');
  const {opening,closing} = suggestion;
  try {
    await env.DB.prepare('INSERT OR IGNORE INTO public_tone_cache(cache_key,opening,closing) VALUES(?,?,?)')
                .bind(cacheKey,opening,closing).run();
  } catch {
    // The request already consumed its budget and returned verified wording. Saving is optional.
  }
  return toneJson({voice,opening,closing,source:'gemini',reason:null});
}
