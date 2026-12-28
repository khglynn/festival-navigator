// Shared request guards for the API endpoints.
//
// Rate limiting here is per serverless instance (instances are ephemeral), so
// it is a speed bump against casual abuse, not a hard wall — acceptable for a
// hobby deployment where the worst case is a burned Gemini free-tier quota.

const buckets = new Map(); // key -> {count, since}

// One address's share.
export function rateLimited(req, bucket, max, windowMs) {
  const ip = (req.headers['x-forwarded-for'] || 'unknown').toString().split(',')[0].trim();
  return pastLimit(`${bucket}:${ip}`, max, windowMs);
}

// Counts one more against `key`, and says whether that is past `max` for the window.
export function pastLimit(key, max, windowMs) {
  const now = Date.now();
  const rec = buckets.get(key) || { count: 0, since: now };
  if (now - rec.since > windowMs) { rec.count = 0; rec.since = now; }
  rec.count++;
  buckets.set(key, rec);
  return rec.count > max;
}

// The iOS app's page (native/, a Capacitor shell): its bundled copy of this
// site runs on this origin and calls the API across origins. It is the one
// cross-origin caller let through, and vercel.json's /api headers answer its
// CORS preflight with the same string (tests/native-server.test.mjs holds the
// two together). Letting it in opens nothing: every endpoint is guarded by the
// token in the request, never a cookie. No web page can claim this origin, but
// every Capacitor app on a phone sends it, so it identifies nobody: the day an
// endpoint trusts a cookie or the Origin itself, this line has to go.
export const APP_ORIGIN = 'capacitor://localhost';

// Browser cross-site JS is refused; requests without an Origin header (curl,
// same-origin GETs in some browsers) pass, and so does the iOS app.
export function crossSite(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  if (origin === APP_ORIGIN) return false;
  try { return new URL(origin).host !== req.headers.host; } catch { return true; }
}

// Pinned models rot: this file pinned `gemini-2.5-flash`. Google's Developer
// API deprecations page lists NO shutdown date for it (read 2026-09-01), yet
// generateContent already answers 404 "no longer available to new users" for
// keys created after some point in 2026 while ListModels still shows the name
// — listing is not access. (An earlier note here said "retired for everyone
// 2026-10-16"; that date is Vertex AI's separate lifecycle clock, not this
// API's. Corrected 2026-09-01.) A floating alias cannot decay that way, and
// this caller is safe for one: nothing it returns is saved without a human
// confirming it on screen. The alias moves with two weeks' notice (it pointed
// at gemini-3-flash-preview in January and gemini-3.5-flash since May), so an
// env override lets a deploy pin an exact id without a code change. The
// catch, the alias and the error surfacing below are lifted from the fork by
// Ray (raypp2/festival-navigator) — he paid for this knowledge with a long
// debug session.
export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';

// `image` ({ mimeType, data: base64 }) and `schema` (a responseSchema) are
// the schedule import's (2026-09-26): an image read as inline data, answered
// as strict JSON. Neither is set by the text-only callers, whose request body
// is exactly what it always was. The image goes before the prompt (Google's
// own advice for one image and a question), and a schema cannot ride with
// grounding (see below), so no caller asks for both.
// `model` is the desk's (scripts/festival-asks.mjs, 2026-12-17): its second
// look asks a stronger model than the app's. The app's callers never set it.
export async function callGemini(promptText, { grounded = false, image = null, schema = null, model = GEMINI_MODEL } = {}) {
  const KEY = process.env.GEMINI_API_KEY;
  if (!KEY) return { error: 'API key not configured', status: 500 };
  const parts = [{ text: promptText }];
  if (image) parts.unshift({ inline_data: { mime_type: image.mimeType, data: image.data } });
  const body = { contents: [{ role: 'user', parts }] };
  if (schema) body.generationConfig = { responseMimeType: 'application/json', responseSchema: schema };
  // Google-search grounding: the model cites live web sources. NOTE: cannot
  // be combined with responseMimeType JSON — grounded callers parse JSON out
  // of the text themselves and validate hard.
  //
  // Grounding is paid-tier only on every Gemini 3 and newer model
  // (aistudio.google.com/docs/pricing, read 2026-12-17: "Not available" on
  // the free tier), so a key that gets grounded answers is a billed one, and
  // the app's calls go through the dollar meter in gemini-spend.mjs. A 429 is a rate or quota
  // limit (Ray's field note, 2026-07-24, from when grounding was free).
  if (grounded) body.tools = [{ google_search: {} }];
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
  // Surface WHICH failure: 404 = model retired/renamed, 429 = quota, 400/403
  // = key. A bare "Gemini request failed: 404" reads as "key is wrong" and
  // cost Ray a long debug session before it cost us one.
  if (!r.ok) {
    let detail = '';
    try {
      const j = await r.json();
      const st = j?.error?.status;
      if (r.status === 404) detail = ` — model ${model} unavailable to this key; update GEMINI_MODEL (DESK_GEMINI_MODEL for the desk's)`;
      else if (r.status === 429) detail = ' — quota exceeded; grounded calls trip free-tier limits first';
      else if (st) detail = ' — ' + st;
    } catch { /* non-JSON body */ }
    return { error: 'Gemini request failed: ' + r.status + detail, status: 502, upstream: r.status };
  }
  const data = await r.json();
  const cand = data?.candidates?.[0];
  const text = cand?.content?.parts?.map((p) => p.text || '').join('') || '';
  // Grounding metadata -> source URLs (provenance travels with the value).
  // Checked across known response shapes (audit 5.1: live runs returned zero
  // sources) — groundingChunks is current, citationSources is the older
  // shape; the UI now also says out loud when NOTHING comes back.
  const chunks = cand?.groundingMetadata?.groundingChunks
    || cand?.groundingMetadata?.groundingAttributions
    || [];
  const cites = cand?.citationMetadata?.citationSources || [];
  const sources = [
    ...chunks.map((c) => c?.web?.uri || c?.sourceId?.web?.uri),
    ...cites.map((c) => c?.uri),
  ].filter(Boolean).slice(0, 12);
  // What the answer cost (api/_lib/gemini-spend.mjs prices it): Google's
  // token counts, the model that actually served it (an alias names its
  // release here), and how many searches grounding ran.
  const usage = data?.usageMetadata || null;
  const searches = (cand?.groundingMetadata?.webSearchQueries || []).length;
  return { text, sources, usage, model: data?.modelVersion || model, searches };
}
